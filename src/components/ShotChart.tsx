import { useMemo, useState } from "react";
import { Tabs } from "@/components/nba/common";
import { SHOT_ZONES, shotZone, type ShotZone } from "@/lib/shotZones";
import type { Shot, ZoneTotals } from "@/services/sports/nbaService";

const MADE = "#10b981", MISS = "#f43f5e";
/** De peor a mejor que la liga: rojo, gris, verde. En los tiros recibidos se le da la vuelta a la diferencia: verde es siempre bueno. */
export const heat = (diff: number) => (diff >= 0.06 ? "#10b981" : diff >= 0.02 ? "#4ade80" : diff > -0.02 ? "#94a3b8" : diff > -0.06 ? "#fb7185" : "#ef4444");
export const HeatScale = ({ ends = ["Worse than league", "Better"] }: { ends?: [string, string] }) => <p className="flex items-center gap-1.5 text-xs text-muted-foreground">{ends[0]}{[-0.1, -0.04, 0, 0.04, 0.1].map((d) => <span key={d} className="h-3 w-3 rounded-sm" style={{ backgroundColor: heat(d) }} />)}{ends[1]}</p>;
const pct = (m: number, a: number) => (a ? `${((100 * m) / a).toFixed(1)}%` : "—");

interface ZoneRow { id: ShotZone; name: string; made: number; attempts: number; league: number; value: number }
export const zoneRows = (shots: Shot[], league: ZoneTotals): ZoneRow[] => {
  const by = new Map<ShotZone, [number, number]>();
  for (const s of shots) { const z = shotZone(s.x, s.y, s.value); if (!z) continue; const r = by.get(z) ?? [0, 0]; by.set(z, [r[0] + Number(s.made), r[1] + 1]); }
  return SHOT_ZONES.filter((z) => by.has(z.id) && league[z.id]).map((z) => { const [made, attempts] = by.get(z.id)!, [lm, la] = league[z.id]; return { id: z.id, name: z.name, made, attempts, league: lm / la, value: /three/.test(z.name) ? 3 : 2 }; });
};

export const Court = ({ hoop }: { hoop: number }) => (
  <g className="pointer-events-none" stroke="rgba(255,255,255,0.4)" strokeWidth={2.5} fill="none">
    <path d="M-220 -47.5L-220 92.5A238.66 238.66 0 0 0 220 92.5L220 -47.5" stroke="rgba(255,255,255,0.65)" strokeWidth={3} />
    <rect x={-80} y={-47.5} width={160} height={190} /><path d="M-60 142.5A60 60 0 0 1 60 142.5" strokeDasharray="8 8" /><path d="M-60 142.5A60 60 0 0 0 60 142.5" />
    <path d="M-250 -47.5L250 -47.5" /><path d="M-40 -12.5L-40 0A40 40 0 0 0 40 0L40 -12.5" /><g opacity={hoop}><line x1={-30} y1={-12.5} x2={30} y2={-12.5} strokeWidth={4} stroke="#fff" /><circle r={7.5} stroke="#fb923c" strokeWidth={3} /></g>
  </g>
);

/** La media pista con los tiros: por zonas, comparadas con la liga, o uno a uno. */
export function ShotMap({ shots, league, mode = "zones", defense }: { shots: Shot[]; league: ZoneTotals; mode?: "zones" | "shots"; /** Tiros recibidos: verde donde se concede menos. */ defense?: boolean }) {
  const rows = useMemo(() => zoneRows(shots, league), [shots, league]), max = Math.max(...rows.map((r) => r.attempts)), byId = new Map(rows.map((r) => [r.id, r])), made = shots.filter((s) => s.made).length, sign = defense ? -1 : 1;
  return (
    <svg viewBox="-252 -322 504 372" className="h-auto w-full" role="img" aria-label={`Shot chart: ${made} of ${shots.length} shots made`}>
      {/* El aro abajo y la derecha del que ataca a la izquierda de la imagen, como en los mapas de la NBA. */}
      <g transform="scale(-1,-1)">
        {mode === "zones" && SHOT_ZONES.map((z) => { const r = byId.get(z.id); return <path key={z.id} d={z.path} fill={r ? heat(sign * (r.made / r.attempts - r.league)) : "#64748b"} fillOpacity={r ? 0.18 + 0.67 * Math.sqrt(r.attempts / max) : 0.04} stroke="#050914" strokeWidth={2}><title>{r ? `${z.name}: ${r.made} of ${r.attempts} (${pct(r.made, r.attempts)}). League: ${pct(r.league, 1)}` : `${z.name}: no attempts`}</title></path>; })}
        {/* Las coordenadas vienen en pies enteros: un pequeño desplazamiento fijo evita que unos tiros tapen a otros. */}
        {mode === "shots" && shots.map((s, i) => { const x = s.x + ((i * 37) % 9) - 4, y = s.y + ((i * 53) % 9) - 4; return y > 320 ? null : s.made ? <circle key={i} cx={x} cy={y} r={4} fill={MADE} fillOpacity={0.8} /> : <path key={i} d={`M${x - 3} ${y - 3}l6 6m0 -6l-6 6`} stroke={MISS} strokeWidth={1.8} strokeOpacity={0.75} />; })}
        <Court hoop={mode === "zones" ? 0.3 : 1} />
      </g>
      {mode === "zones" && SHOT_ZONES.map((z) => { const r = byId.get(z.id); return r && <g key={z.id} className="pointer-events-none" textAnchor="middle" stroke="#050914" strokeWidth={3} paintOrder="stroke" transform={/corner/.test(z.id) ? `translate(${-z.cx * 0.985} ${-z.cy})` : `translate(${-z.cx} ${-z.cy})`}><text fill="#fff" fontSize={15} fontWeight={800}>{Math.round((100 * r.made) / r.attempts)}%</text><text y={14} fill="#e2e8f0" fontSize={11} fontWeight={600}>{r.made}/{r.attempts}</text></g>; })}
    </svg>
  );
}

/** Mapa de tiro de una temporada o de un partido, visto desde detrás del aro: por zonas (comparadas con la media real de la liga en cada una) o tiro a tiro. */
export default function ShotChart({ shots, league, who = "This player", start = "shots", defense, empty = "No field goal attempts this season." }: { shots: Shot[]; league: ZoneTotals; who?: string; /** Vista inicial: por zonas o tiro a tiro. */ start?: "zones" | "shots"; defense?: boolean; empty?: string }) {
  const sign = defense ? -1 : 1, [mode, setMode] = useState(start), rows = useMemo(() => zoneRows(shots, league), [shots, league]);
  if (!shots.length) return <p className="py-16 text-center text-sm text-muted-foreground">{empty}</p>;
  const total = rows.reduce((t, r) => ({ a: t.a + r.attempts, pts: t.pts + r.made * r.value, avg: t.avg + r.attempts * r.league * r.value }), { a: 0, pts: 0, avg: 0 });
  const actual = total.pts / total.a, expected = total.avg / total.a;
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Tabs small label="Shot chart view" value={mode} onChange={(m) => setMode(m)} items={[{ id: "shots", label: "Every shot" }, { id: "zones", label: "By zone" }]} />
          {mode === "zones" ? <HeatScale />
            : <p className="flex items-center gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: MADE }} />Made</span><span className="flex items-center gap-1.5"><span className="font-black" style={{ color: MISS }}>×</span>Missed</span></p>}
        </div>
        <ShotMap shots={shots} league={league} mode={mode} defense={defense} />
      </div>
      <div>
        <dl className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/[0.06] p-4"><dt className="text-xs text-muted-foreground">Shot quality</dt><dd className="mt-1 font-mono text-2xl font-black text-white">{expected.toFixed(2)}</dd><dd className="mt-1 text-xs text-muted-foreground">points per shot a league-average shooter would score from these spots</dd></div>
          <div className="rounded-2xl border border-white/[0.06] p-4"><dt className="text-xs text-muted-foreground">Shot making</dt><dd className="mt-1 font-mono text-2xl font-black" style={{ color: heat(sign * (actual - expected)) }}>{actual >= expected ? "+" : "−"}{Math.abs(actual - expected).toFixed(2)}</dd><dd className="mt-1 text-xs text-muted-foreground">{who} scores {actual.toFixed(2)} points per shot</dd></div>
        </dl>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Zone</th><th className="py-2 pl-2 text-right font-medium">Made</th><th className="py-2 pl-2 text-right font-medium">FG%</th><th className="py-2 pl-2 text-right font-medium">League</th></tr></thead>
          <tbody>{[...rows].sort((a, b) => b.attempts - a.attempts).map((r) => <tr key={r.id} className="border-b border-white/[0.05] last:border-0"><td className="py-2 text-white/90">{r.name}</td><td className="py-2 pl-2 text-right font-mono text-muted-foreground">{r.made}/{r.attempts}</td><td className="py-2 pl-2 text-right font-mono font-bold" style={{ color: heat(sign * (r.made / r.attempts - r.league)) }}>{pct(r.made, r.attempts)}</td><td className="py-2 pl-2 text-right font-mono text-muted-foreground">{pct(r.league, 1)}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
