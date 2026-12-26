/** Parecido de estilo entre jugadores: cómo juegan, no cómo de buenos son. */
import { isRotation } from "./metrics";
import type { NBAPlayer, Num } from "./types";

/** Percentiles que describen el papel: cuánto tira y desde dónde, cuánto se fabrica él, pase, rebote y defensa. */
const STYLE = ["USG", "Scoring", "RimFgm", "MidFgm", "ThreePA", "FtaRate", "ShotCreation", "AstPct", "BallSecurity", "OReb", "DReb", "Steals", "Blocks"];

/** Distancia media entre dos perfiles, en puntos de percentil. `null` si comparten muy pocos datos. */
export function styleDistance(a: NBAPlayer, b: NBAPlayer): Num {
  const gaps = STYLE.map((k) => [a.percentiles[k], b.percentiles[k]]).filter(([x, y]) => typeof x === "number" && typeof y === "number").map(([x, y]) => (x! - y!) ** 2);
  return gaps.length < 8 ? null : Math.sqrt(gaps.reduce((t, g) => t + g, 0) / gaps.length);
}

const poolFor = (p: NBAPlayer, players: NBAPlayer[]) => players.filter((x) => x.id !== p.id && isRotation(x)).map((player) => ({ player, distance: styleDistance(p, player) })).filter((x): x is { player: NBAPlayer; distance: number } => x.distance !== null);

/** Los jugadores de rotación de una temporada que más se parecen a `p`, del más parecido al menos. */
export const mostAlike = (p: NBAPlayer, players: NBAPlayer[], count = 5) => poolFor(p, players).sort((a, b) => a.distance - b.distance).slice(0, count).map((x) => x.player);

/** Qué parte de los jugadores de rotación de esa temporada se parece a `a` menos que `b` (0-100). 50 sería un jugador cualquiera. */
export function alikeShare(a: NBAPlayer, b: NBAPlayer, players: NBAPlayer[]): Num {
  const d = styleDistance(a, b), pool = poolFor(a, players).filter((x) => x.player.id !== b.id);
  return d === null || !pool.length ? null : Math.round((100 * pool.filter((x) => x.distance > d).length) / pool.length);
}
