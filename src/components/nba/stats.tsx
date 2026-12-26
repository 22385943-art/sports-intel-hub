/** Tarjetas de estadísticas con color: el de la familia dice de qué va el número y el de la barra, si es bueno o malo. */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { FAMILIES, showMetric, type Family, type Metric, type Num } from "@/services/sports/nbaService";
import { ordinal } from "./charts";

/** De lo peor a lo mejor, por percentil. */
export const tier = (p: Num | undefined) => (p === null || p === undefined ? { color: "#94a3b8", label: "" } : p >= 90 ? { color: "#10b981", label: "Elite" } : p >= 70 ? { color: "#4ade80", label: "Very good" } : p >= 40 ? { color: "#facc15", label: "Average" } : p >= 20 ? { color: "#fb923c", label: "Below average" } : { color: "#f43f5e", label: "Poor" });

const tint = (color: string, strong = "4d") => ({ borderColor: `${color}59`, background: `radial-gradient(130% 150% at 0% 0%, ${color}${strong} 0%, ${color}1c 50%, rgba(5,9,20,.55) 100%)` });

interface TileProps { label: string; value: ReactNode; color: string; icon?: LucideIcon; percentile?: Num; rank?: Num; note?: ReactNode; to?: string; about?: string; big?: boolean; className?: string }
export function Tile({ label, value, color, icon: Icon, percentile, rank, note, to, about, big, className }: TileProps) {
  const t = tier(percentile), known = percentile !== null && percentile !== undefined;
  const body = (
    <>
      <span className="flex items-start justify-between gap-2"><span className="text-xs font-bold leading-tight text-white/75">{label}</span>{Icon && <Icon className="h-4 w-4 shrink-0 opacity-90" style={{ color }} aria-hidden />}</span>
      <span className="mt-auto flex items-end justify-between gap-2 pt-2">
        <span className={cn("font-mono font-black leading-none text-white", big ? "text-3xl sm:text-4xl" : "text-2xl")}>{value}</span>
        {rank ? <span className="rounded-full px-2 py-1 text-[11px] font-black leading-none" style={{ color: known ? t.color : color, backgroundColor: `${known ? t.color : color}1f` }}>{ordinal(rank)}</span> : null}
      </span>
      {known && <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-white/10" title={`Better than ${percentile}% · ${t.label}`}><span className="block h-full rounded-full" style={{ width: `${Math.max(3, percentile!)}%`, background: `linear-gradient(90deg, ${t.color}80, ${t.color})` }} /></span>}
      {note && <span className="mt-2 block text-[11px] leading-snug text-muted-foreground">{note}</span>}
    </>
  );
  const css = cn("flex min-h-[92px] flex-col rounded-2xl border p-3.5 transition duration-200", to && "hover:-translate-y-0.5 hover:brightness-125", className);
  return to ? <Link to={to} title={about} className={css} style={tint(color)}>{body}</Link> : <div title={about} className={css} style={tint(color)}>{body}</div>;
}

export const MetricTile = ({ metric: m, value, percentile, rank, to, big }: { metric: Metric<any>; value: Num; percentile?: Num; rank?: Num; to?: string; big?: boolean }) => (
  <Tile label={m.label} value={showMetric(m, value)} color={m.color} percentile={percentile} rank={rank} to={to} about={m.about} big={big} />
);

/** Bloque de una familia, con su color, su icono y su nota media. */
export function FamilyBlock({ family, score, children }: { family: Family; /** Percentil medio de sus números. */ score?: Num; children: ReactNode }) {
  const { color, icon: Icon, label } = FAMILIES[family], t = tier(score);
  return (
    <section className="overflow-hidden rounded-[1.75rem] border" style={{ borderColor: `${color}4d`, backgroundColor: `${color}08` }}>
      <h3 className="flex items-center gap-3 px-4 py-3.5 sm:px-5" style={{ background: `linear-gradient(90deg, ${color}5c, ${color}14 70%, transparent)` }}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}2e`, boxShadow: `0 0 24px ${color}40` }}><Icon className="h-5 w-5" style={{ color }} aria-hidden /></span>
        <span className="text-base font-black tracking-tight text-white">{label}</span>
        {score !== null && score !== undefined && <span className="ml-auto flex items-center gap-2 text-xs font-bold" style={{ color: t.color }}><span className="hidden sm:inline">{t.label}</span><span className="rounded-full px-2.5 py-1 font-mono text-sm font-black" style={{ backgroundColor: `${t.color}1f` }}>{Math.round(score)}</span></span>}
      </h3>
      <div className="flex flex-wrap gap-2.5 p-3 sm:p-4 [&>*]:min-w-[calc(50%-5px)] [&>*]:flex-1 sm:[&>*]:min-w-[176px]">{children}</div>
    </section>
  );
}

/** Explica los colores de las barras. */
export const TierLegend = () => <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">{[95, 75, 50, 25, 5].map((p) => <span key={p} className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full" style={{ backgroundColor: tier(p).color }} />{tier(p).label}</span>)}</p>;

export const averageOf = (list: (Num | undefined)[]): Num => { const l = list.filter((v): v is number => v !== null && v !== undefined); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };

/** Una barra partida en trozos que suman 100, con su leyenda. */
export function SplitBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div>
      <div className="flex h-12 gap-[2px] overflow-hidden rounded-2xl" role="img" aria-label={parts.map((p) => `${p.label} ${p.value.toFixed(1)}%`).join(", ")}>{parts.map((p) => <span key={p.label} title={`${p.label}: ${p.value.toFixed(1)}%`} className="flex items-center justify-center font-mono text-sm font-black text-[#050914]" style={{ width: `${(100 * p.value) / total}%`, background: `linear-gradient(180deg, ${p.color}, ${p.color}c0)` }}>{p.value >= 9 ? `${Math.round(p.value)}%` : ""}</span>)}</div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-white/85">{parts.map((p) => <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />{p.label} <strong className="font-mono text-white">{p.value.toFixed(1)}%</strong></li>)}</ul>
    </div>
  );
}
