/**
 * Pronósticos de partidos y de jugadores. Los calcula el robot (scripts/nba/lib/pronosticos.mjs) y aquí se leen, se
 * rehacen al quitar o poner jugadores y se comparan con lo que pasó. El reparto de minutos y el de resultados posibles son
 * los mismos archivos que usa el robot, así que la web llega a sus mismos números.
 */
import { repartir } from "../../../../scripts/nba/lib/minutos.mjs";
import { alMenos, rango, reparto } from "../../../../scripts/nba/lib/reparto.mjs";
import type { Num } from "./types";

export type BoxStat = "pts" | "reb" | "ast" | "tpm" | "stl" | "blk" | "tov";
/** Estadísticas que se pronostican, con sus nombres: de la columna, del rótulo y para contarlas en una frase. */
export const BOX_STATS: { id: BoxStat; short: string; label: string; unit: string }[] = [
  { id: "pts", short: "PTS", label: "Points", unit: "points" }, { id: "reb", short: "REB", label: "Rebounds", unit: "rebounds" }, { id: "ast", short: "AST", label: "Assists", unit: "assists" }, { id: "tpm", short: "3PM", label: "Threes made", unit: "threes" },
  { id: "stl", short: "STL", label: "Steals", unit: "steals" }, { id: "blk", short: "BLK", label: "Blocks", unit: "blocks" }, { id: "tov", short: "TO", label: "Turnovers", unit: "turnovers" },
];
const STATS = BOX_STATS.map((s) => s.id);
/** Línea de la casa: el número y la probabilidad de superarlo, ya sin su comisión. */
export interface StatLine { value: number; over: number }
export type StatLines = Partial<Record<BoxStat, StatLine>>;

export interface ForecastPlayer {
  id: string; name: string; position: string | null;
  /** Minutos que suele jugar cuando está, antes de repartir los 240 del equipo. */ minutes: number;
  /** Probabilidad de que juegue (0-1), según lo que han hecho otros con su mismo aviso en el parte oficial. */ play: number;
  /** Aviso del parte de lesiones, o `null` si no aparece en él. */ status: string | null; reason: string | null;
  /** Lo que aporta cada minuto suyo al margen de su equipo y al total de puntos. */ margin: number; total: number;
  /** Lo que haría en 36 minutos de ese partido. Los puntos sirven para repartir los de su equipo. */ per36: Record<BoxStat, number>;
  /** Líneas de la casa, si ya han salido. */ lines: StatLines;
}
export interface Outlook { /** Probabilidad de que gane el local (0-1). */ prob: number; /** Local menos visitante. */ margin: number; total: number }
export interface Forecast extends Outlook {
  id: string; /** Cuándo se calculó por última vez. */ computed: string; frozen: boolean; /** Parte oficial de lesiones usado, si lo había. */ report: string | null;
  why: { quality: number; court: number; rest: number; absences: number };
  base: [number, number]; pace: number; home: ForecastPlayer[]; away: ForecastPlayer[];
}
export interface PlayedForecast extends Outlook { id: string; /** Publicado antes de empezar; si no, calculado después con lo que se sabía ese día. */ live: boolean; line: Outlook | null; realMargin: number; realTotal: number }
interface ExamSide { aciertos: number; brier: number; margen: number; total: number }
export interface ExamRow { partidos: number; modelo: ExamSide; cierre: ExamSide }
export interface ForecastFile {
  updated: string; season: string; bookmaker: string;
  model: { learnedFrom: string; games: number; /** Desvío típico del margen, del margen para la probabilidad y del total. */ sd: number; sdProb: number; sdTotal: number; /** Partes oficiales comparados con las actas y cuántas veces jugó cada categoría. */ reports: number; availability: Record<string, { avisos: number; juega: number }> };
  next: Forecast[]; later: Map<string, Outlook>; played: PlayedForecast[];
  /** Estadísticas de cada jugador. `null` si el archivo es de antes de que existieran. */ players: PlayerModel | null;
  exam: { games: number; homeWins: number; overall: ExamRow; seasons: Record<string, ExamRow>; /** [lo que dice, lo que pasa, partidos] */ calibration: [number, number, number][]; bets: { handicap: [number, number]; total: [number, number] } };
}

/** Nosotros y la casa sobre las mismas líneas: cuánto falla cada uno, en unidades de la estadística, y cómo de buenos son sus porcentajes (Brier, mejor cuanto más bajo). */
export interface StatVersus { lines: number; miss: number; missLine: number; brier: number; brierLine: number; hits: number; hitsLine: number }
export interface PlayerModel {
  performances: number; /** Lo que se abre el abanico de resultados de cada estadística. */ spread: Record<BoxStat, [number, number]>;
  /** Qué parte de lo que haría un ausente recogen sus compañeros (0-1). Los puntos no hacen falta: son los del equipo. */ relief: Partial<Record<BoxStat, number>>;
  /** Temporadas pronosticadas solo con las anteriores: error medio nuestro, de la media de la temporada y de los diez últimos partidos. */
  exam: { from: string; to: string; performances: number; miss: Record<BoxStat, { model: number; average: number; ten: number }>; calibration: [number, number, number][]; inside: Record<BoxStat, number> };
  /** La temporada en curso, con lo que se sabía antes de cada partido. */ season: { performances: number; miss: Record<BoxStat, { model: number; average: number }> };
  /** Frente a las líneas fijadas antes de empezar: `until` es el último día comparado. */ market: { until: string | null; stats: Partial<Record<BoxStat, StatVersus>>; /** Líneas en las que no estamos de acuerdo: cuántas veces pasó lo nuestro, cuántas decíamos y cuántas decía la casa. */ apart: { from: number; lines: number; happened: number; ours: number; theirs: number } | null };
  /** Lo mismo, solo con lo publicado antes de cada partido. */ live: { games: number; since: string | null; stats: Partial<Record<BoxStat, StatVersus>> };
}
function readPlayerModel(p: any): PlayerModel {
  const versus = (o: any) => Object.fromEntries(Object.entries<any>(o ?? {}).filter(([, v]) => v.lineas > 0).map(([k, v]) => [k, { lines: v.lineas, miss: v.error, missLine: v.errorCasa, brier: v.brier, brierLine: v.brierCasa, hits: v.aciertos, hitsLine: v.aciertosCasa }])) as Partial<Record<BoxStat, StatVersus>>;
  const each = <T,>(o: any, f: (v: any) => T) => Object.fromEntries(STATS.map((k) => [k, f(o[k])])) as Record<BoxStat, T>, { historia: h, casa, desacuerdo: d, calibracion, dentro, hasta } = p.examen;
  return {
    performances: p.actuaciones, spread: p.anchura, relief: p.relevo ?? {},
    exam: { from: h.desde, to: h.hasta, performances: h.actuaciones, miss: each(h.errores, (e) => ({ model: e.modelo, average: e.media, ten: e.diez })), calibration: calibracion, inside: dentro },
    season: { performances: p.temporada.actuaciones, miss: each(p.temporada.errores, (e) => ({ model: e.modelo, average: e.media })) },
    market: { until: hasta, stats: versus(casa), apart: d ? { from: d.desde, lines: d.lineas, happened: d.paso, ours: d.nuestra, theirs: d.casa } : null },
    live: { games: p.directo.partidos, since: p.directo.desde, stats: versus(p.directo.estadisticas) },
  };
}
const readLines = (l: any): StatLines => Object.fromEntries(Object.entries<[number, number]>(l ?? {}).map(([k, [value, over]]) => [k, { value, over }]));

/** Convierte el archivo del robot en objetos con nombre. */
export function readForecasts(f: any): ForecastFile {
  const player = (r: any[], lines: any): ForecastPlayer => { const o = Object.fromEntries(f.columnasJugador.map((c: string, i: number) => [c, r[i]])); return { id: o.id, name: o.nombre, position: o.pos, minutes: o.minutos, play: o.prob, status: o.estado, reason: o.motivo, margin: o.margenMin, total: o.totalMin, per36: Object.fromEntries(STATS.map((k) => [k, o[k]])) as Record<BoxStat, number>, lines: readLines(lines?.[o.id]) }; };
  return {
    updated: f.actualizado, season: f.temporada, bookmaker: f.casa,
    model: { learnedFrom: f.modelo.aprendido, games: f.modelo.partidos, sd: f.modelo.desvio, sdProb: f.modelo.desvioProb, sdTotal: f.modelo.desvioTotal, reports: f.modelo.disponibilidad.partes, availability: f.modelo.disponibilidad.mismoDia },
    next: f.proximos.map((p: any) => ({ id: p.id, computed: p.calculado, frozen: !!p.congelado, report: p.parte ?? null, prob: p.prob, margin: p.margen, total: p.total, why: { quality: p.porque.calidad, court: p.porque.cancha, rest: p.porque.descanso, absences: p.porque.bajas }, base: p.base, pace: p.ritmo, home: p.local.map((r: any[]) => player(r, p.lineas)), away: p.visitante.map((r: any[]) => player(r, p.lineas)) })),
    players: f.individuales ? readPlayerModel(f.individuales) : null,
    later: new Map(f.resto.map(([id, prob, margin, total]: [string, number, number, number]) => [id, { prob, margin, total }])),
    played: f.jugados.map(([id, live, prob, margin, total, lp, lm, lt, realMargin, realTotal]: any[]) => ({ id, live: !!live, prob, margin, total, line: lp === null ? null : { prob: lp, margin: lm, total: lt }, realMargin, realTotal })),
    exam: { games: f.examen.partidos, homeWins: f.examen.localGana, overall: f.examen.total, seasons: f.examen.temporadas, calibration: f.examen.calibracion, bets: f.examen.apuestas },
  };
}

/** Área bajo la campana de Gauss hasta x. La misma aproximación que usa el robot. */
export function normalCdf(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), q = 0.3989422804 * Math.exp((-x * x) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - q : q;
}

/** Quién juega seguro (`true`) y quién no (`false`). Los que no aparecen, como diga el parte. */
export type Choice = Record<string, boolean>;
export const playChance = (p: ForecastPlayer, choice: Choice = {}) => (p.id in choice ? Number(choice[p.id]) : p.play);
export interface Simulation extends Outlook { /** Minutos esperados de cada jugador, contando su probabilidad de jugar. */ minutes: Map<string, number> }
const shareMinutes = (l: ForecastPlayer[], choice: Choice) => repartir(l.map((p) => ({ minutos: p.minutes, prob: playChance(p, choice) })));
/** Rehace el pronóstico con otra disponibilidad. */
export function simulate(f: Forecast, sdProb: number, choice: Choice = {}): Simulation {
  const side = (l: ForecastPlayer[]) => { const min = shareMinutes(l, choice); return { minutes: new Map(l.map((p, i) => [p.id, min[i]])), margin: l.reduce((t, p, i) => t + min[i] * p.margin, 0), total: l.reduce((t, p, i) => t + min[i] * p.total, 0) }; };
  const h = side(f.home), a = side(f.away), margin = f.base[0] + h.margin - a.margin, total = f.base[1] + h.total + a.total;
  return { prob: normalCdf(margin / sdProb), margin, total, minutes: new Map([...h.minutes, ...a.minutes]) };
}

/** Lo que se espera de un jugador si juega, con `play` de probabilidad. */
export interface BoxLine { player: ForecastPlayer; play: number; minutes: number; stats: Record<BoxStat, number> }
/**
 * Acta prevista de los dos equipos, con el jugador de más minutos primero. Los puntos del marcador previsto se reparten
 * según los minutos y lo que anota cada uno, así que los de todos suman los del equipo. Lo demás ya cuenta las bajas del
 * pronóstico; si `choice` cambia quién juega, los compañeros recogen la parte que dice `relief`.
 */
export function projectedBox(f: Forecast, model: { sdProb: number; relief?: PlayerModel["relief"] }, choice: Choice = {}): { home: BoxLine[]; away: BoxLine[] } {
  const now = simulate(f, model.sdProb, choice), changed = Object.keys(choice).length > 0;
  const side = (l: ForecastPlayer[], points: number) => {
    const weight = l.reduce((t, p) => t + now.minutes.get(p.id)! * p.per36.pts, 0) || 1, before = changed ? shareMinutes(l, {}) : [];
    const boost = Object.fromEntries(STATS.map((k) => { const a = l.reduce((t, p, i) => t + (before[i] ?? 0) * p.per36[k], 0), b = l.reduce((t, p) => t + now.minutes.get(p.id)! * p.per36[k], 0); return [k, changed && a > 0 && b > 0 ? 1 + (model.relief?.[k] ?? 0) * (a / b - 1) : 1]; }));
    return l.map((player): BoxLine => {
      const play = playChance(player, choice), minutes = play > 0 ? now.minutes.get(player.id)! / play : 0;
      return { player, play, minutes, stats: Object.fromEntries(STATS.map((k) => [k, k === "pts" ? (points * minutes * player.per36.pts) / weight : (boost[k] * minutes * player.per36[k]) / 36])) as Record<BoxStat, number> };
    }).sort((a, b) => b.minutes * b.play - a.minutes * a.play);
  };
  return { home: side(f.home, (now.total + now.margin) / 2), away: side(f.away, (now.total - now.margin) / 2) };
}
/** Suma de un equipo, contando la probabilidad de que juegue cada uno. */
export const boxTotals = (rows: BoxLine[]) => Object.fromEntries(STATS.map((k) => [k, rows.reduce((t, r) => t + r.play * r.stats[k], 0)])) as Record<BoxStat, number>;

export interface Outcomes { /** Probabilidad de cada total: 0, 1, 2... */ chances: number[]; /** Entre estos dos números cae, como poco, 8 de cada 10 veces. */ low: number; high: number; atLeast: (n: number) => number; /** Probabilidad de superar una línea como 23,5. */ over: (line: number) => number }
/** De lo que se espera de un jugador a todos los resultados posibles. */
export function outcomes(mean: number, spread: [number, number]): Outcomes {
  const chances = reparto(mean, spread), [low, high] = rango(chances), atLeast = (n: number) => alMenos(chances, n);
  return { chances, low, high, atLeast, over: (line) => atLeast(Math.floor(line) + 1) };
}

/** Lo que se dijo de un jugador antes de empezar un partido y lo que hizo (`real` es nulo si no jugó). */
export interface PlayedLine { id: string; home: boolean; minutes: number; stats: Record<BoxStat, number>; lines: StatLines; real: { minutes: number; stats: Record<BoxStat, number> } | null }
export interface PlayedGame { /** Publicado antes de empezar; si no, calculado después con lo que se sabía ese día. */ live: boolean; rows: PlayedLine[] }
/** Los de un partido ya jugado, del archivo de su mes. */
/** Todos los partidos de un mes. */
export const readPlayedMonth = (f: any): Map<string, PlayedGame> => new Map(Object.keys(f.partidos).map((id) => [id, readPlayedLines(f, id)!]));
export function readPlayedLines(f: any, gameId: string): PlayedGame | null {
  const at: Record<string, number> = Object.fromEntries(f.columnas.map((c: string, i: number) => [c, i])), stats = (r: any[], end = "") => Object.fromEntries(STATS.map((k) => [k, r[at[k + end]]])) as Record<BoxStat, number>;
  const rows = f.partidos[gameId]?.map((r: any[]): PlayedLine => ({ id: r[at.id], home: !!r[at.lado], minutes: r[at.minutos], stats: stats(r), lines: readLines(r[at.lineas]), real: r[at.minutosReal] === null ? null : { minutes: r[at.minutosReal], stats: stats(r, "Real") } }));
  return rows ? { live: f.antes.includes(gameId), rows } : null;
}

/** Marcador previsto: el total repartido según el margen. El favorito siempre queda por delante. */
export function projectedScore({ margin, total }: { margin: number; total: number }): { home: number; away: number } {
  let home = Math.round((total + margin) / 2), away = Math.round((total - margin) / 2);
  if (home === away) { if (margin >= 0) home++; else away++; }
  return { home, away };
}

export interface Record_ { games: number; hits: number; brier: number; marginError: number; totalError: number }
const empty = (): Record_ => ({ games: 0, hits: 0, brier: 0, marginError: 0, totalError: 0 });
/** Aciertos y errores del modelo y de la casa en los mismos partidos. Los que no tienen línea solo cuentan para el modelo si `all`. */
export function scoreboard(rows: PlayedForecast[]): { model: Record_; line: Record_ } | null {
  const both = rows.filter((r) => r.line); if (!both.length) return null;
  const add = (t: Record_, p: Outlook, r: PlayedForecast) => { const won = r.realMargin > 0 ? 1 : 0; t.games++; t.hits += (p.prob > 0.5 ? 1 : 0) === won ? 1 : 0; t.brier += (p.prob - won) ** 2; t.marginError += Math.abs(p.margin - r.realMargin); t.totalError += Math.abs(p.total - r.realTotal); };
  const model = empty(), line = empty(); for (const r of both) { add(model, r, r); add(line, r.line!, r); }
  for (const t of [model, line]) { t.brier /= t.games; t.marginError /= t.games; t.totalError /= t.games; }
  return { model, line };
}
/** Contra el hándicap y contra el total de la casa: [aciertos, apuestas]. Los empates con la línea no cuentan. */
export function againstTheLine(rows: PlayedForecast[]) {
  const spread: [number, number] = [0, 0], total: [number, number] = [0, 0];
  for (const r of rows) { if (!r.line) continue;
    if (r.realMargin !== r.line.margin && r.margin !== r.line.margin) { spread[1]++; if (r.margin > r.line.margin === r.realMargin > r.line.margin) spread[0]++; }
    if (r.realTotal !== r.line.total && r.total !== r.line.total) { total[1]++; if (r.total > r.line.total === r.realTotal > r.line.total) total[0]++; } }
  return { spread, total };
}
/** Probabilidad del favorito y de quién es. */
export const favorite = (p: { prob: number }) => (p.prob >= 0.5 ? { side: "home" as const, prob: p.prob } : { side: "away" as const, prob: 1 - p.prob });
/** Un porcentaje escrito: nunca 0 ni 100, porque ningún partido está decidido de antemano. */
export const chance = (p: Num | undefined) => (p === null || p === undefined ? "—" : `${Math.min(99, Math.max(1, Math.round(100 * p)))}%`);
/** Hándicap escrito como en las casas de apuestas: el favorito, con los puntos que da. */
export const spreadText = (margin: number, home: string, away: string) => { const m = Math.round(margin * 2) / 2; return m === 0 ? "Even" : `${m > 0 ? home : away} −${Math.abs(m)}`; };
