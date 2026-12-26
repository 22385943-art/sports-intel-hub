import { useMemo, useState } from "react";
import { RadarPlot, SERIES } from "@/components/nba/charts";
import { Panel, place } from "@/components/nba/common";
import { PLAYER_METRICS as M, showMetric, type NBAPlayer } from "@/services/sports/nbaService";
import { makeBlind } from "@/services/sports/nba/games";
import { Board, Names, NotYet, useRound, useScore, Verdict, type GameProps } from "./kit";

const AXES = ["Scoring", "Efficiency", "Playmaking", "Rebounding", "Defense", "Impact"], STATS = ["ppg", "rpg", "apg", "stocks36", "ts", "usg", "threeRate", "bpm"].map((k) => M[k]);
/** Lo más marcado del perfil, sacado de sus percentiles. */
const why = (p: NBAPlayer) => { const l = AXES.map((k) => [k.toLowerCase(), p.percentiles[k]] as const).filter((x): x is readonly [string, number] => typeof x[1] === "number").sort((a, b) => b[1] - a[1]), say = ([k, v]: readonly [string, number]) => `${k} (${place(Math.min(99, Math.max(1, Math.round(v))))} percentile)`; return l.length < 4 ? "" : `Highest in ${say(l[0])} and ${say(l[1])}; lowest in ${say(l[l.length - 1])}.`; };

/** Un currículum sin nombre: el perfil y las cifras de esta temporada. */
export default function BlindResume({ players }: GameProps) {
  const [seed, , next] = useRound(), score = useScore("blind"), [picked, setPicked] = useState<string | null>(null), q = useMemo(() => makeBlind(players, seed), [players, seed]);
  if (!q) return <NotYet />;
  const p = q.player, ok = picked === p.id;
  return (
    <Board rule="An anonymous résumé from this season. The four candidates play the same position at a similar level: read the profile and name the player." scores={[["Streak", score.streak], ["Best", score.best]]}>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Player X" note="Percentiles among this season's rotation players."><div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2"><RadarPlot axes={AXES.map((k) => ({ label: k, values: [p.percentiles[k] ?? null] }))} series={[{ name: "Player X", color: SERIES[0] }]} max={320} />
          <dl className="grid grid-cols-2 gap-x-6">{STATS.map((m) => <div key={m.key} title={m.about} className="border-b border-white/[0.05] py-2.5"><dt className="text-xs text-muted-foreground">{m.label}</dt><dd className="font-mono text-lg font-black text-white">{showMetric(m, m.get(p))}</dd></div>)}</dl></div></Panel>
        <Names options={q.options} answer={p.id} picked={picked} onPick={(id) => { setPicked(id); score.answer(id === p.id); }} />
      </div>
      {picked && <Verdict ok={ok} title={ok ? `Yes, ${p.name}` : `It was ${p.name}`} onNext={() => { setPicked(null); next(); }}>{why(p)}</Verdict>}
    </Board>
  );
}
