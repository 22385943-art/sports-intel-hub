import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { againstTheLine, chance, favorite, normalCdf, projectedScore, readForecasts, scoreboard, shareMinutes, simulate, spreadText, type PlayedForecast } from "./forecast";

/** Lo último que ha publicado el robot. */
const DIR = "public/data/temporadas", last = readdirSync(DIR).filter((t) => existsSync(`${DIR}/${t}/pronosticos.json`)).sort().pop();
const file = last ? readForecasts(JSON.parse(readFileSync(`${DIR}/${last}/pronosticos.json`, "utf8"))) : null;
const sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);

describe.skipIf(!file?.next.length)("pronósticos publicados", () => {
  const { next, model } = file ?? { next: [], model: { sdProb: 1 } };

  it("la web llega a los mismos números que el robot", () => {
    for (const f of next) {
      const again = simulate(f, model.sdProb);
      expect(Math.abs(again.margin - f.margin), f.id).toBeLessThan(0.1);
      expect(Math.abs(again.total - f.total), f.id).toBeLessThan(0.1);
      expect(Math.abs(again.prob - f.prob), f.id).toBeLessThan(0.005);
    }
  });

  it("las razones suman el margen", () => {
    for (const f of next) expect(Math.abs(f.why.quality + f.why.court + f.why.rest + f.why.absences - f.margin), f.id).toBeLessThan(0.21);
  });

  it("sin un jugador, sus minutos pasan a los compañeros y el rival no cambia", () => {
    const f = next[0], star = [...f.home].filter((p) => p.play === 1).sort((a, b) => b.margin * b.minutes - a.margin * a.minutes)[0], before = simulate(f, model.sdProb), after = simulate(f, model.sdProb, { [star.id]: false });
    expect(after.minutes.get(star.id)).toBe(0);
    expect(sum(f.home.map((p) => after.minutes.get(p.id)!))).toBeCloseTo(240, 0);
    for (const p of f.away) expect(after.minutes.get(p.id)).toBe(before.minutes.get(p.id));
    expect(after.margin).toBeLessThan(before.margin);
  });
});

describe("cuentas de los pronósticos", () => {
  it("la campana de Gauss es la de las tablas", () => {
    for (const [x, p] of [[0, 0.5], [1, 0.841345], [-1, 0.158655], [1.96, 0.975002], [-2.5, 0.00621]]) expect(normalCdf(x)).toBeCloseTo(p, 5);
  });

  it("reparte 240 minutos y nadie pasa de 42", () => {
    const min = shareMinutes([...Array(8)].map(() => ({ minutes: 28, play: 1 })).concat({ minutes: 20, play: 0 }));
    expect(sum(min)).toBeCloseTo(240, 6); expect(min[8]).toBe(0);
    expect(Math.max(...shareMinutes([{ minutes: 40, play: 1 }, { minutes: 10, play: 1 }]))).toBe(42);
  });

  it("el marcador previsto da siempre ganador al favorito", () => {
    for (const margin of [-12.3, -0.4, 0, 0.4, 7.5]) { const s = projectedScore({ margin, total: 226.4 }); expect(s.home > s.away).toBe(margin >= 0); expect(Math.abs(s.home + s.away - 226.4)).toBeLessThanOrEqual(1.6); }
  });

  it("nunca dice 0 ni 100 %, y escribe el hándicap como las casas", () => {
    expect([chance(0.001), chance(0.9999), chance(0.625), chance(null)]).toEqual(["1%", "99%", "63%", "—"]);
    expect([spreadText(5.2, "LAL", "PHI"), spreadText(-3.4, "LAL", "PHI"), spreadText(0.1, "LAL", "PHI")]).toEqual(["LAL −5", "PHI −3.5", "Even"]);
    expect(favorite({ prob: 0.35 })).toEqual({ side: "away", prob: 0.65 });
  });

  const game = (o: Partial<PlayedForecast>): PlayedForecast => ({ id: "1", live: true, prob: 0.6, margin: 3, total: 220, line: { prob: 0.7, margin: 6, total: 224 }, realMargin: 4, realTotal: 230, ...o });

  it("mide igual al modelo y a la casa, solo en partidos con línea", () => {
    const s = scoreboard([game({}), game({ realMargin: -10, realTotal: 210 }), game({ line: null, realMargin: 30 })])!;
    expect(s.model).toMatchObject({ games: 2, hits: 1, marginError: 7, totalError: 10 }); expect(s.line).toMatchObject({ games: 2, hits: 1, marginError: 9, totalError: 10 });
    expect(s.model.brier).toBeCloseTo((0.16 + 0.36) / 2, 10); expect(s.line.brier).toBeCloseTo((0.09 + 0.49) / 2, 10);
    expect(scoreboard([game({ line: null })])).toBeNull();
  });

  it("contra la línea, los empates no cuentan", () => {
    // Decíamos local por 3 y la casa, por 6: acertamos si gana por menos de 6. Total: 220 contra 224, acertamos por debajo de 224.
    expect(againstTheLine([game({}), game({ realMargin: 9 }), game({ realMargin: 6 }), game({ line: null })])).toEqual({ spread: [1, 2], total: [0, 3] });
  });
});
