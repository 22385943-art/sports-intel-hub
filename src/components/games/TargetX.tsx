import { useMemo, useState } from "react";
import { PlayerFace } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import { fmt, showMetric } from "@/services/sports/nbaService";
import { makeTarget, sumOf, targetScore, TARGET_STATS } from "@/services/sports/nba/games";
import { Board, Button, NotYet, tone, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Elegir a tres de nueve, a ciegas, para que sus medias sumen lo que se pide. */
export default function TargetX({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("target"), [picked, setPicked] = useState<string[]>([]), [done, setDone] = useState<number | null>(null), q = useMemo(() => makeTarget(players, seed), [players, seed]);
  if (!q) return <NotYet />;
  const trio = q.pool.filter((p) => picked.includes(p.id)), sums = TARGET_STATS.map((m) => sumOf(trio, m)), toggle = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 3 ? [...l, id] : l));
  return (
    <Board rule="Pick the three players whose averages this season add up to the target. One trio hits it exactly." scores={[["Last", done ?? "—"], ["Best", score.best || "—"]]}>
      <dl className="grid grid-cols-3 gap-3">{TARGET_STATS.map((m, i) => { const gap = sums[i] - q.target[i]; return <div key={m.key} className="rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-4 text-center md:p-6"><dt className="text-xs text-muted-foreground">{m.label}</dt><dd className="font-mono text-3xl font-black text-white md:text-4xl">{fmt(q.target[i])}</dd>{done !== null && <dd className="mt-1 font-mono text-xs text-white/75">You: {fmt(sums[i])} ({fmt(gap, 1, true)})</dd>}</div>; })}</dl>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{q.pool.map((p) => { const on = picked.includes(p.id), secret = q.secret.includes(p); return (
        <button key={p.id} type="button" aria-pressed={on} disabled={done !== null || (!on && picked.length === 3)} onClick={() => toggle(p.id)} className={cn("flex flex-col items-center p-4 text-center", tone(done !== null ? (secret ? "right" : on ? "wrong" : "off") : "idle"), done === null && on && "border-cyan-400/60 bg-cyan-400/[0.07]")}>
          <PlayerFace player={p} className="h-16 w-16" /><span className="mt-2 w-full truncate text-sm font-black text-white">{p.name}</span><span className="text-xs text-muted-foreground">{p.teams.join("/")}</span>
          {done !== null && <span className="mt-2 font-mono text-xs text-white/85">{TARGET_STATS.map((m) => showMetric(m, m.get(p))).join(" · ")}</span>}
        </button>
      ); })}</div>
      {done === null ? <Button disabled={picked.length < 3} onClick={() => { const s = targetScore(sums, q.target); setDone(s); score.report(s); }} className="w-full sm:w-auto">Check my trio</Button>
        : <Verdict ok={done >= 75} title={`${done} points out of 100`} onNext={() => { setPicked([]); setDone(null); next(); }}>The exact trio was {q.secret.map((p) => p.name).join(", ")}. You lose a point for every point of difference, 1.5 per rebound and 2 per assist.</Verdict>}
    </Board>
  );
}
