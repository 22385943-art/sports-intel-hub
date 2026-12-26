import { useMemo, useState } from "react";
import { Grid3x3, ListOrdered, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { LineupCard, LineupGrid, type LineupKey } from "@/components/nba/lineups";
import { PageHeader, Panel, PlayerFace, playerUrl, Tabs } from "@/components/nba/common";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useLeague, useLineups } from "@/hooks/useNba";
import { plain } from "@/lib/search";
import { cn } from "@/lib/utils";
import { availableSeasons, currentSeason, fmt, hasLineups, type NBAPlayer, type NBATeam, type Num } from "@/services/sports/nbaService";

type Lineup = NonNullable<ReturnType<typeof useLineups>["data"]>[number];
type SortKey = "netRtg" | "min" | "offRtg" | "defRtg" | "plusMinus" | "tsPct" | "pace";
const SORTS: { id: SortKey; label: string; low?: boolean }[] = [{ id: "netRtg", label: "Net rating" }, { id: "offRtg", label: "Offensive rating" }, { id: "defRtg", label: "Defensive rating", low: true }, { id: "plusMinus", label: "Plus-minus" }, { id: "min", label: "Minutes" }, { id: "tsPct", label: "True shooting" }, { id: "pace", label: "Pace" }];
const SIZES = [2, 3, 4, 5], STEPS = [10, 25, 50, 75, 100, 150, 200, 300, 400, 500, 750, 1000, 1500];
const VIEWS = [{ id: "list", label: "Ranking", icon: ListOrdered }, { id: "matrix", label: "Pair map", icon: Grid3x3 }] as const;
const box = "rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm font-bold text-white focus-within:border-primary/50";

export default function NBALineups() {
  const [params, setParams] = useSearchParams(), seasons = availableSeasons().filter(hasLineups), season = seasons.includes(params.get("season") ?? "") ? params.get("season")! : currentSeason();
  const { data: league } = useLeague(season), teams = [...(league?.teams ?? [])].sort((a, b) => a.name.localeCompare(b.name)), team = (params.get("team") ?? "").toUpperCase(), club = teams.find((t) => t.abbreviation === team);
  const view = params.get("view") === "matrix" ? "matrix" : "list", size = view === "matrix" ? 2 : SIZES.includes(Number(params.get("size"))) ? Number(params.get("size")) : 5, query = params.get("q") ?? "";
  // De un solo equipo se ven primero sus grupos más usados; en toda la liga, los que mejor funcionan.
  const usual = SORTS.find((s) => s.id === (team ? "min" : "netRtg"))!, sort = SORTS.find((s) => s.id === params.get("sort")) ?? usual;
  const { data, isError } = useLineups("all", size, season), [count, setCount] = useState(24);
  const set = (changes: Record<string, string>) => { setCount(24); setParams((p) => { for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true }); };
  const pool = useMemo(() => { const words = plain(query).split(/[\s,]+/).filter(Boolean); return (data ?? []).filter((l) => (!team || l.team === team) && words.every((w) => l.players.some((p) => plain(p.name).includes(w)))); }, [data, team, query]);
  // El mínimo por defecto se adapta a lo que va de temporada: el más alto que deje una lista con sentido.
  const steps = STEPS.filter((s) => pool.some((l) => l.min >= s)), auto = [...steps].reverse().find((s) => pool.filter((l) => l.min >= s).length >= (team || query ? 8 : 40)) ?? steps[0] ?? STEPS[0], min = steps.includes(Number(params.get("min"))) ? Number(params.get("min")) : auto;
  const rows = useMemo(() => pool.filter((l) => l.min >= min && l[sort.id] !== null).sort((a, b) => (sort.low ? 1 : -1) * ((a[sort.id] ?? 0) - (b[sort.id] ?? 0))), [pool, min, sort]);

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 pb-12">
      <PageHeader kicker={`${season} regular season`} title="Lineups" actions={<SeasonSelect value={season} seasons={seasons} onChange={(s) => set({ season: s === currentSeason() ? "" : s, min: "" })} />}>What each group of players does together, per 100 possessions. A small group of minutes can fool you: raise the minimum to trust the ranking.</PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label="View" value={view} onChange={(v) => set({ view: v === "list" ? "" : v, size: "", min: "", team: v === "matrix" && !team ? league?.teams.slice().sort((a, b) => b.netRtg - a.netRtg)[0]?.abbreviation ?? "" : team })} items={VIEWS.map((v) => ({ ...v }))} />
        {view === "list" && <Tabs label="Players in the group" value={String(size)} onChange={(v) => set({ size: v === "5" ? "" : v, min: "" })} items={SIZES.map((n) => ({ id: String(n), label: `${n} players` }))} />}
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:flex-wrap">
        <label className={box}><span className="sr-only">Team</span><select value={club ? team : ""} onChange={(e) => set({ team: e.target.value, min: "" })} className="w-full cursor-pointer bg-transparent outline-none">{view === "list" && <option value="" className="bg-[#030712]">All teams</option>}{teams.map((t) => <option key={t.id} value={t.abbreviation} className="bg-[#030712]">{t.name}</option>)}</select></label>
        {view === "list" && <>
          <label className={box}><span className="mr-2 hidden font-normal text-muted-foreground sm:inline">Order by</span><select value={sort.id} onChange={(e) => set({ sort: e.target.value === usual.id ? "" : e.target.value })} className="w-full cursor-pointer bg-transparent outline-none">{SORTS.map((s) => <option key={s.id} value={s.id} className="bg-[#030712]">{s.label}</option>)}</select></label>
          <label className={box}><span className="mr-2 hidden font-normal text-muted-foreground sm:inline">At least</span><select value={min} onChange={(e) => set({ min: e.target.value })} className="w-full cursor-pointer bg-transparent font-mono outline-none">{(steps.length ? steps : [min]).map((s) => <option key={s} value={s} className="bg-[#030712]">{s}+ min</option>)}</select></label>
          <label className={cn(box, "flex items-center gap-2")}><Search className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="sr-only">With these players</span><input value={query} onChange={(e) => set({ q: e.target.value, min: "" })} placeholder="With this player" className="w-full min-w-0 bg-transparent font-normal sm:w-36 outline-none placeholder:text-muted-foreground" /></label>
        </>}
        </div>
      </div>

      {isError ? <EmptyState title="The lineups could not be loaded"><p>Check your connection and try again.</p><RetryButton /></EmptyState>
        : !data || !league ? <PageLoader label="Loading lineups..." />
        : view === "matrix" ? (club ? <PairMap pairs={data.filter((l) => l.team === team)} league={data} team={club} players={league.players.filter((p) => (season === currentSeason() ? p.teamId === team : p.teams.includes(team)))} floor={Math.min(...data.map((l) => l.min))} season={season} name={club.name} /> : <EmptyState title="Choose a team"><p>The map shows every pair of a single team.</p></EmptyState>)
        : rows.length === 0 ? <EmptyState title="No lineup matches"><p>Try another player, another team or a lower minimum.</p></EmptyState>
        : <Panel title={`${rows.length} ${rows.length === 1 ? "group" : "groups"} with ${min}+ minutes`} note={data.length >= 1000 ? `From the ${data.length.toLocaleString("en-US")} most used groups in the league.` : undefined} actions={<p className="text-sm text-muted-foreground">Tap a group to see all its numbers</p>}>
          <LineupGrid ordered>{rows.slice(0, count).map((l, i) => <LineupCard key={l.id} lineup={l} pool={data} team={teams.find((t) => t.abbreviation === l.team)} season={season} rank={i + 1} showTeam={!club} extra={sort.id as LineupKey} />)}</LineupGrid>
          {rows.length > count && <button type="button" onClick={() => setCount(count + 48)} className="mt-5 w-full rounded-xl border border-white/10 py-3 text-sm font-bold text-white transition-colors hover:bg-white/[0.05]">Show more</button>}
        </Panel>}
    </div>
  );
}

/** De peor a mejor: rojo, gris, verde. La misma escala que los mapas de tiro. */
const heat = (net: number) => (net >= 10 ? "#10b981" : net >= 3 ? "#4ade80" : net > -3 ? "#94a3b8" : net > -10 ? "#fb7185" : "#ef4444");

/** Mapa de parejas de un equipo: qué diferencia saca con cada dos jugadores juntos en pista. */
function PairMap({ pairs, league, team, players, floor, season, name }: { pairs: Lineup[]; league: Lineup[]; team: NBATeam; players: NBAPlayer[]; floor: number; season: string; name: string }) {
  const [active, setActive] = useState<string | null>(null), list = players.filter((p) => !p.ghostPlayer).sort((a, b) => b.stats.min - a.stats.min).slice(0, 12), byKey = new Map(pairs.map((l) => [l.players.map((p) => p.id).sort().join("-"), l])), short = (p: NBAPlayer) => p.name.split(" ").slice(1).join(" ") || p.name;
  const find = (a: NBAPlayer, b: NBAPlayer) => byKey.get([a.id, b.id].sort().join("-")), chosen = active ? pairs.find((l) => l.id === active) : undefined;
  if (!list.length) return <EmptyState title={`No players of the ${name} with minutes`} />;
  const cell = (net: Num, minutes: number, title: string, key: string, id?: string) => <td key={key} className="p-0.5">{net === null || net === undefined ? <span className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/[0.05]" title={title} /> : <button type="button" onClick={() => setActive(id ?? null)} onMouseEnter={() => id && setActive(id)} title={title} aria-label={title} className={cn("flex h-11 w-14 flex-col items-center justify-center rounded-lg font-mono leading-tight text-[#050914]", !id && "border-2 border-white/60")} style={{ backgroundColor: heat(net) }}><span className="text-[13px] font-black">{fmt(net, 1, true)}</span><span className="text-[11px] opacity-80">{Math.round(minutes)}′</span></button>}</td>;
  return (
    <Panel title={`${name}: pair by pair`} note={`Net rating with both on the floor, and the minutes they have shared. The framed cells are each player's own number. Blank: fewer than ${floor} minutes together.`} actions={<p className="flex items-center gap-1.5 text-xs text-muted-foreground">Worse{[-12, -5, 0, 5, 12].map((v) => <span key={v} className="h-3 w-3 rounded-sm" style={{ backgroundColor: heat(v) }} />)}Better</p>}>
      <div className="-mx-5 overflow-x-auto px-5 md:-mx-7 md:px-7"><table className="border-separate border-spacing-0"><thead><tr><th className="sticky left-0 z-10 bg-[#070b16]"><span className="sr-only">Player</span></th>{list.map((p) => <th key={p.id} scope="col" className="w-14 pb-2 align-bottom"><PlayerFace player={p} className="mx-auto h-8 w-8" /><span className="mx-auto mt-1 block w-14 truncate px-0.5 text-center text-[11px] font-bold text-white/85" title={p.name}>{short(p)}</span></th>)}</tr></thead>
        <tbody>{list.map((a) => <tr key={a.id}><th scope="row" className="sticky left-0 z-10 bg-[#070b16] pr-3 text-left"><Link to={playerUrl(a.id, season)} className="block w-24 truncate text-sm font-bold text-white hover:text-cyan-300 sm:w-32" title={a.name}>{short(a)}</Link></th>
          {list.map((b) => { if (a.id === b.id) return cell(a.adv.netRtg, a.stats.min, `${a.name} on the floor: ${fmt(a.adv.netRtg, 1, true)} in ${Math.round(a.stats.min)} minutes`, b.id); const l = find(a, b); return l ? cell(l.netRtg, l.min, `${a.name} and ${b.name}: ${fmt(l.netRtg, 1, true)} in ${l.min} minutes`, b.id, l.id) : cell(null, 0, `${a.name} and ${b.name}: fewer than ${floor} minutes together`, b.id); })}</tr>)}</tbody></table></div>
      <ul className="mt-5">{chosen ? <LineupCard key={chosen.id} lineup={chosen} pool={league} team={team} season={season} start /> : <li className="text-sm text-muted-foreground">Point at a pair, or tap it, to see all its numbers.</li>}</ul>
    </Panel>
  );
}
