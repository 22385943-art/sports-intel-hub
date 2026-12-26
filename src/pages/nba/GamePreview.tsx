import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ClipboardList, EyeOff, LineChart, Percent, Swords, Target, X, type LucideIcon } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import MomentumChart, { gameFlow, periodName, PlayByPlay } from "@/components/MomentumChart";
import ShotChart from "@/components/ShotChart";
import { SERIES } from "@/components/nba/charts";
import { Lab, Numbers, Reasons, WinBar } from "@/components/nba/forecast";
import { insideRange, PlayedTeam, ProjectedTeam } from "@/components/nba/playerforecast";
import { Panel, place, PlayerFace, playerUrl, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useCalendar, useForecasts, useGame, useLeague, usePlayedLines, useShots, useStandings } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime, formatDay, formatLongDay, formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { chance, currentSeason, favorite, fmt, nbaDay, PLAYER_METRICS as P, projectedBox, rankPlayers, showMetric, spreadText, type Choice, type Forecast, type ForecastFile, type Game, type NBAPlayer, type NBATeam, type Num, type Outlook, type PlayedForecast } from "@/services/sports/nbaService";
import BoxScore from "./BoxScore";

type TabId = "forecast" | "matchup" | "boxscore" | "flow" | "shots";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [{ id: "boxscore", label: "Box score", icon: ClipboardList }, { id: "flow", label: "Game flow", icon: LineChart }, { id: "shots", label: "Shots", icon: Target }, { id: "forecast", label: "Forecast", icon: Percent }, { id: "matchup", label: "Matchup", icon: Swords }];

/** Un partido, antes, durante y después de jugarse. */
export default function NBAGame() {
  const { id = "" } = useParams(), [params, setParams] = useSearchParams(), { data: g, isError } = useGame(id), { data: forecasts } = useForecasts(), { settings } = useSettings(), [shown, setShown] = useState(false);
  if (isError || g === null) return <EmptyState title="This game could not be loaded" className="my-16"><p>It may not exist, or ESPN may not be answering.</p><RetryButton /><Link to="/nba/schedule" className="mt-2 block font-bold text-cyan-400 hover:underline">Go to the schedule</Link></EmptyState>;
  if (!g) return <PageLoader label="Loading the game..." />;
  const started = g.status === "live" || g.status === "final", hidden = started && settings.hideResults && !shown;
  const said = forecastOf(forecasts, id), tabs = TABS.filter((t) => t.id === "matchup" || (t.id === "forecast" ? !!said && g.status !== "postponed" : started && !hidden && (t.id === "boxscore" || g.plays.length > 0))), tab = tabs.find((t) => t.id === params.get("tab"))?.id ?? tabs[0].id;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link to={`/nba/schedule${nbaDay(g.startTime) === nbaDay() ? "" : `?day=${nbaDay(g.startTime)}`}`} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden />{formatLongDay(nbaDay(g.startTime))}</Link>
      <GameHeader game={g} hidden={hidden} onShow={() => setShown(true)} />
      {tabs.length > 1 && <Tabs label="Game sections" items={tabs} value={tab} onChange={(t) => setParams((p) => { if (t === tabs[0].id) p.delete("tab"); else p.set("tab", t); return p; }, { replace: true })} />}
      {tab === "forecast" && <GameForecast game={g} file={forecasts!} hidden={hidden} />}
      {tab === "matchup" && <Matchup game={g} hidden={hidden} />}
      {tab === "boxscore" && <BoxScore game={g} />}
      {tab === "flow" && <Flow game={g} />}
      {tab === "shots" && <Shots game={g} />}
    </div>
  );
}

function GameHeader({ game: g, hidden, onShow }: { game: any; hidden: boolean; onShow: () => void }) {
  const { timeZone } = useSettings(), started = g.status === "live" || g.status === "final", open = started && !hidden, periods = Math.max(g.home.quarters.length, g.away.quarters.length), old = g.season !== currentSeason();
  const facts = [g.arena && [g.arena, g.city].filter(Boolean).join(", "), open && g.attendance && `${g.attendance.toLocaleString("en-US")} fans`, g.tv.length > 0 && !old && `TV: ${g.tv.join(", ")}`, g.status === "final" && g.officials.length > 0 && `Referees: ${g.officials.join(", ")}`].filter(Boolean);
  const side = (t: any) => {
    const won = open && g.status === "final" && t.winner;
    return (
      <Link to={teamUrl(t.abbreviation, g.season ?? undefined)} className="group flex min-w-0 flex-col items-center gap-3 text-center">
        <TeamLogo team={t.abbreviation} className="h-16 w-16 md:h-24 md:w-24" />
        <span className="min-w-0"><span className="hidden text-lg font-black leading-tight text-white group-hover:text-cyan-300 sm:block">{t.name}</span><span className="block text-xl font-black text-white sm:hidden">{t.abbreviation}</span>{t.record && <span className="font-mono text-sm text-muted-foreground">{t.record}</span>}</span>
        {open && <span className={cn("font-mono text-5xl font-black md:text-7xl", won || g.status === "live" ? "text-white" : "text-white/45")}>{t.score}</span>}
      </Link>
    );
  };
  return (
    <header className="rounded-[2rem] border border-white/[0.06] bg-[#050914] p-6 md:p-9">
      <h1 className="sr-only">{g.away.name} at {g.home.name}</h1>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 md:gap-8">
        {side(g.away)}
        <div className="flex flex-col items-center gap-2 text-center">
          {g.status === "live" ? <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 font-mono text-sm font-bold text-rose-300"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />{hidden ? "Live" : g.detail}</span>
            : g.status === "upcoming" ? <><span className="font-mono text-3xl font-black text-white md:text-4xl">{formatTime(g.startTime, timeZone)}</span><span className="text-xs text-muted-foreground">{formatLongDay(g.startTime, timeZone)}</span></>
            : <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-sm font-bold text-white/80">{g.status === "postponed" ? "Postponed" : hidden ? "Final" : g.detail}</span>}
          {started && <span className="text-xs text-muted-foreground">{formatDateTime(g.startTime, timeZone)}</span>}
          {g.note && <span className="max-w-[140px] text-xs font-bold text-amber-300/90 md:max-w-[220px]">{g.note}</span>}
        </div>
        {side(g.home)}
      </div>
      {hidden && <div className="mt-7 flex flex-col items-center gap-3 border-t border-white/[0.06] pt-6 text-center"><p className="flex items-center gap-2 text-sm text-muted-foreground"><EyeOff className="h-4 w-4" aria-hidden />You have asked to hide results.</p><button type="button" onClick={onShow} className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-5 py-2.5 text-sm font-bold text-cyan-300 transition-colors hover:bg-cyan-400/20">Show the result</button></div>}
      {open && periods > 0 && (
        <table className="mx-auto mt-7 font-mono text-sm"><thead><tr className="text-xs text-muted-foreground"><th className="w-14"><span className="sr-only">Team</span></th>{Array.from({ length: periods }, (_, i) => <th key={i} scope="col" className="w-11 pb-1.5 font-medium">{periodName(i + 1).replace("Q", "")}</th>)}<th scope="col" className="w-14 pb-1.5 font-medium">T</th></tr></thead>
          <tbody>{[g.away, g.home].map((t) => <tr key={t.abbreviation} className="border-t border-white/[0.06] text-center text-white/75"><th scope="row" className="py-1.5 text-left font-sans font-black text-white">{t.abbreviation}</th>{Array.from({ length: periods }, (_, i) => <td key={i}>{t.quarters[i] ?? "—"}</td>)}<td className="font-black text-white">{t.score}</td></tr>)}</tbody></table>
      )}
      {facts.length > 0 && <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">{facts.join(" · ")}</p>}
    </header>
  );
}

// ── Pronóstico ─────────────────────────────────────────────────────────────────
/** Lo último que se dijo de un partido: con detalle si es de estos días, solo los números si está lejos o ya se jugó. */
type Said = Outlook & { detail: Forecast | null; played: PlayedForecast | null };
const forecastOf = (file: ForecastFile | undefined, id: string): Said | null => {
  const played = file?.played.find((p) => p.id === id) ?? null, detail = file?.next.find((p) => p.id === id) ?? null, o = played ?? detail ?? file?.later.get(id);
  return o ? { prob: o.prob, margin: o.margin, total: o.total, played, detail: played ? null : detail } : null;
};

function GameForecast({ game: g, file, hidden }: { game: any; file: ForecastFile; hidden: boolean }) {
  const f = forecastOf(file, g.gameId)!, d = f.detail, home = g.home.abbreviation, away = g.away.abbreviation, o = g.odds, played = f.played, { timeZone } = useSettings(), [choice, setChoice] = useState<Choice>({});
  const line = o && o.spread !== null ? { margin: -o.spread, total: o.total } : null, note = d ? <>{d.frozen ? "Closed at tip-off" : "It changes if the injury report does"}. Last calculated {formatDateTime(d.computed, timeZone)}.</> : played ? (played.live ? "Published before tip-off." : "Computed after the game, using only what was known before it.") : "An early look. The full forecast, with the injury report, opens three days before the game.";
  return (
    <div className="space-y-6">
      <Panel title={played ? "What we said" : "Our forecast"} note={note} actions={<Link to={`/nba/predictions?tab=${played ? "past" : "method"}`} className="text-sm font-bold text-cyan-400 hover:underline">{played ? "Past days" : "How it works"}</Link>}>
        <div className="space-y-6"><WinBar prob={f.prob} home={home} away={away} /><Numbers forecast={f} line={line} provider={o?.provider} home={home} away={away} />{played && !hidden && <Verdict played={played} home={home} away={away} />}</div>
      </Panel>
      {d && file.players && <ProjectedBox forecast={d} file={file} choice={choice} home={home} away={away} />}
      {played && !hidden && file.players && <PlayedBox game={g} file={file} />}
      {d && <Panel title="Why" note="Points each reason adds to the expected margin."><Reasons forecast={d} home={home} away={away} /></Panel>}
      {d && !d.frozen && <Lab forecast={d} model={file.model} home={home} away={away} choice={choice} onChoice={setChoice} />}
    </div>
  );
}

const TeamTabs = ({ home, away, value, onChange }: { home: string; away: string; value: "home" | "away"; onChange: (t: "home" | "away") => void }) => <Tabs small label="Team" value={value} onChange={onChange} items={[{ id: "away", label: away }, { id: "home", label: home }]} />;
/** Acta prevista. Cambia con los interruptores del laboratorio. */
function ProjectedBox({ forecast: d, file, choice, home, away }: { forecast: Forecast; file: ForecastFile; choice: Choice; home: string; away: string }) {
  const [team, setTeam] = useState<"home" | "away">("away"), changed = Object.keys(choice).length > 0, box = useMemo(() => projectedBox(d, { sdProb: file.model.sdProb, relief: file.players!.relief }, choice), [d, file, choice]), lines = !changed && [...d.home, ...d.away].some((p) => Object.keys(p.lines).length > 0);
  return (
    <Panel title={changed ? "Projected box score, with your changes" : "Projected box score"} actions={<TeamTabs home={home} away={away} value={team} onChange={setTeam} />}
      note={<>What to expect from each player who takes the court. The points add up to the projected score. Tap a player to see every possible outcome.{lines && <> Small numbers are the {file.bookmaker} lines.</>}</>}>
      <ProjectedTeam key={team} rows={box[team]} model={file.players!} lines={lines} house={file.bookmaker} label={`Projected box score of ${team === "home" ? home : away}`} />
    </Panel>
  );
}
/** Lo que se dijo de cada jugador, junto a lo que hizo. */
function PlayedBox({ game: g, file }: { game: any; file: ForecastFile }) {
  const [team, setTeam] = useState<"home" | "away">("away"), { data } = usePlayedLines(g.gameId, nbaDay(g.startTime)), rows = data?.rows, names = useMemo(() => new Map<string, string>([...g.home.players, ...g.away.players].map((p: any) => [p.id, p.name])), [g]);
  if (!rows?.some((r) => r.real)) return null;
  const [hits, all] = insideRange(rows, file.players!), side = g[team].abbreviation;
  return (
    <Panel title="Player by player" actions={<TeamTabs home={g.home.abbreviation} away={g.away.abbreviation} value={team} onChange={setTeam} />}
      note={<>Big numbers, what happened; small ones, what we expected{data!.live ? " before tip-off" : ", computed afterwards with only what was known that day"}. {hits} of the {all} points, rebounds and assists figures landed inside our 8-in-10 range. Tap a player to see how likely that night was.</>}>
      <PlayedTeam key={team} rows={rows.filter((r) => r.home === (team === "home"))} name={(id) => names.get(id) ?? "Unknown player"} model={file.players!} house={file.bookmaker} label={`Expected and actual numbers of ${side}`} />
    </Panel>
  );
}
function Verdict({ played: p, home, away }: { played: PlayedForecast; home: string; away: string }) {
  const winner = p.realMargin > 0 ? "home" : "away", team = (s: string) => (s === "home" ? home : away), row = (who: string, q: { prob: number; margin: number; total: number }) => { const f = favorite(q), ok = f.side === winner; return <li key={who} className="flex items-start gap-2.5">{ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="Right" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-label="Wrong" />}<span><strong className="text-white">{who}</strong> had {team(f.side)} winning ({chance(f.prob)}) and missed the margin by {Math.abs(q.margin - p.realMargin).toFixed(1)} points and the total by {Math.abs(q.total - p.realTotal).toFixed(1)}.</span></li>; };
  return <div className="rounded-2xl border border-white/[0.06] bg-black/30 p-4 text-sm leading-relaxed text-white/80"><p className="mb-2">It ended <strong className="font-mono text-white">{spreadText(p.realMargin, home, away).replace("−", "by ")}</strong>, with <strong className="font-mono text-white">{p.realTotal}</strong> points.</p><ul className="space-y-1.5">{row("We", p)}{p.line && row("The closing line", p.line)}</ul></div>;
}

// ── Evolución ──────────────────────────────────────────────────────────────────
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
function Flow({ game: g }: { game: any }) {
  const f = gameFlow(g.plays), A = g.away.abbreviation, H = g.home.abbreviation;
  const facts: [string, ReactNode][] = [["Lead changes", f.changes], ["Times tied", f.ties], [`Largest lead ${A}`, f.topAway || "—"], [`Largest lead ${H}`, f.topHome || "—"], ["Best run", f.run.points ? `${f.run.points}-0 ${f.run.side === "home" ? H : A}` : "—"], [`Time ahead ${A}`, minutes(f.seconds.away)], [`Time ahead ${H}`, minutes(f.seconds.home)]];
  return (
    <div className="space-y-6">
      <Panel title="How the game went" note="Point by point, from tip-off."><MomentumChart plays={g.plays} home={H} away={A} homeColor={SERIES[0]} awayColor={SERIES[1]} />
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-white/[0.06] pt-5 sm:grid-cols-4 lg:grid-cols-7">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 font-mono text-lg font-black text-white">{v}</dd></div>)}</dl></Panel>
      <Panel title="Play by play"><PlayByPlay plays={g.plays} home={H} away={A} /></Panel>
    </div>
  );
}

// ── Tiros ──────────────────────────────────────────────────────────────────────
function Shots({ game: g }: { game: any }) {
  const [side, setSide] = useState<"away" | "home">("away"), [who, setWho] = useState(""), { data, isError } = useShots("team", g.home.abbreviation), t = g[side];
  const mine = g.plays.filter((p: any) => p.shot && p.team === side), takers = t.players.map((p: any) => ({ ...p, n: mine.filter((s: any) => s.espnId === p.espnId).length })).filter((p: any) => p.n).sort((a: any, b: any) => b.n - a.n);
  const shots = mine.filter((p: any) => !who || p.espnId === who).map((p: any) => p.shot);
  if (isError) return <EmptyState title="The shot chart could not be loaded"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  return (
    <Panel title="Shot chart" note="Every field goal attempt of the game. The league column is this season's average from each zone." actions={<div className="flex flex-wrap gap-3">
      <Tabs small label="Team" value={side} onChange={(v) => { setSide(v); setWho(""); }} items={[{ id: "away", label: g.away.abbreviation }, { id: "home", label: g.home.abbreviation }]} />
      <label className="rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm font-bold text-white"><span className="sr-only">Player</span><select value={who} onChange={(e) => setWho(e.target.value)} className="max-w-[180px] cursor-pointer bg-transparent outline-none"><option value="" className="bg-[#030712]">Whole team</option>{takers.map((p: any) => <option key={p.espnId} value={p.espnId} className="bg-[#030712]">{p.name} ({p.n})</option>)}</select></label>
    </div>}>
      {data ? <ShotChart key={`${side}-${who}`} shots={shots} league={data.league} start="shots" who={who ? takers.find((p: any) => p.espnId === who)?.name : t.name} empty="No field goal attempts yet." /> : <p className="py-16 text-center text-sm text-muted-foreground">Loading shots...</p>}
    </Panel>
  );
}

// ── Antes del partido ──────────────────────────────────────────────────────────
type Get = (t: NBATeam) => Num;
/** Lo que un equipo hace en ataque frente a lo que el otro concede: rótulo, ataque, si conviene bajo, defensa, si conviene bajo, unidad y explicación. */
const DUELS: [string, Get, boolean, Get, boolean, string, string][] = [
  ["Points per 100 possessions", (t) => t.offRtg, false, (t) => t.defRtg, true, "", "Scored by the attack; allowed by the defense"],
  ["Shooting (eFG%)", (t) => t.efgPct, false, (t) => t.opp.oppEfgPct, true, "%", "Field goal percentage with threes counting for their extra point"],
  ["Three-point %", (t) => t.threePct, false, (t) => t.opp.opp3ptPct, true, "%", "Made by the attack; allowed by the defense"],
  ["Points in the paint", (t) => t.ptsPaint, false, (t) => t.opp.oppPtsPaint, true, "", "Per game"],
  ["Turnovers", (t) => t.tov, true, (t) => t.opp.oppTov, false, "", "Per game: committed by the attack; forced by the defense"],
  ["Offensive rebounds", (t) => t.orebPct, false, (t) => (t.drebPct === null || t.drebPct === undefined ? null : 100 - t.drebPct), true, "%", "Share of missed shots the attack recovers"],
  ["Free throw rate", (t) => t.ftaRate, false, (t) => t.opp.oppFtaRate, true, "", "Free throws attempted per 100 shots"],
];
const rank = (teams: NBATeam[], get: Get, low: boolean, id: string) => { const l = teams.filter((t) => get(t) !== null && get(t) !== undefined).sort((a, b) => (low ? get(a)! - get(b)! : get(b)! - get(a)!)), i = l.findIndex((t) => t.id === id); return i < 0 ? null : i + 1; };
/** Las cuotas llevan dentro la ganancia de la casa: se reparte para que las dos opciones sumen 100. */
const implied = (home: Num, away: Num) => { if (!home || !away) return null; const p = (m: number) => (m < 0 ? -m / (100 - m) : 100 / (100 + m)); return (100 * p(home)) / (p(home) + p(away)); };

function Matchup({ game: g, hidden }: { game: any; hidden: boolean }) {
  const { data } = useLeague(g.season ?? undefined), { data: calendar } = useCalendar(), { data: table } = useStandings(), current = g.season === currentSeason(), pending = g.status === "upcoming" || g.status === "live";
  const sides = [g.away, g.home], teams = data?.teams ?? [], [A, H] = sides.map((s) => teams.find((t) => t.abbreviation === s.abbreviation)), hurt = sides.some((s) => s.injuries.length);
  return (
    <div className="space-y-6">
      {g.odds && <Market game={g} hidden={hidden} />}
      {A && H && <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">{([[A, H], [H, A]] as const).map(([att, def]) => <Duel key={att.id} attack={att} defense={def} teams={teams} />)}</div>}
      {A && H && <Tape away={A} home={H} teams={teams} rows={current ? table?.rows : undefined} note={g.status !== "final" ? undefined : current ? "As they stand today, not on the day of the game." : `Final numbers of ${g.season}.`} />}
      {current && calendar && <Form game={g} calendar={calendar} hidden={hidden} />}
      {current && pending && <Panel title="Injury report" note="As reported by ESPN.">{hurt ? <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">{sides.map((s) => <Injuries key={s.abbreviation} team={s} />)}</div> : <p className="text-sm text-muted-foreground">No injuries reported for either team.</p>}</Panel>}
      {data && A && H && <SeasonLeaders away={A} home={H} players={data.players} season={data.season} />}
      {!data && <PageLoader label="Comparing the teams..." />}
    </div>
  );
}

function Market({ game: g, hidden }: { game: any; hidden: boolean }) {
  const o = g.odds, A = g.away.abbreviation, H = g.home.abbreviation, home = implied(o.homeMoneyline, o.awayMoneyline), final = g.status === "final" && !hidden, margin = g.home.score - g.away.score, total = g.home.score + g.away.score;
  const favorite = o.spread === null ? null : o.spread === 0 ? "Even" : o.spread < 0 ? `${H} ${o.spread}` : `${A} −${o.spread}`, cover = margin + o.spread, facts: [string, string, string?][] = [];
  if (favorite) facts.push(["Point spread", favorite.replace("-", "−"), !final ? undefined : cover === 0 ? "Push" : `${cover > 0 ? H : A} covered`]);
  if (o.total) facts.push(["Total points", String(o.total), !final ? undefined : total === o.total ? "Push" : `${total > o.total ? "Over" : "Under"}, with ${total}`]);
  if (o.homeMoneyline && o.awayMoneyline) facts.push(["Moneyline", `${A} ${o.awayMoneyline > 0 ? "+" : "−"}${Math.abs(o.awayMoneyline)} · ${H} ${o.homeMoneyline > 0 ? "+" : "−"}${Math.abs(o.homeMoneyline)}`]);
  return (
    <Panel title="What the market says" note={`${g.status === "upcoming" ? "Current" : "Last"} line at ${o.provider}.${home !== null ? " The bar is the chance those odds imply, without the bookmaker's margin." : ""}`}>
      {home !== null && <div className="mb-6"><div className="mb-2 flex justify-between text-sm font-black text-white"><span>{A} {Math.round(100 - home)}%</span><span>{H} {Math.round(home)}%</span></div><div className="flex h-3 gap-0.5 overflow-hidden rounded-full"><span style={{ width: `${100 - home}%`, backgroundColor: SERIES[1] }} /><span className="flex-1" style={{ backgroundColor: SERIES[0] }} /></div></div>}
      <dl className="flex flex-wrap gap-x-12 gap-y-4">{facts.map(([k, v, extra]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 font-mono text-lg font-black text-white">{v}</dd>{extra && <dd className="text-xs font-bold text-cyan-300">{extra}</dd>}</div>)}</dl>
    </Panel>
  );
}

const Side = ({ value, unit, n, of, better, right }: { value: Num; unit: string; n: number | null; of: number; better: boolean; right?: boolean }) => (
  <td className={cn("whitespace-nowrap py-2.5", right && "text-right")}><span className={cn("font-mono text-base font-black", better ? "text-white" : "text-white/55")}>{fmt(value)}{value === null || value === undefined ? "" : unit}</span>{n && <span className={cn("block text-xs font-bold", n <= 5 ? "text-emerald-400" : n > of - 5 ? "text-rose-400" : "text-muted-foreground")}>{place(n)}</span>}</td>
);

function Duel({ attack, defense, teams }: { attack: NBATeam; defense: NBATeam; teams: NBATeam[] }) {
  const rows = DUELS.filter(([, off, , def]) => off(attack) !== null && off(attack) !== undefined && def(defense) !== null && def(defense) !== undefined);
  return (
    <Panel title={`When ${attack.abbreviation} has the ball`} note={`Its attack against the ${defense.abbreviation} defense, with the league rank of each.`}>
      <table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-1/4 pb-2 text-left font-medium"><span className="flex items-center gap-2"><TeamLogo team={attack.abbreviation} />Attack</span></th><th><span className="sr-only">Statistic</span></th><th className="w-1/4 pb-2 font-medium"><span className="flex items-center justify-end gap-2">Defense<TeamLogo team={defense.abbreviation} /></span></th></tr></thead>
        <tbody>{rows.map(([label, off, offLow, def, defLow, unit, about]) => { const a = rank(teams, off, offLow, attack.id), d = rank(teams, def, defLow, defense.id); return (
          <tr key={label} className="border-b border-white/[0.05] last:border-0"><Side value={off(attack)} unit={unit} n={a} of={teams.length} better={!!a && !!d && a <= d} /><th scope="row" title={about} className="px-1 text-center text-xs font-normal text-muted-foreground">{label}</th><Side right value={def(defense)} unit={unit} n={d} of={teams.length} better={!!a && !!d && d <= a} /></tr>
        ); })}</tbody></table>
    </Panel>
  );
}

function Tape({ away, home, teams, rows, note }: { away: NBATeam; home: NBATeam; teams: NBATeam[]; rows?: any[]; note?: string }) {
  const live = (t: NBATeam) => rows?.find((r) => r.id === t.id), a = live(away), h = live(home), r = (t: NBATeam, get: Get) => { const n = rank(teams, get, false, t.id); return n ? place(n) : null; };
  const list: [string, ReactNode, ReactNode, string?][] = ([
    ["Record", a ? `${a.wins}-${a.losses}` : `${away.wins}-${away.losses}`, h ? `${h.wins}-${h.losses}` : `${home.wins}-${home.losses}`],
    ["Away and home", a && `${a.road} away`, h && `${h.home} at home`], ["Last 10", a?.l10, h?.l10], ["Streak", a?.streak, h?.streak],
    ["Adjusted net rating", `${fmt(away.adjNet, 1, true)} (${r(away, (t) => t.adjNet)})`, `${fmt(home.adjNet, 1, true)} (${r(home, (t) => t.adjNet)})`, "Points better than an average team per 100 possessions, corrected for the rivals faced"],
    ["Team rating", away.rating.ovr, home.rating.ovr], ["Pace", `${fmt(away.pace)} (${r(away, (t) => t.pace)})`, `${fmt(home.pace)} (${r(home, (t) => t.pace)})`, "Possessions per 48 minutes"],
  ] as [string, ReactNode, ReactNode, string?][]).filter(([, x, y]) => x && y);
  return (
    <Panel title="Tale of the tape" note={note} actions={<Link to={`/nba/compare-teams?t1=${away.abbreviation}&t2=${home.abbreviation}`} className="text-sm font-bold text-cyan-400 hover:underline">Full comparison</Link>}>
      <table className="w-full text-sm"><tbody>{list.map(([label, x, y, about]) => <tr key={label} className="border-b border-white/[0.05] last:border-0"><td className="w-1/3 py-2.5 font-mono font-bold text-white">{x}</td><th scope="row" title={about} className="text-center text-xs font-normal text-muted-foreground">{label}</th><td className="w-1/3 py-2.5 text-right font-mono font-bold text-white">{y}</td></tr>)}</tbody></table>
    </Panel>
  );
}

/** Cómo llegan: descanso y últimos partidos de cada uno antes de este, y lo que ya han jugado entre ellos esta temporada. */
function Form({ game: g, calendar, hidden }: { game: any; calendar: Game[]; hidden: boolean }) {
  const { settings } = useSettings(), day = nbaDay(g.startTime), results = !settings.hideResults;
  const before = (abbr: string) => calendar.filter((x) => x.estado === "final" && x.id !== g.gameId && x.inicio < g.startTime && (x.local === abbr || x.visitante === abbr)).slice(-5).reverse();
  const rest = (last?: Game) => { if (!last) return "First game of the season"; const n = Math.round((Date.parse(day) - Date.parse(nbaDay(last.inicio))) / 86400_000) - 1; return n <= 0 ? "Second night in a row" : `${n} day${n === 1 ? "" : "s"} of rest`; };
  const series = g.series.filter((s: any) => s.gameId !== g.gameId || (g.status === "final" && !hidden));
  return (
    <Panel title="How they arrive">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">{[g.away, g.home].map((t) => { const l = before(t.abbreviation); return (
        <div key={t.abbreviation}><p className="mb-3 flex items-center gap-3"><TeamLogo team={t.abbreviation} /><strong className="text-white">{t.abbreviation}</strong><span className={cn("text-sm", /Second/.test(rest(l[0])) ? "font-bold text-amber-300" : "text-muted-foreground")}>{rest(l[0])}</span></p>
          {results ? <ul>{l.map((x) => { const h = x.local === t.abbreviation, mine = h ? x.ptsL! : x.ptsV!, theirs = h ? x.ptsV! : x.ptsL!, won = mine > theirs; return <li key={x.id}><Link to={`/nba/games/${x.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-white/[0.05]"><span className={cn("w-4 font-black", won ? "text-emerald-400" : "text-rose-400")}>{won ? "W" : "L"}</span><span className="w-14 text-muted-foreground">{formatDay(nbaDay(x.inicio))}</span><span className="flex-1 text-white/85">{h ? "vs." : "@"} {h ? x.visitante : x.local}</span><span className="font-mono text-white/85">{mine}-{theirs}</span></Link></li>; })}</ul> : <p className="text-sm text-muted-foreground">Results are hidden in your settings.</p>}
        </div>
      ); })}</div>
      {results && series.length > 0 && <div className="mt-6 border-t border-white/[0.06] pt-5"><h3 className="mb-2 text-sm font-black text-white">Between them this season</h3><ul className="flex flex-wrap gap-2">{series.map((s: any) => <li key={s.gameId}><Link to={`/nba/games/${s.gameId}`} className="block rounded-xl border border-white/[0.08] px-3 py-2 text-sm text-white/85 transition-colors hover:bg-white/[0.05]"><span className="text-muted-foreground">{formatDay(nbaDay(s.date))}</span> {s.away} {s.final && <strong className="font-mono text-white">{s.awayScore}</strong>} @ {s.home} {s.final && <strong className="font-mono text-white">{s.homeScore}</strong>}</Link></li>)}</ul></div>}
    </Panel>
  );
}

const STATUS: Record<string, string> = { Out: "text-rose-400", Doubtful: "text-orange-400" };
const Injuries = ({ team: t }: { team: any }) => (
  <div><p className="mb-2 flex items-center gap-2 font-black text-white"><TeamLogo team={t.abbreviation} />{t.abbreviation}</p>
    {t.injuries.length ? <ul>{t.injuries.map((i: any) => <li key={i.name} className="flex items-baseline justify-between gap-3 border-b border-white/[0.05] py-2 text-sm last:border-0"><span className="min-w-0">{i.id ? <Link to={playerUrl(i.id)} className="font-bold text-white hover:text-cyan-300">{i.name}</Link> : <span className="font-bold text-white">{i.name}</span>}{i.type && <span className="text-muted-foreground"> · {i.type}</span>}</span><span className={cn("shrink-0 text-xs font-bold", STATUS[i.status] ?? "text-amber-300")}>{i.status}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Nobody listed.</p>}
  </div>
);

const LEADERS = ["ppg", "rpg", "apg", "spg", "bpg", "bpm"];
function SeasonLeaders({ away, home, players, season }: { away: NBATeam; home: NBATeam; players: NBAPlayer[]; season: string }) {
  const best = (t: NBATeam, k: string) => rankPlayers(players.filter((p) => (season === currentSeason() ? p.teamId === t.abbreviation : p.teams.includes(t.abbreviation))), P[k])[0];
  const one = (r: ReturnType<typeof best> | undefined, k: string, right?: boolean) => r ? <Link to={playerUrl(r.item.id, season)} className={cn("group flex min-w-0 items-center gap-2.5", right && "flex-row-reverse text-right")}><PlayerFace player={r.item} /><span className="min-w-0"><span className="block truncate text-sm font-bold text-white group-hover:text-cyan-300">{r.item.name}</span><span className="font-mono text-sm font-black" style={{ color: P[k].color }}>{showMetric(P[k], r.value)}</span></span></Link> : <span className={cn("text-sm text-muted-foreground", right && "text-right")}>—</span>;
  return (
    <Panel title="Season leaders" note={`Best of each team in ${season}, among players who meet the league minimums.`}>
      <ul>{LEADERS.map((k) => <li key={k} className="grid grid-cols-[1fr_72px_1fr] items-center gap-2 border-b border-white/[0.05] py-2.5 last:border-0 sm:grid-cols-[1fr_130px_1fr]">{one(best(away, k), k)}<span title={P[k].about} className="text-center text-xs text-muted-foreground">{P[k].label}</span>{one(best(home, k), k, true)}</li>)}</ul>
    </Panel>
  );
}
