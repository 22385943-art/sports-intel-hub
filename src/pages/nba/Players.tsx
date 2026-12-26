import { memo, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { DataError, InjuryTag, PageHeader, PlayerFace, playerUrl, ProfileTag, RatingHex, TeamLogo } from "@/components/nba/common";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader } from "@/components/shared/States";
import { useInjuries, useLeague } from "@/hooks/useNba";
import { matches } from "@/lib/search";
import { availableSeasons, currentSeason, isRotation, playerProfile, PLAYER_METRICS as M, rankPlayers, showMetric, type InjuryReport, type NBAPlayer } from "@/services/sports/nbaService";

const PER_PAGE = 48;
const SORTS = ["ovr", "ppg", "rpg", "apg", "bpm", "per", "vorp", "ws", "ts", "usg", "stocks36", "mpg"];
/** Base/escolta, alero/ala-pívot o pívot, venga la posición escrita como venga. */
const GROUPS: Record<string, (position: string) => boolean> = { Guards: (p) => /G/.test(p), Forwards: (p) => /F/.test(p), Centers: (p) => /C/.test(p) };

export default function NBAPlayers() {
  const [params, setParams] = useSearchParams(), get = (k: string) => params.get(k) ?? "";
  const season = availableSeasons().includes(get("season")) ? get("season") : currentSeason(), sort = SORTS.includes(get("sort")) ? get("sort") : "ovr", team = get("team"), group = GROUPS[get("position")] ? get("position") : "", rotation = get("rotation") === "1";
  const [query, setQuery] = useState(""), [count, setCount] = useState(PER_PAGE), { data, isError } = useLeague(season), { data: injuries } = useInjuries();
  const set = (k: string, v: string) => { setCount(PER_PAGE); setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true }); };

  const list = useMemo(() => {
    if (!data) return [];
    // Primero, ordenados por la métrica elegida; al final, quienes no tienen ese dato (o no han jugado), por orden alfabético.
    const ranked = rankPlayers(data.players, M[sort], true).map((r) => r.item), have = new Set(ranked.map((p) => p.id)), rest = data.players.filter((p) => !have.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
    return [...ranked, ...rest].filter((p) => (!query || matches(p.name, query)) && (!team || p.teams.includes(team) || p.teamId === team) && (!group || GROUPS[group](p.position ?? "")) && (!rotation || isRotation(p)));
  }, [data, sort, query, team, group, rotation]);

  if (isError) return <DataError season={season} />;
  if (!data) return <PageLoader />;
  const control = "rounded-xl border border-white/[0.08] bg-[#030712] px-4 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-500/50", current = season === currentSeason();
  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-12">
      <PageHeader kicker={`${season} season`} title="Players" actions={<SeasonSelect value={season} onChange={(s) => set("season", s === currentSeason() ? "" : s)} />}>
        Everyone who played{current ? " or is on a roster this season" : ` in ${season}`}. Ratings go from 58 to 99; a “~” means few minutes, so the rating can still change a lot.
      </PageHeader>
      <div className="grid gap-3 rounded-3xl border border-white/[0.06] bg-[#050914]/80 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
        <label className="relative"><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setCount(PER_PAGE); }} placeholder="Search player..." aria-label="Search player" className={`${control} w-full pl-11 placeholder:text-muted-foreground`} /></label>
        <select value={team} onChange={(e) => set("team", e.target.value)} aria-label="Team" className={`${control} cursor-pointer`}><option value="">All teams</option>{data.teams.map((t) => t.abbreviation).sort().map((t) => <option key={t}>{t}</option>)}</select>
        <select value={group} onChange={(e) => set("position", e.target.value)} aria-label="Position" className={`${control} cursor-pointer`}><option value="">All positions</option>{Object.keys(GROUPS).map((g) => <option key={g}>{g}</option>)}</select>
        <select value={sort} onChange={(e) => set("sort", e.target.value === "ovr" ? "" : e.target.value)} aria-label="Sort by" className={`${control} cursor-pointer`}>{SORTS.map((k) => <option key={k} value={k}>Sort: {M[k].label}</option>)}</select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-white/90" title="At least 15 minutes per game and 40% of the team's games"><input type="checkbox" checked={rotation} onChange={(e) => set("rotation", e.target.checked ? "1" : "")} className="h-4 w-4 accent-cyan-500" />Rotation only</label>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">{list.length} {list.length === 1 ? "player" : "players"}</p>
      {list.length ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{list.slice(0, count).map((p) => <li key={p.id}><PlayerCard player={p} season={season} sort={sort} injury={current ? injuries?.byPlayer.get(p.id) : undefined} /></li>)}</ul>
      ) : <EmptyState title="Nobody matches those filters" />}
      {list.length > count && <button type="button" onClick={() => setCount(count + PER_PAGE)} className="mx-auto block rounded-2xl border border-white/10 px-8 py-3 text-sm font-bold text-white hover:bg-white/[0.06] transition-colors">Show {Math.min(PER_PAGE, list.length - count)} more</button>}
    </div>
  );
}

const PlayerCard = memo(function PlayerCard({ player: p, season, sort, injury }: { player: NBAPlayer; season: string; sort: string; injury?: InjuryReport }) {
  const m = M[sort];
  return (
    <Link to={playerUrl(p.id, season)} className="group flex h-full flex-col rounded-3xl border border-white/[0.06] bg-[#050914]/80 p-4 transition-colors hover:border-white/20">
      <span className="flex items-start gap-3">
        <PlayerFace player={p} className="h-14 w-14" />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold leading-snug text-white group-hover:text-cyan-300">{p.name}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs font-bold text-muted-foreground"><TeamLogo team={p.teamId} className="h-4 w-4" />{p.teamId}{p.position && ` · ${p.position}`}{p.age !== null && ` · ${p.age}`}</span>
          <span className="mt-2 flex flex-wrap gap-1.5"><ProfileTag profile={playerProfile(p)} /><InjuryTag injury={injury} /></span>
        </span>
        {sort === "ovr" || p.ghostPlayer ? <RatingHex rating={p.rating} /> : <span className="shrink-0 text-right"><span className="block font-mono text-lg font-black" style={{ color: m.color }}>{showMetric(m, m.get(p))}</span><span className="text-[11px] font-bold text-muted-foreground">{m.short}</span></span>}
      </span>
      {p.ghostPlayer ? <span className="mt-4 block border-t border-white/[0.06] pt-3 text-xs text-muted-foreground">Has not played this season</span> : (
        <span className="mt-4 grid grid-cols-4 gap-2 border-t border-white/[0.06] pt-3 text-center">
          {Object.values(p.rating!.pillars).map((x) => <span key={x.label} title={x.raw}><span className="block text-[11px] font-bold text-muted-foreground">{x.label}</span><span className={`block font-mono text-base font-black ${(x.pct ?? 0) >= 75 ? "text-emerald-400" : "text-white"}`}>{x.grade}</span></span>)}
        </span>
      )}
    </Link>
  );
});
