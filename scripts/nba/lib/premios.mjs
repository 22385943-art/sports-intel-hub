/**
 * Carrera por los premios de la temporada. Los pesos no están puestos a ojo: se aprenden de las votaciones de 30 temporadas
 * (prediccion/premios/aprender.py) y cada lista lleva al lado cuánto ha acertado la fórmula en temporadas que no había visto.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leer } from './almacen.mjs';
import { contextoRasgos, impactoEnElEquipo, rasgos } from './impacto.mjs';
import { construir } from './temporada.mjs';

export const PESOS = leer(path.join(path.dirname(fileURLToPath(import.meta.url)), 'pesos-premios.json'));
/** Cambia cuando cambian los pesos: sirve para saber si las semanas guardadas se calcularon con las fórmulas de ahora. */
export const VERSION = createHash('sha1').update(JSON.stringify(PESOS)).digest('hex').slice(0, 8);
const r1 = (x) => Math.round(10 * x) / 10;
const por48 = (x, j) => (x * j.stats.mpg) / 48;

/** Quién entra en cada carrera, igual que en `PREMIOS` de aprender.py. Lo que pesa cada cosa está en pesos-premios.json. `previo`: la temporada anterior del jugador. */
export const FORMULAS = {
  MVP: { criba: (j) => j.rating.value, tope: 45, minimo65: true },
  DPOY: { criba: (j) => por48(j.adv.dbpm + 1, j), tope: 60, minimo65: true },
  '6MOY': { criba: (j) => j.rating.value, tope: 45, puede: (j) => j.stats.gs !== null && j.stats.gs < j.stats.gp / 2 },
  ROY: { criba: (j) => j.rating.value, tope: 45, puede: (j) => j.rookie },
  // Ninguno de los 29 ganadores anteriores había sido All-Star antes: quien ya lo fue no entra.
  MIP: { criba: (j) => j.stats.ppg, tope: 120, minimo65: true, puede: (j, a) => !!a && !a.estrella },
};

const tipico = (p, i, v) => (v - p.media[i]) / p.desv[i];
const puntuar = (premio, x) => { const p = PESOS[premio]; return x.reduce((s, v, i) => s + p.peso[i] * tipico(p, i, v), 0); };
/** Nota de una faceta (tapones, victorias...): media de sus estadísticas, cada una en desviaciones respecto a un candidato medio. */
const AL_REVES = new Set(['topg', 'tovPct', 'puesto', 'drtg', 'segundo']);
const notaFaceta = (premio, faceta, x) => { const p = PESOS[premio]; return p.facetas[faceta].rasgos.reduce((s, r) => { const i = p.rasgos.indexOf(r); return s + (AL_REVES.has(r) ? -1 : 1) * tipico(p, i, x[i]); }, 0); };
/** De 0 a 100, en qué lugar queda una nota entre las de todos los candidatos. */
const lugar = (v, todas) => Math.round((100 * (todas.filter((x) => x < v).length + (todas.filter((x) => x === v).length - 1) / 2)) / Math.max(1, todas.length - 1));
/** Puntos encajados por 100 posesiones con él en la pista y sin él. Solo para quien no ha cambiado de equipo. */
export function defensaConYSin(pbp, equipo) {
  if (!pbp || !equipo || pbp.onDef === null) return null;
  const fuera = equipo.propio.posDef - pbp.posDef;
  return pbp.posDef < 200 || fuera < 200 ? null : { on: r1(pbp.onDef), off: r1((100 * (equipo.rival.pts - (pbp.onDef * pbp.posDef) / 100)) / fuera) };
}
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

/** R: salida de `construir()`. contexto: { previos: Map(id -> { ppg, rpg, apg, mpg, ts, bpm, estrella }), ganadores: { premio: Map(id -> [temporadas ganadas]) }, anterior: temporada pasada, defensa: (j) -> { on, off } | null, victoriasPrevias: Map(idEquipo -> %), entrenadores: { SIGLAS: nombre }, actas, total } */
export function carreraPremios(R, { previos, ganadores, anterior, victoriasPrevias, entrenadores, actas, total, defensa }) {
  const parte = Math.min(1, actas.length / total), equipos = new Map(R.equipos.map((e) => [e.abbreviation, e])), regla = regla65(actas, (eq) => equipos.get(eq).gp);
  const validos = R.jugadores.filter((j) => j.stats.mpg >= 12 && j.stats.gp >= 0.4 * parte * 82), out = {}, fuera = new Map();
  const notas = {}, impacto = impactoEnElEquipo(actas), liga = contextoRasgos(R), deActa = (j) => impacto.get(j.espnId ?? j.id);
  const todo = new Map(validos.map((j) => [j.id, rasgos(j, equipos.get(j.teamId), deActa(j), previos.get(j.id), liga)]));
  /** Lo que se enseña de cada candidato además de sus estadísticas: qué le pasa al equipo con y sin él. */
  const caso = (id) => { const j = validos.find((x) => x.id === id), x = deActa(j), d = defensa?.(j) ?? null; return { ...(x ? { pm: x.pm, on: x.on, off: x.off, con: x.con, sin: x.sin } : {}), ...(d ? { defOn: d.on, defOff: d.off } : {}) }; };
  for (const [premio, f] of Object.entries(FORMULAS)) {
    const todos = validos.filter((j) => !f.puede || f.puede(j, previos.get(j.id))).sort((a, b) => f.criba(b) - f.criba(a)).slice(0, f.tope)
      .map((j) => {
        const gano = ganadores[premio].get(j.id) ?? [], r = { ...todo.get(j.id), vigente: gano.includes(anterior) ? 1 : 0, ganados: gano.length }, x = PESOS[premio].rasgos.map((k) => r[k]);
        return { id: j.id, x, nota: puntuar(premio, x), ...regla(j.espnId ?? j.id, j.teamId) };
      });
    const claves = Object.keys(PESOS[premio].facetas), porFaceta = claves.map((k) => todos.map((c) => notaFaceta(premio, k, c.x)));
    todos.forEach((c, i) => { c.facetas = porFaceta.map((l) => lugar(l[i], l)); });
    const enCarrera = f.minimo65 ? todos.filter((x) => x.margen >= 0) : todos;
    notas[premio] = [...enCarrera].sort((a, b) => b.nota - a.nota);
    const conTodos = probabilidades(premio, todos, parte);
    if (f.minimo65) for (const x of conTodos.slice(0, 10)) if (x.margen < 0 && x.prob >= 1) fuera.set(x.id, { id: x.id, cuentan: x.cuentan, premios: [...(fuera.get(x.id)?.premios ?? []), premio] });
    const [favorito, tres, n] = cercana(PESOS[premio].aciertos, parte);
    out[premio] = { aciertos: { favorito, tres, temporadas: n }, candidatos: todos.length, facetas: claves.map((k) => ({ clave: k, parte: PESOS[premio].facetas[k].parte })),
      lista: probabilidades(premio, enCarrera, parte).slice(0, 10).map(({ prob, cuentan, margen, id, facetas }) => ({ id, prob: r1(prob), facetas, ...caso(id), ...(f.minimo65 ? { cuentan, margen } : {}), ...(premio === 'MIP' ? { antes: previos.get(id).ppg } : {}) })) };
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
  return domingos.map((dia) => guardada.find((s) => s.dia === dia && s.version === VERSION) ?? (() => {
    const hasta = actas.filter((a) => a.dia <= dia), C = carreraPremios(construir(hasta, { ...info, pbp: null, pbpEquipos: null }), { ...contexto, actas: hasta });
    return { dia, version: VERSION, ...Object.fromEntries(['MVP', 'DPOY', '6MOY', 'ROY', 'MIP'].map((p) => [p, Object.fromEntries(C.premios[p].lista.map((x) => [x.id, x.prob]))])) };
  })());
}
