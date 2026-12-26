import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { availableSeasons, currentSeason, nbaService, previousSeason, showMetric, type NBAPlayer, type NBATeam } from "../nbaService";
import { loadSeasonStatus } from "./data";
import * as g from "./games";

/** Los juegos se prueban con los datos publicados de verdad, muchas veces cada uno. */
let players: NBAPlayer[], last: NBAPlayer[], teams: NBATeam[], index: g.GameIndex, alumni: g.Alum[];
const SEEDS = Array.from({ length: 60 }, (_, i) => `prueba-${i}`), find = (name: string) => alumni.find((a) => a.name === name)!;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(`public${String(url).split("?")[0]}`, "utf8"), { headers: { "content-type": "application/json" } }));
  await loadSeasonStatus();
  [players, last, teams, index] = await Promise.all([nbaService.fetchAllOfficialPlayers(), nbaService.fetchAllOfficialPlayers(previousSeason(currentSeason())!), nbaService.fetchAllOfficialTeams(), nbaService.getGameIndex()]);
  alumni = g.readAlumni(index, players, Number(currentSeason().slice(0, 4)) + 1);
});

describe("azar repetible", () => {
  it("la misma semilla da siempre el mismo reto, y otra, otro", () => {
    expect(g.makeMystery(players, "a")!.id).toBe(g.makeMystery(players, "a")!.id);
    expect(new Set(SEEDS.map((s) => g.makeMystery(players, s)!.id)).size).toBeGreaterThan(30);
  });
  it("que entre alguien nuevo no cambia el orden de los demás", () => {
    const before = g.draw(players.slice(1), "x").map((p) => p.id), after = g.draw(players, "x").map((p) => p.id).filter((id) => id !== players[0].id);
    expect(after).toEqual(before);
  });
});

describe("juegos con esta temporada", () => {
  it("mayor o menor nunca empata y enseña cifras reales", () => {
    for (const s of SEEDS) for (const q of [g.makePair(players, s)!, g.makeSeasons(players, last, s)!]) {
      expect(showMetric(q.metric, q.value)).not.toBe(showMetric(q.metric, q.hidden));
      expect(q.metric.get(q.rival)).toBe(q.hidden);
    }
  });
  it("ordenar: cinco jugadores con cifras distintas, de mayor a menor", () => {
    for (const s of SEEDS) { const q = g.makeSort(players, s)!, v = q.order.map((id) => q.metric.get(q.players.find((p) => p.id === id)!)!); expect(v).toEqual([...v].sort((a, b) => b - a)); expect(new Set(v).size).toBe(5); }
  });
  it("el impostor: cuatro cifras suyas y una que es de verdad de otro", () => {
    for (const s of SEEDS) { const q = g.makeImpostor(players, s)!; expect(q.rows.filter((r) => r.owner)).toHaveLength(1); for (const r of q.rows) expect(r.value).toBe(r.metric.get(r.owner ?? q.player)); }
  });
  it("perfiles y mapas anónimos: cuatro nombres distintos con el bueno dentro", () => {
    for (const s of SEEDS) for (const q of [g.makeBlind(players, s)!, g.makeShots(players, s)!]) { expect(new Set(q.options.map((p) => p.id)).size).toBe(4); expect(q.options).toContain(q.player); }
  });
  it("el tope salarial siempre se puede cumplir sin pasarse", () => {
    for (const s of SEEDS.slice(0, 15)) { const q = g.makeCap(players, s)!; expect(q.best).toHaveLength(5); expect(q.best.reduce((t, p) => t + g.priceOf(p), 0)).toBeLessThanOrEqual(g.BUDGET); expect(g.sumOf(q.best, q.metric)).toBeGreaterThanOrEqual(q.target); expect(q.offers).toEqual(expect.arrayContaining(q.best)); }
  });
  it("la diana: el trío secreto da 100 puntos", () => {
    for (const s of SEEDS) { const q = g.makeTarget(players, s)!; expect(g.targetScore(g.TARGET_STATS.map((m) => g.sumOf(q.secret, m)), q.target)).toBe(100); }
  });
  it("las pistas del jugador misterioso apuntan hacia la respuesta", () => {
    const [a, b] = [players.find((p) => p.name === "Victor Wembanyama")!, players.find((p) => p.name === "Stephen Curry")!], c = Object.fromEntries(g.cluesFor(b, a, teams).map((x) => [x.label, x]));
    expect(c.Height.arrow).toBe("up"); expect(c.Age.arrow).toBe("down"); expect(c.Conference.state).toBe("yes"); expect(c.Team.state).toBe("no");
    expect(g.cluesFor(a, a, teams).every((x) => x.state === "yes")).toBe(true);
  });
});

describe("memoria NBA", () => {
  it("lee bien equipos y años", () => {
    expect(find("LeBron James").teams.get("CLE")).toEqual([2004, 2005, 2006, 2007, 2008, 2009, 2010, 2015, 2016, 2017, 2018]);
    expect(g.together(find("Kobe Bryant"), find("Shaquille O'Neal"))[0]).toEqual({ team: "LAL", years: [1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004] });
    expect(g.together(find("Kobe Bryant"), find("Tim Duncan"))).toEqual([]);
  });
  it("la cadena une a dos que nunca coincidieron, y hay respuesta", () => {
    for (const s of SEEDS) { const q = g.makeChain(alumni, s)!; expect(g.together(q.from, q.to)).toEqual([]); expect(q.answers.length).toBeGreaterThanOrEqual(2); for (const a of q.answers) { expect(g.together(q.from, a).length).toBeGreaterThan(0); expect(g.together(q.to, a).length).toBeGreaterThan(0); } }
  });
  it("la cuadrícula siempre se puede completar con nueve jugadores distintos", () => {
    const clubs = teams.map((t) => ({ abbr: t.abbreviation, name: t.name }));
    for (const s of SEEDS) { const q = g.makeGrid(alumni, clubs, s)!; expect(q.answers).toHaveLength(9); expect(Math.min(...q.answers.map((l) => l.length))).toBeGreaterThanOrEqual(5); expect(g.solvable(q.answers)).toBe(true); expect(new Set([...q.rows, ...q.cols].map((c) => c.id)).size).toBe(6); }
  });
  it("las promociones tienen ocho novatos y sus tres mejores carreras", () => {
    for (const s of SEEDS) { const q = g.makeClass(index, players, s)!, value = (id: string) => q.rookies.find((r) => r.id === id)!.vorp, rest = q.rookies.filter((r) => !q.best.includes(r.id)); expect(q.rookies).toHaveLength(8); expect(Math.min(...q.best.map(value))).toBeGreaterThan(Math.max(...rest.map((r) => r.vorp))); }
    expect(Object.keys(index.promociones).length).toBeGreaterThan(20); expect(availableSeasons()[0]).toBe(currentSeason());
  });
});
