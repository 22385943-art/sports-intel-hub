import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lotteryField, type LotteryRow } from "@/lib/draftLottery";
import { azar, preparar, sortear } from "../../../../scripts/nba/lib/simulacion.mjs";
import { likely, readHistory, readProjection, seasonPlayer } from "./projections";

/** Lo último que ha publicado el robot. */
const DIR = "public/data/temporadas", last = readdirSync(DIR).filter((t) => existsSync(`${DIR}/${t}/proyecciones.json`)).sort().pop();
const read = (name: string) => JSON.parse(readFileSync(`${DIR}/${last}/${name}.json`, "utf8")), file = last ? readProjection(read("proyecciones")) : null;
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

describe.skipIf(!file)("proyección publicada", () => {
  const p = file!;

  it("las probabilidades suman lo que tienen que sumar", () => {
    const total = (k: "title" | "finals" | "confFinals" | "second" | "playoffs" | "bestRecord" | "division" | "firstPick" | "topFivePick") => sum(p.teams.map((t) => t[k]));
    expect(p.teams).toHaveLength(30);
    for (const [k, n] of [["title", 1], ["finals", 2], ["confFinals", 4], ["second", 8], ["playoffs", 16], ["bestRecord", 1], ["division", 6], ["firstPick", 1], ["topFivePick", 5]] as const) expect(total(k), k).toBeCloseTo(n, 1);
    for (const t of p.teams) expect(sum(t.seeds), t.team).toBeCloseTo(1, 1);
  });

  it("cada equipo: la media cae dentro de su rango y nadie pierde lo ya ganado", () => {
    for (const t of p.teams) {
      expect(t.low, t.team).toBeGreaterThanOrEqual(t.wins); expect(t.high, t.team).toBeLessThanOrEqual(82 - t.losses);
      expect(t.projected, t.team).toBeGreaterThanOrEqual(t.low); expect(t.projected, t.team).toBeLessThanOrEqual(t.high);
      expect(sum(t.spread.chances.map((c, i) => c * (t.spread.from + i))) / sum(t.spread.chances), t.team).toBeCloseTo(t.projected, 0);
      expect([t.title, t.finals, t.confFinals, t.second, t.playoffs], t.team).toEqual([t.title, t.finals, t.confFinals, t.second, t.playoffs].sort((a, b) => a - b));
    }
  });

  it("la web juega temporadas con las mismas probabilidades que el robot", () => {
    const play = seasonPlayer(p), n = 3000, titles: Record<string, number> = {}, wins: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const s = play(1000 + i); titles[s.champion] = (titles[s.champion] ?? 0) + 1; for (const t of s.standings.flat()) wins[t.team] = (wins[t.team] ?? 0) + t.wins; }
    for (const t of p.teams) { expect(Math.abs((titles[t.team] ?? 0) / n - t.title), t.team).toBeLessThan(0.04); expect(Math.abs(wins[t.team] / n - t.projected), t.team).toBeLessThan(0.6); }
  });

  it("una temporada jugada cuadra y se repite con la misma semilla", () => {
    const play = seasonPlayer(p), s = play(7), all = s.standings.flat();
    expect(play(7)).toEqual(s);
    expect(all).toHaveLength(30); expect(sum(all.map((t) => t.wins))).toBe(sum(all.map((t) => t.losses)));
    if (p.gamesLeft > 0) for (const t of all) expect(t.wins + t.losses, t.team).toBe(82);
    s.bracket.forEach((rounds, c) => {
      expect(rounds.map((r) => r.length)).toEqual([4, 2, 1]);
      const inConference = new Set(s.standings[c].map((t) => t.team));
      rounds.forEach((r, i) => { for (const x of r) { expect(inConference.has(x.high) && inConference.has(x.low)).toBe(true); expect([x.high, x.low]).toContain(x.winner); expect(x.lost).toBeLessThan(4); if (i) expect(rounds[i - 1].map((y) => y.winner)).toEqual(expect.arrayContaining([x.high, x.low])); } });
    });
    expect([s.bracket[0][2][0].winner, s.bracket[1][2][0].winner].sort()).toEqual([s.final.high, s.final.low].sort()); expect(s.champion).toBe(s.final.winner);
    // Al sorteo van los puestos del 9 al 15 y quien pierda el partido entre el 7 y el 8, aunque después se clasifique.
    if (s.draft.length) { expect(new Set(s.draft).size).toBe(16); s.standings.forEach((l) => { const drawn = l.map((t) => s.draft.includes(t.team)); expect(drawn.slice(0, 6)).not.toContain(true); expect(drawn.slice(8)).not.toContain(false); expect(drawn[6]).not.toBe(drawn[7]); }); }
  });

  it("la historia acaba en el día de la proyección", () => {
    const h = readHistory(read("proyecciones-historia")), days = h.days.map((d) => d.day);
    expect(days).toEqual([...days].sort()); expect(days.at(-1)).toBe(p.day);
    for (let i = 0; i < days.length; i++) expect(sum(Object.values(h.teams).map((t) => t.title[i])), days[i]).toBeCloseTo(1, 1);
  });
});

describe("sorteo del draft", () => {
  it("bola a bola salen las probabilidades exactas de las normas", () => {
    // Una liga inventada solo para esta cuenta: el puesto dentro de la conferencia manda y no hay empates.
    const teams = Array.from({ length: 30 }, (_, i) => ({ conf: i < 15 ? 0 : 1, div: Math.floor(i / 5) })), won = teams.map((_, i) => 60 - 3 * (i % 15) - (i < 15 ? 0 : 1)), zero = teams.map(() => 0);
    const E = preparar({ equipos: teams, actual: { ganados: won, perdidos: won.map((w) => 82 - w), entre: teams.map(() => zero), conf: zero, div: zero, dif: zero }, quedan: [], fuerza: zero, cancha: 2, dias: { playin: 0, rondas: [0, 0, 0, 0] }, desvio: 13 });
    E.s.g.set(won); E.s.p.set(won.map((w) => 82 - w));
    const rows: LotteryRow[] = teams.map((t, i) => ({ abbreviation: String(i), conference: t.conf ? "West" : "East", rank: (i % 15) + 1, wins: won[i], losses: 82 - won[i], winPct: won[i] / 82, ppg: 110, oppPpg: 110 }));
    const field = lotteryField(rows, 1900), seeds = [0, 1].map((c) => Array.from({ length: 15 }, (_, i) => 15 * c + i)), r = azar(5), n = 60000, first = new Array(30).fill(0), five = new Array(30).fill(0);
    let worst = 0; const bottom = field.filter((e) => e.kind === "relegated").map((e) => Number(e.teams[0].abbreviation));
    for (let k = 0; k < n; k++) { const order = sortear(E, { puestos: seeds, playin: [{ siete: 6, ocho: 8, nueve: 8, cae: 7 }, { siete: 21, ocho: 23, nueve: 23, cae: 22 }] }, {}, r); first[order[0]]++; order.slice(0, 5).forEach((t) => five[t]++); worst = Math.max(worst, ...bottom.map((t) => order.indexOf(t) + 1)); }
    for (const e of field) { const i = e.kind === "loser" ? (e.teams[0].conference === "East" ? 7 : 22) : Number(e.teams[0].abbreviation); expect(Math.abs(first[i] / n - e.first), `${i} primero`).toBeLessThan(0.005); expect(Math.abs(five[i] / n - e.topFive), `${i} entre los cinco`).toBeLessThan(0.008); }
    expect(worst).toBeLessThanOrEqual(12);
  });
});

it("ninguna probabilidad simulada se da por segura ni por imposible", () => {
  expect([0, 0.004, 0.005, 0.5, 0.994, 0.995, 1].map((p) => likely(p))).toEqual(["<1%", "<1%", "1%", "50%", "99%", ">99%", ">99%"]);
  expect(likely(null)).toBe("—");
});
