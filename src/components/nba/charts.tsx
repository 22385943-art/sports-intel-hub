/**
 * Gráficos de la web, dibujados en SVG. Si falta un dato no se dibuja (nunca se pone un cero en su lugar)
 * y todos enseñan los valores exactos al pasar el ratón, tocar o enfocar con el teclado.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Num } from "@/services/sports/nbaService";

/** Colores para comparar, en orden fijo. Comprobados para daltonismo y contraste sobre el fondo oscuro de la web. */
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
const GRID = "rgba(255,255,255,0.09)", AXIS = "#8a97ab", TEXT = "#f1f5f9";

export interface Series { name: string; color: string }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Cuadro con los valores del punto señalado. Se aparta de los bordes para no salirse. */
const Tip = ({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) => (
  <div role="status" className="pointer-events-none absolute z-20 w-max max-w-[230px] rounded-xl border border-white/15 bg-[#0b1220] px-3 py-2 text-xs shadow-2xl" style={{ left: Math.min(Math.max(x, 100), Math.max(100, width - 100)), top: y, transform: `translate(-50%, ${y > 90 ? "calc(-100% - 12px)" : "14px"})` }}>{children}</div>
);
const TipRow = ({ color, name, value }: { color?: string; name: string; value: ReactNode }) => (
  <p className="flex items-center gap-2 py-0.5">{color && <span className="h-0.5 w-3 shrink-0 rounded" style={{ backgroundColor: color }} />}<strong className="font-mono text-white">{value}</strong><span className="truncate text-muted-foreground">{name}</span></p>
);

export const Legend = ({ series, className = "" }: { series: Series[]; className?: string }) => (
  <ul className={`flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-bold text-white/90 ${className}`}>{series.map((s) => <li key={s.name} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />{s.name}</li>)}</ul>
);

// ── Radar ──────────────────────────────────────────────────────────────────────
export interface RadarAxis { label: string; /** Percentil (0-100) de cada serie. */ values: Num[]; /** Valor real de cada serie, ya escrito. */ text?: string[] }
/** Perfil por percentiles. El anillo marcado es el 50: un jugador (o equipo) medio. */
export function RadarPlot({ axes, series, max = 420, legend = series.length > 1 }: { axes: RadarAxis[]; series: Series[]; max?: number; legend?: boolean }) {
  const [ref, width] = useWidth(), [active, setActive] = useState<number | null>(null);
  const shown = axes.filter((a) => a.values.every((v) => v !== null && v !== undefined)), missing = axes.filter((a) => !shown.includes(a));
  if (shown.length < 3) return <p ref={ref as any} className="py-10 text-center text-sm text-muted-foreground">Not enough data to draw this profile.</p>;
  if (!width) return <div ref={ref} className="w-full" style={{ height: max }} />;
  // El margen depende del rótulo más largo, para que no se corte en el móvil.
  const size = Math.min(width, max), font = size < 340 ? 10.5 : 12, split = (label: string) => { const words = label.split(" "), half = Math.ceil(words.length / 2); return label.length > 11 && words.length > 1 ? [words.slice(0, half).join(" "), words.slice(half).join(" ")] : [label]; };
  const longest = Math.max(...shown.flatMap((a) => split(a.label).map((l) => l.length))) * font * 0.6, pad = Math.max(size < 340 ? 54 : 70, (longest + 16 - 0.065 * size) / 0.87), R = size / 2 - pad, c = size / 2, angle = (i: number) => (2 * Math.PI * i) / shown.length - Math.PI / 2;
  const at = (i: number, v: number): [number, number] => [c + R * (v / 100) * Math.cos(angle(i)), c + R * (v / 100) * Math.sin(angle(i))];
  const ring = (v: number) => shown.map((_, i) => at(i, v).join(",")).join(" ");
  return (
    <div ref={ref} className="relative w-full">
      <div className="relative mx-auto" style={{ width: size, height: size }} onMouseLeave={() => setActive(null)}>
        <svg width={size} height={size} role="img" aria-label={`Percentile profile: ${shown.map((a) => `${a.label} ${a.values.join(" / ")}`).join(", ")}`}>
          {[25, 50, 75, 100].map((v) => <polygon key={v} points={ring(v)} fill="none" stroke={v === 50 ? "rgba(255,255,255,0.28)" : GRID} strokeDasharray={v === 50 ? "4 4" : undefined} />)}
          {shown.map((_, i) => { const [x, y] = at(i, 100); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke={active === i ? "rgba(255,255,255,0.4)" : GRID} />; })}
          {series.map((s, k) => <polygon key={s.name} points={shown.map((a, i) => at(i, a.values[k]!).join(",")).join(" ")} fill={s.color} fillOpacity={series.length > 2 ? 0.06 : 0.16} stroke={s.color} strokeWidth={2} strokeLinejoin="round" />)}
          {series.map((s, k) => shown.map((a, i) => { const [x, y] = at(i, a.values[k]!); return <circle key={`${k}-${i}`} cx={x} cy={y} r={active === i ? 5 : 3.5} fill={s.color} stroke="#050914" strokeWidth={1.5} />; }))}
          {shown.map((a, i) => {
            const cos = Math.cos(angle(i)), sin = Math.sin(angle(i)), x = c + (R + 14) * cos, y = c + (R + 14) * sin, lines = split(a.label);
            return <text key={a.label} x={x} y={y + (sin > 0.5 ? 8 : sin < -0.5 ? -(lines.length - 1) * 12 : 0)} fill={active === i ? TEXT : AXIS} fontSize={font} fontWeight={700} textAnchor={cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle"} dominantBaseline="middle">{lines.map((l, k) => <tspan key={l} x={x} dy={k ? 13 : 0}>{l}</tspan>)}</text>;
          })}
          {shown.map((a, i) => { const s = Math.PI / shown.length, p = (d: number) => [c + (R + pad * 0.9) * Math.cos(angle(i) + d), c + (R + pad * 0.9) * Math.sin(angle(i) + d)].join(","); return <polygon key={a.label} points={`${c},${c} ${p(-s)} ${p(0)} ${p(s)}`} fill="transparent" tabIndex={0} aria-label={a.label} className="outline-none" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)} />; })}
        </svg>
        {active !== null && shown[active] && (() => { const a = shown[active], [x, y] = at(active, 100); return (
          <Tip x={x} y={y} width={size}><p className="mb-1 font-bold text-white">{a.label}</p>{series.map((s, k) => <TipRow key={s.name} color={s.color} name={`${a.text ? `${a.text[k]} · ` : ""}${s.name}`} value={percentileText(a.values[k]!)} />)}</Tip>
        ); })()}
      </div>
      {legend && <Legend series={series} className="mt-2 justify-center" />}
      {missing.length > 0 && <p className="mt-2 text-center text-xs text-muted-foreground">No data for {missing.map((a) => a.label.toLowerCase()).join(", ")}.</p>}
    </div>
  );
}

// ── Puntos por fila ────────────────────────────────────────────────────────────
export interface DotRow { label: string; hint?: string; values: Num[]; text: string[] }
/** Una fila por métrica y un punto por jugador, de peor (izquierda) a mejor (derecha), en percentiles. */
export const DotProfile = ({ rows, series, ends = ["Worst", "Best"] }: { rows: DotRow[]; series: Series[]; /** Qué significan la izquierda y la derecha. */ ends?: [string, string] }) => (
  <div>
    <Legend series={series} className="mb-5" />
    <div className="space-y-1">
      {rows.map((r) => (
        <div key={r.label} className="group grid grid-cols-[110px_1fr] items-center gap-4 rounded-xl px-2 py-2.5 hover:bg-white/[0.03] sm:grid-cols-[170px_1fr]" title={r.hint}>
          <span className="text-xs font-bold text-white/90">{r.label}</span>
          <span className="relative h-7">
            <span className="absolute inset-x-0 top-1/2 h-px bg-white/15" /><span className="absolute left-1/2 top-1/2 h-3 w-px -translate-y-1/2 bg-white/30" />
            {r.values.map((v, k) => v !== null && (
              <span key={series[k].name} tabIndex={0} role="img" aria-label={`${series[k].name}: ${r.text[k]}, percentile ${v}`} className="peer/dot group/dot absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center outline-none hover:z-10 focus:z-10" style={{ left: `${v}%` }}>
                <span className="h-3.5 w-3.5 rounded-full border-2 border-[#050914] transition-transform group-hover/dot:scale-125 group-focus/dot:scale-125" style={{ backgroundColor: series[k].color }} />
                <span className="pointer-events-none absolute bottom-full hidden w-max rounded-lg border border-white/15 bg-[#0b1220] px-2.5 py-1.5 text-xs shadow-xl group-hover/dot:block group-focus/dot:block"><strong className="font-mono text-white">{r.text[k]}</strong> <span className="text-muted-foreground">{series[k].name} · {percentileText(v)} percentile</span></span>
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
    <p className="mt-2 flex justify-between pl-[126px] text-xs text-muted-foreground sm:pl-[186px]"><span>{ends[0]}</span><span>Average</span><span>{ends[1]}</span></p>
  </div>
);

// ── Dispersión ─────────────────────────────────────────────────────────────────
export interface ScatterPoint { id: string; name: string; x: number; y: number; color?: string }
interface ScatterProps { points: ScatterPoint[]; xLabel: string; yLabel: string; formatX: (v: number) => string; formatY: (v: number) => string; average?: { x: number; y: number }; /** Recta de referencia entre dos puntos, con sus dos lados rotulados. */ line?: { from: [number, number]; to: [number, number]; above: string; below: string }; height?: number; onSelect?: (id: string) => void }
const ticks = (min: number, max: number, count: number) => { const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!, out: number[] = []; for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(6))); return out; };

/** Todos los jugadores en gris y los elegidos en color, con su nombre. La cruz marca la media. */
export function ScatterPlot({ points, xLabel, yLabel, formatX, formatY, average, line, height = 460, onSelect }: ScatterProps) {
  const [ref, width] = useWidth(), [near, setNear] = useState<ScatterPoint | null>(null);
  const m = { l: 68, r: 18, t: 16, b: 44 }, W = Math.max(width, 280), iw = W - m.l - m.r, ih = height - m.t - m.b;
  const range = (k: "x" | "y") => { const v = points.map((p) => p[k]), a = Math.min(...v), b = Math.max(...v), pad = (b - a || 1) * 0.06; return [a - pad, b + pad] as const; };
  const [x0, x1] = range("x"), [y0, y1] = range("y"), X = (v: number) => m.l + (iw * (v - x0)) / (x1 - x0), Y = (v: number) => m.t + ih - (ih * (v - y0)) / (y1 - y0);
  const chosen = points.filter((p) => p.color);
  // Los nombres que se pisarían se colocan un poco más arriba o más abajo.
  const labels = useMemo(() => {
    const placed: { x: number; y: number; w: number }[] = chosen.map((p) => ({ x: X(p.x) - 8, y: Y(p.y), w: 16 })); // tampoco pisan otro punto elegido
    return [...chosen].sort((a, b) => Y(a.y) - Y(b.y)).map((p) => {
      const w = p.name.length * 6.6, right = X(p.x) + 12 + w < W - 4, x = right ? X(p.x) + 11 : X(p.x) - 11 - w; let y = Y(p.y);
      while (placed.some((q) => Math.abs(q.y - y) < 14 && q.x < x + w && x < q.x + q.w)) y += 4;
      placed.push({ x, y, w }); return { p, x, y };
    });
  }, [points, W, height]);
  if (!points.length) return <div ref={ref}><p className="py-20 text-center text-sm text-muted-foreground">Not available for this season.</p></div>;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; let best: ScatterPoint | null = null, d = 32 ** 2;
    for (const p of points) { const q = (X(p.x) - px) ** 2 + (Y(p.y) - py) ** 2; if (q < d) { d = q; best = p; } }
    setNear(best);
  };
  return (
    <div ref={ref} className="relative w-full">
      <svg width={W} height={height} role="img" aria-label={`${yLabel} against ${xLabel}`} className={`touch-pan-y ${onSelect && near ? "cursor-pointer" : ""}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setNear(null)} onClick={() => near && onSelect?.(near.id)}>
        {ticks(x0, x1, iw < 420 ? 4 : 7).map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={m.t} y2={m.t + ih} stroke={GRID} /><text x={X(v)} y={m.t + ih + 18} fill={AXIS} fontSize={11} textAnchor="middle">{formatX(v)}</text></g>)}
        {ticks(y0, y1, 6).map((v) => <g key={v}><line x1={m.l} x2={m.l + iw} y1={Y(v)} y2={Y(v)} stroke={GRID} /><text x={m.l - 8} y={Y(v) + 4} fill={AXIS} fontSize={11} textAnchor="end">{formatY(v)}</text></g>)}
        {average && <g stroke="rgba(255,255,255,0.35)" strokeDasharray="4 4"><line x1={X(average.x)} x2={X(average.x)} y1={m.t} y2={m.t + ih} /><line x1={m.l} x2={m.l + iw} y1={Y(average.y)} y2={Y(average.y)} /></g>}
        {line && <g><clipPath id="scatter-area"><rect x={m.l} y={m.t} width={iw} height={ih} /></clipPath><line clipPath="url(#scatter-area)" x1={X(line.from[0])} y1={Y(line.from[1])} x2={X(line.to[0])} y2={Y(line.to[1])} stroke="rgba(255,255,255,0.45)" strokeWidth={1.5} strokeDasharray="6 5" /><text x={m.l + 10} y={m.t + 16} fill={AXIS} fontSize={12} fontWeight={700}>{line.above}</text><text x={m.l + iw - 8} y={m.t + ih - 10} fill={AXIS} fontSize={12} fontWeight={700} textAnchor="end">{line.below}</text></g>}
        <text x={m.l + iw / 2} y={height - 6} fill={TEXT} fontSize={12} fontWeight={700} textAnchor="middle">{xLabel}</text>
        <text transform={`translate(12 ${m.t + ih / 2}) rotate(-90)`} fill={TEXT} fontSize={12} fontWeight={700} textAnchor="middle">{yLabel}</text>
        {points.filter((p) => !p.color).map((p) => <circle key={p.id} cx={X(p.x)} cy={Y(p.y)} r={3.5} fill="#64748b" fillOpacity={0.55} />)}
        {near && <circle cx={X(near.x)} cy={Y(near.y)} r={9} fill="none" stroke={TEXT} strokeWidth={1.5} />}
        {chosen.map((p) => <circle key={p.id} cx={X(p.x)} cy={Y(p.y)} r={6} fill={p.color} stroke="#050914" strokeWidth={2} />)}
        {labels.map(({ p, x, y }) => <text key={p.id} x={x} y={y + 4} fill={TEXT} fontSize={12} fontWeight={700} stroke="#050914" strokeWidth={3} paintOrder="stroke">{p.name}</text>)}
      </svg>
      {near && <Tip x={X(near.x)} y={Y(near.y)} width={W}><p className="mb-1 font-bold text-white">{near.name}</p><TipRow name={xLabel} value={formatX(near.x)} /><TipRow name={yLabel} value={formatY(near.y)} /></Tip>}
    </div>
  );
}

// ── Líneas ─────────────────────────────────────────────────────────────────────
interface Reference { value: number; label: string }
interface TrendProps { labels: string[]; /** Rótulos más cortos para el eje, si los completos no caben. */ axis?: string[]; series: (Series & { values: Num[]; /** A trazos: lo que todavía no ha pasado. */ dashed?: boolean })[]; format: (v: number) => string; height?: number; /** Líneas de referencia: una media, un cero… */ reference?: Reference | Reference[]; from?: number; to?: number; band?: { low: Num[]; high: Num[]; color: string }; /** Nombres al final de cada línea (si caben) en vez de debajo. No sirve si unas acaban antes que otras. */ direct?: boolean }
/** Evolución en el tiempo. Un hueco en los datos es un hueco en la línea. */
export function TrendLines({ labels, axis = labels, series, format, height = 240, reference, from, to, band, direct = true }: TrendProps) {
  const [ref, width] = useWidth(), [active, setActive] = useState<number | null>(null);
  const references = reference ? [reference].flat() : [], all = [...series.flatMap((s) => s.values), ...(band ? [...band.low, ...band.high] : []), ...references.map((r) => r.value)].filter((v): v is number => v !== null && v !== undefined);
  if (!all.length) return <div ref={ref}><p className="py-10 text-center text-sm text-muted-foreground">No data yet.</p></div>;
  const named = direct && series.length > 1 && width >= 520, m = { l: 46, r: named ? Math.min(170, 22 + 7.2 * Math.max(...series.map((s) => s.name.length))) : 16, t: 14, b: 28 }, W = Math.max(width, 260), iw = W - m.l - m.r, ih = height - m.t - m.b;
  const low = Math.min(...all), high = Math.max(...all), pad = (high - low || Math.abs(high) || 1) * 0.1, y0 = from ?? low - pad, y1 = to ?? high + pad;
  const X = (i: number) => m.l + (labels.length > 1 ? (iw * i) / (labels.length - 1) : iw / 2), Y = (v: number) => m.t + ih - (ih * (v - y0)) / (y1 - y0);
  const path = (values: Num[]) => values.map((v, i) => (v === null || v === undefined ? "" : `${i && values[i - 1] !== null && values[i - 1] !== undefined ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join("");
  const every = Math.max(1, Math.ceil(((labels.length - 1) * (12 + 9.3 * Math.max(...axis.map((l) => l.length)))) / iw)); // el primer rótulo empieza en su punto, no se centra: necesita más hueco
  const ends = series.map((s) => { let i = s.values.length - 1; while (i >= 0 && (s.values[i] === null || s.values[i] === undefined)) i--; return { s, y: i < 0 ? null : Y(s.values[i]!) }; }).filter((e): e is { s: Series & { values: Num[] }; y: number } => e.y !== null).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);
  for (let i = ends.length - 1, limit = height - 8; i >= 0; i--) { ends[i].y = Math.min(ends[i].y, limit); limit = ends[i].y - 15; } // sin salirse por abajo
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setActive(Math.min(labels.length - 1, Math.max(0, Math.round(((px - m.l) / iw) * (labels.length - 1))))); };
  return (
    <div ref={ref} className="relative w-full">
      <svg width={W} height={height} role="img" aria-label={series.map((s) => s.name).join(", ")} tabIndex={0} className="touch-pan-y outline-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
        onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); setActive((a) => Math.min(labels.length - 1, Math.max(0, (a ?? (d > 0 ? -1 : labels.length)) + d))); } }}>
        {ticks(y0, y1, 4).map((v) => <g key={v}><line x1={m.l} x2={m.l + iw} y1={Y(v)} y2={Y(v)} stroke={GRID} /><text x={m.l - 8} y={Y(v) + 4} fill={AXIS} fontSize={11} textAnchor="end">{format(v)}</text></g>)}
        {axis.map((l, i) => i % every === 0 && <text key={i} x={X(i)} y={height - 8} fill={AXIS} fontSize={11} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>{l}</text>)}
        {band && <path d={`${path(band.high)}${[...band.low].map((v, i) => ({ v, i })).reverse().filter((q) => q.v !== null).map((q) => `L${X(q.i).toFixed(1)},${Y(q.v!).toFixed(1)}`).join("")}Z`} fill={band.color} fillOpacity={0.14} />}
        {references.map((r) => <g key={r.label}><line x1={m.l} x2={m.l + iw} y1={Y(r.value)} y2={Y(r.value)} stroke="rgba(255,255,255,0.4)" strokeDasharray="4 4" /><text x={m.l + iw} y={Y(r.value) - 6} fill={AXIS} fontSize={11} textAnchor="end" stroke="#050914" strokeWidth={3} paintOrder="stroke">{r.label}</text></g>)}
        {active !== null && <line x1={X(active)} x2={X(active)} y1={m.t} y2={m.t + ih} stroke="rgba(255,255,255,0.35)" />}
        {series.map((s) => <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 5" : undefined} />)}
        {series.map((s) => s.values.map((v, i) => v !== null && v !== undefined && (labels.length <= 24 || i === active || i === s.values.length - 1) && <circle key={`${s.name}-${i}`} cx={X(i)} cy={Y(v)} r={i === active ? 5 : 3} fill={s.color} stroke="#050914" strokeWidth={1.5} />))}
        {named && ends.map(({ s, y }) => <text key={s.name} x={m.l + iw + 10} y={y + 4} fill={TEXT} fontSize={12} fontWeight={700}>{s.name.length > 21 ? `${s.name.slice(0, 20)}…` : s.name}</text>)}
      </svg>
      {active !== null && <Tip x={X(active)} y={m.t + 70} width={W}><p className="mb-1 font-bold text-white">{labels[active]}</p>{series.map((s) => <TipRow key={s.name} color={s.color} name={s.name} value={s.values[active] === null || s.values[active] === undefined ? "—" : format(s.values[active]!)} />)}{band && band.low[active] !== null && <TipRow name="likely range" value={`${format(band.low[active]!)} – ${format(band.high[active]!)}`} />}</Tip>}
      {series.length > 1 && !named && <Legend series={series} className="mt-3" />}
    </div>
  );
}

// ── Barra de percentil ─────────────────────────────────────────────────────────
/** Color del percentil, de peor a mejor: azul frío abajo, gris en la media, naranja arriba. */
export const percentileColor = (p: Num) => (p === null || p === undefined ? "#475569" : p >= 90 ? "#f97316" : p >= 70 ? "#fb9a5b" : p > 30 ? "#94a3b8" : p > 10 ? "#6aabf1" : "#338ced");
export const PercentileRow = ({ label, value, percentile, hint }: { label: string; value: string; percentile: Num; hint?: string }) => (
  <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 py-2" title={hint}>
    <span className="text-sm font-bold text-white/90">{label}</span>
    <span className="text-right font-mono text-sm font-black text-white">{value}</span>
    <span className="col-span-2 flex items-center gap-3">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">{percentile !== null && percentile !== undefined && <span className="block h-full rounded-full" style={{ width: `${Math.max(2, percentile)}%`, backgroundColor: percentileColor(percentile) }} />}</span>
      <span className="w-10 text-right font-mono text-xs font-bold text-muted-foreground">{percentile === null || percentile === undefined ? "—" : percentileText(percentile)}</span>
    </span>
  </div>
);
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
/** Un percentil escrito: nadie está por encima de todos, así que va del 1 al 99. */
export const percentileText = (p: number) => ordinal(Math.min(99, Math.max(1, Math.round(p))));
