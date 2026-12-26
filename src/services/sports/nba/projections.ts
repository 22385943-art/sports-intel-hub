/**
 * Proyección de la temporada. La calcula el robot (scripts/nba/lib/proyecciones.mjs) y aquí se lee. Para jugar una
 * temporada suelta se usa el mismo simulador que el robot: mismas reglas y mismas probabilidades.
 */
import { azar, jugar, preparar, sortear, type Temporada } from "../../../../scripts/nba/lib/simulacion.mjs";
import type { BoxStat } from "./forecast";
import type { Num } from "./types";

export interface TeamOutlook {
  team: string; conference: "East" | "West"; wins: number; losses: number;
  /** Victorias al final: media y rango que contiene el 80 % de las simulaciones. */ projected: number; low: number; mid: number; high: number;
  /** Probabilidades (0-1). */ top6: number; playin: number; playoffs: number; second: number; confFinals: number; finals: number; title: number; bestRecord: number; division: number; firstPick: number; topFivePick: number;
  /** Puntos por partido sobre un equipo medio, en campo neutral y en eliminatorias. */ strength: number;
  /** Probabilidad de cada puesto, del 1 al 15. */ seeds: number[];
  /** Probabilidad de cada total de victorias, empezando en `from`. */ spread: { from: number; chances: number[] };
  /** Lo que dan las casas de apuestas, sin su comisión. */ market: { title: Num; conference: Num };
}
export interface ProjectionExam { temporadas: number; desde: string; hasta: string; veces: number; playoffs: [number, number, number][]; momentos: { partidos: number; equipos: number; error: number; ritmoActual: number; dentro80: number; ancho80: number; brierPlayoffs: number; campeon: number; puestoCampeon: number }[] }
/** Un jugador al final de la temporada: medias de hoy y previstas, con el rango que contiene 8 de cada 10 casos, y probabilidad de acabar líder. */
export interface SeasonLine { id: string; name: string; team: string; games: number; finalGames: number; now: Record<Average, number>; end: Record<Average, number>; low: Record<Average, number>; high: Record<Average, number>; leader: Record<BoxStat, number> }
type Average = BoxStat | "min";
interface ExamLine { /** Error medio nuestro. */ error: number; /** Error de dejar la media de hoy. */ average: number; inside: number }
export interface SeasonStatsFile { updated: string; players: SeasonLine[]; exam: { from: string; to: string; cases: number; at30: Record<Average, ExamLine>; games: { error: number; pace: number } } }
export function readSeasonStats(f: any): SeasonStatsFile {
  const named = (keys: string[], v: number[]) => Object.fromEntries(keys.map((k, i) => [k, v[i]])) as any, all = f.estadisticas as string[], own = all.slice(1), e = f.examen, m = e.momentos.find((x: any) => x.partidos === 30);
  return {
    updated: f.actualizado,
    players: f.jugadores.map(([id, name, team, games, finalGames, now, end, low, high, leader]: any[]) => ({ id, name, team, games, finalGames, now: named(all, now), end: named(all, end), low: named(all, low), high: named(all, high), leader: named(own, leader) })),
    exam: { from: e.desde, to: e.hasta, cases: e.momentos.reduce((t: number, x: any) => t + x.casos, 0), at30: Object.fromEntries(all.map((k) => [k, { error: m[k].error, average: m[k].media, inside: m[k].dentro }])) as any, games: { error: e.presencia.error, pace: e.presencia.ritmo } },
  };
}
export interface Projection { updated: string; day: string; season: string; runs: number; gamesLeft: number; teams: TeamOutlook[]; market: { bookmaker: string; date: string } | null; exam: ProjectionExam; setup: Temporada; order: string[] }
/** Un punto por semana (los anteriores al robot, calculados después con lo que se sabía) y el último día. */
export interface ProjectionHistory { days: { day: string; later: boolean }[]; teams: Record<string, { wins: number[]; playoffs: number[]; title: number[] }> }

export function readProjection(f: any): Projection {
  const k: Record<string, number> = Object.fromEntries(f.columnas.map((c: string, i: number) => [c, i]));
  return {
    updated: f.actualizado, day: f.dia, season: f.temporada, runs: f.veces, gamesLeft: f.partidosPorJugar, exam: f.examen, setup: f.base, order: f.filas.map((r: any[]) => r[0]),
    market: f.mercado ? { bookmaker: f.mercado.casa, date: f.mercado.fecha } : null,
    teams: f.filas.map((r: any[], i: number): TeamOutlook => ({
      team: r[0], conference: f.base.equipos[i].conf ? "West" : "East", wins: r[k.ganados], losses: r[k.perdidos], projected: r[k.victorias], low: r[k.p10], mid: r[k.p50], high: r[k.p90], top6: r[k.directo], playin: r[k.playin], playoffs: r[k.playoffs],
      second: r[k.segunda], confFinals: r[k.finalConf], finals: r[k.final], title: r[k.titulo], bestRecord: r[k.mejor], division: r[k.division], firstPick: r[k.primero], topFivePick: r[k.cinco], strength: r[k.fuerza],
      seeds: f.puestos[r[0]], spread: { from: f.victorias[r[0]][0], chances: f.victorias[r[0]][1] }, market: { title: f.mercado?.titulo[r[0]] ?? null, conference: f.mercado?.conferencia[r[0]] ?? null },
    })),
  };
}
/** Un punto por semana, los lunes, y el último día: así el dibujo respeta el paso del tiempo. */
export function readHistory(f: any): ProjectionHistory {
  const points = f.puntos.filter((p: any[], i: number) => i === f.puntos.length - 1 || i === 0 || new Date(p[0]).getUTCDay() === 1);
  return { days: points.map((p: any[]) => ({ day: p[0], later: !!p[1] })), teams: Object.fromEntries(f.equipos.map((t: string, i: number) => [t, { wins: points.map((p: any[]) => p[2][i]), playoffs: points.map((p: any[]) => p[3][i]), title: points.map((p: any[]) => p[4][i]) }])) };
}

export interface PlayedTeam { team: string; wins: number; losses: number }
export interface PlayedSeries { /** Con ventaja de campo. */ high: string; low: string; winner: string; /** Partidos que ganó quien perdió. */ lost: number }
export interface PlayedSeason { /** Este y Oeste, del 1 al 15. */ standings: [PlayedTeam[], PlayedTeam[]]; /** Cabezas de serie definitivos tras el play-in. */ seeds: Record<string, number>; playin: { seventh: string; eighth: string; out: string[] }[]; bracket: PlayedSeries[][][]; final: PlayedSeries; champion: string; /** Los 16 primeros del draft, según la franquicia de origen. */ draft: string[] }

/** Prepara el simulador una vez y devuelve la función que juega una temporada entera. Con la misma semilla sale la misma. */
export function seasonPlayer(p: Pick<Projection, "setup" | "order">): (seed: number) => PlayedSeason {
  const E = preparar(p.setup), t = (i: number) => p.order[i], series = (s: { a: number; b: number; gana: number; perdidos: number }): PlayedSeries => ({ high: t(s.a), low: t(s.b), winner: t(s.gana), lost: s.perdidos });
  return (seed) => {
    const r = azar(seed), x = jugar(E, r), draft = E.sorteo ? sortear(E, x, E.sorteo, r).map(t) : [], seeds: Record<string, number> = {};
    x.puestos.forEach((l, c) => [...l.slice(0, 6), x.playin[c].siete, x.playin[c].ocho].forEach((i, n) => { seeds[t(i)] = n + 1; }));
    return {
      standings: x.puestos.map((l) => l.map((i) => ({ team: t(i), wins: E.s.g[i], losses: E.s.p[i] }))) as [PlayedTeam[], PlayedTeam[]], seeds, draft, champion: t(x.campeon), final: series(x.final), bracket: x.cuadro.map((rounds) => rounds.map((l) => l.map(series))),
      playin: x.playin.map((q, c) => ({ seventh: t(q.siete), eighth: t(q.ocho), out: x.puestos[c].slice(6, 10).filter((i) => i !== q.siete && i !== q.ocho).map(t) })),
    };
  };
}

/** Una probabilidad salida de simulaciones: nunca 0 ni 100 redondos. */
export const likely = (p: Num | undefined) => (p === null || p === undefined ? "—" : p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(100 * p)}%`);
