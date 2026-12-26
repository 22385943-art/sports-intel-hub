/**
 * Quintetos y combinaciones de 2, 3 y 4 jugadores de cada equipo, con su eficiencia real en pista.
 * La fuente (pbpstats) da los quintetos; las combinaciones más pequeñas se obtienen sumando todos los quintetos que las contienen.
 * Son 30 peticiones, así que se actualiza como mucho una vez al día.
 * Uso: node scripts/nba/quintetos.mjs [temporada ...]      (sin argumentos, la temporada en curso)
 */
import path from 'node:path';
import { PUBLICO, escribir, leer } from './lib/almacen.mjs';
import { EQUIPOS } from './lib/equipos.mjs';
import { quintetos } from './lib/pbpstats.mjs';
import { esperar } from './lib/red.mjs';

const CUANTAS = { 2: 40, 3: 50, 4: 50, 5: 40 }; // las que más juegan de cada equipo
export const COLUMNAS = ['equipo', 'ids', 'min', 'partidos', 'posesiones', 'offRtg', 'defRtg', 'netRtg', 'masMenos', 'tsPct', 'astPct', 'rebPct', 'tovPct', 'pace'];
const r1 = (x) => (Number.isFinite(x) ? Math.round(10 * x) / 10 : null);
const n = (x) => x ?? 0;

export function* combinaciones(ids, k, desde = 0, llevo = []) {
  if (llevo.length === k) { yield llevo.join('-'); return; }
  for (let i = desde; i <= ids.length - (k - llevo.length); i++) yield* combinaciones(ids, k, i + 1, [...llevo, ids[i]]);
}

/** Suma los quintetos de un equipo en grupos de `k` jugadores y calcula sus tasas. */
export function agrupar(filas, k, abbr) {
  const grupos = new Map();
  for (const f of filas) {
    // Rebotes que ha habido en juego: los propios divididos entre el porcentaje capturado.
    const enJuego = (reb, pct) => (pct ? reb / pct : 0);
    const s = { seg: f.SecondsPlayed, po: n(f.OffPoss), pd: n(f.DefPoss), pts: n(f.Points), enc: n(f.OpponentPoints), fgm: n(f.FG2M) + n(f.FG3M), fga: n(f.FG2A) + n(f.FG3A), fta: n(f.FTA), ast: n(f.Assists), tov: n(f.Turnovers),
      reb: n(f.OffRebounds) + n(f.DefRebounds), dis: enJuego(n(f.OffRebounds), f.OffFGReboundPct) + enJuego(n(f.DefRebounds), f.DefFGReboundPct) };
    for (const c of combinaciones(f.EntityId.split('-').sort(), k)) {
      const g = grupos.get(c) ?? grupos.set(c, { pj: k === 5 ? f.GamesPlayed : null }).get(c);
      for (const [q, v] of Object.entries(s)) g[q] = (g[q] ?? 0) + v;
    }
  }
  return [...grupos].filter(([, g]) => g.seg >= 600 && g.po >= 20 && g.pd >= 20).sort((a, b) => b[1].seg - a[1].seg).slice(0, CUANTAS[k]).map(([ids, g]) => {
    const of = (100 * g.pts) / g.po, de = (100 * g.enc) / g.pd;
    return [abbr, ids, Math.round(g.seg / 60), g.pj, g.po, r1(of), r1(de), r1(of - de), g.pts - g.enc, r1((100 * g.pts) / (2 * (g.fga + 0.44 * g.fta))), r1((100 * g.ast) / g.fgm), r1(Math.min(100, (100 * g.reb) / g.dis)), r1((100 * g.tov) / g.po), r1((2880 * (g.po + g.pd)) / 2 / g.seg)];
  });
}

async function actualizar(temporada) {
  const porTamano = { 2: [], 3: [], 4: [], 5: [] }, nombres = {};
  for (const e of EQUIPOS) {
    const filas = await quintetos(temporada, e.id);
    const min = filas.reduce((s, f) => s + f.SecondsPlayed, 0) / 60;
    if (min < 48) throw new Error(`${e.abbr}: los quintetos solo suman ${Math.round(min)} minutos`);
    for (const f of filas) { const ids = f.EntityId.split('-'), nom = f.Name.split(', '); if (ids.length === nom.length) ids.forEach((id, i) => { nombres[id] = nom[i]; }); }
    for (const k of [2, 3, 4, 5]) porTamano[k].push(...agrupar(filas, k, e.abbr));
    await esperar(3000);
  }
  for (const k of [2, 3, 4, 5]) {
    const usados = new Set(porTamano[k].flatMap((f) => f[1].split('-')));
    escribir(path.join(PUBLICO, temporada, `quintetos-${k}.json`), { temporada, actualizado: new Date().toISOString(), fuente: 'pbpstats.com', columnas: COLUMNAS, nombres: Object.fromEntries(Object.entries(nombres).filter(([id]) => usados.has(id))), filas: porTamano[k] });
  }
  console.log(`Quintetos ${temporada}: ${[2, 3, 4, 5].map((k) => `${porTamano[k].length} de ${k}`).join(', ')}`);
}

if (process.argv[1]?.endsWith('quintetos.mjs')) {
  const pedidas = process.argv.slice(2), estado = leer(path.join(PUBLICO, 'estado.json'));
  if (!pedidas.length) {
    const previo = leer(path.join(PUBLICO, estado.temporada, 'quintetos-5.json'));
    if (previo && Date.now() - Date.parse(previo.actualizado) < 20 * 3600_000) console.log('Los quintetos ya se han actualizado hoy');
    else await actualizar(estado.temporada);
  }
  for (const t of pedidas) await actualizar(t);
}
