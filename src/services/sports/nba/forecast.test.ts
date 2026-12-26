import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { repartir } from "../../../../scripts/nba/lib/minutos.mjs";
import { againstTheLine, BOX_STATS, boxTotals, chance, favorite, normalCdf, outcomes, projectedBox, projectedScore, readForecasts, readPlayedLines, scoreboard, simulate, spreadText, type PlayedForecast } from "./forecast";

/** Lo último que ha publicado el robot. */
const DIR = "public/data/temporadas", last = readdirSync(DIR).filter((t) => existsSync(`${DIR}/${t}/pronosticos.json`)).sort().pop();
const file = last ? readForecasts(JSON.parse(readFileSync(`${DIR}/${last}/pronosticos.json`, "utf8"))) : null;
/** Lo que el robot tiene apuntado de cada jugador, en su archivo de trabajo. */
const noted = last && existsSync(`datos/${last}/pronosticos-jugadores.json`) ? JSON.parse(readFileSync(`datos/${last}/pronosticos-jugadores.json`, "utf8")) : {};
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

  it("los puntos de los jugadores suman el marcador previsto, con todos y quitando a uno", () => {
    for (const f of next) for (const choice of [{}, { [f.home[0].id]: false }]) {
      const now = simulate(f, model.sdProb, choice), box = projectedBox(f, model, choice);
      expect(boxTotals(box.home).pts + boxTotals(box.away).pts, f.id).toBeCloseTo(now.total, 6);
      expect(boxTotals(box.home).pts - boxTotals(box.away).pts, f.id).toBeCloseTo(now.margin, 6);
      expect(sum(box.home.map((r) => r.play * r.minutes)), f.id).toBeCloseTo(240, 0);
    }
  });

  it("los compañeros recogen buena parte de las asistencias de un ausente, y el rival no cambia", () => {
    const f = next[0], passer = [...f.home].filter((p) => p.play === 1).sort((a, b) => b.minutes * b.per36.ast - a.minutes * a.per36.ast)[0], with_ = { ...model, relief: file!.players!.relief }, all = projectedBox(f, with_), without = projectedBox(f, with_, { [passer.id]: false });
    const lost = boxTotals(all.home).ast - boxTotals(without.home).ast, own = all.home.find((r) => r.player.id === passer.id)!.stats.ast;
    expect(lost).toBeGreaterThan(-0.2); expect(lost).toBeLessThan(0.4 * own); expect(boxTotals(without.away).ast).toBeCloseTo(boxTotals(all.away).ast, 6);
  });

  it("cada jugador sale igual que en lo que apunta el robot", () => {
    let compared = 0;
    for (const f of next) {
      const box = projectedBox(f, model), rows = new Map([...box.home, ...box.away].map((r) => [r.player.id, r]));
      if (f.frozen) continue;
      for (const [id, , minutes, , ...stats] of noted[f.id]?.j ?? []) { const r = rows.get(id)!; compared++; expect(Math.abs(r.minutes - minutes), `${f.id} ${r.player.name}`).toBeLessThan(0.1); BOX_STATS.forEach((s, k) => expect(Math.abs(r.stats[s.id] - stats[k]), `${f.id} ${r.player.name} ${s.id}`).toBeLessThan(0.05)); }
    }
    if (next.some((f) => !f.frozen && noted[f.id])) expect(compared).toBeGreaterThan(10);
  });
});

describe("cuentas de los pronósticos", () => {
  it("la campana de Gauss es la de las tablas", () => {
    for (const [x, p] of [[0, 0.5], [1, 0.841345], [-1, 0.158655], [1.96, 0.975002], [-2.5, 0.00621]]) expect(normalCdf(x)).toBeCloseTo(p, 5);
  });

  it("reparte 240 minutos, nadie pasa de 42 y el hueco lo llenan sobre todo los suplentes", () => {
    const min = repartir([...Array(8)].map(() => ({ minutos: 28, prob: 1 })).concat({ minutos: 20, prob: 0 }));
    expect(sum(min)).toBeCloseTo(240, 1); expect(min[8]).toBe(0);
    expect(Math.max(...repartir([{ minutos: 40, prob: 1 }, { minutos: 10, prob: 1 }]))).toBeLessThanOrEqual(42);
    const usual = [36, 34, 32, 30, 28, 24, 20, 16, 12, 8].map((minutos) => ({ minutos, prob: 1 })), without = repartir(usual.map((p, i) => ({ ...p, prob: i === 1 ? 0 : 1 })));
    expect(without[0] - 36).toBeLessThan(2); expect(without[7] - 16).toBeGreaterThan(3);
  });

  it("de la media a todos los resultados posibles", () => {
    const o = outcomes(20, [3.6, -0.033]);
    expect(sum(o.chances)).toBeCloseTo(1, 3); expect(sum(o.chances.map((p, n) => p * n))).toBeCloseTo(20, 1);
    expect(o.atLeast(0)).toBe(1); expect(o.over(19.5)).toBe(o.atLeast(20)); expect(o.over(20)).toBe(o.atLeast(21));
    expect(o.atLeast(o.low) - o.atLeast(o.high + 1)).toBeGreaterThanOrEqual(0.8);
    for (let n = 1; n < 50; n++) expect(o.atLeast(n)).toBeLessThanOrEqual(o.atLeast(n - 1));
  });

  it("lee lo dicho y lo hecho en un partido, y sabe quién no jugó", () => {
    const stats = BOX_STATS.map((s) => s.id), f = { columnas: ["id", "lado", "minutos", ...stats, "lineas", "minutosReal", ...stats.map((s) => `${s}Real`)], antes: ["7"], partidos: { 7: [["1", 1, 30.2, 20, 5, 4, 2, 1, 0.5, 2, { pts: [19.5, 0.52] }, 33, 28, 4, 6, 3, 0, 1, 2], ["2", 0, 12, 5, 2, 1, 1, 0.4, 0.2, 0.8, null, null, ...Array(7).fill(null)]] } };
    const { live, rows: [a, b] } = readPlayedLines(f, "7")!; expect(live).toBe(true);
    expect(a).toMatchObject({ id: "1", home: true, minutes: 30.2, stats: { pts: 20, tov: 2 }, lines: { pts: { value: 19.5, over: 0.52 } }, real: { minutes: 33, stats: { pts: 28, tpm: 3, tov: 2 } } });
    expect(b).toMatchObject({ home: false, lines: {}, real: null }); expect(readPlayedLines(f, "8")).toBeNull();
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
