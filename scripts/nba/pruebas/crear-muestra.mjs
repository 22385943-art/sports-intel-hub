/** Crea la muestra con la que se prueban las fórmulas: totales reales de 2025-26 y las métricas que publica Basketball-Reference. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRABAJO, escribir, leer, leerLineas } from '../lib/almacen.mjs';
import { CAMPOS } from '../lib/metricas.mjs';
import { sumarActas } from '../lib/temporada.mjs';
import { normalizar } from '../lib/identidades.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url)), t = '2025-26';
const S = sumarActas(leerLineas(path.join(TRABAJO, 'historico/partidos', `${t}.jsonl`))), nombres = leer(path.join(TRABAJO, 'historico/partidos/nombres.json'));
const lineas = fs.readFileSync(path.join(aqui, '../../../data/raw_manual', `${t}.csv`), 'utf8').split(/\r?\n/).filter(Boolean), cab = lineas[0].split(',');
const oficial = new Map(), pos = new Map();
for (const l of lineas.slice(1)) {
  const r = Object.fromEntries(cab.map((k, i) => [k, l.split(',')[i]])), n = normalizar(r.Player);
  if (!pos.has(n)) pos.set(n, r.Pos);
  if (!oficial.has(n) || Number(r.MP) > oficial.get(n).mp) oficial.set(n, { mp: Number(r.MP), per: Number(r.PER), ws: Number(r.WS), bpm: Number(r.BPM), obpm: Number(r.OBPM), dbpm: Number(r.DBPM), vorp: Number(r.VORP), usg: Number(r['USG%']) });
}
const r2 = (x) => Math.round(100 * x) / 100, totales = (o) => CAMPOS.map((c) => r2(o[c]));
escribir(path.join(aqui, 'muestra-2025-26.json'), {
  campos: CAMPOS,
  jugadores: S.jugadores.map((j) => [j.id, j.equipo, pos.get(normalizar(nombres[j.id])) ?? null, j.g, r2(j.mp), ...totales(j)]),
  equipos: [...S.equipos].map(([e, x]) => [e, x.g, x.mp, totales(x), x.rival.mp, totales(x.rival)]),
  juegos: S.juegos.map((g) => [g.local, g.visitante, g.ptsL, g.ptsV, r2(g.pos)]),
  oficial: Object.fromEntries([...new Set(S.jugadores.map((j) => j.id))].map((id) => [id, oficial.get(normalizar(nombres[id]))]).filter(([, o]) => o && o.mp >= 500)),
});
