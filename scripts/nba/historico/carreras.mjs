/**
 * Índices de las temporadas pasadas, a partir de los archivos que ya ha escrito `construir.mjs`:
 *   public/data/temporadas/carreras/<0-9>.json   temporada a temporada de cada jugador (repartido por la última cifra de su identificador)
 *   datos/nombres-historicos.json                para reconocer a quien está en plantilla y todavía no ha debutado esta temporada
 * Uso: node scripts/nba/historico/carreras.mjs
 */
import path from 'node:path';
import { PUBLICO, TRABAJO, escribir, leer } from '../lib/almacen.mjs';
import { nombreTemporada } from '../lib/espn.mjs';
import { normalizar } from '../lib/identidades.mjs';
import { desdeColumnas } from '../lib/valorar.mjs';

const COLUMNAS = ['temporada', 'equipo', 'edad', 'gp', 'gs', 'mpg', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'topg', 'fgPct', 'threePct', 'ftPct', 'ts', 'usg', 'per', 'bpm', 'obpm', 'dbpm', 'ws', 'vorp', 'ovr', 'premios'];
const partes = Array.from({ length: 10 }, () => ({})), nombres = {};
let filas = 0;
for (let fin = 1997; fin <= 2026; fin++) {
  const t = nombreTemporada(fin), d = leer(path.join(PUBLICO, t, 'jugadores.json'));
  if (!d) throw new Error(`Falta la temporada ${t}: ejecuta antes construir.mjs`);
  for (const j of desdeColumnas(d)) {
    const s = j.stats, a = j.adv, c = (partes[Number(j.id.at(-1))][j.id] ??= { nombre: j.name, filas: [] });
    c.nombre = j.name; filas++;
    c.filas.push([t, j.teams.join('/'), j.age, s.gp, s.gs, s.mpg, s.ppg, s.rpg, s.apg, s.spg, s.bpg, s.topg, s.fgPct, s.threePct, s.ftPct, a.ts, a.usg, a.per, a.bpm, a.obpm, a.dbpm, a.ws, a.vorp, j.rating.ovr, j.awards]);
    const h = (nombres[normalizar(j.name)] ??= []), ya = h.find((x) => x.id === j.id);
    if (ya) ya.hasta = fin; else h.push({ id: j.id, desde: fin, hasta: fin });
  }
}
partes.forEach((jugadores, i) => escribir(path.join(PUBLICO, 'carreras', `${i}.json`), { columnas: COLUMNAS, jugadores }));
escribir(path.join(TRABAJO, 'nombres-historicos.json'), nombres);
console.log(`${partes.reduce((n, p) => n + Object.keys(p).length, 0)} jugadores, ${filas} temporadas de jugador`);
