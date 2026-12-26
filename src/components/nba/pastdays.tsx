/** Días ya jugados: qué dijo el modelo de cada partido y de cada jugador, y qué pasó. */
import { useMemo, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Crosshair, Ruler, Sparkles, Users, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, PageLoader } from "@/components/shared/States";
import { useLeague, usePlayedDay } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatLongDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { chance, FAMILIES, favorite, nbaDay, nbaService, outcomes, projectedScore, spreadText, type ForecastFile, type Game, type PlayedForecast, type PlayedGame, type PlayerModel } from "@/services/sports/nbaService";
import { Panel, PlayerFace, playerUrl, Tabs, TeamLogo } from "./common";
import { WinBar } from "./forecast";
import { insideRange, one, PlayedTeam } from "./playerforecast";
import { Tile } from "./stats";

const GOOD = "#10b981", BAD = "#f43f5e";
const arrow = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white transition-colors hover:bg-white/[0.06] disabled:opacity-30";
const Mark = ({ ok }: { ok: boolean }) => <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: `${ok ? GOOD : BAD}2e`, color: ok ? GOOD : BAD }}>{ok ? <Check className="h-3.5 w-3.5" aria-label="Right" /> : <X className="h-3.5 w-3.5" aria-label="Wrong" />}</span>;
const right = (p: { prob: number }, realMargin: number) => p.prob > 0.5 === realMargin > 0;

export function PastDays({ data, calendar }: { data: ForecastFile; calendar: Game[] }) {
  const [params, setParams] = useSearchParams(), { settings } = useSettings(), { data: league } = useLeague();
  const byDay = useMemo(() => { const games = new Map(calendar.map((g) => [g.id, g])), m = new Map<string, { r: PlayedForecast; g: Game }[]>(); for (const r of data.played) { const g = games.get(r.id); if (g) { const d = nbaDay(g.inicio); (m.get(d) ?? m.set(d, []).get(d)!).push({ r, g }); } } return m; }, [data, calendar]);
  const days = useMemo(() => [...byDay.keys()].sort(), [byDay]), asked = params.get("day") ?? "", day = byDay.has(asked) ? asked : days.filter((d) => !asked || d <= asked).pop() ?? days[0], at = days.indexOf(day);
  const { data: said, isPending } = usePlayedDay(day), names = useMemo(() => new Map((league?.players ?? []).map((p) => [p.id, p.name])), [league]);
  if (settings.hideResults) return <EmptyState title="Results are hidden"><p>Turn off “Hide results” in the settings to look back.</p></EmptyState>;
  if (!day) return <EmptyState icon={CalendarDays} title="No games played yet" />;
  const go = (d: string) => setParams((p) => { p.set("day", d); return p; }, { replace: true }), games = byDay.get(day)!, withLine = games.filter((x) => x.r.line), hits = games.filter((x) => right(x.r, x.r.realMargin)).length, house = withLine.filter((x) => right(x.r.line!, x.r.realMargin)).length;
  const miss = (f: (r: PlayedForecast) => number) => games.reduce((t, x) => t + f(x.r), 0) / games.length, margin = miss((r) => Math.abs(r.margin - r.realMargin)), total = miss((r) => Math.abs(r.total - r.realTotal));
  const players = data.players, inside = players && said ? games.reduce(([a, b], x) => { const p = said.get(x.r.id); if (!p) return [a, b]; const [h, n] = insideRange(p.rows, players); return [a + h, b + n]; }, [0, 0]) : null, live = games.filter((x) => x.r.live).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><button type="button" aria-label="Previous day with games" disabled={at <= 0} onClick={() => go(days[at - 1])} className={arrow}><ChevronLeft className="h-5 w-5" /></button>
          <p className="min-w-[170px] text-center text-base font-black text-white">{formatLongDay(day)}<span className="block text-xs font-normal text-muted-foreground">{games.length} {games.length === 1 ? "game" : "games"}</span></p>
          <button type="button" aria-label="Next day with games" disabled={at >= days.length - 1} onClick={() => go(days[at + 1])} className={arrow}><ChevronRight className="h-5 w-5" /></button></div>
        <label className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm font-bold text-white focus-within:border-primary/50"><CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="sr-only">Pick a day of the season</span><input type="date" value={day} min={days[0]} max={days[days.length - 1]} onChange={(e) => e.target.value && go(e.target.value)} className="bg-transparent font-mono outline-none [color-scheme:dark]" /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile big label="Winners we got right" value={`${hits}/${games.length}`} color={GOOD} icon={Check} note={withLine.length ? `${data.bookmaker}: ${house}/${withLine.length}` : "No betting line for this day"} />
        <Tile big label="Margin miss" value={one(margin)} color={FAMILIES.playmaking.color} icon={Ruler} note="points a game, on average" />
        <Tile big label="Total points miss" value={one(total)} color={FAMILIES.shooting.color} icon={Crosshair} note="points a game, on average" />
        <Tile big label="Player numbers in range" value={inside?.[1] ? `${Math.round((100 * inside[0]) / inside[1])}%` : "—"} color={FAMILIES.impact.color} icon={Users} note="points, rebounds and assists; we aim for 80%" />
      </div>
      <p className="text-sm text-muted-foreground">{live === games.length ? "Every forecast of this day was published before tip-off." : live ? `${live} of these forecasts ${live === 1 ? "was" : "were"} published before tip-off. The rest were computed afterwards, with only what was known that day.` : "These forecasts were computed afterwards, using only what was known before each game. Since December 26, 2026 they are published before tip-off and cannot change."}</p>
      <div className="grid grid-flow-row-dense grid-cols-1 items-start gap-4 lg:grid-cols-2">{games.map(({ r, g }) => <PastGame key={r.id} r={r} g={g} said={said?.get(r.id)} house={data.bookmaker} model={players} name={(id) => names.get(id) ?? "Unknown player"} />)}</div>
      {isPending ? <PageLoader label="Loading players..." /> : players && said && league && <Nights games={games} said={said} model={players} name={(id) => names.get(id) ?? "Unknown player"} />}
    </div>
  );
}

function PastGame({ r, g, said, house, model, name }: { r: PlayedForecast; g: Game; said?: PlayedGame; house: string; model: PlayerModel | null; name: (id: string) => string }) {
  const [open, setOpen] = useState(false), [side, setSide] = useState<"away" | "home">("away"), ok = right(r, r.realMargin), s = projectedScore(r), team = (k: "home" | "away") => (k === "home" ? g.local : g.visitante), us = favorite(r), them = r.line && favorite(r.line), color = ok ? GOOD : BAD, away = r.realMargin < 0;
  return (
    <section className={cn("overflow-hidden rounded-[1.75rem] border", open && "lg:col-span-2")} style={{ borderColor: `${color}40`, background: `radial-gradient(90% 120% at 100% 0%, ${color}1f, rgba(5,9,20,.7) 55%)` }}>
      <div className="space-y-5 p-5">
        <div className="flex items-center justify-between gap-3">
          {(["away", "home"] as const).map((k, i) => <Link key={k} to={`/nba/games/${r.id}?tab=forecast`} className={cn("flex items-center gap-2.5", i && "order-3 flex-row-reverse")}><TeamLogo team={team(k)} className="h-10 w-10 sm:h-12 sm:w-12" /><span className={cn("font-mono text-3xl font-black", (k === "away") === away ? "text-white" : "text-white/45")}>{k === "home" ? g.ptsL : g.ptsV}</span></Link>)}
          <span className="order-2 text-center text-xs text-muted-foreground">Final<span className="mt-1 block whitespace-nowrap font-mono text-[13px] font-bold text-white/85" title="The score we expected">{s.away}–{s.home}</span><span className="block text-[11px]">expected</span></span>
        </div>
        <WinBar small prob={r.prob} home={g.local} away={g.visitante} />
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="mb-1 text-xs text-muted-foreground">We said</dt><dd className="flex items-center gap-2 font-bold text-white"><Mark ok={ok} />{team(us.side)} {chance(us.prob)}</dd><dd className="mt-1 font-mono text-xs text-muted-foreground">{spreadText(r.margin, g.local, g.visitante)} · {r.total.toFixed(0)}</dd></div>
          <div><dt className="mb-1 text-xs text-muted-foreground">{house}, at tip-off</dt>{them ? <><dd className="flex items-center gap-2 font-bold text-white"><Mark ok={right(r.line!, r.realMargin)} />{team(them.side)} {chance(them.prob)}</dd><dd className="mt-1 font-mono text-xs text-muted-foreground">{spreadText(r.line!.margin, g.local, g.visitante)} · {r.line!.total?.toFixed(0) ?? "—"}</dd></> : <dd className="text-muted-foreground">No line</dd>}</div>
        </dl>
      </div>
      {said && model && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-center gap-2 border-t border-white/[0.08] py-3 text-sm font-bold text-white transition-colors hover:bg-white/[0.05]">{open ? "Hide players" : "Player by player"}<ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden /></button>}
      {open && said && model && <div className="border-t border-white/[0.08] bg-black/30 p-4 sm:p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Big numbers, what happened; small ones, what we expected.</p><Tabs small label="Team" value={side} onChange={(v) => setSide(v)} items={[{ id: "away", label: g.visitante }, { id: "home", label: g.local }]} /></div>
        <PlayedTeam key={side} rows={said.rows.filter((x) => x.home === (side === "home"))} name={name} model={model} house={house} label={`Expected and actual numbers of ${team(side)}`} /></div>}
    </section>
  );
}

/** Las noches de puntos que menos se esperaban y las que clavamos. */
function Nights({ games, said, model, name }: { games: { r: PlayedForecast; g: Game }[]; said: Map<string, PlayedGame>; model: PlayerModel; name: (id: string) => string }) {
  const all = games.flatMap(({ r, g }) => (said.get(r.id)?.rows ?? []).filter((x) => x.real && x.minutes >= 15).map((x) => ({ ...x, team: x.home ? g.local : g.visitante, real: x.real!, game: r.id, p: outcomes(x.stats.pts, model.spread.pts).atLeast(x.real!.stats.pts) })));
  const wild = [...all].filter((x) => x.real.stats.pts > x.stats.pts).sort((a, b) => a.p - b.p).slice(0, 5), off = (x: (typeof all)[number]) => Math.abs(x.real.stats.pts - x.stats.pts) + Math.abs(x.real.stats.reb - x.stats.reb) + Math.abs(x.real.stats.ast - x.stats.ast), close = all.filter((x) => x.stats.pts >= 12).sort((a, b) => off(a) - off(b)).slice(0, 5);
  if (!wild.length) return null;
  const list = (rows: typeof all, note: (x: (typeof all)[number]) => string) => <ol className="space-y-1">{rows.map((x) => <li key={x.game + x.id}><Link to={playerUrl(x.id)} className="-mx-2 flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/[0.05]"><PlayerFace player={{ name: name(x.id), imageUrl: nbaService.getImageUrl(x.id) }} className="h-12 w-12" /><span className="min-w-0 flex-1"><span className="block truncate font-black text-white">{name(x.id)}</span><span className="text-xs text-muted-foreground">{x.team} · {note(x)}</span></span><span className="text-right font-mono"><span className="block text-base font-black text-white">{x.real.stats.pts}-{x.real.stats.reb}-{x.real.stats.ast}</span><span className="text-[11px] text-muted-foreground">{one(x.stats.pts)}-{one(x.stats.reb)}-{one(x.stats.ast)}</span></span></Link></li>)}</ol>;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Panel title={<span className="flex items-center gap-2.5"><Sparkles className="h-5 w-5 text-amber-300" aria-hidden />Nights we did not see coming</span>} note="Points, rebounds and assists; below, what we expected.">{list(wild, (x) => `we gave ${x.real.stats.pts} or more points a ${chance(x.p)} chance`)}</Panel>
      <Panel title={<span className="flex items-center gap-2.5"><Crosshair className="h-5 w-5 text-emerald-400" aria-hidden />On the nose</span>} note="The closest calls among players expected to score 12 or more.">{list(close, (x) => `${x.real.minutes.toFixed(0)} minutes, ${x.minutes.toFixed(0)} expected`)}</Panel>
    </div>
  );
}
