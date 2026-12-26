import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DataError, PlayerFace, playerUrl } from "@/components/nba/common";
import { PageLoader } from "@/components/shared/States";
import { useGameIndex } from "@/hooks/useNba";
import { cn } from "@/lib/utils";
import { fmt, nbaService } from "@/services/sports/nbaService";
import { makeClass } from "@/services/sports/nba/games";
import { Board, Button, NotYet, tone, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Ocho novatos sin nombre, con su primera temporada: elegir las tres mejores carreras. */
export default function DraftReDo({ players }: GameProps) {
  const { data: index, isError } = useGameIndex(), [seed, , next] = useRound(), score = useScore("draft"), [picked, setPicked] = useState<string[]>([]), [done, setDone] = useState(false), q = useMemo(() => (index ? makeClass(index, players, seed) : null), [index, players, seed]);
  if (isError) return <DataError />;
  if (!index) return <PageLoader />;
  if (!q) return <NotYet />;
  const hits = picked.filter((id) => q.best.includes(id)).length, toggle = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 3 ? [...l, id] : l)), list = done ? [...q.rookies].sort((a, b) => b.vorp - a.vorp) : q.rookies;
  return (
    <Board rule={<>Eight rookies of <strong className="text-white">{q.season}</strong>, without names: only what they did in that first season. Draft the three who went on to have the best careers, measured by career VORP up to today: everything a player has added over a bench-level replacement.</>} scores={[["All three in a row", score.streak], ["Best", score.best]]}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{list.map((r, i) => { const on = picked.includes(r.id), top = q.best.includes(r.id); return (
        <button key={r.id} type="button" aria-pressed={on} disabled={done || (!on && picked.length === 3)} onClick={() => toggle(r.id)} className={cn("p-4 text-left", tone(done ? (top ? "right" : on ? "wrong" : "off") : "idle"), !done && on && "border-cyan-400/60 bg-cyan-400/[0.07]")}>
          <span className="flex items-center gap-3">{done ? <PlayerFace player={{ name: r.name, imageUrl: nbaService.getImageUrl(r.id) }} className="h-11 w-11" /> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 font-mono text-lg font-black text-white/40">?</span>}
            <span className="min-w-0"><span className="block truncate text-sm font-black text-white">{done ? r.name : `Rookie ${String.fromCharCode(65 + i)}`}</span><span className="block text-xs text-muted-foreground">{done ? `${r.team} · career VORP ${fmt(r.vorp)}` : `${r.age ?? "—"} years old`}</span></span></span>
          <span className="mt-4 grid grid-cols-4 gap-y-3 text-center">{([["PTS", fmt(r.ppg)], ["REB", fmt(r.rpg)], ["AST", fmt(r.apg)], ["TS%", fmt(r.ts)], ["MIN", fmt(r.mpg)], ["GP", String(r.gp)], ["STL", fmt(r.spg)], ["BLK", fmt(r.bpg)]] as const).map(([k, v]) => <span key={k}><span className="block text-[11px] text-muted-foreground">{k}</span><span className="block font-mono text-sm font-bold text-white">{v}</span></span>)}</span>
        </button>
      ); })}</div>
      {done ? <Verdict ok={hits === 3} title={`${hits} of the 3 best careers`} onNext={() => { setPicked([]); setDone(false); next(); }} next="Another class">The best: {list.slice(0, 3).map((r, i) => <span key={r.id}>{i > 0 && ", "}<Link to={playerUrl(r.id)} className="font-bold text-cyan-300 hover:underline">{r.name}</Link> ({fmt(r.vorp)})</span>)}.</Verdict>
        : <Button disabled={picked.length < 3} onClick={() => { setDone(true); score.answer(hits === 3); }} className="w-full sm:w-auto">Make the picks</Button>}
    </Board>
  );
}
