import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromColumns } from "./data";
import { findTargets, readSalaries, readTrades, tradeChecker, worthOf } from "./office";
import { readProjection } from "./projections";
import type { NBAPlayer } from "./types";

const root = "public/data/temporadas", read = (f: string) => JSON.parse(readFileSync(`${root}/${f}`, "utf8")), season = read("estado.json").temporada;
const salaries = readSalaries(read(`${season}/contratos.json`)), trades = readTrades(read(`${season}/traspasos.json`), salaries), projection = readProjection(read(`${season}/proyecciones.json`)), players = new Map(fromColumns<NBAPlayer>(read(`${season}/jugadores.json`)).map((p) => [p.id, p]));

describe("contratos", () => {
  it("lo que vale un jugador menos lo que cobra", () => {
    for (const c of salaries.contracts.values()) if (c.surplus !== null) expect(c.surplus).toBeCloseTo(worthOf(salaries, c.wins!) - c.salary!, 3);
  });
  it("las cifras deducidas se marcan y quien no tiene salario no tiene balance", () => {
    const l = [...salaries.contracts.values()];
    expect(l.some((c) => c.about === "deduced")).toBe(true);
    expect(l.filter((c) => c.salary === null).every((c) => c.surplus === null)).toBe(true);
  });
});

describe("traspasos", () => {
  const ideas = Object.values(trades.teams).flatMap((t) => t.ideas), check = tradeChecker(trades, salaries, projection);
  it("la web llega al mismo resultado que el robot", () => {
    for (const i of ideas.slice(0, 12)) {
      const [a, b] = i.sides, r = check(a.team, b.team, a.sends, b.sends);
      expect(r.rules.legal).toBe(true);
      expect(r.points[0]).toBeCloseTo(a.points, 1); expect(r.points[1]).toBeCloseTo(b.points, 1);
      expect(Math.abs(r.effect[0].wins - a.effect!.wins)).toBeLessThan(0.25);
      expect(Math.abs(r.future[0] - a.future)).toBeLessThan(0.3);
    }
  });
  it("los objetivos son de otros equipos, se pueden mover y no se repiten", () => {
    for (const team of Object.keys(trades.teams)) {
      const l = findTargets(team, trades, salaries, players).flatMap((x) => x.targets);
      expect(new Set(l.map((t) => t.id)).size).toBe(l.length);
      for (const t of l) { const own = salaries.contracts.get(t.id)!.team; expect(own).not.toBe(team); expect(trades.teams[own].untouchable.has(t.id)).toBe(false); }
    }
  });
});
