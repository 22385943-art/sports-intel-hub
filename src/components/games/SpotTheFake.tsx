import { useMemo, useState } from "react";
import { PlayerFace } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import { showMetric } from "@/services/sports/nbaService";
import { makeImpostor } from "@/services/sports/nba/games";
import { Board, NotYet, tone, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Cinco cifras de un jugador: cuatro son suyas y una es, de verdad, de otro. */
export default function SpotTheFake({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("impostor"), [picked, setPicked] = useState<number | null>(null), q = useMemo(() => makeImpostor(players, seed), [players, seed]);
  if (!q) return <NotYet />;
  const fake = q.rows.findIndex((r) => r.owner), f = q.rows[fake], ok = picked === fake;
  return (
    <Board rule="Five numbers from this season. Four belong to this player; one belongs to somebody else. Which one does not fit?" scores={[["Streak", score.streak], ["Best", score.best]]}>
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[260px_1fr]">
        <div className="flex items-center gap-5 rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 md:flex-col md:p-8 md:text-center"><PlayerFace player={q.player} className="h-20 w-20 md:h-32 md:w-32" /><div><h2 className="text-xl font-black leading-tight text-white">{q.player.name}</h2><p className="mt-1 text-sm text-muted-foreground">{q.player.teams.join("/")} · {q.player.position ?? "—"} · {q.player.age} years</p></div></div>
        <div className="space-y-3">{q.rows.map((r, i) => (
          <button key={r.metric.key} type="button" disabled={picked !== null} title={r.metric.about} onClick={() => { setPicked(i); score.answer(i === fake); }} className={cn("flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left", tone(picked === null ? "idle" : i === fake ? "right" : i === picked ? "wrong" : "off"))}>
            <span className="text-sm text-white/85">{r.metric.label}</span><span className="font-mono text-xl font-black text-white">{showMetric(r.metric, r.value)}</span>
          </button>
        ))}</div>
      </div>
      {picked !== null && <Verdict ok={ok} title={ok ? "Well spotted" : "That one is real"} onNext={() => { setPicked(null); next(); }}>The {showMetric(f.metric, f.value)} in {f.metric.label.toLowerCase()} is {f.owner!.name}'s ({f.owner!.teams.join("/")}). The real number for {q.player.name} is {showMetric(f.metric, f.metric.get(q.player))}.</Verdict>}
    </Board>
  );
}
