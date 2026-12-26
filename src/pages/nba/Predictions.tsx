import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, CalendarDays, Check, Scale, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AWAY, Calibration, HOME, Numbers, WinBar } from "@/components/nba/forecast";
import { TrendLines } from "@/components/nba/charts";
import { PageHeader, Panel, Tabs, TeamLogo } from "@/components/nba/common";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useCalendar, useForecasts, useGames } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatDay, formatLongDay, formatTime, timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { againstTheLine, chance, currentSeason, favorite, nbaDay, projectedScore, scoreboard, type Forecast, type ForecastFile, type Game, type PlayedForecast } from "@/services/sports/nbaService";

type TabId = "games" | "record" | "method";
const TABS = [{ id: "games" as const, label: "Next games", icon: CalendarDays }, { id: "record" as const, label: "Track record", icon: Scale }, { id: "method" as const, label: "How it works", icon: BookOpen }];
const pct = (a: number, b: number, d = 1) => (b ? `${((100 * a) / b).toFixed(d)}%` : "—");

export default function NBAPredictions() {
  const [params, setParams] = useSearchParams(), { data, isError } = useForecasts(), { data: calendar } = useCalendar(), tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "games";
  if (isError) return <EmptyState title="The forecasts could not be loaded" className="my-16"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!data || !calendar) return <PageLoader label="Loading forecasts..." />;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader kicker={`${currentSeason()} season`} title="Game" accent="Predictions">Our own estimate for every game: who wins, by how much and how many points. It learned from {data.model.games.toLocaleString("en-US")} real games and uses the official injury report. Every hit and every miss stays in the track record.</PageHeader>
      <Tabs label="Predictions sections" items={TABS} value={tab} onChange={(t) => setParams((p) => { if (t === "games") p.delete("tab"); else p.set("tab", t); return p; }, { replace: true })} />
      {tab === "games" && <Next data={data} calendar={calendar} />}
      {tab === "record" && <Record data={data} calendar={calendar} />}
      {tab === "method" && <Method data={data} />}
    </div>
  );
}

// ── Próximos partidos ──────────────────────────────────────────────────────────
function Next({ data, calendar }: { data: ForecastFile; calendar: Game[] }) {
  const games = useMemo(() => { const byId = new Map(calendar.map((g) => [g.id, g])); return data.next.map((f) => ({ f, g: byId.get(f.id)! })).filter((x) => x.g); }, [data, calendar]);
  const days = [...new Set(games.map((x) => nbaDay(x.g.inicio)))], today = nbaDay(), [picked, setPicked] = useState<string | null>(null), day = picked && days.includes(picked) ? picked : days.find((d) => games.some((x) => nbaDay(x.g.inicio) === d && !x.f.frozen)) ?? days[0];
  const { data: live } = useGames(day ?? today), lines = new Map((live ?? []).map((g) => [g.gameId, g]));
  if (!day) return <EmptyState icon={CalendarDays} title="No games in the next three days"><p>The <Link to="/nba/schedule" className="font-bold text-cyan-400 hover:underline">schedule</Link> has the next ones. Forecasts appear here three days before each game.</p></EmptyState>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs small label="Day" value={day} onChange={setPicked} items={days.map((d) => ({ id: d, label: d === today ? "Today" : formatLongDay(d).replace(/, \d{4}$/, "") }))} />
        <p className="text-xs text-muted-foreground">Updated {timeAgo(data.updated)}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{games.filter((x) => nbaDay(x.g.inicio) === day).map(({ f, g }) => <Card key={f.id} f={f} g={g} live={lines.get(f.id)} />)}</div>
    </div>
  );
}

function Card({ f, g, live }: { f: Forecast; g: Game; live?: any }) {
  const { timeZone } = useSettings(), home = g.local, away = g.visitante, o = live?.odds, out = [...f.away, ...f.home].filter((p) => p.status && p.play < 0.9 && p.minutes >= 20);
  const started = f.frozen || (live && live.status !== "upcoming");
  return (
    <Link to={`/nba/games/${f.id}?tab=forecast`} className="flex flex-col gap-5 rounded-[1.75rem] border border-white/[0.06] bg-[#050914]/80 p-5 transition-colors hover:border-cyan-400/30 hover:bg-white/[0.03] md:p-6">
      <div className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2.5 font-black text-white"><TeamLogo team={away} />{away}<span className="font-medium text-muted-foreground">at</span><TeamLogo team={home} />{home}</span><span className="font-mono text-xs font-bold text-muted-foreground">{started ? "Started · forecast closed" : formatTime(g.inicio, timeZone)}</span></div>
      <WinBar prob={f.prob} home={home} away={away} />
      <Numbers forecast={f} home={home} away={away} line={o && o.spread !== null ? { margin: -o.spread, total: o.total } : null} provider={o?.provider} />
      {out.length > 0 && <p className="mt-auto border-t border-white/[0.06] pt-3 text-xs leading-relaxed text-muted-foreground">Injury report: {out.slice(0, 5).map((p, i) => <span key={p.id}>{i > 0 && ", "}<strong className="text-white/85">{p.name}</strong> {p.status!.toLowerCase()}</span>)}{out.length > 5 && ` and ${out.length - 5} more`}</p>}
    </Link>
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

      <Panel title="Is it good enough to bet?" note="No, and we would rather say it ourselves.">
        <p className="max-w-3xl text-sm leading-relaxed text-white/85">Bookmakers keep a cut, so beating the spread takes {(52.4).toFixed(1)}% of winning bets just to break even. In {e.bets.handicap[1].toLocaleString("en-US")} games of the ten-season test, siding with our model against the closing spread would have won {pct(...e.bets.handicap)}; over/under, {pct(...e.bets.total)}. {bets.spread[1] > 0 && <>In the games above it is {pct(...bets.spread)} and {pct(...bets.total)}.</>} Use it to understand a game, not to bet on it.</p>
      </Panel>

      <Panel title="Latest games" note={settings.hideResults ? undefined : "What we said and what happened."}>{settings.hideResults ? <p className="text-sm text-muted-foreground">Results are hidden in your settings.</p> : <Latest rows={rows.slice(-40).reverse()} byId={byId} house={house} />}</Panel>
    </div>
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
        </ol>
      </Panel>
      <div className="space-y-6">
        <Panel title="Rules we follow"><ul className="space-y-3 text-sm leading-relaxed text-white/80"><li>A forecast can change until tip-off, when an injury changes. After that it is frozen, with its date and time.</li><li>Nothing that happened after a game is ever used to predict it.</li><li>The betting line is only the ruler we measure ourselves with. It does not go into the formula.</li></ul></Panel>
        <Panel title="What it does not know"><ul className="space-y-3 text-sm leading-relaxed text-white/80"><li>Late news: a star ruled out minutes before tip-off, or a minutes limit.</li><li>Locker-room trouble, trades about to happen or a coach's plan for one rival.</li><li>In the last ten days of the season, who will rest. It is where Las Vegas beats us most clearly.</li></ul></Panel>
      </div>
    </div>
  );
}
