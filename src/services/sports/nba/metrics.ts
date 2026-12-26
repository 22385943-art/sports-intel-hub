/**
 * Catálogo de métricas de la NBA: cómo se llama cada una, qué mide, cómo se escribe y qué mínimo hace falta para entrar en una lista.
 * Todas las páginas leen de aquí. Así una métrica no puede salir con dos nombres, dos valores o dos criterios distintos.
 */
import { Activity, Brain, Crosshair, Flame, ShieldAlert, Target, TrendingUp, type LucideIcon } from "lucide-react";
import type { NBAPlayer, NBATeam, Num } from "./types";

/** Color e icono de cada familia. El color acompaña siempre a la misma familia, en todas las páginas. */
export const FAMILIES = {
  scoring: { label: "Scoring", color: "#fb923c", icon: Flame },
  shooting: { label: "Shooting", color: "#c084fc", icon: Target },
  playmaking: { label: "Playmaking", color: "#22d3ee", icon: Brain },
  rebounding: { label: "Rebounding", color: "#34d399", icon: Activity },
  defense: { label: "Defense", color: "#fb7185", icon: ShieldAlert },
  impact: { label: "Impact", color: "#facc15", icon: TrendingUp },
  clutch: { label: "Clutch", color: "#60a5fa", icon: Crosshair },
} satisfies Record<string, { label: string; color: string; icon: LucideIcon }>;
export type Family = keyof typeof FAMILIES;

/** Mínimo para clasificarse. `part`: parte de una temporada de 82 partidos que lleva jugada el equipo. */
export interface Minimum { ok: (p: NBAPlayer, part: number) => boolean; text: (part: number) => string }

export interface Metric<T> {
  key: string; label: string; short: string; about: string; family: Family; color: string; icon: LucideIcon;
  get: (x: T) => Num;
  decimals: number; percent: boolean; signed: boolean; lowerIsBetter: boolean;
  /** Nombre del percentil calculado con esta misma métrica, si lo hay. */
  percentile: string | null;
  minimum: Minimum | null;
}

// ── Mínimos ────────────────────────────────────────────────────────────────────
// Los de porcentajes y medias son los oficiales de la NBA; los de métricas avanzadas, los de Basketball-Reference. Proporcionales a los partidos jugados.
const n = (x: number) => Math.ceil(x).toLocaleString("en-US");
const total = (field: string, perSeason: number, what: string): Minimum => ({ ok: (p, part) => (p.totals[field] ?? 0) >= perSeason * part, text: (part) => `${n(perSeason * part)} ${what}${part < 1 ? ` so far, the pace of ${n(perSeason)} over 82 games` : ""}` });
const games = (field?: string, perSeason = 0, what = ""): Minimum => ({
  ok: (p, part) => p.stats.gp >= 0.7 * 82 * part || (!!field && (field === "reb" ? p.totals.orb + p.totals.drb : p.totals[field]) >= perSeason * part),
  text: (part) => `70% of the team's games${field ? ` or ${n(perSeason * part)} ${what}` : ""}`,
});
const minutes = (perSeason = 1500): Minimum => ({ ok: (p, part) => (p.stats.min ?? 0) >= perSeason * part, text: (part) => `${n(perSeason * part)} minutes${part < 1 ? ` so far, the pace of ${n(perSeason)} over 82 games` : ""}` });
const zone = (attempts: (p: NBAPlayer) => number, perSeason: number, what: string): Minimum => ({ ok: (p, part) => attempts(p) >= perSeason * part, text: (part) => `${n(perSeason * part)} ${what}` });
const clutch: Minimum = { ok: (p, part) => (p.clutch?.gp ?? 0) >= Math.max(3, 10 * part), text: (part) => `${Math.max(3, Math.ceil(10 * part))} clutch games` };

// ── Construcción ───────────────────────────────────────────────────────────────
type Options<T> = Partial<Pick<Metric<T>, "decimals" | "percent" | "signed" | "lowerIsBetter" | "percentile" | "minimum">>;
const at = <T,>(path: string) => { const keys = path.split("."); return (x: T): Num => { let v: any = x; for (const k of keys) v = v?.[k]; return typeof v === "number" && Number.isFinite(v) ? v : null; }; };
type Row<T> = [key: string, family: Family, label: string, short: string, source: string | ((x: T) => Num), about: string, options?: Options<T>];
const build = <T,>(rows: Row<T>[]) => Object.fromEntries(rows.map(([key, family, label, short, source, about, o = {}]) => [key, {
  key, family, label, short, about, color: FAMILIES[family].color, icon: FAMILIES[family].icon, get: typeof source === "string" ? at<T>(source) : source,
  decimals: 1, percent: false, signed: false, lowerIsBetter: false, percentile: null, minimum: null, ...o,
}])) as Record<string, Metric<T>>;

const ratio = (a: number, b: number): Num => (b ? Math.round((1000 * a) / b) / 10 : null);
const midAttempts = (p: NBAPlayer) => (p.shotZones ? p.shotZones.shortMid[1] + p.shotZones.longMid[1] : 0);
const PCT = { percent: true } as const, PLUS = { signed: true } as const;

export const PLAYER_METRICS = build<NBAPlayer>([
  ["ppg", "scoring", "Points per game", "PTS", "stats.ppg", "Points scored per game.", { minimum: games("pts", 1400, "points") }],
  ["pts36", "scoring", "Points per 36 minutes", "PTS/36", "per36Stats.ppg", "Scoring at the pace of a starter's minutes, so bench players can be compared.", { minimum: minutes(), percentile: "Scoring" }],
  ["usg", "scoring", "Usage rate", "USG%", "adv.usg", "Share of the team's plays the player finishes with a shot, free throws or a turnover while on the floor.", { ...PCT, minimum: minutes(), percentile: "USG" }],
  ["fg3m", "scoring", "Threes made per game", "3PM", "stats.fg3m", "Three-pointers made per game.", { minimum: games() }],
  ["fta", "scoring", "Free throws attempted per game", "FTA", "stats.fta", "Trips to the line per game.", { minimum: games() }],
  ["ftaRate", "scoring", "Free throw rate", "FTr", "adv.ftaRate", "Free throws attempted for every 100 shots from the field.", { minimum: total("fgm", 300, "made field goals"), percentile: "FtaRate" }],
  ["unassisted", "scoring", "Unassisted field goals", "UAST%", "scoring.pctFgmUast", "Share of the player's baskets that came without an assist.", { ...PCT, minimum: total("fgm", 300, "made field goals"), percentile: "ShotCreation" }],

  ["ts", "shooting", "True shooting %", "TS%", "adv.ts", "Scoring efficiency counting twos, threes and free throws.", { ...PCT, minimum: total("fgm", 300, "made field goals"), percentile: "Efficiency" }],
  ["rTS", "shooting", "True shooting vs league", "rTS", "adv.rTS", "True shooting compared with the league average of that season.", { ...PLUS, minimum: total("fgm", 300, "made field goals") }],
  ["efg", "shooting", "Effective field goal %", "eFG%", "adv.efg", "Field goal percentage where a three counts one and a half times.", { ...PCT, minimum: total("fgm", 300, "made field goals"), percentile: "EFG" }],
  ["fgPct", "shooting", "Field goal %", "FG%", "stats.fgPct", "Shots made out of shots taken.", { ...PCT, minimum: total("fgm", 300, "made field goals") }],
  ["threePct", "shooting", "Three-point %", "3P%", "stats.threePct", "Threes made out of threes taken.", { ...PCT, minimum: total("tpm", 82, "made threes"), percentile: "ThreePct" }],
  ["ftPct", "shooting", "Free throw %", "FT%", "stats.ftPct", "Free throws made out of free throws taken.", { ...PCT, minimum: total("ftm", 125, "made free throws"), percentile: "FtPct" }],
  ["rimPct", "shooting", "Finishing at the rim", "RIM%", (p) => (p.shotZones ? ratio(...p.shotZones.rim) : null), "Field goal percentage within four feet of the basket.", { ...PCT, minimum: zone((p) => p.shotZones?.rim[1] ?? 0, 150, "attempts at the rim"), percentile: "RimPct" }],
  ["midPct", "shooting", "Mid-range %", "MID%", (p) => (p.shotZones ? ratio(p.shotZones.shortMid[0] + p.shotZones.longMid[0], midAttempts(p)) : null), "Field goal percentage on twos from beyond four feet.", { ...PCT, minimum: zone(midAttempts, 150, "mid-range attempts"), percentile: "MidPct" }],
  ["threeRate", "shooting", "Three-point rate", "3PAr", "adv.threeRate", "Share of the player's shots that are threes.", { ...PCT, minimum: total("fgm", 300, "made field goals") }],

  ["apg", "playmaking", "Assists per game", "AST", "stats.apg", "Assists per game.", { minimum: games("ast", 400, "assists") }],
  ["ast36", "playmaking", "Assists per 36 minutes", "AST/36", "per36Stats.apg", "Assists at the pace of a starter's minutes.", { minimum: minutes(), percentile: "Playmaking" }],
  ["astPct", "playmaking", "Assist %", "AST%", "adv.astPct", "Share of teammates' baskets the player assisted while on the floor.", { ...PCT, minimum: minutes(), percentile: "AstPct" }],
  ["astTo", "playmaking", "Assist-to-turnover ratio", "AST/TO", "adv.astTo", "Assists for every turnover.", { decimals: 2, minimum: total("ast", 200, "assists"), percentile: "BallSecurity" }],
  ["astPts36", "playmaking", "Points created by assists per 36", "AST PTS/36", "per36Stats.astPts", "Points teammates scored directly from the player's passes, per 36 minutes.", { minimum: minutes(), percentile: "AstPtsCreated" }],
  ["topg", "playmaking", "Turnovers per game", "TOV", "stats.topg", "Turnovers per game.", { lowerIsBetter: true, minimum: games() }],
  ["tovPct", "playmaking", "Turnover %", "TOV%", "adv.tovPct", "Turnovers for every 100 plays finished.", { ...PCT, lowerIsBetter: true, minimum: minutes() }],

  ["rpg", "rebounding", "Rebounds per game", "REB", "stats.rpg", "Rebounds per game.", { minimum: games("reb", 800, "rebounds") }],
  ["reb36", "rebounding", "Rebounds per 36 minutes", "REB/36", "per36Stats.rpg", "Rebounds at the pace of a starter's minutes.", { minimum: minutes(), percentile: "Rebounding" }],
  ["rebPct", "rebounding", "Rebound %", "REB%", "adv.rebPct", "Share of the available rebounds the player grabs while on the floor.", { ...PCT, minimum: minutes() }],
  ["orebPct", "rebounding", "Offensive rebound %", "ORB%", "adv.orebPct", "Share of the team's misses the player recovers while on the floor.", { ...PCT, minimum: minutes(), percentile: "OReb" }],
  ["drebPct", "rebounding", "Defensive rebound %", "DRB%", "adv.drebPct", "Share of the opponent's misses the player recovers while on the floor.", { ...PCT, minimum: minutes(), percentile: "DReb" }],

  ["spg", "defense", "Steals per game", "STL", "stats.spg", "Steals per game.", { minimum: games("stl", 125, "steals") }],
  ["bpg", "defense", "Blocks per game", "BLK", "stats.bpg", "Blocks per game.", { minimum: games("blk", 100, "blocks") }],
  ["stocks36", "defense", "Steals + blocks per 36 minutes", "STOCKS/36", (p) => (typeof p.per36Stats.spg === "number" && typeof p.per36Stats.bpg === "number" ? Math.round(10 * (p.per36Stats.spg + p.per36Stats.bpg)) / 10 : null), "Steals plus blocks at the pace of a starter's minutes.", { minimum: minutes(), percentile: "Stocks" }],
  ["defRating", "defense", "Defensive rating on court", "DRTG", "adv.defRating", "Points the team allows per 100 possessions with the player on the floor. It depends a lot on teammates.", { lowerIsBetter: true, minimum: minutes(), percentile: "DefRtg" }],
  ["dbpm", "defense", "Defensive Box Plus/Minus", "DBPM", "adv.dbpm", "Defensive part of BPM: points per 100 possessions compared with an average player.", { ...PLUS, minimum: minutes(), percentile: "Defense" }],
  ["dws", "defense", "Defensive win shares", "DWS", "adv.dws", "Wins credited to the player's defense, added up over the season."],
  ["stlPct", "defense", "Steal %", "STL%", "adv.stlPct", "Opponent possessions that end in the player's steal while on the floor.", { ...PCT, minimum: minutes(), percentile: "Steals" }],
  ["blkPct", "defense", "Block %", "BLK%", "adv.blkPct", "Opponent two-point attempts the player blocks while on the floor.", { ...PCT, minimum: minutes(), percentile: "Blocks" }],

  ["ovr", "impact", "Overall rating", "OVR", (p) => p.rating?.ovr ?? null, "Our 58–99 rating. It blends impact (BPM), scoring and minutes with the weights that best told All-NBA players apart from 2010-11 to 2024-25.", { decimals: 0, minimum: minutes() }],
  ["si", "impact", "Sports Intel index", "SI+", "adv.si", "Our own index: 100 is an average player of that season in impact, production and shooting.", { decimals: 0, minimum: minutes() }],
  ["bpm", "impact", "Box Plus/Minus", "BPM", "adv.bpm", "Points per 100 possessions the player adds compared with an average player, estimated from the box score.", { ...PLUS, minimum: minutes(), percentile: "Impact" }],
  ["obpm", "impact", "Offensive Box Plus/Minus", "OBPM", "adv.obpm", "Offensive part of BPM.", { ...PLUS, minimum: minutes(), percentile: "Offense" }],
  ["per", "impact", "Player Efficiency Rating", "PER", "adv.per", "Per-minute production in one number. The league average is always 15.", { minimum: minutes(), percentile: "PER" }],
  ["vorp", "impact", "Value over replacement", "VORP", "adv.vorp", "BPM turned into a season total: the value added over a minimum-salary replacement.", { percentile: "VORP" }],
  ["ws", "impact", "Win shares", "WS", "adv.ws", "Team wins credited to the player, added up over the season."],
  ["ws48", "impact", "Win shares per 48 minutes", "WS/48", "adv.ws48", "Win shares per full game played. The league average is about 0.100.", { decimals: 3, minimum: minutes(), percentile: "WS48" }],
  ["netRtg", "impact", "Net rating on court", "NET", "adv.netRtg", "Point difference per 100 possessions with the player on the floor. It depends a lot on teammates.", { ...PLUS, minimum: minutes(), percentile: "NetRtg" }],
  ["onOff", "impact", "On/off difference", "ON/OFF", "adv.onOff", "How much better or worse the team's net rating is with the player on the floor than on the bench.", { ...PLUS, minimum: minutes(), percentile: "OnOff" }],
  ["mpg", "impact", "Minutes per game", "MIN", "stats.mpg", "Minutes per game.", { minimum: games() }],

  ["clutchPts", "clutch", "Clutch points", "CLU PTS", "clutch.pts", "Points in the last five minutes with the score within five.", { decimals: 0 }],
  ["clutchPpg", "clutch", "Clutch points per game", "CLU PPG", "clutch.ppg", "Clutch points per game with clutch time.", { minimum: clutch }],
  ["clutchTs", "clutch", "Clutch true shooting %", "CLU TS%", "clutch.ts", "True shooting in clutch time. Few shots: read it with care.", { ...PCT, minimum: { ok: (p, part) => clutch.ok(p, part) && (p.clutch!.fga + 0.44 * p.clutch!.fta) >= 40 * part, text: (part) => `${n(40 * part)} clutch attempts` } }],
]);

export const TEAM_METRICS = build<NBATeam>([
  ["netRtg", "impact", "Net rating", "NET", "netRtg", "Point difference per 100 possessions.", { ...PLUS, percentile: "NetRating" }],
  ["adjNet", "impact", "Schedule-adjusted net rating", "ADJ NET", "adjNet", "Net rating corrected for the strength of the opponents and home court.", PLUS],
  ["offRtg", "scoring", "Offensive rating", "ORTG", "offRtg", "Points scored per 100 possessions.", { percentile: "Offense" }],
  ["defRtg", "defense", "Defensive rating", "DRTG", "defRtg", "Points allowed per 100 possessions.", { lowerIsBetter: true, percentile: "Defense" }],
  ["pace", "impact", "Pace", "PACE", "pace", "Possessions per 48 minutes. Fast is neither good nor bad.", { percentile: "Pace" }],
  ["winPct", "impact", "Win %", "WIN%", "winPct", "Share of games won.", PCT],
  ["ppg", "scoring", "Points per game", "PTS", "ppg", "Points scored per game.", { percentile: "Points" }],
  ["oppPpg", "defense", "Points allowed per game", "OPP PTS", "oppPpg", "Points allowed per game.", { lowerIsBetter: true }],
  ["ptsPaint", "scoring", "Points in the paint", "PAINT", "ptsPaint", "Points in the paint per game.", { percentile: "PaintPts" }],
  ["ptsFb", "scoring", "Fast-break points", "FAST BREAK", "ptsFb", "Fast-break points per game.", { percentile: "FastBreak" }],
  ["pts2ndChance", "scoring", "Second-chance points", "2ND CHANCE", "pts2ndChance", "Points after an offensive rebound, per game.", { percentile: "SecondChance" }],
  ["ptsOffTov", "scoring", "Points off turnovers", "OFF TOV", "ptsOffTov", "Points scored after an opponent's turnover, per game.", { percentile: "PtsOffTov" }],
  ["tsPct", "shooting", "True shooting %", "TS%", "tsPct", "Scoring efficiency counting twos, threes and free throws.", { ...PCT, percentile: "Efficiency" }],
  ["efgPct", "shooting", "Effective field goal %", "eFG%", "efgPct", "Field goal percentage where a three counts one and a half times.", PCT],
  ["fgPct", "shooting", "Field goal %", "FG%", "fgPct", "Shots made out of shots taken.", { ...PCT, percentile: "FgPct" }],
  ["threePct", "shooting", "Three-point %", "3P%", "threePct", "Threes made out of threes taken.", { ...PCT, percentile: "ThreePct" }],
  ["ftPct", "shooting", "Free throw %", "FT%", "ftPct", "Free throws made out of free throws taken.", { ...PCT, percentile: "FtPct" }],
  ["ftaRate", "scoring", "Free throw rate", "FTr", "ftaRate", "Free throws attempted for every 100 shots from the field.", { percentile: "FtaRate" }],
  ["apg", "playmaking", "Assists per game", "AST", "apg", "Assists per game.", { percentile: "Playmaking" }],
  ["astPct", "playmaking", "Assisted field goals", "AST%", "astPct", "Share of the team's baskets that came from an assist.", { ...PCT, percentile: "BallMovement" }],
  ["astTo", "playmaking", "Assist-to-turnover ratio", "AST/TO", "astTo", "Assists for every turnover.", { decimals: 2, percentile: "BallSecurity" }],
  ["tovPct", "playmaking", "Turnover %", "TOV%", "tovPct", "Turnovers for every 100 possessions.", { ...PCT, lowerIsBetter: true, percentile: "TurnoverAvoidance" }],
  ["rebPct", "rebounding", "Rebound %", "REB%", "rebPct", "Share of all available rebounds.", { ...PCT, percentile: "Rebounding" }],
  ["orebPct", "rebounding", "Offensive rebound %", "ORB%", "orebPct", "Share of its own misses the team recovers.", { ...PCT, percentile: "OffReb" }],
  ["drebPct", "rebounding", "Defensive rebound %", "DRB%", "drebPct", "Share of the opponent's misses the team recovers.", { ...PCT, percentile: "DefReb" }],
  ["spg", "defense", "Steals per game", "STL", "spg", "Steals per game.", { percentile: "Steals" }],
  ["bpg", "defense", "Blocks per game", "BLK", "bpg", "Blocks per game.", { percentile: "Blocks" }],
  ["oppFgPct", "defense", "Opponent field goal %", "OPP FG%", "opp.oppFgPct", "Field goal percentage allowed.", { ...PCT, lowerIsBetter: true }],
  ["opp3ptPct", "defense", "Opponent three-point %", "OPP 3P%", "opp.opp3ptPct", "Three-point percentage allowed. A good part of it is luck.", { ...PCT, lowerIsBetter: true, percentile: "PerimDefense" }],
  ["oppEfgPct", "defense", "Opponent effective FG%", "OPP eFG%", "opp.oppEfgPct", "Effective field goal percentage allowed.", { ...PCT, lowerIsBetter: true }],
  ["oppTov", "defense", "Turnovers forced", "OPP TOV", "opp.oppTov", "Opponent turnovers per game.", { percentile: "TurnoversForced" }],
  ["oppPtsPaint", "defense", "Paint points allowed", "OPP PAINT", "opp.oppPtsPaint", "Points in the paint allowed per game.", { lowerIsBetter: true, percentile: "PaintDef" }],
  ["clutchNetRtg", "clutch", "Clutch net rating", "CLU NET", (t) => ((t.clutch?.gp ?? 0) >= 3 ? t.clutch!.netRtg : null), "Net rating in the last five minutes with the score within five. At least 3 games.", PLUS],
  ["clutchWinPct", "clutch", "Clutch win %", "CLU WIN%", (t) => ((t.clutch?.gp ?? 0) >= 3 ? t.clutch!.winPct : null), "Share of games with clutch time that the team won. At least 3 games.", PCT],
]);

// ── Uso ────────────────────────────────────────────────────────────────────────
/** El valor ya escrito, con su signo y su %; una raya si no hay dato. */
export const showMetric = (m: Pick<Metric<any>, "decimals" | "percent" | "signed">, v: Num | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${m.signed && v > 0 ? "+" : ""}${v.toFixed(m.decimals)}${m.percent ? "%" : ""}`;

const seasonPart = (p: NBAPlayer) => Math.min(1, Math.max(1, p.teamGames) / 82);
/** ¿Llega el jugador al mínimo de esta métrica? */
export const qualifies = (m: Metric<NBAPlayer>, p: NBAPlayer) => !p.ghostPlayer && (!m.minimum || m.minimum.ok(p, seasonPart(p)));
/** El mínimo escrito para el lector, con las cifras que tocan a esta altura de la temporada. */
export const minimumText = (m: Metric<any>, players: NBAPlayer[]) => m.minimum?.text(Math.min(1, Math.max(1, ...players.map((p) => p.teamGames)) / 82)) ?? null;

export interface Ranked<T> { item: T; value: number }
function rank<T>(list: T[], m: Metric<T>): Ranked<T>[] {
  return list.map((item) => ({ item, value: m.get(item) })).filter((x): x is Ranked<T> => x.value !== null).sort((a, b) => (m.lowerIsBetter ? a.value - b.value : b.value - a.value));
}
/** Clasificación de jugadores en una métrica. Quien no tiene el dato no aparece; quien no llega al mínimo, tampoco, salvo que se pida. */
export const rankPlayers = (players: NBAPlayer[], m: Metric<NBAPlayer>, everyone = false) => rank(players.filter((p) => !p.ghostPlayer && (everyone || qualifies(m, p))), m).sort((a, b) => (a.value === b.value ? (b.item.stats.min ?? 0) - (a.item.stats.min ?? 0) : 0));
export const rankTeams = (teams: NBATeam[], m: Metric<NBATeam>) => rank(teams, m);

/** Jugadores de rotación: al menos 15 minutos por partido y el 40 % de los partidos de su equipo. Es el grupo con el que comparan los percentiles. */
export const isRotation = (p: NBAPlayer) => !p.ghostPlayer && p.stats.mpg >= 15 && p.stats.gp >= Math.max(1, 0.4 * p.teamGames);
/** Percentil (0-100, siempre 100 es lo mejor) de un valor dentro de una lista. */
export function percentileOf(m: Metric<any>, value: Num, pool: Num[]): Num {
  const list = pool.filter((v): v is number => v !== null);
  if (value === null || !list.length) return null;
  const below = list.filter((v) => v < value).length, equal = list.filter((v) => v === value).length, p = Math.round((100 * (below + equal / 2)) / list.length);
  return m.lowerIsBetter ? 100 - p : p;
}
