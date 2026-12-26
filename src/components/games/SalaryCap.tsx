import { useMemo, useState } from "react";
import { PlayerFace } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import { fmt, showMetric } from "@/services/sports/nbaService";
import { BUDGET, makeCap, priceOf, sumOf } from "@/services/sports/nba/games";
import { Board, Button, NotYet, tone, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Un quinteto con presupuesto. Los precios son de juego y salen de la nota global: no son salarios. */
export default function SalaryCap({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("cap"), [picked, setPicked] = useState<string[]>([]), [done, setDone] = useState(false), q = useMemo(() => makeCap(players, seed), [players, seed]);
  if (!q) return <NotYet />;
  const five = picked.map((id) => q.offers.find((p) => p.id === id)!), spent = five.reduce((t, p) => t + priceOf(p), 0), total = sumOf(five, q.metric), ok = total >= q.target, what = q.metric.label.toLowerCase(), toggle = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 5 ? [...l, id] : l));
  return (
    <Board rule={<>Sign five players with {BUDGET} credits so that their <strong className="text-white">{what}</strong> add up to <strong className="text-white">{q.target}</strong> or more. Prices are made up for the game from each player's overall rating: they are not salaries. Specialists are the bargains.</>} scores={[["In a row", score.streak], ["Best", score.best]]}>
      <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-white/15 bg-[#0b1220] px-4 py-3 shadow-2xl">
        <span className="flex -space-x-2">{Array.from({ length: 5 }, (_, i) => (five[i] ? <button key={i} type="button" disabled={done} aria-label={`Remove ${five[i].name}`} title={five[i].name} onClick={() => toggle(five[i].id)}><PlayerFace player={five[i]} className="h-10 w-10 border-2 border-[#0b1220]" /></button> : <span key={i} className="h-10 w-10 rounded-full border-2 border-dashed border-white/20 bg-[#0b1220]" />))}</span>
        <span className="text-sm text-muted-foreground">Left: <strong className={cn("font-mono text-lg", spent > BUDGET ? "text-rose-400" : "text-white")}>{BUDGET - spent}</strong></span>
        {!done && <Button disabled={five.length < 5 || spent > BUDGET} onClick={() => { setDone(true); score.answer(ok); }}>Sign them</Button>}
      </div>
      {done && <Verdict ok={ok} title={ok ? `Mission accomplished: ${fmt(total)}` : `${fmt(total)}, short of ${q.target}`} onNext={() => { setPicked([]); setDone(false); next(); }}>The best five with this budget gave {fmt(q.bestTotal)}: {q.best.map((p) => p.name).join(", ")}.</Verdict>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{q.offers.map((p) => { const on = picked.includes(p.id), price = priceOf(p); return (
        <button key={p.id} type="button" aria-pressed={on} disabled={done || (!on && (picked.length === 5 || price > BUDGET - spent))} onClick={() => toggle(p.id)} className={cn("flex items-center gap-3 p-3 text-left disabled:cursor-not-allowed", tone(done ? (q.best.includes(p) ? "right" : on ? "idle" : "off") : "idle"), on && "border-cyan-400/60 bg-cyan-400/[0.07]", !done && !on && (picked.length === 5 || price > BUDGET - spent) && "opacity-40")}>
          <PlayerFace player={p} className="h-11 w-11" /><span className="min-w-0 flex-1"><span className="block break-words text-[13px] font-black leading-tight text-white sm:text-sm">{p.name}</span><span className="mt-1 flex items-baseline justify-between gap-2"><strong className="font-mono text-base leading-none text-white">{price}<span className={cn("ml-1 font-sans text-[11px] font-normal text-muted-foreground", done && "hidden sm:inline")}>credits</span></strong>{done ? <span className="font-mono text-sm font-bold leading-none text-cyan-300">{showMetric(q.metric, q.metric.get(p))}</span> : <span className="hidden text-xs text-muted-foreground sm:inline">{p.teams.join("/")}</span>}</span></span>
        </button>
      ); })}</div>
    </Board>
  );
}
