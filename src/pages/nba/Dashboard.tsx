import { Fragment, useRef, useState } from "react";
import { Activity, CalendarDays, ChevronLeft, ChevronRight, Info, MoveUpRight, Trophy } from "lucide-react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { DataError, Leaderboard, PlayerFace, playerUrl, TeamLogo } from "@/components/nba/common";
import { PageLoader } from "@/components/shared/States";
import { useAwards, useGames, useLeague } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatTime } from "@/lib/dates";
import { nbaService, PLAYER_METRICS, showMetric, TEAM_METRICS, type AwardRace, type NBAPlayer } from "@/services/sports/nbaService";

const TABS = [
  { id: "leaders", label: "League leaders", metrics: ["ppg", "apg", "rpg", "spg", "bpg", "fg3m"] },
  { id: "efficiency", label: "Efficiency", metrics: ["ts", "efg", "fgPct", "threePct", "ftPct", "rimPct"] },
  { id: "playmaking", label: "Floor generals", metrics: ["astPct", "astTo", "astPts36", "ast36", "usg", "unassisted"] },
  { id: "advanced", label: "Advanced impact", metrics: ["bpm", "per", "vorp", "si", "ws48", "netRtg"] },
  { id: "defense", label: "Defensive anchors", metrics: ["dbpm", "stocks36", "stlPct", "blkPct", "dws", "defRating"] },
  { id: "teams", label: "Teams", metrics: ["netRtg", "offRtg", "defRtg", "tsPct", "clutchNetRtg", "pace"] },
];

/** Partidos de hoy (hora de la costa este), en directo. */
function Ticker() {
  const { settings, timeZone } = useSettings(), { data: games, isError } = useGames(), track = useRef<HTMLDivElement>(null);
  const scroll = (x: number) => track.current?.scrollBy({ left: x, behavior: "smooth" });
  const arrow = "hidden md:flex shrink-0 self-center rounded-full border border-white/10 bg-white/[0.05] p-2 text-muted-foreground hover:text-cyan-400 transition-colors";
  return (
    <section aria-label="Today's games" className="flex h-[110px] items-stretch gap-2 overflow-hidden rounded-[2rem] border border-white/[0.06] bg-[#030712]/80 pr-3">
      <Link to="/nba/schedule" className="flex shrink-0 flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-cyan-600 to-cyan-400 px-5 md:px-8 text-xs font-black uppercase tracking-[0.15em] text-black hover:brightness-110 transition">
        <CalendarDays className="h-6 w-6" aria-hidden />Schedule
      </Link>
      {games?.length ? <>
        <button type="button" aria-label="Previous games" onClick={() => scroll(-400)} className={arrow}><ChevronLeft className="h-4 w-4" /></button>
        <div ref={track} className="flex flex-1 items-center gap-3 overflow-x-auto scrollbar-none">
          {games.map((g) => {
            const score = g.status !== "upcoming" && g.status !== "postponed" && !settings.hideResults;
            const side = (abbr: string, points: number | null, won: boolean) => (
              <span className="flex items-center gap-2"><TeamLogo team={abbr} className="h-8 w-8" /><span className="text-sm font-black text-white">{abbr}</span>{score && <span className={`ml-auto pl-3 font-mono text-base font-black ${won || g.status === "live" ? "text-white" : "text-white/60"}`}>{points}</span>}</span>
            );
            return (
              <Link key={g.gameId} to={`/nba/games/${g.gameId}`} className="flex shrink-0 items-center gap-4 rounded-2xl border border-white/[0.05] px-4 py-2 hover:bg-white/[0.05] transition-colors">
                <span className="space-y-1">{side(g.away, g.awayScore, g.awayScore > g.homeScore)}{side(g.home, g.homeScore, g.homeScore > g.awayScore)}</span>
                <span className={`w-20 text-center text-xs font-bold ${g.status === "live" ? "text-rose-400" : g.status === "upcoming" ? "text-cyan-400" : "text-muted-foreground"}`}>
                  {g.status === "upcoming" ? formatTime(g.startTime, timeZone) : settings.hideResults && g.status === "live" ? "Live" : g.quarter}
                </span>
              </Link>
            );
          })}
        </div>
        <button type="button" aria-label="More games" onClick={() => scroll(400)} className={arrow}><ChevronRight className="h-4 w-4" /></button>
      </> : <p className="self-center px-4 text-sm text-muted-foreground">{games ? "No NBA games today. The schedule has the next ones." : isError ? "Live scores are not responding right now." : "Loading today's games..."}</p>}
    </section>
  );
}

/** Carrera al MVP según la fórmula aprendida de las votaciones. */
function MvpRace({ race, players }: { race: AwardRace; players: NBAPlayer[] }) {
  const { lista, aciertos } = race.premios.MVP, byId = new Map(players.map((p) => [p.id, p]));
  const [first, ...rest] = lista.map((c) => ({ ...c, player: byId.get(c.id)! })).filter((c) => c.player).slice(0, 5);
  if (!first) return null;
  const p = first.player, [name, ...surname] = p.name.split(" ");
  const box = (label: string, value: string, color: string) => (
    <div className="min-w-[116px] rounded-2xl border border-white/[0.06] bg-[#030712]/80 p-4"><p className="mb-1 text-xs font-bold text-muted-foreground">{label}</p><p className="font-mono text-2xl md:text-3xl font-black" style={{ color }}>{value}</p></div>
  );
  return (
    <section aria-label="MVP race" className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="relative overflow-hidden rounded-[2.5rem] border border-white/[0.06] bg-[#050914]/90 xl:col-span-8">
        <div aria-hidden className="absolute -left-20 -top-20 h-[500px] w-[500px] rounded-full bg-gradient-to-br from-cyan-500/20 via-purple-500/10 to-transparent blur-[100px]" />
        <img src={nbaService.getImageUrl(p.id, true)} alt="" className="pointer-events-none absolute bottom-0 right-0 hidden h-[88%] w-auto max-w-[60%] object-contain object-bottom md:block" />
        <div className="relative z-10 p-7 md:w-[62%] md:p-10">
          <p className="mb-5 text-xs font-black uppercase tracking-[0.25em] text-cyan-400">MVP race · favorite</p>
          <h1 className="text-[clamp(2.25rem,10.5vw,3.75rem)] font-black uppercase italic leading-[0.9] tracking-tighter text-white">
            <Link to={playerUrl(p.id)} className="hover:text-cyan-100 transition-colors">{name}<br /><span className="bg-gradient-to-br from-cyan-400 to-emerald-400 bg-clip-text pr-2 text-transparent">{surname.join(" ")}</span></Link>
          </h1>
          <p className="mt-4 text-sm font-bold text-muted-foreground">{[p.teamId, p.age && `${p.age} years old`, p.position].filter(Boolean).join(" · ")}</p>
          <div className="mt-7 grid w-fit grid-cols-2 gap-3">
            {box("MVP chance", `${Math.round(first.prob!)}%`, "#34d399")}
            {(["bpm", "ppg", "ts"] as const).map((k) => <Fragment key={k}>{box(PLAYER_METRICS[k].short, showMetric(PLAYER_METRICS[k], PLAYER_METRICS[k].get(p)), PLAYER_METRICS[k].color)}</Fragment>)}
          </div>
          {aciertos && <p className="mt-6 flex max-w-xs gap-2 text-xs leading-relaxed text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />Our estimate, not an official ladder. The formula learned from {aciertos.temporadas} seasons of real votes; at this point of those seasons its favorite went on to win {aciertos.favorito} times.</p>}
        </div>
      </motion.div>

      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1 }} className="flex flex-col rounded-[2.5rem] border border-white/[0.06] bg-[#050914]/80 p-6 xl:col-span-4">
        <h2 className="mb-4 flex items-center gap-3 text-sm font-black uppercase tracking-[0.15em] text-white/80"><Trophy className="h-4 w-4 text-rose-400" aria-hidden />MVP chasers</h2>
        <ol className="flex flex-1 flex-col justify-center gap-2">
          {rest.map(({ player, prob }, i) => (
            <li key={player.id}>
              <Link to={playerUrl(player.id)} className="flex items-center gap-4 rounded-2xl border border-white/[0.05] bg-white/[0.02] p-3 hover:border-rose-500/30 hover:bg-white/[0.05] transition-colors">
                <span className="w-6 text-right font-mono text-lg font-black text-white/40">{i + 2}</span>
                <PlayerFace player={player} className="h-11 w-11" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-white">{player.name}</span><span className="block text-xs text-muted-foreground">{player.teamId} · {showMetric(PLAYER_METRICS.bpm, player.adv.bpm)} BPM</span></span>
                <span className="font-mono text-base font-black text-rose-400">{prob! < 1 ? "<1" : Math.round(prob!)}%</span>
              </Link>
            </li>
          ))}
        </ol>
        <Link to="/nba/awards" className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-white/[0.06] py-3 text-sm font-bold text-muted-foreground hover:border-cyan-400/30 hover:text-cyan-400 transition-colors">All award races <MoveUpRight className="h-4 w-4" aria-hidden /></Link>
      </motion.div>
    </section>
  );
}

export default function NBADashboard() {
  const { data, isError } = useLeague(), { data: race } = useAwards(), [active, setActive] = useState(TABS[0].id);
  if (isError) return <DataError />;
  if (!data) return <PageLoader />;
  const { players, teams } = data, tab = TABS.find((t) => t.id === active)!, isTeam = tab.id === "teams";
  return (
    <div className="mx-auto max-w-[1600px] space-y-8 pb-12">
      <Ticker />
      {race && <MvpRace race={race} players={players} />}

      <section>
        <div className="mb-6 flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <h2 className="flex items-center gap-3 text-2xl md:text-3xl font-black uppercase tracking-tighter text-white"><Activity className="h-7 w-7 text-cyan-400" aria-hidden />Stat leaders</h2>
          <div role="tablist" className="flex flex-wrap gap-1 rounded-2xl border border-white/[0.06] bg-[#030712]/80 p-1.5">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={t.id === active} onClick={() => setActive(t.id)} className={`rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${t.id === active ? "bg-white/[0.1] text-white" : "text-muted-foreground hover:text-white"}`}>{t.label}</button>
            ))}
          </div>
        </div>
        <motion.div key={active} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tab.metrics.map((k) => <Leaderboard key={k} type={isTeam ? "team" : "player"} metric={isTeam ? TEAM_METRICS[k] : PLAYER_METRICS[k]} players={players} teams={teams} />)}
        </motion.div>
        <p className="mt-5 text-xs text-muted-foreground">{isTeam ? "Clutch: last five minutes with the score within five." : "Only players who meet the league minimums, adjusted to the games played so far. Each full list shows its own."}</p>
      </section>
    </div>
  );
}
