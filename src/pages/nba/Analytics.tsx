import { useMemo, useState } from "react";
import { ArrowUpRight, Plus, Search, Sigma, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DotProfile, RadarPlot, ScatterPlot, SERIES } from "@/components/nba/charts";
import { DataError, PageHeader, PlayerFace, playerUrl, rankingUrl } from "@/components/nba/common";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { PageLoader } from "@/components/shared/States";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLeague, useRecords } from "@/hooks/useNba";
import { matches } from "@/lib/search";
import { availableSeasons, currentSeason, isRotation, minimumText, percentileOf, PLAYER_METRICS as M, qualifies, rankPlayers, showMetric, type NBAPlayer, type NBATeam, type Records } from "@/services/sports/nbaService";

/** Cómo se calcula cada métrica. La explicación en una frase está en el catálogo (metrics.ts). */
const FORMULAS: Record<string, { by: string; formula: string; note?: string }> = {
  si: { by: "Sports Intel Hub", formula: "SI+ = 100 + 4.5 × BPM + 1.5 × (PER − 15) + 0.5 × (TS% − league TS%)", note: "Our own index. The weights are ours, chosen so that 100 is an average player; it is a summary, not a prediction." },
  bpm: { by: "Daniel Myers, Basketball-Reference", formula: "BPM = Σ (coefficient × box-score stat per 100 possessions) + position and role adjustment + team adjustment", note: "The coefficients come from a regression on long-term plus/minus. The team adjustment makes the players of each team add up to the team's real rating." },
  per: { by: "John Hollinger", formula: "PER = (15 ÷ league average) × pace adjustment × (weighted sum of everything good − everything bad) ÷ minutes", note: "It rewards volume and says little about defense beyond steals, blocks and rebounds." },
  vorp: { by: "Basketball-Reference", formula: "VORP = (BPM + 2.0) × share of team minutes played × team games ÷ 82", note: "−2.0 is the level of a minimum-salary replacement. It grows with every game played." },
  ws: { by: "Justin Kubatko, after Dean Oliver", formula: "WS = offensive win shares + defensive win shares", note: "The credit handed out within a team adds up to roughly its number of wins." },
  ws48: { by: "Justin Kubatko, after Dean Oliver", formula: "WS/48 = win shares × 48 ÷ minutes" },
  netRtg: { by: "Possession data", formula: "NET = 100 × (points scored − points allowed) ÷ possessions, with the player on the floor", note: "It measures the five players on the floor, not one. Data since 2000-01." },
  onOff: { by: "Possession data", formula: "ON/OFF = net rating with the player on the floor − net rating with the player off it", note: "Only for players who spent the whole season with one team. Data since 2000-01." },
  usg: { by: "Dean Oliver", formula: "USG% = 100 × (FGA + 0.44 × FTA + TOV) × (team minutes ÷ 5) ÷ (minutes × (team FGA + 0.44 × team FTA + team TOV))" },
  ts: { by: "Standard", formula: "TS% = 100 × PTS ÷ (2 × (FGA + 0.44 × FTA))", note: "0.44 is the average number of possessions that each free throw uses." },
  efg: { by: "Standard", formula: "eFG% = 100 × (FGM + 0.5 × 3PM) ÷ FGA" },
  astPct: { by: "Dean Oliver", formula: "AST% = 100 × AST ÷ ((minutes ÷ (team minutes ÷ 5)) × team FGM − FGM)" },
};
const KEYS = Object.keys(FORMULAS), MAX_PLAYERS = 6;
const LEVELS: [keyof Records["niveles"][string], string][] = [["rotacion", "Rotation player"], ["allStar", "All-Star"], ["allNba", "All-NBA"], ["mvp", "MVP"]];

export default function NBAAnalytics() {
  const [params, setParams] = useSearchParams(), { data, isError } = useLeague(), { data: records } = useRecords();
  const open = params.get("metric"), show = (key: string | null) => setParams((p) => { if (key) p.set("metric", key); else p.delete("metric"); return p; }, { replace: true });
  if (isError) return <DataError />;
  if (!data) return <PageLoader />;
  return (
    <div className="mx-auto max-w-[1600px] space-y-10 pb-12">
      <PageHeader kicker={`${currentSeason()} season`} title="Advanced" accent="Metrics">What each number means, how it is calculated and who leads it. Below, compare any players in a chart.</PageHeader>
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {KEYS.map((k) => {
          const m = M[k], leader = rankPlayers(data.players, m)[0];
          return (
            <button key={k} type="button" onClick={() => show(k)} className="group flex flex-col rounded-3xl border border-white/[0.06] bg-white/[0.02] p-6 text-left hover:border-white/20 hover:bg-white/[0.04] transition-colors">
              <span className="flex items-center justify-between"><span className="rounded-lg border px-3 py-1 text-sm font-black" style={{ color: m.color, borderColor: `${m.color}55`, backgroundColor: `${m.color}14` }}>{m.short}</span><ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-white" aria-hidden /></span>
              <span className="mt-4 text-lg font-black text-white">{m.label}</span>
              <span className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">{m.about}</span>
              {leader && <span className="mt-4 flex items-center gap-3 border-t border-white/[0.06] pt-4"><PlayerFace player={leader.item} /><span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{leader.item.name}</span><span className="font-mono text-base font-black" style={{ color: m.color }}>{showMetric(m, leader.value)}</span></span>}
            </button>
          );
        })}
      </section>
      <Visualizer />
      {open && FORMULAS[open] && <MetricDialog metric={open} players={data.players} teams={data.teams} records={records} onClose={() => show(null)} />}
    </div>
  );
}

const Row = ({ rank, to, name, sub, value, color, mark }: { rank: number; to: string; name: string; sub: string; value: string; color: string; mark?: string }) => (
  <li><Link to={to} className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-white/[0.05] transition-colors">
    <span className="w-5 text-right font-mono text-xs font-black text-white/50">{rank}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}{mark && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">{mark}</span>}</span><span className="block text-xs text-muted-foreground">{sub}</span></span>
    <span className="font-mono text-sm font-black" style={{ color }}>{value}</span>
  </Link></li>
);

function MetricDialog({ metric, players, teams, records, onClose }: { metric: string; players: NBAPlayer[]; teams: NBATeam[]; records?: Records; onClose: () => void }) {
  const m = M[metric], f = FORMULAS[metric], [everyone, setEveryone] = useState(false), [group, setGroup] = useState("");
  const conference = new Map(teams.map((t) => [t.abbreviation, t.conference])), ranked = rankPlayers(players, m);
  const now = rankPlayers(players, m, everyone).filter(({ item }) => !group || item.teamId === group || conference.get(item.teamId) === group).slice(0, 10);
  // Las mejores temporadas incluyen a los de este año que ya entrarían en la lista.
  const cumulative = metric === "vorp" || metric === "ws";
  const seasons = records && [...records.temporadas[metric].map((r) => ({ id: r[0], name: r[1], season: r[2], team: r[3], value: r[4] })), ...ranked.slice(0, 10).map(({ item, value }) => ({ id: item.id, name: item.name, season: currentSeason(), team: item.teamId, value }))].sort((a, b) => b.value - a.value).slice(0, 10);
  const careers = records?.carreras[metric], levels = records?.niveles[metric], minimum = minimumText(m, players), select = "rounded-lg border border-white/10 bg-[#0b1220] px-2 py-1.5 text-xs font-bold text-white outline-none cursor-pointer";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="block max-h-[92vh] max-w-6xl overflow-y-auto rounded-3xl border-white/10 bg-[#070c17] p-6 md:p-8">
        <p className="text-xs font-bold text-muted-foreground">{m.short} · {f.by}</p>
        <DialogTitle className="mt-1 text-3xl font-black text-white">{m.label}</DialogTitle>
        <DialogDescription className="mt-2 max-w-3xl text-sm leading-relaxed">{m.about} {f.note}</DialogDescription>
        <div className="mt-6 overflow-x-auto rounded-2xl border border-white/[0.06] bg-black/30 p-5"><p className="mb-2 flex items-center gap-2 text-xs font-bold text-muted-foreground"><Sigma className="h-3.5 w-3.5" aria-hidden />How it is calculated</p><p className="min-w-max font-mono text-sm font-bold md:text-base" style={{ color: m.color }}>{f.formula}</p></div>
        {levels && <div className="mt-4 rounded-2xl border border-white/[0.06] p-5"><p className="mb-3 text-xs font-bold text-muted-foreground">What a typical season looks like at each level, {records!.desde} to {records!.hasta} (median)</p><dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{LEVELS.map(([k, label]) => <div key={k}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-mono text-xl font-black text-white">{showMetric(m, levels[k])}</dd></div>)}</dl></div>}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section>
            <h3 className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm font-black uppercase tracking-wider text-white">{currentSeason()}
              <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Team or conference" className={select}><option value="">Whole league</option><option value="East">East</option><option value="West">West</option>{[...conference.keys()].sort().map((t) => <option key={t}>{t}</option>)}</select>
            </h3>
            <ol>{now.map(({ item, value }, i) => <Row key={item.id} rank={i + 1} to={playerUrl(item.id)} name={item.name} sub={item.teamId} value={showMetric(m, value)} color={m.color} mark={qualifies(m, item) ? undefined : "small sample"} />)}</ol>
            {minimum && <label className="mt-3 flex cursor-pointer items-start gap-2 px-3 text-xs text-muted-foreground"><input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} className="mt-0.5 accent-cyan-500" />Include players below the minimum ({minimum})</label>}
            <Link to={rankingUrl("player", metric)} className="mt-3 inline-block px-3 text-xs font-bold text-cyan-400 hover:underline">Full list</Link>
          </section>
          <section>
            <h3 className="mb-3 text-sm font-black uppercase tracking-wider text-white">Best seasons since {records?.desde}</h3>
            <ol>{seasons?.map((r, i) => <Row key={`${r.id}-${r.season}`} rank={i + 1} to={playerUrl(r.id, r.season)} name={r.name} sub={`${r.season} · ${r.team}`} value={showMetric(m, r.value)} color="#34d399" mark={r.season === currentSeason() ? "so far" : undefined} />)}</ol>
          </section>
          <section>
            <h3 className="mb-3 text-sm font-black uppercase tracking-wider text-white">{cumulative ? "Career totals" : "Career averages"}</h3>
            <ol>{careers?.map((r, i) => <Row key={r[0]} rank={i + 1} to={playerUrl(r[0], r[3])} name={r[1]} sub={`${r[2]} to ${r[3]}`} value={showMetric(m, r[4])} color="#facc15" />)}</ol>
          </section>
        </div>
        <p className="mt-6 text-xs leading-relaxed text-muted-foreground">Lists built with our own data, which starts in {records?.desde}: earlier seasons, and the earlier part of careers that began before, are not counted. Career averages need {metric === "ts" || metric === "efg" ? "2,000 made field goals" : "15,000 minutes"} in that period{cumulative ? " (totals have no minimum)" : ""} and run through {records?.hasta}.</p>
      </DialogContent>
    </Dialog>
  );
}

/** Comparador gráfico: nube de puntos de toda la liga, perfil por puntos o radar. */
function Visualizer() {
  const [season, setSeason] = useState(currentSeason()), { data, isFetching } = useLeague(season), navigate = useNavigate();
  const [ids, setIds] = useState<string[] | null>(null), [form, setForm] = useState<"scatter" | "profile" | "radar">("scatter"), [x, setX] = useState("usg"), [y, setY] = useState("ts"), [query, setQuery] = useState("");
  const [metrics, setMetrics] = useState(["bpm", "ts", "usg", "astPct", "rebPct", "dbpm"]);
  const players = data?.players ?? [], pool = useMemo(() => players.filter(isRotation), [players]);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const chosen = (ids ?? rankPlayers(players, M.ovr).slice(0, 3).map((r) => r.item.id)).map((id) => byId.get(id)).filter((p): p is NBAPlayer => !!p);
  const series = chosen.map((p, i) => ({ name: p.name, color: SERIES[i] })), options = Object.values(M).filter((m) => m.family !== "clutch");
  const profile = metrics.map((k) => { const m = M[k], values = pool.map(m.get); return { label: m.short, hint: `${m.label}. ${m.about}`, values: chosen.map((p) => percentileOf(m, m.get(p), values)), text: chosen.map((p) => showMetric(m, m.get(p))) }; });
  const mean = (k: string) => { const v = pool.map(M[k].get).filter((n): n is number => n !== null); return v.reduce((a, b) => a + b, 0) / v.length; };
  const points = pool.concat(chosen.filter((p) => !pool.includes(p))).flatMap((p) => { const a = M[x].get(p), b = M[y].get(p), i = chosen.indexOf(p); return a === null || b === null ? [] : [{ id: p.id, name: p.name, x: a, y: b, color: i < 0 ? undefined : SERIES[i] }]; });
  const found = query.trim().length > 1 ? players.filter((p) => !p.ghostPlayer && !chosen.includes(p) && matches(p.name, query)).slice(0, 8) : [];
  const set = (list: NBAPlayer[]) => setIds(list.map((p) => p.id)), field = "rounded-xl border border-white/10 bg-[#0b1220] px-3 py-2 text-sm font-bold text-white outline-none focus:border-cyan-500/50 cursor-pointer";
  return (
    <section className="space-y-5 border-t border-white/10 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-3xl font-black uppercase italic tracking-tighter text-white">Compare in a chart</h2><p className="mt-1 text-sm text-muted-foreground">Up to {MAX_PLAYERS} players against the rotation players of the season (15+ minutes, 40% of the games).</p></div><SeasonSelect value={season} onChange={setSeason} seasons={availableSeasons()} /></div>

      <div className="flex flex-wrap items-center gap-3">
        {chosen.map((p, i) => <span key={p.id} className="flex items-center gap-2 rounded-full border bg-[#0b1220] py-1 pl-1 pr-2" style={{ borderColor: SERIES[i] }}><PlayerFace player={p} className="h-8 w-8" /><span className="text-sm font-bold text-white">{p.name}</span><button type="button" aria-label={`Remove ${p.name}`} onClick={() => set(chosen.filter((q) => q !== p))} className="rounded-full p-1 text-muted-foreground hover:bg-white/10 hover:text-white"><X className="h-3.5 w-3.5" /></button></span>)}
        {chosen.length < MAX_PLAYERS && <div className="relative">
          <label className="flex items-center gap-2 rounded-full border border-dashed border-white/20 px-4 py-2 text-sm text-muted-foreground focus-within:border-cyan-500/60"><Search className="h-4 w-4" aria-hidden /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add player..." aria-label="Add player" className="w-32 bg-transparent font-bold text-white outline-none placeholder:text-muted-foreground" /></label>
          {found.length > 0 && <ul className="absolute z-30 mt-2 w-72 overflow-hidden rounded-2xl border border-white/10 bg-[#0b1220] shadow-2xl">{found.map((p) => <li key={p.id}><button type="button" onClick={() => { set([...chosen, p]); setQuery(""); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.06]"><PlayerFace player={p} className="h-8 w-8" /><span className="flex-1 truncate text-sm font-bold text-white">{p.name}</span><span className="text-xs text-muted-foreground">{p.teamId}</span><Plus className="h-4 w-4 text-cyan-400" aria-hidden /></button></li>)}</ul>}
        </div>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Chart" className="flex rounded-2xl border border-white/[0.06] bg-[#030712]/80 p-1">{([["scatter", "League map"], ["profile", "Profile"], ["radar", "Radar"]] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={form === k} onClick={() => setForm(k)} className={`rounded-xl px-4 py-2 text-xs font-bold ${form === k ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white"}`}>{label}</button>)}</div>
        {form === "scatter" ? <>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Across<select value={x} onChange={(e) => setX(e.target.value)} className={field}>{options.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Up<select value={y} onChange={(e) => setY(e.target.value)} className={field}>{options.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        </> : <div className="flex flex-wrap gap-1.5">{options.map((m) => { const on = metrics.includes(m.key); return <button key={m.key} type="button" aria-pressed={on} title={m.label} onClick={() => setMetrics(on ? (metrics.length > 3 ? metrics.filter((k) => k !== m.key) : metrics) : metrics.length < 9 ? [...metrics, m.key] : metrics)} className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${on ? "border-cyan-400/60 bg-cyan-500/10 text-white" : "border-white/10 text-muted-foreground hover:text-white"}`}>{m.short}</button>; })}</div>}
      </div>

      <div className={`rounded-[2rem] border border-white/[0.06] bg-[#050914] p-4 md:p-8 transition-opacity ${isFetching ? "opacity-50" : ""}`}>
        {!data ? <PageLoader /> : !chosen.length && form !== "scatter" ? <p className="py-20 text-center text-sm text-muted-foreground">Add a player to start.</p>
          : form === "scatter" ? <ScatterPlot points={points} xLabel={M[x].label} yLabel={M[y].label} formatX={(v) => showMetric(M[x], v)} formatY={(v) => showMetric(M[y], v)} average={points.length ? { x: mean(x), y: mean(y) } : undefined} onSelect={(id) => navigate(playerUrl(id, season))} />
          : form === "profile" ? <DotProfile rows={profile} series={series} />
          : <RadarPlot axes={profile} series={series} max={520} />}
      </div>

      {chosen.length > 0 && <div className="overflow-x-auto rounded-2xl border border-white/[0.06]"><table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-white/10 text-left text-xs text-muted-foreground"><th className="p-3 font-bold">Player</th>{metrics.map((k) => <th key={k} title={M[k].label} className="p-3 text-right font-bold">{M[k].short}</th>)}</tr></thead>
        <tbody>{chosen.map((p, i) => <tr key={p.id} className="border-b border-white/[0.04] last:border-0"><th scope="row" className="p-3 text-left font-bold text-white"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: SERIES[i] }} />{p.name}</th>{metrics.map((k) => <td key={k} className="p-3 text-right font-mono text-white/90">{showMetric(M[k], M[k].get(p))}</td>)}</tr>)}</tbody>
      </table></div>}
    </section>
  );
}
