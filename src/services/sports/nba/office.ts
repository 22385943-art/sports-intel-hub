/**
 * Contratos y traspasos. Los calcula el robot (scripts/nba/lib/gerencia.mjs) y aquí se leen. Para comprobar un traspaso inventado por el usuario se usan
 * las mismas reglas salariales, el mismo reparto de minutos y el mismo simulador que el robot.
 */
import { arreglo, falta, NECESIDADES, puntosDe, temporadaCon, valorar, type Momento, type Necesidad } from "../../../../scripts/nba/lib/gerencia.mjs";
import { revisarTraspaso, type Contrato, type DatosSalariales, type Revision, type Topes } from "../../../../scripts/nba/lib/traspaso.mjs";
import type { Projection } from "./projections";
import type { NBAPlayer, NBATeam, Num } from "./types";

export type Need = Necesidad;
export type Moment = Momento;
export type DealKind = "rookie" | "minimum" | "middle" | "big";
export interface Contract {
  id: string; name: string; team: string; position: string | null; age: Num; /** Temporada de NBA en la que está: 1 es un debutante. */ year: Num;
  salary: Num; /** La cifra exacta no se ha publicado: la hemos deducido. */ about: "deduced" | "minimum" | null; twoWay: boolean; kind: DealKind;
  /** Última temporada con contrato («2028-29»). `null` si no se sabe. */ until: string | null; untilEnd: Num; veto: boolean; blocked: string | null; kicker: Num; extension: { total: number; years: number } | null;
  /** Victorias que suma en 82 partidos a su nivel de hoy. `null` si no hay medida. */ wins: Num; /** Lo que cuesta ese rendimiento en el mercado. */ worth: Num; /** Lo que vale menos lo que cobra. */ surplus: Num;
}
export interface SalaryFile { updated: string; checked: string; season: string; /** Precio de una victoria. */ price: number; caps: Topes; teams: Record<string, { payroll: number; other: number; players: number }>; contracts: Map<string, Contract>; raw: DatosSalariales }

const seasonOf = (end: number) => `${end - 1}-${String(end % 100).padStart(2, "0")}`;
/** Lo que paga el mercado por unas victorias: el mínimo y, encima, cada victoria a su precio. */
export const worthOf = (f: Pick<SalaryFile, "price" | "caps">, wins: number) => f.caps.minimo + f.price * Math.max(0, wins);

/** Los cuatro primeros años son de contrato de novato; el mínimo de un veterano no llega a 3,9 millones. */
const kindOf = (c: any): DealKind => (c.salario > 25e6 ? "big" : (c.exp ?? 9) <= 4 ? "rookie" : c.salario < 3.9e6 ? "minimum" : "middle");

export function readSalaries(f: any): SalaryFile {
  const base = { price: f.precio as number, caps: f.topes as Topes };
  return {
    ...base, updated: f.actualizado, checked: f.revisado, season: f.temporada,
    teams: Object.fromEntries(Object.entries<any>(f.equipos).map(([t, e]) => [t, { payroll: e.nomina, other: e.otros, players: e.fichas }])),
    raw: { topes: f.topes, duro: f.duro, equipos: f.equipos, jugadores: f.jugadores },
    contracts: new Map(Object.entries<any>(f.jugadores).map(([id, c]): [string, Contract] => {
      const worth = c.valor === null || c.valor === undefined ? null : worthOf(base, c.valor);
      return [id, {
        id, name: c.nombre, team: c.equipo, position: c.pos, age: c.edad, year: c.exp, salary: c.salario ?? null, about: c.como === "calculado" ? "deduced" : c.como === "supuesto" ? "minimum" : null, twoWay: !!c.dosVias, kind: kindOf(c),
        until: c.hasta ? seasonOf(c.hasta) : null, untilEnd: c.hasta ?? null, veto: !!c.veto, blocked: c.bloqueado ?? null, kicker: c.prima ?? null, extension: c.extension ? { total: c.extension[0], years: c.extension[1] } : null,
        wins: c.valor ?? null, worth, surplus: worth !== null && c.salario ? worth - c.salario : null,
      }];
    })),
  };
}

// ── Traspasos ────────────────────────────────────────────────────────────────────
export type DraftPicks = "none" | "second" | "seconds" | "first" | "firsts";
/** Lo que cambia para un equipo. */
export interface TradeEffect { wins: number; playoffs: number; title: number }
export interface TradeSide { team: string; sends: string[]; /** Puntos por partido. */ points: number; /** Millones que ganan o pierden sus contratos. */ future: number; effect: TradeEffect | null }
export interface TradeIdea { /** Quien pide el consejo y el otro equipo. */ sides: [TradeSide, TradeSide]; target: string; pick: DraftPicks; /** Quién añade la elección. */ picksFrom: string | null; from: string | null }
export interface TeamOffice { moment: Moment; /** Percentil del equipo en cada cosa. */ level: Record<Need, number>; untouchable: Set<string>; ideas: TradeIdea[] }
export interface TradePiece { id: string; team: string; /** Minutos que suele jugar. */ minutos: number; prob: number; margen: number; /** Lo que le queda de valor a su contrato, en millones. */ asset: number }
export interface TradeFile { updated: string; day: string; open: boolean; teams: Record<string, TeamOffice>; pieces: Map<string, TradePiece> }

export function readTrades(f: any, salaries: SalaryFile): TradeFile {
  const effect = (e?: number[]): TradeEffect | null => (e ? { wins: e[0], playoffs: e[1], title: e[2] } : null);
  return {
    updated: f.actualizado, day: f.dia, open: f.abierto,
    teams: Object.fromEntries(Object.entries<any>(f.equipos).map(([team, e]) => [team, {
      moment: e.momento, level: e.perfil, untouchable: new Set<string>(e.intocables),
      ideas: e.ideas.map((i: any): TradeIdea => ({
        target: i.objetivo, pick: i.ronda, picksFrom: i.pone === "da" ? team : i.pone === "recibe" ? i.con : null, from: i.desde,
        sides: [{ team, sends: i.da, points: i.puntos[0], future: i.futuro[0], effect: effect(i.efecto?.[0]) }, { team: i.con, sends: i.recibe, points: i.puntos[1], future: i.futuro[1], effect: effect(i.efecto?.[1]) }],
      })),
    }])),
    pieces: new Map(Object.entries<any[]>(f.jugadores).map(([id, [minutos, prob, margen, asset]]) => [id, { id, team: salaries.contracts.get(id)?.team ?? "", minutos, prob, margen, asset }])),
  };
}

export const NEEDS = Object.keys(NECESIDADES) as Need[];
/** Lo que arregla (o empeora) cada cosa un cambio de jugadores. 1 es un titular de los mejores de la liga en eso. */
export function needsChange(incoming: string[], outgoing: string[], file: TradeFile, players: Map<string, NBAPlayer>): Record<Need, number> {
  const get = (ids: string[]) => ids.map((id) => ({ minutos: file.pieces.get(id)?.minutos ?? 0, percentiles: players.get(id)?.percentiles ?? {} }));
  return arreglo(get(incoming), get(outgoing));
}

export interface Target { id: string; need: Need; /** Percentil del jugador en lo que le falta al equipo. */ level: number; score: number; surplus: Num }
/** Jugadores de otros equipos que se podrían mover y que son buenos en lo que peor hace el equipo. Uno solo aparece donde más ayuda. */
export function findTargets(team: string, file: TradeFile, salaries: SalaryFile, players: Map<string, NBAPlayer>, { perNeed = 4, needs = 3 } = {}): { need: Need; targets: Target[] }[] {
  const me = file.teams[team], worst = NEEDS.filter((n) => falta(me.level[n]) > 0).sort((a, b) => falta(me.level[b]) * NECESIDADES[b].peso - falta(me.level[a]) * NECESIDADES[a].peso).slice(0, needs), used = new Set<string>();
  return worst.map((need) => {
    const targets = [...file.pieces.values()].flatMap((p): Target[] => {
      const c = salaries.contracts.get(p.id), them = file.teams[p.team], level = NECESIDADES[need].jugador(players.get(p.id)?.percentiles ?? {});
      if (!c?.salary || !them || p.team === team || them.untouchable.has(p.id) || level === null || level < 65 || p.minutos < 14 || (c.wins ?? 0) < 0.5) return [];
      return [{ id: p.id, need, level, surplus: c.surplus, score: ((level - 50) / 50) * Math.min(1, p.minutos / 28) + 0.09 * (c.wins ?? 0) }];
    }).sort((a, b) => b.score - a.score).filter((t) => !used.has(t.id)).slice(0, perNeed);
    targets.forEach((t) => used.add(t.id));
    return { need, targets };
  });
}

export interface TradeCheck { rules: Revision; points: [number, number]; future: [number, number]; effect: [TradeEffect, TradeEffect]; now: [TradeEffect, TradeEffect] }
/** Prepara la comprobación de traspasos entre dos equipos: primero las reglas y después lo que cambia en lo que queda de temporada. */
export function tradeChecker(file: TradeFile, salaries: SalaryFile, projection: Projection) {
  const runs = 3000, base = temporadaCon(projection.setup, {}, { veces: runs }), rosters = new Map<string, TradePiece[]>();
  for (const p of file.pieces.values()) rosters.set(p.team, [...(rosters.get(p.team) ?? []), p]);
  const strength = (team: string, out: string[], incoming: string[]) => valorar([...(rosters.get(team) ?? []).filter((p) => !out.includes(p.id)), ...incoming.flatMap((id) => file.pieces.get(id) ?? [])].map((p) => ({ ...p, grupo: "F" as const }))).puntos;
  const wins = (ids: string[]) => ids.map((id) => salaries.contracts.get(id)?.wins ?? 0), gain = (team: string, out: string[], incoming: string[]) => puntosDe(strength(team, out, incoming) - strength(team, [], []), wins(incoming), wins(out));
  const asset = (ids: string[]) => ids.reduce((s, id) => s + (file.pieces.get(id)?.asset ?? 0), 0);
  return (a: string, b: string, fromA: string[], fromB: string[]): TradeCheck => {
    const rules = revisarTraspaso([{ equipo: a, da: fromA, recibe: fromB }, { equipo: b, da: fromB, recibe: fromA }], salaries.raw, file.day), i = projection.order.indexOf(a), k = projection.order.indexOf(b);
    const points: [number, number] = [gain(a, fromA, fromB), gain(b, fromB, fromA)], after = temporadaCon(projection.setup, { [i]: points[0], [k]: points[1] }, { veces: runs });
    const change = (n: number): TradeEffect => ({ wins: after[n].victorias - base[n].victorias, playoffs: after[n].playoffs - base[n].playoffs, title: after[n].titulo - base[n].titulo }), today = (n: number): TradeEffect => ({ wins: base[n].victorias, playoffs: base[n].playoffs, title: base[n].titulo });
    const future = asset(fromB) - asset(fromA);
    return { rules, points, future: [future, -future], effect: [change(i), change(k)], now: [today(i), today(k)] };
  };
}

/** Puesto del equipo en la liga en cada una de las cifras que forman una necesidad. */
export const needRank = (team: string, need: Need, teams: NBATeam[]) => { const of = (t: NBATeam, i: number) => NECESIDADES[need].equipo(t)[i], me = teams.find((t) => t.abbreviation === team); return me ? NECESIDADES[need].equipo(me).map((v, i) => 1 + teams.filter((t) => of(t, i) > v).length) : []; };
export type { Contrato };
