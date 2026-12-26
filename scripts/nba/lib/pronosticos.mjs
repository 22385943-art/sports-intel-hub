/**
 * Pronósticos de los partidos que vienen y marcador de aciertos frente a la línea de cierre.
 *
 * Regla de honradez: un pronóstico se puede corregir hasta que empieza el partido; después queda congelado para siempre
 * con la hora en que se calculó, y el historial público del repositorio lo demuestra. Los partidos jugados antes de que
 * existiera el pronóstico se examinan a posteriori, siempre con lo que se sabía ese día, y se cuentan aparte. Lo mismo
 * vale para las estadísticas de cada jugador, que se comparan con las líneas de la casa vistas antes de empezar.
 */
import path from 'node:path';
import { EQUIPOS } from './equipos.mjs';
import { fechaEste, nombreTemporada } from './espn.mjs';
import { normalizar } from './identidades.mjs';
import { TRABAJO, escribir, leer, leerLineas } from './almacen.mjs';
import { crearIndividuales, hecho, INDIVIDUALES, puntosPrevistos, repartirPuntos, tasas } from './individuales.mjs';
import { lineasDe } from './lineas.mjs';
import { aportes, campana, crearMotor, desdeActa, desglose, disponibles, pronostico } from './prediccion.mjs';
import { ultimoParte } from './parte.mjs';
import { alMenos, reparto } from './reparto.mjs';
import { DERIVA, recorte } from './simulacion.mjs';

const AQUI = import.meta.dirname, HORA = 3600_000, DIA = 24 * HORA;
export const pesos = leer(path.join(AQUI, 'pesos-partidos.json')), medido = leer(path.join(AQUI, 'disponibilidad.json')), pesosJugadores = leer(path.join(AQUI, 'pesos-jugadores.json'));
const redondo = (x, d) => Number(x.toFixed(d)), numeroDia = (dia) => Math.round(Date.parse(dia) / DIA);
/** Días con detalle por jugador: más allá no hay partes de lesiones y el detalle sería humo. */
const DETALLE = 3;
/** Horas antes del partido desde las que se apuntan los pronósticos de cada jugador y se buscan las líneas de la casa. */
const VISPERA = 36;

const COLUMNAS_JUGADOR = ['id', 'nombre', 'pos', 'minutos', 'prob', 'estado', 'motivo', 'margenMin', 'totalMin', ...INDIVIDUALES];

/** Motor con todo lo aprendido hasta el final de la temporada anterior. Al cambiar de temporada se rehace con sus actas. */
function motorInicial(fin, idWeb) {
  const ruta = (f) => path.join(TRABAJO, 'prediccion', `estado-${nombreTemporada(f)}.json`), guardado = leer(ruta(fin - 1));
  if (guardado) return crearMotor(guardado);
  const actas = leerLineas(path.join(TRABAJO, nombreTemporada(fin - 1), 'actas.jsonl'));
  if (!actas.length) throw new Error(`Falta el estado del predictor al final de ${nombreTemporada(fin - 1)}`);
  const motor = motorInicial(fin - 1, idWeb), G = enOrden(actas.map((a) => desdeActa(a, fin - 1, { id: idWeb })));
  for (const g of G) { const f = motor.previa(g, disponibles(g)); pronostico(f, pesos); motor.tras(g, f.q); }
  escribir(ruta(fin - 1), { hasta: actas.map((a) => a.dia).sort().at(-1), ...motor.guardar(G.at(-1).dia) });
  return motor;
}
const enOrden = (G) => G.sort((a, b) => a.dia - b.dia || a.id.localeCompare(b.id));

/** Probabilidad de que juegue alguien, según el parte oficial o, si aún no hay, según ESPN. */
function disponibilidad(j, { equipo, dia, faltanHoras, parte, lesion, visto }) {
  const cuando = medido[faltanHoras < 14 ? 'mismoDia' : 'vispera'], segun = (estado, motivo, fuente) => ({ prob: cuando[estado]?.juega ?? 1, estado, motivo, fuente });
  if (parte) {
    const f = parte.get(normalizar(j.nombre));
    return f ? segun(f.estado, f.motivo, 'NBA') : { prob: 1, estado: null };
  }
  if (lesion) {
    const dicho = lesion.detalle?.match(/\b(probable|questionable|doubtful)\b/i)?.[1], motivo = lesion.tipo;
    if (dicho && (!lesion.vuelta || lesion.vuelta <= dia)) return segun(dicho[0].toUpperCase() + dicho.slice(1).toLowerCase(), motivo, 'ESPN');
    if (lesion.estado !== 'Out') return segun('Questionable', motivo, 'ESPN');
    return lesion.vuelta && lesion.vuelta <= dia ? segun('Questionable', motivo, 'ESPN') : { prob: 0, estado: 'Out', motivo, fuente: 'ESPN' }; // ESPN estima cuándo vuelve
  }
  return visto ? { prob: 1, estado: null } : { prob: .1, estado: 'Out', motivo: 'Not with the team lately', fuente: null }; // en la G League o sin sitio en el equipo
}

/**
 * Quién se espera que esté a más de tres días vista. Un lesionado cuenta desde la fecha en que se le espera, con menos
 * seguridad los primeros días. A los demás no se les descuenta nada: las bajas que surgirán afectan a todos por igual y
 * ya están en la incertidumbre de cada equipo.
 */
function lejana(lesion, visto, dia) {
  if (!lesion) return { prob: visto ? 1 : .1, pleno: true };
  const desde = lesion.vuelta ? numeroDia(dia) - numeroDia(lesion.vuelta) : -1;
  if (desde < 0) return { prob: 0 };
  return lesion.estado !== 'Out' ? { prob: 1, pleno: true } : desde < 10 ? { prob: .6 } : { prob: .9, pleno: true };
}

/**
 * Pasa las actas de la temporada por el motor y apunta qué habría dicho antes de cada una. En las estadísticas de cada
 * jugador compara su error con el de la media de la temporada, en quien juega 20 minutos o más y lleva diez partidos.
 */
export function examinar(motor, actas, fin, { neutral, idWeb, edad }) {
  const ind = crearIndividuales(pesosJugadores.media), marcha = new Map(), errores = INDIVIDUALES.map(() => [0, 0]); let actuaciones = 0;
  const b = [...pesos.sesgo.inicial], G = enOrden(actas.map((a) => desdeActa(a, fin, { neutral: neutral.get(a.id), id: idWeb }))), retro = new Map(), retroJ = {}; let cola = [], dia = 0;
  const cerrarDia = () => { for (const [casa, dm, dt] of cola) { if (casa) b[0] += pesos.sesgo.ritmo[0] * (dm - b[0]); b[1] += pesos.sesgo.ritmo[1] * (dt - b[1]); } cola = []; };
  for (const g of G) {
    if (g.dia !== dia) { cerrarDia(); dia = g.dia; }
    const f = motor.previa(g, disponibles(g), edad), p = pronostico(f, pesos, b), casa = g.neutral ? 0 : 1, lineas = esperado(f, tasas(ind.previa(f, g, motor.liga), p, pesosJugadores), p), jugo = new Map(g.j.filter((x) => x[3] > 0).map((x) => [x[0], x]));
    f.j.forEach((l, z) => l.forEach(({ id }, i) => { const m = marcha.get(id), x = jugo.get(id); if (!x || g.tipo !== 'regular' || !(m?.n >= 10 && m.min / m.n >= 20)) return; actuaciones++; hecho(x).forEach((y, k) => { errores[k][0] += Math.abs(lineas[z][i][k] - y); errores[k][1] += Math.abs(m.s[k] / m.n - y); }); }));
    for (const [id, x] of jugo) { const m = marcha.get(id) ?? marcha.set(id, { n: 0, min: 0, s: Array(INDIVIDUALES.length).fill(0) }).get(id); m.n++; m.min += x[3]; hecho(x).forEach((y, k) => { m.s[k] += y; }); }
    retroJ[g.id] = filasDe(f, lineas, null); ind.tras(g, f);
    cola.push([casa, g.pL - g.pV - (p.margen - casa * b[0]), g.pL + g.pV - (p.total - b[1])]); motor.tras(g, f.q);
    retro.set(g.id, { prob: redondo(p.prob, 4), margen: redondo(p.margen, 1), total: redondo(p.total, 1) });
  }
  cerrarDia();
  return { retro, retroJ, sesgo: b, ind, jugadores: { actuaciones, errores: Object.fromEntries(INDIVIDUALES.map((s, k) => [s, { modelo: redondo(errores[k][0] / (actuaciones || 1), 3), media: redondo(errores[k][1] / (actuaciones || 1), 3) }])) } };
}
/** Estadísticas esperadas de cada jugador, sin saber si juega: ya cuentan su probabilidad. Los puntos suman los del equipo. */
export function esperado(f, por36, q) {
  const puntos = puntosPrevistos(q);
  return f.min.map((min, z) => { const pts = repartirPuntos(min, por36[z].map((x) => x[0]), puntos[z]); return min.map((m, i) => por36[z][i].map((x, k) => (k ? m * x / 36 : pts[i]))); });
}

/**
 * Partidos ya jugados con lo que se esperaba de cada jugador y lo que hizo, por meses: {'2026-12': archivo}. `antes` son los que
 * se publicaron antes de empezar; los demás salen de `retro`, calculados después con lo que se sabía ese día.
 */
export function jugadoresPorMes(registro, actas, idWeb, temporada, retro = {}) {
  const meses = {}, columnas = ['id', 'lado', 'minutos', ...INDIVIDUALES, 'lineas', 'minutosReal', ...INDIVIDUALES.map((s) => `${s}Real`)];
  for (const a of [...actas].sort((x, y) => x.id.localeCompare(y.id))) {
    const r = registro[a.id], antes = !!r && r.calculado < new Date(a.inicio).toISOString(), filas = antes ? r.j : retro[a.id]; if (!filas) continue;
    const jugo = new Map(a.j.filter((x) => x[3] > 0).map((x) => [idWeb(x[0]), x])), mes = meses[a.dia.slice(0, 7)] ??= { temporada, columnas, antes: [], partidos: {} }; if (antes) mes.antes.push(a.id);
    mes.partidos[a.id] = filas.map(([id, z, min, , ...v]) => { const x = jugo.get(id); return [id, z, min, ...v, ...(x ? [redondo(x[3], 1), ...hecho(x)] : Array(1 + INDIVIDUALES.length).fill(null))]; });
  }
  return meses;
}

/** Estadísticas de jugadores dichas antes de empezar frente a las líneas de la casa, en los partidos ya jugados. */
function marcadorJugadores(registro, actas, idWeb) {
  const o = Object.fromEntries(INDIVIDUALES.map((s) => [s, { lineas: 0, error: 0, errorCasa: 0, brier: 0, brierCasa: 0, aciertos: 0, aciertosCasa: 0 }])); let partidos = 0, desde = null;
  for (const a of actas) {
    const r = registro[a.id]; if (!r || r.calculado >= new Date(a.inicio).toISOString()) continue;
    const jugo = new Map(a.j.filter((x) => x[3] > 0).map((x) => [idWeb(x[0]), hecho(x)])); partidos++; desde = desde && desde < a.dia ? desde : a.dia;
    for (const j of r.j) { const y = jugo.get(j[0]), l = j[4 + INDIVIDUALES.length]; if (y && l) INDIVIDUALES.forEach((s, k) => { if (!l[s]) return; const [linea, casa] = l[s], mia = alMenos(reparto(j[4 + k], pesosJugadores.anchura[s]), Math.floor(linea) + 1), si = y[k] > linea ? 1 : 0, t = o[s]; t.lineas++; t.error += Math.abs(j[4 + k] - y[k]); t.errorCasa += Math.abs(linea - y[k]); t.brier += (mia - si) ** 2; t.brierCasa += (casa - si) ** 2; t.aciertos += (mia > .5) === !!si; t.aciertosCasa += (casa > .5) === !!si; }); }
  }
  for (const t of Object.values(o)) for (const k of ['error', 'errorCasa', 'brier', 'brierCasa']) t[k] = t.lineas ? redondo(t[k] / t.lineas, 4) : null;
  return { partidos, desde, estadisticas: o };
}

const implicita = (ml) => (ml < 0 ? -ml / (100 - ml) : 100 / (100 + ml));
/** Línea de la casa en los mismos términos que el pronóstico: probabilidad del local sin comisión, margen y total. */
export function linea(c) {
  if (!c || c.handicap === null) return null;
  const p = c.mlL && c.mlV ? implicita(c.mlL) / (implicita(c.mlL) + implicita(c.mlV)) : campana(-c.handicap / pesos.margen.desvioProb);
  return { prob: redondo(p, 4), margen: -c.handicap, total: c.total };
}

/**
 * Pronostica los partidos que quedan. `registro` guarda lo último que se dijo de cada partido antes de empezar y
 * `anterior` es el archivo publicado. No escribe nada: devuelve los dos archivos nuevos y si hay algo que publicar.
 */
export async function pronosticar({ T, cal, actas, plantillas, lesiones, idWeb, nombreWeb, registro: previos = {}, registroJugadores: previosJ = {}, anterior = null, ahora = Date.now(), pedirParte = ultimoParte, pedirLineas = lineasDe }) {
  const registro = { ...previos }, registroJ = { ...previosJ }, hoy = new Date(ahora).toISOString();
  const jugadores = new Map(EQUIPOS.map((e, i) => [e.abbr, plantillas[i].jugadores.map((j) => ({ ...j, id: idWeb(j.espnId), nombre: nombreWeb(j.espnId, j.nombre) }))]));
  const edades = new Map([...jugadores.values()].flat().map((j) => [j.id, j.edad])), edad = (id) => edades.get(id);
  const neutral = new Map(cal.map((p) => [p.id, p.neutral])), motor = motorInicial(T.fin, idWeb), { retro, retroJ, sesgo, ind, jugadores: temporada } = examinar(motor, actas, T.fin, { neutral, idWeb, edad });

  // Quién ha estado con el equipo en sus cinco últimos partidos, haya jugado o no.
  const vistos = new Map(EQUIPOS.map((e) => [e.abbr, new Set()])), ultimas = [...actas].sort((a, b) => b.inicio.localeCompare(a.inicio));
  for (const e of EQUIPOS) for (const a of ultimas.filter((x) => x.local === e.abbr || x.visitante === e.abbr).slice(0, 5)) for (const [id, eq] of [...a.j, ...a.np]) if (eq === e.abbr) vistos.get(e.abbr).add(idWeb(id));
  const enActivo = new Set(ultimas.filter((a) => ahora - Date.parse(a.inicio) < 15 * DIA).flatMap((a) => a.j.map((x) => idWeb(x[0]))));
  const lesion = new Map(lesiones.filas.map((l) => [idWeb(l.espnId), l])), visto = (eq, id) => vistos.get(eq).has(id) || enActivo.has(id), hoyDia = numeroDia(fechaEste(hoy));
  const plantelEn = (eq, dia) => jugadores.get(eq).map((j) => ({ id: j.id, ...lejana(lesion.get(j.id), visto(eq, j.id), dia) }));

  const pendientes = cal.filter((p) => p.estado === 'pendiente' || p.estado === 'en juego').sort((a, b) => a.inicio.localeCompare(b.inicio));
  const parte = pendientes.some((p) => Date.parse(p.inicio) - ahora < 36 * HORA) ? await pedirParte(ahora) : null;
  const proximos = [], resto = [], futuro = [], espera = new Map();
  /** Suma lo que se espera de cada uno en los partidos de temporada regular que quedan: [partidos, minutos, estadísticas...]. */
  const sumar = (p, f, e) => { if (p.tipo === 'regular' && p.cuenta) f.j.forEach((l, z) => l.forEach((j, i) => { if (!(j.prob > .02)) return; const s = espera.get(j.id) ?? espera.set(j.id, Array(2 + INDIVIDUALES.length).fill(0)).get(j.id); s[0] += j.prob; s[1] += f.min[z][i]; e[z][i].forEach((x, k) => { s[2 + k] += x; }); })); };
  /** Lo publicado la última vez, si el archivo tiene las mismas columnas que ahora. */
  const publicado = new Map(anterior?.columnasJugador?.join() === COLUMNAS_JUGADOR.join() ? anterior.proximos.map((x) => [x.id, x]) : []);
  for (const p of pendientes) {
    const faltanHoras = (Date.parse(p.inicio) - ahora) / HORA, g = { fin: T.fin, dia: numeroDia(p.dia), L: p.local, V: p.visitante, neutral: !!p.neutral, tipo: p.tipo };
    if (faltanHoras >= DETALLE * 24) {
      // Lejos: con lo que se sabe hoy, las diferencias entre equipos encogen y la incertidumbre crece con los días.
      const dias = g.dia - hoyDia, f = motor.previa(g, [p.visitante, p.local].map((eq) => plantelEn(eq, p.dia)), edad, hoyDia), q = pronostico(f, pesos, sesgo), { cancha } = desglose(f, pesos, sesgo, q);
      const margen = p.tipo === 'regular' ? cancha + recorte(dias) * (q.margen - cancha) : q.margen, prob = campana(margen / Math.sqrt(pesos.margen.desvioProb ** 2 + 2 * DERIVA.dia * dias));
      resto.push([p.id, redondo(prob, 4), redondo(margen, 1), redondo(q.total, 1)]); sumar(p, f, esperado(f, tasas(ind.previa(f, g, motor.liga), q, pesosJugadores), q)); motor.programar(g, prob); if (p.tipo === 'regular' && p.cuenta) futuro.push({ L: p.local, V: p.visitante, margen, dias }); continue;
    }
    const filas = parte?.filas.filter((f) => f.dia === p.dia && f.local === p.local && f.visitante === p.visitante) ?? [];
    const plantel = [p.visitante, p.local].map((eq) => {
      const entregado = filas.length && !parte.sinEntregar.some((s) => s.dia === p.dia && s.equipo === eq), suyo = entregado ? new Map(filas.filter((f) => f.equipo === eq).map((f) => [normalizar(f.jugador.split(', ').reverse().join(' ')), f])) : null;
      return jugadores.get(eq).map((j) => ({ ...j, ...disponibilidad(j, { equipo: eq, dia: p.dia, faltanHoras, parte: suyo, lesion: lesion.get(j.id), visto: visto(eq, j.id) }) }));
    });
    const f = motor.previa(g, plantel, edad), q = pronostico(f, pesos, sesgo), por36 = tasas(ind.previa(f, g, motor.liga), q, pesosJugadores), n = { prob: redondo(q.prob, 4), margen: redondo(q.margen, 1), total: redondo(q.total, 1) };
    const congelado = faltanHoras <= 0, previo = registro[p.id]; sumar(p, f, esperado(f, por36, q));
    // Solo cambia la hora del pronóstico si cambian sus números.
    if (!congelado && (!previo || ['prob', 'margen', 'total'].some((k) => previo[k] !== n[k]))) registro[p.id] = { calculado: hoy, ...n };
    const antes = congelado && publicado.get(p.id);
    if (antes) proximos.push({ ...antes, congelado: true });
    else if (!congelado) {
      const lineas = faltanHoras < VISPERA ? await lineasPorJugador(p.id, pedirLineas, idWeb) ?? publicado.get(p.id)?.lineas ?? null : null;
      if (faltanHoras < VISPERA) registroJ[p.id] = apuntar(registroJ[p.id], hoy, f, esperado(f, por36, q), lineas);
      // El efecto de las bajas es la diferencia con el mismo partido y las dos plantillas sanas.
      const sanos = plantel.map((l) => l.map((j) => ({ ...j, prob: j.fuente ? 1 : j.prob }))), fs = motor.previa(g, sanos, edad), qs = pronostico(fs, pesos, sesgo), d = desglose(fs, pesos, sesgo, qs), v = aportes(f, pesos);
      const suma = f.j.map((l, z) => l.reduce((t, _, i) => [t[0] + f.min[z][i] * v[z][i].margen, t[1] + f.min[z][i] * v[z][i].total], [0, 0]));
      const lado = (z) => plantel[z].map((j, i) => ({ j, i, m: crudo(f.j[z][i]) })).sort((a, b) => b.m - a.m).map(({ j, i, m }) => [j.id, j.nombre, j.posicion, redondo(m, 2), j.prob, j.estado, j.motivo ?? null, redondo(v[z][i].margen, 5), redondo(v[z][i].total, 5), ...por36[z][i].map((x) => redondo(x, 2))]);
      proximos.push({
        id: p.id, calculado: registro[p.id].calculado, ...n, parte: filas.length ? parte.emitido : null,
        porque: { calidad: redondo(d.calidad, 1), cancha: redondo(d.cancha, 1), descanso: redondo(d.descanso, 1), bajas: redondo(q.margen - qs.margen, 1) },
        base: [redondo(q.margen - suma[1][0] + suma[0][0], 4), redondo(q.total - suma[0][1] - suma[1][1], 4)], ritmo: redondo(f.ritmo, 1), local: lado(1), visitante: lado(0), lineas,
      });
    }
    motor.programar(g, q.prob); if (p.tipo === 'regular' && p.cuenta) futuro.push({ L: p.local, V: p.visitante, margen: q.margen, dias: Math.max(0, g.dia - hoyDia) });
  }

  // Marcador: lo que se dijo antes de cada partido, lo que decía el mercado al cierre y lo que pasó.
  const jugados = [...actas].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id)).map((a) => {
    const r = registro[a.id], directo = r && r.calculado < new Date(a.inicio).toISOString(), p = directo ? r : retro.get(a.id), c = linea(a.cuotas);
    return [a.id, directo ? 1 : 0, p.prob, p.margen, p.total, c?.prob ?? null, c?.margen ?? null, c?.total ?? null, a.ptsL - a.ptsV, a.ptsL + a.ptsV];
  });
  const web = {
    temporada: T.nombre, modelo: { aprendido: pesos.aprendido, partidos: pesos.partidos, desvio: pesos.margen.desvio, desvioProb: pesos.margen.desvioProb, desvioTotal: pesos.total.desvio, disponibilidad: medido }, casa: 'DraftKings',
    columnasJugador: COLUMNAS_JUGADOR, proximos,
    individuales: { aprendido: pesosJugadores.aprendido, actuaciones: pesosJugadores.actuaciones, anchura: pesosJugadores.anchura, relevo: Object.fromEntries(Object.entries(pesosJugadores.contexto).map(([s, c]) => [s, redondo(c.at(-1), 3)])), examen: { ...pesosJugadores.examen, nueva: undefined, hasta: pesosJugadores.examen.nueva?.hasta ?? null }, temporada, directo: marcadorJugadores(registroJ, actas, idWeb) },
    columnasResto: ['id', 'prob', 'margen', 'total'], resto, columnasJugados: ['id', 'directo', 'prob', 'margen', 'total', 'lineaProb', 'lineaMargen', 'lineaTotal', 'margenReal', 'totalReal'], jugados, examen: pesos.examen,
  };
  const fallos = revisar(web, pendientes, ahora);
  if (fallos.length) throw new Error(`Pronósticos incoherentes, no se publican: ${fallos.slice(0, 5).join('; ')}`);
  // Sin novedades no hay nada que publicar: así el historial no se llena de versiones iguales.
  const sinHoras = (w) => JSON.stringify({ ...w, actualizado: null, proximos: w.proximos.map(({ parte: _, ...p }) => p) });
  return { motor, sesgo, edad, futuro, plantelEn, espera, retroJ, registro, registroJugadores: registroJ, web: { actualizado: hoy, ...web }, cambiado: !anterior || sinHoras(anterior) !== sinHoras({ actualizado: null, ...web }), parte };
}

/** Comprobaciones antes de publicar: valores posibles, coherentes entre sí y ningún pronóstico hecho con el partido empezado. */
export function revisar(web, pendientes, ahora) {
  const mal = [], inicio = new Map(pendientes.map((p) => [p.id, Date.parse(p.inicio)])), raro = ({ prob, margen, total }) => !(prob > 0 && prob < 1 && Math.abs(margen) < 40 && total > 160 && total < 300) || (Math.abs(margen) >= .1 && (margen > 0) !== (prob > .5));
  for (const p of web.proximos) {
    if (raro(p)) mal.push(`${p.id}: ${p.prob} ${p.margen} ${p.total}`);
    if (Date.parse(p.calculado) >= inicio.get(p.id)) mal.push(`${p.id}: calculado con el partido empezado`);
    if (Math.abs(Object.values(p.porque).reduce((a, b) => a + b, 0) - p.margen) > .25) mal.push(`${p.id}: las razones no suman el margen`);
    for (const l of [p.local, p.visitante]) { const n = l.reduce((t, j) => t + j[4], 0); if (n < 7) mal.push(`${p.id}: solo ${n.toFixed(1)} jugadores disponibles`); for (const j of l) if (j.slice(9).some((x, k) => !(x >= 0 && x < TOPE_36[k]))) mal.push(`${p.id}: ${j[1]} ${j.slice(9)}`); }
  }
  for (const [id, prob, margen, total] of web.resto) if (raro({ prob, margen, total })) mal.push(`${id}: ${prob} ${margen} ${total}`);
  for (const f of web.jugados) if (raro({ prob: f[2], margen: f[3], total: f[4] })) mal.push(`${f[0]}: ${f[2]} ${f[3]} ${f[4]}`);
  const cerca = pendientes.filter((p) => { const h = (Date.parse(p.inicio) - ahora) / HORA; return h > 0 && h < DETALLE * 24; }).length;
  if (web.proximos.filter((p) => !p.congelado).length !== cerca) mal.push(`${web.proximos.length} pronósticos con detalle para ${cerca} partidos`);
  return mal;
}

/** Más de esto por 36 minutos no lo ha hecho nunca nadie: sería un error. Mismo orden que INDIVIDUALES. */
const TOPE_36 = [50, 28, 20, 9, 6, 9, 9];
/** Líneas de la casa de un partido: {jugador: {pts: [línea, probabilidad de superarla], ...}}. Si fallan, se sigue sin ellas. */
async function lineasPorJugador(id, pedir, idWeb) {
  const l = await pedir(id).catch(() => null); if (!l?.length) return null;
  const o = {}; for (const [atleta, s, linea, prob] of l) (o[idWeb(atleta)] ??= {})[s] = [linea, prob]; return o;
}
/** Una fila por jugador que pisaría la pista cinco minutos o más: [id, lado, minutos, probabilidad, estadísticas..., líneas]. */
const filasDe = (f, esperado, lineas) => f.min.flatMap((min, z) => min.map((m, i) => { const { id, prob } = f.j[z][i]; return prob > .02 && m / prob >= 5 ? [id, z, redondo(m / prob, 1), prob, ...esperado[z][i].map((x) => redondo(x / prob, 2)), lineas?.[id] ?? null] : null; })).filter(Boolean).sort((a, b) => a[1] - b[1] || b[2] - a[2]);
/** Apunta lo que se espera de cada jugador si juega. La hora solo cambia si cambia algún número. */
function apuntar(previo, hoy, f, esperado, lineas) {
  const j = filasDe(f, esperado, lineas);
  return previo && JSON.stringify(previo.j) === JSON.stringify(j) ? previo : { calculado: hoy, j };
}
/** Minutos que jugaría si está disponible, antes de repartir los 240 del equipo. */
const crudo = (p) => p.crudo;
