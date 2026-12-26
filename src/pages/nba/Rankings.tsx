import { useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { DataError, Leaderboard, PageHeader, PlayerFace, playerUrl, rankingUrl, TeamLogo, teamUrl } from "@/components/nba/common";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader } from "@/components/shared/States";
import { useLeague } from "@/hooks/useNba";
import { matches } from "@/lib/search";
import NotFound from "@/pages/NotFound";
import { availableSeasons, currentSeason, FAMILIES, minimumText, PLAYER_METRICS, rankPlayers, rankTeams, showMetric, TEAM_METRICS, type Family, type Metric, type Ranked } from "@/services/sports/nbaService";

const PER_PAGE = 50;
/** Las métricas principales de cada familia; el resto aparece como enlace debajo. */
const MAIN: Record<"player" | "team", Partial<Record<Family, string[]>>> = {
  player: { scoring: ["ppg", "pts36", "usg", "fg3m", "ftaRate", "unassisted"], shooting: ["ts", "efg", "fgPct", "threePct", "ftPct", "rimPct"], playmaking: ["apg", "astPct", "astTo", "astPts36", "ast36", "tovPct"], rebounding: ["rpg", "orebPct", "drebPct"], defense: ["spg", "bpg", "dbpm", "stocks36", "dws", "defRating"], impact: ["ovr", "bpm", "per", "vorp", "si", "ws48"], clutch: ["clutchPts", "clutchPpg", "clutchTs"] },
  team: { impact: ["netRtg", "adjNet", "pace"], scoring: ["offRtg", "ppg", "ptsPaint", "ptsFb", "pts2ndChance", "ptsOffTov"], defense: ["defRtg", "oppPpg", "oppEfgPct", "opp3ptPct", "oppPtsPaint", "oppTov"], shooting: ["tsPct", "threePct", "ftPct"], playmaking: ["astPct", "astTo", "tovPct"], rebounding: ["rebPct", "orebPct", "drebPct"], clutch: ["clutchNetRtg", "clutchWinPct"] },
};

export default function Rankings() {
  const [params, setParams] = useSearchParams();
  const season = availableSeasons().includes(params.get("season") ?? "") ? params.get("season")! : currentSeason();
  const type = params.get("type") === "team" ? "team" : "player", key = params.get("metric");
  const { data, isError } = useLeague(season);
  const changeSeason = (s: string) => setParams((p) => { if (s === currentSeason()) p.delete("season"); else p.set("season", s); return p; });
  const picker = <SeasonSelect value={season} onChange={changeSeason} />;
  const catalog: Record<string, Metric<any>> = type === "team" ? TEAM_METRICS : PLAYER_METRICS;
  if (key && !catalog[key]) return <NotFound />;
  if (isError) return <DataError season={season} />;
  if (!data) return <PageLoader />;
  const { players, teams } = data;

  if (key) return <FullList key={`${type}-${key}-${season}`} type={type} metric={catalog[key]} rows={type === "team" ? rankTeams(teams, catalog[key]) : rankPlayers(players, catalog[key])} minimum={type === "player" ? minimumText(catalog[key], players) : null} season={season} picker={picker} />;

  return (
    <div className="mx-auto max-w-[1600px] space-y-12 pb-12">
      <PageHeader kicker={`${season} season`} title="League" accent="Rankings" actions={picker}>Every statistic with its full list. Players need the league minimum to be ranked.</PageHeader>
      {(["player", "team"] as const).map((t) => (
        <section key={t} className="space-y-10">
          <h2 className="border-b border-white/10 pb-4 text-3xl font-black uppercase tracking-tighter text-white">{t === "player" ? "Players" : "Teams"}</h2>
          {(Object.keys(MAIN[t]) as Family[]).map((family) => {
            const all = Object.values<Metric<any>>(t === "team" ? TEAM_METRICS : PLAYER_METRICS).filter((m) => m.family === family), main = MAIN[t][family]!, rest = all.filter((m) => !main.includes(m.key));
            return (
              <div key={family}>
                <h3 className="mb-4 flex items-center gap-3 text-base font-black uppercase tracking-[0.15em] text-white/80"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: FAMILIES[family].color }} />{FAMILIES[family].label}</h3>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">{main.map((k) => <Leaderboard key={k} type={t} metric={all.find((m) => m.key === k)!} players={players} teams={teams} season={season} />)}</div>
                {rest.length > 0 && <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">More:{rest.map((m) => <Link key={m.key} to={rankingUrl(t, m.key, season)} className="rounded-full border border-white/10 px-3 py-1.5 font-bold hover:border-white/30 hover:text-white transition-colors">{m.label}</Link>)}</p>}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

interface FullListProps { type: "player" | "team"; metric: Metric<any>; rows: Ranked<any>[]; minimum: string | null; season: string; picker: React.ReactNode }
function FullList({ type, metric: m, rows, minimum, season, picker }: FullListProps) {
  const [query, setQuery] = useState(""), [filter, setFilter] = useState(""), [page, setPage] = useState(1);
  const group = (x: any) => (type === "player" ? x.teamId : x.conference);
  const options = useMemo(() => [...new Set(rows.map((r) => group(r.item)))].sort(), [rows]);
  // El puesto es el de toda la liga, aunque se filtre por equipo o por nombre.
  const list = rows.map((r, i) => ({ ...r, rank: i + 1 })).filter(({ item }) => (!filter || group(item) === filter) && (!query || matches(item.name, query)));
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE)), shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const control = "rounded-xl border border-white/[0.08] bg-[#030712] px-4 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-500/50";
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <Link to={`/nba/rankings${season === currentSeason() ? "" : `?season=${season}`}`} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-white transition-colors"><ArrowLeft className="h-4 w-4" aria-hidden />All rankings</Link>
      <PageHeader kicker={`${season} · ${type === "player" ? "Players" : "Teams"}`} title={m.label} actions={picker}>
        <p>{m.about}{m.lowerIsBetter ? " Lower is better." : ""}</p>
        {minimum && <p className="mt-1">Minimum to be ranked: {minimum}.</p>}
      </PageHeader>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1"><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={type === "player" ? "Search player..." : "Search team..."} aria-label="Search" className={`${control} w-full pl-11 placeholder:text-muted-foreground`} /></label>
        <select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} aria-label={type === "player" ? "Team" : "Conference"} className={`${control} cursor-pointer`}>
          <option value="">{type === "player" ? "All teams" : "Both conferences"}</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
      {shown.length ? (
        <ol className="space-y-1.5 rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-3 md:p-6">
          {shown.map(({ item, value, rank }) => (
            <li key={item.id}>
              <Link to={type === "player" ? playerUrl(item.id, season) : teamUrl(item.abbreviation, season)} className="group flex items-center gap-3 md:gap-5 rounded-2xl border border-transparent px-3 md:px-5 py-2.5 hover:border-white/10 hover:bg-white/[0.04] transition-colors">
                <span className="w-9 text-center font-mono text-sm font-black text-white/50">{rank}</span>
                {type === "player" ? <PlayerFace player={item} className="h-11 w-11" /> : <TeamLogo team={item.abbreviation} className="h-10 w-10" />}
                <span className="min-w-0 flex-1"><span className="block truncate text-base font-bold text-white">{item.name}</span><span className="block text-xs font-bold text-muted-foreground">{type === "player" ? `${item.teamId} · ${item.stats.gp} games · ${item.stats.mpg} min` : `${item.conference} · ${item.wins}-${item.losses}`}</span></span>
                <span className="font-mono text-xl font-black" style={{ color: m.color }}>{showMetric(m, value)}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : <EmptyState title={rows.length ? "Nobody matches that search" : `${m.label} is not available for ${season}`}>{!rows.length && <p>Possession data starts in 2000-01 and clutch data in the current season.</p>}</EmptyState>}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Page {page} of {pages}</span>
          <span className="flex gap-2">{([[-1, ChevronLeft, "Previous page"], [1, ChevronRight, "Next page"]] as const).map(([d, Icon, label]) => <button key={d} type="button" aria-label={label} disabled={page + d < 1 || page + d > pages} onClick={() => { setPage(page + d); window.scrollTo({ top: 0 }); }} className="rounded-xl border border-white/10 p-3 hover:bg-white/[0.06] disabled:opacity-30 transition-colors"><Icon className="h-5 w-5" /></button>)}</span>
        </nav>
      )}
    </div>
  );
}
