/**
 * Curvas de desarrollo: qué cabe esperar de un jugador en las cinco temporadas siguientes, según lo que les pasó a los que más
 * se le parecían a su edad. La cuenta está en scripts/nba/lib/curvas.mjs y es la misma que hace el robot para las listas.
 */
import { CIFRAS, cuentan, HORIZONTE, mediasDe, MINIMO, prepararCurvas, proyeccionActual, proyectar, ROTACION, vivir, type Curvas, type Ficha, type Historia, type Medias, type Medida, type Proyeccion, type Rango } from "../../../../scripts/nba/lib/curvas.mjs";
import type { NBAPlayer, Num } from "./types";

export type DevStat = Medida;
export type Curves = Curvas;
/** Media y rango que contiene 8 de cada 10 casos. */
export type DevRange = Rango;
export interface DevStatInfo { id: DevStat; label: string; short: string; about: string; decimals: number; signed?: boolean; percent?: boolean }
export const DEV_STATS: DevStatInfo[] = [
  { id: "bpm", label: "Impact", short: "BPM", about: "BPM: points per 100 possessions the player adds compared with an average one. Zero is average and an MVP season is around +10.", decimals: 1, signed: true },
  { id: "valor", label: "Wins added", short: "wins added", about: "Wins over a full season compared with a player anyone could sign: impact and minutes together (VORP × 2.7). It counts zero if the player is out of the league.", decimals: 1, signed: true },
  { id: "mpg", label: "Minutes", short: "MIN", about: "Minutes per game.", decimals: 1 },
  { id: "pts", label: "Points", short: "PTS", about: "Points per game.", decimals: 1 }, { id: "reb", label: "Rebounds", short: "REB", about: "Rebounds per game.", decimals: 1 }, { id: "ast", label: "Assists", short: "AST", about: "Assists per game.", decimals: 1 },
  { id: "tpm", label: "Threes", short: "3PM", about: "Threes made per game.", decimals: 1 }, { id: "stl", label: "Steals", short: "STL", about: "Steals per game.", decimals: 1 }, { id: "blk", label: "Blocks", short: "BLK", about: "Blocks per game.", decimals: 1 }, { id: "tov", label: "Turnovers", short: "TO", about: "Turnovers per game.", decimals: 1 },
  { id: "ts", label: "True shooting", short: "TS%", about: "Scoring efficiency counting twos, threes and free throws.", decimals: 1, percent: true },
];

export interface FutureSeason {
  season: string; age: number; /** Probabilidad de jugar al menos 500 minutos en 82 partidos (0-1). */ stays: number; allStar: number; ranges: Record<DevStat, DevRange | null>;
  /** Ya se ha jugado o se está jugando: solo si se proyecta desde una temporada pasada. */ known: boolean; /** Lo que hizo de verdad. `null` si no llegó a los 500 minutos. */ real: Record<DevStat, number> | null;
}
export interface Comparable { id: string; name: string; season: string; age: number; /** Parte de la proyección que sale de este jugador (0-1). */ weight: number; /** Otras temporadas suyas que también cuentan. */ more: number; impact: number; /** Lo que hizo después: impacto (o `null` si no tuvo sitio) y si fue All-Star. */ later: { season: string; impact: Num; allStar: boolean }[] }
export interface PossibleCareer { like: { id: string; name: string; season: string; age: number }; seasons: ((Record<DevStat, number> & { allStar: boolean }) | null)[] }
export interface Development {
  /** Temporada de la que se parte y edad que tenía entonces. */ from: string; age: number; /** Esta temporada apenas ha jugado: se parte de la anterior. */ fallback: boolean;
  /** Temporadas jugadas hasta la de partida. Las de muy pocos minutos quedan en blanco. */ history: { season: string; values: Record<DevStat, number> | null }[];
  /** Nivel que se le da hoy, mezclando tres temporadas. */ now: Record<DevStat, number>; seasons: FutureSeason[]; /** Ser All-Star al menos una vez en cinco años (0-1). */ everAllStar: number;
  comparables: Comparable[]; /** Casi nadie se le ha parecido. */ unique: boolean; play: (random?: () => number) => PossibleCareer;
}

export const seasonName = (end: number) => `${end - 1}-${String(end % 100).padStart(2, "0")}`;
const endOf = (season: string) => Number(season.slice(0, 4)) + 1;
/** Primera temporada desde la que se puede proyectar: antes no se sabía lo suficiente de otros jugadores. */
export const FIRST_PROJECTION = "2004-05";
/** Distancia al más parecido que solo supera uno de cada cuarenta jugadores. */
const FAR = 1.9;

export const readCurves = (f: Historia): Curves => prepararCurvas(f);
const realOf = (r: Ficha, m: Medias): Record<DevStat, number> => ({ bpm: r.bpm, valor: r.valor, mpg: r.mpg, ts: r.ts * m.ts, ...(Object.fromEntries(CIFRAS.map((k) => [k, (r[k] * m[k] * r.mpg) / 36])) as Record<(typeof CIFRAS)[number], number>) });

/** Proyección de un jugador desde `season`. `now`: jugadores de la temporada en curso y su año. `null` si no hay minutos suficientes. */
export function developmentOf(e: Curves, id: string, season: string, now: { season: string; players: NBAPlayer[] }): Development | null {
  const end = endOf(season), today = endOf(now.season), means = mediasDe(now.players.filter((p) => !p.ghostPlayer)), player = now.players.find((p) => p.id === id);
  const current = player ? proyeccionActual(e, player, { fin: today, medias: means, parte: player.teamGames / 82 }) : null, playing = current?.r.fin === today ? current.r : null;
  let p: (Proyeccion & { r: Ficha }) | null = null; const past = end < today;
  if (!past) p = current;
  else { const r = e.filas.get(`${id}|${end}`); if (r && r.m82 >= MINIMO && r.edad !== null && season >= FIRST_PROJECTION) p = { ...proyectar(e, r, { conocido: end, medias: e.medias[end] }), r }; }
  if (!p) return null;
  const { r } = p, known = past ? end : e.hasta, scale = past ? e.medias[end] : means, at = (fin: number) => (fin === today ? playing : e.filas.get(`${id}|${fin}`)), realAt = (fin: number, least: number) => { const x = at(fin); return x && x.m82 >= least ? realOf(x, fin === today ? means : e.medias[fin]) : null; };
  const first = Math.min(e.primera.get(id) ?? r.fin, r.fin), last = past ? end : today, history = Array.from({ length: last - first + 1 }, (_, i) => ({ season: seasonName(first + i), values: realAt(first + i, MINIMO) }));

  const people = new Map<string, Comparable>();
  for (const { x, k } of cuentan(p.parecidos, known - 1)) {
    const c = people.get(x.id); if (c) { c.weight += k; c.more++; continue; }
    const later = Array.from({ length: Math.min(HORIZONTE, known - x.fin) }, (_, i) => { const y = e.filas.get(`${x.id}|${x.fin + i + 1}`); return { season: seasonName(x.fin + i + 1), impact: y && y.m82 >= ROTACION ? y.bpm : null, allStar: !!y?.estrella }; });
    people.set(x.id, { id: x.id, name: e.nombres[x.id], season: seasonName(x.fin), age: x.edad, weight: k, more: 0, impact: x.bpm, later });
  }
  const skipped = HORIZONTE - p.anos.length;
  return {
    from: seasonName(r.fin), age: r.edad, fallback: r.fin !== end, history, now: p.ahora, everAllStar: p.alguna, unique: p.parecidos[0].d > FAR, comparables: [...people.values()].sort((a, b) => b.weight - a.weight),
    seasons: p.anos.map((a) => { const fin = r.fin + a.h, { h: _, sigue, estrella, ...ranges } = a; return { season: seasonName(fin), age: r.edad + a.h, stays: sigue, allStar: estrella, ranges, known: past && fin <= today, real: past && fin <= today ? realAt(fin, ROTACION) : null }; }),
    play: (random = Math.random) => {
      const { como: x, anos } = vivir(e, r, p!.parecidos, random, { conocido: known, medias: scale });
      return { like: { id: x.id, name: e.nombres[x.id], season: seasonName(x.fin), age: x.edad }, seasons: anos.slice(skipped).map((a) => { if (!a) return null; const { estrella, ...v } = a; return { ...v, allStar: estrella }; }) };
    },
  };
}

// ── Toda la liga (public/data/temporadas/<temporada>/desarrollo.json) ─────────────
export interface OutlookSeason { season: string; stays: number; allStar: number; impact: Num; minutes: Num; points: Num; value: DevRange }
export interface PlayerFuture { id: string; from: string; age: number; impact: number; value: number; everAllStar: number; seasons: OutlookSeason[] }
/** Jugador muy por encima o muy por debajo de lo previsto a los tres años, en victorias. */
export interface Surprise { id: string; name: string; season: string; age: number; expected: number; real: number }
/** [lo que se dijo, lo que pasó, casos] */
export type Calibration = [number, number, number][];
export interface CurveExam {
  projections: number; from: string; to: string; /** Error medio después de 1, 2, 3, 4 y 5 temporadas: el nuestro, el de repetir la última temporada, y cuántas veces acertó el rango. */ stats: Record<DevStat, { model: number[]; same: number[]; inside: number[] }>;
  stays: Calibration; allStar: Calibration; ever: Calibration; better: Surprise[]; worse: Surprise[];
}
export interface FutureFile { updated: string; season: string; /** Temporadas de historia y de jugador entre las que se buscan parecidos. */ years: number; pool: number; players: Map<string, PlayerFuture>; exam: CurveExam }

export function readFuture(f: any): FutureFile {
  const x = f.examen, surprise = ([id, name, season, age, expected, real]: any[]): Surprise => ({ id, name, season, age, expected, real });
  return {
    updated: f.actualizado, season: f.temporada, years: f.temporadas, pool: f.base,
    players: new Map(Object.entries<any[]>(f.jugadores).map(([id, [from, age, impact, value, everAllStar, seasons]]) => [id, { id, from: seasonName(from), age, impact, value, everAllStar, seasons: seasons.map(([fin, stays, allStar, bpm, mpg, pts, v, low, high]: any[]) => ({ season: seasonName(fin), stays, allStar, impact: bpm, minutes: mpg, points: pts, value: [v, low, high] })) }])),
    exam: { projections: x.partidas, from: x.desde, to: x.hasta, stats: Object.fromEntries(Object.entries<any>(x.medidas).map(([k, v]) => [k, { model: v.modelo, same: v.igual, inside: v.dentro }])) as CurveExam["stats"], stays: x.sigue, allStar: x.estrella, ever: x.alguna, better: x.sorpresas.mejor.map(surprise), worse: x.sorpresas.peor.map(surprise) },
  };
}
