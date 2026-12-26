/** Ficha de un contrato: lo que cobra el jugador, lo que vale lo que rinde y los años que quedan. */
import { useState, type ReactNode } from "react";
import { ArrowLeftRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { fmt, PLAYER_METRICS as M, worthOf, type Contract, type NBAPlayer, type Num, type PlayerFuture, type SalaryFile } from "@/services/sports/nbaService";
import { isRotation, percentileOf } from "@/services/sports/nba/metrics";
import { PlayerFace, playerUrl, TeamLogo } from "./common";
import { MetricTile, TierLegend } from "./stats";

export const GOOD = "#10b981", BAD = "#f43f5e", PAID = "#cbd5e1";
/** Millones de dólares. */
export const money = (x: Num | undefined, decimals = 1) => (x === null || x === undefined ? "—" : `$${(Math.abs(x) / 1e6).toFixed(decimals)}M`);
export const signedMoney = (x: Num | undefined, decimals = 1) => (x === null || x === undefined ? "—" : `${x < 0 ? "−" : "+"}${money(x, decimals)}`);
export const salaryText = (c: Pick<Contract, "salary" | "about">, decimals = 1) => (c.salary === null ? "—" : `${c.about ? "about " : ""}${money(c.salary, decimals)}`);
export const KINDS: Record<Contract["kind"], { label: string; color: string }> = { rookie: { label: "First four seasons", color: "#22d3ee" }, minimum: { label: "Minimum deal", color: "#c084fc" }, middle: { label: "Mid-size deal", color: "#fb923c" }, big: { label: "Over $25M", color: "#facc15" } };
export interface Deal extends Contract { player: NBAPlayer; /** Ha jugado lo bastante esta temporada para juzgarlo. */ played: boolean }

const POSITIONS: Record<string, string> = { G: "Guard", F: "Forward", C: "Center" };
/** Cobra y vale, en la misma escala que el resto de la lista. */
export const PaidWorth = ({ salary, worth, top, slim }: { salary: number; worth: number; top: number; slim?: boolean }) => (
  <span className={cn("block space-y-1.5", slim && "space-y-1")} role="img" aria-label={`Paid ${money(salary)}, worth ${money(worth)}`}>
    {[{ k: "Paid", v: salary, c: PAID }, { k: "Worth", v: worth, c: worth >= salary ? GOOD : BAD }].map(({ k, v, c }) => (
      <span key={k} className="grid grid-cols-[40px_minmax(0,1fr)_52px] items-center gap-2 text-[11px]"><span className="font-bold text-white/60">{k}</span><span className="block h-2 overflow-hidden rounded-full bg-white/[0.06]"><span className="block h-full rounded-full" style={{ width: `${Math.max(1.5, Math.min(100, (100 * v) / top))}%`, background: `linear-gradient(90deg, ${c}80, ${c})` }} /></span><span className="text-right font-mono font-black text-white">{money(v)}</span></span>
    ))}
  </span>
);

export function DealCard({ deal: d, place, top, file, future, players, big }: { deal: Deal; place?: number; top: number; file: SalaryFile; future?: PlayerFuture; players: NBAPlayer[]; big?: boolean }) {
  const [open, setOpen] = useState(false), p = d.player, color = (d.surplus ?? 0) >= 0 ? GOOD : BAD;
  const balance = <span className={cn(big ? "flex items-baseline gap-3" : "block shrink-0 text-right")}><span className={cn("block font-mono font-black leading-none", big ? "text-4xl" : "text-lg sm:text-xl")} style={{ color }}>{signedMoney(d.surplus)}</span><span className={cn("block text-muted-foreground", big ? "text-sm" : "mt-1 text-[11px]")}>{(d.surplus ?? 0) >= 0 ? "underpaid" : "overpaid"}</span></span>;
  return (
    <li className={cn("overflow-hidden rounded-[1.75rem] border transition-colors", open && big && "xl:col-span-3")} style={{ borderColor: open || big ? `${color}59` : "rgba(255,255,255,.07)", background: big || open ? `radial-gradient(120% 130% at 0% 0%, ${color}38 0%, ${color}12 45%, rgba(5,9,20,.85) 100%)` : "rgba(5,9,20,.8)" }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("group w-full text-left", big ? "block p-5" : "flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:flex-nowrap sm:px-5")}>
        <span className={cn("flex min-w-0 items-center", big ? "gap-4" : "flex-1 gap-3 sm:gap-4")}>
          {!big && <span className="w-5 shrink-0 text-right font-mono text-sm font-black text-white/50">{place}</span>}
          <PlayerFace player={p} className={big ? "h-24 w-24 border-2" : "h-14 w-14 sm:h-16 sm:w-16"} />
          <span className="min-w-0 flex-1">
            <span className={cn("block font-black leading-tight text-white", big ? "text-xl sm:text-2xl" : "text-base sm:text-lg")}>{p.name}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-muted-foreground"><span className="flex items-center gap-1.5 font-bold text-white/80"><TeamLogo team={d.team} className="h-5 w-5" />{d.team}</span><span>{POSITIONS[d.position ?? ""] ?? d.position}{d.age ? `, ${d.age}` : ""}</span></span>
            <span className="mt-1.5 block text-xs font-bold" style={{ color: KINDS[d.kind].color }}>{KINDS[d.kind].label}</span>
          </span>
          {!big && balance}
        </span>
        {big && <span className="mt-4 block">{balance}</span>}
        <span className={cn("flex items-center gap-3", big ? "mt-3" : "w-full sm:w-[340px]")}><span className="min-w-0 flex-1"><PaidWorth salary={d.salary!} worth={d.worth!} top={top} /></span><ChevronDown className={cn("h-5 w-5 shrink-0 text-white/70 transition-transform group-hover:text-white", open && "rotate-180")} aria-hidden /></span>
      </button>
      {open && <Details deal={d} file={file} future={future} players={players} />}
    </li>
  );
}

const STATS = ["ppg", "rpg", "apg", "ts", "bpm", "vorp", "onOff", "dbpm"];
function Details({ deal: d, file, future, players }: { deal: Deal; file: SalaryFile; future?: PlayerFuture; players: NBAPlayer[] }) {
  const p = d.player, pool = players.filter(isRotation), about = d.about === "deduced" ? "The exact salary of this season has not been published. This is what the total and the length of the deal imply with the usual raises." : d.about === "minimum" ? "Signed during the season. The terms have not been published, so we assume a minimum contract." : null;
  return (
    <div className="space-y-6 border-t border-white/10 p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{STATS.map((k) => { const m = M[k], v = m.get(p); return <MetricTile key={k} metric={m} value={v} percentile={percentileOf(m, v, pool.map(m.get))} />; })}</div>
      <TierLegend />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div><h4 className="mb-3 text-sm font-black text-white">The contract</h4>
          <dl className="divide-y divide-white/[0.07] text-sm">
            <Line k="Salary this season">{salaryText(d, 2)}</Line><Line k="Wins added in 82 games">{fmt(d.wins, 1, true)}</Line><Line k="Those wins cost">{money(d.worth, 2)}</Line>
            <Line k="Under contract through">{d.until ?? "Not known"}</Line>{d.extension && <Line k="Extension already signed">{money(d.extension.total, 0)} over {d.extension.years} {d.extension.years === 1 ? "year" : "years"}</Line>}
            {d.veto && <Line k="Trades">Can veto any trade</Line>}{d.blocked && d.blocked > file.updated.slice(0, 10) && <Line k="Cannot be traded until">{new Date(`${d.blocked}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}</Line>}{d.kicker && <Line k="Bonus if traded">Up to {d.kicker}%</Line>}
          </dl>
          {about && <p className="mt-3 text-xs leading-relaxed text-amber-200/90">{about}</p>}
        </div>
        {future && <Years deal={d} file={file} future={future} />}
      </div>
      <p className="flex flex-wrap gap-2"><LinkButton to={playerUrl(p.id)} icon={<ArrowUpRight className="h-4 w-4" aria-hidden />}>Full profile</LinkButton><LinkButton to={`/nba/trades?team=${d.team}`} icon={<ArrowLeftRight className="h-4 w-4" aria-hidden />}>{d.team} trade ideas</LinkButton></p>
    </div>
  );
}
const Line = ({ k, children }: { k: string; children: ReactNode }) => <div className="flex items-baseline justify-between gap-4 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-bold text-white">{children}</dd></div>;
export const LinkButton = ({ to, icon, children }: { to: string; icon: ReactNode; children: ReactNode }) => <Link to={to} className="flex items-center gap-2 rounded-full bg-white/[0.08] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/15">{icon}{children}</Link>;

/** Lo que se espera que valga cada año que queda, con su rango, frente a lo que cobra hoy. */
function Years({ deal: d, file, future }: { deal: Deal; file: SalaryFile; future: PlayerFuture }) {
  const now = Number(file.season.slice(0, 4)) + 1, end = d.untilEnd ?? now, first = { season: file.season, v: [d.worth!, d.worth!, d.worth!], now: true };
  const rows = [first, ...future.seasons.filter((s) => { const e = Number(s.season.slice(0, 4)) + 1; return e > now && e <= end; }).map((s) => ({ season: s.season, v: s.value.map((x) => worthOf(file, x)), now: false }))];
  if (rows.length < 2) return <div><h4 className="mb-2 text-sm font-black text-white">The years left</h4><p className="text-sm text-muted-foreground">{d.until ? "This is the last season of the deal: a free agent next summer." : "We do not know of any season beyond this one."}</p></div>;
  const top = 1.05 * Math.max(d.salary!, ...rows.map((r) => r.v[2])), x = (v: number) => `${(100 * Math.min(v, top)) / top}%`;
  return (
    <div><h4 className="text-sm font-black text-white">The years left</h4><p className="mb-4 mt-1 text-xs leading-relaxed text-muted-foreground">What our development curves expect the performance to be worth. The thin line holds 8 out of 10 cases; the white mark is today's salary.</p>
      <ul className="space-y-3">{rows.map((r) => { const good = r.v[0] >= d.salary!, c = good ? GOOD : BAD; return (
        <li key={r.season} className="grid grid-cols-[58px_minmax(0,1fr)_58px] items-center gap-3 text-sm" title={r.now ? undefined : `${r.season}: ${money(r.v[0])}, between ${money(r.v[1])} and ${money(r.v[2])}`}><span className="font-mono text-xs font-bold text-white/80">{r.season}</span>
          <span className="relative block h-5"><span className="absolute inset-y-1 left-0 rounded-full" style={{ width: x(r.v[0]), background: `linear-gradient(90deg, ${c}66, ${c})` }} />{!r.now && <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-white/45" style={{ left: x(r.v[1]), width: `calc(${x(r.v[2])} - ${x(r.v[1])})` }} />}<span className="absolute -inset-y-0.5 w-0.5 rounded bg-white" style={{ left: x(d.salary!) }} /></span>
          <span className="text-right font-mono font-black" style={{ color: c }}>{money(r.v[0])}</span></li>
      ); })}</ul>
      <p className="mt-3 text-xs text-muted-foreground">Yearly raises are not included: we only know this season's salary.</p>
    </div>
  );
}
