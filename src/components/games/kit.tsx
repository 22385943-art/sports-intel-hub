/** Piezas comunes de los juegos. */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { PlayerFace, Tabs } from "@/components/nba/common";
import { useGameIndex } from "@/hooks/useNba";
import { cn } from "@/lib/utils";
import { currentSeason, nbaDay, nbaService, type NBAPlayer, type NBATeam } from "@/services/sports/nbaService";
import { readAlumni, type Alum } from "@/services/sports/nba/games";

export interface GameProps { players: NBAPlayer[]; teams: NBATeam[] }

const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento: dura hasta cerrar la pestaña */ } };

/** Mejor marca guardada en este navegador. */
export const bestOf = (game: string): number => read(`arena-best-${game}`, 0);
/** Racha de aciertos (o puntos de la ronda) y mejor marca. */
export function useScore(game: string) {
  const [streak, setStreak] = useState(0), [best, setBest] = useState(() => bestOf(game));
  const report = (v: number) => { if (v > best) { setBest(v); write(`arena-best-${game}`, v); } };
  return { streak, best, report, answer: (ok: boolean) => { const s = ok ? streak + 1 : 0; setStreak(s); report(s); } };
}
/** Semilla nueva en cada ronda. */
export function useRound(): [seed: string, round: number, next: () => void] {
  const base = useRef(Math.random().toString(36)), [n, setN] = useState(1);
  return [`${base.current}-${n}`, n, () => setN((x) => x + 1)];
}
/** Reto del día (el mismo para todos, y se retoma al volver) o partidas sueltas para practicar. */
export function useDaily(game: string) {
  const [day] = useState(nbaDay), key = `arena-day-${game}`, [practice, setPractice] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[]>(() => { const s = read<{ day?: string; moves?: string[] }>(key, {}); return s.day === day ? s.moves ?? [] : []; }), [free, setFree] = useState<string[]>([]);
  return {
    day, daily: practice === null, seed: practice ?? `${game}-${day}`, moves: practice === null ? saved : free,
    play: (move: string) => { if (practice !== null) return setFree((l) => [...l, move]); const l = [...saved, move]; setSaved(l); write(key, { day, moves: l }); },
    today: () => setPractice(null), another: () => { setPractice(Math.random().toString(36)); setFree([]); },
  };
}

export const Button = ({ onClick, children, disabled, quiet, autoFocus, className }: { onClick: () => void; children: ReactNode; disabled?: boolean; quiet?: boolean; autoFocus?: boolean; className?: string }) => (
  <button type="button" onClick={onClick} disabled={disabled} autoFocus={autoFocus} className={cn("inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-colors disabled:cursor-not-allowed disabled:opacity-40", quiet ? "border border-white/15 text-white hover:bg-white/[0.08]" : "bg-cyan-400 text-[#030712] hover:bg-cyan-300", className)}>{children}</button>
);

/** Qué hay que hacer, y cómo va la cosa. */
export const Board = ({ rule, scores, actions, children }: { rule: ReactNode; scores?: [string, ReactNode][]; actions?: ReactNode; children: ReactNode }) => (
  <section className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 px-5 py-4 md:px-7">
      <p className="min-w-0 max-w-2xl flex-1 basis-72 text-sm leading-relaxed text-white/80">{rule}</p>
      {scores && <dl className="flex gap-6">{scores.map(([k, v]) => <div key={k} className="text-center"><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="font-mono text-xl font-black text-white">{v}</dd></div>)}</dl>}
      {actions}
    </div>
    {children}
  </section>
);

/** Resultado de la ronda y paso a la siguiente. Se anuncia a los lectores de pantalla. */
export const Verdict = ({ ok, title, children, onNext, next = "Next" }: { ok: boolean; title: string; children?: ReactNode; onNext?: () => void; next?: string }) => (
  <div role="status" className={cn("flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[2rem] border p-5 md:px-7", ok ? "border-emerald-400/40 bg-emerald-500/[0.08]" : "border-rose-400/40 bg-rose-500/[0.08]")}>
    {ok ? <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-400" aria-hidden /> : <XCircle className="h-8 w-8 shrink-0 text-rose-400" aria-hidden />}
    <div className="min-w-0 flex-1 basis-60"><p className="text-lg font-black text-white">{title}</p>{children && <div className="mt-1 text-sm leading-relaxed text-white/80">{children}</div>}</div>
    {onNext && <Button onClick={onNext} autoFocus>{next}<ArrowRight className="h-4 w-4" /></Button>}
  </div>
);

/** Marco de una opción según haya acertado, fallado o esté sin contestar. */
export const tone = (state: "idle" | "right" | "wrong" | "off") => cn("rounded-2xl border transition-colors", { idle: "border-white/10 bg-[#050914]/80 hover:border-cyan-400/50 hover:bg-white/[0.05]", right: "border-emerald-400/60 bg-emerald-500/10", wrong: "border-rose-400/60 bg-rose-500/10", off: "border-white/[0.06] bg-[#050914]/60 opacity-60" }[state]);

/** Cuatro nombres para elegir. */
export const Names = ({ options, answer, picked, onPick }: { options: NBAPlayer[]; answer: string; picked: string | null; onPick: (id: string) => void }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
    {options.map((p) => (
      <button key={p.id} type="button" disabled={picked !== null} onClick={() => onPick(p.id)} className={cn("flex items-center gap-4 p-3 text-left", tone(picked === null ? "idle" : p.id === answer ? "right" : p.id === picked ? "wrong" : "off"))}>
        <PlayerFace player={p} className="h-14 w-14" /><span className="min-w-0"><span className="block truncate text-base font-black text-white">{p.name}</span><span className="block text-xs text-muted-foreground">{p.teams.join("/")} · {p.position ?? "—"}</span></span>
      </button>
    ))}
  </div>
);

/** Aviso de que la temporada acaba de empezar y todavía no hay con qué jugar. */
export const NotYet = () => <p className="rounded-[2rem] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-muted-foreground">Not enough games played yet this season for this one. Come back in a few days.</p>;

/** El reto de hoy o partidas de práctica. */
export const DailyTabs = ({ game }: { game: ReturnType<typeof useDaily> }) => <Tabs small label="Which one" value={game.daily ? "today" : "practice"} onChange={(v) => (v === "today" ? game.today() : game.another())} items={[{ id: "today", label: "Today's" }, { id: "practice", label: "Practice" }]} />;

export interface Known { id: string; name: string; imageUrl: string; alum: Alum }
/** Todos los jugadores desde 1996-97, para los juegos de memoria. `null` mientras cargan. */
export function useAlumni(players: NBAPlayer[]): { alumni: Alum[]; list: Known[]; byId: Map<string, Alum>; isError: boolean } | null {
  const { data, isError } = useGameIndex();
  const all = useMemo(() => { if (!data) return null; const alumni = readAlumni(data, players, Number(currentSeason().slice(0, 4)) + 1); return { alumni, list: alumni.map((a) => ({ id: a.id, name: a.name, imageUrl: nbaService.getImageUrl(a.id), alum: a })), byId: new Map(alumni.map((a) => [a.id, a])) }; }, [data, players]);
  return all ? { ...all, isError } : isError ? { alumni: [], list: [], byId: new Map(), isError } : null;
}
/** Temporadas de una franquicia escritas como en inglés: 2004–10, 2015–18. */
export const span = (years: number[]) => years.reduce<number[][]>((l, y) => { const u = l[l.length - 1]; if (u && u[1] === y - 1) u[1] = y; else l.push([y, y]); return l; }, []).map(([a, b]) => (a === b ? `${a - 1}-${String(a).slice(2)}` : `${a - 1}-${String(a).slice(2)} to ${b - 1}-${String(b).slice(2)}`)).join(", ");
/** Años en activo: distingue a dos jugadores con el mismo nombre sin regalar sus equipos. */
export const yearsOf = (k: Known) => `${k.alum.from - 1}–${String(k.alum.to).slice(2)}`;
export const EVERYONE = "Nobody with that name since 1996-97.";
