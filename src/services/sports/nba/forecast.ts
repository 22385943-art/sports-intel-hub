/**
 * Pronósticos de partidos. Los calcula el robot (scripts/nba/lib/pronosticos.mjs) y aquí se leen, se rehacen al quitar o
 * poner jugadores y se comparan con lo que pasó. La fórmula es lineal, así que la web llega al mismo número que el robot.
 */
import type { Num } from "./types";

export interface ForecastPlayer {
  id: string; name: string; position: string | null;
  /** Minutos que suele jugar cuando está, antes de repartir los 240 del equipo. */ minutes: number;
  /** Probabilidad de que juegue (0-1), según lo que han hecho otros con su mismo aviso en el parte oficial. */ play: number;
  /** Aviso del parte de lesiones, o `null` si no aparece en él. */ status: string | null; reason: string | null;
  /** Lo que aporta cada minuto suyo al margen de su equipo y al total de puntos. */ margin: number; total: number;
  per36: Record<BoxStat, number>;
}
export type BoxStat = "pts" | "reb" | "ast" | "stl" | "blk" | "tov" | "tpm";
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
  exam: { games: number; homeWins: number; overall: ExamRow; seasons: Record<string, ExamRow>; /** [lo que dice, lo que pasa, partidos] */ calibration: [number, number, number][]; bets: { handicap: [number, number]; total: [number, number] } };
}

const STATS: BoxStat[] = ["pts", "reb", "ast", "stl", "blk", "tov", "tpm"];
/** Convierte el archivo del robot en objetos con nombre. */
export function readForecasts(f: any): ForecastFile {
  const player = (r: any[]): ForecastPlayer => { const o = Object.fromEntries(f.columnasJugador.map((c: string, i: number) => [c, r[i]])); return { id: o.id, name: o.nombre, position: o.pos, minutes: o.minutos, play: o.prob, status: o.estado, reason: o.motivo, margin: o.margenMin, total: o.totalMin, per36: Object.fromEntries(STATS.map((k) => [k, o[k]])) as Record<BoxStat, number> }; };
  return {
    updated: f.actualizado, season: f.temporada, bookmaker: f.casa,
    model: { learnedFrom: f.modelo.aprendido, games: f.modelo.partidos, sd: f.modelo.desvio, sdProb: f.modelo.desvioProb, sdTotal: f.modelo.desvioTotal, reports: f.modelo.disponibilidad.partes, availability: f.modelo.disponibilidad.mismoDia },
    next: f.proximos.map((p: any) => ({ id: p.id, computed: p.calculado, frozen: !!p.congelado, report: p.parte ?? null, prob: p.prob, margin: p.margen, total: p.total, why: { quality: p.porque.calidad, court: p.porque.cancha, rest: p.porque.descanso, absences: p.porque.bajas }, base: p.base, pace: p.ritmo, home: p.local.map(player), away: p.visitante.map(player) })),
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

/** Reparte los 240 minutos de un equipo entre quienes juegan. Nadie pasa de 42. */
export function shareMinutes(players: { minutes: number; play: number }[]) { const raw = players.map((p) => p.minutes * p.play), t = raw.reduce((a, b) => a + b, 0) || 1; return raw.map((m) => Math.min(42, (m * 240) / t)); }

/** Rehace el pronóstico con otra disponibilidad: `choice` dice quién juega seguro y quién no; los demás, como estaban. */
export function simulate(f: Forecast, sdProb: number, choice: Record<string, boolean> = {}) {
  const side = (l: ForecastPlayer[]) => { const who = l.map((p) => (p.id in choice ? { ...p, play: choice[p.id] ? 1 : 0 } : p)), min = shareMinutes(who); return { minutes: new Map(l.map((p, i) => [p.id, min[i]])), margin: l.reduce((t, p, i) => t + min[i] * p.margin, 0), total: l.reduce((t, p, i) => t + min[i] * p.total, 0) }; };
  const h = side(f.home), a = side(f.away), margin = f.base[0] + h.margin - a.margin, total = f.base[1] + h.total + a.total;
  return { prob: normalCdf(margin / sdProb), margin, total, minutes: new Map([...h.minutes, ...a.minutes]) };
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
