/** Lo que se espera de cada jugador en un partido: acta prevista, todos los resultados posibles y lo que hizo de verdad. */
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { useWide } from "@/hooks/useWide";
import { cn } from "@/lib/utils";
import { BOX_STATS, boxTotals, chance, outcomes, type BoxLine, type BoxStat, type ForecastPlayer, type PlayedLine, type PlayerModel, type StatLine, type StatLines } from "@/services/sports/nbaService";
import { AWAY, HOME, StatusTag } from "./forecast";
import { playerUrl } from "./common";

const INFO = Object.fromEntries(BOX_STATS.map((s) => [s.id, s])) as Record<BoxStat, (typeof BOX_STATS)[number]>;
/** Cifras redondas de cada estadística: de ellas se enseñan las que no están ni hechas ni imposibles. */
const MARKS: Record<BoxStat, number[]> = { pts: [5, 10, 15, 20, 25, 30, 35, 40, 50], reb: [2, 4, 6, 8, 10, 12, 15, 20], ast: [2, 4, 6, 8, 10, 12, 15], tpm: [1, 2, 3, 4, 5, 6, 8], stl: [1, 2, 3, 4], blk: [1, 2, 3, 4], tov: [1, 2, 3, 4, 5, 6] };
export const one = (x: number) => x.toFixed(1);

interface StatOddsProps { stat: BoxStat; mean: number; spread: [number, number]; line?: StatLine; house: string; /** Lo que hizo, si ya se jugó. */ actual?: number }
/** Cada barra es un resultado posible y su altura, cuántas veces pasaría. Al recorrerlas se ve la probabilidad de llegar a cada cifra. */
export function StatOdds({ stat, mean, spread, line, house, actual }: StatOddsProps) {
  const [n, setN] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), { unit } = INFO[stat], o = useMemo(() => outcomes(mean, spread), [mean, spread]);
  const last = Math.max(o.high + 1, Math.ceil(line?.value ?? 0), actual ?? 0, o.chances.findIndex((_, i) => o.atLeast(i) < 0.01)), bars = Array.from({ length: last + 1 }, (_, i) => o.chances[i] ?? 0), top = Math.max(...bars), step = [1, 2, 5, 10].find((s) => last / s <= 8) ?? 20;
  const pick = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); setN(Math.min(last, Math.max(0, Math.floor((bars.length * (e.clientX - r.left)) / r.width)))); };
  const onKeyDown = (e: React.KeyboardEvent) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); setN(Math.min(last, Math.max(0, (n ?? Math.round(mean)) + d))); } else if (e.key === "Escape") setN(null); };
  const marks = MARKS[stat].map((m) => [m, o.atLeast(m)] as const).filter(([, p]) => p >= 0.02 && p <= 0.98).sort((a, b) => Math.abs(a[1] - 0.5) - Math.abs(b[1] - 0.5)).slice(0, 5).sort((a, b) => a[0] - b[0]), at = (v: number) => `${(100 * v) / bars.length}%`;
  const caption: ReactNode = n !== null ? <><strong className="font-mono text-white">{n} or more</strong> {unit}: <strong className="font-mono text-white">{n === 0 ? "always" : chance(o.atLeast(n))}</strong></>
    : actual !== undefined ? <>Finished with <strong className="font-mono text-white">{actual}</strong>. We gave {actual > mean ? <>{actual} or more a {chance(o.atLeast(actual))} chance</> : <>{actual} or fewer a {chance(1 - o.atLeast(actual + 1))} chance</>}.</>
    : <>Between <strong className="font-mono text-white">{o.low}</strong> and <strong className="font-mono text-white">{o.high}</strong> {unit}, 8 times out of 10.</>;
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_230px] md:gap-8">
      <figure>
        <div ref={box} role="slider" tabIndex={0} aria-label={`Chance of reaching each number of ${unit}`} aria-valuemin={0} aria-valuemax={last} aria-valuenow={n ?? Math.round(mean)} aria-valuetext={`${n ?? Math.round(mean)} or more: ${chance(o.atLeast(n ?? Math.round(mean)))}`}
          onPointerDown={pick} onPointerMove={pick} onPointerLeave={(e) => e.pointerType === "mouse" && setN(null)} onKeyDown={onKeyDown} onBlur={() => setN(null)} className="relative flex h-32 cursor-crosshair touch-pan-y items-end rounded-md outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60">
          {bars.map((p, i) => { const on = n !== null ? i >= n : i >= o.low && i <= o.high; return <span key={i} className="flex h-full min-w-0 flex-1 items-end justify-center px-px"><span className="w-full max-w-[34px] rounded-t-[4px]" style={{ height: `${Math.max(1, (100 * p) / top)}%`, backgroundColor: i === actual ? "#f8fafc" : HOME, opacity: i === actual || on ? 1 : 0.3 }} /></span>; })}
          {line && <span className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed" style={{ left: at(line.value + 0.5), borderColor: AWAY }} aria-hidden />}
        </div>
        <div className="relative mt-1.5 h-4 font-mono text-[11px] text-muted-foreground" aria-hidden>{Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step).map((v) => <span key={v} className="absolute -translate-x-1/2" style={{ left: at(v + 0.5) }}>{v}</span>)}</div>
        <figcaption className="mt-2 text-sm text-muted-foreground" aria-live="polite">{caption}</figcaption>
      </figure>
      <div className="space-y-4">
        <div><p className="mb-1.5 text-xs text-muted-foreground">Chance of at least</p><ul className="space-y-1">{marks.map(([m, p]) => <li key={m} className="flex items-center gap-2.5 font-mono text-sm"><span className="w-7 text-right font-black text-white">{m}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]"><span className="block h-full rounded-full" style={{ width: `${100 * p}%`, backgroundColor: HOME }} /></span><span className="w-9 text-right font-bold text-white/85">{chance(p)}</span></li>)}</ul></div>
        {line && <div className="border-t border-white/[0.06] pt-3 text-sm"><p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-3 border-l-2 border-dashed" style={{ borderColor: AWAY }} aria-hidden />Over {line.value} {unit}</p><p className="mt-1 flex justify-between font-bold text-white/85"><span>Us <span className="font-mono text-white">{chance(o.over(line.value))}</span></span><span>{house} <span className="font-mono text-white">{chance(line.over)}</span></span></p></div>}
      </div>
    </div>
  );
}

interface PlayerOddsProps { stats: Record<BoxStat, number>; lines?: StatLines; model: PlayerModel; house: string; real?: Record<BoxStat, number>; /** Estadística abierta al principio. Con `null` solo se ven las cifras. */ initial?: BoxStat | null }
/** Las siete estadísticas de un jugador; al elegir una, todos sus resultados posibles. */
export function PlayerOdds({ stats, lines = {}, model, house, real, initial = "pts" }: PlayerOddsProps) {
  const [stat, setStat] = useState<BoxStat | null>(initial);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 sm:gap-2" role="group" aria-label="Choose a stat">{BOX_STATS.map((s) => (
        <button key={s.id} type="button" aria-pressed={s.id === stat} title={s.label} onClick={() => setStat(initial === null && s.id === stat ? null : s.id)} className={cn("rounded-xl border px-1.5 py-2 text-center transition-colors", s.id === stat ? "border-cyan-400/50 bg-cyan-400/10" : "border-white/[0.07] hover:border-white/20")}>
          <span className="block text-[11px] font-bold text-muted-foreground">{s.short}</span><span className="block font-mono text-lg font-black leading-tight text-white">{real ? real[s.id] : one(stats[s.id])}</span>{real && <span className="block font-mono text-[11px] text-muted-foreground">{one(stats[s.id])}</span>}
        </button>
      ))}</div>
      {stat && <StatOdds key={stat} stat={stat} mean={stats[stat]} spread={model.spread[stat]} line={lines[stat]} house={house} actual={real?.[stat]} />}
    </div>
  );
}

/** Columnas del acta. En el móvil caben cuatro; las demás salen al tocar al jugador. */
const COLUMNS: { id: "min" | BoxStat; short: string; label: string; wide?: boolean }[] = [{ id: "min", short: "MIN", label: "Minutes" }, ...BOX_STATS.map((s, i) => ({ ...s, wide: i > 2 }))];
export interface BoxRow { id: string; name: string; tag?: ReactNode; faded?: boolean; /** Cifra grande y cifra pequeña de cada columna. */ cells: Record<"min" | BoxStat, [string, string | null]>; stats: Record<BoxStat, number>; lines: StatLines; real?: Record<BoxStat, number> }
interface BoxTableProps { rows: BoxRow[]; totals?: Record<BoxStat, string>; model: PlayerModel; house: string; label: string }
/** Tabla de un equipo. Al tocar a un jugador se abren sus probabilidades. */
export function BoxTable({ rows, totals, model, house, label }: BoxTableProps) {
  const [open, setOpen] = useState<string | null>(null), wide = useWide(), columns = COLUMNS.filter((c) => wide || !c.wide);
  return (
    <table className="w-full table-fixed text-sm"><caption className="sr-only">{label}</caption>
      <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="w-[44%] pb-2 text-left font-medium sm:w-[32%]">Player</th>{columns.map((c) => <th key={c.id} title={c.label} className="pb-2 text-right font-medium">{c.short}</th>)}</tr></thead>
      <tbody>{rows.map((r) => { const on = open === r.id; return (
        <Fragment key={r.id}>
          <tr onClick={() => setOpen(on ? null : r.id)} className={cn("cursor-pointer border-b border-white/[0.05] transition-colors hover:bg-white/[0.03]", on && "border-transparent")}>
            <th scope="row" className="py-2 pr-1 text-left font-normal"><button type="button" aria-expanded={on} onClick={(e) => { e.stopPropagation(); setOpen(on ? null : r.id); }} className="flex w-full items-center gap-1.5 text-left"><ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} aria-hidden /><span className="min-w-0 flex-1"><span className={cn("block truncate font-bold", r.faded ? "text-white/60" : "text-white")} title={r.name}>{r.name}</span>{r.tag}</span></button></th>
            {columns.map((c) => { const [big, small] = r.cells[c.id]; return <td key={c.id} className="py-2 pl-1 text-right align-middle font-mono"><span className={cn("block", c.id === "pts" ? "text-base font-black text-white" : c.id === "min" ? "text-muted-foreground" : "font-bold text-white/85")}>{big}</span>{small && <span className="block text-[11px] leading-tight text-muted-foreground">{small}</span>}</td>; })}
          </tr>
          {on && <tr className="border-b border-white/[0.05]"><td colSpan={columns.length + 1} className="pb-5 pt-1"><div className="rounded-2xl border border-white/[0.07] bg-black/30 p-4"><PlayerOdds stats={r.stats} lines={r.lines} real={r.real} model={model} house={house} /><Link to={playerUrl(r.id)} aria-label={`${r.name}, player page`} className="mt-4 inline-block text-sm font-bold text-cyan-400 hover:underline">Player page</Link></div></td></tr>}
        </Fragment>
      ); })}</tbody>
      {totals && <tfoot><tr className="border-t border-white/15 font-black text-white"><th scope="row" className="py-3 text-left" title="Every player counts by the chance to play">Team</th>{columns.map((c) => <td key={c.id} className="py-3 text-right font-mono">{c.id === "min" ? "" : totals[c.id]}</td>)}</tr></tfoot>}
    </table>
  );
}

/** Aviso del parte, solo si pone en duda que juegue. */
export const Doubt = ({ player: p, play }: { player: ForecastPlayer; play: number }) => p.status && play < 0.9 && <span className="flex flex-wrap items-center gap-x-1.5"><StatusTag player={p} /><span className="text-[11px] text-muted-foreground">plays {chance(play)}</span></span>;
/** Acta prevista de un equipo: los que se espera que jueguen, lo que haría cada uno si juega y la suma. */
export function ProjectedTeam({ rows, model, house, label, lines }: { rows: BoxLine[]; model: PlayerModel; house: string; label: string; /** Con las líneas de la casa, que solo valen para los que juegan de verdad. */ lines: boolean }) {
  const [all, setAll] = useState(false), list = rows.filter((r) => r.play > 0.02 && r.minutes >= 5), shown = all ? list : list.slice(0, 10), out = rows.filter((r) => r.play <= 0.02 && r.player.minutes >= 12), sums = boxTotals(rows);
  const row = ({ player: p, play, minutes, stats }: BoxLine): BoxRow => ({ id: p.id, name: p.name, faded: play < 0.5, tag: <Doubt player={p} play={play} />, stats, lines: lines ? p.lines : {}, cells: { min: [minutes.toFixed(0), null], ...Object.fromEntries(BOX_STATS.map((s) => [s.id, [one(stats[s.id]), lines && p.lines[s.id] ? one(p.lines[s.id]!.value) : null]])) } as BoxRow["cells"] });
  return (
    <>
      <BoxTable rows={shown.map(row)} model={model} house={house} label={label} totals={Object.fromEntries(BOX_STATS.map((s) => [s.id, one(sums[s.id])])) as Record<BoxStat, string>} />
      {list.length > 10 && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-bold text-cyan-400 hover:underline">{all ? "Show only the main rotation" : `Show ${list.length - 10} more`}</button>}
      {out.length > 0 && <p className="mt-3 text-xs leading-relaxed text-muted-foreground"><strong className="text-white/80">Not expected to play: </strong>{out.map((r) => `${r.player.name}${r.player.reason ? ` (${r.player.reason.replace(/^Injury\/Illness - /, "").toLowerCase()})` : ""}`).join(", ")}.</p>}
    </>
  );
}

/** Lo que se dijo antes del partido y lo que hizo cada uno. */
export function PlayedTeam({ rows, name, model, house, label }: { rows: PlayedLine[]; name: (id: string) => string; model: PlayerModel; house: string; label: string }) {
  const [all, setAll] = useState(false), list = rows.filter((r) => r.real).sort((a, b) => b.real!.minutes - a.real!.minutes), absent = rows.filter((r) => !r.real), shown = all ? list : list.slice(0, 10);
  const row = (r: PlayedLine): BoxRow => ({ id: r.id, name: name(r.id), stats: r.stats, lines: r.lines, real: r.real!.stats, cells: { min: [r.real!.minutes.toFixed(0), r.minutes.toFixed(0)], ...Object.fromEntries(BOX_STATS.map((s) => [s.id, [String(r.real!.stats[s.id]), one(r.stats[s.id])]])) } as BoxRow["cells"] });
  return (
    <>
      <BoxTable rows={shown.map(row)} model={model} house={house} label={label} />
      {list.length > 10 && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-bold text-cyan-400 hover:underline">{all ? "Show fewer" : `Show ${list.length - 10} more`}</button>}
      {absent.length > 0 && <p className="mt-3 text-xs leading-relaxed text-muted-foreground"><strong className="text-white/80">Did not play: </strong>{absent.map((r) => name(r.id)).join(", ")}.</p>}
    </>
  );
}
/** Cuántas de las cifras de un partido cayeron dentro de su rango de 8 de cada 10. */
export function insideRange(rows: PlayedLine[], model: PlayerModel): [number, number] {
  const hits = rows.filter((r) => r.real).flatMap((r) => (["pts", "reb", "ast"] as const).map((k) => { const { low, high } = outcomes(r.stats[k], model.spread[k]), y = r.real!.stats[k]; return y >= low && y <= high; }));
  return [hits.filter(Boolean).length, hits.length];
}
