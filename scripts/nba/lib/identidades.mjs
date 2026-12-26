/** Equivalencia entre el identificador de ESPN y el de la NBA. Se guarda para no volver a cruzar por nombre. */
import path from 'node:path';
import { TRABAJO, escribir, leer } from './almacen.mjs';

const RUTA = path.join(TRABAJO, 'identidades.json');

export const normalizar = (s) => String(s ?? '').replace(/[øØ]/g, 'o').replace(/[đĐ]/g, 'd').replace(/ł/g, 'l').replace(/ı/g, 'i')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-.'’]/g, (c) => (c === '-' ? ' ' : ''))
  .replace(/[^a-z ]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, ' ').trim();

export const cargar = () => new Map(Object.entries(leer(RUTA, {})));
export const guardar = (mapa) => escribir(RUTA, JSON.stringify(Object.fromEntries([...mapa].sort((a, b) => Number(a[0]) - Number(b[0]))), null, 0).replace(/,"/g, ',\n"'));

/**
 * Añade a `mapa` los jugadores que falten. `espn`: [{ id, nombre, equipo, pts, pj }], `nba`: [{ id, nombre, equipo, pts }].
 * Un cruce por nombre solo se acepta si los puntos de la temporada coinciden: así dos jugadores con el mismo nombre no se confunden.
 */
export function cruzar(mapa, espn, nba) {
  const usados = new Set(mapa.values()), porNombre = new Map(), porApellido = new Map();
  const clave = (n) => n.split(' ').sort().join(' '); // «Yang Hansen» y «Hansen Yang» son la misma persona
  for (const j of nba) {
    const n = normalizar(j.nombre); porNombre.set(clave(n), [...(porNombre.get(clave(n)) ?? []), j]);
    const a = `${n.split(' ').at(-1)}|${j.equipo}`; porApellido.set(a, [...(porApellido.get(a) ?? []), j]);
  }
  // Las dos fuentes no se actualizan a la vez: con el mismo nombre y equipo se admite la diferencia de un partido.
  const cuadra = (e, j) => {
    const mismo = clave(normalizar(e.nombre)) === clave(normalizar(j.nombre)) && e.equipo === j.equipo;
    return Math.abs(e.pts - j.pts) <= Math.max(mismo ? 25 : 3, 0.12 * Math.max(e.pts, j.pts));
  };
  const nuevos = [], dudosos = [];
  for (const e of espn) {
    if (mapa.has(e.id)) continue;
    const n = normalizar(e.nombre);
    const candidatos = [...(porNombre.get(clave(n)) ?? []), ...(porApellido.get(`${n.split(' ').at(-1)}|${e.equipo}`) ?? [])].filter((j) => !usados.has(j.id) && cuadra(e, j));
    const unico = [...new Map(candidatos.map((j) => [j.id, j])).values()];
    const elegido = unico.find((j) => clave(normalizar(j.nombre)) === clave(n)) ?? (unico.length === 1 ? unico[0] : null);
    if (elegido) { mapa.set(e.id, elegido.id); usados.add(elegido.id); nuevos.push(e.nombre); } else dudosos.push(e);
  }
  return { nuevos, dudosos };
}
