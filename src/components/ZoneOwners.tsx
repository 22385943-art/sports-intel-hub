/** Un solo mapa para dos jugadores o dos equipos: en cada zona, la cara (o el escudo) de quien tira mejor desde ahí. */
import { useMemo, useState } from "react";
import { CircleDashed, Snowflake } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { SHOT_ZONES, shotZone, type ShotZone } from "@/lib/shotZones";
import { zoneOwner, type ZoneCount } from "@/lib/zoneOwner";
import type { Shot } from "@/services/sports/nbaService";
import { Court } from "./ShotChart";

export interface Owner { name: string; short: string; image: string; logo?: boolean; color: string; shots: Shot[] }
const pct = (z: ZoneCount) => (z.attempts ? `${((100 * z.made) / z.attempts).toFixed(1)}%` : "—");
const counts = (shots: Shot[]) => { const by = Object.fromEntries(SHOT_ZONES.map((z) => [z.id, { made: 0, attempts: 0 }])) as Record<ShotZone, ZoneCount>; for (const s of shots) { const z = shotZone(s.x, s.y, s.value); if (z) { by[z].attempts++; by[z].made += Number(s.made); } } return by; };
/** Dónde va la ficha de cada zona: las esquinas, algo metidas para que quepa la cara, y la pintura separada del aro. */
const spot = (z: (typeof SHOT_ZONES)[number]) => { const x = /corner/.test(z.id) ? Math.sign(z.cx) * 222 : z.cx, y = z.id === "rim" ? -8 : z.id === "paint" ? 88 : z.cy; return { left: `${(100 * (252 - x)) / 504}%`, top: `${(100 * (322 - y)) / 372}%`, x: -x }; };

export function ZoneOwners({ owners, defense }: { owners: [Owner, Owner]; /** Tiros recibidos: gana quien concede menos. */ defense?: boolean }) {
  const [active, setActive] = useState<ShotZone | null>(null), stats = useMemo(() => owners.map((o) => counts(o.shots)), [owners]);
  const result = SHOT_ZONES.map((z) => ({ z, a: stats[0][z.id], b: stats[1][z.id], ...zoneOwner(stats[0][z.id], stats[1][z.id], defense) })), won = [0, 1].map((k) => result.filter((r) => r.owner === k).length);
  return (
    <div>
      <div className="mx-auto mb-2 flex max-w-[760px] items-center justify-between gap-4">
        {owners.map((o, k) => <div key={k} className={cn("flex min-w-0 items-center gap-3", k === 1 && "flex-row-reverse text-right")}><Face owner={o} className="h-12 w-12 sm:h-14 sm:w-14" /><p className="min-w-0"><span className="block truncate text-sm font-black text-white sm:text-base">{o.name}</span><span className="text-xs text-muted-foreground"><strong className="font-mono text-base" style={{ color: o.color }}>{won[k]}</strong> {won[k] === 1 ? "zone" : "zones"}</span></p></div>)}
      </div>
      <div className="relative mx-auto mt-6 w-full max-w-[760px]" onMouseLeave={() => setActive(null)}>
        <svg viewBox="-252 -322 504 372" className="h-auto w-full" aria-hidden><g transform="scale(-1,-1)">
          {result.map(({ z, owner }) => <path key={z.id} d={z.path} fill={owner === null ? "#64748b" : owners[owner].color} fillOpacity={owner === null ? 0.05 : active === z.id ? 0.42 : 0.2} stroke="#050914" strokeWidth={2} />)}<Court hoop={0.35} />
        </g></svg>
        {result.map(({ z, owner, byVolume, cold, a, b }) => { const p = spot(z), on = active === z.id, o = owner === null ? null : owners[owner], w = owner === 1 ? b : a; return (
          <div key={z.id} className={cn("absolute -translate-x-1/2 -translate-y-1/2", on ? "z-20" : "z-10")} style={{ left: p.left, top: p.top }}>
            <button type="button" onMouseEnter={() => setActive(z.id)} onFocus={() => setActive(z.id)} onBlur={() => setActive(null)} onClick={() => setActive(z.id)} aria-label={`${z.name}: ${o ? `${o.name}, ${pct(w)}` : cold ? "cold zone" : "no clear owner"}. ${owners[0].name} ${a.made} of ${a.attempts}, ${owners[1].name} ${b.made} of ${b.attempts}`} className="relative flex flex-col items-center outline-none">
              {o ? <><span className="absolute inset-0 rounded-full blur-md transition-opacity" style={{ backgroundColor: o.color, opacity: on ? 0.8 : 0.45 }} /><Face owner={o} className={cn("relative transition-transform duration-200", on && "scale-125", /corner/.test(z.id) ? "h-9 w-9 sm:h-14 sm:w-14" : "h-10 w-10 sm:h-16 sm:w-16")} /><span className={cn("relative -mt-2 rounded-md border border-white/10 bg-black/90 px-1.5 font-mono text-[11px] font-black text-white sm:text-xs", on && "invisible")}>{((100 * w.made) / w.attempts).toFixed(0)}%</span></>
                : <span className={cn("flex h-8 w-8 items-center justify-center rounded-full border", cold ? "border-sky-400/50 bg-sky-500/20 text-sky-300" : "border-white/20 bg-black/50 text-white/50")}>{cold ? <Snowflake className="h-4 w-4" aria-hidden /> : <CircleDashed className="h-4 w-4" aria-hidden />}</span>}
            </button>
            {on && <div className={cn("pointer-events-none absolute w-56 rounded-2xl border border-white/20 bg-[#0a0f18]/95 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.9)]", p.x < -100 ? "left-0" : p.x > 100 ? "right-0" : "left-1/2 -translate-x-1/2", z.cy > 160 ? "top-[calc(100%+14px)]" : "bottom-[calc(100%+14px)]")}>
              <p className="mb-2 border-b border-white/10 pb-2 text-center text-xs font-black text-white">{z.name}</p>
              {[a, b].map((c, k) => <p key={k} className={cn("flex items-center justify-between gap-3 py-1 text-sm", owner !== null && owner !== k && "opacity-60")}><span className="min-w-0 truncate font-bold" style={{ color: owner === k ? owners[k].color : "#fff" }}>{owners[k].short}</span><span className="shrink-0 font-mono text-white"><strong>{pct(c)}</strong> <span className="text-xs text-muted-foreground">{c.made}/{c.attempts}</span></span></p>)}
              {(byVolume || cold || owner === null) && <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{cold ? "Cold zone: hardly anything goes in from here." : byVolume ? "Decided by volume: the other percentage comes from fewer shots." : "Nobody shoots enough from here."}</p>}
            </div>}
          </div>
        ); })}
      </div>
      <p className="mx-auto mt-5 max-w-[760px] text-center text-xs text-muted-foreground">{defense ? "Each zone goes to the team that allows less from it." : "Each zone goes to the better shooter from it."} Accuracy and volume both count: a high percentage on a handful of attempts does not beat a slightly lower one on many. Point at a face, or tap it, to see both.</p>
    </div>
  );
}
const Face = ({ owner: o, className }: { owner: Owner; className?: string }) => <Avatar className={cn("shrink-0 border-2 bg-[#0a0f18]", className)} style={{ borderColor: o.color }}><AvatarImage src={o.image} alt="" className={o.logo ? "object-contain p-1" : "object-cover object-top"} /><AvatarFallback className="bg-[#0b1220] text-xs font-black text-white">{o.short.slice(0, 3).toUpperCase()}</AvatarFallback></Avatar>;
