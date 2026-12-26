/**
 * Para aprender qué premian los votantes: cómo iba cada candidato en distintos momentos de las 30 temporadas pasadas.
 * De cada temporada se calculan las estadísticas con el 20 %, 30 %... 100 % de los partidos jugados, con las mismas fórmulas que usa la web.
 * Uso: node prediccion/premios/instantaneas.mjs <temporada> [...]   -> prediccion/datos/premios/<temporada>.json
 */
import path from 'node:path';
import { PUBLICO, TRABAJO, escribir, leer, leerLineas } from '../../scripts/nba/lib/almacen.mjs';
import { construir } from '../../scripts/nba/lib/temporada.mjs';
import { desdeColumnas } from '../../scripts/nba/lib/valorar.mjs';

export const PARTES = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const SALIDA = path.resolve(TRABAJO, '../prediccion/datos/premios');

for (const t of process.argv.slice(2)) {
  const actas = leerLineas(path.join(TRABAJO, 'historico/partidos', `${t}.jsonl`)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const ficha = new Map(desdeColumnas(leer(path.join(PUBLICO, t, 'jugadores.json'))).map((j) => [j.id, j]));
  const momentos = PARTES.map((parte) => {
    const R = construir(actas.slice(0, Math.round(parte * actas.length)), {
      persona: (id) => { const f = ficha.get(id); return { id, espnId: null, nombre: f?.name ?? id, pos: f?.position ?? null, edad: f?.age ?? null, novato: null, ficha: null, premios: null }; },
      equipo: (abbr) => ({ id: abbr, nombre: abbr, conferencia: null, division: null }), pbp: null, pbpEquipos: null,
    });
    return {
      parte,
      equipos: R.equipos.map((e) => ({ id: e.abbreviation, g: e.gp, pct: e.winPct, neto: e.adjNet, of: e.adjOff, de: e.adjDef })),
      jugadores: R.jugadores.filter((j) => j.stats.mpg >= 12 && j.stats.gp >= 0.4 * parte * 82 * (actas.length / 1230)).map((j) => ({
        id: j.id, n: j.name, eq: j.teamId, edad: j.age, g: j.stats.gp, mpg: j.stats.mpg, ppg: j.stats.ppg, rpg: j.stats.rpg, apg: j.stats.apg, spg: j.stats.spg, bpg: j.stats.bpg, ts: j.adv.ts, rts: j.adv.rTS, usg: j.adv.usg,
        per: j.adv.per, bpm: j.adv.bpm, obpm: j.adv.obpm, dbpm: j.adv.dbpm, vorp: j.adv.vorp, ws48: j.adv.ws48, dws: j.adv.dws, stl: j.adv.stlPct, blk: j.adv.blkPct, drb: j.adv.drebPct, valor: j.rating.value,
      })),
    };
  });
  const final = [...ficha.values()].map((j) => ({ id: j.id, gs: j.stats.gs, gp: j.stats.gp, premios: j.awards, ppg: j.stats.ppg, mpg: j.stats.mpg, bpm: j.adv.bpm, ts: j.adv.ts, min: j.stats.min }));
  escribir(path.join(SALIDA, `${t}.json`), { temporada: t, momentos, final });
  console.log(t, momentos.map((m) => m.jugadores.length).join(' '));
}
