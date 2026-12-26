/**
 * Proyección a cinco años de todos los jugadores en plantilla o que han jugado esta temporada: la leen las listas de la web y el
 * consejero de traspasos. La página de cada jugador hace la misma cuenta, con más detalle, en el navegador (curvas.mjs).
 */
import { readFileSync } from 'node:fs';
import { mediasDe, prepararCurvas, proyeccionActual } from './curvas.mjs';

const EXAMEN = JSON.parse(readFileSync(new URL('./examen-curvas.json', import.meta.url), 'utf8'));
const COLUMNAS = ['temporada', 'sigue', 'estrella', 'bpm', 'mpg', 'pts', 'valor', 'valorBajo', 'valorAlto'], redondo = (x, d) => (x === null || x === undefined ? null : Number(x.toFixed(d)));

/** `jugadores` y `equipos`: los de jugadores.json y equipos.json de la temporada que acaba en `fin`. `plantilla`: identificadores de quien está en un equipo y aún no ha jugado. */
export function desarrollo(historia, { jugadores, equipos, plantilla, fin }) {
  const e = prepararCurvas(historia), medias = mediasDe(jugadores), jugada = new Map(equipos.map((x) => [x.abbreviation, x.gp / 82])), filas = {}, ya = new Set(jugadores.map((j) => j.id));
  for (const j of [...jugadores, ...plantilla.filter((id) => !ya.has(id)).map((id) => ({ id }))]) {
    const p = proyeccionActual(e, j, { fin, medias, parte: jugada.get(j.teamId) ?? 1 }); if (!p) continue;
    // [temporada de la que se parte, edad entonces, nivel de hoy (BPM), valor de hoy (victorias en 82 partidos), opción de ser All-Star en los próximos cinco años, temporadas]
    filas[j.id] = [p.r.fin, p.r.edad, redondo(p.ahora.bpm, 1), redondo(p.ahora.valor, 1), redondo(p.alguna, 3), p.anos.map((a) => [p.r.fin + a.h, redondo(a.sigue, 3), redondo(a.estrella, 3), redondo(a.bpm?.[0], 1), redondo(a.mpg?.[0], 1), redondo(a.pts?.[0], 1), ...a.valor.map((x) => redondo(x, 1))])];
  }
  return { hasta: historia.hasta, temporadas: new Set(Object.keys(historia.medias)).size, base: e.base.length, columnas: COLUMNAS, jugadores: filas, examen: EXAMEN };
}
