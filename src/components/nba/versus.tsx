/** Comparación cifra a cifra entre dos jugadores o dos equipos. */
import { SERIES } from "@/components/nba/charts";
import { cn } from "@/lib/utils";
import { percentileOf, showMetric, type Metric, type Num } from "@/services/sports/nbaService";

export interface VersusRow { label: string; about?: string; text: [string, string]; /** Posición entre los de su temporada (0-100, 100 lo mejor): es el largo de la barra. */ percentiles: [Num, Num]; /** Quién gana la fila; nulo si empatan o si más no es mejor. */ winner: 0 | 1 | null }

interface Pool<T> { item: T; all: T[]; /** Si la cuenta depende de su temporada (el ritmo, por ejemplo). */ get?: (x: T) => Num }
/** Fila de una métrica. Cada uno se mide con los de su propia temporada. `neutral`: tirar más o usar más balón no es mejor ni peor. */
export function versusRow<T>(m: Pick<Metric<T>, "label" | "about" | "get" | "decimals" | "percent" | "signed" | "lowerIsBetter">, [a, b]: [Pool<T>, Pool<T>], neutral = false): VersusRow | null {
  const ga = a.get ?? m.get, gb = b.get ?? m.get, x = ga(a.item), y = gb(b.item);
  if (x === null && y === null) return null;
  const text: [string, string] = [showMetric(m, x), showMetric(m, y)], tie = x === null || y === null || neutral || text[0] === text[1];
  return { label: m.label, about: m.about, text, percentiles: [percentileOf(m as Metric<T>, x, a.all.map(ga)), percentileOf(m as Metric<T>, y, b.all.map(gb))], winner: tie ? null : (x! > y!) !== m.lowerIsBetter ? 0 : 1 };
}

const Bar = ({ p, color, right }: { p: Num; color: string; right?: boolean }) => <span className={cn("hidden h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07] sm:flex", !right && "justify-end")}>{p !== null && <span className="h-full rounded-full" style={{ width: `${Math.max(2, p)}%`, backgroundColor: color }} />}</span>;

export function VersusTable({ rows, names, colors = [SERIES[0], SERIES[1]], what }: { rows: (VersusRow | null)[]; names: [string, string]; colors?: [string, string]; /** Con quién se comparan las barras. */ what: string }) {
  const list = rows.filter((r): r is VersusRow => r !== null), wins = [0, 1].map((k) => list.filter((r) => r.winner === k).length);
  if (!list.length) return <p className="py-8 text-center text-sm text-muted-foreground">Not recorded in these seasons.</p>;
  return (
    <div>
      <p className="mb-5 flex items-center justify-between gap-3 border-b border-white/[0.06] pb-4 text-sm font-black text-white">{names.map((name, k) => <span key={k} className={cn("flex min-w-0 items-center gap-2.5", k && "flex-row-reverse text-right")}><span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: colors[k] }} /><span className="truncate">{name}</span><span className="font-mono text-lg" title="Rows won">{wins[k]}</span></span>)}</p>
      <ul>{list.map((r) => (
        <li key={r.label} title={r.about} className="flex items-center gap-3 border-b border-white/[0.04] py-2.5 last:border-0">
          <span className={cn("w-[4.5rem] shrink-0 font-mono text-[15px]", r.winner === 0 ? "font-black text-white" : "text-white/60")}>{r.text[0]}</span><Bar p={r.percentiles[0]} color={colors[0]} />
          <span className="min-w-0 flex-1 text-center text-xs leading-snug text-muted-foreground sm:w-44 sm:flex-none">{r.label}</span>
          <Bar right p={r.percentiles[1]} color={colors[1]} /><span className={cn("w-[4.5rem] shrink-0 text-right font-mono text-[15px]", r.winner === 1 ? "font-black text-white" : "text-white/60")}>{r.text[1]}</span>
        </li>
      ))}</ul>
      <p className="mt-4 hidden text-xs text-muted-foreground sm:block">Bars: percentile among {what}. The bigger number of each row is the better one, except where less is better; rows about playing style have no winner.</p>
    </div>
  );
}
