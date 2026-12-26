import { useMemo, useState } from "react";
import { EmptyState, RetryButton } from "@/components/shared/States";
import { heat, ShotMap } from "@/components/ShotChart";
import { useShots } from "@/hooks/useNba";
import { makeShots } from "@/services/sports/nba/games";
import { Board, Button, Names, NotYet, useRound, useScore, Verdict, type GameProps } from "./kit";

/** ¿De quién es este mapa de tiros? Tiros reales de esta temporada. */
export default function ShotChartDetective({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("shots"), [picked, setPicked] = useState<string | null>(null), [zones, setZones] = useState(false), q = useMemo(() => makeShots(players, seed), [players, seed]), { data, isError } = useShots("player", q?.player.id ?? "", !!q);
  if (!q) return <NotYet />;
  const ok = picked === q.player.id;
  return (
    <Board rule="Every shot one player has taken this season, seen from above with the basket at the bottom. Whose are they?" scores={[["Streak", score.streak], ["Best", score.best]]}>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-4 md:p-6">
          <div className="mx-auto max-w-xl">{isError ? <EmptyState title="The shots could not be loaded"><RetryButton /></EmptyState> : data ? <ShotMap shots={data.shots} league={data.league} mode={zones ? "zones" : "shots"} /> : <p className="py-24 text-center text-sm text-muted-foreground">Loading shots...</p>}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"><span>{data ? `${data.shots.length} shots` : ""}</span>{zones ? <span className="flex items-center gap-1.5">Field goal % below the league{[-0.1, -0.04, 0, 0.04, 0.1].map((d) => <span key={d} className="h-3 w-3 rounded-sm" style={{ backgroundColor: heat(d) }} />)}above</span> : <Button quiet onClick={() => setZones(true)} className="px-3 py-2 text-xs">Hint: show the zones</Button>}</div>
        </div>
        <Names options={q.options} answer={q.player.id} picked={picked} onPick={(id) => { setPicked(id); score.answer(id === q.player.id); }} />
      </div>
      {picked && <Verdict ok={ok} title={ok ? `Yes, ${q.player.name}` : `It was ${q.player.name}`} onNext={() => { setPicked(null); setZones(false); next(); }} />}
    </Board>
  );
}
