/** Líneas de jugador de las casas de apuestas, tal como las publica ESPN. Solo se usan para compararse con ellas. */
import { pedirJSON } from './red.mjs';

const URL_LINEAS = (id, casa) => `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${id}/competitions/${id}/odds/${casa}/propBets?limit=1000&lang=en&region=us`;
const TIPOS = { 'Total Points': 'pts', 'Total Rebounds': 'reb', 'Total Assists': 'ast', 'Total 3-Point Field Goals': 'tpm', 'Total Steals': 'stl', 'Total Blocks': 'blk', 'Total Turnovers': 'tov' };
/** Probabilidad que implica una cuota americana, con la comisión incluida. */
const implicita = (c) => { const n = /even/i.test(c) ? 100 : Number(c); return !n ? null : n > 0 ? 100 / (n + 100) : -n / (100 - n); };

/**
 * Líneas de un partido: [[atleta de ESPN, estadística, línea, probabilidad de superarla sin la comisión, línea de apertura, hora]].
 * Cada línea llega en dos apuestas seguidas, primero la de «más» y después la de «menos». Sin una pareja clara no se usa.
 */
export async function lineasDe(id, casa = 100) {
  const items = []; let pagina = 1, paginas = 1;
  do { const j = await pedirJSON(`${URL_LINEAS(id, casa)}&page=${pagina}`, { intentos: 2 }); items.push(...(j.items ?? [])); paginas = j.pageCount ?? 1; } while (++pagina <= paginas);
  return leerLineas(items);
}
export function leerLineas(items) {
  const grupos = new Map();
  for (const x of items) { const s = TIPOS[x.type?.name], a = x.athlete?.$ref?.match(/athletes\/(\d+)/)?.[1]; if (s && a && x.current?.target?.value > 0) { const k = `${a}|${s}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(x); } }
  const salida = [];
  for (const [k, l] of grupos) {
    if (l.length !== 2 || l[0].current.target.value !== l[1].current.target.value) continue;
    const [mas, menos] = l.map((x) => implicita(x.odds?.american?.value)); if (mas === null || menos === null) continue;
    salida.push([...k.split('|'), l[0].current.target.value, Number((mas / (mas + menos)).toFixed(4)), l[0].open?.target?.value ?? null, l[0].lastUpdated]);
  }
  return salida;
}
