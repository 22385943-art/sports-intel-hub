import { Fragment, useMemo, useState, type ReactNode } from "react";
import { BookOpen, CalendarDays, Check, ChevronDown, History, Scale, UserRound, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AWAY, Calibration, HOME, Numbers, WinBar } from "@/components/nba/forecast";
import { Doubt, one, PlayerOdds } from "@/components/nba/playerforecast";
import { PastDays } from "@/components/nba/pastdays";
import { TopExpected } from "@/components/nba/topexpected";
import { TrendLines } from "@/components/nba/charts";
import { PageHeader, Panel, PlayerFace, playerUrl, Tabs, TeamLogo } from "@/components/nba/common";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useCalendar, useForecasts, useGames } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { useWide } from "@/hooks/useWide";
import { formatDay, formatLongDay, formatTime, timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { againstTheLine, BOX_STATS, chance, currentSeason, favorite, nbaDay, nbaService, outcomes, projectedBox, projectedScore, scoreboard, type BoxStat, type Forecast, type ForecastFile, type Game, type PlayedForecast, type PlayerModel, type StatVersus } from "@/services/sports/nbaService";

type TabId = "games" | "players" | "past" | "record" | "method";
const TABS = [{ id: "games" as const, label: "Games", icon: CalendarDays }, { id: "players" as const, label: "Players", icon: UserRound }, { id: "past" as const, label: "Past days", icon: History }, { id: "record" as const, label: "Track record", icon: Scale }, { id: "method" as const, label: "How it works", icon: BookOpen }];
const pct = (a: number, b: number, d = 1) => (b ? `${((100 * a) / b).toFixed(d)}%` : "—");

export default function NBAPredictions() {
  const [params, setParams] = useSearchParams(), { data, isError } = useForecasts(), { data: calendar } = useCalendar(), tabs = TABS.filter((t) => t.id !== "players" || !!data?.players), tab = tabs.find((t) => t.id === params.get("tab"))?.id ?? "games";
  if (isError) return <EmptyState title="The forecasts could not be loaded" className="my-16"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!data || !calendar) return <PageLoader label="Loading forecasts..." />;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader kicker={`${currentSeason()} season`} title="Game" accent="Predictions">Our own estimate for every game: who wins, by how much, how many points and what each player will do. It learned from {data.model.games.toLocaleString("en-US")} real games and uses the official injury report. Every hit and every miss stays in the track record.</PageHeader>
      <Tabs label="Predictions sections" items={tabs} value={tab} onChange={(t) => setParams((p) => { if (t === "games") p.delete("tab"); else p.set("tab", t); p.delete("day"); return p; }, { replace: true })} />
      {tab === "games" && <Next data={data} calendar={calendar} />}
      {tab === "players" && <PlayerList data={data} model={data.players!} calendar={calendar} />}
      {tab === "past" && <PastDays data={data} calendar={calendar} />}
      {tab === "record" && <Record data={data} calendar={calendar} />}
      {tab === "method" && <Method data={data} />}
    </div>
  );
}

// ── Próximos partidos ──────────────────────────────────────────────────────────
/** Partidos con pronóstico y el día elegido: al principio, el primero con alguno sin empezar. */
function useDays(data: ForecastFile, calendar: Game[]) {
  const games = useMemo(() => { const byId = new Map(calendar.map((g) => [g.id, g])); return data.next.map((f) => ({ f, g: byId.get(f.id)! })).filter((x) => x.g); }, [data, calendar]);
  const days = [...new Set(games.map((x) => nbaDay(x.g.inicio)))], today = nbaDay(), [picked, setPicked] = useState<string | null>(null), day = picked && days.includes(picked) ? picked : days.find((d) => games.some((x) => nbaDay(x.g.inicio) === d && !x.f.frozen)) ?? days[0];
  return { days, day, today, setPicked, games: games.filter((x) => nbaDay(x.g.inicio) === day) };
}
const NoGames = () => <EmptyState icon={CalendarDays} title="No games in the next three days"><p>The <Link to="/nba/schedule" className="font-bold text-cyan-400 hover:underline">schedule</Link> has the next ones. Forecasts appear here three days before each game.</p></EmptyState>;
const DayBar = ({ days, day, today, updated, onPick }: { days: string[]; day: string; today: string; updated: string; onPick: (d: string) => void }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <Tabs small label="Day" value={day} onChange={onPick} items={days.map((d) => ({ id: d, label: d === today ? "Today" : formatLongDay(d).replace(/, \d{4}$/, "") }))} />
    <p className="text-xs text-muted-foreground">Updated {timeAgo(updated)}</p>
  </div>
);

function Next({ data, calendar }: { data: ForecastFile; calendar: Game[] }) {
  const { games, days, day, today, setPicked } = useDays(data, calendar), { data: live } = useGames(day ?? today), lines = new Map((live ?? []).map((g) => [g.gameId, g]));
  if (!day) return <NoGames />;
  return (
    <div className="space-y-5">
      <DayBar days={days} day={day} today={today} updated={data.updated} onPick={setPicked} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{games.map(({ f, g }) => <Card key={f.id} f={f} g={g} live={lines.get(f.id)} data={data} />)}</div>
    </div>
  );
}

function Card({ f, g, live, data }: { f: Forecast; g: Game; live?: any; data: ForecastFile }) {
  const { timeZone } = useSettings(), home = g.local, away = g.visitante, o = live?.odds, out = [...f.away, ...f.home].filter((p) => p.status && p.play < 0.9 && p.minutes >= 20);
  const started = f.frozen || (live && live.status !== "upcoming");
  return (
    <Link to={`/nba/games/${f.id}?tab=forecast`} className="flex flex-col gap-5 rounded-[1.75rem] border border-white/[0.06] bg-[#050914]/80 p-5 transition-colors hover:border-cyan-400/30 hover:bg-white/[0.03] md:p-6">
      <div className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2.5 font-black text-white"><TeamLogo team={away} />{away}<span className="font-medium text-muted-foreground">at</span><TeamLogo team={home} />{home}</span><span className="font-mono text-xs font-bold text-muted-foreground">{started ? "Started · forecast closed" : formatTime(g.inicio, timeZone)}</span></div>
      <WinBar prob={f.prob} home={home} away={away} />
      <Numbers forecast={f} home={home} away={away} line={o && o.spread !== null ? { margin: -o.spread, total: o.total } : null} provider={o?.provider} />
      <TopExpected forecast={f} file={data} home={home} away={away} />
      {out.length > 0 && <p className="mt-auto border-t border-white/[0.06] pt-3 text-xs leading-relaxed text-muted-foreground">Injury report: {out.slice(0, 5).map((p, i) => <span key={p.id}>{i > 0 && ", "}<strong className="text-white/85">{p.name}</strong> {p.status!.toLowerCase()}</span>)}{out.length > 5 && ` and ${out.length - 5} more`}</p>}
    </Link>
  );
}

// ── Jugadores ──────────────────────────────────────────────────────────────────
/** Los que más se espera de cada estadística en un día, o los que más nos separan de la casa. */
function PlayerList({ data, model, calendar }: { data: ForecastFile; model: PlayerModel; calendar: Game[] }) {
  const { games, days, day, today, setPicked } = useDays(data, calendar), { timeZone } = useSettings(), [stat, setStat] = useState<BoxStat>("pts"), [order, setOrder] = useState<"top" | "gap">("top"), [n, setN] = useState(15), [open, setOpen] = useState<string | null>(null), wide = useWide(), info = BOX_STATS.find((s) => s.id === stat)!, house = data.bookmaker;
  const all = useMemo(() => games.flatMap(({ f, g }) => { const box = projectedBox(f, data.model); return (["away", "home"] as const).flatMap((side) => box[side].filter((r) => r.play > 0.02 && r.minutes >= 8).map((r) => ({ ...r, g, f, team: side === "home" ? g.local : g.visitante, rival: side === "home" ? `vs ${g.visitante}` : `at ${g.local}` }))); }), [games, data]);
  const rows = useMemo(() => all.map((r) => { const o = outcomes(r.stats[stat], model.spread[stat]), line = r.player.lines[stat]; return { ...r, o, line, us: line ? o.over(line.value) : null }; }), [all, stat, model]), withLine = rows.filter((r) => r.line), byGap = order === "gap" && withLine.length > 0, gap = (r: (typeof rows)[number]) => Math.abs(r.us! - r.line!.over);
  const list = byGap ? [...withLine].sort((a, b) => gap(b) - gap(a)) : [...rows].sort((a, b) => b.stats[stat] - a.stats[stat]), a = model.market.apart, whole = (x: number) => `${Math.round(100 * x)}%`;
  if (!day) return <NoGames />;
  return (
    <div className="space-y-5">
      <DayBar days={days} day={day} today={today} updated={data.updated} onPick={(d) => { setPicked(d); setOpen(null); setN(15); }} />
      <Panel title={byGap ? `${info.label}: where we disagree with ${house}` : `${info.label}: who we expect the most from`}
        note={byGap ? a ? <>Read these as questions, not as bets. This season, when our chance and theirs were {Math.round(100 * a.from)} points or more apart, our side came true {whole(a.happened)} of the time: we said {whole(a.ours)} and they said {whole(a.theirs)}. The truth has been closer to them.</> : null : <>What each player would do if available, with the range that holds 8 out of 10 nights. Tap a player to see every possible outcome.{withLine.length > 0 && <> The line is the number set by {house}; next to it, the chance of going over it.</>}</>}
        actions={withLine.length > 0 ? <Tabs small label="Order" value={byGap ? "gap" : "top"} onChange={(v) => { setOrder(v); setOpen(null); }} items={[{ id: "top", label: "Most expected" }, { id: "gap", label: "Biggest gaps" }]} /> : undefined}>
        <div className="mb-4"><Tabs small label="Stat" value={stat} onChange={(s) => { setStat(s); setOpen(null); }} items={BOX_STATS.map((s) => ({ id: s.id, label: s.short }))} /></div>
        <table className="w-full table-fixed text-sm"><caption className="sr-only">{info.label} expected</caption>
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-[52%] pb-2 text-left font-medium sm:w-[42%]">Player</th><th className="hidden pb-2 text-right font-medium sm:table-cell" title="Minutes">MIN</th><th className="pb-2 text-right font-medium">Expected</th><th className="hidden pb-2 text-right font-medium sm:table-cell" title="8 out of 10 nights fall here">Range</th><th className="pb-2 text-right font-medium" title={`Line of ${house}`}>Line</th><th className="hidden pb-2 text-right font-medium sm:table-cell" title="Our chance of going over the line">Ours</th><th className="hidden pb-2 text-right font-medium sm:table-cell" title={`Chance of going over the line according to ${house}, without its cut`}>Theirs</th></tr></thead>
          <tbody>{list.slice(0, n).map((r, i) => { const key = `${r.f.id}-${r.player.id}`, on = open === key, p = r.player; return (
            <Fragment key={key}>
              <tr onClick={() => setOpen(on ? null : key)} className={cn("cursor-pointer border-b border-white/[0.05] transition-colors hover:bg-white/[0.03]", on && "border-transparent")}>
                <th scope="row" className="py-2.5 pr-1 text-left font-normal"><button type="button" aria-expanded={on} onClick={(e) => { e.stopPropagation(); setOpen(on ? null : key); }} className="flex w-full items-center gap-2.5 text-left"><span className="hidden w-5 shrink-0 text-right font-mono text-xs font-black text-white/50 sm:block">{i + 1}</span><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} /><span className="min-w-0 flex-1"><span className="block truncate font-bold text-white" title={p.name}>{p.name}</span><span className="block truncate text-xs text-muted-foreground"><strong className="text-white/75">{r.team}</strong> {r.rival}<span className="hidden sm:inline"> · {r.f.frozen ? "started" : formatTime(r.g.inicio, timeZone)}</span></span><Doubt player={p} play={r.play} /></span><ChevronDown className={cn("hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform sm:block", on && "rotate-180")} aria-hidden /></button></th>
                <td className="hidden text-right font-mono text-muted-foreground sm:table-cell">{r.minutes.toFixed(0)}</td><td className="text-right font-mono"><span className="block text-base font-black text-white">{one(r.stats[stat])}</span><span className="block text-[11px] text-muted-foreground sm:hidden">{r.o.low} to {r.o.high}</span></td><td className="hidden text-right font-mono text-white/75 sm:table-cell">{r.o.low} to {r.o.high}</td>
                <td className="text-right font-mono text-white/85">{r.line ? <><span className="block font-bold">{one(r.line.value)}</span><span className="block text-[11px] text-muted-foreground sm:hidden">over {chance(r.us)}</span></> : <span className="text-muted-foreground">—</span>}</td><td className="hidden text-right font-mono font-bold text-white sm:table-cell">{r.line ? chance(r.us) : "—"}</td><td className="hidden text-right font-mono text-white/75 sm:table-cell">{r.line ? chance(r.line.over) : "—"}</td></tr>
              {on && <tr className="border-b border-white/[0.05]"><td colSpan={wide ? 7 : 3} className="pb-5 pt-1"><div className="rounded-2xl border border-white/[0.07] bg-black/30 p-4"><PlayerOdds key={stat} stats={r.stats} lines={p.lines} model={model} house={house} initial={stat} /><p className="mt-4 flex gap-5 text-sm font-bold"><Link to={playerUrl(p.id)} className="text-cyan-400 hover:underline">Player page</Link><Link to={`/nba/games/${r.f.id}?tab=forecast`} className="text-cyan-400 hover:underline">Game forecast</Link></p></div></td></tr>}
            </Fragment>
          ); })}</tbody></table>
        {n < list.length && <button type="button" onClick={() => setN(n + 15)} className="mt-4 text-sm font-bold text-cyan-400 hover:underline">Show more</button>}
        {withLine.length === 0 && <p className="mt-4 text-xs text-muted-foreground">{house} has not posted {info.unit} lines for this day yet. They usually appear the day before.</p>}
      </Panel>
    </div>
  );
}

// ── Marcador de aciertos ───────────────────────────────────────────────────────
const Versus = ({ label, about, ours, theirs, better }: { label: string; about: string; ours: string; theirs: string; better: "ours" | "theirs" | null }) => (
  <tr className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-3 pr-3 text-left"><span className="block text-sm font-bold text-white">{label}</span><span className="block text-xs font-normal text-muted-foreground">{about}</span></th>
    <td className={cn("whitespace-nowrap px-2 text-right font-mono text-base font-black", better === "ours" ? "text-emerald-400" : "text-white/80")}>{ours}</td><td className={cn("whitespace-nowrap pl-2 text-right font-mono text-base font-black", better === "theirs" ? "text-emerald-400" : "text-white/80")}>{theirs}</td></tr>
);
/** El mejor de los dos en los números que se ven; si se ven iguales, ninguno. */
const best = (a: string, b: string, low?: boolean) => (a === b ? null : (parseFloat(a) < parseFloat(b)) === !!low ? "ours" as const : "theirs" as const);

function Record({ data, calendar }: { data: ForecastFile; calendar: Game[] }) {
  const { settings } = useSettings(), byId = useMemo(() => new Map(calendar.map((g) => [g.id, g])), [calendar]), live = data.played.filter((r) => r.live), [onlyLive, setOnlyLive] = useState(false), rows = onlyLive ? live : data.played, s = scoreboard(rows), bets = againstTheLine(rows), house = data.bookmaker;
  const trend = useMemo(() => {
    const days = new Map<string, PlayedForecast[]>(); for (const r of data.played) { const g = byId.get(r.id); if (g && r.line) { const d = nbaDay(g.inicio); (days.get(d) ?? days.set(d, []).get(d)!).push(r); } }
    let n = 0, a = 0, b = 0; const out: { d: string; a: number; b: number }[] = [];
    for (const [d, l] of [...days].sort()) { for (const r of l) { const w = r.realMargin > 0; n++; if (r.prob > 0.5 === w) a++; if (r.line!.prob > 0.5 === w) b++; } if (n >= 50) out.push({ d, a: (100 * a) / n, b: (100 * b) / n }); }
    return out;
  }, [data, byId]);
  const table = s && [
    ["Winners picked", "Share of games where the favorite won", pct(s.model.hits, s.model.games), pct(s.line.hits, s.line.games), false], ["Brier score", "Quality of the percentages; lower is better", s.model.brier.toFixed(3), s.line.brier.toFixed(3), true],
    ["Margin error", "Average miss, in points", s.model.marginError.toFixed(1), s.line.marginError.toFixed(1), true], ["Total points error", "Average miss, in points", s.model.totalError.toFixed(1), s.line.totalError.toFixed(1), true],
  ] as [string, string, string, string, boolean][] | null;
  const e = data.exam, o = e.overall;
  return (
    <div className="space-y-6">
      <Panel title={`This season against ${house}`} note={<>We compare with the last line before tip-off, the hardest rival there is. {live.length === 0 ? <>The {data.played.length} games so far were computed afterwards, using only what was known before each one. From now on, each forecast is published before tip-off and cannot change.</> : <>{live.length} forecast{live.length === 1 ? " was" : "s were"} published before tip-off; the other {data.played.length - live.length} were computed afterwards with only what was known before each game.</>}</>}
        actions={live.length > 0 ? <Tabs small label="Which games" value={onlyLive ? "live" : "all"} onChange={(v) => setOnlyLive(v === "live")} items={[{ id: "all", label: `All (${data.played.length})` }, { id: "live", label: `Before tip-off (${live.length})` }]} /> : undefined}>
        {table ? <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.15fr]">
          <div><table className="w-full"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">{s!.model.games} games</th><th className="pb-2 pr-2 text-right font-bold text-white">Us</th><th className="pb-2 text-right font-bold text-white">{house}</th></tr></thead><tbody>{table.map(([l, about, a, b, low]) => <Versus key={l} label={l} about={about} ours={a} theirs={b} better={best(a, b, low)} />)}</tbody></table></div>
          {trend.length > 1 && <div><h3 className="mb-2 text-sm font-black text-white">Winners picked, season to date</h3><TrendLines labels={trend.map((t) => formatDay(t.d))} series={[{ name: "Us", color: HOME, values: trend.map((t) => t.a) }, { name: house, color: AWAY, values: trend.map((t) => t.b) }]} format={(v) => `${v.toFixed(1)}%`} height={230} /><p className="mt-1 text-xs text-muted-foreground">From the 50th game on. All games, however they were computed.</p></div>}
        </div> : <p className="text-sm text-muted-foreground">No finished games with a betting line yet.</p>}
      </Panel>

      <Panel title="Ten seasons tested" note={`Each season was predicted learning only from the ones before it, then compared with the closing line. ${o.partidos.toLocaleString("en-US")} games.`}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.25fr_1fr]">
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Season</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Games</th><th className="pb-2 text-right font-medium" title="Winners picked by our model">Us</th><th className="pb-2 text-right font-medium" title="Winners picked by the closing line">Las Vegas</th><th className="pb-2 text-right font-medium" title="Average miss of our margin, in points">Our miss</th><th className="pb-2 text-right font-medium" title="Average miss of the closing line, in points">Their miss</th></tr></thead>
            <tbody className="font-mono">{[...Object.entries(e.seasons).reverse(), ["All", o] as const].map(([k, r]) => <tr key={k} className={cn("border-b border-white/[0.05] last:border-0", k === "All" && "font-black text-white")}><th scope="row" className="py-2 text-left font-sans font-bold text-white">{k}</th><td className="hidden text-right text-white/70 sm:table-cell">{r.partidos.toLocaleString("en-US")}</td><td className="text-right text-white">{pct(r.modelo.aciertos, r.partidos)}</td><td className="text-right text-white/80">{pct(r.cierre.aciertos, r.partidos)}</td><td className="text-right text-white">{r.modelo.margen.toFixed(1)}</td><td className="text-right text-white/80">{r.cierre.margen.toFixed(1)}</td></tr>)}</tbody></table>
            <p className="mt-3 text-xs text-muted-foreground">Always picking the home team gets {pct(e.homeWins, e.games)}. Only games whose closing line is in our archive are counted; for 2025-26 it ends in January.</p></div>
          <div><h3 className="mb-3 text-sm font-black text-white">When we say 70%, does it happen 70%?</h3><Calibration rows={e.calibration} /></div>
        </div>
      </Panel>

      {data.players && <PlayerRecord model={data.players} house={house} />}

      <Panel title="Is it good enough to bet?" note="No, and we would rather say it ourselves.">
        <p className="max-w-3xl text-sm leading-relaxed text-white/85">Bookmakers keep a cut, so beating the spread takes {(52.4).toFixed(1)}% of winning bets just to break even. In {e.bets.handicap[1].toLocaleString("en-US")} games of the ten-season test, siding with our model against the closing spread would have won {pct(...e.bets.handicap)}; over/under, {pct(...e.bets.total)}. {bets.spread[1] > 0 && <>In the games above it is {pct(...bets.spread)} and {pct(...bets.total)}.</>} {data.players?.market.apart && <>On player lines where our chance and {house}'s were {Math.round(100 * data.players.market.apart.from)} points or more apart, our side came true {(100 * data.players.market.apart.happened).toFixed(1)}% of the time.</>} Use it to understand a game, not to bet on it.</p>
      </Panel>

      <Panel title="Latest games" note={settings.hideResults ? undefined : "What we said and what happened."}>{settings.hideResults ? <p className="text-sm text-muted-foreground">Results are hidden in your settings.</p> : <Latest rows={rows.slice(-40).reverse()} byId={byId} house={house} />}</Panel>
    </div>
  );
}

/** Estadísticas de cada jugador: frente a la casa y en el examen de temporadas anteriores. */
function PlayerRecord({ model: m, house }: { model: PlayerModel; house: string }) {
  const published = Object.keys(m.live.stats).length > 0, [live, setLive] = useState(false), stats = live && published ? m.live.stats : m.market.stats, rows = BOX_STATS.filter((s) => stats[s.id]).map((s) => ({ ...s, v: stats[s.id]! })), green = "text-emerald-400";
  /** Menos de dos milésimas de Brier entre los dos es un empate. */
  const list = (f: (v: StatVersus) => boolean) => rows.filter((r) => f(r.v)).map((r) => r.unit).join(", ").replace(/, ([^,]*)$/, " and $1"), gap = (v: StatVersus) => v.brier - v.brierLine, ahead = list((v) => gap(v) <= -0.002), level = list((v) => Math.abs(gap(v)) < 0.002), behind = list((v) => gap(v) >= 0.002);
  const Duo = ({ a, b, d }: { a: number; b: number; d: number }) => { const w = best(a.toFixed(d), b.toFixed(d), true); return <><td className={cn("text-right", w === "ours" ? green : "text-white")}>{a.toFixed(d)}</td><td className={cn("text-right", w === "theirs" ? green : "text-white/80")}>{b.toFixed(d)}</td></>; };
  return (
    <>
      <Panel title={`Player stats against ${house}`} actions={published ? <Tabs small label="Which games" value={live ? "live" : "all"} onChange={(v) => setLive(v === "live")} items={[{ id: "all", label: "This season" }, { id: "live", label: `Before tip-off (${m.live.games})` }]} /> : undefined}
        note={live && published ? <>Numbers published before tip-off since {formatDay(m.live.since)}, against the line at that moment.</> : <>Lines of this season that were already fixed before tip-off{m.market.until && <>, up to {formatDay(m.market.until)}</>}. Our side was computed afterwards, using only what was known before each game.</>}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.35fr_1fr]">
          <table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Stat</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Lines</th><th className="w-[17%] pb-2 pl-2 text-right font-medium" title="Average miss of our number">Our miss</th><th className="w-[17%] pb-2 pl-2 text-right font-medium" title="Average miss of the line">Their miss</th><th className="w-[17%] pb-2 pl-2 text-right font-medium" title="Quality of our percentages; lower is better">Our Brier</th><th className="w-[17%] pb-2 pl-2 text-right font-medium" title="Quality of their percentages; lower is better">Their Brier</th></tr></thead>
            <tbody className="font-mono font-bold">{rows.map(({ id, label, v }) => <tr key={id} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2 text-left font-sans text-white">{label}</th><td className="hidden text-right font-normal text-white/70 sm:table-cell">{v.lines.toLocaleString("en-US")}</td><Duo a={v.miss} b={v.missLine} d={2} /><Duo a={v.brier} b={v.brierLine} d={3} /></tr>)}</tbody></table>
          <div className="space-y-3 self-center text-sm leading-relaxed text-white/85">
            <p>The Brier score measures the percentages: 0.250 is what you get by always saying 50%. {ahead && <>We are ahead on {ahead}. </>}{level && <>We are level on {level}. </>}{behind && <>{house} is better on {behind}.</>}</p>
            {m.market.apart && <p>When our chance and theirs were {Math.round(100 * m.market.apart.from)} points or more apart ({m.market.apart.lines.toLocaleString("en-US")} lines), we said {Math.round(100 * m.market.apart.ours)}%, they said {Math.round(100 * m.market.apart.theirs)}% and it happened {Math.round(100 * m.market.apart.happened)}% of the time.</p>}
          </div>
        </div>
      </Panel>
      <Panel title="Player stats, ten seasons tested" note={<>Average miss per game for players with 20 minutes or more, from their tenth game on. {m.exam.performances.toLocaleString("en-US")} performances from {m.exam.from} to {m.exam.to}, each season predicted learning only from the ones before it.</>}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.25fr_1fr]">
          <div><table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Stat</th><th className="pb-2 text-right font-bold text-white">Us</th><th className="pb-2 text-right font-medium" title="Predicting the player's season average">Season avg.</th><th className="pb-2 text-right font-medium" title="Predicting the average of the last ten games">Last 10</th><th className="hidden pb-2 text-right font-bold text-white sm:table-cell">{currentSeason()}</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Season avg.</th></tr></thead>
            <tbody className="font-mono font-bold">{BOX_STATS.map(({ id, label }) => { const e = m.exam.miss[id], s = m.season.miss[id], low = Math.min(e.model, e.average, e.ten); return <tr key={id} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2 text-left font-sans text-white">{label}</th>{[e.model, e.average, e.ten].map((x, i) => <td key={i} className={cn("text-right", x === low ? green : "text-white/80")}>{x.toFixed(2)}</td>)}<td className={cn("hidden text-right sm:table-cell", s.model < s.average ? green : "text-white")}>{s.model.toFixed(2)}</td><td className={cn("hidden text-right sm:table-cell", s.average < s.model ? green : "text-white/80")}>{s.average.toFixed(2)}</td></tr>; })}</tbody></table>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">A player's night is very noisy: a scorer of 25 points a game lands anywhere from the teens to the high thirties. That is why the gain over the plain average looks small, and why we always show a range.</p></div>
          <div><h3 className="mb-3 text-sm font-black text-white">When we say 30%, does it happen 30%?</h3><Calibration rows={m.exam.calibration} from={0} unit="checks" subject="happened" idle="Chances such as “20 points or more” or “8 rebounds or more”, grouped by what we said. Bigger dot, more checks." /></div>
        </div>
      </Panel>
    </>
  );
}

const Mark = ({ ok }: { ok: boolean }) => (ok ? <Check className="inline h-4 w-4 text-emerald-400" aria-label="right" /> : <X className="inline h-4 w-4 text-rose-400" aria-label="wrong" />);
function Latest({ rows, byId, house }: { rows: PlayedForecast[]; byId: Map<string, Game>; house: string }) {
  const [n, setN] = useState(12);
  return (
    <>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-left text-xs text-muted-foreground"><th className="pb-2 pr-3 font-medium">Game</th><th className="pb-2 pr-3 font-medium">Our pick</th><th className="hidden pb-2 pr-3 font-medium sm:table-cell">{house}</th><th className="hidden pb-2 pr-3 font-medium md:table-cell">Projected</th><th className="pb-2 text-right font-medium">Result</th></tr></thead>
        <tbody>{rows.slice(0, n).map((r) => { const g = byId.get(r.id); if (!g) return null; const team = (side: string) => (side === "home" ? g.local : g.visitante), us = favorite(r), them = r.line && favorite(r.line), won = r.realMargin > 0 ? "home" : "away", s = projectedScore(r); return (
          <tr key={r.id} className="border-b border-white/[0.05] last:border-0"><td className="whitespace-nowrap py-2.5 pr-3"><Link to={`/nba/games/${r.id}?tab=forecast`} className="font-bold text-white hover:text-cyan-300">{g.visitante} @ {g.local}</Link><span className="block text-xs text-muted-foreground">{formatDay(nbaDay(g.inicio))}{r.live && " · before tip-off"}</span></td>
            <td className="whitespace-nowrap pr-3 text-white/90"><Mark ok={us.side === won} /> {team(us.side)} <span className="font-mono">{chance(us.prob)}</span></td><td className="hidden whitespace-nowrap pr-3 text-white/70 sm:table-cell">{them ? <><Mark ok={them.side === won} /> {team(them.side)} <span className="font-mono">{chance(them.prob)}</span></> : "—"}</td>
            <td className="hidden whitespace-nowrap pr-3 font-mono text-white/70 md:table-cell">{s.away}-{s.home}</td><td className="whitespace-nowrap text-right font-mono font-bold text-white">{g.ptsV}-{g.ptsL}</td></tr>
        ); })}</tbody></table></div>
      {n < rows.length && <button type="button" onClick={() => setN(n + 14)} className="mt-4 text-sm font-bold text-cyan-400 hover:underline">Show more</button>}
    </>
  );
}

// ── Cómo funciona ──────────────────────────────────────────────────────────────
const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => <li className="flex gap-4"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 font-mono text-sm font-black text-cyan-300">{n}</span><div><h3 className="font-black text-white">{title}</h3><p className="mt-1 text-sm leading-relaxed text-white/75">{children}</p></div></li>;
function Method({ data }: { data: ForecastFile }) {
  const a = data.model.availability, odds = (k: string) => pct(a[k]?.juega ?? 0, 1, 0);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Panel title="From box scores to a percentage">
        <ol className="space-y-6">
          <Step n={1} title="How strong is each team?">After every game each team's attack, defense and pace move a little, depending on the rival and the venue. Part of the luck in threes and free throws is removed: a team that made 60% of its threes will not do it every night.</Step>
          <Step n={2} title="Who is going to play?">We estimate each player's minutes from recent games and what those minutes are worth. That value comes from the box score and from how the team does with the player on court, after discounting the quality of teammates and opponents.</Step>
          <Step n={3} title="What does the injury report say?">We read the league's official report. The chances are measured, not guessed: comparing {data.model.reports} daily reports with the box scores, rotation players listed as questionable played {odds("Questionable")} of the time, and those listed as probable {odds("Probable")}.</Step>
          <Step n={4} title="Where and when?">Home court, altitude, back-to-backs, travel and, late in the season, how teams with nothing left to play for behave.</Step>
          <Step n={5} title="From margin to chance">All of that gives an expected margin. Real games miss it by {data.model.sd.toFixed(0)} points or more one time out of three, so a 5-point favorite still loses about 35% of the time.</Step>
          {data.players && <Step n={6} title="What will each player do?">Expected minutes times what the player does per minute. This season counts first, recent games a little more, and earlier years keep a hot week from fooling us. Then come the rival, the pace and who is missing: teammates pick up about {Math.round(100 * (data.players.relief.ast ?? 0))}% of an absent player's assists, {Math.round(100 * (data.players.relief.reb ?? 0))}% of the rebounds and {Math.round(100 * (data.players.relief.tpm ?? 0))}% of the threes. Points are different: the team's expected points are shared among its players, so a projected box score always adds up to the projected score. It learned from {data.players.performances.toLocaleString("en-US")} real performances, which also tell how wide the range around each number has to be.</Step>}
        </ol>
      </Panel>
      <div className="space-y-6">
        <Panel title="Rules we follow"><ul className="space-y-3 text-sm leading-relaxed text-white/80"><li>A forecast can change until tip-off, when an injury changes. After that it is frozen, with its date and time.</li><li>Nothing that happened after a game is ever used to predict it.</li><li>The betting line is only the ruler we measure ourselves with. It does not go into the formula.</li></ul></Panel>
        <Panel title="What it does not know"><ul className="space-y-3 text-sm leading-relaxed text-white/80"><li>Late news: a star ruled out minutes before tip-off, or a minutes limit.</li><li>Locker-room trouble, trades about to happen or a coach's plan for one rival.</li><li>In the last ten days of the season, who will rest. It is where Las Vegas beats us most clearly.</li></ul></Panel>
      </div>
    </div>
  );
}
