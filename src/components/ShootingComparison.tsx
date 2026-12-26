import { useState } from "react";
import { DotProfile, SERIES } from "@/components/nba/charts";
import { Panel, Tabs } from "@/components/nba/common";
import { ZoneOwners, type Owner } from "@/components/ZoneOwners";
import { heat, HeatScale, ShotMap } from "@/components/ShotChart";
import { cn } from "@/lib/utils";
import { percentileOf, type NBAPlayer, type Shot, type ZoneTotals } from "@/services/sports/nbaService";
import { isRotation } from "@/services/sports/nba/metrics";

const ZONES = [["rim", "At the rim"], ["shortMid", "Short mid-range"], ["longMid", "Long mid-range"], ["corner3", "Corner threes"], ["arc3", "Other threes"]] as const;
export type MapView = "owners" | "maps";
export const MAPS: { id: MapView; label: string }[] = [{ id: "owners", label: "Who owns each zone" }, { id: "maps", label: "Two maps" }];
type Zone = (typeof ZONES)[number][0];
export interface Shooter { name: string; season: string; player: NBAPlayer; players: NBAPlayer[]; shots?: Shot[] }

const attempts = (p: NBAPlayer) => (p.shotZones ? Object.values(p.shotZones).reduce((t, [, a]) => t + a, 0) : 0);
const share = (p: NBAPlayer, z: Zone) => (p.shotZones && attempts(p) ? (100 * p.shotZones[z][1]) / attempts(p) : null);
const accuracy = (p: NBAPlayer, z: Zone) => (p.shotZones?.[z][1] ? (100 * p.shotZones[z][0]) / p.shotZones[z][1] : null);
/** Acierto de toda la liga en esa zona y temporada. */
const league = (players: NBAPlayer[], z: Zone) => { let m = 0, a = 0; for (const p of players) if (p.shotZones) { m += p.shotZones[z][0]; a += p.shotZones[z][1]; } return a ? (100 * m) / a : null; };

/** De dónde tira cada uno y con qué acierto. El mapa solo existe en la temporada en curso; las zonas, desde 2000-01. */
export function ShootingComparison({ shooters, zones }: { shooters: [Shooter, Shooter]; zones?: ZoneTotals }) {
  const series = shooters.map((s, k) => ({ name: s.name, color: SERIES[k] })), known = shooters.filter((s) => s.player.shotZones);
  const pool = shooters.map((s) => s.players.filter((p) => isRotation(p) && p.shotZones)), [view, setView] = useState<MapView>("owners"), both = !!zones && shooters.every((s) => s.shots?.length);
  return (
    <div className="space-y-6">
      {both && <Tabs small label="Shot map" value={view} onChange={(v) => setView(v)} items={MAPS} />}
      {both && view === "owners" && <Panel title="Who owns each zone"><ZoneOwners owners={[0, 1].map((k) => ({ name: shooters[k].name, short: shooters[k].player.name.split(" ").slice(1).join(" ") || shooters[k].player.name, image: shooters[k].player.imageUrl, color: SERIES[k], shots: shooters[k].shots! })) as [Owner, Owner]} /></Panel>}
      {zones && !(both && view === "owners") && shooters.some((s) => s.shots) && <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">{shooters.map((s, k) => <Panel key={k} title={<span className="flex items-center gap-2.5"><span className="h-3 w-3 rounded-sm" style={{ backgroundColor: SERIES[k] }} />{s.name}</span>} note={s.shots ? "Field goal percentage in each zone, against the league average." : undefined} actions={s.shots?.length ? <HeatScale ends={["Worse", "Better"]} /> : undefined}>
        {s.shots?.length ? <ShotMap shots={s.shots} league={zones} /> : <p className="py-16 text-center text-sm text-muted-foreground">{s.shots ? "No field goal attempts this season." : `Shot locations are not available for ${s.season}.`}</p>}
      </Panel>)}</div>}
      {known.length === 0 ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Shots by distance are recorded since 2000-01.</p></Panel> : <>
        <Panel title="Where the shots come from" note="Share of each player's field goal attempts, and how often they go in. League: everyone's percentage from there that season.">
          <div className="-mx-5 overflow-x-auto px-5 md:-mx-7 md:px-7"><table className="w-full text-[13px] sm:text-sm"><thead><tr className="text-xs text-muted-foreground"><th rowSpan={2} className="pb-2 text-left align-bottom font-medium">Zone</th>{known.map((s) => <th key={s.name} colSpan={3} className="pb-1 pl-3 text-right font-black text-white">{s.name}</th>)}</tr><tr className="border-b border-white/10 text-xs text-muted-foreground">{known.map((s) => ["Shots", "FG%", "League"].map((h) => <th key={s.name + h} className={cn("pb-2 pl-3 text-right font-medium", h === "League" && "hidden sm:table-cell")}>{h}</th>))}</tr></thead>
            <tbody>{ZONES.map(([z, label]) => <tr key={z} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2.5 text-left font-bold text-white/90">{label}</th>{known.map((s) => { const a = accuracy(s.player, z), l = league(s.players, z), few = (s.player.shotZones?.[z]?.[1] ?? 0) < 25; return [<td key={`${s.name}a`} className="pl-3 text-right font-mono text-white/75">{share(s.player, z)?.toFixed(0) ?? "—"}%</td>, <td key={`${s.name}b`} className={cn("pl-3 text-right font-mono", few ? "text-muted-foreground" : "font-black")} title={few ? "Fewer than 25 attempts" : undefined} style={{ color: a === null || l === null || few ? undefined : heat((a - l) / 100) }}>{a === null ? "—" : `${a.toFixed(1)}%`}</td>, <td key={`${s.name}c`} className="hidden pl-3 text-right font-mono text-muted-foreground sm:table-cell">{l === null ? "—" : `${l.toFixed(1)}%`}</td>]; })}</tr>)}</tbody></table></div>
        </Panel>
        {known.length === 2 && <Panel title="Shot diet" note="How much of the game each zone takes, compared with the rotation players of that season. Right means more than others, not better."><DotProfile series={series} rows={ZONES.map(([z, label]) => ({ label, values: shooters.map((s, k) => percentileOf({ lowerIsBetter: false } as any, share(s.player, z), pool[k].map((p) => share(p, z)))), text: shooters.map((s) => `${share(s.player, z)?.toFixed(0) ?? "—"}% of shots`) }))} ends={["Less than others", "More than others"]} /></Panel>}
      </>}
    </div>
  );
}
