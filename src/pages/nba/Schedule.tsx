import { useMemo } from "react";
import { CalendarDays, CalendarX2, Check, ChevronLeft, ChevronRight, MapPin, Tv, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader, TeamLogo } from "@/components/nba/common";
import { WinBar } from "@/components/nba/forecast";
import { TopExpected } from "@/components/nba/topexpected";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useCalendar, useForecasts, useGames } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { addDays, formatDay, formatLongDay, formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { chance, currentSeason, favorite, getSeasonStatus, nbaDay, type ForecastFile, type Outlook } from "@/services/sports/nbaService";

const weekday = (day: string) => formatLongDay(day).slice(0, 3);
const button = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white transition-colors hover:bg-white/[0.06] disabled:opacity-30 disabled:hover:bg-transparent";

export default function NBASchedule() {
  const [params, setParams] = useSearchParams(), today = nbaDay(), asked = params.get("day") ?? "", day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const { data: games, isError } = useGames(day), { data: calendar } = useCalendar(), { data: forecasts } = useForecasts(), next = getSeasonStatus()?.proxima;
  /** Lo que se dijo de cada partido: jugado, de estos días o más adelante. */
  const said = useMemo(() => new Map<string, Outlook>(forecasts ? [...forecasts.later, ...forecasts.next.map((f) => [f.id, f] as const), ...forecasts.played.map((f) => [f.id, f] as const)] : []), [forecasts]);
  /** Partidos de cada día de la temporada, según el calendario oficial. */
  const perDay = useMemo(() => { const m = new Map<string, number>(); for (const g of calendar ?? []) if (g.estado !== "aplazado") { const d = nbaDay(g.inicio); m.set(d, (m.get(d) ?? 0) + 1); } return m; }, [calendar]);
  const days = useMemo(() => [...perDay.keys()].sort(), [perDay]), before = days.filter((d) => d < day).pop(), after = days.find((d) => d > day);
  const go = (d?: string) => d && setParams((p) => { if (d === nbaDay()) p.delete("day"); else p.set("day", d); return p; });
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader kicker={`${currentSeason()} season`} title="Schedule" actions={<>
        {day !== today && <button type="button" onClick={() => go(today)} className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]">Today</button>}
        <label className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm font-bold text-white focus-within:border-primary/50"><CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="sr-only">Pick a day</span>
          <input type="date" value={day} min={days[0]} max={days[days.length - 1]} onChange={(e) => go(e.target.value)} className="bg-transparent font-mono outline-none [color-scheme:dark]" /></label>
      </>}>Every game, live. The percentages are <Link to="/nba/predictions?tab=method" className="font-bold text-cyan-400 hover:underline">our own forecast</Link>. Days follow US Eastern time, like the league; tip-off times are in your time zone.</PageHeader>

      <nav aria-label="Days" className="flex items-center gap-2">
        <button type="button" aria-label="Previous day with games" disabled={!before} onClick={() => go(before)} className={button}><ChevronLeft className="h-5 w-5" /></button>
        <ol className="grid flex-1 grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {[-3, -2, -1, 0, 1, 2, 3].map((n) => { const d = addDays(day, n), count = perDay.get(d) ?? 0; return (
            <li key={d} className={cn(Math.abs(n) === 2 && "hidden sm:block", Math.abs(n) === 3 && "hidden lg:block")}>
              <button type="button" aria-current={n === 0 ? "date" : undefined} onClick={() => go(d)} className={cn("w-full rounded-2xl border px-2 py-3 text-center transition-colors", n === 0 ? "border-cyan-400/40 bg-cyan-400/10" : "border-white/[0.06] bg-[#050914]/80 hover:bg-white/[0.05]")}>
                <span className={cn("block text-xs font-bold", n === 0 ? "text-cyan-300" : "text-muted-foreground")}>{d === today ? "Today" : weekday(d)}</span><span className="block text-base font-black text-white sm:text-lg">{formatDay(d)}</span>
                <span className="block text-xs text-muted-foreground">{!calendar ? " " : count ? `${count} game${count === 1 ? "" : "s"}` : "No games"}</span>
              </button>
            </li>
          ); })}
        </ol>
        <button type="button" aria-label="Next day with games" disabled={!after} onClick={() => go(after)} className={button}><ChevronRight className="h-5 w-5" /></button>
      </nav>

      {isError ? <EmptyState title="The scores are not available right now"><p>ESPN is not answering. Try again in a moment.</p><RetryButton /></EmptyState>
        : !games ? <PageLoader label="Loading games..." />
        : games.length === 0 ? (
          <EmptyState icon={CalendarX2} title={`No NBA games on ${formatLongDay(day)}`}>
            {after ? <p>Next games: <button type="button" onClick={() => go(after)} className="font-bold text-cyan-400 hover:underline">{formatLongDay(after)}</button>.</p>
              : next?.inicio ? <p>The {next.temporada} season starts on {formatLongDay(next.inicio)}.</p> : before && <p>Last games: <button type="button" onClick={() => go(before)} className="font-bold text-cyan-400 hover:underline">{formatLongDay(before)}</button>.</p>}
          </EmptyState>
        ) : <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">{games.map((g) => <GameCard key={g.gameId} game={g} said={said.get(g.gameId)} file={forecasts} />)}</div>}
    </div>
  );
}

const CHIP: Record<string, string> = { live: "border-rose-500/40 bg-rose-500/10 text-rose-300", final: "border-white/10 bg-white/[0.04] text-white/80", upcoming: "border-cyan-400/30 bg-cyan-400/10 text-cyan-300", postponed: "border-amber-400/30 bg-amber-400/10 text-amber-300" };

/** Qué dijimos y, si ya terminó, si acertamos. */
function Said({ game: g, said }: { game: any; said: Outlook }) {
  const f = favorite(said), right = (f.side === "home") === g.homeScore > g.awayScore;
  return <p className="flex items-center gap-1.5 text-xs text-muted-foreground">{g.status === "final" && (right ? <Check className="h-4 w-4 text-emerald-400" aria-label="Right" /> : <X className="h-4 w-4 text-rose-400" aria-label="Wrong" />)}Our pick: <strong className="text-white">{g[f.side]} {chance(f.prob)}</strong></p>;
}

function GameCard({ game: g, said, file }: { game: any; said?: Outlook; file?: ForecastFile }) {
  const detail = g.status === "upcoming" ? file?.next.find((f) => f.id === g.gameId) : undefined, { settings, timeZone } = useSettings(), started = g.status === "live" || g.status === "final", open = started && !settings.hideResults;
  const label = g.status === "upcoming" ? formatTime(g.startTime, timeZone) : g.status === "postponed" ? "Postponed" : g.status === "live" ? (open ? g.quarter : "Live") : open ? g.quarter.replace("FINAL", "Final") : "Final";
  const side = (k: "away" | "home") => {
    const won = g[`${k}Score`] > g[k === "home" ? "awayScore" : "homeScore"], best = open ? g[`${k}Best`] : null;
    return (
      <div className="flex items-center gap-3">
        <TeamLogo team={g[k]} className="h-10 w-10" />
        <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><strong className="text-lg font-black text-white">{g[k]}</strong><span className="font-mono text-xs text-muted-foreground">{g[`${k}Record`]}</span></span>
          {best && <span className="block truncate text-xs text-muted-foreground" title={`${best.name}: ${best.line}`}>{best.name.split(" ").slice(1).join(" ") || best.name} {best.line}</span>}</span>
        {open && <span className={cn("font-mono text-2xl font-black", won || g.status === "live" ? "text-white" : "text-white/50")}>{g[`${k}Score`]}</span>}
      </div>
    );
  };
  return (
    <Link to={`/nba/games/${g.gameId}`} aria-label={`${g.awayName} at ${g.homeName}`} className="flex flex-col gap-4 rounded-[1.75rem] border border-white/[0.06] bg-[#050914]/80 p-5 transition-colors hover:border-cyan-400/30 hover:bg-white/[0.03]">
      <div className="flex items-center justify-between gap-3">
        <span className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs font-bold", CHIP[g.status])}>{g.status === "live" && <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />}{label}</span>
        {g.tv && <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><Tv className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{g.tv}</span></span>}
      </div>
      <div className="space-y-3">{side("away")}{side("home")}</div>
      {said && g.status === "upcoming" && <div title="Our forecast"><WinBar small prob={said.prob} home={g.home} away={g.away} /></div>}
      {detail && <TopExpected forecast={detail} file={file!} home={g.home} away={g.away} count={2} />}
      {said && open && <Said game={g} said={said} />}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{[g.arena, g.city].filter(Boolean).join(", ") || "Arena to be announced"}</span></span>
        {g.status === "upcoming" && g.odds?.detail && <span className="shrink-0 font-mono text-white/80" title={`${g.odds.provider}: point spread and total points`}>{g.odds.detail}{g.odds.total ? ` · ${g.odds.total}` : ""}</span>}
      </div>
      {g.note && <p className="-mt-2 text-xs font-bold text-amber-300/90">{g.note}</p>}
    </Link>
  );
}
