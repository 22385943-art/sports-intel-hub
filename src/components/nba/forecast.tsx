/** Piezas de los pronósticos. Visitante a la izquierda y local a la derecha, siempre con el mismo color. */
import { useMemo, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { chance, projectedScore, simulate, spreadText, type Choice, type Forecast, type ForecastFile, type ForecastPlayer, type Outlook } from "@/services/sports/nbaService";
import { SERIES } from "./charts";
import { Panel, playerUrl, TeamLogo } from "./common";

export const HOME = SERIES[0], AWAY = SERIES[1];
export interface Teams { home: string; away: string }

/** Probabilidad de cada equipo. */
export const WinBar = ({ prob, home, away, small }: { prob: number; small?: boolean } & Teams) => (
  <div role="img" aria-label={`${away} ${chance(1 - prob)}, ${home} ${chance(prob)}`}>
    <div className={cn("mb-2 flex justify-between font-black text-white", small ? "text-sm" : "text-lg")}><span className={cn(prob > 0.5 && "text-white/60")}>{away} {chance(1 - prob)}</span><span className={cn(prob < 0.5 && "text-white/60")}>{home} {chance(prob)}</span></div>
    <div className={cn("flex gap-0.5 overflow-hidden rounded-full", small ? "h-2" : "h-3")}><span style={{ width: `${100 * (1 - prob)}%`, backgroundColor: AWAY }} /><span className="flex-1" style={{ backgroundColor: HOME }} /></div>
  </div>
);

/** Marcador previsto, hándicap y total. */
export function Numbers({ forecast: f, line, home, away, provider }: { forecast: Outlook; line?: { margin: number; total: number | null } | null; provider?: string | null } & Teams) {
  const s = projectedScore(f), rows: [string, string, string | null][] = [["Projected score", `${away} ${s.away} · ${home} ${s.home}`, null], ["Spread", spreadText(f.margin, home, away), line ? spreadText(line.margin, home, away) : null], ["Total points", f.total.toFixed(1), line?.total ? line.total.toFixed(1) : null]];
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">{rows.map(([k, v, market]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 whitespace-nowrap font-mono text-lg font-black text-white">{v}</dd>{market && <dd className="text-xs text-muted-foreground">{provider ?? "Market"}: <span className="font-mono font-bold text-white/80">{market}</span></dd>}</div>)}</dl>
  );
}

/** De dónde sale el margen: cuánto empuja cada razón y hacia quién. */
export function Reasons({ forecast: f, home, away }: { forecast: Forecast } & Teams) {
  const rows: [string, string, number][] = [["Better team", "Both at full strength, on a neutral court", f.why.quality], ["Home court", "Includes the altitude in Denver and Salt Lake City", f.why.court], ["Rest and travel", "Back-to-backs, games in the last four days and distance", f.why.rest], ["Missing players", "Difference with both rosters healthy", f.why.absences]], top = Math.max(6, ...rows.map(([, , v]) => Math.abs(v)));
  return (
    <div>
      <p className="mb-3 grid grid-cols-2 text-xs font-bold text-muted-foreground"><span className="text-right pr-3">Helps {away}</span><span className="border-l border-white/20 pl-3">Helps {home}</span></p>
      <ul className="space-y-4">{rows.map(([label, about, v]) => { const w = `${(50 * Math.abs(v)) / top}%`, right = v >= 0; return (
        <li key={label}><p className="mb-1.5 flex items-baseline justify-between gap-3 text-sm"><span><strong className="text-white">{label}</strong><span className="ml-2 hidden text-xs text-muted-foreground sm:inline">{about}</span></span><span className="shrink-0 font-mono font-black text-white">{Math.abs(v) < 0.05 ? "Even" : `${right ? home : away} +${Math.abs(v).toFixed(1)}`}</span></p>
          <span className="relative block h-2.5 rounded-full bg-white/[0.06]"><span className="absolute inset-y-[-3px] left-1/2 w-px bg-white/30" /><span className="absolute inset-y-0 rounded-full" style={{ width: w, backgroundColor: right ? HOME : AWAY, ...(right ? { left: "50%" } : { right: "50%" }) }} /></span></li>
      ); })}</ul>
    </div>
  );
}

const DOT: Record<string, string> = { Out: "#fb7185", Doubtful: "#fb923c", Questionable: "#fbbf24", Probable: "#34d399", Available: "#34d399" };
export const StatusTag = ({ player: p }: { player: ForecastPlayer }) => p.status && (
  <span title={p.reason ?? undefined} className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold text-white/80"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: DOT[p.status] ?? "#fbbf24" }} />{p.status}</span>
);

interface LabProps extends Teams { forecast: Forecast; model: ForecastFile["model"]; /** Quién juega y quién no, según lo que ha tocado el usuario. */ choice: Choice; onChoice: (f: (c: Choice) => Choice) => void }
/** Laboratorio: qué pasa con el pronóstico si juega o no cada jugador. */
export function Lab({ forecast: f, model, home, away, choice, onChoice }: LabProps) {
  const [all, setAll] = useState(false), now = simulate(f, model.sdProb, choice), changed = Object.keys(choice).length > 0;
  /** Puntos que pierde su equipo si no juega, con el resto como está. */
  const worth = useMemo(() => new Map([...f.home.map((p) => ({ p, side: 1 })), ...f.away.map((p) => ({ p, side: -1 }))].map(({ p, side }) => [p.id, side * (simulate(f, model.sdProb, { ...choice, [p.id]: true }).margin - simulate(f, model.sdProb, { ...choice, [p.id]: false }).margin)])), [f, model, choice]);
  /** Con 90 % o más se da por hecho que juega; entre medias, el interruptor sale a trazos hasta que alguien decide. */
  const sure = (p: ForecastPlayer) => p.play === 0 || p.play >= 0.9, set = (p: ForecastPlayer, on: boolean) => onChoice((c) => { const n = { ...c }; if (sure(p) && on === p.play >= 0.9) delete n[p.id]; else n[p.id] = on; return n; });
  const side = (team: string, players: ForecastPlayer[], color: string) => {
    const list = players.filter((p) => p.minutes >= 8 || p.id in choice), rows = all ? list : list.slice(0, 9);
    return (
      <div><p className="mb-2 flex items-center gap-2 font-black text-white"><TeamLogo team={team} />{team}</p>
        <table className="w-full text-sm"><thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Player</th><th className="w-12 pb-2 text-right font-medium" title="Expected minutes">Min</th><th className="w-14 pb-2 text-right font-medium" title="Points the team loses without this player">Worth</th><th className="w-16 pb-2 text-right font-medium">Plays</th></tr></thead>
          <tbody>{rows.map((p) => { const on = choice[p.id] ?? p.play >= 0.5, unsure = !(p.id in choice) && !sure(p), w = worth.get(p.id)!; return (
            <tr key={p.id} className="border-b border-white/[0.05] last:border-0"><td className="max-w-0 py-2 pr-2"><Link to={playerUrl(p.id)} className={cn("block truncate font-bold hover:text-cyan-300", on ? "text-white" : "text-white/45 line-through")}>{p.name}</Link><StatusTag player={p} /></td>
              <td className="text-right font-mono text-white/85">{Math.round(now.minutes.get(p.id) ?? 0)}</td><td className="text-right font-mono font-bold text-white/85">{Math.abs(w) < 0.05 ? "0.0" : `${w > 0 ? "+" : "−"}${Math.abs(w).toFixed(1)}`}</td>
              <td className="text-right"><button type="button" role="switch" aria-checked={on} aria-label={`${p.name} plays`} title={unsure ? `${chance(p.play)} chance to play. Tap to decide.` : undefined} onClick={() => set(p, unsure ? true : !on)} className={cn("inline-flex h-7 w-12 items-center rounded-full border p-0.5 transition-colors", on ? "justify-end" : "justify-start", unsure ? "border-dashed border-amber-300/60" : "border-white/15")} style={{ backgroundColor: on && !unsure ? color : "rgba(255,255,255,0.08)" }}><span className={cn("h-5 w-5 rounded-full", on ? "bg-white" : "bg-white/40")} /></button></td></tr>
          ); })}</tbody></table>
      </div>
    );
  };
  const diff = now.margin - f.margin;
  return (
    <Panel title="What if..." note="Switch any player on or off and the forecast is redone on the spot: teammates take those minutes. Worth is what the team loses, in points, without that player. A dashed switch means it is still in doubt, so it counts by the chance to play." actions={changed ? <button type="button" onClick={() => onChoice(() => ({}))} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"><RotateCcw className="h-4 w-4" aria-hidden />Reset</button> : undefined}>
      <div aria-live="polite" className={cn("sticky top-20 z-10 mb-6 rounded-2xl border bg-[#070d1c] p-4 shadow-lg shadow-black/40 md:p-5", changed ? "border-cyan-400/40" : "border-white/[0.08]")}>
        <WinBar prob={now.prob} home={home} away={away} />
        <p className="mt-3 text-sm text-muted-foreground"><span className="font-mono font-bold text-white">{spreadText(now.margin, home, away)}</span> · <span className="font-mono font-bold text-white">{now.total.toFixed(1)}</span> total points{changed && Math.abs(diff) >= 0.05 && <> · {Math.abs(diff).toFixed(1)} points better for {diff > 0 ? home : away} than the forecast</>}</p>
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">{side(away, f.away, AWAY)}{side(home, f.home, HOME)}</div>
      <button type="button" onClick={() => setAll(!all)} className="mt-4 text-sm font-bold text-cyan-400 hover:underline">{all ? "Show only the main rotation" : "Show the whole roster"}</button>
    </Panel>
  );
}

interface CalibrationProps { rows: [number, number, number][]; /** Desde qué probabilidad se dibuja. */ from?: number; unit?: string; subject?: string; /** Texto cuando no se señala ningún punto. */ idle?: string }
/** Lo que se cumple de lo que dice el modelo: cada punto es un grupo de casos con una probabilidad parecida. */
export function Calibration({ rows, from = 0.5, unit = "games", subject = "won", idle = "Each dot is a group of games where the favorite had a similar chance. Bigger dot, more games." }: CalibrationProps) {
  const [on, setOn] = useState<number | null>(null), W = 360, H = 300, m = { l: 56, r: 14, t: 12, b: 42 }, X = (v: number) => m.l + ((W - m.l - m.r) * (v - from)) / (1 - from), Y = (v: number) => H - m.b - ((H - m.t - m.b) * (v - from)) / (1 - from), big = Math.max(...rows.map((r) => r[2]));
  const text = (r: [number, number, number]): ReactNode => <><strong className="font-mono text-white">{(100 * r[1]).toFixed(1)}%</strong> {subject} when we said <strong className="font-mono text-white">{(100 * r[0]).toFixed(1)}%</strong> ({r[2].toLocaleString("en-US")} {unit})</>;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[460px]" role="img" aria-label={`Calibration: ${rows.map((r) => `said ${(100 * r[0]).toFixed(0)}%, happened ${(100 * r[1]).toFixed(0)}%`).join("; ")}`} onMouseLeave={() => setOn(null)}>
        {[0, 1, 2, 3, 4, 5].map((i) => Number((from + ((1 - from) * i) / 5).toFixed(2))).map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={m.t} y2={H - m.b} stroke="rgba(255,255,255,0.08)" /><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="rgba(255,255,255,0.08)" /><text x={X(v)} y={H - m.b + 16} fill="#8a97ab" fontSize={11} textAnchor="middle">{Math.round(100 * v)}%</text><text x={m.l - 7} y={Y(v) + 4} fill="#8a97ab" fontSize={11} textAnchor="end">{Math.round(100 * v)}%</text></g>)}
        <line x1={X(from)} y1={Y(from)} x2={X(1)} y2={Y(1)} stroke="rgba(255,255,255,0.4)" strokeDasharray="4 4" /><text x={X(1 - 0.07 * (1 - from))} y={Y(1 - 0.03 * (1 - from))} fill="#8a97ab" fontSize={11} textAnchor="end">Perfect</text>
        {rows.map((r, i) => <circle key={i} cx={X(r[0])} cy={Y(r[1])} r={4 + 6 * Math.sqrt(r[2] / big)} fill={HOME} fillOpacity={on === null || on === i ? 0.95 : 0.4} stroke="#050914" strokeWidth={2} />)}
        {rows.map((r, i) => <circle key={`h${i}`} cx={X(r[0])} cy={Y(r[1])} r={16} fill="transparent" tabIndex={0} aria-label={`Said ${(100 * r[0]).toFixed(1)}%, happened ${(100 * r[1]).toFixed(1)}%`} className="outline-none" onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)} />)}
        <text x={(m.l + W - m.r) / 2} y={H - 6} fill="#f1f5f9" fontSize={12} fontWeight={700} textAnchor="middle">What we said</text><text transform={`translate(11 ${(m.t + H - m.b) / 2}) rotate(-90)`} fill="#f1f5f9" fontSize={12} fontWeight={700} textAnchor="middle">What happened</text>
      </svg>
      <figcaption className="mt-2 min-h-[40px] text-sm text-muted-foreground">{on === null ? idle : text(rows[on])}</figcaption>
    </figure>
  );
}
