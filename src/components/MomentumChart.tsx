import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import type { Num } from "@/services/sports/nbaService";

interface Play { id: string; period: number; clock: string; home: number; away: number; text: string; scoring: boolean; team: "home" | "away" | null; chance: Num }
interface MomentumChartProps { plays: Play[]; home: string; away: string; homeColor: string; awayColor: string }

const PERIOD = 720, OVERTIME = 300;
export const periodName = (n: number) => (n <= 4 ? `Q${n}` : n === 5 ? "OT" : `${n - 4}OT`);
const startOf = (period: number) => (period <= 4 ? (period - 1) * PERIOD : 4 * PERIOD + (period - 5) * OVERTIME);
const lengthOf = (period: number) => (period <= 4 ? PERIOD : OVERTIME);
/** Segundos jugados desde el salto inicial. El reloj viene como «7:41» o, en el último minuto, «41.3». */
export const elapsed = (p: { period: number; clock: string }) => { const t = p.clock.split(":").map(Number); return startOf(p.period) + lengthOf(p.period) - (t.length === 2 ? t[0] * 60 + t[1] : t[0] || 0); };

/** Resumen del marcador: mayores ventajas, empates, cambios de líder y la mejor racha sin respuesta. */
export function gameFlow(plays: Play[]) {
  let leader = 0, changes = 0, ties = 0, before = 0, topHome = 0, topAway = 0, last = 0, run = { side: "home" as "home" | "away", points: 0 }, now = { side: "home" as "home" | "away", points: 0 };
  const seconds = { home: 0, away: 0 };
  for (const p of plays) {
    const t = elapsed(p), diff = p.home - p.away;
    if (before > 0) seconds.home += t - last; else if (before < 0) seconds.away += t - last;
    last = t;
    if (diff === before) continue;
    const side = diff > before ? "home" : "away", points = Math.abs(diff - before);
    now = now.side === side ? { side, points: now.points + points } : { side, points };
    if (now.points > run.points) run = now;
    if (diff === 0) ties++;
    else if (Math.sign(diff) !== leader) { if (leader) changes++; leader = Math.sign(diff); }
    topHome = Math.max(topHome, diff); topAway = Math.max(topAway, -diff); before = diff;
  }
  return { changes, ties, topHome, topAway, run, seconds };
}

/** Marcador minuto a minuto: por encima de la línea manda el equipo local; por debajo, el visitante. */
export default function MomentumChart({ plays, home, away, homeColor, awayColor }: MomentumChartProps) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), [mode, setMode] = useState<"lead" | "chance">("lead"), [active, setActive] = useState<number | null>(null);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width))); if (box.current) o.observe(box.current); return () => o.disconnect(); }, []);
  const hasChance = plays.some((p) => p.chance !== null), view = hasChance ? mode : "lead";
  const points = useMemo(() => plays.map((p) => ({ ...p, t: elapsed(p), v: view === "lead" ? p.home - p.away : p.chance === null ? null : 100 * p.chance - 50 })).filter((p): p is typeof p & { v: number } => p.v !== null), [plays, view]);
  if (!points.length) return null;
  const W = Math.max(width, 260), H = 280, m = { l: 40, r: 12, t: 16, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b, periods = Math.max(4, ...points.map((p) => p.period)), end = startOf(periods) + lengthOf(periods);
  const top = view === "chance" ? 50 : Math.max(8, Math.ceil((Math.max(...points.map((p) => Math.abs(p.v))) + 2) / 5) * 5), X = (t: number) => m.l + (iw * t) / end, Y = (v: number) => m.t + (ih * (top - v)) / (2 * top), zero = Y(0);
  // En escalones: la ventaja no cambia poco a poco, sino de golpe con cada canasta.
  let line = `M${X(0)},${zero}`; for (const p of points) line += `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}`;
  const area = `${line}V${zero}Z`, p = active === null ? null : points[active], grid = view === "chance" ? [50, 25, 0, -25, -50] : [top, top / 2, 0, -top / 2, -top];
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const t = ((e.clientX - e.currentTarget.getBoundingClientRect().left - m.l) / iw) * end; let best = 0; for (let i = 0; i < points.length; i++) if (points[i].t <= t) best = i; setActive(best); };
  const text = (v: number) => (view === "chance" ? `${Math.round(50 + Math.abs(v))}%` : `${Math.abs(Math.round(v))}`);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-4 text-xs font-bold text-white/90"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: homeColor }} />{home} ahead (above)</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: awayColor }} />{away} ahead (below)</span></p>
        {hasChance && <Tabs small label="Chart" value={mode} onChange={(v) => { setMode(v); setActive(null); }} items={[{ id: "lead", label: "Lead" }, { id: "chance", label: "Win chance" }]} />}
      </div>
      <div ref={box} className="relative w-full">
        {width > 0 && <svg width={W} height={H} role="img" tabIndex={0} aria-label={`${view === "lead" ? "Lead" : "Win chance"} through the game, ${home} against ${away}`} className="touch-pan-y outline-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
          onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? (d > 0 ? -1 : points.length)) + d))); } }}>
          <defs><clipPath id="above"><rect x={0} y={0} width={W} height={zero} /></clipPath><clipPath id="below"><rect x={0} y={zero} width={W} height={H - zero} /></clipPath></defs>
          {grid.map((v) => <g key={v}><line x1={m.l} x2={m.l + iw} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.08)"} /><text x={m.l - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="#8a97ab">{text(v)}</text></g>)}
          {Array.from({ length: periods }, (_, i) => i + 1).map((n) => <g key={n}>{n > 1 && <line x1={X(startOf(n))} x2={X(startOf(n))} y1={m.t} y2={m.t + ih} stroke="rgba(255,255,255,0.12)" />}<text x={X(startOf(n) + lengthOf(n) / 2)} y={H - 7} textAnchor="middle" fontSize={11} fill="#8a97ab">{periodName(n)}</text></g>)}
          {([["above", homeColor], ["below", awayColor]] as const).map(([k, c]) => <g key={k} clipPath={`url(#${k})`}><path d={area} fill={c} fillOpacity={0.28} /><path d={line} fill="none" stroke={c} strokeWidth={2} /></g>)}
          {p && <><line x1={X(p.t)} x2={X(p.t)} y1={m.t} y2={m.t + ih} stroke="rgba(255,255,255,0.4)" /><circle cx={X(p.t)} cy={Y(p.v)} r={5} fill="#fff" stroke="#050914" strokeWidth={2} /></>}
        </svg>}
        {p && <div role="status" className="pointer-events-none absolute top-2 z-10 w-56 rounded-xl border border-white/15 bg-[#0b1220] px-3 py-2 text-xs shadow-2xl" style={X(p.t) > W / 2 ? { right: W - X(p.t) + 12 } : { left: X(p.t) + 12 }}>
          <p className="flex justify-between gap-3 text-muted-foreground"><span>{periodName(p.period)} · {p.clock}</span><strong className="font-mono text-white">{away} {p.away}–{p.home} {home}</strong></p>
          {view === "chance" && <p className="mt-1 font-bold text-white">{p.v >= 0 ? home : away} {text(p.v)} to win</p>}<p className="mt-1 text-white/80">{p.text}</p>
        </div>}
      </div>
      {view === "chance" && <p className="mt-2 text-xs text-muted-foreground">Win chance after every play, estimated by ESPN.</p>}
    </div>
  );
}

/** Todas las jugadas, de la última a la primera. */
export function PlayByPlay({ plays, home, away }: { plays: Play[]; home: string; away: string }) {
  const periods = [...new Set(plays.map((p) => p.period))].sort((a, b) => a - b), [period, setPeriod] = useState(String(periods[periods.length - 1])), [scoring, setScoring] = useState(false);
  const rows = plays.filter((p) => String(p.period) === period && (!scoring || p.scoring)).reverse();
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4"><Tabs small label="Period" value={period} onChange={(v) => setPeriod(v)} items={periods.map((n) => ({ id: String(n), label: periodName(n) }))} /><label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={scoring} onChange={(e) => setScoring(e.target.checked)} className="h-4 w-4 accent-cyan-400" />Baskets only</label></div>
      <ol className="max-h-[560px] overflow-y-auto pr-1">{rows.map((p) => (
        <li key={p.id} className="flex items-baseline gap-3 border-b border-white/[0.05] py-2 text-sm last:border-0"><span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{p.clock}</span><span className="w-9 shrink-0 text-xs font-black text-white/70">{p.team === "home" ? home : p.team === "away" ? away : ""}</span>
          <span className={cn("min-w-0 flex-1", p.scoring ? "font-bold text-white" : "text-white/70")}>{p.text}</span>{p.scoring && <span className="shrink-0 font-mono text-xs font-bold text-white">{p.away}–{p.home}</span>}</li>
      ))}</ol>
    </div>
  );
}
