/**
 * Robot de datos de la NBA. Descarga lo que falte, calcula, comprueba y, solo si todo cuadra, escribe los archivos de la web.
 * Si algo falla no toca nada: la web sigue enseñando los últimos datos buenos, con su fecha.
 * Uso: node scripts/nba/actualizar.mjs [--forzar]   (o `npm run datos`)
 * Sin partidos nuevos solo rehace los datos cada 12 horas; `--forzar` lo hace siempre. Los pronósticos se revisan en todas las
 * ejecuciones, porque una baja de última hora los cambia, y solo se escriben si han cambiado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { descargarActas } from './descargar-actas.mjs';
import { COLUMNAS, clasificacion, lesiones, nombreTemporada, plantilla, reconocimientos } from './lib/espn.mjs';
import { EQUIPOS, porAbbr } from './lib/equipos.mjs';
import { PUBLICO, TRABAJO, escribir, leer } from './lib/almacen.mjs';
import { cargar, cruzar, guardar, normalizar } from './lib/identidades.mjs';
import { descargar as descargarPosesiones } from './lib/pbpstats.mjs';
import { enParalelo } from './lib/red.mjs';
import { construir } from './lib/temporada.mjs';
import { jugadoresPorMes, pesos, pronosticar } from './lib/pronosticos.mjs';
import { finalJugadores, proyectar, SIGLAS } from './lib/proyecciones.mjs';
import { contratos } from './lib/salarios.mjs';
import { publicarGerencia } from './lib/despacho.mjs';
import { desarrollo } from './lib/desarrollo.mjs';
import { comprobar } from './lib/comprobar.mjs';
import { FORMULAS, carreraPremios, defensaConYSin, historiaPremios } from './lib/premios.mjs';
import { desdeColumnas, enColumnas } from './lib/valorar.mjs';
import { construirIndices } from './historico/indices.mjs';

const HORAS = 3600_000;
const ahora = new Date().toISOString();

// 1. Partidos ────────────────────────────────────────────────────────────────────
const { T, cal, actas, nombres } = await descargarActas();
const dirPublico = path.join(PUBLICO, T.nombre), dirTrabajo = path.join(TRABAJO, T.nombre);
const validas = actas.filter((a) => a.cuenta), rutaEstado = path.join(PUBLICO, 'estado.json'), previo = leer(rutaEstado, {});

const calendarioWeb = {
  temporada: T.nombre, actualizado: ahora,
  ...enColumnas(cal.map(({ dia, cuenta, ...p }) => ({ ...p, cuenta: cuenta ? 1 : 0 }))),
};
if (!validas.length) {
  // Verano y pretemporada: se publica el calendario nuevo, pero la temporada que se enseña sigue siendo la última jugada.
  escribir(path.join(dirPublico, 'calendario.json'), calendarioWeb);
  escribir(rutaEstado, { ...previo, actualizado: ahora, proxima: { temporada: T.nombre, inicio: cal.find((p) => p.tipo === 'regular')?.inicio ?? null } });
  console.log(`La temporada ${T.nombre} aún no tiene partidos: se mantiene ${previo.temporada}`);
  process.exit(0);
}

const sinNovedades = previo.temporada === T.nombre && previo.partidos === validas.length && Date.now() - Date.parse(previo.actualizado) < 12 * HORAS && !process.argv.includes('--forzar');

// Al empezar una temporada, la anterior pasa a las carreras de los jugadores y a los récords.
if (previo.temporada && previo.temporada !== T.nombre) construirIndices(T.fin - 1);

// 2. Plantillas y lesiones ─────────────────────────────────────────────────────────
const [plantillas, parte] = await Promise.all([enParalelo(EQUIPOS, (e) => plantilla(e, T.fin), 5), lesiones()]);
const fichas = new Map(plantillas.flatMap((p) => p.jugadores).map((j) => [j.espnId, j]));
const ids = cargar(), idWeb = (espnId) => ids.get(espnId) ?? `e${espnId}`, rutaPos = path.join(dirTrabajo, 'pbpstats.json');

/** Pronósticos y proyección de la temporada: si algo falla se quedan los anteriores, el resto de los datos se publica igual y la ejecución acaba en rojo para avisar. */
async function publicarPronosticos(nombreWeb, tabla) {
  const rutaRegistro = path.join(dirTrabajo, 'pronosticos.json'), rutaJugadores = path.join(dirTrabajo, 'pronosticos-jugadores.json'), rutaWeb = path.join(dirPublico, 'pronosticos.json'), porPartido = (o) => JSON.stringify(o).replace(/},"/g, '},\n"');
  try {
    const primeraVez = !fs.existsSync(path.join(dirPublico, 'pronosticos-jugadores')), p = await pronosticar({ T, cal, actas, plantillas, lesiones: parte, idWeb, nombreWeb, registro: leer(rutaRegistro, {}), registroJugadores: leer(rutaJugadores, {}), anterior: leer(rutaWeb) });
    if (p.cambiado || primeraVez) {
      escribir(rutaRegistro, porPartido(p.registro)); escribir(rutaJugadores, porPartido(p.registroJugadores)); escribir(rutaWeb, p.web);
      for (const [mes, datos] of Object.entries(jugadoresPorMes(p.registroJugadores, actas, idWeb, T.nombre, p.retroJ))) escribir(path.join(dirPublico, 'pronosticos-jugadores', `${mes}.json`), datos);
    }
    console.log(`Pronósticos: ${p.web.proximos.length} partidos con detalle, ${p.cambiado ? 'publicados' : 'sin cambios'} (parte de lesiones: ${p.parte ? `NBA, ${p.parte.emitido}` : 'ESPN'})`);
    const rutaProyeccion = path.join(dirPublico, 'proyecciones.json'), rutaHistoria = path.join(dirPublico, 'proyecciones-historia.json');
    const y = await proyectar({ T, cal, actas, tabla, pesos, motor: p.motor, sesgo: p.sesgo, edad: p.edad, futuro: p.futuro, plantelEn: p.plantelEn, ahora: Date.now(), anterior: leer(rutaProyeccion) });
    if (y.cambiado) {
      // Un punto por día para ver cómo se mueven las opciones de cada equipo.
      const k = (c) => y.web.filas.map((f) => f[y.web.columnas.indexOf(c)]), h = leer(rutaHistoria, { equipos: SIGLAS, columnas: ['dia', 'despues', 'victorias', 'playoffs', 'titulo'], puntos: [] });
      h.puntos = [...h.puntos.filter((x) => x[0] !== y.web.dia), [y.web.dia, 0, k('victorias'), k('playoffs'), k('titulo')]].sort((a, b) => a[0].localeCompare(b[0]));
      escribir(rutaProyeccion, y.web); escribir(rutaHistoria, h);
    }
    // Con qué medias acabará cada jugador. Durante las eliminatorias ya no queda nada que proyectar y se deja lo último.
    if (T.fase === 2) { const ruta = path.join(dirPublico, 'proyecciones-jugadores.json'), f = finalJugadores({ T, actas, plantillas, lesiones: parte, idWeb, nombreWeb, espera: p.espera, ahora: Date.now() }), previo = leer(ruta), sinHora = (w) => JSON.stringify({ ...w, actualizado: null }); if (!previo || sinHora(previo) !== sinHora({ actualizado: null, ...f })) escribir(ruta, { actualizado: new Date().toISOString(), ...f }); }
    const g = publicarGerencia({ dir: dirPublico, C: contratos({ temporada: T.nombre, fin: T.fin, plantillas, idWeb }), plantillas: y.plantillas, proyeccion: y.web, nombres: new Map(plantillas.flatMap((x) => x.jugadores).map((j) => [idWeb(j.espnId), { nombre: nombreWeb(j.espnId, j.nombre), pos: j.posicion, edad: j.edad, experiencia: j.experiencia }])), T, hoy: y.web.dia });
    if (g) console.log(`Contratos y traspasos: ${g}`);
    console.log(`Proyección de la temporada: ${y.cambiado ? 'publicada' : 'sin cambios'} (${y.web.partidosPorJugar} partidos por jugar)`);
  } catch (e) {
    console.error(`Pronósticos no actualizados: ${e.stack}`);
    if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'fallo-pronosticos'), e.message); else process.exitCode = 1;
  }
}
const nombresNba = (pos) => new Map((pos?.jugadores ?? []).map((j) => [j.id, j.nombre])); // con sus acentos: Dončić, Jokić

if (sinNovedades) {
  console.log(`Sin partidos nuevos desde ${previo.actualizado}`);
  const nba = nombresNba(leer(rutaPos));
  await publicarPronosticos((espnId, otro) => nba.get(ids.get(espnId)) ?? nombres[espnId] ?? otro, leer(path.join(dirPublico, 'clasificacion.json'))?.filas);
  process.exit();
}
const tabla = await clasificacion(T.fin);

// 3. Posesiones (pbpstats). Si el servicio no responde se usa la última descarga, con su fecha a la vista ──────────
let pos = leer(rutaPos), avisoPos = null;
const ultimoPartido = validas.map((a) => a.inicio).sort().at(-1);
if (!pos || (Date.now() - Date.parse(pos.fecha) > 5 * HORAS && Date.parse(ultimoPartido) > Date.parse(pos.fecha) - 12 * HORAS)) {
  try { pos = await descargarPosesiones(T.nombre); escribir(rutaPos, pos); } catch (e) { avisoPos = e.message; console.warn(`Aviso: ${e.message}. Se usa la descarga de ${pos?.fecha ?? 'ninguna'}`); }
}

// 4. Quién es quién ───────────────────────────────────────────────────────────────
const acumulado = new Map();
for (const a of validas) for (const x of a.j) { const t = acumulado.get(x[0]) ?? { pts: 0, pj: 0 }; t.pts += x[4]; t.pj++; t.equipo = x[1]; acumulado.set(x[0], t); }
if (pos) {
  const { nuevos, dudosos } = cruzar(ids, [...acumulado].map(([id, t]) => ({ id, nombre: nombres[id], ...t })), pos.jugadores);
  if (nuevos.length) console.log(`Identificados ${nuevos.length} jugadores: ${nuevos.slice(0, 8).join(', ')}${nuevos.length > 8 ? '...' : ''}`);
  if (dudosos.length) console.log(`Sin identificador de la NBA (se usa el de ESPN): ${dudosos.map((d) => d.nombre).join(', ')}`);
}
// Quien está en plantilla y aún no ha jugado se busca por nombre entre los jugadores de otras temporadas, si es único.
const historicos = leer(path.join(TRABAJO, 'nombres-historicos.json'), {}), usados = new Set(ids.values());
for (const j of fichas.values()) {
  if (ids.has(j.espnId) || acumulado.has(j.espnId)) continue;
  const c = (historicos[normalizar(j.nombre)] ?? []).filter((h) => h.hasta >= T.fin - 3 && !usados.has(h.id));
  if (c.length === 1) { ids.set(j.espnId, c[0].id); usados.add(c[0].id); }
}
guardar(ids);

// 5. Cálculo ──────────────────────────────────────────────────────────────────────
const nombreNba = nombresNba(pos);
const nombreWeb = (espnId, otro) => nombreNba.get(ids.get(espnId)) ?? nombres[espnId] ?? otro;
const persona = (espnId) => {
  const f = fichas.get(espnId);
  return {
    id: idWeb(espnId), espnId, nombre: nombreWeb(espnId), pos: f?.posicion ?? null, edad: f?.edad ?? null, novato: f ? f.experiencia === 0 : null,
    ficha: f ? { jersey: f.dorsal, height: f.altura, weight: f.peso, birthDate: f.nacimiento, experience: f.experiencia, college: f.universidad, country: f.pais } : null,
  };
};
const equipoWeb = (abbr) => { const e = porAbbr.get(abbr); return { id: e.id, nombre: e.nombre, conferencia: e.conferencia, division: e.division }; };
const pbpEquipos = pos ? new Map(pos.equipos.map((e) => [e.equipo, { propio: e, rival: pos.rivales.find((r) => r.equipo === e.equipo) }])) : null;
const info = { persona, equipo: equipoWeb, pbp: pos ? new Map(pos.jugadores.map((j) => [j.id, j])) : null, pbpEquipos };
const R = construir(validas, info);
// El equipo que se enseña es el actual: quien ha sido traspasado y aún no ha debutado aparece ya en su nuevo equipo.
for (const j of R.jugadores) { const actual = fichas.get(j.espnId)?.equipo; j.active = !!actual; if (actual && actual !== j.teamId) j.teamId = actual; }

// All-Stars y premios de esta temporada, desde febrero y una vez al día. Si ESPN falla, se queda lo último que se supo.
const rutaPremios = path.join(dirTrabajo, 'reconocimientos.json');
let reconocidos = leer(rutaPremios, { dia: null, jugadores: {} });
if (ahora.slice(0, 7) >= `${T.fin}-02` && reconocidos.dia !== ahora.slice(0, 10)) {
  try { const jugadores = await reconocimientos(T.fin); if (Object.keys(jugadores).length >= Object.keys(reconocidos.jugadores).length) { reconocidos = { dia: ahora.slice(0, 10), jugadores }; escribir(rutaPremios, reconocidos); } } catch (e) { console.warn(`Premios de la temporada: ${e.message}`); }
}
for (const j of R.jugadores) j.awards = reconocidos.jugadores[j.espnId] ?? null;

// 6. Comprobaciones ───────────────────────────────────────────────────────────────
const fallos = comprobar(R, { tabla, partidos: validas.length, pos });
if (fallos.length) {
  console.error(`\nNO se publica nada: ${fallos.length} comprobaciones no cuadran\n- ${fallos.join('\n- ')}`);
  process.exit(1);
}

// 7. Carrera por los premios ──────────────────────────────────────────────────────
const anterior = path.join(PUBLICO, nombreTemporada(T.fin - 1)), estrellas = new Set(), debutantes = new Set(), ganadores = Object.fromEntries(Object.keys(FORMULAS).map((p) => [p, new Map()]));
for (let i = 0; i < 10; i++) { const c = leer(path.join(PUBLICO, 'carreras', `${i}.json`)), k = c?.columnas.indexOf('premios'); for (const [id, j] of Object.entries(c?.jugadores ?? {})) {
  if (j.filas.some((f) => /(^|, )(AS|NBA\d)/.test(f[k] ?? ''))) estrellas.add(id);
  if (j.filas.every((f) => f[0] === nombreTemporada(T.fin - 1))) debutantes.add(id);
  for (const f of j.filas) for (const [, p] of (f[k] ?? '').matchAll(/(?:^|, )(MVP|DPOY|6MOY|ROY|MIP)-1(?=,|$)/g)) { const l = ganadores[p].get(id) ?? []; if (!l.includes(f[0])) l.push(f[0]); ganadores[p].set(id, l); }
} }
const contexto = {
  actas: validas, total: cal.filter((p) => p.tipo === 'regular' && p.cuenta).length, entrenadores: Object.fromEntries(EQUIPOS.map((e, i) => [e.abbr, plantillas[i].entrenador])),
  previos: new Map(desdeColumnas(leer(path.join(anterior, 'jugadores.json'))).filter((j) => j.stats.min >= 300).map((j) => [j.id, { ppg: j.stats.ppg, rpg: j.stats.rpg, apg: j.stats.apg, mpg: j.stats.mpg, ts: j.adv.ts, bpm: j.adv.bpm, novato: debutantes.has(j.id), estrella: estrellas.has(j.id) }])),
  ganadores, anterior: nombreTemporada(T.fin - 1), defensa: (j) => (j.teams?.length > 1 ? null : defensaConYSin(info.pbp?.get(j.id), pbpEquipos?.get(j.teamId))),
  victoriasPrevias: new Map(desdeColumnas(leer(path.join(anterior, 'equipos.json'))).map((e) => [e.id, e.winPct])),
};
const rutaSemanas = path.join(dirTrabajo, 'premios-semanas.json'), semanas = historiaPremios(validas, info, contexto, leer(rutaSemanas, []));

// 8. Escritura ────────────────────────────────────────────────────────────────────
const cab = { temporada: T.nombre, actualizado: ahora, liga: R.liga };
escribir(path.join(dirPublico, 'jugadores.json'), { ...cab, ...enColumnas(R.jugadores) });
escribir(path.join(dirPublico, 'equipos.json'), { ...cab, ...enColumnas(R.equipos) });
escribir(path.join(dirPublico, 'calendario.json'), calendarioWeb);
escribir(path.join(dirPublico, 'clasificacion.json'), { temporada: T.nombre, actualizado: ahora, filas: tabla.map((f) => ({ ...f, id: porAbbr.get(f.equipo).id, nombre: porAbbr.get(f.equipo).nombre })) });
escribir(path.join(dirPublico, 'lesiones.json'), { actualizado: ahora, filas: parte.filas.map(({ espnId, nombre, ...l }) => ({ id: idWeb(espnId), nombre: nombreWeb(espnId, nombre), ...l })) });
escribir(path.join(dirPublico, 'plantillas.json'), { actualizado: ahora, equipos: Object.fromEntries(EQUIPOS.map((e, i) => [e.abbr, { entrenador: plantillas[i].entrenador, jugadores: plantillas[i].jugadores.map(({ equipo, salario, anos, ...j }) => ({ id: idWeb(j.espnId), ...j, nombre: nombreWeb(j.espnId, j.nombre) })) }])) });

escribir(rutaSemanas, semanas);
escribir(path.join(dirPublico, 'premios.json'), { temporada: T.nombre, actualizado: ahora, partidos: validas.length, ...carreraPremios(R, contexto), semanas });

// Partido a partido de cada jugador, en un archivo por equipo.
const TL = COLUMNAS.filter((c) => c !== 'id' && c !== 'equipo'), registro = new Map(EQUIPOS.map((e) => [e.abbr, { columnas: ['partido', ...TL], partidos: [], jugadores: {} }]));
for (const a of [...validas].sort((x, y) => x.inicio.localeCompare(y.inicio))) {
  for (const [eq, rival, casa, pf, pc] of [[a.local, a.visitante, 1, a.ptsL, a.ptsV], [a.visitante, a.local, 0, a.ptsV, a.ptsL]]) {
    const r = registro.get(eq), n = r.partidos.push([a.id, a.dia, rival, casa, pf, pc]) - 1;
    for (const x of a.j) if (x[1] === eq) (r.jugadores[idWeb(x[0])] ??= []).push([n, ...x.slice(2)]);
  }
}
for (const [eq, r] of registro) escribir(path.join(dirPublico, 'registro', `${eq}.json`), r);

// Proyección a cinco años de cada jugador.
const historia = leer(path.join(PUBLICO, 'curvas.json'));
if (historia) escribir(path.join(dirPublico, 'desarrollo.json'), { temporada: T.nombre, actualizado: ahora, ...desarrollo(historia, { jugadores: R.jugadores, equipos: R.equipos, plantilla: [...fichas.keys()].map(idWeb), fin: T.fin }) });

const temporadas = fs.readdirSync(PUBLICO).filter((d) => /^\d{4}-\d\d$/.test(d) && fs.existsSync(path.join(PUBLICO, d, 'jugadores.json'))).sort().reverse();
escribir(rutaEstado, {
  temporada: T.nombre, fase: T.fase, actualizado: ahora, partidos: validas.length, ultimoPartido, temporadas,
  fuentes: { partidos: { nombre: 'ESPN', fecha: ahora }, posesiones: { nombre: 'pbpstats.com', fecha: pos?.fecha ?? null, aviso: avisoPos ? 'El servicio no ha respondido en la última actualización' : null } },
});
console.log(`\nPublicado ${T.nombre}: ${R.jugadores.length} jugadores, ${R.equipos.length} equipos, ${validas.length} partidos (último: ${ultimoPartido})`);

// 9. Pronósticos ─────────────────────────────────────────────────────────────────────
await publicarPronosticos(nombreWeb, tabla);
