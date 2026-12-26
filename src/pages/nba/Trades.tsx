/** Consejero de traspasos: qué le falta a cada equipo, qué jugadores lo arreglan y qué ideas mejoran a los dos lados. */
import { useEffect, useMemo, useRef } from "react";
import { ArrowLeft, Hammer, Lightbulb, Scale } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { money } from "@/components/nba/contractcard";
import { DataError, PageHeader, Panel, Tabs, TeamLogo } from "@/components/nba/common";
import { TradeBuilder, type Draft } from "@/components/nba/tradebuilder";
import { Chip, IdeaCard, MOMENT, NEED, NeedTile, TargetCard, type TradeData } from "@/components/nba/tradecard";
import { Tile } from "@/components/nba/stats";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useLeague, useProjection, useSalaries, useTrades } from "@/hooks/useNba";
import { cn } from "@/lib/utils";
import { findTargets, likely, NEEDS, type Moment, type TradeIdea } from "@/services/sports/nbaService";

const VIEWS = [{ id: "ideas" as const, label: "Our ideas", icon: Lightbulb }, { id: "build" as const, label: "Build a trade", icon: Hammer }];
const ids = (s: string | null) => (s ? s.split(",").filter(Boolean) : []);
export default function Trades() {
  const { data: trades, isError } = useTrades(), { data: salaries, isError: noSalaries } = useSalaries(), { data: league, isError: noLeague } = useLeague(), [params, setParams] = useSearchParams(), top = useRef<HTMLDivElement>(null);
  const data = useMemo<TradeData | null>(() => (trades && salaries && league ? { trades, salaries, teams: league.teams, players: new Map(league.players.map((p) => [p.id, p])) } : null), [trades, salaries, league]);
  const team = params.get("team") ?? "", view = params.get("view") === "build" ? "build" : "ideas", first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } top.current?.scrollIntoView({ block: "start" }); }, [team, view]);
  if (noLeague) return <DataError />;
  if (isError || noSalaries) return <EmptyState title="Trade ideas are not available right now" className="my-16"><p>At the start of a season they wait until every salary has been checked. Otherwise, check your connection.</p><RetryButton /></EmptyState>;
  if (!data) return <PageLoader label="Loading trade ideas..." />;
  const go = (next: Record<string, string>) => setParams(next), known = !!data.trades.teams[team];
  const draft: Draft = { team, other: data.trades.teams[params.get("with") ?? ""] && params.get("with") !== team ? params.get("with")! : Object.keys(data.trades.teams).sort().find((t) => t !== team)!, sends: ids(params.get("out")), gets: ids(params.get("in")) };
  const edit = (d: Draft) => setParams({ team: d.team, view: "build", with: d.other, ...(d.sends.length && { out: d.sends.join(",") }), ...(d.gets.length && { in: d.gets.join(",") }) }, { replace: view === "build" });
  const build = (i: TradeIdea) => edit({ team: i.sides[0].team, other: i.sides[1].team, sends: i.sides[0].sends, gets: i.sides[1].sends });
  return (
    <div className="mx-auto max-w-[1400px] space-y-8 pb-16">
      <PageHeader kicker="Front office" title="Trade" accent="ideas">What every team lacks, who could fix it, and trades that would help both sides. These are calculations of our model, not rumors or reports.</PageHeader>
      <TeamGrid data={data} value={team} onPick={(t) => go(t === team ? {} : { team: t, ...(view === "build" && { view }) })} />
      <div ref={top} className="scroll-mt-20 space-y-8">
        {known ? <>
          <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => go({})} className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3.5 py-3 text-sm font-bold text-white hover:bg-white/10"><ArrowLeft className="h-4 w-4" aria-hidden />All teams</button><Tabs label="View" value={view} onChange={(v) => go({ team, ...(v === "build" && { view: v }) })} items={VIEWS} /></div>
          {view === "build" ? <TradeBuilder data={data} draft={draft} onChange={edit} /> : <Advice key={team} team={team} data={data} onBuild={build} onTarget={(id) => edit({ team, other: data.salaries.contracts.get(id)!.team, sends: [], gets: [id] })} />}
        </> : <Around data={data} onBuild={build} />}
        <Method data={data} />
      </div>
    </div>
  );
}

const ORDER: Moment[] = ["aspirante", "playoffs", "frontera", "reconstruccion"];
function TeamGrid({ data, value, onPick }: { data: TradeData; value: string; onPick: (t: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{ORDER.map((m) => { const x = MOMENT[m], Icon = x.icon, list = Object.keys(data.trades.teams).filter((t) => data.trades.teams[t].moment === m).sort(); return (
      <section key={m} className="rounded-3xl border p-4" style={{ borderColor: `${x.color}40`, background: `radial-gradient(120% 140% at 0% 0%, ${x.color}2e 0%, ${x.color}0a 55%, rgba(5,9,20,.7) 100%)` }}>
        <h2 className="flex items-center gap-2 text-sm font-black" style={{ color: x.color }} title={x.about}><Icon className="h-4 w-4" aria-hidden />{x.label}</h2>
        <ul className="mt-3 grid grid-cols-5 gap-2">{list.map((t) => <li key={t}><button type="button" aria-pressed={t === value} onClick={() => onPick(t)} className={cn("flex w-full flex-col items-center gap-1 rounded-xl border px-1 py-2 transition", t === value ? "border-white bg-white/15" : "border-transparent hover:bg-white/10")}><TeamLogo team={t} className="h-9 w-9" /><span className="text-[11px] font-black text-white">{t}</span></button></li>)}</ul>
      </section>
    ); })}</div>
  );
}

/** Sin equipo elegido: las ideas que más cambian la temporada en toda la liga, una por equipo que las recibe. */
function Around({ data, onBuild }: { data: TradeData; onBuild: (i: TradeIdea) => void }) {
  const ideas = useMemo(() => {
    const seen = new Set<string>(), all = Object.values(data.trades.teams).flatMap((t) => t.ideas).filter((i) => i.sides[0].effect && i.sides[0].points > 0).sort((a, b) => gain(b) - gain(a));
    return all.filter((i) => { const k = [i.sides[0].team, i.target]; if (k.some((x) => seen.has(x))) return false; k.forEach((x) => seen.add(x)); return true; }).slice(0, 10);
  }, [data]);
  return <section><h2 className="text-2xl font-black tracking-tight text-white">The trades that would change the most</h2><p className="mb-5 mt-1 max-w-2xl text-sm text-muted-foreground">One per team, ordered by what it does to its title and playoff chances. Pick a team above to see all of its needs, targets and ideas.</p>{ideas.length ? <ol className="space-y-3">{ideas.map((i, n) => <IdeaCard key={i.sides[0].team + i.target} idea={i} data={data} place={n + 1} onBuild={() => onBuild(i)} start={n === 0} />)}</ol> : <Closed open={data.trades.open} />}</section>;
}
const gain = (i: TradeIdea) => { const e = i.sides[0].effect!; return 5 * e.title + e.playoffs + 0.02 * e.wins; };
const Closed = ({ open }: { open: boolean }) => <Panel><p className="py-6 text-center text-sm text-muted-foreground">{open ? "We have not found a trade that helps this team and convinces another one. That is an answer too: with these contracts, waiting may be the best move." : "The trade window is closed. New ideas will be back when teams can trade again."}</p></Panel>;

function Advice({ team, data, onBuild, onTarget }: { team: string; data: TradeData; onBuild: (i: TradeIdea) => void; onTarget: (id: string) => void }) {
  const { data: projection } = useProjection(), o = data.trades.teams[team], m = MOMENT[o.moment], stats = data.teams.find((t) => t.abbreviation === team)!, now = projection?.teams.find((t) => t.team === team), pay = data.salaries.teams[team], caps = data.salaries.caps;
  const needs = [...NEEDS].sort((a, b) => o.level[a] - o.level[b]), targets = useMemo(() => findTargets(team, data.trades, data.salaries, data.players), [team, data]), byTarget = new Map(o.ideas.map((i) => [i.target, i]));
  const zone = pay.payroll > caps.segundo ? "Over the second apron: it cannot add up salaries" : pay.payroll > caps.primero ? "Over the first apron: it cannot take back more than it sends" : pay.payroll > caps.impuesto ? `Pays the tax, ${money(caps.primero - pay.payroll)} under the first apron` : pay.payroll > caps.cap ? `${money(caps.impuesto - pay.payroll)} under the tax` : `${money(caps.cap - pay.payroll)} under the cap`;
  return (
    <>
      <section className="rounded-[2rem] border p-5 sm:p-7" style={{ borderColor: `${m.color}4d`, background: `radial-gradient(110% 150% at 0% 0%, ${m.color}33 0%, ${m.color}0d 45%, rgba(5,9,20,.85) 100%)` }}>
        <div className="flex flex-wrap items-center gap-5"><TeamLogo team={team} className="h-24 w-24 sm:h-28 sm:w-28" /><div className="min-w-0 flex-1 basis-60"><Chip color={m.color} icon={m.icon}>{m.label}</Chip><h2 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">{stats.name}</h2><p className="mt-1 max-w-xl text-sm text-white/75">{m.about}</p></div></div>
        <div className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4"><Tile label="Projected wins" color={m.color} value={now ? now.projected.toFixed(1) : "—"} note={`${stats.wins}-${stats.losses} so far`} /><Tile label="Playoffs" color="#34d399" value={likely(now?.playoffs)} /><Tile label="Title" color="#facc15" value={likely(now?.title)} /><Tile label="Payroll" color="#22d3ee" value={money(pay.payroll, 0)} note={zone} /></div>
      </section>
      <section><Title title="Strengths and weaknesses" note="Compared with the other 29 teams this season, from what they need most to what they do best." /><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{needs.map((n) => <NeedTile key={n} need={n} team={stats} level={o.level[n]} teams={data.teams} />)}</div></section>
      {targets.length > 0 && <section><Title title="Who could fix it" note="Players from other teams who are good at exactly that, have a regular role and are not the kind of player a team never trades." /><div className="space-y-6">{targets.map(({ need, targets: l }) => { const N = NEED[need], Icon = N.icon; return <div key={need}><h3 className="mb-3 flex items-center gap-2.5 font-black text-white"><span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: `${N.color}2e` }}><Icon className="h-4 w-4" style={{ color: N.color }} aria-hidden /></span>{N.label}</h3><ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{l.map((t) => { const i = byTarget.get(t.id); return <TargetCard key={t.id} target={t} data={data} inIdea={!!i} onIdea={() => (i ? document.getElementById(`idea-${t.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }) : onTarget(t.id))} />; })}</ul></div>; })}</div></section>}
      <section><Title title="Trades that help both sides" note={<>Every legal trade of one or two players for one or two with each of the other 29 teams. We keep those where both come out ahead, by what each one is playing for. The boxes say how the rest of the season would change for {team}.</>} />{o.ideas.length ? <ol className="space-y-3">{o.ideas.map((i, n) => <IdeaCard key={i.target} id={`idea-${i.target}`} idea={i} data={data} place={n + 1} start={n === 0} onBuild={() => onBuild(i)} />)}</ol> : <Closed open={data.trades.open} />}</section>
    </>
  );
}
const Title = ({ title, note }: { title: string; note: React.ReactNode }) => <div className="mb-4"><h2 className="text-2xl font-black tracking-tight text-white">{title}</h2><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{note}</p></div>;

const Method = ({ data }: { data: TradeData }) => (
  <Panel title={<span className="flex items-center gap-2"><Scale className="h-5 w-5 text-cyan-400" aria-hidden />How it works, and what it cannot see</span>}>
    <div className="grid grid-cols-1 gap-x-10 gap-y-3 text-sm leading-relaxed text-white/75 md:grid-cols-2">
      <p><strong className="text-white">On the court.</strong> We average two measures: the model that predicts games, with the minutes shared out again, and the wins each player adds. With the new strength of both teams, we play the rest of the season 3,000 times and compare. Odds change in percentage points: from 28% to 32% is +4%.</p>
      <p><strong className="text-white">The future.</strong> For each contract we add up what the player should be worth in the years left, according to our development curves, minus the salary. Other teams never fully trust one measure, so we count 60% of the difference.</p>
      <p><strong className="text-white">The rules.</strong> Salary matching, both aprons, hard caps, roster size, and players who cannot be traded yet, cannot be combined with others or can say no. The deadline is {new Date(`${data.salaries.caps.cierre}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}.</p>
      <p><strong className="text-white">Not checked.</strong> Which draft picks each team still owns, trade exceptions from earlier deals, locker rooms, and what each front office really wants. The value given to draft picks is our own estimate. Season odds do not know how a new player will adapt.</p>
      <p className="md:col-span-2"><strong className="text-white">Who we leave alone.</strong> Our ideas never move franchise players, young players who already perform, newly signed long contracts, anyone with a veto or players who have missed most of the season. In Build a trade you can move anyone and see what happens.</p>
    </div>
  </Panel>
);
