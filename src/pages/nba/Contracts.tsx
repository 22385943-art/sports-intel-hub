/** Chollos y sobrepagados: lo que cobra cada jugador frente a lo que cuesta en el mercado lo que rinde. */
import { useMemo, useState } from "react";
import { Banknote, ChevronDown, Coins, Scale, Search, TrendingDown, TrendingUp, Trophy, Users } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { DealCard, BAD, GOOD, KINDS, money, PaidWorth, salaryText, signedMoney, type Deal } from "@/components/nba/contractcard";
import { ScatterPlot } from "@/components/nba/charts";
import { DataError, PageHeader, Panel, PlayerFace, Tabs, TeamLogo } from "@/components/nba/common";
import { Tile } from "@/components/nba/stats";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useFuture, useLeague, useSalaries } from "@/hooks/useNba";
import { plain } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { Contract, SalaryFile } from "@/services/sports/nbaService";

const VIEWS = [{ id: "bargains" as const, label: "Bargains", icon: TrendingUp }, { id: "overpaid" as const, label: "Overpaid", icon: TrendingDown }, { id: "everyone" as const, label: "Every player", icon: Users }, { id: "teams" as const, label: "Teams", icon: Trophy }];
const TYPES = [{ id: "all" as const, label: "Any deal" }, ...(Object.keys(KINDS) as Contract["kind"][]).map((id) => ({ id, label: KINDS[id].label }))];
const PAGE = 20;

export default function Contracts() {
  const { data: file, isError } = useSalaries(), { data: league, isError: noLeague } = useLeague(), { data: future } = useFuture(), [params, setParams] = useSearchParams(), [count, setCount] = useState(PAGE), [query, setQuery] = useState("");
  const view = VIEWS.find((v) => v.id === params.get("view"))?.id ?? "bargains", type = TYPES.find((t) => t.id === params.get("deal"))?.id ?? "all", team = params.get("team") ?? "";
  const set = (k: string, v: string, first: string) => { setCount(PAGE); setParams((p) => { if (v === first) p.delete(k); else p.set(k, v); return p; }, { replace: true }); };
  const deals = useMemo(() => {
    if (!file || !league) return [];
    const byId = new Map(league.players.map((p) => [p.id, p]));
    return [...file.contracts.values()].flatMap((c): Deal[] => { const p = byId.get(c.id); return p && c.salary && c.surplus !== null ? [{ ...c, player: p, played: !p.ghostPlayer && p.stats.gp >= 0.4 * p.teamGames && p.stats.mpg >= 10 }] : []; });
  }, [file, league]);
  if (noLeague) return <DataError />;
  if (isError) return <EmptyState title="Salaries are not available right now" className="my-16"><p>At the start of a season they wait until every contract has been checked. Otherwise, check your connection.</p><RetryButton /></EmptyState>;
  if (!file || !league) return <PageLoader label="Loading contracts..." />;

  const bargains = view !== "overpaid", ofTeam = (d: Deal) => (type === "all" || d.kind === type) && (!team || d.team === team), sorted = deals.filter(ofTeam).sort((a, b) => (bargains ? b.surplus! - a.surplus! : a.surplus! - b.surplus!));
  const list = view === "everyone" ? sorted.filter((d) => plain(d.name).includes(plain(query).trim())) : sorted.filter((d) => d.played && (bargains ? d.surplus! > 0 : d.surplus! < 0)), out = view === "overpaid" ? sorted.filter((d) => !d.played && d.surplus! < -5e6) : [];
  const top = Math.max(1, ...list.map((d) => Math.max(d.salary!, d.worth!))), cards = view === "bargains" || view === "overpaid", hero = cards ? list.slice(0, 3) : [], rest = list.slice(hero.length, hero.length + count);
  const card = (d: Deal, i?: number, big = false) => <DealCard key={d.id} deal={d} place={i} top={top} file={file} future={future?.players.get(d.id)} players={league.players} big={big} />;
  return (
    <div className="mx-auto max-w-[1400px] space-y-8 pb-16">
      <PageHeader kicker={`${file.season} salaries`} title="Bargains &" accent="overpaid">What every player earns this season against what the league pays for the same performance. Tap a player to see the numbers, the contract and the years left.</PageHeader>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile label="Going price of one win" icon={Coins} color="#facc15" value={money(file.price)} note="What teams pay, above the minimum, for each win added" />
        <Tile label="Best bargain" icon={TrendingUp} color={GOOD} value={signedMoney(best(deals, 1)?.surplus, 0)} note={best(deals, 1)?.name} />
        <Tile label="Most overpaid" icon={TrendingDown} color={BAD} value={signedMoney(best(deals, -1)?.surplus, 0)} note={best(deals, -1)?.name} />
        <Tile label="Salary cap" icon={Banknote} color="#22d3ee" value={money(file.caps.cap, 0)} note={`Luxury tax from ${money(file.caps.impuesto, 0)}`} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label="View" value={view} onChange={(v) => set("view", v, "bargains")} items={VIEWS} />
        {view !== "teams" && <select aria-label="Team" value={team} onChange={(e) => set("team", e.target.value, "")} className="rounded-xl border border-white/10 bg-[#050914] px-3 py-3 text-sm font-bold text-white outline-none focus:border-cyan-400/50"><option value="">Every team</option>{Object.keys(file.teams).sort().map((t) => <option key={t}>{t}</option>)}</select>}
      </div>
      {view === "teams" ? <Teams deals={deals} file={file} /> : <>
        <Tabs small label="Contract" value={type} onChange={(v) => set("deal", v, "all")} items={TYPES} />
        {cards ? <>
          {hero.length > 0 && <ol className="grid grid-cols-1 gap-4 xl:grid-cols-3">{hero.map((d) => card(d, undefined, true))}</ol>}
          <ol className="space-y-2.5">{rest.map((d, i) => card(d, i + 4))}</ol>
        </> : <Everyone deals={rest} query={query} onQuery={(q) => { setQuery(q); setCount(PAGE); }} card={card} />}
        {!list.length && <p className="py-12 text-center text-sm text-muted-foreground">Nobody matches these filters.</p>}
        {list.length > hero.length + count && <button type="button" onClick={() => setCount(count + 30)} className="w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground transition-colors hover:text-white">Show more players</button>}
        {out.length > 0 && <Panel title="Expensive, but hurt or barely used" note="They have missed most of the season, so the comparison would not be fair. Their worth comes from earlier seasons."><ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{out.slice(0, 12).map((d) => (
          <li key={d.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3"><PlayerFace player={d.player} className="h-14 w-14" /><span className="min-w-0 flex-1"><span className="block font-black leading-tight text-white">{d.name}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><TeamLogo team={d.team} className="h-4 w-4" />{d.team}, {d.player.ghostPlayer ? 0 : d.player.stats.gp} {d.player.stats.gp === 1 ? "game" : "games"}</span></span><span className="font-mono text-base font-black text-white">{salaryText(d)}</span></li>
        ))}</ul></Panel>}
        <ValueMap deals={deals} selected={list.slice(0, 8)} />
      </>}
      <HowItWorks file={file} deals={deals} />
    </div>
  );
}
const best = (deals: Deal[], sign: 1 | -1) => deals.filter((d) => d.played).sort((a, b) => sign * (b.surplus! - a.surplus!))[0];

/** Todos en una lista compacta, con buscador. */
function Everyone({ deals, query, onQuery, card }: { deals: Deal[]; query: string; onQuery: (q: string) => void; card: (d: Deal, i?: number) => JSX.Element }) {
  return (
    <div className="space-y-4">
      <label className="flex max-w-md items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 focus-within:border-cyan-400/50"><Search className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="sr-only">Search a player</span><input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search a player" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-muted-foreground" /></label>
      <ol className="space-y-2.5">{deals.map((d, i) => card(d, i + 1))}</ol>
    </div>
  );
}

function ValueMap({ deals, selected }: { deals: Deal[]; selected: Deal[] }) {
  const pick = new Set(selected.map((d) => d.id)), points = deals.filter((d) => d.played || pick.has(d.id)).map((d) => ({ id: d.id, name: d.name, x: d.salary! / 1e6, y: d.worth! / 1e6, color: pick.has(d.id) ? (d.surplus! >= 0 ? GOOD : BAD) : undefined }));
  return <Panel title="Salary against worth" note="Each dot is a player with regular minutes. Above the dashed line they give more than they cost; below it, less. The first names of the list above are in color."><ScatterPlot points={points} xLabel="Salary (millions)" yLabel="Worth (millions)" formatX={(v) => `$${Math.round(v)}M`} formatY={(v) => `$${Math.round(v)}M`} line={{ from: [0, 0], to: [200, 200], above: "Bargains", below: "Overpaid" }} height={480} /></Panel>;
}

// ── Equipos ────────────────────────────────────────────────────────────────────
function Teams({ deals, file }: { deals: Deal[]; file: SalaryFile }) {
  const [open, setOpen] = useState<string | null>(null), { caps } = file;
  const rows = useMemo(() => Object.entries(file.teams).map(([team, t]) => { const l = deals.filter((d) => d.team === team).sort((a, b) => b.surplus! - a.surplus!); return { team, ...t, list: l, surplus: l.reduce((s, d) => s + d.surplus!, 0), wins: l.reduce((s, d) => s + Math.max(0, d.wins!), 0) }; }).sort((a, b) => b.surplus - a.surplus), [deals, file]);
  const top = Math.max(caps.segundo * 1.02, ...rows.map((r) => r.payroll)), x = (v: number) => `${(100 * (v - 120e6)) / (top - 120e6)}%`, zone = (p: number) => (p > caps.segundo ? { color: "#f43f5e", label: "Over the second apron" } : p > caps.primero ? { color: "#fb923c", label: "Over the first apron" } : p > caps.impuesto ? { color: "#facc15", label: "Pays the luxury tax" } : p > caps.cap ? { color: "#22d3ee", label: "Over the cap" } : { color: GOOD, label: "Under the cap" });
  const lines = [{ v: caps.cap, k: "Cap" }, { v: caps.impuesto, k: "Tax" }, { v: caps.primero, k: "1st apron" }, { v: caps.segundo, k: "2nd apron" }];
  return (
    <Panel title="Who spends best" note="The balance adds up what every player on the roster is worth minus what each one earns. The bar is the payroll, with the lines that limit what a team can do. Injured players count at their usual level.">
      <div className="mb-3 hidden pl-[269px] pr-[141px] lg:block"><div className="relative h-4 text-[11px] font-bold text-muted-foreground">{lines.map((l, i) => <span key={l.k} className={cn("absolute whitespace-nowrap", i === 1 ? "-translate-x-full pr-1" : i === 2 ? "-translate-x-1/2" : i === 3 ? "pl-1" : "-translate-x-1/2")} style={{ left: x(l.v) }}>{l.k}</span>)}</div></div>
      <ol className="space-y-1.5">{rows.map((r, i) => { const z = zone(r.payroll), on = open === r.team, good = r.surplus >= 0, fit = r.list.filter((d) => d.played), first = fit[0], last = fit[fit.length - 1]; return (
        <li key={r.team} className="rounded-2xl border border-white/[0.06] bg-white/[0.02]">
          <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : r.team)} className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-3 text-left lg:grid-cols-[24px_200px_minmax(0,1fr)_112px]">
            <span className="text-right font-mono text-xs font-black text-white/50">{i + 1}</span><span className="flex items-center gap-3"><TeamLogo team={r.team} className="h-10 w-10" /><span><span className="block font-black text-white">{r.team}</span><span className="block text-xs font-bold" style={{ color: z.color }}>{z.label}</span></span></span>
            <span className="col-span-3 row-start-2 lg:col-span-1 lg:row-start-auto"><span className="relative block h-3 rounded-full bg-white/[0.05]"><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: x(r.payroll), background: `linear-gradient(90deg, ${z.color}55, ${z.color})` }} />{lines.map((l) => <span key={l.k} title={`${l.k}: ${money(l.v)}`} className="absolute -inset-y-1 w-px bg-white/45" style={{ left: x(l.v) }} />)}</span><span className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-[11px] text-muted-foreground"><span><strong className="font-mono text-white">{money(r.payroll)}</strong> payroll</span>{first && last && <span>Best {first.name} <span style={{ color: GOOD }}>{signedMoney(first.surplus, 0)}</span>, worst {last.name} <span style={{ color: BAD }}>{signedMoney(last.surplus, 0)}</span></span>}</span></span>
            <span className="flex items-center justify-end gap-3"><span className="text-right"><span className="block font-mono text-lg font-black" style={{ color: good ? GOOD : BAD }}>{signedMoney(r.surplus, 0)}</span><span className="block text-[11px] text-muted-foreground">balance</span></span><ChevronDown className={cn("h-5 w-5 text-white/70 transition-transform", on && "rotate-180")} aria-hidden /></span>
          </button>
          {on && <Roster list={r.list} other={r.other} />}
        </li>
      ); })}</ol>
    </Panel>
  );
}
const Roster = ({ list, other }: { list: Deal[]; other: number }) => { const top = Math.max(...list.map((d) => Math.max(d.salary!, d.worth!))); return (
  <div className="border-t border-white/10 p-3 sm:p-4"><ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">{list.map((d) => (
    <li key={d.id} className="rounded-2xl border border-white/[0.07] bg-black/30 p-3"><span className="mb-2.5 flex items-center gap-3"><PlayerFace player={d.player} className="h-12 w-12" /><span className="min-w-0 flex-1"><span className="block font-black leading-tight text-white">{d.name}</span><span className="text-xs text-muted-foreground">{d.until ? `Through ${d.until}` : "End of the deal not known"}{d.about && ", salary is an estimate"}</span></span><span className="font-mono font-black" style={{ color: d.surplus! >= 0 ? GOOD : BAD }}>{signedMoney(d.surplus, 0)}</span></span><PaidWorth slim salary={d.salary!} worth={d.worth!} top={top} /></li>
  ))}</ul>{other > 1e6 && <p className="mt-3 text-xs text-muted-foreground">The payroll also includes {money(other)} for players who are no longer on the team or whose salary we could not confirm.</p>}</div>
); };

function HowItWorks({ file, deals }: { file: SalaryFile; deals: Deal[] }) {
  const about = deals.filter((d) => d.about).length, when = new Date(`${file.checked}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <Panel title={<span className="flex items-center gap-2"><Scale className="h-5 w-5 text-cyan-400" aria-hidden />How it works</span>}>
      <div className="grid grid-cols-1 gap-x-10 gap-y-3 text-sm leading-relaxed text-white/75 md:grid-cols-2">
        <p><strong className="text-white">Performance.</strong> The wins a player adds over 82 games compared with someone any team could sign for the minimum. It comes from impact per possession and minutes. This season counts the most, and the two before it steady the number, so one hot month does not decide it.</p>
        <p><strong className="text-white">Price.</strong> We add up everything the league pays above the minimum and divide it by all the wins its players add. That gives {money(file.price)} per win. A player is worth the minimum ({money(file.caps.minimo)}) plus those wins at that price.</p>
        <p><strong className="text-white">Why superstars look cheap.</strong> The rules cap what one player can earn, not what one player can give. Players in their first four seasons are paid by draft position, so the good ones are bargains by design: use the contract filter to compare like with like.</p>
        <p><strong className="text-white">What it does not see.</strong> Leadership, marketing, fit, or defense that leaves no trace in the box score. An expensive veteran can be worth it for reasons that are not here.</p>
        <p className="md:col-span-2"><strong className="text-white">Sources.</strong> Salaries come from ESPN every day, completed by hand with what Hoops Rumors has reported (last checked on {when}). {about} {about === 1 ? "salary is" : "salaries are"} an estimate because the exact figure has not been published: those say "about". Players on two-way contracts and those whose salary we do not know are left out.</p>
      </div>
    </Panel>
  );
}
