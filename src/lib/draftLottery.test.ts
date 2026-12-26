import { describe, expect, it } from "vitest";
import { lotteryField, type LotteryRow } from "./draftLottery";

/** Una liga entera: Washington es el peor y Utah, el cuarto peor. */
const conference = (name: "East" | "West", teams: string[], last: number): LotteryRow[] => teams.map((abbreviation, i) => {
  const wins = Math.round(60 - (i * (60 - last)) / 14);
  return { abbreviation, conference: name, rank: i + 1, wins, losses: 82 - wins, winPct: wins / 82, ppg: 110 + wins / 10, oppPpg: 114 };
});
const LEAGUE = [
  ...conference("East", ["BOS", "NYK", "CLE", "DET", "ORL", "PHI", "ATL", "MIA", "TOR", "CHI", "CHA", "MIL", "IND", "BKN", "WAS"], 12),
  ...conference("West", ["OKC", "SAS", "DEN", "HOU", "LAL", "MIN", "GSW", "LAC", "PHX", "POR", "DAL", "NOP", "MEM", "SAC", "UTA"], 18),
];

/** El sorteo tal como se hace: bola a bola, bajando a quien no puede elegir tan arriba y con el tope del 12 para los tres peores. */
function draw(field: ReturnType<typeof lotteryField>, random: () => number): number[] {
  let left = field.map((e, i) => ({ i, balls: e.balls }));
  const picks: number[] = Array(field.length).fill(-1), place = (i: number, from: number) => { let s = from; while (picks[s] !== -1) s++; picks[s] = i; };
  for (let slot = 0; slot < field.length; slot++) {
    while (picks[slot] === -1) {
      const pending = left.filter((x) => field[x.i].worst === 12);
      let chosen = pending.length && 12 - slot <= pending.length ? pending[0] : undefined;
      if (!chosen) { let r = random() * left.reduce((s, x) => s + x.balls, 0); chosen = left.find((x) => (r -= x.balls) < 0) ?? left[left.length - 1]; }
      left = left.filter((x) => x !== chosen);
      place(chosen.i, Math.max(slot, field[chosen.i].best - 1));
    }
  }
  return picks;
}

describe("draft lottery 3-2-1", () => {
  const field = lotteryField(LEAGUE, 2027), of = (team: string) => field.find((e) => e.teams[0].abbreviation === team)!;

  it("reparte 37 bolas entre 16 participantes", () => {
    expect(field).toHaveLength(16);
    expect(field.reduce((s, e) => s + e.balls, 0)).toBe(37);
    expect(field.filter((e) => e.kind === "relegated").map((e) => e.teams[0].abbreviation)).toContain("WAS");
  });

  it("da las cifras publicadas cuando no hay límites", () => {
    const free = lotteryField(LEAGUE, 2028), chance = (kind: string) => Number((100 * free.find((e) => e.kind === kind)!.first).toFixed(1));
    expect([chance("relegated"), chance("out"), chance("loser")]).toEqual([5.4, 8.1, 2.7]);
  });

  it("suma un número 1 y cinco puestos entre los cinco primeros", () => {
    expect(field.reduce((s, e) => s + e.first, 0)).toBeCloseTo(1, 10);
    expect(field.reduce((s, e) => s + e.topFive, 0)).toBeCloseTo(5, 10);
  });

  it("aplica los límites de 2027", () => {
    expect(of("WAS")).toMatchObject({ first: 0, best: 2 });
    expect(of("UTA")).toMatchObject({ first: 0, topFive: 0, best: 6 });
  });

  it("coincide con sortear 200.000 veces", () => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, N = 200_000, first = Array(16).fill(0), five = Array(16).fill(0), worst = Array(16).fill(0);
    for (let n = 0; n < N; n++) draw(field, random).forEach((team, slot) => { if (slot === 0) first[team]++; if (slot < 5) five[team]++; worst[team] = Math.max(worst[team], slot + 1); });
    field.forEach((e, i) => {
      expect(Math.abs(first[i] / N - e.first)).toBeLessThan(0.004);
      expect(Math.abs(five[i] / N - e.topFive)).toBeLessThan(0.005);
      expect(worst[i]).toBeLessThanOrEqual(e.worst);
    });
  });
});
