/** La página de un jugador y las listas tienen que decir lo mismo, y nada de lo que se enseñe puede salirse de lo posible. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEV_STATS, developmentOf, readCurves, readFuture } from "./development";
import { fromColumns } from "./data";
import type { NBAPlayer } from "./types";

const read = (path: string) => JSON.parse(readFileSync(`public/data/temporadas/${path}`, "utf8")), season = read("estado.json").temporada as string;
const curves = readCurves(read("curvas.json")), future = readFuture(read(`${season}/desarrollo.json`)), games = new Map(fromColumns<any>(read(`${season}/equipos.json`)).map((t) => [t.abbreviation, t.gp])), longest = Math.max(...games.values());
const players = fromColumns<NBAPlayer>(read(`${season}/jugadores.json`)).map((p) => ({ ...p, teamGames: games.get(p.teamId) ?? longest })), now = { season, players };
const find = (name: string) => Object.entries(curves.nombres).find(([, n]) => n === name)![0];

describe("curvas de desarrollo", () => {
  it("la web y el robot llegan a los mismos números", () => {
    const some = [...future.players.values()].filter((p) => players.some((x) => x.id === p.id)).filter((_, i) => i % 9 === 0); expect(some.length).toBeGreaterThan(40);
    for (const p of some) {
      const d = developmentOf(curves, p.id, season, now)!; expect(d.from).toBe(p.from); expect(d.age).toBe(p.age); expect(d.now.bpm).toBeCloseTo(p.impact, 0); expect(d.everAllStar).toBeCloseTo(p.everAllStar, 2); expect(d.seasons.map((s) => s.season)).toEqual(p.seasons.map((s) => s.season));
      d.seasons.forEach((s, i) => { const o = p.seasons[i]; expect(s.stays).toBeCloseTo(o.stays, 2); expect(s.allStar).toBeCloseTo(o.allStar, 2); expect(Math.abs(s.ranges.valor![0] - o.value[0])).toBeLessThan(0.051); expect(Math.abs((s.ranges.pts?.[0] ?? 0) - (o.points ?? 0))).toBeLessThan(0.051); });
    }
  });
  it("probabilidades entre 0 y 1, rangos ordenados y años seguidos", () => {
    for (const p of players.filter((_, i) => i % 12 === 0)) {
      const d = developmentOf(curves, p.id, season, now); if (!d) continue;
      for (const s of d.seasons) { for (const x of [s.stays, s.allStar, d.everAllStar]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); } expect(d.everAllStar).toBeGreaterThanOrEqual(s.allStar); for (const { id } of DEV_STATS) { const r = s.ranges[id]; if (r) { expect(r[1]).toBeLessThanOrEqual(r[0]); expect(r[2]).toBeGreaterThanOrEqual(r[0]); } } }
      expect(d.seasons.length).toBe(d.fallback ? 4 : 5); expect(d.seasons[0].season > season).toBe(true); expect(d.history.at(-1)!.season).toBe(season);
      expect(d.comparables.reduce((t, c) => t + c.weight, 0)).toBeCloseTo(1, 6); expect(d.comparables.some((c) => c.id === p.id)).toBe(false);
    }
  });
  it("desde una temporada pasada solo usa lo que se sabía entonces y enseña lo que pasó", () => {
    const d = developmentOf(curves, find("Nikola Jokić"), "2017-18", now)!;
    expect(d.seasons.map((s) => s.season)).toEqual(["2018-19", "2019-20", "2020-21", "2021-22", "2022-23"]); expect(d.seasons.every((s) => s.known && s.real)).toBe(true); expect(d.seasons[2].real!.pts).toBeCloseTo(26.4, 0); expect(d.history.at(-1)!.values!.pts).toBeCloseTo(18.5, 0);
    for (const c of d.comparables) { expect(c.season < "2017-18").toBe(true); for (const l of c.later) expect(l.season <= "2017-18").toBe(true); }
  });
  it("una carrera posible repite los cambios de un jugador real", () => {
    const d = developmentOf(curves, find("Anthony Edwards"), season, now)!, a = d.play(() => 0), b = d.play(() => 0.999); expect(a.seasons.length).toBe(d.seasons.length); expect(d.comparables.some((c) => c.id === a.like.id)).toBe(true); expect(a.like.name).toBeTruthy(); expect(b.like).not.toEqual(a.like);
  });
  it("sin minutos suficientes no hay proyección, ni antes de 2004-05", () => { const kobe = find("Kobe Bryant"); expect(developmentOf(curves, "no-existe", season, now)).toBeNull(); expect(developmentOf(curves, kobe, "2002-03", now)).toBeNull(); expect(developmentOf(curves, kobe, "2005-06", now)).not.toBeNull(); expect(developmentOf(curves, kobe, season, now)).toBeNull(); });
  it("el examen publicado gana a suponer que nada cambia", () => { for (const { id } of DEV_STATS) { const s = future.exam.stats[id]; s.model.forEach((m, i) => expect(m).toBeLessThan(s.same[i])); s.inside.forEach((x) => expect(x).toBeGreaterThan(0.75)); } });
});
