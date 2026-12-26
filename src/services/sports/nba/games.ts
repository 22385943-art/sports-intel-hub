/** Lógica de los juegos, sin nada de pantalla: así se prueba con los datos publicados. Todas las cifras son reales. */
import { isRotation, PLAYER_METRICS as M, percentileOf, qualifies, showMetric, type Metric } from "./metrics";
import { styleDistance } from "./similarity";
import type { NBAPlayer, NBATeam, Num } from "./types";

type Stat = Metric<NBAPlayer>;

// ── Azar repetible ─────────────────────────────────────────────────────────────
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/** Números entre 0 y 1 que dependen solo de la semilla: con la fecha como semilla, el reto del día es igual para todos. */
export function random(seed: string): () => number {
  let a = hash(seed);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Baraja con una semilla. Que alguien entre o salga de la lista no mueve a los demás: el reto del día aguanta aunque lleguen datos nuevos. */
export const draw = <T extends { id: string }>(pool: T[], seed: string): T[] => pool.map((x) => [hash(`${seed}/${x.id}`), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const oneOf = <T,>(list: readonly T[], seed: string): T => list[Math.floor(random(`${seed}/one`)() * list.length)];

// ── Jugadores de esta temporada ────────────────────────────────────────────────
/** Los más valorados entre los que juegan de verdad: nombres que un aficionado reconoce. */
export const knownPlayers = (players: NBAPlayer[], count = 150) => players.filter((p) => isRotation(p) && p.rating).sort((a, b) => b.rating!.ovr - a.rating!.ovr).slice(0, count);
const GAME_STATS = ["ppg", "rpg", "apg", "spg", "bpg", "fg3m", "threePct", "ts"].map((k) => M[k]), shown = (m: Stat, p: NBAPlayer) => showMetric(m, m.get(p));
const able = (players: NBAPlayer[], m: Stat) => players.filter((p) => m.get(p) !== null && qualifies(m, p));

export interface Pair { metric: Stat; player: NBAPlayer; rival: NBAPlayer; value: number; hidden: number }
/** Dos jugadores y una estadística. Nunca empatan. */
export function makePair(players: NBAPlayer[], seed: string): Pair | null {
  const metric = oneOf(GAME_STATS, seed), pool = draw(able(knownPlayers(players), metric), seed), a = pool[0], b = pool.find((p) => shown(metric, p) !== shown(metric, a));
  return a && b ? { metric, player: a, rival: b, value: metric.get(a)!, hidden: metric.get(b)! } : null;
}
/** El mismo jugador, la temporada pasada contra esta. */
export function makeSeasons(players: NBAPlayer[], last: NBAPlayer[], seed: string): Pair | null {
  const metric = oneOf(GAME_STATS, seed), before = new Map(able(last, metric).map((p) => [p.id, p])), b = draw(able(knownPlayers(players), metric), seed).find((p) => before.has(p.id) && shown(metric, p) !== shown(metric, before.get(p.id)!));
  return b ? { metric, player: before.get(b.id)!, rival: b, value: metric.get(before.get(b.id)!)!, hidden: metric.get(b)! } : null;
}
/** Cinco jugadores con cinco cifras distintas. */
export function makeSort(players: NBAPlayer[], seed: string): { metric: Stat; players: NBAPlayer[]; order: string[] } | null {
  const metric = oneOf(GAME_STATS, seed), five: NBAPlayer[] = [];
  for (const p of draw(able(knownPlayers(players), metric), seed)) if (five.length < 5 && !five.some((x) => shown(metric, x) === shown(metric, p))) five.push(p);
  return five.length === 5 ? { metric, players: five, order: [...five].sort((a, b) => metric.get(b)! - metric.get(a)!).map((p) => p.id) } : null;
}
/** Cinco cifras de un jugador; una es, en realidad, de otro. Siempre hay bastante diferencia entre las dos. */
export function makeImpostor(players: NBAPlayer[], seed: string): { player: NBAPlayer; rows: { metric: Stat; value: number; owner: NBAPlayer | null }[] } | null {
  const pool = knownPlayers(players), stats = ["ppg", "rpg", "apg", "spg", "bpg", "fg3m", "threePct", "ts", "usg", "mpg"].map((k) => ({ id: k, m: M[k] }));
  for (const player of draw(pool, seed)) {
    const five = draw(stats.filter(({ m }) => m.get(player) !== null && qualifies(m, player)), `${seed}/${player.id}`).slice(0, 5);
    if (five.length < 5) continue;
    for (const { id, m } of five) {
      const values = pool.map((p) => m.get(p)), mine = percentileOf(m, m.get(player), values)!, owner = draw(able(pool, m), `${seed}/${id}`).find((p) => Math.abs(percentileOf(m, m.get(p), values)! - mine) >= 40);
      if (owner) return { player, rows: five.map((x) => ({ metric: x.m, value: x.m.get(x.id === id ? owner : player)!, owner: x.id === id ? owner : null })) };
    }
  }
  return null;
}
/** Cuatro nombres posibles para un perfil anónimo: del mismo puesto y nivel parecido, pero que no jueguen igual. */
export function makeBlind(players: NBAPlayer[], seed: string): { player: NBAPlayer; options: NBAPlayer[] } | null {
  const pool = knownPlayers(players, 90);
  for (const player of draw(pool, seed)) {
    const others = draw(pool.filter((p) => { const d = p.id === player.id ? null : styleDistance(player, p); return p.position === player.position && d !== null && d >= 15; }), `${seed}/x`).slice(0, 3);
    if (others.length === 3) return { player, options: draw([player, ...others], `${seed}/o`) };
  }
  return null;
}
/** Un mapa de tiros anónimo, de alguien que haya tirado bastante, y cuatro nombres. */
export function makeShots(players: NBAPlayer[], seed: string): { player: NBAPlayer; options: NBAPlayer[] } | null {
  const pool = [...players].filter((p) => !p.ghostPlayer && p.shotZones && p.rating).sort((a, b) => b.totals.fga - a.totals.fga).slice(0, 80), [player, ...rest] = draw(pool, seed), others = player ? rest.filter((p) => (styleDistance(player, p) ?? 0) >= 12).slice(0, 3) : [];
  return others.length === 3 ? { player, options: draw([player, ...others], `${seed}/o`) } : null;
}

// ── De mánager ─────────────────────────────────────────────────────────────────
export const BUDGET = 100;
/** Precio de juego, en créditos: solo depende de la nota global. No es un salario. */
export const priceOf = (p: NBAPlayer) => Math.max(1, Math.round(Math.max(0, p.rating!.ovr - 62) ** 2 / 25));
const CAP_STATS = ["ppg", "rpg", "apg", "fg3m"].map((k) => M[k]);
export interface Cap { metric: Stat; offers: NBAPlayer[]; target: number; best: NBAPlayer[]; bestTotal: number }
/** 24 fichajes y un presupuesto. La meta es el 90 % de lo mejor que se puede conseguir, así que siempre hay solución. */
export function makeCap(players: NBAPlayer[], seed: string): Cap | null {
  const metric = oneOf(CAP_STATS, seed), offers = draw(knownPlayers(players, 180).filter((p) => metric.get(p) !== null), seed).slice(0, 24), n = offers.length, v = offers.map((p) => metric.get(p)!), c = offers.map(priceOf);
  if (n < 24) return null;
  let bestTotal = -1, best: number[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const c3 = c[i] + c[j] + c[k]; if (c3 > BUDGET - 2) continue;
    for (let l = k + 1; l < n; l++) { const c4 = c3 + c[l]; if (c4 >= BUDGET) continue; for (let m = l + 1; m < n; m++) if (c4 + c[m] <= BUDGET) { const t = v[i] + v[j] + v[k] + v[l] + v[m]; if (t > bestTotal) { bestTotal = t; best = [i, j, k, l, m]; } } }
  }
  return best.length ? { metric, offers: [...offers].sort((a, b) => priceOf(b) - priceOf(a)), best: best.map((i) => offers[i]), bestTotal, target: Math.floor(bestTotal * 0.9) } : null;
}
export const TARGET_STATS = ["ppg", "rpg", "apg"].map((k) => M[k]);
export const sumOf = (players: NBAPlayer[], m: Stat) => Math.round(10 * players.reduce((t, p) => t + (m.get(p) ?? 0), 0)) / 10;
/** Nueve jugadores y la suma exacta de tres de ellos. */
export function makeTarget(players: NBAPlayer[], seed: string): { pool: NBAPlayer[]; secret: NBAPlayer[]; target: number[] } | null {
  const pool = draw(knownPlayers(players, 90), seed).slice(0, 9), secret = draw(pool, `${seed}/secret`).slice(0, 3);
  return pool.length === 9 ? { pool, secret, target: TARGET_STATS.map((m) => sumOf(secret, m)) } : null;
}
/** 100 es clavarlo. Rebotes y asistencias pesan más porque hay menos que puntos. */
export const targetScore = (sums: number[], target: number[]) => Math.max(0, Math.round(100 - Math.abs(sums[0] - target[0]) - 1.5 * Math.abs(sums[1] - target[1]) - 2 * Math.abs(sums[2] - target[2])));

// ── Memoria NBA: todos los jugadores desde 1996-97 ─────────────────────────────
export interface GameIndex { desde: string; hasta: string; columnasPromocion: string[]; promociones: Record<string, any[][]>; jugadores: Record<string, [name: string, teams: string, feats: string]> }
export interface Alum { id: string; name: string; /** Franquicia → años en que acaban sus temporadas con ella. */ teams: Map<string, number[]>; feats: Set<string>; from: number; to: number; seasons: number }

const yearOf = (two: string) => Number(two) + (Number(two) >= 90 ? 1900 : 2000);
/** Descifra el índice y le añade los equipos de la temporada en curso, que acaba en el año `end`. */
export function readAlumni(index: GameIndex, players: NBAPlayer[], end: number): Alum[] {
  const all = new Map<string, Alum>(), add = (id: string, name: string) => all.get(id) ?? all.set(id, { id, name, teams: new Map(), feats: new Set(), from: end, to: end, seasons: 0 }).get(id)!;
  for (const [id, [name, teams, feats]] of Object.entries(index.jugadores)) {
    const a = add(id, name); a.feats = new Set(feats.split(" ").filter(Boolean));
    for (const part of teams.split(",")) { const [team, ...spans] = part.split(" "); a.teams.set(team, spans.flatMap((s) => { const [x, y = x] = s.split("-").map(yearOf); return Array.from({ length: y - x + 1 }, (_, i) => x + i); })); }
  }
  for (const p of players) if (!p.ghostPlayer) { const a = add(p.id, p.name); for (const t of p.teams) { const years = a.teams.get(t) ?? a.teams.set(t, []).get(t)!; if (!years.includes(end)) years.push(end); } }
  for (const a of all.values()) { const years = new Set([...a.teams.values()].flat()); a.seasons = years.size; a.from = Math.min(...years); a.to = Math.max(...years); }
  return [...all.values()];
}

/** Dónde coincidieron: mismo equipo y misma temporada. */
export const together = (a: Alum, b: Alum) => [...a.teams].flatMap(([team, years]) => { const both = b.teams.get(team)?.filter((y) => years.includes(y)) ?? []; return both.length ? [{ team, years: both }] : []; });
export interface Chain { from: Alum; to: Alum; answers: Alum[] }
/** Dos All-Stars que nunca coincidieron y todos los que fueron compañeros de ambos. */
export function makeChain(alumni: Alum[], seed: string): Chain | null {
  const stars = draw(alumni.filter((a) => a.feats.has("as") && a.seasons >= 5), seed);
  for (let i = 1; i < stars.length; i++) for (let j = 0; j < i; j++) {
    const from = stars[j], to = stars[i];
    if (together(from, to).length) continue;
    const answers = alumni.filter((x) => x !== from && x !== to && together(from, x).length > 0 && together(to, x).length > 0).sort((a, b) => b.seasons - a.seasons);
    if (answers.filter((x) => x.seasons >= 6).length >= 2) return { from, to, answers };
  }
  return null;
}

/** Logros que cuentan en la cuadrícula. Los calcula scripts/nba/historico/indices.mjs con temporadas terminadas. */
export const FEATS: Record<string, [label: string, detail: string, never: string]> = {
  mvp: ["MVP", "Most Valuable Player", "never won MVP"], dpoy: ["DPOY", "Defensive Player of the Year", "never won Defensive Player of the Year"], roy: ["Rookie of the Year", "Won the award", "never won Rookie of the Year"],
  smoy: ["Sixth Man", "Won Sixth Man of the Year", "never won Sixth Man of the Year"], mip: ["Most Improved", "Won Most Improved Player", "never won Most Improved Player"],
  nba: ["All-NBA", "Any of the All-NBA teams", "never made an All-NBA team"], def: ["All-Defense", "Any of the All-Defensive teams", "never made an All-Defensive team"], as: ["All-Star", "Picked for an All-Star Game", "never was an All-Star"],
  p20: ["20+ points", "Per game in a season", "never averaged 20 points in a season"], r10: ["10+ rebounds", "Per game in a season", "never averaged 10 rebounds in a season"], a7: ["7+ assists", "Per game in a season", "never averaged 7 assists in a season"],
  s2: ["2+ steals", "Per game in a season", "never averaged 2 steals in a season"], b2: ["2+ blocks", "Per game in a season", "never averaged 2 blocks in a season"], t200: ["200+ threes", "Made in a season", "never made 200 threes in a season"],
  t40: ["40% from three", "In a season, at least 82 made", "never shot 40% from three in a season with 82 made"], l90: ["90% free throws", "In a season, at least 125 made", "never shot 90% from the line in a season with 125 made"], c50: ["50% shooting", "In a season, at least 300 baskets", "never shot 50% in a season with 300 baskets"],
};
export interface Criterion { id: string; team: string | null; label: string; detail: string }
export const meets = (a: Alum, c: Criterion) => (c.team ? a.teams.has(c.team) : a.feats.has(c.id));
export interface Grid { rows: Criterion[]; cols: Criterion[]; /** Respuestas válidas de cada casilla, de arriba abajo y de izquierda a derecha. */ answers: Alum[][] }
/** ¿Se pueden llenar las nueve casillas sin repetir jugador? Empieza por la que menos respuestas tiene. */
export function solvable(answers: Alum[][]): boolean { const used = new Set<string>(); return [...answers].sort((a, b) => a.length - b.length).every((l) => { const x = l.find((a) => !used.has(a.id)); if (x) used.add(x.id); return !!x; }); }
/** Cuadrícula de 3×3: dos equipos y un logro por lado, con cinco respuestas o más en cada casilla. */
export function makeGrid(alumni: Alum[], teams: { abbr: string; name: string }[], seed: string): Grid | null {
  const clubs = teams.map((t) => ({ id: t.abbr, team: t.abbr, label: t.name, detail: "Played for the franchise" })), feats = Object.entries(FEATS).map(([id, [label, detail]]) => ({ id, team: null, label, detail }));
  for (let n = 0; n < 200; n++) {
    const t = draw(clubs, `${seed}/${n}`), f = draw(feats, `${seed}/${n}`), cols: Criterion[] = [t[0], t[1], f[0]], rows: Criterion[] = [t[2], t[3], f[1]], answers = rows.flatMap((r) => cols.map((c) => alumni.filter((a) => meets(a, r) && meets(a, c))));
    if (answers.every((l) => l.length >= 5) && solvable(answers)) return { rows, cols, answers };
  }
  return null;
}

export interface Rookie { id: string; name: string; team: string; age: Num; gp: number; mpg: number; ppg: number; rpg: number; apg: number; spg: number; bpg: number; ts: Num; /** Valor de toda su carrera sobre un suplente cualquiera, hasta hoy. */ vorp: number }
/** Ocho novatos de un mismo año: las tres mejores carreras y otros cinco. */
export function makeClass(index: GameIndex, players: NBAPlayer[], seed: string): { season: string; rookies: Rookie[]; best: string[] } | null {
  const season = oneOf(Object.keys(index.promociones), seed), now = new Map(players.filter((p) => !p.ghostPlayer).map((p) => [p.id, p.adv.vorp ?? 0]));
  if (!season) return null;
  const all = index.promociones[season].map((row) => { const o: any = Object.fromEntries(index.columnasPromocion.map((k, i) => [k, row[i]])); return { ...o, team: o.equipo, age: o.edad, name: index.jugadores[o.id][0], vorp: Math.round(10 * (o.vorp + (now.get(o.id) ?? 0))) / 10 } as Rookie; }).sort((a, b) => b.vorp - a.vorp);
  // Sin empate entre el tercero y el resto.
  const best = all.slice(0, 3), rest = draw(all.slice(3).filter((r) => r.vorp < best[2].vorp), seed).slice(0, 5);
  return { season, rookies: draw([...best, ...rest], `${seed}/o`), best: best.map((r) => r.id) };
}

// ── Jugador misterioso ─────────────────────────────────────────────────────────
export const heightInches = (h: string | null | undefined): Num => { const m = h?.match(/(\d+)' ?(\d+)/); return m ? 12 * Number(m[1]) + Number(m[2]) : null; };
export interface Clue { label: string; value: string; state: "yes" | "near" | "no"; arrow: "up" | "down" | null }
/** Qué se acierta y qué no: verde, igual; ámbar, cerca; la flecha dice hacia dónde está la respuesta. */
export function cluesFor(guess: NBAPlayer, target: NBAPlayer, teams: NBATeam[]): Clue[] {
  const A = teams.find((t) => t.abbreviation === guess.teamId), B = teams.find((t) => t.abbreviation === target.teamId), same = (label: string, value: string | null, yes: boolean, near = false): Clue => ({ label, value: value ?? "—", state: yes ? "yes" : near ? "near" : "no", arrow: null });
  const number = (label: string, x: Num, y: Num, close: number, text: string): Clue => ({ label, value: x === null ? "—" : text, state: x === null || y === null ? "no" : x === y ? "yes" : Math.abs(x - y) <= close ? "near" : "no", arrow: x === null || y === null || x === y ? null : y > x ? "up" : "down" });
  const ppg = [guess, target].map((p) => Math.round(10 * p.stats.ppg) / 10), jersey = [guess, target].map((p) => (p.bio?.jersey == null || p.bio.jersey === "" ? null : Number(p.bio.jersey)));
  return [
    same("Team", guess.teamId, guess.teamId === target.teamId, !!A && A.division === B?.division), same("Conference", A?.conference ?? null, !!A && A.conference === B?.conference), same("Position", guess.position, guess.position === target.position),
    number("Height", heightInches(guess.bio?.height), heightInches(target.bio?.height), 2, guess.bio?.height ?? ""), number("Age", guess.age, target.age, 2, String(guess.age)), number("Number", jersey[0], jersey[1], 3, `#${guess.bio?.jersey}`), number("Points", ppg[0], ppg[1], 3, ppg[0].toFixed(1)),
  ];
}
/** Alguien reconocible: entre los 120 más valorados. */
export const makeMystery = (players: NBAPlayer[], seed: string): NBAPlayer | null => draw(knownPlayers(players, 120), seed)[0] ?? null;
