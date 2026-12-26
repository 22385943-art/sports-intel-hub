/** Alineaciones: fichas con las caras bien grandes que se despliegan con todos sus números. */
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { currentSeason, FAMILIES, fmt, nbaService, type Family, type Lineup, type NBATeam, type Num } from "@/services/sports/nbaService";
import { percentileOf } from "@/services/sports/nba/metrics";
import { PlayerFace, playerUrl, TeamLogo, teamUrl } from "./common";
import { Tile, TierLegend } from "./stats";

export type LineupKey = Key;
type Key = "offRtg" | "defRtg" | "netRtg" | "tsPct" | "astPct" | "rebPct" | "tovPct" | "pace";
/** `team`: el mismo dato del equipo entero, para comparar. `neutral`: ni bueno ni malo. */
const NUMBERS: { key: Key; label: string; family: Family; unit?: string; low?: boolean; signed?: boolean; neutral?: boolean; team: (t: NBATeam) => Num; about: string }[] = [
  { key: "netRtg", label: "Net rating", family: "impact", signed: true, team: (t) => t.netRtg, about: "Point difference per 100 possessions." },
  { key: "offRtg", label: "Offensive rating", family: "scoring", team: (t) => t.offRtg, about: "Points scored per 100 possessions." },
  { key: "defRtg", label: "Defensive rating", family: "defense", low: true, team: (t) => t.defRtg, about: "Points allowed per 100 possessions." },
  { key: "tsPct", label: "True shooting", family: "shooting", unit: "%", team: (t) => t.tsPct, about: "Scoring efficiency counting twos, threes and free throws." },
  { key: "rebPct", label: "Rebound %", family: "rebounding", unit: "%", team: (t) => t.rebPct, about: "Share of all available rebounds." },
  { key: "astPct", label: "Assisted baskets", family: "playmaking", unit: "%", team: (t) => t.astPct, about: "Share of their baskets that came from an assist." },
  { key: "tovPct", label: "Turnover %", family: "playmaking", unit: "%", low: true, team: (t) => t.tovPct, about: "Turnovers for every 100 possessions." },
  { key: "pace", label: "Pace", family: "clutch", neutral: true, team: (t) => t.pace, about: "Possessions per 48 minutes. Fast is neither good nor bad." },
];
const netColor = (v: Num) => (v === null ? "#94a3b8" : v >= 8 ? "#10b981" : v >= 2 ? "#4ade80" : v > -2 ? "#facc15" : v > -8 ? "#fb923c" : "#f43f5e");
/** En el móvil, tres por fila (o dos, si son cuatro) para que las caras sigan siendo grandes. */
const LAYOUT: Record<number, string> = { 2: "grid-cols-4 sm:grid-cols-2", 3: "grid-cols-6 sm:grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-6 sm:grid-cols-5" };
const longest = (name: string) => Math.max(...surname(name).split(/[ -]/).map((w) => w.length));
const surname = (name: string) => name.split(" ").slice(1).join(" ") || name;

interface CardProps { lineup: Lineup; /** Grupos del mismo tamaño con los que se compara. */ pool: Lineup[]; team?: NBATeam; season?: string; rank?: number; showTeam?: boolean; /** Un dato más a la vista: el de la ordenación elegida. */ extra?: Key; start?: boolean }
export function LineupCard({ lineup: l, pool, team, season = currentSeason(), rank, showTeam, extra, start = false }: CardProps) {
  const [open, setOpen] = useState(start), color = netColor(l.netRtg), size = l.players.length;
  const percentiles = useMemo(() => (open ? Object.fromEntries(NUMBERS.map((n) => [n.key, n.neutral ? null : percentileOf({ lowerIsBetter: !!n.low } as any, l[n.key], pool.map((x) => x[n.key]))])) : {}), [open, l, pool]);
  const quick: [string, string][] = [["MIN", String(l.min)], ...(l.gp === null ? [] : [["GP", String(l.gp)] as [string, string]]), ["OFF", fmt(l.offRtg)], ["DEF", fmt(l.defRtg)], ["+/−", fmt(l.plusMinus, 0, true)], ...NUMBERS.filter((n) => n.key === extra && !/Rtg/.test(n.key)).map((n): [string, string] => [n.label, `${fmt(l[n.key])}${n.unit ?? ""}`])];
  return (
    <li className={cn("overflow-hidden rounded-[1.75rem] border transition-colors", open && "lg:col-span-full")} style={{ borderColor: `${color}${open ? "66" : "2e"}`, background: `radial-gradient(90% 130% at 100% 0%, ${color}1f, rgba(5,9,20,.7) 55%)` }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group block w-full p-4 text-left sm:p-5">
        <span className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5 text-sm font-black text-white">{rank && <span className="rounded-lg bg-white/10 px-2 py-1 font-mono text-xs">{rank}</span>}{showTeam && <><TeamLogo team={l.team} className="h-8 w-8" />{l.team}</>}{!showTeam && !rank && <span className="font-mono text-muted-foreground">{l.min} min</span>}</span>
          <span className="flex items-baseline gap-2"><span className="text-xs font-bold text-muted-foreground">Net rating</span><span className="font-mono text-2xl font-black leading-none sm:text-3xl" style={{ color }}>{fmt(l.netRtg, 1, true)}</span></span>
        </span>
        <span className={cn("mt-4 grid justify-center gap-x-2 gap-y-4 sm:gap-x-3", LAYOUT[size])}>
          {l.players.map((p, k) => <span key={p.id} title={p.name} className={cn("flex min-w-0 flex-col items-center text-center max-sm:col-span-2", size === 5 && k === 3 && "max-sm:col-start-2")}><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className={cn("border-2", size >= 4 ? "h-20 w-20 xl:h-[86px] xl:w-[86px]" : "h-20 w-20 sm:h-28 sm:w-28")} />
            <span className="mt-2 block w-full text-[11px] leading-tight text-muted-foreground sm:text-xs">{p.name.includes(" ") ? p.name.split(" ")[0] : ""}</span><span className={cn("block w-full font-black leading-tight text-white break-words", longest(p.name) > 9 ? (size === 5 ? "text-xs tracking-tighter sm:text-[11px] xl:text-[12.5px]" : "text-[13px] sm:text-base") : longest(p.name) > 7 ? (size === 5 ? "text-[13px] sm:text-xs xl:text-sm" : "text-sm sm:text-base") : "text-sm sm:text-base")}>{surname(p.name)}</span></span>)}
        </span>
        <span className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
          <span className="flex flex-1 flex-wrap gap-x-4 gap-y-1 sm:gap-x-6">{quick.map(([k, v]) => <span key={k}><span className="block text-[11px] text-muted-foreground">{k}</span><span className="font-mono text-[13px] font-bold text-white sm:text-sm">{v}</span></span>)}</span>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-bold text-white transition-colors group-hover:bg-white/15">{open ? "Less" : "More"}<ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden /></span>
        </span>
      </button>
      {open && (
        <div className="border-t border-white/[0.08] bg-black/30 p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {NUMBERS.map((n) => { const v = l[n.key], own = team ? n.team(team) : null, d = v === null || own === null || own === undefined ? null : v - own; return (
              <Tile key={n.key} label={n.label} about={n.about} color={FAMILIES[n.family].color} icon={FAMILIES[n.family].icon} value={v === null ? "—" : `${fmt(v, 1, n.signed)}${n.unit ?? ""}`} percentile={percentiles[n.key]}
                note={d === null || own === null ? undefined : <>Whole team: <span className="font-mono text-white/85">{fmt(own, 1, n.signed)}{n.unit ?? ""}</span>{!n.neutral && Math.abs(d) >= 0.05 && <span className="ml-1 font-bold" style={{ color: (n.low ? -d : d) > 0 ? "#4ade80" : "#fb7185" }}>{(n.low ? -d : d) > 0 ? "better" : "worse"}</span>}</>} />
            ); })}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="text-sm text-muted-foreground">{l.possessions.toLocaleString("en-US")} possessions together{l.gp !== null && <> in {l.gp} games</>}, {l.plusMinus !== null && <>{l.plusMinus > 0 ? "outscoring opponents by" : l.plusMinus < 0 ? "outscored by" : "level on points"}{l.plusMinus !== 0 && ` ${Math.abs(l.plusMinus)} points`}</>}. {l.min < 100 && "Under 100 minutes: luck still weighs a lot."}</p>
            <TierLegend />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Bars compare with the other {pool.length.toLocaleString("en-US")} groups of {size} in our data.</p>
          <div className="mt-4 flex flex-wrap gap-2">{showTeam && <Link to={teamUrl(l.team, season)} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10">{l.team}</Link>}{l.players.map((p) => <Link key={p.id} to={playerUrl(p.id, season)} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10">{p.name}</Link>)}</div>
        </div>
      )}
    </li>
  );
}
export const LineupGrid = ({ children, ordered }: { children: React.ReactNode; ordered?: boolean }) => { const L = ordered ? "ol" : "ul"; return <L className="grid grid-flow-row-dense grid-cols-1 items-start gap-4 lg:grid-cols-2">{children}</L>; };
