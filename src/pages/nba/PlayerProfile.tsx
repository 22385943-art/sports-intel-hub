import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Award, BarChart3, CalendarDays, Crown, GitCompare, History, Medal, Shield, Star, Target, Telescope, TrendingUp, Trophy, type LucideIcon } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import ShotChart from "@/components/ShotChart";
import { PercentileRow, RadarPlot, SERIES, TrendLines } from "@/components/nba/charts";
import { DataError, InjuryTag, Panel, place, playerUrl, ProfileTag, rankingUrl, rankOf, RatingHex, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { FutureTab } from "@/components/nba/development";
import { PlayerOdds } from "@/components/nba/playerforecast";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useFavorites } from "@/hooks/useFavorites";
import { useCalendar, useCareer, useForecasts, useGameLog, useInjuries, useLeague, useShots } from "@/hooks/useNba";
import { averageOf, FamilyBlock, MetricTile, Tile, TierLegend } from "@/components/nba/stats";
import { isRotation, percentileOf } from "@/services/sports/nba/metrics";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime, formatDay, formatLongDay } from "@/lib/dates";
import NotFound from "@/pages/NotFound";
import { availableSeasons, chance, currentSeason, FAMILIES, fmt, hasPossessionData, nbaService, PLAYER_METRICS as M, playerProfile, projectedBox, rankPlayers, showMetric, teamColor, type Career, type Family, type NBAPlayer, type NBATeam, type Num } from "@/services/sports/nbaService";

type TabId = "season" | "percentiles" | "shots" | "games" | "career" | "future";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "season", label: "Season", icon: BarChart3 }, { id: "percentiles", label: "Percentiles", icon: TrendingUp }, { id: "shots", label: "Shots", icon: Target }, { id: "games", label: "Games", icon: CalendarDays }, { id: "career", label: "Career", icon: History }, { id: "future", label: "Future", icon: Telescope },
];

export default function NBAPlayerProfile() {
  const { id = "" } = useParams(), [params, setParams] = useSearchParams(), { data: career, isError: noCareer } = useCareer(id);
  // Sin temporada en la dirección: la actual si está en la liga; si no, la última que jugó.
  const asked = params.get("season") ?? "", season = availableSeasons().includes(asked) ? asked : !career || career.active ? currentSeason() : career.seasons.at(-1)?.temporada ?? currentSeason();
  const { data, isError } = useLeague(season), { data: now } = useLeague(), { data: injuries } = useInjuries(), { toggleFavorite, isFavorite } = useFavorites();
  if (noCareer || isError) return <DataError season={season} />;
  if (!career || !data) return <PageLoader />;
  if (!career.name) return <NotFound />;

  const seasons = career.seasons.map((s) => s.temporada).reverse(), player = data.players.find((p) => p.id === id), current = season === currentSeason(), today = now?.players.find((p) => p.id === id), bio = today?.bio;
  if (career.active && !seasons.includes(currentSeason())) seasons.unshift(currentSeason());
  const setSeason = (s: string) => setParams((p) => { if (s === currentSeason() && career.active) p.delete("season"); else p.set("season", s); return p; }), picker = <SeasonSelect value={season} onChange={setSeason} seasons={seasons.includes(season) ? seasons : [season, ...seasons]} />;
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? (player && !player.ghostPlayer ? "season" : "career"), setTab = (t: TabId) => setParams((p) => { p.set("tab", t); return p; }, { replace: true });
  const team = data.teams.find((t) => t.abbreviation === player?.teamId), color = teamColor(player?.teamId ?? career.seasons.at(-1)?.equipo.split("/").at(-1)), favorite = isFavorite(id, "player"), injury = current ? injuries?.byPlayer.get(id) : undefined;
  const facts: [string, ReactNode][] = [
    ["Height", bio?.height], ["Weight", bio?.weight], ["Born", bio?.birthDate ? `${formatLongDay(bio.birthDate).replace(/^\w+, /, "")}` : null], ["Age", current ? today?.age : player?.age !== null && player?.age !== undefined ? `${player.age} that season` : null],
    ["College", bio?.college], ["Country", bio?.college ? null : bio?.country], ["Experience", current && bio?.experience !== null && bio?.experience !== undefined ? (bio.experience === 0 ? "Rookie" : `${place(bio.experience)} season`) : null],
  ].filter(([, v]) => v !== null && v !== undefined && v !== "") as [string, ReactNode][];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link to={`/nba/players${current ? "" : `?season=${season}`}`} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden />Players</Link>

      <header className="relative overflow-hidden rounded-[2rem] border border-white/[0.06] bg-[#050914]">
        <span className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full opacity-20 blur-[110px]" style={{ backgroundColor: color }} aria-hidden />
        <div className="relative grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,340px)_1fr]">
          <img src={nbaService.getImageUrl(id, true)} alt="" className="mx-auto h-56 w-full max-w-xs self-end object-contain object-bottom md:h-72 md:max-w-none" />
          <div className="flex flex-col gap-5 p-6 pt-0 md:py-8 md:pr-8 md:pl-0">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                {player && <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-white/80">{team ? <Link to={teamUrl(team.abbreviation, season)} className="flex items-center gap-2 hover:text-white"><TeamLogo team={team.abbreviation} className="h-6 w-6" />{team.name}</Link> : player.teamId}{player.position && <span className="text-muted-foreground">· {player.position}</span>}{current && bio?.jersey && <span className="text-muted-foreground">· #{bio.jersey}</span>}</p>}
                <h1 className="mt-1 break-words text-[clamp(1.35rem,6.4vw,2.25rem)] font-black uppercase leading-none tracking-tight text-white md:text-5xl">{career.name}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-2">{player && <ProfileTag profile={playerProfile(player)} />}<InjuryTag injury={injury} /></div>
              </div>
              {player && <RatingHex rating={player.rating} size={84} className="origin-top-right max-sm:-mb-5 max-sm:-ml-5 max-sm:scale-75" />}
            </div>
            {injury && <p className="text-sm text-muted-foreground"><strong className="text-white">{injury.estado}</strong>{[injury.tipo, injury.detalle].filter(Boolean).map((t) => ` · ${t}`).join("")}{injury.vuelta && ` · expected back ${formatDay(injury.vuelta)}`}{injuries?.updated && ` (injury report of ${formatDay(injury.fecha ?? injuries.updated)})`}</p>}
            {facts.length > 0 && <dl className="flex flex-wrap gap-x-7 gap-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-sm font-bold text-white">{v}</dd></div>)}</dl>}
            <div className="mt-auto flex flex-wrap items-center gap-3">
              {picker}
              <button type="button" aria-pressed={favorite} onClick={() => toggleFavorite({ id, type: "player", name: career.name!, subtitle: player?.teamId ?? "", imageUrl: nbaService.getImageUrl(id), url: `/nba/players/${id}` })} className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold transition-colors ${favorite ? "border-amber-400/40 bg-amber-400/10 text-amber-300" : "border-white/10 text-white hover:bg-white/[0.06]"}`}><Star className={`h-4 w-4 ${favorite ? "fill-current" : ""}`} aria-hidden />{favorite ? "Following" : "Follow"}</button>
              {player && !player.ghostPlayer && <Link to={`/nba/compare?p1=${id}${current ? "" : `&s1=${season}`}`} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"><GitCompare className="h-4 w-4" aria-hidden />Compare</Link>}
            </div>
          </div>
        </div>
        {player && !player.ghostPlayer && <Headline player={player} players={data.players} season={season} />}
      </header>

      {!player ? <EmptyState title={`${career.name} did not play in ${season}`}><p>Choose another season above.</p></EmptyState>
        : player.ghostPlayer && <EmptyState icon={CalendarDays} title="No minutes yet this season" className="py-10"><p>On the {team?.name ?? player.teamId} roster. The numbers will appear here after the first game.</p></EmptyState>}

      {current && <NextGame id={id} />}

      <Tabs label="Player sections" items={player && !player.ghostPlayer ? TABS : TABS.filter((t) => t.id === "career" || t.id === "future")} value={tab} onChange={setTab} />
      {player && !player.ghostPlayer && tab === "season" && <SeasonTab player={player} players={data.players} season={season} />}
      {player && !player.ghostPlayer && tab === "percentiles" && <PercentilesTab player={player} season={season} color={SERIES[0]} />}
      {player && !player.ghostPlayer && tab === "shots" && <ShotsTab player={player} players={data.players} season={season} />}
      {player && !player.ghostPlayer && tab === "games" && <GamesTab player={player} teams={data.teams} season={season} />}
      {tab === "future" && <FutureTab id={id} name={career.name} season={season} />}
      {(tab === "career" || (tab !== "future" && (!player || player.ghostPlayer))) && <CareerTab id={id} career={career} season={season} active={career.active} />}
    </div>
  );
}

// ── Cabecera de cifras ─────────────────────────────────────────────────────────
const Headline = ({ player, players, season }: { player: NBAPlayer; players: NBAPlayer[]; season: string }) => (
  <div className="relative grid grid-cols-2 border-t border-white/[0.06] bg-black/30 sm:grid-cols-4">
    {["ppg", "rpg", "apg", "ts"].map((k) => { const r = rankOf(rankPlayers(players, M[k]), player.id); return (
      <Link key={k} to={rankingUrl("player", k, season)} className="px-4 py-4 text-center transition-colors hover:bg-white/[0.04]">
        <span className="block text-xs text-muted-foreground">{M[k].label}</span><span className="mt-1 block font-mono text-3xl font-black text-white">{showMetric(M[k], M[k].get(player))}</span>
        <span className="mt-1 block text-xs font-bold" style={{ color: r ? M[k].color : "#8a97ab" }}>{r ? `${place(r)} in the league` : "below the minimum to be ranked"}</span>
      </Link>
    ); })}
  </div>
);

// ── Próximo partido ────────────────────────────────────────────────────────────
/** Lo que se espera en su próximo partido, si es en los tres próximos días. */
function NextGame({ id }: { id: string }) {
  const { data: file } = useForecasts(), { data: calendar } = useCalendar(), { timeZone } = useSettings();
  const next = useMemo(() => {
    const f = file?.players && file.next.find((x) => !x.frozen && [...x.home, ...x.away].some((p) => p.id === id)), game = f && calendar?.find((g) => g.id === f.id); if (!f || !game) return null;
    const side = f.home.some((p) => p.id === id) ? "home" as const : "away" as const, row = projectedBox(f, file.model)[side].find((r) => r.player.id === id)!;
    return { row, game, rival: side === "home" ? `vs ${game.visitante}` : `at ${game.local}` };
  }, [file, calendar, id]);
  if (!next) return null;
  const { row: { player: p, play, minutes, stats }, game, rival } = next, plays = play > 0.02 && minutes >= 5;
  return (
    <Panel title={`Next game: ${rival}`} actions={<Link to={`/nba/games/${game.id}?tab=forecast`} className="text-sm font-bold text-cyan-400 hover:underline">Game forecast</Link>}
      note={<>{formatDateTime(game.inicio, timeZone)}. {play <= 0.02 ? <>Not expected to play{p.reason ? `: ${p.reason.replace(/^Injury\/Illness - /, "").toLowerCase()}` : ""}.</> : <>{play < 0.9 && p.status && <>Listed as {p.status.toLowerCase()}: {chance(play)} chance to play. </>}{plays ? <>We expect about {minutes.toFixed(0)} minutes{play < 0.9 ? " if available" : ""}. Tap a number to see every possible outcome.</> : <>Very few minutes expected.</>}</>}</>}>
      {plays && <PlayerOdds stats={stats} lines={p.lines} model={file!.players!} house={file!.bookmaker} initial={null} />}
    </Panel>
  );
}

// ── Temporada ──────────────────────────────────────────────────────────────────
/** Columnas de la tabla, cada una con el color de su familia. */
const BOX: [string, Family?][] = [["MIN"], ["PTS", "scoring"], ["REB", "rebounding"], ["ORB", "rebounding"], ["DRB", "rebounding"], ["AST", "playmaking"], ["STL", "defense"], ["BLK", "defense"], ["TOV", "playmaking"], ["PF", "defense"], ["FG", "shooting"], ["3P", "shooting"], ["FT", "shooting"], ["+/−", "impact"]];
/** Dicen cómo juega, no si lo hace bien: sin barra de bueno o malo. */
const STYLE = new Set(["usg", "threeRate", "unassisted"]);
const ADVANCED: [Family, string[]][] = [["impact", ["bpm", "obpm", "dbpm", "vorp", "per", "ws", "ws48", "netRtg", "onOff"]], ["scoring", ["pts36", "usg", "ftaRate", "unassisted"]], ["shooting", ["ts", "rTS", "efg", "rimPct", "midPct", "threeRate"]], ["playmaking", ["astPct", "astTo", "astPts36", "tovPct"]], ["rebounding", ["rebPct", "orebPct", "drebPct"]], ["defense", ["defRating", "stlPct", "blkPct", "stocks36", "dws"]]];

function SeasonTab({ player: p, players, season }: { player: NBAPlayer; players: NBAPlayer[]; season: string }) {
  const s = p.stats, t = p.totals, r = p.per36Stats, k36 = (x: number) => fmt((36 * x) / s.min), n = (x: Num) => (x === null || x === undefined ? "—" : x.toLocaleString("en-US")), c = p.clutch, rotation = players.filter(isRotation), pctile = (m: (typeof M)[string]) => percentileOf(m, m.get(p), rotation.map((x) => m.get(x)));
  const rows: [string, string[]][] = [
    ["Per game", [fmt(s.mpg), fmt(s.ppg), fmt(s.rpg), fmt(s.oreb), fmt(s.dreb), fmt(s.apg), fmt(s.spg), fmt(s.bpg), fmt(s.topg), fmt(s.pf), `${fmt(s.fgm)}-${fmt(s.fga)}`, `${fmt(s.fg3m)}-${fmt(s.fg3a)}`, `${fmt(s.ftm)}-${fmt(s.fta)}`, fmt(s.plusMinus, 1, true)]],
    ["Per 36 minutes", ["36", fmt(r.ppg), fmt(r.rpg), fmt(r.oreb), fmt(r.dreb), fmt(r.apg), fmt(r.spg), fmt(r.bpg), fmt(r.topg), k36(t.pf), `${k36(t.fgm)}-${k36(t.fga)}`, `${k36(t.tpm)}-${k36(t.tpa)}`, `${k36(t.ftm)}-${k36(t.fta)}`, s.plusMinus === null ? "—" : fmt((36 * s.plusMinus * s.gp) / s.min, 1, true)]],
    ["Totals", [n(s.min), n(t.pts), n(t.orb + t.drb), n(t.orb), n(t.drb), n(t.ast), n(t.stl), n(t.blk), n(t.tov), n(t.pf), `${n(t.fgm)}-${n(t.fga)}`, `${n(t.tpm)}-${n(t.tpa)}`, `${n(t.ftm)}-${n(t.fta)}`, s.plusMinus === null ? "—" : fmt(s.plusMinus * s.gp, 0, true)]],
  ];
  return (
    <div className="space-y-6">
      <Panel title={`${season} numbers`} note={`${s.gp} games${s.gs !== null && s.gs !== undefined ? `, ${s.gs} as a starter` : ""} · record when playing: ${Math.round(s.winPct * s.gp)}-${s.gp - Math.round(s.winPct * s.gp)}`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["sco", "ply", "reb", "def"] as const).map((k) => { const x = p.rating!.pillars[k], f = FAMILIES[({ sco: "scoring", ply: "playmaking", reb: "rebounding", def: "defense" } as const)[k]]; return <Tile key={k} big label={x.label} value={x.grade} color={f.color} icon={f.icon} percentile={x.pct} note={x.raw} />; })}
        </div>
        <Scroll><table className="mt-5 w-full min-w-[900px] text-sm">
          <thead><tr className="text-xs"><th className="py-2 text-left font-medium"><span className="sr-only">Basis</span></th>{BOX.map(([h, f]) => <th key={h} className="rounded-t-lg px-2 py-2.5 text-right font-black" style={f ? { color: FAMILIES[f].color, backgroundColor: `${FAMILIES[f].color}24` } : { color: "#cbd5e1" }}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(([label, v]) => <tr key={label} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="whitespace-nowrap py-2.5 pr-3 text-left font-bold text-white/90">{label}</th>{v.map((x, i) => { const f = BOX[i][1]; return <td key={i} className={`whitespace-nowrap px-2 py-3 text-right font-mono ${label === "Per game" ? "text-[15px] font-black text-white" : "text-white/80"}`} style={f ? { backgroundColor: `${FAMILIES[f].color}0d` } : undefined}>{x}</td>; })}</tr>)}</tbody>
        </table></Scroll>
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">{(["fgPct", "threePct", "ftPct"] as const).map((k, i) => <Tile key={k} big label={M[k].label} about={M[k].about} color={M[k].color} icon={M[k].icon} value={showMetric(M[k], M[k].get(p))} percentile={pctile(M[k])} rank={rankOf(rankPlayers(players, M[k]), p.id)} note={`${n([t.fgm, t.tpm, t.ftm][i])} of ${n([t.fga, t.tpa, t.fta][i])}`} to={rankingUrl("player", k, season)} />)}</div>
      </Panel>
      <Panel title="Advanced numbers" note="The place is among players who reach the league minimum; the bar compares with every rotation player. Tap a number for its full list.">
        <div className="mb-4"><TierLegend /></div>
        <div className="space-y-5">{ADVANCED.map(([family, keys]) => (
          <FamilyBlock key={family} family={family} score={averageOf(keys.filter((k) => !STYLE.has(k)).map((k) => pctile(M[k])))}>{keys.map((k) => <MetricTile key={k} metric={M[k]} value={M[k].get(p)} percentile={STYLE.has(k) ? null : pctile(M[k])} rank={rankOf(rankPlayers(players, M[k]), p.id)} to={rankingUrl("player", k, season)} />)}</FamilyBlock>
        ))}</div>
        {!hasPossessionData(season) && <p className="mt-4 text-sm text-muted-foreground">On-court ratings, shot zones and assisted baskets are only recorded since 2000-01.</p>}
      </Panel>
      {c && c.gp > 0 && <Panel title="Clutch" note="Last five minutes with the score within five points."><div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">{([["Games", c.gp, "clutch"], ["Record", `${c.wins}-${c.losses}`, "impact"], ["Points", c.pts, "scoring"], ["Points per game", fmt(c.ppg), "scoring"], ["Field goal %", c.fgPct === null ? "—" : `${fmt(c.fgPct)}%`, "shooting"], ["True shooting %", c.ts === null ? "—" : `${fmt(c.ts)}%`, "shooting"]] as [string, ReactNode, Family][]).map(([k, v, f]) => <Tile key={k} label={k} value={v} color={FAMILIES[f].color} icon={FAMILIES[f].icon} />)}</div></Panel>}
    </div>
  );
}

const Scroll = ({ children }: { children: ReactNode }) => <div className="-mx-5 overflow-x-auto px-5 md:-mx-7 md:px-7">{children}</div>;

// ── Percentiles ────────────────────────────────────────────────────────────────
const AXES: [string, string, string][] = [["Scoring", "Scoring", "pts36"], ["Efficiency", "Efficiency", "ts"], ["Playmaking", "Playmaking", "ast36"], ["Impact", "Impact", "bpm"], ["Defense", "Defense", "dbpm"], ["Rebounding", "Rebounding", "reb36"]];
function PercentilesTab({ player: p, season, color }: { player: NBAPlayer; season: string; color: string }) {
  const families = (Object.keys(FAMILIES) as Family[]).map((f) => ({ f, list: Object.values(M).filter((m) => m.family === f && m.percentile && p.percentiles[m.percentile] !== null && p.percentiles[m.percentile] !== undefined) })).filter((x) => x.list.length);
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <Panel title="Profile" note={`Percentiles against the rotation players of ${season} (15+ minutes, 40% of the games). The dashed ring is the average; the outer edge, the best.`} className="lg:sticky lg:top-24">
        <RadarPlot axes={AXES.map(([label, key, metric]) => ({ label, values: [p.percentiles[key] ?? null], text: [`${showMetric(M[metric], M[metric].get(p))} ${M[metric].short}`] }))} series={[{ name: p.name, color }]} max={360} />
        {p.rating?.provisional && <p className="mt-3 text-sm text-amber-300">Few minutes so far: these percentiles can still change a lot.</p>}
      </Panel>
      <Panel title="Every percentile" note="100 is always the best, also where lower numbers are better (turnovers, defensive rating).">
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">{families.map(({ f, list }) => <div key={f}><h3 className="mb-1 flex items-center gap-2 text-sm font-black text-white"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: FAMILIES[f].color }} />{FAMILIES[f].label}</h3>{list.map((m) => <PercentileRow key={m.key} label={m.label} value={showMetric(m, m.get(p))} percentile={p.percentiles[m.percentile!]} hint={m.about} />)}</div>)}</div>
      </Panel>
    </div>
  );
}

// ── Tiros ──────────────────────────────────────────────────────────────────────
const ZONES = [["rim", "At the rim (0–4 ft)", 2], ["shortMid", "Short mid-range (4–14 ft)", 2], ["longMid", "Long mid-range (14 ft to the arc)", 2], ["corner3", "Corner threes", 3], ["arc3", "Threes above the break", 3]] as const;
function ShotsTab({ player: p, players, season }: { player: NBAPlayer; players: NBAPlayer[]; season: string }) {
  const chart = nbaService.hasShotCharts(season), { data, isError } = useShots("player", p.id, chart), z = p.shotZones;
  const league = useMemo(() => Object.fromEntries(ZONES.map(([k]) => [k, players.reduce(([m, a], q) => (q.shotZones ? [m + q.shotZones[k][0], a + q.shotZones[k][1]] : [m, a]), [0, 0])])), [players]), all = z ? ZONES.reduce((n, [k]) => n + z[k][1], 0) : 0, leagueAll = ZONES.reduce((n, [k]) => n + league[k][1], 0);
  const c = p.scoring;
  return (
    <div className="space-y-6">
      {chart && <Panel title="Shot chart" note="Every field goal attempt of this regular season, seen from behind the basket.">{data ? <ShotChart shots={data.shots} league={data.league} who={p.name} /> : isError ? <div className="py-10 text-center text-sm text-muted-foreground"><p>The shot chart could not be loaded.</p><RetryButton /></div> : <PageLoader label="Loading shots..." />}</Panel>}
      {z && all > 0 ? (
        <Panel title="Shot selection" note={`Where the shots come from and how many go in, against the league average of ${season}.`}>
          <Scroll><table className="w-full min-w-[620px] text-sm">
            <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Zone</th>{["Made", "Share of shots", "League share", "FG%", "League FG%", "Points per shot"].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}</tr></thead>
            <tbody>{ZONES.map(([k, label, value]) => { const [m, a] = z[k], [lm, la] = league[k]; return <tr key={k} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2.5 text-left font-bold text-white/90">{label}</th><td className="px-2 text-right font-mono text-muted-foreground">{m}/{a}</td><td className="px-2 text-right font-mono text-white">{fmt((100 * a) / all, 0)}%</td><td className="px-2 text-right font-mono text-muted-foreground">{fmt((100 * la) / leagueAll, 0)}%</td><td className="px-2 text-right font-mono font-bold text-white">{a ? `${fmt((100 * m) / a)}%` : "—"}</td><td className="px-2 text-right font-mono text-muted-foreground">{la ? `${fmt((100 * lm) / la)}%` : "—"}</td><td className="px-2 text-right font-mono text-white">{a ? fmt((value * m) / a, 2) : "—"}</td></tr>; })}</tbody>
          </table></Scroll>
        </Panel>
      ) : !chart && <EmptyState title={`No shot data for ${season}`}><p>Shot zones are recorded since 2000-01.</p></EmptyState>}
      <Panel title="Where the points come from">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">{([["Points on twos", c.pctPts2pt], ["Points on threes", c.pctPts3pt], ["Points on free throws", c.pctPtsFt], ["Twos assisted", c.pctAst2fgm], ["Threes assisted", c.pctAst3fgm], ["Baskets unassisted", c.pctFgmUast]] as [string, Num][]).map(([k, v]) => <Tile key={k} label={k} value={v === null || v === undefined ? "—" : `${fmt(v)}%`} color={FAMILIES[/Points/.test(k) ? "scoring" : "playmaking"].color} />)}</div>
      </Panel>
    </div>
  );
}

// ── Partidos ───────────────────────────────────────────────────────────────────
const mean = (games: any[], k: string) => games.reduce((n, g) => n + g[k], 0) / games.length;
/** Medias de unos partidos. El TS% sale de las sumas, no de promediar porcentajes. */
const summary = (games: any[]) => ({ n: games.length, pts: mean(games, "pts"), reb: mean(games, "reb"), ast: mean(games, "ast"), ts: (100 * mean(games, "pts")) / (2 * (mean(games, "fga") + 0.44 * mean(games, "fta"))) });

function GamesTab({ player: p, teams, season }: { player: NBAPlayer; teams: NBATeam[]; season: string }) {
  const { data: log, isError } = useGameLog(p.id, season), [all, setAll] = useState(false);
  if (isError) return <EmptyState title="The games could not be loaded"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!log) return <PageLoader label="Loading games..." />;
  if (!log.length) return <EmptyState title={`No game-by-game data for ${season}`}><p>Past seasons are only available for players who are still in the league.</p></EmptyState>;
  const strong = new Set(teams.filter((t) => t.winPct >= 50).map((t) => t.abbreviation)), old = [...log].reverse(), has = (k: string) => log.some((g) => g[k] !== null && g[k] !== undefined);
  const pairs: [string, (g: any) => boolean, string, (g: any) => boolean][] = [["Home", (g) => g.isHome, "Road", (g) => !g.isHome], ["Wins", (g) => g.wl === "W", "Losses", (g) => g.wl === "L"], ["Against teams at .500 or better", (g) => strong.has(g.opponent), "Against losing teams", (g) => !strong.has(g.opponent)]];
  if (has("starter")) pairs.push(["Starting", (g) => g.starter, "Off the bench", (g) => !g.starter]);
  const splits = pairs.flatMap(([a, fa, b, fb]) => [[a, log.filter(fa)], [b, log.filter(fb)]] as [string, any[]][]).filter(([, g]) => g.length);
  return (
    <div className="space-y-6">
      <Panel title="Points, game by game" note="Each game and the average of the last five."><TrendLines labels={old.map((g) => `${formatDay(g.date)} ${g.isHome ? "vs" : "@"} ${g.opponent}`)} axis={old.map((g) => formatDay(g.date))} series={[{ name: "Points", color: SERIES[0], values: old.map((g) => g.pts) }, { name: "Last 5 games", color: SERIES[1], values: old.map((_, i) => (i < 4 ? null : mean(old.slice(i - 4, i + 1), "pts"))) }]} format={(v) => fmt(v, v % 1 ? 1 : 0)} from={0} /></Panel>
      <Panel title="Splits"><Scroll><table className="w-full min-w-[480px] text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Situation</th>{["Games", "PTS", "REB", "AST", "TS%"].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}</tr></thead><tbody>{splits.map(([label, g]) => { const x = summary(g); return <tr key={label} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2.5 text-left font-bold text-white/90">{label}</th><td className="px-2 text-right font-mono text-muted-foreground">{x.n}</td><td className="px-2 text-right font-mono text-white">{fmt(x.pts)}</td><td className="px-2 text-right font-mono text-white">{fmt(x.reb)}</td><td className="px-2 text-right font-mono text-white">{fmt(x.ast)}</td><td className="px-2 text-right font-mono text-white">{Number.isFinite(x.ts) ? `${fmt(x.ts)}%` : "—"}</td></tr>; })}</tbody></table></Scroll></Panel>
      <Panel title="Game log" note={`${log.length} regular season games. Tap a date for the box score.`}>
        <Scroll><table className="w-full min-w-[860px] text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground">{["Date", "Game", "Result"].map((h) => <th key={h} className="py-2 pr-3 text-left font-medium">{h}</th>)}{["MIN", "PTS", "REB", "AST", "STL", "BLK", "TOV", "FG", "3P", "FT", ...(has("plusMinus") ? ["+/−"] : [])].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody>{(all ? log : log.slice(0, 15)).map((g) => <tr key={g.gameId} className="border-b border-white/[0.05] last:border-0 hover:bg-white/[0.03]"><td className="whitespace-nowrap py-2.5 pr-3"><Link to={`/nba/games/${g.gameId}?tab=boxscore`} className="font-bold text-cyan-300 hover:underline">{formatDay(g.date)}</Link></td><td className="whitespace-nowrap pr-3 text-white/85">{g.isHome ? "vs" : "@"} {g.opponent}</td><td className="whitespace-nowrap pr-3"><span className={g.wl === "W" ? "font-bold text-emerald-400" : "font-bold text-rose-400"}>{g.wl}</span> <span className="font-mono text-xs text-muted-foreground">{g.score}</span></td>
            {[g.min, g.pts, g.reb, g.ast, g.stl, g.blk, g.tov, `${g.fgm}-${g.fga}`, `${g.fg3m}-${g.fg3a}`, `${g.ftm}-${g.fta}`, ...(has("plusMinus") ? [fmt(g.plusMinus, 0, true)] : [])].map((v, i) => <td key={i} className={`px-2 text-right font-mono ${i === 1 ? "font-black text-white" : "text-white/80"}`}>{v ?? "—"}</td>)}</tr>)}</tbody></table></Scroll>
        {!all && log.length > 15 && <button type="button" onClick={() => setAll(true)} className="mt-4 w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground transition-colors hover:text-white">Show all {log.length} games</button>}
      </Panel>
    </div>
  );
}

// ── Carrera ────────────────────────────────────────────────────────────────────
const HONOURS: [code: string, name: string, icon: LucideIcon][] = [["MVP-1", "Most Valuable Player", Crown], ["DPOY-1", "Defensive Player of the Year", Shield], ["6MOY-1", "Sixth Man of the Year", Medal], ["ROY-1", "Rookie of the Year", Award], ["MIP-1", "Most Improved Player", TrendingUp], ["CPOY-1", "Clutch Player of the Year", Target], ["NBA1", "All-NBA First Team", Trophy], ["NBA2", "All-NBA Second Team", Trophy], ["NBA3", "All-NBA Third Team", Trophy], ["AS", "All-Star", Star], ["DEF1", "All-Defensive First Team", Shield], ["DEF2", "All-Defensive Second Team", Shield]];
const TREND = ["ppg", "ts", "bpm", "ovr", "vorp"] as const;

function CareerTab({ id, career, season, active }: { id: string; career: Career; season: string; active: boolean }) {
  const [metric, setMetric] = useState<(typeof TREND)[number]>("ppg"), { data: extra } = useQuery({ queryKey: ["nba", "honours", id], queryFn: () => nbaService.getPlayerAwards(id), staleTime: Infinity, enabled: active }), rows = career.seasons, t = career.totals;
  const honours = HONOURS.map(([code, name, icon]) => ({ name, icon, seasons: rows.filter((r) => r.premios?.split(", ").includes(code)).map((r) => r.temporada) })).filter((h) => h.seasons.length);
  // ESPN añade los que no están en nuestro archivo: MVP de las Finales, del All-Star, de la Copa, mejores quintetos de novatos…
  for (const a of extra ?? []) if (/Finals|Cup|All-Star|Rookie (1st|2nd|First|Second)|All-Rookie/.test(a.name)) honours.push({ name: a.name, icon: Medal, seasons: [...a.seasons].sort() });
  if (!rows.length || !t) return <EmptyState icon={History} title="No NBA seasons yet"><p>This would be the first one.</p></EmptyState>;
  const per = (x: number) => fmt(x / t.gp), pct = (m: number, a: number) => (a ? `${fmt((100 * m) / a)}` : "—"), m = M[metric], cols = ["Age", "GP", "MIN", "PTS", "REB", "AST", "STL", "BLK", "FG%", "3P%", "FT%", "TS%", "USG%", "PER", "BPM", "WS", "VORP", "OVR"];
  return (
    <div className="space-y-6">
      <Panel title="Honours" note={honours.length ? undefined : "No major individual awards on record."}>
        {honours.length > 0 && <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{honours.map((h) => <li key={h.name} className="flex items-start gap-3 rounded-2xl border border-white/[0.06] p-4"><h.icon className="mt-1 h-5 w-5 shrink-0 text-amber-400" aria-hidden /><span><span className="block text-sm font-bold text-white">{h.seasons.length > 1 && <span className="mr-1.5 font-mono text-lg font-black text-amber-300">{h.seasons.length}×</span>}{h.name}</span><span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{h.seasons.join(", ")}</span></span></li>)}</ul>}
      </Panel>
      {rows.length > 1 && <Panel title="Season by season" actions={<Tabs small label="Metric" value={metric} onChange={(k) => setMetric(k)} items={TREND.map((k) => ({ id: k, label: M[k].short }))} />}><TrendLines labels={rows.map((r) => r.temporada)} series={[{ name: m.label, color: m.color, values: rows.map((r) => r[metric]) }]} format={(v) => showMetric(m, v)} reference={metric === "bpm" ? { value: 0, label: "average player" } : undefined} /></Panel>}
      <Panel title="Career table" note={rows[0].temporada === "1996-97" ? "Our data starts in 1996-97: earlier seasons, if any, are not included." : undefined}>
        <Scroll><table className="w-full min-w-[1080px] text-sm">
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 pr-3 text-left font-medium">Season</th><th className="py-2 pr-3 text-left font-medium">Team</th>{cols.map((h) => <th key={h} className="px-1.5 py-2 text-right font-medium">{h}</th>)}<th className="py-2 pl-3 text-left font-medium">Awards and votes</th></tr></thead>
          <tbody>{[...rows].reverse().map((r) => <tr key={r.temporada} className={`border-b border-white/[0.05] ${r.temporada === season ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"}`}><td className="whitespace-nowrap py-2.5 pr-3"><Link to={playerUrl(id, r.temporada)} className="font-bold text-cyan-300 hover:underline">{r.temporada}</Link></td><td className="whitespace-nowrap pr-3 text-white/85">{r.equipo}</td>
            {[r.edad ?? "—", r.gp, fmt(r.mpg), fmt(r.ppg), fmt(r.rpg), fmt(r.apg), fmt(r.spg), fmt(r.bpg), fmt(r.fgPct), fmt(r.threePct), fmt(r.ftPct), fmt(r.ts), fmt(r.usg), fmt(r.per), fmt(r.bpm, 1, true), fmt(r.ws), fmt(r.vorp), r.ovr].map((v, i) => <td key={i} className={`px-1.5 text-right font-mono ${i === 3 ? "font-black text-white" : "text-white/80"}`}>{v}</td>)}<td className="min-w-[130px] pl-3 text-xs leading-relaxed text-muted-foreground">{r.premios ?? ""}</td></tr>)}</tbody>
          <tfoot><tr className="font-bold"><th scope="row" colSpan={3} className="py-3 text-left text-white">Career average</th>{[t.gp.toLocaleString("en-US"), per(t.min), per(t.pts), per(t.reb), per(t.ast), per(t.stl), per(t.blk), pct(t.fgm, t.fga), pct(t.tpm, t.tpa), pct(t.ftm, t.fta), pct(t.pts, 2 * (t.fga + 0.44 * t.fta))].map((v, i) => <td key={i} className="px-1.5 text-right font-mono text-white">{v}</td>)}<td colSpan={7} /></tr></tfoot>
        </table></Scroll>
        <p className="mt-3 text-xs text-muted-foreground">Votes: MVP-3 means third in the MVP voting. AS: All-Star. NBA1 to NBA3: All-NBA teams. DEF1 and DEF2: All-Defensive teams. Regular season only.</p>
      </Panel>
    </div>
  );
}
