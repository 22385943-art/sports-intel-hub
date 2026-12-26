import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { DataError, PlayerFace, TeamLogo } from "@/components/nba/common";
import { PlayerPicker } from "@/components/nba/PlayerPicker";
import { PageLoader } from "@/components/shared/States";
import { cn } from "@/lib/utils";
import { nbaService } from "@/services/sports/nbaService";
import { FEATS, makeGrid, meets, type Criterion } from "@/services/sports/nba/games";
import { Board, Button, DailyTabs, EVERYONE, NotYet, useAlumni, useDaily, Verdict, yearsOf, type GameProps } from "./kit";

const TRIES = 9;
const Head = ({ c }: { c: Criterion }) => <div title={`${c.label}: ${c.detail}`} className="flex flex-col items-center justify-center gap-1 p-1 text-center">{c.team && <TeamLogo team={c.team} className="h-10 w-10 md:h-14 md:w-14" />}<span className={cn("font-bold leading-tight text-white/90", c.team ? "hidden text-xs sm:block" : "text-xs md:text-sm")}>{c.label}</span>{!c.team && <span className="hidden text-[11px] leading-tight text-muted-foreground sm:block">{c.detail}</span>}</div>;

/** Cuadrícula de 3×3: un jugador que cumpla lo de su fila y lo de su columna. */
export default function TheGrid({ players, teams }: GameProps) {
  const game = useDaily("grid"), all = useAlumni(players), [cell, setCell] = useState<number | null>(null), clubs = useMemo(() => teams.map((t) => ({ abbr: t.abbreviation, name: t.name })), [teams]), q = useMemo(() => (all?.alumni.length ? makeGrid(all.alumni, clubs, game.seed) : null), [all, clubs, game.seed]);
  if (all?.isError) return <DataError />;
  if (!all) return <PageLoader />;
  if (!q) return <NotYet />;
  // Cada jugada es «casilla:jugador» o «end» si se rinde.
  const moves = game.moves.filter((m) => m !== "end").map((m) => { const [c, id] = m.split(":"); return { c: Number(c), a: all.byId.get(id)! }; }).filter((m) => m.a), fits = (c: number, a: (typeof moves)[number]["a"]) => meets(a, q.rows[Math.floor(c / 3)]) && meets(a, q.cols[c % 3]);
  const filled = new Map(moves.filter((m) => fits(m.c, m.a)).map((m) => [m.c, m.a])), used = new Set([...filled.values()].map((a) => a.id)), left = TRIES - moves.length, over = left <= 0 || filled.size === 9 || game.moves.includes("end"), last = moves[moves.length - 1];
  // Al acabar, una respuesta posible en cada hueco, sin repetir a nadie: primero los huecos con menos opciones.
  const hints = new Map<number, (typeof moves)[number]["a"]>();
  if (over) { const taken = new Set(used); for (const k of q.answers.map((_, i) => i).filter((i) => !filled.has(i)).sort((x, y) => q.answers[x].length - q.answers[y].length)) { const h = q.answers[k].filter((x) => !taken.has(x.id)).sort((x, y) => y.feats.size - x.feats.size)[0]; if (h) { hints.set(k, h); taken.add(h.id); } } }
  const missed = last && !fits(last.c, last.a) ? last : null, open = cell !== null && !over && !filled.has(cell) ? cell : null;
  return (
    <Board rule="Fill each square with a player who meets both its row and its column. Nine tries, and nobody twice. Everything counts from 1996-97 on: team squares include this season, and achievements can be with any team." scores={[["Filled", `${filled.size}/9`], ["Tries left", Math.max(0, left)]]} actions={<DailyTabs game={game} />}>
      {over && <Verdict ok={filled.size === 9} title={filled.size === 9 ? "Perfect grid" : `${filled.size} of 9`} onNext={() => { setCell(null); game.another(); }} next="Practice another">{filled.size < 9 && "The empty squares now show one possible answer and how many there were."}{game.daily && " There is a new grid every day."}</Verdict>}
      <div className="mx-auto grid max-w-2xl grid-cols-[minmax(64px,1fr)_repeat(3,minmax(0,1.2fr))] gap-2 md:gap-3">
        <span />{q.cols.map((c) => <Head key={c.id} c={c} />)}
        {q.rows.map((r, i) => <div key={r.id} className="contents"><Head c={r} />{q.cols.map((c, j) => {
          const k = 3 * i + j, a = filled.get(k), hint = hints.get(k);
          return <button key={c.id} type="button" disabled={over || !!a} aria-label={`${r.label} and ${c.label}${a ? `: ${a.name}` : ""}`} onClick={() => setCell(k)} className={cn("flex aspect-square flex-col items-center justify-center overflow-hidden rounded-2xl border p-1 text-center transition-colors", a ? "border-emerald-400/50 bg-emerald-500/10" : open === k ? "border-cyan-400 bg-cyan-400/10" : "border-white/10 bg-[#050914]/80", !over && !a && "hover:border-cyan-400/50")}>
            {a || hint ? <><PlayerFace player={{ name: (a ?? hint)!.name, imageUrl: nbaService.getImageUrl((a ?? hint)!.id) }} className={cn("h-8 w-8 md:h-16 md:w-16", !a && "opacity-50")} /><span className={cn("mt-1 line-clamp-2 text-[11px] font-bold leading-tight", a ? "text-white" : "text-white/55")}>{(a ?? hint)!.name}</span>{!a && <span className="text-[11px] text-muted-foreground">{q.answers[k].length} answers</span>}</> : <span className="text-2xl font-black text-white/20">+</span>}
          </button>;
        })}</div>)}
      </div>
      {!over && <div className="mx-auto max-w-2xl space-y-3">
        {open !== null ? <div className="flex items-start gap-2"><PlayerPicker key={open} autoFocus quiet players={all.list} weight={(k) => k.alum.seasons} detail={yearsOf} empty={EVERYONE} skip={(k) => used.has(k.id)} onPick={(k) => { game.play(`${open}:${k.id}`); setCell(null); }} label="Player for this square" placeholder={`${q.rows[Math.floor(open / 3)].label} + ${q.cols[open % 3].label}`} className="flex-1" /><button type="button" aria-label="Close" onClick={() => setCell(null)} className="rounded-xl border border-white/15 p-3 text-white hover:bg-white/[0.08]"><X className="h-4 w-4" /></button></div>
          : <p className="text-center text-sm text-muted-foreground">{missed ? <><strong className="text-rose-300">{missed.a.name}</strong> does not fit there: {[q.rows[Math.floor(missed.c / 3)], q.cols[missed.c % 3]].filter((c) => !meets(missed.a, c)).map((c) => (c.team ? `never played for the ${c.label}` : FEATS[c.id][2])).join(", ")}, since 1996-97.</> : "Tap a square to answer."}</p>}
        {moves.length > 0 && <p className="text-center"><Button quiet onClick={() => game.play("end")} className="px-4 py-2 text-xs">Give up and show answers</Button></p>}
      </div>}
    </Board>
  );
}
