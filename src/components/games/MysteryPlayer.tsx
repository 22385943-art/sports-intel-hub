import { useMemo } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { PlayerFace } from "@/components/nba/common";
import { PlayerPicker } from "@/components/nba/PlayerPicker";
import { cn } from "@/lib/utils";
import { cluesFor, makeMystery } from "@/services/sports/nba/games";
import { Board, Button, DailyTabs, NotYet, useDaily, Verdict, type GameProps } from "./kit";

const TRIES = 8, COLOR = { yes: "border-emerald-400/50 bg-emerald-500/20 text-white", near: "border-amber-400/50 bg-amber-500/15 text-white", no: "border-white/10 bg-white/[0.03] text-white/70" };

/** Adivinar a un jugador de esta temporada con pistas de equipo, talla, edad, dorsal y puntos. */
export default function MysteryPlayer({ players, teams }: GameProps) {
  const game = useDaily("mystery"), target = useMemo(() => makeMystery(players, game.seed), [players, game.seed]), byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  if (!target) return <NotYet />;
  const guesses = game.moves.map((id) => byId.get(id)).filter((p) => !!p), won = guesses.some((p) => p.id === target.id), over = won || guesses.length >= TRIES;
  return (
    <Board rule={`Name the player of this season in ${TRIES} tries. Green: the same. Amber: close (same division, two inches, two years, three numbers or three points). Arrows point towards the answer.`} scores={[["Tries left", Math.max(0, TRIES - guesses.length)]]} actions={<DailyTabs game={game} />}>
      {!over && <PlayerPicker players={players} onPick={(p) => game.play(p.id)} label="Guess the player" placeholder="Type a name" quiet skip={(p) => game.moves.includes(p.id)} className="mx-auto max-w-xl" />}
      {over && <Verdict ok={won} title={won ? `${target.name}, in ${guesses.length}` : `It was ${target.name}`} onNext={game.another} next="Practice another">{game.daily && "There is a new one every day."}</Verdict>}
      <ol className="space-y-3">{[...guesses].reverse().map((p) => (
        <li key={p.id} className="rounded-2xl border border-white/[0.06] bg-[#050914]/80 p-3 md:flex md:items-center md:gap-5 md:p-4">
          <p className="mb-3 flex items-center gap-3 md:mb-0 md:w-56 md:shrink-0"><PlayerFace player={p} className="h-10 w-10" /><strong className="min-w-0 truncate text-sm text-white">{p.name}</strong></p>
          <dl className="grid flex-1 grid-cols-4 gap-1.5 sm:grid-cols-7">{cluesFor(p, target, teams).map((c) => <div key={c.label} className={cn("rounded-lg border px-1 py-1.5 text-center", COLOR[c.state])}><dt className="text-[11px] text-muted-foreground">{c.label}</dt><dd className="flex items-center justify-center gap-0.5 font-mono text-sm font-bold">{c.value}{c.arrow === "up" ? <ArrowUp className="h-3.5 w-3.5" aria-label="higher" /> : c.arrow === "down" ? <ArrowDown className="h-3.5 w-3.5" aria-label="lower" /> : null}</dd></div>)}</dl>
        </li>
      ))}</ol>
      {!over && guesses.length > 0 && !game.daily && <Button quiet onClick={game.another}>Skip this one</Button>}
    </Board>
  );
}
