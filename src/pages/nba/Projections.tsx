import { Fragment, useMemo, useState, type ReactNode } from "react";
import { BarChart3, BookOpen, ChevronDown, Dices, LayoutGrid, Telescope, Ticket, Trophy } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { SERIES, TrendLines } from "@/components/nba/charts";
import { PageHeader, Panel, place, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { Calibration } from "@/components/nba/forecast";
import { LeagueFuture } from "@/components/nba/futurelist";
import { SeasonStats } from "@/components/nba/seasonstats";
import { Bracket, SeedGrid, WinRange, WinsHistogram } from "@/components/nba/season";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useLeague, useProjection, useProjectionHistory } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime, formatDay, timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { currentSeason, fmt, likely, seasonPlayer, type NBATeam, type PlayedSeason, type Projection, type TeamOutlook } from "@/services/sports/nbaService";

type TabId = "title" | "seeds" | "play" | "lottery" | "stats" | "players" | "method";
const TABS = [{ id: "title" as const, label: "Title race", icon: Trophy }, { id: "seeds" as const, label: "Seeds", icon: LayoutGrid }, { id: "play" as const, label: "Play it out", icon: Dices }, { id: "lottery" as const, label: "Draft lottery", icon: Ticket }, { id: "stats" as const, label: "Player stats", icon: BarChart3 }, { id: "players" as const, label: "Next five years", icon: Telescope }, { id: "method" as const, label: "How it works", icon: BookOpen }];

/** Futuro de la temporada en curso, tras jugar miles de veces lo que queda. */
export default function NBAProjections() {
  const [params, setParams] = useSearchParams(), { data, isError } = useProjection(), tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "title";
  if (isError) return <EmptyState title="The projections could not be loaded" className="my-16"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!data) return <PageLoader label="Loading projections..." />;
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <PageHeader kicker={`${currentSeason()} season`} title="Season" accent="Projections" actions={<p className="text-xs text-muted-foreground">Updated {timeAgo(data.updated)}</p>}>
        {tab === "stats" ? <>Where every player's averages and totals should end in April, and who is most likely to lead the league.</> : tab === "players" ? <>What to expect from every player over the next five seasons, judging by what came next for the players who looked most like them at the same age.</> : data.gamesLeft > 0 ? <>We play the {data.gamesLeft} games left {data.runs.toLocaleString("en-US")} times, then the play-in and the playoffs, starting from today's standings. A 30% chance means it happened in 30 out of 100 of those seasons.</> : <>The regular season is over. We play the rest of the postseason {data.runs.toLocaleString("en-US")} times, starting from where each series stands today.</>}
      </PageHeader>
      <Tabs label="Projection sections" items={TABS} value={tab} onChange={(t) => setParams(t === "title" ? {} : { tab: t }, { replace: true })} />
      {tab === "title" && <TitleRace data={data} />}
      {tab === "seeds" && <Panel title="Where each team can finish" note="Out of 100 simulated seasons, how many times each team ends in each seed. Tie-breakers follow the NBA rules."><div className="grid grid-cols-1 gap-8 xl:grid-cols-2">{(["East", "West"] as const).map((c) => <section key={c}><h3 className="mb-3 font-black text-white">{c}</h3><SeedGrid name={c} teams={data.teams.filter((t) => t.conference === c)} /></section>)}</div></Panel>}
      {tab === "play" && <PlayItOut data={data} />}
      {tab === "lottery" && <Lottery data={data} />}
      {tab === "stats" && <SeasonStats />}
      {tab === "players" && <LeagueFuture />}
      {tab === "method" && <Method data={data} />}
    </div>
  );
}

// ── Carrera por el título ──────────────────────────────────────────────────────
const CONFERENCES: { id: "all" | "East" | "West"; label: string }[] = [{ id: "all", label: "NBA" }, { id: "East", label: "East" }, { id: "West", label: "West" }];
function TitleRace({ data }: { data: Projection }) {
  const [conf, setConf] = useState<"all" | "East" | "West">("all"), [open, setOpen] = useState<string | null>(null), house = data.market?.bookmaker, rows = useMemo(() => data.teams.filter((t) => conf === "all" || t.conference === conf).sort((a, b) => b.title - a.title || b.playoffs - a.playoffs || b.projected - a.projected), [data, conf]);
  const from = Math.min(...data.teams.map((t) => t.low)) - 2, to = Math.max(...data.teams.map((t) => t.high)) + 2, best = Math.max(...data.teams.map((t) => t.title));
  return (
    <>
      <Panel title="Every team's chances" note={<>Wins are the average of all simulations; the bar covers 8 out of 10. {house && <>{house} is what its title odds imply once its cut is taken out ({formatDay(data.market!.date.slice(0, 10))}).</>} Tap a team for the details.</>} actions={<Tabs small label="Conference" value={conf} onChange={(v) => setConf(v)} items={CONFERENCES} />}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-7 pb-2 text-left font-medium">#</th><th className="pb-2 text-left font-medium">Team</th><th className="pb-2 text-right font-medium">Wins</th><th className="hidden w-[26%] pb-2 pl-5 text-left font-medium md:table-cell">Likely range</th><th className="pb-2 text-right font-medium">Playoffs</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Finals</th><th className="pb-2 text-right font-medium md:w-[16%] md:pl-6">Title</th>{house && <th className="hidden pb-2 text-right font-medium sm:table-cell">{house}</th>}<th className="hidden w-8 sm:table-cell" /></tr></thead>
          <tbody>{rows.map((t, i) => { const on = open === t.team; return (
            <Fragment key={t.team}>
              <tr onClick={() => setOpen(on ? null : t.team)} className={cn("cursor-pointer border-b border-white/[0.05] transition-colors hover:bg-white/[0.03]", on && "border-transparent bg-white/[0.04]")}>
                <td className="py-2.5 font-mono text-xs font-black text-white/50">{i + 1}</td>
                <th scope="row" className="text-left"><button type="button" aria-expanded={on} className="flex items-center gap-2.5 text-left font-black text-white"><TeamLogo team={t.team} /><span>{t.team}<span className="block font-mono text-[11px] font-normal text-muted-foreground sm:ml-2 sm:inline">{t.wins}-{t.losses}</span></span></button></th>
                <td className="text-right font-mono font-black text-white">{t.projected.toFixed(0)}<span className="block text-[11px] font-normal text-muted-foreground md:hidden">{t.low}–{t.high}</span></td>
                <td className="hidden pl-5 md:table-cell"><span className="flex items-center gap-3"><span className="flex-1"><WinRange team={t} from={from} to={to} /></span><span className="w-12 text-right font-mono text-xs text-muted-foreground">{t.low}–{t.high}</span></span></td>
                <td className="text-right font-mono text-white/90">{likely(t.playoffs)}</td><td className="hidden text-right font-mono text-white/90 sm:table-cell">{likely(t.finals)}</td>
                <td className="text-right font-mono font-black text-white md:pl-6"><span className="flex items-center justify-end gap-2.5"><span className="hidden h-2 flex-1 justify-end overflow-hidden rounded-full md:flex"><span className="rounded-full" style={{ width: `${(100 * t.title) / best}%`, backgroundColor: SERIES[0] }} /></span>{likely(t.title)}</span></td>
                {house && <td className="hidden text-right font-mono text-white/70 sm:table-cell">{likely(t.market.title)}</td>}<td className="hidden text-right sm:table-cell"><ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", on && "rotate-180")} aria-hidden /></td>
              </tr>
              {on && <tr className="border-b border-white/[0.05] bg-white/[0.04]"><td colSpan={9} className="px-3 pb-6 pt-3 sm:px-9"><Detail team={t} house={house} /></td></tr>}
            </Fragment>
          ); })}</tbody>
        </table>
      </Panel>
      {house && <Disagreements data={data} house={house} />}
      <Evolution data={data} />
    </>
  );
}

function Detail({ team: t, house }: { team: TeamOutlook; house?: string }) {
  const rows: [string, number, number | null][] = [["Reach the playoffs", t.playoffs, null], ["Reach the second round", t.second, null], ["Reach the conference finals", t.confFinals, null], ["Reach the NBA Finals", t.finals, t.market.conference], ["Win the title", t.title, t.market.title]];
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <div><h3 className="mb-3 font-black text-white">Final record</h3><WinsHistogram team={t} /></div>
      <div><h3 className="mb-3 font-black text-white">How far they go</h3>
        <ul className="space-y-2.5">{rows.map(([label, p, market]) => <li key={label}><p className="mb-1 flex justify-between gap-3 text-[13px]"><span className="text-white/90">{label}</span><span className="whitespace-nowrap font-mono font-black text-white">{likely(p)}{house && market !== null && <span className="ml-2 font-normal text-muted-foreground">{house} {likely(market)}</span>}</span></p><span className="block h-1.5 rounded-full bg-white/[0.07]"><span className="block h-full rounded-full" style={{ width: `${100 * p}%`, backgroundColor: SERIES[0] }} /></span></li>)}</ul>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Top six {likely(t.top6)} · play-in {likely(t.playin)} · win the division {likely(t.division)} · best record {likely(t.bestRecord)}. Playoff strength: <strong className="font-mono text-white">{fmt(t.strength, 1, true)}</strong> points against an average team on a neutral court. <Link to={teamUrl(t.team)} className="font-bold text-cyan-400 hover:underline">Team page</Link></p></div>
    </div>
  );
}

/** Dónde más nos separamos de las casas de apuestas, con el dato que lo explica. */
function Disagreements({ data, house }: { data: Projection; house: string }) {
  const { data: league } = useLeague(), rows = data.teams.filter((t) => t.market.title !== null).map((t) => ({ t, gap: t.title - t.market.title! })).filter((x) => Math.abs(x.gap) >= 0.03).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 4);
  if (!rows.length || !league) return null;
  const net = [...league.teams].sort((a, b) => (b.adv.adjNet ?? 0) - (a.adv.adjNet ?? 0)), strong = [...data.teams].sort((a, b) => b.strength - a.strength), rank = (n: number) => (n === 1 ? "best" : `${place(n)}-best`);
  // Dos datos: lo que el equipo ha hecho hasta hoy y lo que esperamos de su plantilla en eliminatorias.
  const why = (t: TeamOutlook) => {
    const i = net.findIndex((x) => x.abbreviation === t.team) + 1, e = net[i - 1] as NBATeam | undefined; if (!e || e.adv.adjNet === null) return null;
    const s = strong.indexOf(t) + 1, value = `${fmt(t.strength, 1, true)} points against an average team`, less = t.title < t.market.title! && s > i;
    return <>{t.wins}-{t.losses}{e.adv.adjNet < 0 ? ", but outscored" : ` with the ${rank(i)} net rating`}: {fmt(e.adv.adjNet, 1, true)} points per 100 possessions once the schedule is taken into account. {less ? <>The roster we expect in the playoffs looks weaker than that, only the {rank(s)}: {value}.</> : <>The roster we expect in the playoffs is the {rank(s)}: {value}.</>}</>;
  };
  return (
    <Panel title={`Where we disagree with ${house}`} note="Our numbers come only from what happens on the court. Bookmakers also weigh reputation, news and where the money goes. When the gap is large, one of the two is wrong, and it may well be us.">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">{rows.map(({ t }) => <li key={t.team} className="rounded-2xl border border-white/[0.06] bg-black/30 p-4"><p className="flex items-center gap-2.5 font-black text-white"><TeamLogo team={t.team} />{t.team}<span className="ml-auto font-mono text-sm">{likely(t.title)}<span className="ml-2 font-normal text-muted-foreground">{house} {likely(t.market.title)}</span></span></p><p className="mt-2 text-sm leading-relaxed text-white/75">{why(t)}</p></li>)}</ul>
    </Panel>
  );
}

type Metric = "title" | "playoffs" | "wins";
const METRICS: { id: Metric; label: string }[] = [{ id: "title", label: "Title" }, { id: "playoffs", label: "Playoffs" }, { id: "wins", label: "Wins" }];
function Evolution({ data }: { data: Projection }) {
  const { data: history } = useProjectionHistory(), [metric, setMetric] = useState<Metric>("title"), [picked, setPicked] = useState<(string | null)[] | null>(null);
  const slots = picked ?? [...data.teams].sort((a, b) => b.title - a.title).slice(0, 5).map((t) => t.team), live = history?.days.find((d) => !d.later)?.day;
  if (!history || history.days.length < 2) return null;
  const shown = slots.map((team, i) => ({ team, color: SERIES[i] })).filter((s): s is { team: string; color: string } => !!s.team && !!history.teams[s.team]), free = slots.indexOf(null) >= 0 ? slots.indexOf(null) : slots.length;
  return (
    <Panel title="How the race has moved" note={`One point per week since opening night.${live && history.days[0].later ? ` Points before ${formatDay(live)} were computed afterwards, using only what was known each day.` : ""}`} actions={<Tabs small label="What to show" value={metric} onChange={(v) => setMetric(v)} items={METRICS} />}>
      <div className="mb-4 flex flex-wrap items-center gap-2">{shown.map((s) => <button key={s.team} type="button" onClick={() => setPicked(slots.map((t) => (t === s.team ? null : t)))} aria-label={`Remove ${s.team}`} className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/[0.06]"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />{s.team} <span aria-hidden className="text-muted-foreground">×</span></button>)}
        {free < SERIES.length && <select aria-label="Add a team" value="" onChange={(e) => { const n = [...slots]; n[free] = e.target.value; setPicked(n); }} className="rounded-full border border-white/10 bg-[#0b1220] px-3 py-1.5 text-xs font-bold text-white"><option value="">Add a team</option>{[...data.order].filter((t) => !slots.includes(t)).map((t) => <option key={t}>{t}</option>)}</select>}</div>
      {shown.length ? <TrendLines labels={history.days.map((d) => formatDay(d.day))} series={shown.map((s) => ({ name: s.team, color: s.color, values: history.teams[s.team][metric].map((v) => (metric === "wins" ? v : 100 * v)) }))} format={(v) => (metric === "wins" ? v.toFixed(1) : `${v.toFixed(0)}%`)} from={metric === "wins" ? undefined : 0} height={280} /> : <p className="py-10 text-center text-sm text-muted-foreground">Add a team to see its path.</p>}
    </Panel>
  );
}

// ── Jugar una temporada ────────────────────────────────────────────────────────
function PlayItOut({ data }: { data: Projection }) {
  const play = useMemo(() => seasonPlayer(data), [data]), [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9)), [titles, setTitles] = useState<Record<string, number>>({}), [season, setSeason] = useState<PlayedSeason | null>(null);
  const run = (n: number) => { const t = { ...titles }; let x: PlayedSeason | null = null; for (let i = 0; i < n; i++) { x = play(seed + i); t[x.champion] = (t[x.champion] ?? 0) + 1; } setSeed(seed + n); setTitles(t); setSeason(x); };
  const total = Object.values(titles).reduce((a, b) => a + b, 0), tally = Object.entries(titles).sort((a, b) => b[1] - a[1]), now = new Map(data.teams.map((t) => [t.team, t]));
  return (
    <div className="space-y-6">
      <Panel title="One of the many seasons that could happen" note="Same rules and same chances as our projections. Every click plays each remaining game, the play-in, the playoffs and the draft lottery.">
        <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => run(1)} className="inline-flex items-center gap-2.5 rounded-2xl bg-cyan-400 px-6 py-3 font-black text-black transition-colors hover:bg-cyan-300"><Dices className="h-5 w-5" aria-hidden />{season ? "Play another season" : "Play the season"}</button><button type="button" onClick={() => run(100)} className="rounded-2xl border border-white/10 px-5 py-3 font-bold text-white transition-colors hover:bg-white/[0.06]">Play 100</button>{total > 0 && <p className="text-sm text-muted-foreground">{total} played</p>}</div>
        {total > 0 && <ul aria-label="Champions so far" className="mt-5 flex flex-wrap gap-x-5 gap-y-2.5">{tally.slice(0, 10).map(([t, n]) => <li key={t} className="flex items-center gap-2 text-sm font-black text-white"><TeamLogo team={t} className="h-6 w-6" />{t}<span className="font-mono">{n}</span>{total >= 20 && <span className="font-mono text-xs font-normal text-muted-foreground">{Math.round((100 * n) / total)}%</span>}</li>)}</ul>}
      </Panel>
      {season && <>
        <Panel title={<span className="flex items-center gap-3"><TeamLogo team={season.champion} className="h-9 w-9" />{season.champion} win the title</span>} note={now.get(season.champion)!.title < 0.05 ? `A long shot: it happens in ${likely(now.get(season.champion)!.title)} of the simulations.` : `It happens in ${likely(now.get(season.champion)!.title)} of the simulations.`}><Bracket season={season} /></Panel>
        <Panel title="Final standings of this season" note="In brackets, the record today."><div className="grid grid-cols-1 gap-8 md:grid-cols-2">{season.standings.map((l, c) => <section key={c}><h3 className="mb-2 font-black text-white">{c ? "West" : "East"}</h3><ol>{l.map((t, i) => <li key={t.team} className={cn("flex items-center gap-3 border-b border-white/[0.05] py-1.5 text-sm", i === 5 && "border-white/30", i === 9 && "border-white/30")}><span className="w-5 text-right font-mono text-xs text-muted-foreground">{i + 1}</span><TeamLogo team={t.team} className="h-6 w-6" /><Link to={teamUrl(t.team)} className="font-bold text-white hover:text-cyan-300">{t.team}</Link><span className="ml-auto font-mono font-black text-white">{t.wins}-{t.losses}</span><span className="w-16 text-right font-mono text-xs text-muted-foreground">({now.get(t.team)!.wins}-{now.get(t.team)!.losses})</span></li>)}</ol></section>)}</div>
          {season.draft.length > 0 && <div className="mt-6 border-t border-white/[0.06] pt-5"><h3 className="mb-3 font-black text-white">Draft lottery</h3><ol className="flex flex-wrap gap-2.5">{season.draft.slice(0, 5).map((t, i) => <li key={t} className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-sm font-black text-white"><span className="font-mono text-xs text-muted-foreground">#{i + 1}</span><TeamLogo team={t} className="h-6 w-6" />{t}</li>)}</ol><p className="mt-2 text-xs text-muted-foreground">Each pick is shown with its original team; it may belong to another one through trades.</p></div>}</Panel>
      </>}
    </div>
  );
}

// ── Sorteo ─────────────────────────────────────────────────────────────────────
function Lottery({ data }: { data: Projection }) {
  const rows = data.teams.filter((t) => t.topFivePick >= 0.005 || t.playoffs < 0.5).sort((a, b) => b.topFivePick - a.topFivePick || a.projected - b.projected), top = rows[0].topFivePick || 1, limits = data.setup.sorteo, names = (l?: number[]) => (l ?? []).map((i) => data.order[i]);
  return (
    <Panel title={`${Number(data.season.slice(0, 4)) + 1} draft lottery`} note={<>Chances counting everything that can still happen. For the odds if the season ended today, see the <Link to="/nba/standings?view=lottery" className="font-bold text-cyan-400 hover:underline">standings</Link>.</>}>
      <table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Team</th><th className="pb-2 text-right font-medium">Wins</th><th className="hidden pb-2 text-right font-medium sm:table-cell">Miss the playoffs</th><th className="pb-2 text-right font-medium">First pick</th><th className="w-[36%] pb-2 text-right font-medium">Top five</th></tr></thead>
        <tbody>{rows.map((t) => <tr key={t.team} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2 text-left"><Link to={teamUrl(t.team)} className="flex items-center gap-2.5 font-black text-white hover:text-cyan-300"><TeamLogo team={t.team} />{t.team}<span className="hidden font-mono text-[11px] font-normal text-muted-foreground sm:inline">{t.wins}-{t.losses}</span></Link></th><td className="text-right font-mono text-white/90">{t.projected.toFixed(0)}</td><td className="hidden text-right font-mono text-white/90 sm:table-cell">{likely(1 - t.playoffs)}</td><td className="text-right font-mono text-white/90">{t.firstPick ? likely(t.firstPick) : "0%"}</td>
          <td className="pl-4 text-right font-mono font-black text-white"><span className="flex items-center justify-end gap-2.5"><span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.05]"><span className="block h-full rounded-full" style={{ width: `${(100 * t.topFivePick) / top}%`, backgroundColor: SERIES[0] }} /></span><span className="w-11">{t.topFivePick ? likely(t.topFivePick) : "0%"}</span></span></td></tr>)}</tbody></table>
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-muted-foreground">New rules: 16 teams, 37 balls, and the three worst records get fewer balls than the seven above them. {names(limits?.sinPrimero).length > 0 && <>{names(limits?.sinPrimero).join(", ")} cannot pick first this year</>}{names(limits?.sinCinco).length > 0 && <> and {names(limits?.sinCinco).join(", ")} cannot pick in the top five, because of where they picked in recent drafts</>}. Odds go with the original team; a pick may belong to another one through trades.</p>
    </Panel>
  );
}

// ── Cómo funciona ──────────────────────────────────────────────────────────────
const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => <li className="flex gap-4"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 font-mono text-sm font-black text-cyan-300">{n}</span><div><h3 className="font-black text-white">{title}</h3><p className="mt-1 text-sm leading-relaxed text-white/75">{children}</p></div></li>;
function Method({ data }: { data: Projection }) {
  const e = data.exam, { timeZone } = useSettings(), now = data.teams.reduce((s, t) => s + t.wins + t.losses, 0) / 30, closest = [...e.momentos].sort((a, b) => Math.abs(a.partidos - now) - Math.abs(b.partidos - now))[0];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
        <Panel title="From today to June">
          <ol className="space-y-6">
            <Step n={1} title="Every remaining game gets a forecast">It is the same model as in <Link to="/nba/predictions?tab=method" className="font-bold text-cyan-400 hover:underline">game predictions</Link>: team strength, who is on the roster, home court, rest and travel. Injured players come back on the date the injury report expects them.</Step>
            <Step n={2} title="We admit what we do not know">Injuries, trades and form change teams. In each simulated season every team gets its own surprise, small tomorrow and larger in April. Its size is measured: we checked how far forecasts made months ahead missed in past seasons.</Step>
            <Step n={3} title="We play it all">Schedule, tie-breakers, play-in, best-of-seven series with home court, and the draft lottery, {data.runs.toLocaleString("en-US")} times.</Step>
            <Step n={4} title="We count">If a team wins the title in 3,000 of 20,000 seasons, its chance is 15%. The percentages add up: one champion, two finalists, sixteen playoff teams.</Step>
          </ol>
        </Panel>
        <Panel title="When we say 70%, does it happen 70%?" note={`Chance of making the playoffs, in ${e.temporadas} past seasons.`}><Calibration rows={e.playoffs} from={0} unit="cases" subject="made the playoffs" idle="Each dot groups teams that had a similar chance. Bigger dot, more cases." /></Panel>
      </div>
      <Panel title={`Tested on ${e.temporadas} seasons`} note={`${e.desde} to ${e.hasta}, without the one the pandemic stopped. At seven moments of each season we projected everything that was left, without looking ahead, and compared.`}>
        <table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-right align-bottom text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Games played</th><th className="pb-2 pl-2 font-medium sm:pl-3">Average miss, in wins</th><th className="pb-2 pl-2 font-medium sm:pl-3">Miss at the same pace</th><th className="pb-2 pl-2 font-medium sm:pl-3">Inside our range</th><th className="pb-2 pl-2 font-medium sm:pl-3">Chance given to champion</th></tr></thead>
          <tbody className="font-mono">{e.momentos.map((m) => <tr key={m.partidos} className={cn("border-b border-white/[0.05] text-right last:border-0", m === closest && "bg-cyan-400/[0.07]")}><th scope="row" className="py-2 text-left font-sans font-bold text-white">{m.partidos === 0 ? <><span className="hidden sm:inline">Before opening night</span><span className="sm:hidden">None</span></> : m.partidos}{m === closest && <span className="ml-1.5 text-xs font-normal text-cyan-300 sm:ml-2"><span className="hidden sm:inline">about </span>now</span>}</th><td className="font-black text-white">{m.error.toFixed(1)}</td><td className="text-white/70">{m.ritmoActual.toFixed(1)}</td><td className="text-white/90">{Math.round(100 * m.dentro80)}%</td><td className="text-white/90">{Math.round(100 * m.campeon)}%</td></tr>)}</tbody></table>
        <p className="mt-4 max-w-3xl text-xs leading-relaxed text-muted-foreground">"Same pace" is what you get by keeping each team's winning percentage until the end. The range should hold about 80% of the records. With {e.temporadas} champions, title chances are the least certain part of the test. The settings were tuned on these same seasons, so expect slightly larger misses in new ones. Last calculated {formatDateTime(data.updated, timeZone)}.</p>
      </Panel>
    </div>
  );
}
