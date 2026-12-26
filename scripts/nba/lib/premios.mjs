/**
 * Carrera por los premios de la temporada. Los pesos no están puestos a ojo: se aprenden de las votaciones de 30 temporadas
 * (prediccion/premios/aprender.py) y cada lista lleva al lado cuánto ha acertado la fórmula en temporadas que no había visto.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leer } from './almacen.mjs';
import { construir } from './temporada.mjs';

export const PESOS = leer(path.join(path.dirname(fileURLToPath(import.meta.url)), 'pesos-premios.json'));
const r1 = (x) => Math.round(10 * x) / 10;
const presencia = (j, e) => j.stats.gp / e.gp;
const conMinutos = (x, suma, j) => ((x + suma) * j.stats.mpg) / 48;

/** Los mismos rasgos, en el mismo orden, que en `PREMIOS` de aprender.py. `previo`: la temporada anterior del jugador. */
export const FORMULAS = {
  MVP: { rasgos: (j, e) => [conMinutos(j.adv.bpm, 2, j), j.stats.ppg, j.stats.rpg, j.stats.apg, e.winPct, presencia(j, e)], criba: (j) => j.rating.value, tope: 45, minimo65: true },
  DPOY: { rasgos: (j, e) => [j.adv.dbpm, j.stats.bpg, j.stats.spg, j.stats.rpg, e.adjDef, e.winPct, j.adv.dws / j.stats.gp, presencia(j, e)], criba: (j) => conMinutos(j.adv.dbpm, 1, j), tope: 60, minimo65: true },
  '6MOY': { rasgos: (j, e) => [j.stats.ppg, j.adv.bpm, e.winPct, presencia(j, e)], criba: (j) => j.rating.value, tope: 45, puede: (j) => j.stats.gs !== null && j.stats.gs < j.stats.gp / 2 },
  ROY: { rasgos: (j, e) => [j.stats.ppg, j.stats.rpg, j.stats.apg, j.adv.bpm, presencia(j, e)], criba: (j) => j.rating.value, tope: 45, puede: (j) => j.rookie },
  // Ninguno de los 29 ganadores anteriores había sido All-Star antes: quien ya lo fue no entra.
  MIP: { rasgos: (j, e, a) => [j.stats.ppg - a.ppg, j.adv.bpm, j.stats.ppg, Math.abs((j.age ?? 25) - 24.5), presencia(j, e)], criba: (j) => j.stats.ppg, tope: 120, minimo65: true, puede: (j, a) => !!a && !a.estrella },
};

const puntuar = (premio, x) => { const p = PESOS[premio]; return x.reduce((s, v, i) => s + (p.peso[i] * (v - p.media[i])) / p.desv[i], 0); };
/** Cuántas veces acertó la fórmula con esta parte de la temporada jugada: [ganó el favorito, ganó uno de los tres primeros, temporadas]. */
const cercana = (tabla, parte) => tabla[Object.keys(tabla).sort((a, b) => Math.abs(a - parte) - Math.abs(b - parte))[0]];

/** Reparte el 100 % entre los candidatos. Con pocos partidos jugados las diferencias pesan menos. */
export function probabilidades(premio, lista, parte) {
  const [a, b] = PESOS[premio].escala, tau = Math.max(0.05, a + b * parte), e = lista.map((x) => Math.exp(tau * x.nota)), total = e.reduce((a, b) => a + b, 0);
  return lista.map((x, i) => ({ ...x, prob: (100 * e[i]) / total })).sort((a, b) => b.prob - a.prob);
}

/**
 * Regla de los 65 partidos (convenio de 2023): cuentan los de 20 minutos o más, y hasta dos de entre 15 y 20.
 * Devuelve por jugador cuántos lleva y cuántos se puede perder todavía. Con el margen en negativo ya no puede ganar.
 */
export function regla65(actas, partidosDe) {
  const m = new Map();
  for (const a of actas) for (const x of a.j) { const s = m.get(x[0]) ?? m.set(x[0], { largos: 0, medios: 0 }).get(x[0]); if (x[3] >= 20) s.largos++; else if (x[3] >= 15) s.medios++; }
  return (actaId, equipo) => { const s = m.get(actaId) ?? { largos: 0, medios: 0 }, cuentan = s.largos + Math.min(2, s.medios); return { cuentan, margen: cuentan + 82 - partidosDe(equipo) - 65 }; };
}

/** R: salida de `construir()`. contexto: { previos: Map(id -> { ppg, estrella }), victoriasPrevias: Map(idEquipo -> %), entrenadores: { SIGLAS: nombre }, actas, total } */
export function carreraPremios(R, { previos, victoriasPrevias, entrenadores, actas, total }) {
  const parte = Math.min(1, actas.length / total), equipos = new Map(R.equipos.map((e) => [e.abbreviation, e])), regla = regla65(actas, (eq) => equipos.get(eq).gp);
  const validos = R.jugadores.filter((j) => j.stats.mpg >= 12 && j.stats.gp >= 0.4 * parte * 82), out = {}, fuera = new Map();
  const notas = {};
  for (const [premio, f] of Object.entries(FORMULAS)) {
    const todos = validos.filter((j) => !f.puede || f.puede(j, previos.get(j.id))).sort((a, b) => f.criba(b) - f.criba(a)).slice(0, f.tope)
      .map((j) => ({ id: j.id, nota: puntuar(premio, f.rasgos(j, equipos.get(j.teamId), previos.get(j.id))), ...regla(j.espnId ?? j.id, j.teamId) }));
    const enCarrera = f.minimo65 ? todos.filter((x) => x.margen >= 0) : todos;
    notas[premio] = [...enCarrera].sort((a, b) => b.nota - a.nota);
    const conTodos = probabilidades(premio, todos, parte);
    if (f.minimo65) for (const x of conTodos.slice(0, 10)) if (x.margen < 0 && x.prob >= 1) fuera.set(x.id, { id: x.id, cuentan: x.cuentan, premios: [...(fuera.get(x.id)?.premios ?? []), premio] });
    const [favorito, tres, n] = cercana(PESOS[premio].aciertos, parte);
    out[premio] = { aciertos: { favorito, tres, temporadas: n }, lista: probabilidades(premio, enCarrera, parte).slice(0, 10).map(({ nota, prob, cuentan, margen, id }) => ({ id, prob: r1(prob), ...(f.minimo65 ? { cuentan, margen } : {}), ...(premio === 'MIP' ? { antes: previos.get(id).ppg } : {}) })) };
  }
  // Entrenador del año: porcentaje de victorias y mejora respecto a la temporada anterior.
  const banquillos = R.equipos.map((e) => { const antes = victoriasPrevias.get(e.id) ?? 50; return { equipo: e.abbreviation, entrenador: entrenadores[e.abbreviation] ?? null, pct: e.winPct, antes, nota: puntuar('COTY', [e.winPct, e.winPct - antes]) }; });
  const [favorito, tres, n] = cercana(PESOS.COTY.aciertos, parte);
  out.COTY = { aciertos: { favorito, tres, temporadas: n }, lista: probabilidades('COTY', banquillos, parte).slice(0, 10).map(({ nota, prob, ...x }) => ({ ...x, prob: r1(prob) })) };
  // Mejor en momentos decisivos: el premio existe desde 2022-23, muy poco para aprender qué se vota. Se ordena por puntos anotados, sin probabilidades.
  out.CPOY = { aciertos: null, lista: R.jugadores.filter((j) => j.clutch).sort((a, b) => b.clutch.pts - a.clutch.pts || b.clutch.ts - a.clutch.ts).slice(0, 10).map((j) => ({ id: j.id })) };
  const ideal = (clave, premio, cuantos) => { const [a, de, t] = cercana(PESOS.equipos[clave], parte); return { aciertos: { dentro: a, de, temporadas: t }, lista: notas[premio].slice(0, cuantos).map((x) => ({ id: x.id, margen: x.margen })) }; };
  out['ALL-NBA'] = ideal('ALL-NBA', 'MVP', 15);
  out['ALL-DEFENSE'] = ideal('ALL-DEFENSE', 'DPOY', 10);
  out['ALL-ROOKIE'] = { aciertos: null, lista: notas.ROY.slice(0, 10).map((x) => ({ id: x.id })) };
  return { parte: Math.round(1000 * parte) / 1000, aprendidoDe: PESOS.temporadas, premios: out, fuera: [...fuera.values()] };
}

/** Cómo ha ido cambiando la carrera: la probabilidad de cada candidato al final de cada domingo. Solo calcula las semanas que falten. */
export function historiaPremios(actas, info, contexto, guardada = []) {
  const domingos = [], dias = [...new Set(actas.map((a) => a.dia))].sort(), d = new Date(`${dias[0]}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 28); while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1); // las primeras cuatro semanas no dicen nada
  for (; d.toISOString().slice(0, 10) < dias.at(-1); d.setUTCDate(d.getUTCDate() + 7)) domingos.push(d.toISOString().slice(0, 10));
  return domingos.map((dia) => guardada.find((s) => s.dia === dia) ?? (() => {
    const hasta = actas.filter((a) => a.dia <= dia), C = carreraPremios(construir(hasta, { ...info, pbp: null, pbpEquipos: null }), { ...contexto, actas: hasta });
    return { dia, ...Object.fromEntries(['MVP', 'DPOY', '6MOY', 'ROY', 'MIP'].map((p) => [p, Object.fromEntries(C.premios[p].lista.map((x) => [x.id, x.prob]))])) };
  })());
}
