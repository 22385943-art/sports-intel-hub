/** El futuro de toda la liga: quién valdrá más, quién sube, quién baja y qué plantillas envejecen mejor. */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useFuture, useLeague } from "@/hooks/useNba";
import { fmt, likely, type NBAPlayer, type OutlookSeason, type PlayerFuture } from "@/services/sports/nbaService";
import { SERIES } from "./charts";
import { Panel, PlayerFace, Tabs, TeamLogo, teamUrl } from "./common";
import { Calibration } from "./forecast";

const VIEWS = [{ id: "best" as const, label: "Most wins" }, { id: "up" as const, label: "Biggest risers" }, { id: "down" as const, label: "Biggest drops" }, { id: "stars" as const, label: "All-Star chance" }];
const AGES = [{ id: "all" as const, label: "Any age", from: 0, to: 99 }, { id: "young" as const, label: "23 or younger", from: 0, to: 23 }, { id: "prime" as const, label: "24 to 29", from: 24, to: 29 }, { id: "old" as const, label: "30 or older", from: 30, to: 99 }];
/** Sin decimales y sin «menos cero». */
const whole = (v: number) => String(Math.round(v) || 0).replace("-", "−"), span = (r: [number, number, number]) => `${whole(r[1])} to ${whole(r[2])}`;
interface Row { p: NBAPlayer; f: PlayerFuture; s: OutlookSeason; age: number; change: number }

export function LeagueFuture() {
  const { data: file, isError } = useFuture(), { data: league } = useLeague(), [params, setParams] = useSearchParams(), [count, setCount] = useState(25);
  const years = useMemo(() => [...new Set([...(file?.players.values() ?? [])].flatMap((f) => f.seasons.map((s) => s.season)))].sort(), [file]);
  const year = years.includes(params.get("year") ?? "") ? params.get("year")! : years[0], view = VIEWS.find((v) => v.id === params.get("view"))?.id ?? "best", ages = AGES.find((a) => a.id === params.get("age")) ?? AGES[0];
  const set = (k: string, v: string, first: string) => { setCount(25); setParams((p) => { if (v === first) p.delete(k); else p.set(k, v); return p; }, { replace: true }); };
  // La edad de la lista es la que tienen esta temporada, aunque se parta de la anterior.
  const everyone = useMemo(() => (file && league ? league.players.filter((p) => p.active).flatMap((p): Row[] => { const f = file.players.get(p.id), s = f?.seasons.find((x) => x.season === year); return f && s ? [{ p, f, s, age: f.age + (Number(file.season.slice(0, 4)) - Number(f.from.slice(0, 4))), change: s.value[0] - f.value }] : []; }) : []), [file, league, year]);
  if (isError) return <EmptyState title="The projections could not be loaded"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!file || !league) return <PageLoader label="Loading projections..." />;
  const order = { best: (a: Row, b: Row) => b.s.value[0] - a.s.value[0], up: (a: Row, b: Row) => b.change - a.change, down: (a: Row, b: Row) => a.change - b.change, stars: (a: Row, b: Row) => b.s.allStar - a.s.allStar || b.s.value[0] - a.s.value[0] }[view];
  const rows = everyone.filter((r) => r.age >= ages.from && r.age <= ages.to).sort(order), shown = rows.slice(0, count), top = Math.max(...everyone.map((r) => r.s.value[2])), low = Math.min(0, ...shown.map((r) => r.s.value[1])), x = (v: number) => `${(100 * (v - low)) / (top - low)}%`;
  return (
    <div className="space-y-6">
      <Panel title={`Every player in ${year}`} note={<>Wins added over a full season compared with a player anyone could sign, in {year} and today. The bar holds 8 out of 10 cases and counts the risk of being out of the league. Tap a name to see the whole curve and who it is based on.</>}>
        <div className="mb-5 flex flex-wrap gap-3"><Tabs small label="Season" value={year} onChange={(v) => set("year", v, years[0])} items={years.map((y) => ({ id: y, label: y }))} /><Tabs small label="Order" value={view} onChange={(v) => set("view", v, "best")} items={VIEWS} /><Tabs small label="Age" value={ages.id} onChange={(v) => set("age", v, "all")} items={AGES} /></div>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-7 pb-2 text-left font-medium">#</th><th className="pb-2 text-left font-medium">Player</th><th className="pb-2 pl-2 text-right font-medium">Today</th><th className="whitespace-nowrap pb-2 pl-3 text-right font-medium">{year}</th><th className="hidden w-[20%] pb-2 pl-5 text-left font-medium lg:table-cell">Likely range</th><th className="hidden pb-2 pl-3 text-right font-medium md:table-cell">BPM</th><th className="hidden pb-2 pl-3 text-right font-medium md:table-cell">MIN</th><th className="hidden pb-2 pl-3 text-right font-medium md:table-cell">PTS</th><th className="hidden pb-2 pl-3 text-right font-medium sm:table-cell">In a rotation</th><th className="pb-2 pl-3 text-right font-medium">All-Star</th></tr></thead>
          <tbody>{shown.map(({ p, f, s, age }, i) => (
            <tr key={p.id} className="border-b border-white/[0.05] last:border-0 hover:bg-white/[0.03]">
              <td className="py-2 font-mono text-xs font-black text-white/50">{i + 1}</td>
              <th scope="row" className="text-left"><Link to={`/nba/players/${p.id}?tab=future`} className="group flex items-center gap-3"><PlayerFace player={p} /><span className="min-w-0"><span className="block font-bold text-white group-hover:text-cyan-300">{p.name}</span><span className="block text-xs font-medium text-muted-foreground">{p.teamId} · {age}{f.from !== file.season && <span className="hidden sm:inline"> · from {f.from}</span>}</span></span></Link></th>
              <td className="pl-2 text-right font-mono text-white/70">{fmt(f.value, 1)}</td><td className="pl-3 text-right font-mono font-black text-white">{fmt(s.value[0], 1)}<span className="block whitespace-nowrap text-[11px] font-normal text-muted-foreground lg:hidden">{span(s.value)}</span></td>
              <td className="hidden pl-5 lg:table-cell"><span className="flex items-center gap-3" title={`${fmt(s.value[1], 1)} to ${fmt(s.value[2], 1)} wins in 8 out of 10 cases`}><span className="relative block h-4 flex-1"><span className="absolute inset-x-0 top-1/2 h-px bg-white/10" /><span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ left: x(s.value[1]), width: `${(100 * (s.value[2] - s.value[1])) / (top - low)}%`, backgroundColor: SERIES[0], opacity: 0.55 }} /><span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#050914] bg-white" style={{ left: x(s.value[0]) }} /></span><span className="w-16 whitespace-nowrap text-right font-mono text-xs text-muted-foreground">{span(s.value)}</span></span></td>
              <td className="hidden pl-3 text-right font-mono text-white/85 md:table-cell">{fmt(s.impact, 1, true)}</td><td className="hidden pl-3 text-right font-mono text-white/85 md:table-cell">{fmt(s.minutes, 0)}</td><td className="hidden pl-3 text-right font-mono text-white/85 md:table-cell">{fmt(s.points)}</td><td className="hidden pl-3 text-right font-mono text-white/85 sm:table-cell">{likely(s.stays)}</td><td className="pl-3 text-right font-mono text-white">{likely(s.allStar)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="py-10 text-center text-sm text-muted-foreground">Nobody matches these filters.</p>}
        {rows.length > count && <button type="button" onClick={() => setCount(count + 50)} className="mt-4 w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground transition-colors hover:text-white">Show more players</button>}
      </Panel>
      <Rosters rows={everyone} year={year} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="How it works"><div className="space-y-3 text-sm leading-relaxed text-white/75">
          <p>For each player we look, among {file.pool.toLocaleString("en-US")} player seasons since 1996-97, for the 60 most alike: impact, minutes, age, shooting, passing, rebounding, defense, experience and whether they were going up or down. Then we see how much each of them changed afterwards, and give more weight to the closest ones.</p>
          <p>The average of those changes is the projection. How far apart they ended is the range. How many lost their place is the risk.</p>
          <p>We made {file.exam.projections.toLocaleString("en-US")} projections from the end of the seasons {file.exam.from} to {file.exam.to}, with only what was known then. In wins added, the average miss was {file.exam.stats.valor.model[0].toFixed(1)} one season later and {file.exam.stats.valor.model[4].toFixed(1)} after five; assuming nothing would change missed by {file.exam.stats.valor.same[0].toFixed(1)} and {file.exam.stats.valor.same[4].toFixed(1)}. It cannot see injuries, contracts or the draft.</p>
        </div></Panel>
        <Panel title="When we say 70%, does it happen 70%?" note="Chance of keeping a place in a rotation one to five seasons later."><Calibration rows={file.exam.stays} from={0} unit="cases" subject="kept their place" idle="Each dot groups players who had a similar chance. Bigger dot, more cases." /></Panel>
      </div>
    </div>
  );
}

/** Lo que daría la plantilla de hoy dentro de unos años, si nadie se moviera. */
function Rosters({ rows, year }: { rows: Row[]; year: string }) {
  const teams = useMemo(() => { const t = new Map<string, { team: string; now: number; then: number; best: Row }>(); for (const r of rows) { const x = t.get(r.p.teamId); if (!x) t.set(r.p.teamId, { team: r.p.teamId, now: r.f.value, then: r.s.value[0], best: r }); else { x.now += r.f.value; x.then += r.s.value[0]; if (r.s.value[0] > x.best.s.value[0]) x.best = r; } } return [...t.values()].sort((a, b) => b.then - a.then); }, [rows]);
  const top = Math.max(...teams.flatMap((t) => [t.now, t.then]), 1), rank = [...teams].sort((a, b) => b.now - a.now);
  return (
    <Panel title="Which rosters age best" note={<>Wins added in {year} by the players each team has today, if nobody moved. The white mark is what they add today; in brackets, the place each team takes today. Future draft picks and signings are not included.</>}>
      <ol className="grid grid-cols-1 gap-x-10 md:grid-cols-2 md:grid-flow-col md:grid-rows-[repeat(15,auto)]">{teams.map((t, i) => (
        <li key={t.team} className="grid grid-cols-[20px_70px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.05] py-2 text-sm" title={`${t.team}: ${fmt(t.then, 1)} wins added in ${year}, ${fmt(t.now, 1)} today`}>
          <span className="text-right font-mono text-xs font-black text-white/50">{i + 1}</span><Link to={teamUrl(t.team)} className="flex items-center gap-2 font-black text-white hover:text-cyan-300"><TeamLogo team={t.team} className="h-6 w-6" />{t.team}</Link>
          <span><span className="relative block h-2 rounded-full bg-white/[0.05]"><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(1, (100 * t.then) / top)}%`, backgroundColor: SERIES[0] }} /><span className="absolute -inset-y-1 w-0.5 rounded bg-white" style={{ left: `${Math.max(0, (100 * t.now) / top)}%` }} /></span><span className="mt-1 block truncate text-[11px] text-muted-foreground">{t.best.p.name} {fmt(t.best.s.value[0], 1)}</span></span>
          <span className="w-16 text-right font-mono font-black text-white">{whole(t.then)}<span className="ml-1.5 text-xs font-normal text-muted-foreground">({rank.indexOf(t) + 1})</span></span>
        </li>
      ))}</ol>
    </Panel>
  );
}
