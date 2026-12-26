import { useState } from "react";
import { ArrowLeft, ArrowUpDown, Crosshair, FileQuestion, Grid3x3, HelpCircle, Link2, ListOrdered, Map, Target, UserX, Users, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import BlindResume from "@/components/games/BlindResume";
import DraftReDo from "@/components/games/DraftReDo";
import HigherLower from "@/components/games/HigherLower";
import { bestOf, type GameProps } from "@/components/games/kit";
import MysteryPlayer from "@/components/games/MysteryPlayer";
import SalaryCap from "@/components/games/SalaryCap";
import ShotChartDetective from "@/components/games/ShotChartDetective";
import Sorter from "@/components/games/Sorter";
import SpotTheFake from "@/components/games/SpotTheFake";
import TargetX from "@/components/games/TargetX";
import TeammateChain from "@/components/games/TeammateChain";
import TheGrid from "@/components/games/TheGrid";
import { DataError, PageHeader } from "@/components/nba/common";
import { PageLoader } from "@/components/shared/States";
import { useLeague } from "@/hooks/useNba";
import { currentSeason } from "@/services/sports/nbaService";

interface GameInfo { id: string; title: string; about: string; icon: LucideIcon; play: (p: GameProps) => JSX.Element; /** Clave de la mejor marca y su unidad. */ best?: [key: string, unit: string] }
const GROUPS: { title: string; note: string; games: GameInfo[] }[] = [
  { title: "Every day", note: "The same challenge for everybody, new each day. Practice as much as you like.", games: [
    { id: "mystery", title: "Mystery Player", about: "Eight tries to name a player from height, age, number and team clues.", icon: HelpCircle, play: MysteryPlayer },
    { id: "grid", title: "The Grid", about: "Nine squares: teams and achievements since 1996-97.", icon: Grid3x3, play: TheGrid },
    { id: "chain", title: "Teammate Chain", about: "Two stars who never met. Who played with both?", icon: Link2, play: TeammateChain },
  ] },
  { title: "Arcade", note: "Keep the streak alive.", games: [
    { id: "higher", title: "Higher or Lower", about: "Two players, or one player against last season.", icon: ArrowUpDown, play: HigherLower, best: ["higher-players", "in a row"] },
    { id: "sorter", title: "The Sorter", about: "Put five players in order.", icon: ListOrdered, play: Sorter, best: ["sorter", "in a row"] },
    { id: "impostor", title: "Spot the Impostor", about: "Five numbers, and one belongs to somebody else.", icon: UserX, play: SpotTheFake, best: ["impostor", "in a row"] },
    { id: "shots", title: "Shot Chart Detective", about: "Guess the player from every shot of the season.", icon: Map, play: ShotChartDetective, best: ["shots", "in a row"] },
  ] },
  { title: "General manager", note: "Think like a front office.", games: [
    { id: "cap", title: "Salary Cap", about: "Five players, 100 credits and a target.", icon: Users, play: SalaryCap, best: ["cap", "in a row"] },
    { id: "target", title: "Target X", about: "Three players whose averages add up to the target.", icon: Target, play: TargetX, best: ["target", "of 100"] },
    { id: "blind", title: "Blind Résumé", about: "A profile without a name. Who is it?", icon: FileQuestion, play: BlindResume, best: ["blind", "in a row"] },
    { id: "draft", title: "Draft Redo", about: "Eight anonymous rookies. Find the three best careers.", icon: Crosshair, play: DraftReDo, best: ["draft", "in a row"] },
  ] },
];
const GAMES = GROUPS.flatMap((g) => g.games);

export default function GamesHub() {
  const [params] = useSearchParams(), season = currentSeason(), { data, isError } = useLeague(season), game = GAMES.find((g) => g.id === params.get("game"));
  if (isError) return <DataError />;
  if (!data) return <PageLoader />;
  if (!game) return <Menu />;
  const Play = game.play;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link to="/nba/arena" className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" />All games</Link>
      <PageHeader title={game.title} />
      <Play key={game.id} players={data.players} teams={data.teams} />
    </div>
  );
}

function Menu() {
  // Se leen al abrir el menú: al volver de un juego, la marca nueva ya está.
  const [bests] = useState(() => Object.fromEntries(GAMES.map((g) => [g.id, g.best ? bestOf(g.best[0]) : 0])));
  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      <PageHeader kicker="Games" title="NBA" accent="Arena">Eleven games, all with real numbers: this season's, up to last night, or every season since 1996-97.</PageHeader>
      {GROUPS.map((group) => (
        <section key={group.title}>
          <h2 className="text-lg font-black text-white">{group.title}</h2><p className="mb-4 mt-1 text-sm text-muted-foreground">{group.note}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{group.games.map(({ id, title, about, icon: Icon, best }) => (
            <Link key={id} to={`/nba/arena?game=${id}`} className="group flex items-start gap-4 rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 transition-colors hover:border-cyan-400/40 hover:bg-white/[0.04]">
              <span className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-3 text-cyan-300"><Icon className="h-6 w-6" aria-hidden /></span>
              <span className="min-w-0"><strong className="block text-base font-black text-white group-hover:text-cyan-300">{title}</strong><span className="mt-1 block text-sm leading-snug text-muted-foreground">{about}</span>{best && bests[id] > 0 && <span className="mt-2 block text-xs font-bold text-emerald-300">Your best: {bests[id]} {best[1]}</span>}</span>
            </Link>
          ))}</div>
        </section>
      ))}
    </div>
  );
}
