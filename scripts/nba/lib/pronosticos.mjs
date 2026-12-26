/**
 * Pronósticos de los partidos que vienen y marcador de aciertos frente a la línea de cierre.
 *
 * Regla de honradez: un pronóstico se puede corregir hasta que empieza el partido; después queda congelado para siempre
 * con la hora en que se calculó, y el historial público del repositorio lo demuestra. Los partidos jugados antes de que
 * existiera el pronóstico se examinan a posteriori, siempre con lo que se sabía ese día, y se cuentan aparte.
 */
import path from 'node:path';
import { EQUIPOS } from './equipos.mjs';
import { fechaEste, nombreTemporada } from './espn.mjs';
import { normalizar } from './identidades.mjs';
import { TRABAJO, escribir, leer, leerLineas } from './almacen.mjs';
import { aportes, campana, crearMotor, desdeActa, desglose, disponibles, pronostico, STATS } from './prediccion.mjs';
import { ultimoParte } from './parte.mjs';
import { DERIVA, recorte } from './simulacion.mjs';

const AQUI = import.meta.dirname, HORA = 3600_000, DIA = 24 * HORA;
export const pesos = leer(path.join(AQUI, 'pesos-partidos.json')), medido = leer(path.join(AQUI, 'disponibilidad.json'));
const redondo = (x, d) => Number(x.toFixed(d)), numeroDia = (dia) => Math.round(Date.parse(dia) / DIA);
/** Días con detalle por jugador: más allá no hay partes de lesiones y el detalle sería humo. */
const DETALLE = 3;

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

/** Pasa las actas de la temporada por el motor y apunta qué habría dicho antes de cada una. */
export function examinar(motor, actas, fin, { neutral, idWeb, edad }) {
  const b = [...pesos.sesgo.inicial], G = enOrden(actas.map((a) => desdeActa(a, fin, { neutral: neutral.get(a.id), id: idWeb }))), retro = new Map(); let cola = [], dia = 0;
  const cerrarDia = () => { for (const [casa, dm, dt] of cola) { if (casa) b[0] += pesos.sesgo.ritmo[0] * (dm - b[0]); b[1] += pesos.sesgo.ritmo[1] * (dt - b[1]); } cola = []; };
  for (const g of G) {
    if (g.dia !== dia) { cerrarDia(); dia = g.dia; }
    const f = motor.previa(g, disponibles(g), edad), p = pronostico(f, pesos, b), casa = g.neutral ? 0 : 1;
    cola.push([casa, g.pL - g.pV - (p.margen - casa * b[0]), g.pL + g.pV - (p.total - b[1])]); motor.tras(g, f.q);
    retro.set(g.id, { prob: redondo(p.prob, 4), margen: redondo(p.margen, 1), total: redondo(p.total, 1) });
  }
  cerrarDia();
  return { retro, sesgo: b };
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
export async function pronosticar({ T, cal, actas, plantillas, lesiones, idWeb, nombreWeb, registro: previos = {}, anterior = null, ahora = Date.now(), pedirParte = ultimoParte }) {
  const registro = { ...previos }, hoy = new Date(ahora).toISOString();
  const jugadores = new Map(EQUIPOS.map((e, i) => [e.abbr, plantillas[i].jugadores.map((j) => ({ ...j, id: idWeb(j.espnId), nombre: nombreWeb(j.espnId, j.nombre) }))]));
  const edades = new Map([...jugadores.values()].flat().map((j) => [j.id, j.edad])), edad = (id) => edades.get(id);
  const neutral = new Map(cal.map((p) => [p.id, p.neutral])), motor = motorInicial(T.fin, idWeb), { retro, sesgo } = examinar(motor, actas, T.fin, { neutral, idWeb, edad });

  // Quién ha estado con el equipo en sus cinco últimos partidos, haya jugado o no.
  const vistos = new Map(EQUIPOS.map((e) => [e.abbr, new Set()])), ultimas = [...actas].sort((a, b) => b.inicio.localeCompare(a.inicio));
  for (const e of EQUIPOS) for (const a of ultimas.filter((x) => x.local === e.abbr || x.visitante === e.abbr).slice(0, 5)) for (const [id, eq] of [...a.j, ...a.np]) if (eq === e.abbr) vistos.get(e.abbr).add(idWeb(id));
  const enActivo = new Set(ultimas.filter((a) => ahora - Date.parse(a.inicio) < 15 * DIA).flatMap((a) => a.j.map((x) => idWeb(x[0]))));
  const lesion = new Map(lesiones.filas.map((l) => [idWeb(l.espnId), l])), visto = (eq, id) => vistos.get(eq).has(id) || enActivo.has(id), hoyDia = numeroDia(fechaEste(hoy));
  const plantelEn = (eq, dia) => jugadores.get(eq).map((j) => ({ id: j.id, ...lejana(lesion.get(j.id), visto(eq, j.id), dia) }));

  const pendientes = cal.filter((p) => p.estado === 'pendiente' || p.estado === 'en juego').sort((a, b) => a.inicio.localeCompare(b.inicio));
  const parte = pendientes.some((p) => Date.parse(p.inicio) - ahora < 36 * HORA) ? await pedirParte(ahora) : null;
  const proximos = [], resto = [], futuro = [];
  for (const p of pendientes) {
    const faltanHoras = (Date.parse(p.inicio) - ahora) / HORA, g = { fin: T.fin, dia: numeroDia(p.dia), L: p.local, V: p.visitante, neutral: !!p.neutral, tipo: p.tipo };
    if (faltanHoras >= DETALLE * 24) {
      // Lejos: con lo que se sabe hoy, las diferencias entre equipos encogen y la incertidumbre crece con los días.
      const dias = g.dia - hoyDia, f = motor.previa(g, [p.visitante, p.local].map((eq) => plantelEn(eq, p.dia)), edad, hoyDia), q = pronostico(f, pesos, sesgo), { cancha } = desglose(f, pesos, sesgo, q);
      const margen = p.tipo === 'regular' ? cancha + recorte(dias) * (q.margen - cancha) : q.margen, prob = campana(margen / Math.sqrt(pesos.margen.desvioProb ** 2 + 2 * DERIVA.dia * dias));
      resto.push([p.id, redondo(prob, 4), redondo(margen, 1), redondo(q.total, 1)]); motor.programar(g, prob); if (p.tipo === 'regular' && p.cuenta) futuro.push({ L: p.local, V: p.visitante, margen, dias }); continue;
    }
    const filas = parte?.filas.filter((f) => f.dia === p.dia && f.local === p.local && f.visitante === p.visitante) ?? [];
    const plantel = [p.visitante, p.local].map((eq) => {
      const entregado = filas.length && !parte.sinEntregar.some((s) => s.dia === p.dia && s.equipo === eq), suyo = entregado ? new Map(filas.filter((f) => f.equipo === eq).map((f) => [normalizar(f.jugador.split(', ').reverse().join(' ')), f])) : null;
      return jugadores.get(eq).map((j) => ({ ...j, ...disponibilidad(j, { equipo: eq, dia: p.dia, faltanHoras, parte: suyo, lesion: lesion.get(j.id), visto: visto(eq, j.id) }) }));
    });
    const f = motor.previa(g, plantel, edad), q = pronostico(f, pesos, sesgo), n = { prob: redondo(q.prob, 4), margen: redondo(q.margen, 1), total: redondo(q.total, 1) };
    const congelado = faltanHoras <= 0, previo = registro[p.id];
    // Solo cambia la hora del pronóstico si cambian sus números.
    if (!congelado && (!previo || ['prob', 'margen', 'total'].some((k) => previo[k] !== n[k]))) registro[p.id] = { calculado: hoy, ...n };
    const antes = congelado && anterior?.proximos.find((x) => x.id === p.id);
    if (antes) proximos.push({ ...antes, congelado: true });
    else if (!congelado) {
      // El efecto de las bajas es la diferencia con el mismo partido y las dos plantillas sanas.
      const sanos = plantel.map((l) => l.map((j) => ({ ...j, prob: j.fuente ? 1 : j.prob }))), fs = motor.previa(g, sanos, edad), qs = pronostico(fs, pesos, sesgo), d = desglose(fs, pesos, sesgo, qs), v = aportes(f, pesos);
      const suma = f.j.map((l, z) => l.reduce((t, _, i) => [t[0] + f.min[z][i] * v[z][i].margen, t[1] + f.min[z][i] * v[z][i].total], [0, 0]));
      const lado = (z) => plantel[z].map((j, i) => ({ j, i, m: crudo(f.j[z][i]) })).sort((a, b) => b.m - a.m).map(({ j, i, m }) => [j.id, j.nombre, j.posicion, redondo(m, 2), j.prob, j.estado, j.motivo ?? null, redondo(v[z][i].margen, 5), redondo(v[z][i].total, 5), ...POR_36.map((k) => redondo(k(f.j[z][i].t), 2))]);
      proximos.push({
        id: p.id, calculado: registro[p.id].calculado, ...n, parte: filas.length ? parte.emitido : null,
        porque: { calidad: redondo(d.calidad, 1), cancha: redondo(d.cancha, 1), descanso: redondo(d.descanso, 1), bajas: redondo(q.margen - qs.margen, 1) },
        base: [redondo(q.margen - suma[1][0] + suma[0][0], 4), redondo(q.total - suma[0][1] - suma[1][1], 4)], ritmo: redondo(f.ritmo, 1), local: lado(1), visitante: lado(0),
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
    columnasJugador: ['id', 'nombre', 'pos', 'minutos', 'prob', 'estado', 'motivo', 'margenMin', 'totalMin', ...COLUMNAS_36], proximos,
    columnasResto: ['id', 'prob', 'margen', 'total'], resto, columnasJugados: ['id', 'directo', 'prob', 'margen', 'total', 'lineaProb', 'lineaMargen', 'lineaTotal', 'margenReal', 'totalReal'], jugados, examen: pesos.examen,
  };
  const fallos = revisar(web, pendientes, ahora);
  if (fallos.length) throw new Error(`Pronósticos incoherentes, no se publican: ${fallos.slice(0, 5).join('; ')}`);
  // Sin novedades no hay nada que publicar: así el historial no se llena de versiones iguales.
  const sinHoras = (w) => JSON.stringify({ ...w, actualizado: null, proximos: w.proximos.map(({ parte: _, ...p }) => p) });
  return { motor, sesgo, edad, futuro, plantelEn, registro, web: { actualizado: hoy, ...web }, cambiado: !anterior || sinHoras(anterior) !== sinHoras({ actualizado: null, ...web }), parte };
}

/** Comprobaciones antes de publicar: valores posibles, coherentes entre sí y ningún pronóstico hecho con el partido empezado. */
export function revisar(web, pendientes, ahora) {
  const mal = [], inicio = new Map(pendientes.map((p) => [p.id, Date.parse(p.inicio)])), raro = ({ prob, margen, total }) => !(prob > 0 && prob < 1 && Math.abs(margen) < 40 && total > 160 && total < 300) || (Math.abs(margen) >= .1 && (margen > 0) !== (prob > .5));
  for (const p of web.proximos) {
    if (raro(p)) mal.push(`${p.id}: ${p.prob} ${p.margen} ${p.total}`);
    if (Date.parse(p.calculado) >= inicio.get(p.id)) mal.push(`${p.id}: calculado con el partido empezado`);
    if (Math.abs(Object.values(p.porque).reduce((a, b) => a + b, 0) - p.margen) > .25) mal.push(`${p.id}: las razones no suman el margen`);
    for (const l of [p.local, p.visitante]) { const n = l.reduce((t, j) => t + j[4], 0); if (n < 7) mal.push(`${p.id}: solo ${n.toFixed(1)} jugadores disponibles`); }
  }
  for (const [id, prob, margen, total] of web.resto) if (raro({ prob, margen, total })) mal.push(`${id}: ${prob} ${margen} ${total}`);
  for (const f of web.jugados) if (raro({ prob: f[2], margen: f[3], total: f[4] })) mal.push(`${f[0]}: ${f[2]} ${f[3]} ${f[4]}`);
  const cerca = pendientes.filter((p) => { const h = (Date.parse(p.inicio) - ahora) / HORA; return h > 0 && h < DETALLE * 24; }).length;
  if (web.proximos.filter((p) => !p.congelado).length !== cerca) mal.push(`${web.proximos.length} pronósticos con detalle para ${cerca} partidos`);
  return mal;
}

const S = Object.fromEntries(STATS.map((s, i) => [s, i]));
const COLUMNAS_36 = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'tpm'];
const POR_36 = [(t) => t[S.pts], (t) => t[S.orb] + t[S.drb], (t) => t[S.ast], (t) => t[S.stl], (t) => t[S.blk], (t) => t[S.tov], (t) => t[S.tpm]];
/** Minutos que jugaría si está disponible, antes de repartir los 240 del equipo. */
const crudo = (p) => p.crudo;
