import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { PlayerFace, Tabs } from "@/components/nba/common";
import { PageLoader } from "@/components/shared/States";
import { useLeague } from "@/hooks/useNba";
import { cn } from "@/lib/utils";
import { currentSeason, previousSeason, showMetric, type NBAPlayer } from "@/services/sports/nbaService";
import { makePair, makeSeasons } from "@/services/sports/nba/games";
import { Board, Button, NotYet, useRound, useScore, Verdict, type GameProps } from "./kit";

/** Mayor o menor: contra otro jugador, o contra uno mismo la temporada pasada. */
export default function HigherLower({ players }: GameProps) {
  const [mode, setMode] = useState<"players" | "seasons">("players");
  return <Game key={mode} mode={mode} setMode={setMode} players={players} />;
}

function Game({ mode, setMode, players }: { mode: "players" | "seasons"; setMode: (m: "players" | "seasons") => void; players: NBAPlayer[] }) {
  const now = currentSeason(), before = previousSeason(now)!, [seed, , next] = useRound(), score = useScore(`higher-${mode}`), [said, setSaid] = useState<"higher" | "lower" | null>(null), last = useLeague(mode === "seasons" ? before : now).data?.players;
  const q = useMemo(() => (mode === "players" ? makePair(players, seed) : last ? makeSeasons(players, last, seed) : null), [mode, players, last, seed]);
  if (!last) return <PageLoader />;
  if (!q) return <NotYet />;
  const truth = q.hidden > q.value ? "higher" : "lower", ok = said === truth, guess = (g: "higher" | "lower") => { setSaid(g); score.answer(g === truth); };
  const card = (p: NBAPlayer, value: string, note: string, hidden = false) => (
    <div className="flex flex-col items-center rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-6 text-center">
      <PlayerFace player={p} className="h-28 w-28" /><h2 className="mt-4 text-xl font-black leading-tight text-white">{p.name}</h2><p className="mt-1 text-xs text-muted-foreground">{note}</p>
      <p className={cn("mt-4 font-mono text-5xl font-black", hidden ? "text-white/25" : "text-white")}>{hidden ? "?" : value}</p><p className="mt-1 text-xs text-muted-foreground">{q.metric.label}</p>
    </div>
  );
  return (
    <Board rule={mode === "players" ? "Does the player on the right have a higher or a lower number? One miss ends the streak." : `Is the player's number this season higher or lower than in ${before}? One miss ends the streak.`} scores={[["Streak", score.streak], ["Best", score.best]]} actions={<Tabs small label="Mode" value={mode} onChange={setMode} items={[{ id: "players", label: "Two players" }, { id: "seasons", label: "Last season" }]} />}>
      <div className="grid grid-cols-2 gap-3 md:gap-6">{card(q.player, showMetric(q.metric, q.value), mode === "players" ? q.player.teams.join("/") : before)}{card(q.rival, showMetric(q.metric, q.hidden), mode === "players" ? q.rival.teams.join("/") : now, said === null)}</div>
      {said === null ? <div className="mx-auto grid max-w-md grid-cols-2 gap-3"><Button onClick={() => guess("higher")}><ArrowUp className="h-4 w-4" />Higher</Button><Button quiet onClick={() => guess("lower")}><ArrowDown className="h-4 w-4" />Lower</Button></div>
        : <Verdict ok={ok} title={ok ? "Right" : "Streak over"} onNext={() => { setSaid(null); next(); }} next={ok ? "Next" : "Start again"}>{q.rival.name}: {showMetric(q.metric, q.hidden)}, {truth} than {mode === "players" ? `${q.player.name}'s` : "last season's"} {showMetric(q.metric, q.value)}.</Verdict>}
    </Board>
  );
}
