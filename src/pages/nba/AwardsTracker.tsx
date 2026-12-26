import { useState } from "react";
import { Crown, Info, Shield, Star, Target, TrendingUp, Trophy, Users, Zap, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { SERIES, TrendLines } from "@/components/nba/charts";
import { DataError, PageHeader, PlayerFace, playerUrl, TeamLogo, teamUrl } from "@/components/nba/common";
import { PageLoader } from "@/components/shared/States";
import { useAwards, useLeague } from "@/hooks/useNba";
import { formatDay } from "@/lib/dates";
import { currentSeason, fmt, nbaService, PLAYER_METRICS as M, showMetric, type AwardKey, type AwardRace, type NBAPlayer, type NBATeam } from "@/services/sports/nbaService";

type Tab = AwardKey | "COTY";
interface Award { id: Tab; label: string; name: string; icon: LucideIcon; /** En qué se fija la fórmula. */ how: string; stats?: string[] }
const AWARDS: Award[] = [
  { id: "MVP", label: "MVP", name: "Most Valuable Player", icon: Crown, how: "Team record, points, impact (BPM and minutes), rebounds, assists and games played.", stats: ["ppg", "rpg", "apg", "bpm"] },
  { id: "DPOY", label: "Defensive Player", name: "Defensive Player of the Year", icon: Shield, how: "Blocks, steals, defensive win shares, team record, games played, rebounds and defensive BPM.", stats: ["bpg", "spg", "dbpm", "rpg"] },
  { id: "6MOY", label: "Sixth Man", name: "Sixth Man of the Year", icon: Zap, how: "Points, team record, games played and BPM. Only players who start fewer than half of their games.", stats: ["ppg", "ts", "bpm", "mpg"] },
  { id: "ROY", label: "Rookie", name: "Rookie of the Year", icon: Star, how: "Points, games played, rebounds, assists and BPM. Only first-year players.", stats: ["ppg", "rpg", "apg", "bpm"] },
  { id: "MIP", label: "Most Improved", name: "Most Improved Player", icon: TrendingUp, how: "Rise in scoring from last season, BPM, games played, points and age. Former All-Stars are left out: none of the 29 winners since 1997 had been one.", stats: ["ppg", "bpm", "ts"] },
  { id: "CPOY", label: "Clutch Player", name: "Clutch Player of the Year", icon: Target, how: "The award has existed since 2022-23, too few votes to learn from. This is simply the list of top scorers in clutch time (last five minutes, score within five), with no odds.", stats: ["clutchPts", "clutchPpg", "clutchTs"] },
  { id: "COTY", label: "Coach", name: "Coach of the Year", icon: Users, how: "Team record and improvement on last season's record." },
];
const TEAMS: Award[] = [
  { id: "ALL-NBA", label: "All-NBA", name: "All-NBA Teams", icon: Trophy, how: "The 15 best scores in the MVP formula among players who can still reach 65 games." },
  { id: "ALL-DEFENSE", label: "All-Defense", name: "All-Defensive Teams", icon: Shield, how: "The 10 best scores in the Defensive Player formula among players who can still reach 65 games." },
  { id: "ALL-ROOKIE", label: "All-Rookie", name: "All-Rookie Teams", icon: Star, how: "The 10 best scores in the Rookie of the Year formula." },
];
const chance = (p: number) => (p < 1 ? "<1%" : p > 99 ? ">99%" : `${Math.round(p)}%`);

export default function NBAAwardsTracker() {
  const [params, setParams] = useSearchParams(), { data, isError } = useLeague(), { data: race, isError: noRace } = useAwards();
  if (isError || noRace) return <DataError />;
  if (!data || !race) return <PageLoader />;
  const all = [...AWARDS, ...TEAMS], award = all.find((a) => a.id === params.get("award")) ?? all[0];
  const tab = (a: Award) => (
    <button key={a.id} type="button" role="tab" aria-selected={a.id === award.id} onClick={() => setParams({ award: a.id }, { replace: true })} className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-bold transition-colors ${a.id === award.id ? "border-amber-500/30 bg-amber-500/10 text-amber-300" : "border-transparent text-muted-foreground hover:bg-white/[0.04] hover:text-white"}`}><a.icon className="h-4 w-4" aria-hidden />{a.label}</button>
  );
  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-12">
      <PageHeader kicker={`${currentSeason()} · ${Math.round(100 * race.parte)}% of the season played`} title="Awards" accent="Race">Who would win if voters behave as they did from {race.aprendidoDe.replace(" a ", " to ")}. These are our own estimates, not official ladders.</PageHeader>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_1fr]">
        <nav role="tablist" aria-label="Awards" className="flex gap-1 overflow-x-auto rounded-3xl border border-white/[0.06] bg-[#050914]/80 p-2 lg:sticky lg:top-24 lg:flex-col lg:self-start">
          {AWARDS.map(tab)}<span className="mx-2 my-1 hidden h-px bg-white/10 lg:block" />{TEAMS.map(tab)}
        </nav>
        <Race key={award.id} award={award} race={race} players={data.players} teams={data.teams} />
      </div>
    </div>
  );
}

/** Cuánto ha acertado la fórmula en temporadas que no había visto, con esta misma parte jugada. */
function trackRecord(award: Award, race: AwardRace) {
  const r = race.premios[award.id].aciertos;
  if (!r) return award.id === "ALL-ROOKIE" ? "Not tested against past teams yet." : null;
  if (r.dentro !== undefined) return `Tested on ${r.temporadas} past seasons it had not seen: at this point, ${Math.round((100 * r.dentro) / r.de!)}% of the players finally chosen were already on its list.`;
  return `Tested on ${r.temporadas} past seasons it had not seen: at this point its favorite ended up winning ${r.favorito} times, and one of its top three ${r.tres} times.`;
}

function Race({ award, race, players, teams }: { award: Award; race: AwardRace; players: NBAPlayer[]; teams: NBATeam[] }) {
  const [all, setAll] = useState(false), byId = new Map(players.map((p) => [p.id, p])), record = trackRecord(award, race);
  const out = race.fuera.filter((f) => f.premios.includes(award.id)).map((f) => ({ ...f, player: byId.get(f.id)! })).filter((f) => f.player);
  return (
    <div className="min-w-0 space-y-6">
      <section className="rounded-3xl border border-white/[0.06] bg-[#050914]/80 p-6">
        <h2 className="text-2xl font-black tracking-tight text-white">{award.name}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><strong className="text-white/90">What it looks at:</strong> {award.how}</p>
        {record && <p className="mt-2 flex gap-2 text-sm leading-relaxed text-muted-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden />{record}</p>}
      </section>

      {award.id === "COTY" ? <Coaches race={race} teams={teams} />
        : award.id.startsWith("ALL-") ? <Quintets award={award} race={race} byId={byId} />
        : <Candidates award={award} race={race} byId={byId} count={all ? 10 : 6} />}
      {!award.id.startsWith("ALL-") && award.id !== "COTY" && !all && <button type="button" onClick={() => setAll(true)} className="w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground hover:text-white transition-colors">Show the top 10</button>}

      <Trend award={award} race={race} byId={byId} />

      {out.length > 0 && <section className="rounded-3xl border border-rose-500/20 bg-rose-500/[0.05] p-6">
        <h3 className="text-base font-black text-white">Out because of the 65-game rule</h3>
        <p className="mt-1 text-sm text-muted-foreground">They would be candidates, but they have missed too many games to reach 65 (games of 20+ minutes, plus up to two of 15 to 20).</p>
        <ul className="mt-4 flex flex-wrap gap-3">{out.map(({ player, cuentan }) => <li key={player.id}><Link to={playerUrl(player.id)} className="flex items-center gap-3 rounded-2xl border border-white/10 px-3 py-2 hover:bg-white/[0.05]"><PlayerFace player={player} /><span><span className="block text-sm font-bold text-white">{player.name}</span><span className="block text-xs text-muted-foreground">{cuentan} games count so far</span></span></Link></li>)}</ul>
      </section>}
    </div>
  );
}

function Candidates({ award, race, byId, count }: { award: Award; race: AwardRace; byId: Map<string, NBAPlayer>; count: number }) {
  const list = race.premios[award.id as AwardKey].lista.map((c) => ({ ...c, player: byId.get(c.id)! })).filter((c) => c.player), [first, ...rest] = list.slice(0, count), top = first?.prob ?? 0;
  if (!first) return <p className="rounded-3xl border border-dashed border-white/10 py-16 text-center text-sm text-muted-foreground">No candidates yet: it is too early in the season.</p>;
  const line = (c: (typeof list)[number]) => [...award.stats!.map((k) => `${showMetric(M[k], M[k].get(c.player))} ${M[k].short}`), ...(c.antes !== undefined ? [`${fmt(c.antes)} PTS last season`] : [])];
  const margin = (c: (typeof list)[number]) => c.margen !== undefined && <span className={c.margen <= 5 ? "text-amber-300" : ""}>can miss {c.margen} more {c.margen === 1 ? "game" : "games"}</span>;
  return (
    <>
      <Link to={playerUrl(first.player.id)} className="group relative flex flex-col items-center gap-6 overflow-hidden rounded-[2rem] border border-amber-500/30 bg-gradient-to-br from-amber-500/15 to-[#0a0f18] p-7 sm:flex-row sm:p-8">
        <img src={nbaService.getImageUrl(first.player.id, true)} alt="" className="h-40 w-52 object-contain object-bottom" />
        <span className="min-w-0 flex-1 text-center sm:text-left">
          <span className="flex items-center justify-center gap-2 text-sm font-bold text-amber-400 sm:justify-start"><Crown className="h-4 w-4" aria-hidden />{first.prob === undefined ? "Leader" : "Favorite"}</span>
          <span className="mt-1 block text-3xl md:text-4xl font-black uppercase tracking-tight text-white group-hover:text-amber-100">{first.player.name}</span>
          <span className="mt-1 block text-sm text-muted-foreground">{first.player.teamId}{first.margen !== undefined && <> · {margin(first)}</>}</span>
          <span className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 font-mono text-sm font-bold text-white/90 sm:justify-start">{line(first).map((t) => <span key={t}>{t}</span>)}</span>
        </span>
        {first.prob !== undefined && <span className="text-center"><span className="block font-mono text-5xl font-black text-amber-300">{chance(first.prob)}</span><span className="text-xs text-muted-foreground">chance</span></span>}
      </Link>
      <ol className="space-y-2">
        {rest.map((c, i) => (
          <li key={c.id}><Link to={playerUrl(c.player.id)} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#050914]/80 px-3 py-3 hover:border-white/20 transition-colors sm:gap-4 sm:px-4">
            <span className="w-5 shrink-0 text-right font-mono text-sm font-black text-white/50 sm:w-6 sm:text-base">{i + 2}</span><PlayerFace player={c.player} className="h-12 w-12" />
            <span className="min-w-0 flex-1"><span className="block text-base font-bold leading-snug text-white">{c.player.name} <span className="text-xs font-bold text-muted-foreground">{c.player.teamId}</span></span><span className="block text-xs leading-relaxed text-muted-foreground">{line(c).join(" · ")}{c.margen !== undefined && <> · {margin(c)}</>}</span></span>
            {c.prob !== undefined && <span className="w-12 shrink-0 text-right sm:w-20"><span className="font-mono text-lg font-black text-white">{chance(c.prob)}</span><span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${Math.max(2, (100 * c.prob) / top)}%` }} /></span></span>}
          </Link></li>
        ))}
      </ol>
    </>
  );
}

function Coaches({ race, teams }: { race: AwardRace; teams: NBATeam[] }) {
  const byAbbr = new Map(teams.map((t) => [t.abbreviation, t])), top = race.premios.COTY.lista[0].prob;
  return (
    <ol className="space-y-2">
      {race.premios.COTY.lista.map((c, i) => { const t = byAbbr.get(c.equipo); return (
        <li key={c.equipo}><Link to={teamUrl(c.equipo)} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#050914]/80 px-3 py-3 hover:border-white/20 transition-colors sm:gap-4 sm:px-4">
          <span className="w-5 shrink-0 text-right font-mono text-sm font-black text-white/50 sm:w-6 sm:text-base">{i + 1}</span><TeamLogo team={c.equipo} className="h-11 w-11" />
          <span className="min-w-0 flex-1"><span className="block text-base font-bold leading-snug text-white">{c.entrenador ?? `${t?.name} coach`}</span><span className="block text-xs text-muted-foreground">{t?.name}{t && ` · ${t.wins}-${t.losses}`} · {fmt(c.pct)}% wins, {fmt(c.antes)}% last season</span></span>
          <span className="w-12 shrink-0 text-right sm:w-20"><span className="font-mono text-lg font-black text-white">{chance(c.prob)}</span><span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(100 * c.prob) / top}%` }} /></span></span>
        </Link></li>
      ); })}
    </ol>
  );
}

function Quintets({ award, race, byId }: { award: Award; race: AwardRace; byId: Map<string, NBAPlayer> }) {
  const list = race.premios[award.id as AwardKey].lista.map((c) => byId.get(c.id)).filter((p): p is NBAPlayer => !!p);
  return (
    <div className="space-y-8">
      {["First Team", "Second Team", "Third Team"].slice(0, Math.ceil(list.length / 5)).map((title, k) => (
        <section key={title}>
          <h3 className="mb-4 flex items-center gap-2 text-lg font-black text-white"><Trophy className="h-4 w-4 text-amber-400" aria-hidden />{title}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {list.slice(5 * k, 5 * k + 5).map((p) => (
              <Link key={p.id} to={playerUrl(p.id)} className="group overflow-hidden rounded-3xl border border-white/[0.06] bg-gradient-to-b from-white/[0.05] to-[#050914] hover:border-amber-500/40 transition-colors">
                <img src={p.imageUrl} alt="" loading="lazy" className="mx-auto mt-3 h-28 w-full object-contain object-bottom" />
                <span className="flex items-center gap-2 border-t border-white/[0.06] p-3"><TeamLogo team={p.teamId} className="h-6 w-6" /><span className="min-w-0"><span className="block truncate text-sm font-bold text-white">{p.name}</span><span className="block text-xs text-muted-foreground">{fmt(p.stats.ppg)} PTS · {showMetric(M.bpm, p.adv.bpm)} BPM</span></span></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Cómo ha cambiado la carrera, domingo a domingo. */
function Trend({ award, race, byId }: { award: Award; race: AwardRace; byId: Map<string, NBAPlayer> }) {
  const k = award.id as "MVP";
  if (!race.semanas.length || !race.semanas[0][k]) return null;
  const now = race.premios[k].lista.slice(0, 5), weeks = [...race.semanas.map((s) => ({ day: s.dia, odds: s[k]! })), { day: race.actualizado, odds: Object.fromEntries(race.premios[k].lista.map((c) => [c.id, c.prob!])) }];
  return (
    <section className="rounded-3xl border border-white/[0.06] bg-[#050914]/80 p-6">
      <h3 className="text-base font-black text-white">How the race has moved</h3>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">Chance of winning at the end of each week, for today's top five.</p>
      <TrendLines labels={weeks.map((w) => formatDay(w.day))} series={now.map((c, i) => ({ name: byId.get(c.id)?.name ?? "", color: SERIES[i], values: weeks.map((w) => w.odds[c.id] ?? 0) }))} format={(v) => `${v < 1 && v > 0 ? "<1" : Math.round(v)}%`} from={0} height={260} />
    </section>
  );
}
