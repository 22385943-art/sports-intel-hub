import { useState, type ReactNode } from "react";
import { ArrowLeft, BarChart3, CalendarDays, GitCompare, History, Star, Target, Trophy, Users, UsersRound, type LucideIcon } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import ShotChart from "@/components/ShotChart";
import { RadarPlot, SERIES, TrendLines } from "@/components/nba/charts";
import { DataError, InjuryTag, Panel, place, PlayerFace, playerUrl, ProfileTag, rankingUrl, rankOf, RatingHex, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { LineupCard, LineupGrid } from "@/components/nba/lineups";
import { averageOf, FamilyBlock, MetricTile, SplitBar, Tile, tier, TierLegend } from "@/components/nba/stats";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useFavorites } from "@/hooks/useFavorites";
import { useArena, useFranchise, useInjuries, useLeague, useLineups, useRoster, useShots, useStandings, useTeamGames } from "@/hooks/useNba";
import { percentileOf } from "@/services/sports/nba/metrics";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime, formatDay } from "@/lib/dates";
import NotFound from "@/pages/NotFound";
import { availableSeasons, currentSeason, FAMILIES, fmt, hasLineups, hasPossessionData, nbaService, rankTeams, showMetric, TEAM_METRICS as T, teamColor, teamProfile, type Family, type FranchiseSeason, type NBAPlayer, type NBATeam, type Num } from "@/services/sports/nbaService";

type TabId = "season" | "players" | "games" | "shots" | "lineups" | "history";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "season", label: "Season", icon: BarChart3 }, { id: "players", label: "Players", icon: Users }, { id: "games", label: "Games", icon: CalendarDays }, { id: "shots", label: "Shots", icon: Target }, { id: "lineups", label: "Lineups", icon: UsersRound }, { id: "history", label: "History", icon: History },
];
const Failed = ({ what }: { what: string }) => <EmptyState title={`The ${what} could not be loaded`}><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
const Scroll = ({ children }: { children: ReactNode }) => <div className="-mx-5 overflow-x-auto px-5 md:-mx-7 md:px-7">{children}</div>;

export default function NBATeamProfile() {
  const { id = "" } = useParams(), [params, setParams] = useSearchParams(), club = nbaService.currentTeam(id.toUpperCase());
  const season = availableSeasons().includes(params.get("season") ?? "") ? params.get("season")! : currentSeason(), current = season === currentSeason();
  const { data, isError } = useLeague(season), { data: table } = useStandings(), { data: arena } = useArena(club?.abbr ?? ""), { data: roster } = useRoster(club?.id ?? "", season), { toggleFavorite, isFavorite } = useFavorites();
  if (!club) return <NotFound />;
  if (isError) return <DataError season={season} />;
  if (!data) return <PageLoader />;

  const team = data.teams.find((t) => t.id === club.id), color = teamColor(club.abbr), favorite = isFavorite(club.id, "team"), tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "season";
  const live = current ? table?.rows.find((r) => r.id === club.id) : undefined, wins = live?.wins ?? team?.wins, losses = live?.losses ?? team?.losses, coach = roster?.coaches[0]?.name;
  const set = (k: string, v: string, replace = false) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace });
  const facts: [string, ReactNode][] = ([
    [current ? "Record" : "Final record", team && `${wins}-${losses}`], [current ? "Place" : "", live && `${place(live.rank)} in the ${club.conference}`], ["Last 10", live?.l10], ["Streak", live?.streak], ["Head coach", coach], ["Division", club.division], ["Arena", current && arena && `${arena.name}${arena.city ? `, ${arena.city}` : ""}`],
  ] as [string, ReactNode][]).filter(([k, v]) => k && v);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link to={`/nba/teams${current ? "" : `?season=${season}`}`} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden />Teams</Link>

      <header className="relative overflow-hidden rounded-[2rem] border border-white/[0.06] bg-[#050914]">
        <span className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-20 blur-[110px]" style={{ backgroundColor: color }} aria-hidden />
        <div className="relative flex flex-col gap-6 p-6 md:flex-row md:items-center md:p-9">
          <TeamLogo team={team?.abbreviation ?? club.abbr} className="h-24 w-24 md:h-36 md:w-36" />
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-muted-foreground">{club.conference}ern Conference</p>
                <h1 className="mt-1 text-[clamp(1.6rem,7vw,2.25rem)] font-black uppercase leading-none tracking-tight text-white md:text-5xl">{team?.name ?? club.name}</h1>
                {team && <div className="mt-3 flex flex-wrap items-center gap-3"><ProfileTag profile={teamProfile(team, data.teams)} /><span className="text-sm text-muted-foreground">Offense <strong className="font-mono text-white">{team.rating.off}</strong> · Defense <strong className="font-mono text-white">{team.rating.def}</strong></span></div>}
              </div>
              {team && <RatingHex rating={team.rating} size={84} className="origin-top-right max-sm:-mb-5 max-sm:-ml-5 max-sm:scale-75" />}
            </div>
            <dl className="flex flex-wrap gap-x-7 gap-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-sm font-bold text-white">{v}</dd></div>)}</dl>
            <div className="flex flex-wrap items-center gap-3">
              <SeasonSelect value={season} onChange={(s) => set("season", s === currentSeason() ? "" : s)} />
              <button type="button" aria-pressed={favorite} onClick={() => toggleFavorite({ id: club.id, type: "team", name: club.name, subtitle: `${club.conference}ern Conference`, imageUrl: nbaService.getTeamLogoUrl(club.abbr), url: `/nba/teams/${club.abbr}` })} className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold transition-colors ${favorite ? "border-amber-400/40 bg-amber-400/10 text-amber-300" : "border-white/10 text-white hover:bg-white/[0.06]"}`}><Star className={`h-4 w-4 ${favorite ? "fill-current" : ""}`} aria-hidden />{favorite ? "Following" : "Follow"}</button>
              {team && <Link to={`/nba/compare-teams?t1=${club.abbr}${current ? "" : `&s1=${season}`}`} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"><GitCompare className="h-4 w-4" aria-hidden />Compare</Link>}
            </div>
          </div>
        </div>
        {team && <div className="relative grid grid-cols-2 border-t border-white/[0.06] bg-black/30 sm:grid-cols-4">{["offRtg", "defRtg", "netRtg", "pace"].map((k) => (
          <Link key={k} to={rankingUrl("team", k, season)} title={T[k].about} className="px-4 py-4 text-center transition-colors hover:bg-white/[0.04]"><span className="block text-xs text-muted-foreground">{T[k].label}</span><span className="mt-1 block font-mono text-3xl font-black text-white">{showMetric(T[k], T[k].get(team))}</span><span className="mt-1 block text-xs font-bold" style={{ color: T[k].color }}>{place(rankOf(rankTeams(data.teams, T[k]), team.id)!)} of {data.teams.length}{k === "pace" ? " in speed" : ""}</span></Link>
        ))}</div>}
      </header>

      <Tabs label="Team sections" items={team ? TABS : TABS.filter((t) => t.id === "history")} value={team ? tab : "history"} onChange={(t) => set("tab", t === "season" ? "" : t, true)} />
      {!team && <EmptyState title={`The ${club.name} did not play in ${season}`}><p>Choose another season above.</p></EmptyState>}
      {team && tab === "season" && <SeasonTab team={team} teams={data.teams} season={season} />}
      {team && tab === "players" && <PlayersTab team={team} players={data.players} season={season} roster={roster?.players} />}
      {team && tab === "games" && <GamesTab team={team} teams={data.teams} season={season} />}
      {team && tab === "shots" && <ShotsTab team={team} season={season} />}
      {team && tab === "lineups" && <LineupsTab team={team} season={season} />}
      {(tab === "history" || !team) && <HistoryTab abbr={club.abbr} name={club.name} team={current ? team : undefined} teams={data.teams} season={season} />}
    </div>
  );
}

// ── Temporada ──────────────────────────────────────────────────────────────────
const AXES: [string, string, string][] = [["Offense", "Offense", "offRtg"], ["Efficiency", "Efficiency", "tsPct"], ["Ball security", "TurnoverAvoidance", "tovPct"], ["Rebounding", "Rebounding", "rebPct"], ["Defense", "Defense", "defRtg"], ["Pace", "Pace", "pace"]];
/** Los cuatro factores de Dean Oliver, en ataque y en defensa. */
const FACTORS: [string, string, (t: NBATeam) => Num, boolean, (t: NBATeam) => Num, boolean, string][] = [
  ["Shooting", "Effective field goal %", (t) => t.efgPct, false, (t) => t.opp.oppEfgPct, true, "%"],
  ["Turnovers", "Turnovers per 100 possessions; forced, per game", (t) => t.tovPct, true, (t) => t.opp.oppTov, false, ""],
  ["Rebounding", "Share of the misses recovered on that end", (t) => t.orebPct, false, (t) => t.drebPct, false, "%"],
  ["Free throws", "Free throws attempted per 100 shots", (t) => t.ftaRate, false, (t) => t.opp.oppFtaRate, true, ""],
];
const standing = (teams: NBATeam[], get: (t: NBATeam) => Num, low: boolean, id: string) => { const l = teams.filter((t) => get(t) !== null && get(t) !== undefined).sort((a, b) => (low ? get(a)! - get(b)! : get(b)! - get(a)!)), i = l.findIndex((t) => t.id === id); return i < 0 ? null : i + 1; };
/** Percentil de un puesto entre los equipos: 100 el primero, 0 el último. */
const fromRank = (n: number | null, of: number) => (n ? Math.round((100 * (of - n)) / Math.max(1, of - 1)) : null);
const FACTOR_COLORS = [FAMILIES.shooting.color, FAMILIES.playmaking.color, FAMILIES.rebounding.color, FAMILIES.scoring.color];

function SeasonTab({ team: t, teams, season }: { team: NBATeam; teams: NBATeam[]; season: string }) {
  const c = t.clutch, pctile = (m: (typeof T)[string]) => (m.key === "pace" ? null : percentileOf(m, m.get(t), teams.map((x) => m.get(x))));
  const families = (Object.keys(FAMILIES) as Family[]).map((f) => ({ f, keys: Object.values(T).filter((m) => m.family === f && m.get(t) !== null) })).filter((x) => x.keys.length);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <Panel title="Profile" note={`Percentiles among the ${teams.length} teams of ${season}. The dashed ring is an average team.`}><RadarPlot axes={AXES.map(([label, key, m]) => ({ label, values: [t.percentiles[key] ?? null], text: [`${showMetric(T[m], T[m].get(t))} ${T[m].short}`] }))} series={[{ name: t.name, color: SERIES[0] }]} max={360} /></Panel>
        <Panel title="The four factors" note="What decides games, in order of importance: shooting, turnovers, rebounding and free throws.">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Factor</th><th className="py-2 pl-2 text-right font-medium">Offense</th><th className="py-2 pl-2 text-right font-medium">Defense</th></tr></thead>
            <tbody>{FACTORS.map(([name, about, own, ownLow, opp, oppLow, unit], f) => (
              <tr key={name} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-3 pr-2 text-left"><span className="flex items-center gap-2 font-black text-white"><span className="h-6 w-1 rounded-full" style={{ backgroundColor: FACTOR_COLORS[f] }} />{name}</span><span className="text-xs font-normal text-muted-foreground">{about}</span></th>
                {([[own, ownLow], [opp, oppLow]] as [typeof own, boolean][]).map(([get, low], i) => { const n = standing(teams, get, low, t.id), p = fromRank(n, teams.length), c2 = tier(p).color; return <td key={i} className="w-28 whitespace-nowrap py-3 pl-3 text-right sm:w-36"><span className="flex items-baseline justify-end gap-2"><span className="font-mono text-lg font-black text-white">{fmt(get(t))}{get(t) === null || get(t) === undefined ? "" : unit}</span>{n && <span className="w-8 text-xs font-black" style={{ color: c2 }}>{place(n)}</span>}</span>{p !== null && <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${Math.max(3, p)}%`, backgroundColor: c2 }} /></span>}</td>; })}</tr>
            ))}</tbody>
          </table>
        </Panel>
      </div>
      <Panel title="Where the points come from"><SplitBar parts={[["Twos", t.pctPts2pt, FAMILIES.scoring.color], ["Threes", t.pctPts3pt, FAMILIES.shooting.color], ["Free throws", t.pctPtsFt, FAMILIES.playmaking.color]].filter((x) => typeof x[1] === "number").map(([label, value, color]) => ({ label: label as string, value: value as number, color: color as string }))} />
        <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">{(["ptsPaint", "ptsFb", "pts2ndChance", "ptsOffTov"] as const).filter((k) => T[k].get(t) !== null).map((k) => { const n = rankOf(rankTeams(teams, T[k]), t.id); return <Tile key={k} big label={T[k].label} about={T[k].about} color={T[k].color} icon={T[k].icon} value={showMetric(T[k], T[k].get(t))} rank={n} percentile={fromRank(n, teams.length)} note="per game" to={rankingUrl("team", k, season)} />; })}</div>
        {t.ptsPaint === null || t.ptsPaint === undefined ? <p className="mt-4 text-sm text-muted-foreground">Paint, fast-break and turnover points are only recorded for the current season.</p> : null}</Panel>
      <Panel title="Every number" note="The place is among all the teams of the season. Tap a number for the full list.">
        <div className="mb-4"><TierLegend /></div>
        <div className="space-y-5">{families.map(({ f, keys }) => (
          <FamilyBlock key={f} family={f} score={averageOf(keys.map(pctile))}>{keys.map((m) => <MetricTile key={m.key} metric={m} value={m.get(t)} percentile={pctile(m)} rank={rankOf(rankTeams(teams, m), t.id)} to={rankingUrl("team", m.key, season)} />)}</FamilyBlock>
        ))}</div>
        {!hasPossessionData(season) && <p className="mt-4 text-sm text-muted-foreground">Assisted baskets and second-chance points are only recorded since 2000-01.</p>}
      </Panel>
      {c && c.gp > 0 && <Panel title="Clutch" note="Last five minutes with the score within five points."><div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">{([["Games", c.gp, "clutch"], ["Record", `${c.wins}-${c.losses}`, "impact"], ["Offensive rating", fmt(c.offRtg), "scoring"], ["Defensive rating", fmt(c.defRtg), "defense"], ["Net rating", fmt(c.netRtg, 1, true), "shooting"]] as [string, ReactNode, Family][]).map(([k, v, f]) => <Tile key={k} big label={k} value={v} color={FAMILIES[f].color} icon={FAMILIES[f].icon} />)}</div></Panel>}
    </div>
  );
}

// ── Plantilla ──────────────────────────────────────────────────────────────────
const cm = (h: string) => { const m = h.match(/(\d+)'\s*(\d+)?/); return m ? `${Math.round((Number(m[1]) * 12 + Number(m[2] ?? 0)) * 2.54)} cm` : null; };
const kg = (w: string) => { const n = parseFloat(w); return n ? `${Math.round(n * 0.45359237)} kg` : null; };
const SORTS: [key: string, label: string, get: (p: NBAPlayer) => Num, show: (p: NBAPlayer) => string][] = [
  ["gp", "GP", (p) => p.stats.gp, (p) => String(p.stats.gp)], ["mpg", "MIN", (p) => p.stats.mpg, (p) => fmt(p.stats.mpg)], ["ppg", "PTS", (p) => p.stats.ppg, (p) => fmt(p.stats.ppg)], ["rpg", "REB", (p) => p.stats.rpg, (p) => fmt(p.stats.rpg)], ["apg", "AST", (p) => p.stats.apg, (p) => fmt(p.stats.apg)],
  ["ts", "TS%", (p) => p.adv.ts, (p) => fmt(p.adv.ts)], ["usg", "USG%", (p) => p.adv.usg, (p) => fmt(p.adv.usg)], ["bpm", "BPM", (p) => p.adv.bpm, (p) => fmt(p.adv.bpm, 1, true)], ["onOff", "ON/OFF", (p) => p.adv.onOff, (p) => fmt(p.adv.onOff, 1, true)],
];

function PlayersTab({ team, players, season, roster }: { team: NBATeam; players: NBAPlayer[]; season: string; roster?: any[] }) {
  const { data: injuries } = useInjuries(), [sort, setSort] = useState("mpg"), current = season === currentSeason();
  if (!roster) return <PageLoader label="Loading roster..." />;
  const info = new Map(roster.map((r) => [r.id, r])), get = SORTS.find(([k]) => k === sort)![2], list = players.filter((p) => (current ? info.has(p.id) : p.teams.includes(team.abbreviation))).sort((a, b) => (get(b) ?? -99) - (get(a) ?? -99)), moved = list.some((p) => p.teams.length > 1);
  const gone = current ? players.filter((p) => p.teams.includes(team.abbreviation) && !info.has(p.id) && !p.ghostPlayer).sort((a, b) => b.stats.min - a.stats.min) : [];
  return (
    <Panel title={current ? "Roster" : `Everyone who played in ${season}`} note={current ? "Regular season averages and the injury report of the day." : undefined}>
      <Scroll><table className="w-full min-w-[980px] text-sm">
        <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Player</th><th className="px-2 text-right font-medium">Age</th>{current && <><th className="px-2 text-right font-medium">Height</th><th className="px-2 text-right font-medium">Weight</th></>}
          {SORTS.map(([k, label]) => <th key={k} aria-sort={sort === k ? "descending" : undefined} className="p-0"><button type="button" onClick={() => setSort(k)} className={`w-full px-2 py-2 text-right font-bold hover:text-white ${sort === k ? "text-cyan-300" : ""}`}>{label}</button></th>)}<th className="px-2 text-right font-medium">OVR</th></tr></thead>
        <tbody>{list.map((p) => { const r = info.get(p.id), injury = current ? injuries?.byPlayer.get(p.id) : undefined; return (
          <tr key={p.id} className="border-b border-white/[0.05] last:border-0 hover:bg-white/[0.03]">
            <td className="py-2.5 pr-2"><Link to={playerUrl(p.id, season)} className="group flex items-center gap-3"><PlayerFace player={p} className="h-10 w-10" /><span><span className="block whitespace-nowrap font-bold text-white group-hover:text-cyan-300">{p.name}</span><span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{[r?.number && `#${r.number}`, p.position, p.rookie && "Rookie", p.teams.length > 1 && `also ${p.teams.filter((x) => x !== team.abbreviation).join(", ")}`].filter(Boolean).join(" · ")}<InjuryTag injury={injury} /></span></span></Link></td>
            <td className="px-2 text-right font-mono text-white/85">{p.age ?? "—"}</td>
            {current && [[r?.height, cm], [r?.weight, kg]].map(([v, f], i) => <td key={i} className="whitespace-nowrap px-2 text-right"><span className="block font-mono text-white/85">{v ?? "—"}</span>{v && <span className="text-xs text-muted-foreground">{f(v)}</span>}</td>)}
            {SORTS.map(([k, , , show]) => <td key={k} className={`px-2 text-right font-mono ${sort === k ? "font-bold text-white" : "text-white/80"}`}>{p.ghostPlayer ? "—" : show(p)}</td>)}
            <td className="px-2 text-right"><RatingHex rating={p.rating} size={38} /></td>
          </tr>
        ); })}</tbody>
      </table></Scroll>
      {moved && <p className="mt-4 text-sm text-muted-foreground">Players who changed teams during the season show their numbers for the whole season.</p>}
      {gone.length > 0 && <p className="mt-4 text-sm text-muted-foreground">Played here this season and left: {gone.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link to={playerUrl(p.id)} className="font-bold text-white hover:text-cyan-300">{p.name}</Link></span>)}.</p>}
    </Panel>
  );
}

// ── Partidos ───────────────────────────────────────────────────────────────────
function GamesTab({ team, teams, season }: { team: NBATeam; teams: NBATeam[]; season: string }) {
  const { data, isError } = useTeamGames(team.id, season), { timeZone, settings } = useSettings(), [all, setAll] = useState(false);
  if (isError) return <Failed what="games" />;
  if (!data) return <PageLoader label="Loading games..." />;
  const { played, upcoming } = data;
  if (!played.length && !upcoming.length) return <EmptyState title={`No game-by-game data for ${season}`} />;
  const old = [...played].reverse(), margins = old.map((g) => g.pts - g.opponentScore), strong = new Set(teams.filter((t) => t.winPct >= 50).map((t) => t.abbreviation)), diff = (g: any) => g.pts - g.opponentScore;
  const splits: [string, any[]][] = ([["Home", (g) => g.isHome], ["Road", (g) => !g.isHome], ["Against teams at .500 or better", (g) => strong.has(g.opponent)], ["Against losing teams", (g) => !strong.has(g.opponent)], ["Decided by 5 points or fewer", (g) => Math.abs(diff(g)) <= 5], ["Decided by 15 or more", (g) => Math.abs(diff(g)) >= 15], ["Last 10", (g) => played.indexOf(g) < 10]] as [string, (g: any) => boolean][]).map(([k, f]) => [k, played.filter(f)]);
  return (
    <div className="space-y-6">
      {upcoming.length > 0 && <Panel title="Next games"><ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">{upcoming.map((g) => { const home = g.local === team.abbreviation, rival = home ? g.visitante : g.local; return <li key={g.id}><Link to={`/nba/games/${g.id}`} className="block rounded-2xl border border-white/[0.07] p-4 transition-colors hover:border-white/20"><span className="flex items-center gap-2 font-bold text-white"><span className="text-muted-foreground">{home ? "vs" : "@"}</span><TeamLogo team={rival} />{rival}</span><span className="mt-2 block text-xs text-muted-foreground">{formatDateTime(g.inicio, timeZone)}</span>{g.nota && <span className="mt-1 block text-xs text-amber-300">{g.nota}</span>}</Link></li>; })}</ul></Panel>}
      {played.length > 0 && (settings.hideResults ? <EmptyState title="Results are hidden"><p>Turn off “Hide results” in the settings to see the games already played.</p></EmptyState> : <>
        <Panel title="Point difference, game by game" note="Above zero is a win. The orange line is the average of the last ten games."><TrendLines labels={old.map((g) => `${formatDay(g.date)} ${g.matchup}`)} axis={old.map((g) => formatDay(g.date))} series={[{ name: "Point difference", color: SERIES[0], values: margins }, { name: "Last 10 games", color: SERIES[1], values: margins.map((_, i) => (i < 9 ? null : margins.slice(i - 9, i + 1).reduce((a, b) => a + b, 0) / 10)) }]} format={(v) => fmt(v, v % 1 ? 1 : 0, true)} reference={{ value: 0, label: "" }} /></Panel>
        <Panel title="Splits"><Scroll><table className="w-full min-w-[420px] text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Situation</th>{["W-L", "PTS", "OPP", "Diff"].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}</tr></thead><tbody>{splits.filter(([, g]) => g.length).map(([k, g]) => { const w = g.filter((x) => x.wl === "W").length, own = g.reduce((n, x) => n + x.pts, 0) / g.length, opp = g.reduce((n, x) => n + x.opponentScore, 0) / g.length; return <tr key={k} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2.5 text-left font-bold text-white/90">{k}</th><td className="px-2 text-right font-mono font-black text-white">{w}-{g.length - w}</td><td className="px-2 text-right font-mono text-white/80">{fmt(own)}</td><td className="px-2 text-right font-mono text-white/80">{fmt(opp)}</td><td className="px-2 text-right font-mono font-bold text-white">{fmt(own - opp, 1, true)}</td></tr>; })}</tbody></table></Scroll></Panel>
        <Panel title="Results" note={`${played.length} regular season games. Tap a game for the box score.`}>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{(all ? played : played.slice(0, 15)).map((g) => <li key={g.gameId}><Link to={`/nba/games/${g.gameId}?tab=boxscore`} className="flex items-center gap-3 rounded-xl border border-white/[0.06] px-3 py-2.5 text-sm transition-colors hover:border-white/20"><span className={`w-5 font-black ${g.wl === "W" ? "text-emerald-400" : "text-rose-400"}`}>{g.wl}</span><span className="w-5 text-muted-foreground">{g.isHome ? "vs" : "@"}</span><TeamLogo team={g.opponent} className="h-6 w-6" /><span className="font-bold text-white">{g.opponent}</span><span className="ml-auto text-right"><span className="block font-mono font-bold text-white">{g.score}</span><span className="block text-xs text-muted-foreground">{formatDay(g.date)}</span></span></Link></li>)}</ul>
          {!all && played.length > 15 && <button type="button" onClick={() => setAll(true)} className="mt-4 w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground transition-colors hover:text-white">Show all {played.length} games</button>}
        </Panel>
      </>)}
    </div>
  );
}

// ── Tiros ──────────────────────────────────────────────────────────────────────
function ShotsTab({ team, season }: { team: NBATeam; season: string }) {
  const [side, setSide] = useState<"team" | "opponents">("team"), chart = nbaService.hasShotCharts(season), { data, isError } = useShots(side, team.abbreviation, chart);
  if (!chart) return <EmptyState icon={Target} title={`No shot chart for ${season}`}><p>We record every shot since 2026-27.</p></EmptyState>;
  return (
    <Panel title="Shot chart" note="Every field goal attempt of this regular season, against the league average in each zone." actions={<Tabs small label="Whose shots" value={side} onChange={(v) => setSide(v)} items={[{ id: "team", label: "Their shots" }, { id: "opponents", label: "Shots allowed" }]} />}>
      {data ? <ShotChart shots={data.shots} league={data.league} who={side === "team" ? team.name : "The average opponent"} defense={side === "opponents"} /> : isError ? <Failed what="shot chart" /> : <PageLoader label="Loading shots..." />}
    </Panel>
  );
}

// ── Quintetos ──────────────────────────────────────────────────────────────────
function LineupsTab({ team, season }: { team: NBATeam; season: string }) {
  const [size, setSize] = useState<"5" | "4" | "3" | "2">("5"), { data, isError } = useLineups(team.abbreviation, Number(size), season, hasLineups(season)), { data: all } = useLineups("all", Number(size), season, hasLineups(season));
  if (!hasLineups(season)) return <EmptyState icon={UsersRound} title={`No lineup data for ${season}`}><p>Our lineup data starts in 2021-22.</p></EmptyState>;
  return (
    <Panel title="Most used groups" note="What the team did per 100 possessions with those players on the floor together. Tap a group to see all its numbers. Under 100 minutes, luck still weighs a lot." actions={<Tabs small label="Group size" value={size} onChange={(s) => setSize(s)} items={(["5", "4", "3", "2"] as const).map((n) => ({ id: n, label: `${n} players` }))} />}>
      {isError ? <Failed what="lineups" /> : !data ? <PageLoader label="Loading lineups..." /> : !data.length ? <EmptyState title="No groups with enough minutes yet" /> : (
        <LineupGrid>{[...data].sort((a, b) => b.min - a.min).slice(0, 12).map((l) => <LineupCard key={l.id} lineup={l} pool={all ?? data} team={team} season={season} />)}</LineupGrid>
      )}
      <p className="mt-4 text-sm"><Link to={`/nba/synergy?team=${team.abbreviation}`} className="font-bold text-cyan-300 hover:underline">Explore every lineup in the league</Link></p>
    </Panel>
  );
}

// ── Historia ───────────────────────────────────────────────────────────────────
function HistoryTab({ abbr, name, team, teams, season }: { abbr: string; name: string; team?: NBATeam; teams: NBATeam[]; season: string }) {
  const { data, isError } = useFranchise(abbr), [metric, setMetric] = useState<"netRtg" | "wins" | "ovr">("netRtg");
  if (isError) return <Failed what="history" />;
  if (!data) return <PageLoader label="Loading history..." />;
  const at = (k: string) => rankOf(rankTeams(teams, T[k]), team!.id) ?? 0, titles = data.finals.filter((f) => f.won), lost = data.finals.filter((f) => !f.won);
  const now: FranchiseSeason | null = team && team.gp > 0 ? { temporada: currentSeason(), siglas: team.abbreviation, nombre: team.name, v: team.wins, d: team.losses, offRtg: team.offRtg, defRtg: team.defRtg, netRtg: team.netRtg, adjNet: team.adjNet, pace: team.pace, ovr: team.rating.ovr, puestoOff: at("offRtg"), puestoDef: at("defRtg"), puestoNet: at("netRtg") } : null;
  const rows = now && !data.seasons.some((s) => s.temporada === now.temporada) ? [...data.seasons, now] : data.seasons, era = (year: number, as: string) => (as === name ? String(year) : `${year} (${as})`);
  const value = (s: FranchiseSeason): Num => (metric === "wins" ? Math.round((1000 * s.v) / (s.v + s.d)) / 10 : s[metric]), show = (v: number) => (metric === "wins" ? `${fmt(v)}%` : metric === "ovr" ? fmt(v, 0) : fmt(v, 1, true));
  return (
    <div className="space-y-6">
      <Panel title="NBA Finals" note={data.finals.length ? undefined : `The ${name} have not reached the Finals yet.`}>
        {data.finals.length > 0 && <div className="flex flex-col gap-6 sm:flex-row sm:gap-10">
          <div className="flex items-center gap-4"><Trophy className="h-10 w-10 shrink-0 text-amber-400" aria-hidden /><p><span className="block font-mono text-4xl font-black text-white">{titles.length}</span><span className="text-sm text-muted-foreground">{titles.length === 1 ? "championship" : "championships"} in {data.finals.length} Finals</span></p></div>
          <dl className="space-y-3 text-sm">{titles.length > 0 && <div><dt className="text-muted-foreground">Champions</dt><dd className="font-bold leading-relaxed text-white">{titles.map((f) => era(f.year, f.as)).join(", ")}</dd></div>}{lost.length > 0 && <div><dt className="text-muted-foreground">Finalists</dt><dd className="leading-relaxed text-white/80">{lost.map((f) => era(f.year, f.as)).join(", ")}</dd></div>}</dl>
        </div>}
      </Panel>
      <Panel title="Season by season" note={`Since ${data.from}, the first season in our data.`} actions={<Tabs small label="Metric" value={metric} onChange={(m) => setMetric(m)} items={[{ id: "netRtg", label: "Net rating" }, { id: "wins", label: "Win %" }, { id: "ovr", label: "Team rating" }]} />}>
        <TrendLines labels={rows.map((s) => s.temporada)} series={[{ name: { netRtg: "Net rating", wins: "Win %", ovr: "Team rating" }[metric], color: SERIES[0], values: rows.map(value) }]} format={show} reference={{ netRtg: { value: 0, label: "average team" }, wins: { value: 50, label: "50%" }, ovr: { value: 80, label: "average team" } }[metric]} />
        <Scroll><table className="mt-6 w-full min-w-[720px] text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Season</th>{["W-L", "OVR", "ORTG", "DRTG", "NET", "Pace"].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}<th className="py-2 pl-4 text-left font-medium">Finals</th></tr></thead>
          <tbody>{[...rows].reverse().map((s) => { const f = data.finals.find((x) => x.year === Number(s.temporada.slice(0, 4)) + 1); return <tr key={s.temporada} className={`border-b border-white/[0.05] last:border-0 ${s.temporada === season ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"}`}><td className="whitespace-nowrap py-2.5 pr-3"><Link to={teamUrl(abbr, s.temporada)} className="font-bold text-cyan-300 hover:underline">{s.temporada}</Link>{s.nombre !== name && <span className="ml-2 text-xs text-muted-foreground">{s.nombre}</span>}</td>
            <td className="px-2 text-right font-mono font-black text-white">{s.v}-{s.d}</td><td className="px-2 text-right font-mono text-white/80">{s.ovr}</td>{([[s.offRtg, s.puestoOff, false], [s.defRtg, s.puestoDef, false], [s.netRtg, s.puestoNet, true]] as [Num, number, boolean][]).map(([v, r, plus], i) => <td key={i} className="whitespace-nowrap px-2 text-right font-mono text-white/80">{fmt(v, 1, plus)} <span className="ml-1 inline-block w-8 text-xs text-muted-foreground">{place(r)}</span></td>)}<td className="px-2 text-right font-mono text-white/80">{fmt(s.pace)}</td><td className="whitespace-nowrap pl-4 text-xs">{f && (f.won ? <span className="font-bold text-amber-300">Champions, {f.result} v {f.rival}</span> : <span className="text-muted-foreground">Lost {f.result.split("-").reverse().join("-")} to {f.rival}</span>)}</td></tr>; })}</tbody></table></Scroll>
      </Panel>
      <Panel title="Best player seasons" note={`By VORP, the value added over a replacement player, since ${data.from}. Finished seasons that a player spent entirely with this team.`}>
        <ol className="grid grid-cols-1 gap-2 md:grid-cols-2">{data.best.map((b, i) => <li key={`${b.id}-${b.temporada}`}><Link to={playerUrl(b.id, b.temporada)} className="flex items-center gap-3 rounded-xl border border-white/[0.06] px-3 py-2.5 text-sm transition-colors hover:border-white/20"><span className="w-5 text-right font-mono text-xs font-black text-white/50">{i + 1}</span><PlayerFace player={{ name: b.nombre, imageUrl: nbaService.getImageUrl(b.id) }} /><span className="min-w-0 flex-1"><span className="block truncate font-bold text-white">{b.nombre}</span><span className="text-xs text-muted-foreground">{b.temporada} · {fmt(b.ppg)} points · {fmt(b.bpm, 1, true)} BPM</span></span><span className="text-right"><span className="block font-mono font-black text-white">{fmt(b.vorp)}</span><span className="text-xs text-muted-foreground">VORP</span></span></Link></li>)}</ol>
      </Panel>
    </div>
  );
}
