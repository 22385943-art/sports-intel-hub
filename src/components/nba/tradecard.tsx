/** Piezas del consejero de traspasos: debilidades de un equipo, jugadores que las arreglan e ideas con sus razones. */
import { useState, type ReactNode } from "react";
import { CalendarClock, Check, ChevronDown, CircleMinus, CirclePlus, Crosshair, Hammer, Hand, Hourglass, Rocket, Shield, ShieldHalf, Sprout, Swords, Ticket, Trophy, TriangleAlert, Wand2, Waves, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FAMILIES, fmt, needRank, NEEDS, needsChange, TEAM_METRICS as T, type Contract, type Moment, type NBAPlayer, type NBATeam, type Need, type DraftPicks, type SalaryFile, type Target, type TradeEffect, type TradeFile, type TradeIdea, type TradeSide } from "@/services/sports/nbaService";
import { BAD, GOOD, money, salaryText, signedMoney } from "./contractcard";
import { ordinal } from "./charts";
import { PlayerFace, TeamLogo } from "./common";
import { tier } from "./stats";

export interface TradeData { trades: TradeFile; salaries: SalaryFile; players: Map<string, NBAPlayer>; teams: NBATeam[] }

const opp = (k: string, digits = 1, suffix = "") => (t: NBATeam) => `${fmt(t.opp?.[k], digits)}${suffix}`, own = (k: string, suffix = "") => (t: NBATeam) => `${fmt(T[k].get(t), T[k].decimals)}${suffix}`;
/** Cada necesidad, con las cifras del equipo de las que sale (en el mismo orden que en gerencia.mjs). */
export const NEED: Record<Need, { label: string; what: string; color: string; icon: LucideIcon; stats: { label: string; text: (t: NBATeam) => string }[] }> = {
  tiro: { label: "Three-point shooting", what: "a shooter", color: FAMILIES.shooting.color, icon: Crosshair, stats: [{ label: "3P%", text: own("threePct", "%") }, { label: "threes a game", text: (t) => fmt(t.fg3m) }] },
  creacion: { label: "Shot creation", what: "a scorer", color: FAMILIES.scoring.color, icon: Wand2, stats: [{ label: "offensive rating", text: own("offRtg") }, { label: "free throw rate", text: own("ftaRate") }] },
  pase: { label: "Playmaking", what: "a passer", color: FAMILIES.playmaking.color, icon: Waves, stats: [{ label: "assisted baskets", text: own("astPct", "%") }, { label: "assists per turnover", text: own("astTo") }] },
  cuidado: { label: "Ball security", what: "a safe ball handler", color: FAMILIES.clutch.color, icon: Hand, stats: [{ label: "turnover rate", text: own("tovPct", "%") }] },
  rebote: { label: "Rebounding", what: "a rebounder", color: FAMILIES.rebounding.color, icon: Rocket, stats: [{ label: "of all rebounds", text: own("rebPct", "%") }] },
  aro: { label: "Rim protection", what: "a rim protector", color: FAMILIES.defense.color, icon: Shield, stats: [{ label: "points allowed in the paint", text: opp("oppPtsPaint") }, { label: "blocks a game", text: (t) => fmt(t.bpg) }] },
  perimetro: { label: "Perimeter defense", what: "a perimeter defender", color: FAMILIES.impact.color, icon: ShieldHalf, stats: [{ label: "eFG% allowed", text: opp("oppEfgPct", 1, "%") }, { label: "turnovers forced", text: opp("oppTov") }] },
};
export const MOMENT: Record<Moment, { label: string; about: string; color: string; icon: LucideIcon }> = {
  aspirante: { label: "Contender", about: "At least a 3% chance at the title. Winning now is what counts most.", color: "#facc15", icon: Trophy },
  playoffs: { label: "Playoff team", about: "More likely than not to make the playoffs. Winning now and the future weigh about the same.", color: "#34d399", icon: Swords },
  frontera: { label: "On the bubble", about: "Has a real chance of making the playoffs, but the future weighs more.", color: "#fb923c", icon: Hourglass },
  reconstruccion: { label: "Building for later", about: "Very unlikely to make the playoffs. Young talent, good contracts and draft picks come first.", color: "#60a5fa", icon: Sprout },
};
const PICKS: Record<DraftPicks, string> = { none: "", second: "Second-round pick", seconds: "Two second-round picks", first: "First-round pick", firsts: "Two first-round picks" };
export const Chip = ({ color, icon: Icon, children, title }: { color: string; icon?: LucideIcon; children: ReactNode; title?: string }) => <span title={title} className="inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black leading-none" style={{ color, backgroundColor: `${color}1f`, border: `1px solid ${color}40` }}>{Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}{children}</span>;

// ── Debilidades ────────────────────────────────────────────────────────────────
export function NeedTile({ need, team, level, teams }: { need: Need; team: NBATeam; level: number; teams: NBATeam[] }) {
  const n = NEED[need], t = tier(level), ranks = needRank(team.abbreviation, need, teams), Icon = n.icon;
  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: `${t.color}59`, background: `radial-gradient(130% 150% at 0% 0%, ${t.color}38 0%, ${t.color}10 50%, rgba(5,9,20,.55) 100%)` }}>
      <p className="flex items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${n.color}2e` }}><Icon className="h-5 w-5" style={{ color: n.color }} aria-hidden /></span><span className="flex-1 text-sm font-black leading-tight text-white">{n.label}</span><span className="text-xs font-black" style={{ color: t.color }}>{t.label}</span></p>
      <span className="mt-3 block h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Better than ${level}% of the league`}><span className="block h-full rounded-full" style={{ width: `${Math.max(3, level)}%`, background: `linear-gradient(90deg, ${t.color}80, ${t.color})` }} /></span>
      <ul className="mt-3 space-y-1 text-xs text-muted-foreground">{n.stats.map((s, i) => <li key={s.label} className="flex justify-between gap-3"><span><strong className="font-mono text-sm text-white">{s.text(team)}</strong> {s.label}</span><span className="font-mono font-bold text-white/85">{ordinal(ranks[i])}</span></li>)}</ul>
    </div>
  );
}

// ── Objetivos ──────────────────────────────────────────────────────────────────
export function TargetCard({ target, data, inIdea, onIdea }: { target: Target; data: TradeData; inIdea: boolean; onIdea: () => void }) {
  const p = data.players.get(target.id), c = data.salaries.contracts.get(target.id)!, n = NEED[target.need], good = (c.surplus ?? 0) >= 0; if (!p) return null;
  return (
    <li><button type="button" onClick={onIdea} className="group h-full w-full rounded-2xl border border-white/[0.08] bg-black/30 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-white/25">
      <span className="flex items-center gap-3"><PlayerFace player={p} className="h-16 w-16" /><span className="min-w-0"><span className="block text-base font-black leading-tight text-white">{p.name}</span><span className="mt-1 flex items-center gap-1.5 text-xs font-bold text-white/80"><TeamLogo team={c.team} className="h-4 w-4" />{c.team}{p.age ? <span className="font-medium text-muted-foreground">{c.position}, {p.age}</span> : null}</span></span></span>
      <span className="mt-3 flex items-center justify-between text-xs"><span className="text-muted-foreground">{n.label}</span><strong className="font-mono text-sm" style={{ color: tier(target.level).color }}>top {Math.max(1, 100 - Math.round(target.level))}%</strong></span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${target.level}%`, backgroundColor: n.color }} /></span>
      <span className="mt-3 flex items-end justify-between gap-2 text-xs text-muted-foreground"><span><strong className="font-mono text-sm text-white">{salaryText(c)}</strong><br />{c.until ? `through ${c.until}` : "end not known"}</span><span className="text-right font-bold" style={{ color: good ? GOOD : BAD }}>{good ? "Bargain" : "Overpaid"}<br />{signedMoney(c.surplus, 0)}</span></span>
      <span className="mt-3 block border-t border-white/[0.07] pt-2.5 text-xs font-bold text-cyan-300 group-hover:text-white">{inIdea ? "See our trade idea" : "Build a trade"}</span>
    </button></li>
  );
}

// ── Efecto y razones ───────────────────────────────────────────────────────────
const points = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(100 * x) < 10 ? Math.abs(100 * x).toFixed(1) : Math.abs(Math.round(100 * x))}`;
const shade = (x: number, floor: number) => (x > floor ? GOOD : x < -floor ? BAD : "#94a3b8");
export function Effect({ effect: e, compact }: { effect: TradeEffect; compact?: boolean }) {
  return (
    <span className="grid grid-cols-3 gap-2">{[{ k: "wins", v: `${e.wins > 0 ? "+" : e.wins < 0 ? "−" : ""}${Math.abs(e.wins).toFixed(1)}`, c: shade(e.wins, 0.25) }, { k: "playoff odds", v: `${points(e.playoffs)}%`, c: shade(e.playoffs, 0.01) }, { k: "title odds", v: `${points(e.title)}%`, c: shade(e.title, 0.002) }].map((x) => (
      <span key={x.k} className={cn("rounded-xl text-center", compact ? "px-1.5 py-2" : "px-2 py-3")} style={{ backgroundColor: `${x.c}1a` }}><span className={cn("block font-mono font-black leading-none", compact ? "text-base sm:text-lg" : "text-xl sm:text-2xl")} style={{ color: x.c }}>{x.v}</span><span className="mt-1 block text-[11px] text-muted-foreground">{x.k}</span></span>
    ))}</span>
  );
}

/** Lo que gana y lo que pierde un equipo, en frases. */
export function reasons(side: Omit<TradeSide, "effect">, gets: string[], pick: DraftPicks, sign: 1 | -1 | 0, data: TradeData): { good: string[]; bad: string[] } {
  const { trades, players } = data, level = trades.teams[side.team].level, change = needsChange(gets, side.sends, trades, players), good: string[] = [], bad: string[] = [];
  const up = NEEDS.filter((n) => change[n] >= 0.18 && level[n] < 55).sort((a, b) => change[b] * (55 - level[b]) - change[a] * (55 - level[a])).slice(0, 2), down = NEEDS.filter((n) => change[n] <= -0.3).sort((a, b) => change[a] - change[b]).slice(0, 1);
  for (const n of up) good.push(`${NEED[n].label}: ${level[n] < 20 ? "one of its worst areas gets help" : "gets better where it needs it"}`);
  if (side.points >= 0.25) good.push(`${side.points.toFixed(1)} points per game better right away`); else if (side.points <= -0.25) bad.push(`${Math.abs(side.points).toFixed(1)} points per game worse this season`);
  if (sign === 1) good.push(`Adds ${PICKS[pick].toLowerCase().replace(/^(first|second)/, "a $1")}`); else if (sign === -1) bad.push(`Gives up ${PICKS[pick].toLowerCase().replace(/^(first|second)/, "a $1")}`);
  if (side.future >= 3) good.push(`The contracts it gets are worth $${Math.round(side.future)}M more`); else if (side.future <= -3) bad.push(`The contracts it gets are worth $${Math.round(-side.future)}M less`);
  for (const n of down) bad.push(`Loses some ${NEED[n].label.toLowerCase()}`);
  return { good, bad };
}
export const Reasons = ({ good, bad }: { good: string[]; bad: string[] }) => <ul className="space-y-2 text-sm leading-snug">{good.map((t) => <li key={t} className="flex gap-2 text-white/90"><CirclePlus className="mt-0.5 h-4 w-4 shrink-0" style={{ color: GOOD }} aria-label="For" />{t}</li>)}{bad.map((t) => <li key={t} className="flex gap-2 text-white/70"><CircleMinus className="mt-0.5 h-4 w-4 shrink-0" style={{ color: BAD }} aria-label="Against" />{t}</li>)}</ul>;

const Piece = ({ id, data, large }: { id: string; data: TradeData; large?: boolean }) => { const c = data.salaries.contracts.get(id) as Contract, p = data.players.get(id) ?? { name: c.name, imageUrl: "" }; return (
  <li className="flex items-center gap-3"><PlayerFace player={p} className={large ? "h-16 w-16 sm:h-20 sm:w-20" : "h-14 w-14"} /><span className="min-w-0"><span className={cn("block font-black leading-tight text-white", large ? "text-base sm:text-lg" : "text-[15px]")}>{c.name}</span><span className="mt-1 block text-xs text-muted-foreground">{c.position}{c.age ? `, ${c.age}` : ""}</span><span className="block text-xs text-white/75">{salaryText(c)}{c.until ? `, through ${c.until}` : ""}</span></span></li>
); };
const PickRow = ({ pick }: { pick: DraftPicks }) => <li className="flex items-center gap-3"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-amber-400/15"><Ticket className="h-6 w-6 text-amber-300" aria-hidden /></span><span className="text-[15px] font-black text-amber-200">{PICKS[pick]}</span></li>;

const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
export function IdeaCard({ idea, data, start = false, place, id, onBuild }: { idea: TradeIdea; data: TradeData; id?: string; start?: boolean; place?: number; onBuild: () => void }) {
  const [open, setOpen] = useState(start), [a, b] = idea.sides, target = data.salaries.contracts.get(idea.target)!, face = data.players.get(idea.target), adds = (t: string) => (idea.picksFrom === null ? 0 : idea.picksFrom === t ? -1 : 1) as 1 | -1 | 0;
  return (
    <li id={id} className={cn("scroll-mt-24 overflow-hidden rounded-[2rem] border bg-[#050914]/80 transition-colors", open ? "border-cyan-400/40" : "border-white/[0.07] hover:border-white/20")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group flex w-full flex-wrap items-center gap-x-5 gap-y-4 p-4 text-left sm:p-5 lg:flex-nowrap" style={{ background: "linear-gradient(100deg, rgba(34,211,238,.16), rgba(16,185,129,.06) 55%, transparent)" }}>
        <span className="flex min-w-0 flex-1 items-center gap-4">{place && <span className="hidden font-mono text-sm font-black text-white/50 sm:block">{place}</span>}{face && <PlayerFace player={face} className="h-20 w-20 border-2 sm:h-24 sm:w-24" />}
          <span className="min-w-0"><span className="flex items-center gap-2 text-xs font-bold text-cyan-300"><TeamLogo team={a.team} className="h-6 w-6" />{a.team} gets</span><span className="mt-1 block text-xl font-black leading-tight text-white sm:text-2xl">{target.name}</span><span className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">from <TeamLogo team={b.team} className="h-5 w-5" /><strong className="text-white/85">{b.team}</strong></span></span></span>
        {a.effect && <span className="w-full lg:w-[300px]"><Effect effect={a.effect} compact /></span>}
        <span className="ml-auto flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-bold text-white group-hover:bg-white/15">{open ? "Less" : "The deal"}<ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden /></span>
      </button>
      {open && <div className="border-t border-white/10 p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{[{ me: a, from: b }, { me: b, from: a }].map(({ me, from }) => { const m = MOMENT[data.trades.teams[me.team].moment], r = reasons(me, from.sends, idea.pick, adds(me.team), data); return (
          <section key={me.team} className="rounded-3xl border border-white/[0.08] bg-black/25 p-4 sm:p-5">
            <h4 className="mb-4 flex flex-wrap items-center gap-3"><TeamLogo team={me.team} className="h-9 w-9" /><span className="text-lg font-black text-white">{me.team} receives</span><span className="ml-auto text-xs font-black" style={{ color: m.color }}>{m.label}</span></h4>
            <ul className="space-y-3.5">{from.sends.map((id) => <Piece key={id} id={id} data={data} large={id === idea.target} />)}{adds(me.team) === 1 && <PickRow pick={idea.pick} />}</ul>
            {me.effect && <div className="mt-5"><Effect effect={me.effect} /></div>}
            <div className="mt-5"><Reasons {...r} /></div>
          </section>
        ); })}</div>
        <Money idea={idea} data={data} />
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={onBuild} className="flex items-center gap-2 rounded-full bg-cyan-400 px-4 py-2 text-sm font-black text-[#050914] transition-colors hover:bg-cyan-300"><Hammer className="h-4 w-4" aria-hidden />Edit this trade</button></div>
      </div>}
    </li>
  );
}
function Money({ idea, data }: { idea: TradeIdea; data: TradeData }) {
  const sum = (ids: string[]) => ids.reduce((s, id) => s + (data.salaries.contracts.get(id)?.salary ?? 0), 0), [a, b] = idea.sides, x = sum(a.sends), y = sum(b.sends), guess = [...a.sends, ...b.sends].some((id) => data.salaries.contracts.get(id)?.about), kick = [...a.sends, ...b.sends].map((id) => data.salaries.contracts.get(id)!).filter((c) => c.kicker);
  return (
    <ul className="mt-5 space-y-2 text-sm text-white/75">
      <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: GOOD }} aria-hidden /><span>The salaries work: {a.team} sends {money(x)} and {b.team} sends {money(y)}.{guess && " One of them is an estimate."}</span></li>
      {idea.from && <li className="flex gap-2"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden />It has to wait until {longDate(idea.from)}, when everyone in it can be traded.</li>}
      {kick.map((c) => <li key={c.id} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden />{c.name} has a trade bonus of up to {c.kicker}%, which could be waived.</li>)}
    </ul>
  );
}
