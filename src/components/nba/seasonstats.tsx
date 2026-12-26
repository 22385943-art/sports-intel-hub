/** Con qué medias acabará cada jugador la temporada y quién será el líder de cada estadística. */
import { useMemo, useState } from "react";
import { Crown, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, PageLoader } from "@/components/shared/States";
import { useSeasonStats } from "@/hooks/useNba";
import { useWide } from "@/hooks/useWide";
import { plain } from "@/lib/search";
import { cn } from "@/lib/utils";
import { BOX_STATS, FAMILIES, likely, nbaService, type BoxStat, type Family, type SeasonLine } from "@/services/sports/nbaService";
import { Panel, PlayerFace, playerUrl, Tabs, TeamLogo } from "./common";
import { one } from "./playerforecast";

const FAMILY: Record<BoxStat, Family> = { pts: "scoring", reb: "rebounding", ast: "playmaking", tpm: "shooting", stl: "defense", blk: "defense", tov: "playmaking" }, RACES: BoxStat[] = ["pts", "reb", "ast", "tpm", "stl", "blk"];
const whole = (x: number) => Math.round(x).toLocaleString("en-US");

export function SeasonStats() {
  const { data, isError } = useSeasonStats(), [stat, setStat] = useState<BoxStat>("pts"), [mode, setMode] = useState<"avg" | "total">("avg"), [query, setQuery] = useState(""), [n, setN] = useState(25), wide = useWide();
  const rows = useMemo(() => { const q = plain(query), l = (data?.players ?? []).filter((p) => !q || plain(`${p.name} ${p.team}`).includes(q)), v = (p: SeasonLine) => (mode === "total" ? p.end[stat] * p.finalGames : p.end[stat]); return [...l].sort((a, b) => v(b) - v(a)); }, [data, query, stat, mode]);
  if (isError) return <EmptyState title="The player projections could not be loaded" />;
  if (!data) return <PageLoader label="Loading player projections..." />;
  const color = FAMILIES[FAMILY[stat]].color, info = BOX_STATS.find((s) => s.id === stat)!, top = Math.max(...data.players.map((p) => p.high[stat])), exam = data.exam, x = (v: number) => `${(100 * v) / top}%`;
  return (
    <>
      <Panel title="Who will lead the league?" note="Chance of finishing first in each stat, counting the games each one may miss and the league's minimum (58 games, or its equivalent in points, rebounds, assists, steals or blocks).">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{RACES.map((k) => { const { color: c, icon: Icon } = FAMILIES[FAMILY[k]], best = [...data.players].sort((a, b) => b.leader[k] - a.leader[k] || b.end[k] - a.end[k]).slice(0, 4), first = best[0]; return first && (
          <section key={k} className="rounded-[1.75rem] border p-5" style={{ borderColor: `${c}59`, background: `radial-gradient(130% 120% at 0% 0%, ${c}47, ${c}12 50%, rgba(5,9,20,.55))` }}>
            <h3 className="flex items-center gap-2 text-sm font-black text-white"><Icon className="h-4 w-4" style={{ color: c }} aria-hidden />{BOX_STATS.find((s) => s.id === k)!.label}</h3>
            <Link to={playerUrl(first.id)} className="mt-4 flex items-center gap-4"><PlayerFace player={{ name: first.name, imageUrl: nbaService.getImageUrl(first.id) }} className="h-20 w-20 border-2" /><span className="min-w-0"><span className="flex items-center gap-1.5 text-xs font-bold text-amber-300"><Crown className="h-3.5 w-3.5" aria-hidden />Favorite</span><span className="block text-lg font-black leading-tight text-white">{first.name}</span><span className="mt-1 block font-mono text-2xl font-black" style={{ color: c }}>{likely(first.leader[k])}</span></span></Link>
            <p className="mt-3 text-xs text-white/75">Has {one(first.now[k])}, should finish at <strong className="font-mono text-white">{one(first.end[k])}</strong></p>
            <ol className="mt-3 space-y-2 border-t border-white/10 pt-3">{best.slice(1).map((p) => <li key={p.id} className="flex items-center gap-2.5 text-sm"><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="h-8 w-8" /><Link to={playerUrl(p.id)} className="min-w-0 flex-1 truncate font-bold text-white hover:underline">{p.name}</Link><span className="font-mono text-xs text-muted-foreground">{one(p.end[k])}</span><span className="w-11 text-right font-mono font-black text-white">{likely(p.leader[k])}</span></li>)}</ol>
          </section>
        ); })}</div>
      </Panel>
      <Panel title="Where every player will finish" note="What they have done so far, plus what our game model expects from the games left. The range should hold 8 out of 10 cases."
        actions={<Tabs small label="Averages or totals" value={mode} onChange={(v) => setMode(v)} items={[{ id: "avg", label: "Per game" }, { id: "total", label: "Season totals" }]} />}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><Tabs small label="Stat" value={stat} onChange={(s) => setStat(s)} items={BOX_STATS.map((s) => ({ id: s.id, label: s.short }))} />
          <label className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm text-white focus-within:border-primary/50"><Search className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="sr-only">Find a player or team</span><input value={query} onChange={(e) => { setQuery(e.target.value); setN(25); }} placeholder="Player or team" className="w-36 bg-transparent outline-none placeholder:text-muted-foreground" /></label></div>
        <table className="w-full table-fixed text-sm"><caption className="sr-only">{info.label}: today and projected at the end of the season</caption>
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-[46%] pb-2 text-left font-medium sm:w-[32%]">Player</th><th className="hidden pb-2 text-right font-medium sm:table-cell" title="Games played today and projected">Games</th><th className="pb-2 text-right font-medium">Today</th><th className="pb-2 text-right font-bold" style={{ color }}>Final</th>{wide && mode === "avg" && <th className="w-[30%] pb-2 pl-6 text-left font-medium">Range</th>}</tr></thead>
          <tbody>{rows.slice(0, n).map((p, i) => { const now = p.now[stat], end = p.end[stat], d = end - now; return (
            <tr key={p.id} className="border-b border-white/[0.05] last:border-0 hover:bg-white/[0.03]"><th scope="row" className="py-2.5 text-left font-normal"><Link to={playerUrl(p.id)} className="flex items-center gap-2.5"><span className="hidden w-6 shrink-0 text-right font-mono text-xs font-black text-white/50 sm:block">{i + 1}</span><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="h-10 w-10" /><span className="min-w-0"><span className="block truncate font-bold text-white" title={p.name}>{p.name}</span><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><TeamLogo team={p.team} className="h-4 w-4" />{p.team}<span className="sm:hidden">· {p.finalGames} games</span></span></span></Link></th>
              <td className="hidden text-right font-mono text-white/75 sm:table-cell">{p.games} → {p.finalGames}</td><td className="text-right font-mono text-white/75">{mode === "total" ? whole(now * p.games) : one(now)}</td>
              <td className="text-right font-mono"><span className="block text-base font-black text-white">{mode === "total" ? whole(end * p.finalGames) : one(end)}</span>{mode === "avg" && <span className={cn("block text-[11px]", Math.abs(d) < 0.05 ? "text-muted-foreground" : d > 0 !== (stat === "tov") ? "text-emerald-400" : "text-rose-400")}>{wide ? Math.abs(d) < 0.05 ? "same" : `${d > 0 ? "+" : "−"}${one(Math.abs(d))}` : `${one(p.low[stat])}–${one(p.high[stat])}`}</span>}</td>
              {wide && mode === "avg" && <td className="pl-6"><span className="flex items-center gap-3"><span className="w-9 text-right font-mono text-xs text-muted-foreground">{one(p.low[stat])}</span><span className="relative h-2.5 flex-1 rounded-full bg-white/[0.06]"><span className="absolute inset-y-0 rounded-full" style={{ left: x(p.low[stat]), width: x(p.high[stat] - p.low[stat]), background: `linear-gradient(90deg, ${color}80, ${color})` }} /><span className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" style={{ left: x(end) }} /></span><span className="w-9 font-mono text-xs text-muted-foreground">{one(p.high[stat])}</span></span></td>}</tr>
          ); })}</tbody></table>
        {n < rows.length && <button type="button" onClick={() => setN(n + 25)} className="mt-4 text-sm font-bold text-cyan-400 hover:underline">Show more</button>}
        {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">Nobody matches. Players need five games and eight minutes a night.</p>}
      </Panel>
      <Panel title="How good is this?" note={`Tested on ${exam.cases.toLocaleString("en-US")} cases from ${exam.from} to ${exam.to}, learning only from earlier seasons.`}>
        <p className="max-w-4xl text-sm leading-relaxed text-white/85">A player's average moves little once the season is under way, so today's number is already hard to beat: with 30 games played we miss the final scoring average by {exam.at30.pts.error.toFixed(1)} points and simply keeping today's average misses it by {exam.at30.pts.average.toFixed(1)}. We do improve on it in steals ({exam.at30.stl.error.toFixed(2)} against {exam.at30.stl.average.toFixed(2)}), blocks ({exam.at30.blk.error.toFixed(2)} against {exam.at30.blk.average.toFixed(2)}) and games played ({exam.games.error.toFixed(1)} against {exam.games.pace.toFixed(1)}). The range is the useful part: it held {Math.round(100 * exam.at30.pts.inside)}% of the final scoring averages.</p>
      </Panel>
    </>
  );
}
