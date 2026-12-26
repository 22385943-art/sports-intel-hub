import { useMemo, useState } from "react";
import { PlayerFace } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import { showMetric } from "@/services/sports/nbaService";
import { makeSort } from "@/services/sports/nba/games";
import { Board, Button, NotYet, tone, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Ordenar a cinco jugadores de mayor a menor, tocándolos por orden. */
export default function Sorter({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("sorter"), [order, setOrder] = useState<string[]>([]), [done, setDone] = useState(false), q = useMemo(() => makeSort(players, seed), [players, seed]);
  if (!q) return <NotYet />;
  const hits = order.filter((id, i) => q.order[i] === id).length, toggle = (id: string) => setOrder((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])), list = done ? q.order.map((id) => q.players.find((p) => p.id === id)!) : q.players;
  return (
    <Board rule={<>Tap the five players from <strong className="text-white">most to least {q.metric.label.toLowerCase()}</strong> this season. Tap again to take one back.</>} scores={[["Perfect in a row", score.streak], ["Best", score.best]]}>
      <ol className="space-y-3">{list.map((p, i) => {
        const at = order.indexOf(p.id);
        return <li key={p.id}><button type="button" disabled={done} aria-pressed={at >= 0} onClick={() => toggle(p.id)} className={cn("flex w-full items-center gap-4 p-3 text-left", tone(done ? (at === i ? "right" : "wrong") : "idle"), !done && at >= 0 && "border-cyan-400/60 bg-cyan-400/[0.07]")}>
          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-mono text-sm font-black", at >= 0 || done ? "border-white/30 text-white" : "border-dashed border-white/20 text-white/30")}>{done ? i + 1 : at >= 0 ? at + 1 : ""}</span>
          <PlayerFace player={p} className="h-12 w-12" /><span className="min-w-0 flex-1"><span className="block truncate font-black text-white">{p.name}</span><span className="block text-xs text-muted-foreground">{p.teams.join("/")}{done && at !== i && ` · you said ${at + 1}`}</span></span>
          {done && <span className="font-mono text-lg font-black text-white">{showMetric(q.metric, q.metric.get(p))}</span>}
        </button></li>;
      })}</ol>
      {done ? <Verdict ok={hits === 5} title={hits === 5 ? "Perfect order" : `${hits} of 5 in the right place`} onNext={() => { setOrder([]); setDone(false); next(); }} /> : <Button disabled={order.length < 5} onClick={() => { setDone(true); score.answer(hits === 5); }} className="w-full sm:w-auto">Confirm the order</Button>}
    </Board>
  );
}
