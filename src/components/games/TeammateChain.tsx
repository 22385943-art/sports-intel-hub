import { useMemo } from "react";
import { ArrowLeftRight } from "lucide-react";
import { DataError, PlayerFace } from "@/components/nba/common";
import { PlayerPicker } from "@/components/nba/PlayerPicker";
import { PageLoader } from "@/components/shared/States";
import { nbaService } from "@/services/sports/nbaService";
import { makeChain, together, type Alum } from "@/services/sports/nba/games";
import { Board, Button, DailyTabs, EVERYONE, NotYet, span, useAlumni, useDaily, Verdict, yearsOf, type GameProps } from "./kit";

const TRIES = 6, shared = (a: Alum, b: Alum) => together(a, b).map((x) => `${x.team} ${span(x.years)}`).join("; "), Face = ({ a, className }: { a: Alum; className: string }) => <PlayerFace player={{ name: a.name, imageUrl: nbaService.getImageUrl(a.id) }} className={className} />;

/** Dos estrellas que nunca coincidieron: hay que dar con un compañero de las dos. */
export default function TeammateChain({ players }: GameProps) {
  const game = useDaily("chain"), all = useAlumni(players), q = useMemo(() => (all?.alumni.length ? makeChain(all.alumni, game.seed) : null), [all, game.seed]);
  if (all?.isError) return <DataError />;
  if (!all) return <PageLoader />;
  if (!q) return <NotYet />;
  const tries = game.moves.filter((m) => m !== "end").map((id) => all.byId.get(id)).filter((a): a is Alum => !!a), won = tries.find((a) => q.answers.includes(a)), over = !!won || tries.length >= TRIES || game.moves.includes("end");
  const side = (a: Alum) => <div className="flex min-w-0 flex-1 flex-col items-center text-center"><Face a={a} className="h-20 w-20 md:h-28 md:w-28" /><strong className="mt-3 text-base leading-tight text-white md:text-xl">{a.name}</strong><span className="mt-1 text-xs text-muted-foreground">{a.from - 1}–{String(a.to).slice(2)}</span></div>;
  return (
    <Board rule="These two never played together. Find somebody who was a teammate of both: same team and same season with each, since 1996-97. A trade in the middle of a season counts." scores={[["Tries left", Math.max(0, TRIES - tries.length)]]} actions={<DailyTabs game={game} />}>
      <div className="flex items-center gap-4 rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-6 md:p-8">{side(q.from)}<div className="flex w-20 shrink-0 flex-col items-center md:w-32">{won ? <><Face a={won} className="h-16 w-16 border-2 border-emerald-400 md:h-24 md:w-24" /><span className="mt-2 text-center text-xs font-bold leading-tight text-white">{won.name}</span></> : <><span className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-white/25 md:h-20 md:w-20"><ArrowLeftRight className="h-6 w-6 text-white/40" aria-hidden /></span><span className="mt-2 text-center text-xs text-muted-foreground">{q.answers.length} right answers</span></>}</div>{side(q.to)}</div>
      {!over && <PlayerPicker players={all.list} quiet weight={(k) => k.alum.seasons} detail={yearsOf} empty={EVERYONE} skip={(k) => k.id === q.from.id || k.id === q.to.id || game.moves.includes(k.id)} onPick={(k) => game.play(k.id)} label="Teammate of both" placeholder="Who played with both?" className="mx-auto max-w-xl" />}
      {over && <Verdict ok={!!won} title={won ? `${won.name}, at try ${tries.length}` : "Nobody found this time"} onNext={game.another} next="Practice another">{won ? <>With {q.from.name}: {shared(won, q.from)}. With {q.to.name}: {shared(won, q.to)}.</> : null}{game.daily && " There is a new pair every day."}</Verdict>}
      {tries.length > 0 && <ol className="space-y-2">{[...tries].reverse().filter((a) => a !== won).map((a) => { const x = shared(a, q.from), y = shared(a, q.to); return <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#050914]/80 p-3 text-sm text-white/80"><Face a={a} className="h-10 w-10" /><span><strong className="text-white">{a.name}</strong>: {x || y ? <>with {x ? q.from.name : q.to.name} ({x || y}), but never with {x ? q.to.name : q.from.name}.</> : "never with either of them."}</span></li>; })}</ol>}
      {over && <div className="rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 md:p-7"><h2 className="mb-4 text-lg font-black text-white">All the right answers</h2><ul className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">{q.answers.slice(0, 20).map((a) => <li key={a.id} className="flex items-start gap-3 text-sm"><Face a={a} className="h-9 w-9" /><span className="text-muted-foreground"><strong className="block text-white">{a.name}</strong>{shared(a, q.from)} · {shared(a, q.to)}</span></li>)}</ul>{q.answers.length > 20 && <p className="mt-4 text-xs text-muted-foreground">And {q.answers.length - 20} more.</p>}</div>}
      {!over && tries.length > 0 && <p className="text-center"><Button quiet onClick={() => game.play("end")} className="px-4 py-2 text-xs">Give up and show answers</Button></p>}
    </Board>
  );
}
