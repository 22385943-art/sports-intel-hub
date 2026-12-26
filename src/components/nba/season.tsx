/** Piezas de la proyección de la temporada: rango de victorias, reparto de puestos y cuadro de eliminatorias. */
import { useState } from "react";
import { Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { likely, type PlayedSeason, type PlayedSeries, type TeamOutlook } from "@/services/sports/nbaService";
import { SERIES } from "./charts";
import { place, TeamLogo, teamUrl } from "./common";

const BLUE = SERIES[0];

/** Del peor al mejor resultado probable (8 de cada 10 simulaciones), con la media señalada. */
export const WinRange = ({ team: t, from, to }: { team: TeamOutlook; from: number; to: number }) => { const x = (v: number) => `${(100 * (v - from)) / (to - from)}%`; return (
  <span className="relative block h-4" title={`${t.low} to ${t.high} wins in 8 out of 10 simulations`}><span className="absolute inset-x-0 top-1/2 h-px bg-white/10" /><span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ left: x(t.low), width: `${(100 * (t.high - t.low)) / (to - from)}%`, backgroundColor: BLUE, opacity: 0.55 }} /><span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#050914] bg-white" style={{ left: x(t.projected) }} /></span>
); };

/** Cuántas veces acaba con cada total de victorias. */
export function WinsHistogram({ team: t }: { team: TeamOutlook }) {
  const [on, setOn] = useState<number | null>(null), { from, chances } = t.spread, a = Math.max(0, chances.findIndex((p) => p >= 0.002)), z = chances.length - [...chances].reverse().findIndex((p) => p >= 0.002), bars = chances.slice(a, z), top = Math.max(...bars), first = from + a, active = on ?? Math.round(t.projected) - first;
  return (
    <figure onMouseLeave={() => setOn(null)}>
      <div className="flex h-28 items-end gap-0.5" role="img" aria-label={`${t.team}: ${t.projected} wins on average, between ${t.low} and ${t.high} in 8 out of 10 simulations`}>{bars.map((p, i) => { const wins = first + i, inside = wins >= t.low && wins <= t.high; return <span key={wins} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)} className="flex h-full min-w-0 flex-1 items-end"><span className="block w-full rounded-t-[3px]" style={{ height: `${Math.max(1.5, (100 * p) / top)}%`, backgroundColor: BLUE, opacity: i === on ? 1 : inside ? 0.85 : 0.35 }} /></span>; })}</div>
      <div className="mt-1.5 flex justify-between font-mono text-xs text-muted-foreground"><span>{first}</span><span>{first + bars.length - 1} wins</span></div>
      <figcaption className="mt-1 text-xs text-muted-foreground"><strong className="font-mono text-white">{first + active} wins</strong>: {likely(bars[active])} of the simulations. The solid bars hold 8 out of 10.</figcaption>
    </figure>
  );
}

const ZONES = [{ to: 6, label: "Playoffs" }, { to: 10, label: "Play-in" }, { to: 15, label: "Out" }];
/** Dónde puede acabar cada equipo: cuanto más intenso, más veces ocurre. */
export function SeedGrid({ teams, name }: { teams: TeamOutlook[]; name: string }) {
  const average = (t: TeamOutlook) => t.seeds.reduce((s, p, i) => s + p * (i + 1), 0), rows = [...teams].sort((a, b) => average(a) - average(b));
  return (
    <table className="w-full table-fixed border-separate border-spacing-[2px] text-center"><caption className="sr-only">{name}: chance of each seed</caption>
      <thead><tr className="text-[11px] text-muted-foreground"><th className="w-[52px] sm:w-[72px]" />{ZONES.map((z, i) => { const n = z.to - (ZONES[i - 1]?.to ?? 0); return <th key={z.label} colSpan={n} className="border-b border-white/15 pb-1 font-bold text-white/80">{z.label}</th>; })}</tr>
        <tr className="font-mono text-[11px] text-muted-foreground"><th className="text-left font-sans font-medium">Seed</th>{Array.from({ length: 15 }, (_, i) => <th key={i} className="py-1 font-bold">{i + 1}</th>)}</tr></thead>
      <tbody>{rows.map((t) => (
        <tr key={t.team}><th scope="row" className="py-0.5 text-left"><Link to={teamUrl(t.team)} className="flex items-center gap-1.5 text-xs font-black text-white hover:text-cyan-300 sm:text-sm"><TeamLogo team={t.team} className="hidden h-5 w-5 sm:block" />{t.team}</Link></th>
          {t.seeds.map((p, i) => <td key={i} title={`${t.team}, ${place(i + 1)} seed: ${likely(p)}`} className="h-8 rounded-[5px] p-0 font-mono text-[11px] font-bold" style={{ backgroundColor: p < 0.005 ? "rgba(255,255,255,0.03)" : `rgba(51,140,237,${0.14 + 0.86 * Math.min(1, p / 0.7)})`, color: "#fff" }}>{p >= 0.045 ? Math.round(100 * p) : ""}</td>)}</tr>
      ))}</tbody>
    </table>
  );
}

// ── Cuadro de eliminatorias ────────────────────────────────────────────────────
const Side = ({ team, seed, won, games }: { team: string; seed?: number; won: boolean; games: number }) => <span className={cn("flex items-center gap-2 px-2.5 py-1.5", won ? "text-white" : "text-white/50")}><TeamLogo team={team} className={cn("h-5 w-5", !won && "opacity-50")} /><span className="w-3 font-mono text-[11px] text-muted-foreground">{seed}</span><span className={cn("flex-1 text-sm", won ? "font-black" : "font-bold")}>{team}</span><span className="font-mono text-sm font-black">{games}</span></span>;
const Series = ({ s, seeds, final }: { s: PlayedSeries; seeds: Record<string, number>; final?: boolean }) => { const high = s.winner === s.high; return <div className={cn("overflow-hidden rounded-xl border bg-black/30", final ? "border-amber-400/50" : "border-white/[0.09]")}><Side team={s.high} seed={seeds[s.high]} won={high} games={high ? 4 : s.lost} /><span className="block h-px bg-white/[0.08]" /><Side team={s.low} seed={seeds[s.low]} won={!high} games={high ? s.lost : 4} /></div>; };
const ROUNDS = ["First round", "Semifinals", "Conference final"];
/** Este a la izquierda, Oeste a la derecha y la final en medio. En el móvil, una conferencia debajo de otra. */
export function Bracket({ season: x }: { season: PlayedSeason }) {
  const side = (c: number, flip: boolean) => { const rounds = x.bracket[c].map((l, r) => ({ l, r })); return (
    <section aria-label={c ? "West" : "East"} className="min-w-0"><h3 className={cn("mb-3 text-sm font-black text-white", flip && "xl:text-right")}>{c ? "West" : "East"}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-3">{(flip ? [...rounds].reverse() : rounds).map(({ l, r }) => <div key={r} className={cn("flex flex-col gap-3", flip && "order-[var(--o)] sm:order-none")} style={{ "--o": r } as React.CSSProperties}><p className="text-xs font-bold text-muted-foreground">{ROUNDS[r]}</p><div className="grid flex-1 grid-cols-2 content-around gap-3 sm:grid-cols-1">{l.map((s) => <Series key={s.high} s={s} seeds={x.seeds} />)}</div></div>)}</div></section>
  ); };
  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_190px_1fr] xl:gap-5">
      {side(0, false)}
      <div className="order-last flex flex-col justify-center gap-3 xl:order-none"><p className="text-xs font-bold text-muted-foreground xl:text-center">NBA Finals</p><Series s={x.final} seeds={x.seeds} final /><p className="flex items-center gap-2 font-black text-amber-300 xl:justify-center"><Trophy className="h-4 w-4" aria-hidden />{x.champion} in {4 + x.final.lost}</p></div>
      {side(1, true)}
    </div>
  );
}
