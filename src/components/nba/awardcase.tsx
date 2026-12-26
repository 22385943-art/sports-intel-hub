/** Carrera por los premios: la ficha de cada candidato, con todo lo que cuenta la fórmula y cuánto pesa. */
import { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3, CalendarCheck, ChevronDown, Crown, Flame, History, Rocket, Scale, Shield, Target, TrendingUp, Trophy, Activity, Hand, Ban, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { FAMILIES, fmt, nbaService, PLAYER_METRICS as M, showMetric, type AwardCandidate, type AwardFacet, type AwardKey, type NBAPlayer, type Num } from "@/services/sports/nbaService";
import { isRotation, percentileOf } from "@/services/sports/nba/metrics";
import { PlayerFace, playerUrl, TeamLogo } from "./common";
import { MetricTile, tier, Tile, TierLegend } from "./stats";

const C = { scoring: FAMILIES.scoring.color, shooting: FAMILIES.shooting.color, play: FAMILIES.playmaking.color, reb: FAMILIES.rebounding.color, def: FAMILIES.defense.color, impact: FAMILIES.impact.color, court: FAMILIES.clutch.color };
/** Lo que mide cada faceta de las fórmulas (prediccion/premios/aprender.py). */
const FACETS: Record<string, { label: string; about: string; color: string; icon: LucideIcon }> = {
  produccion: { label: "All-round production", about: "Points, rebounds and assists per game", color: C.play, icon: BarChart3 },
  anotacion: { label: "Scoring", about: "Points per game", color: C.scoring, icon: Flame },
  resto: { label: "Rebounds and assists", about: "Per game", color: C.play, icon: Activity },
  eficiencia: { label: "Efficiency", about: "True shooting, extra points over an average shooter, turnovers", color: C.shooting, icon: Target },
  impacto: { label: "Advanced impact", about: "BPM, PER, win shares and value over replacement", color: C.impact, icon: TrendingUp },
  pista: { label: "Team with and without the player", about: "Plus-minus, net rating on court, on/off difference and record when the player misses games", color: C.court, icon: Scale },
  defensa: { label: "Defense", about: "Steals, blocks and defensive impact", color: C.def, icon: Shield },
  victorias: { label: "Winning", about: "Team record, league position and point difference", color: C.reb, icon: Trophy },
  presencia: { label: "Availability", about: "Share of the team's games played (and minutes, in the defensive award)", color: "#cbd5e1", icon: CalendarCheck },
  tapones: { label: "Rim protection", about: "Blocks per game and block %", color: C.def, icon: Ban },
  robos: { label: "Steals", about: "Steals per game and steal %", color: C.scoring, icon: Hand },
  rebote: { label: "Rebounding", about: "Rebounds per game and defensive rebound %", color: C.reb, icon: Activity },
  impactoDef: { label: "Defensive impact", about: "Defensive BPM, defensive win shares and defensive rating", color: C.impact, icon: Shield },
  equipoDef: { label: "Team defense and record", about: "Schedule-adjusted team defense, and wins", color: C.play, icon: Trophy },
  prestigio: { label: "Track record", about: "Has won the award before", color: "#fbbf24", icon: History },
  mejoraPts: { label: "Scoring jump", about: "Rise in points per game and per 36 minutes", color: C.scoring, icon: Rocket },
  mejoraResto: { label: "Rebounds and assists jump", about: "Rise from last season", color: C.play, icon: Rocket },
  mejoraImpacto: { label: "Impact jump", about: "Rise in BPM, true shooting and minutes", color: C.impact, icon: Rocket },
  veterania: { label: "Not a second-year player", about: "Voters expect that leap: only two of 29 winners were in their second season", color: "#cbd5e1", icon: History },
};
const YES_NO = new Set(["prestigio", "veterania"]);

/** Estadísticas que se enseñan de cada candidato, según de qué va el premio. */
const ALL = ["ppg", "rpg", "apg", "spg", "bpg", "topg", "fgPct", "threePct", "ftPct", "ts", "rTS", "usg", "bpm", "obpm", "dbpm", "per", "ws48", "vorp"];
const STATS: Partial<Record<AwardKey, string[]>> = { DPOY: ["bpg", "blkPct", "spg", "stlPct", "rpg", "drebPct", "dbpm", "dws", "defRating", "stocks36", "mpg", "bpm"], CPOY: ["clutchPts", "clutchPpg", "clutchTs", "ppg", "ts", "bpm"] };
const chance = (p: number) => (p < 1 ? "<1%" : p > 99 ? ">99%" : `${Math.round(p)}%`);
const record = ([w, l]: [number, number]) => `${w}-${l}`, winPct = ([w, l]: [number, number]): Num => (w + l ? (100 * w) / (w + l) : null);

/** Cuánto pesa cada aspecto en la fórmula de un premio. */
export function FormulaWeights({ facets, candidates }: { facets: AwardFacet[]; candidates: number }) {
  const top = Math.max(...facets.map((f) => f.parte)), none = facets.filter((f) => f.parte < 0.5);
  return (
    <div className="mt-5">
      <h3 className="text-sm font-black text-white">How much each thing counts</h3>
      <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2.5 md:grid-cols-2">
        {[...facets].sort((a, b) => b.parte - a.parte).map((f) => { const x = FACETS[f.clave], Icon = x.icon; return (
          <li key={f.clave} className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${x.color}26` }}><Icon className="h-4 w-4" style={{ color: x.color }} aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="flex justify-between gap-3 text-sm"><span className="font-bold text-white/90">{x.label}</span><span className="font-mono font-black text-white">{f.parte < 0.5 ? "0" : Math.round(f.parte)}%</span></span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><span className="block h-full rounded-full" style={{ width: `${(100 * f.parte) / top}%`, background: `linear-gradient(90deg, ${x.color}90, ${x.color})` }} /></span>
              <span className="mt-1 block text-xs leading-snug text-muted-foreground">{x.about}</span></span>
          </li>
        ); })}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">These weights are learned from past votes, not chosen by us: they say what voters reward, compared across the {candidates} players still in the conversation.{none.length > 0 && <> {none.map((f) => FACETS[f.clave].label).join(" and ")} at 0% means it adds nothing on top of the rest: its value is already inside the impact metrics or the points.</>}</p>
    </div>
  );
}

interface CardProps { award: AwardKey; candidate: AwardCandidate & { player: NBAPlayer }; facets?: AwardFacet[]; players: NBAPlayer[]; place: number; top: number; line: string[]; start?: boolean }
export function CandidateCard({ award, candidate: c, facets, players, place, top, line, start = false }: CardProps) {
  const [open, setOpen] = useState(start), p = c.player, first = place === 1, odds = c.prob !== undefined;
  return (
    <li className={cn("overflow-hidden rounded-[1.75rem] border transition-colors", first ? "border-amber-500/40 bg-gradient-to-br from-amber-500/20 via-[#0a0f18] to-[#0a0f18]" : open ? "border-white/20 bg-[#050914]/80" : "border-white/[0.06] bg-[#050914]/80 hover:border-white/20")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("group flex w-full items-center gap-3 text-left sm:gap-5", first ? "flex-col p-6 sm:flex-row sm:p-8" : "px-3 py-3.5 sm:px-5")}>
        {first ? <img src={nbaService.getImageUrl(p.id, true)} alt="" className="h-40 w-52 shrink-0 object-contain object-bottom" /> : <><span className="w-5 shrink-0 text-right font-mono text-sm font-black text-white/50 sm:w-6 sm:text-base">{place}</span><PlayerFace player={p} className="h-14 w-14 sm:h-16 sm:w-16" /></>}
        <span className={cn("min-w-0 flex-1", first && "text-center sm:text-left")}>
          {first && <span className="flex items-center justify-center gap-2 text-sm font-bold text-amber-400 sm:justify-start"><Crown className="h-4 w-4" aria-hidden />{odds ? "Favorite" : "Leader"}</span>}
          <span className={cn("flex flex-wrap items-center gap-x-2.5 font-black leading-tight text-white", first ? "mt-1 justify-center text-3xl uppercase tracking-tight sm:justify-start md:text-4xl" : "text-base sm:text-lg")}>{p.name}<span className="flex items-center gap-1.5 text-xs font-bold normal-case tracking-normal text-muted-foreground"><TeamLogo team={p.teamId} className={first ? "h-7 w-7" : "h-5 w-5"} />{p.teamId}</span></span>
          <span className={cn("block leading-relaxed", first ? "mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 font-mono text-sm font-bold text-white/90 sm:justify-start" : "text-xs text-muted-foreground")}>{first ? line.map((t) => <span key={t}>{t}</span>) : line.join(" · ")}</span>
          {c.margen !== undefined && <span className={cn("mt-1 block text-xs", c.margen <= 5 ? "font-bold text-amber-300" : "text-muted-foreground")}>Can miss {c.margen} more {c.margen === 1 ? "game" : "games"}</span>}
        </span>
        {odds && <span className={cn("shrink-0", first ? "text-center" : "w-14 text-right sm:w-24")}><span className={cn("block font-mono font-black", first ? "text-5xl text-amber-300" : "text-lg text-white")}>{chance(c.prob!)}</span>{first ? <span className="text-xs text-muted-foreground">chance of winning</span> : <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${Math.max(2, (100 * c.prob!) / top)}%` }} /></span>}</span>}
        <span className={cn("flex shrink-0 items-center gap-1 rounded-full bg-white/[0.07] text-xs font-bold text-white group-hover:bg-white/15", first ? "px-3 py-1.5" : "p-2 sm:px-3 sm:py-1.5")}><span className={cn(!first && "hidden sm:inline")}>{open ? "Less" : "The case"}</span><ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden /></span>
      </button>
      {open && <Case award={award} candidate={c} facets={facets} players={players} />}
    </li>
  );
}

function Case({ award, candidate: c, facets, players }: Pick<CardProps, "award" | "candidate" | "facets" | "players">) {
  const p = c.player, pool = useMemo(() => players.filter(isRotation), [players]), keys = STATS[award] ?? ALL;
  // Los de las posesiones reales (los mismos que en su perfil); si no los hay, los del más/menos de las actas.
  const net = p.adv.netRtg ?? c.on ?? null, diff = p.adv.onOff ?? (c.on != null && c.off != null ? c.on - c.off : null), off = net !== null && diff !== null ? net - diff : null;
  const signed = (v: Num) => (v === null ? "—" : fmt(v, 1, true)), good = (v: Num) => (v === null ? undefined : v > 0 ? "#4ade80" : "#fb7185"), without = c.sin ? c.sin[0] + c.sin[1] : 0;
  return (
    <div className="space-y-6 border-t border-white/[0.08] bg-black/30 p-4 sm:p-6">
      {facets && c.facetas && (
        <section>
          <h4 className="text-sm font-black text-white">Against the other candidates</h4>
          <p className="mb-4 mt-1 text-xs text-muted-foreground">The number says what share of the candidates this player beats. The small figure is how much that aspect counts.</p>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-3.5 sm:grid-cols-2">
            {facets.map((f, i) => { const x = FACETS[f.clave], v = c.facetas![i], t = tier(v), Icon = x.icon, flag = YES_NO.has(f.clave); return (
              <li key={f.clave} className="flex items-center gap-3" title={x.about}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${x.color}26` }}><Icon className="h-4 w-4" style={{ color: x.color }} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2"><span className="text-sm font-bold leading-tight text-white/90">{x.label} <span className="whitespace-nowrap text-[11px] font-normal text-muted-foreground">counts {f.parte < 0.5 ? 0 : Math.round(f.parte)}%</span></span>
                    <span className="font-mono text-base font-black" style={{ color: flag ? "#e2e8f0" : t.color }}>{flag ? (f.clave === "prestigio" ? (v > 60 ? "Yes" : "No") : v > 30 ? "Yes" : "No") : v}</span></span>
                  {!flag && <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-white/[0.08]"><span className="block h-full rounded-full" style={{ width: `${Math.max(2, v)}%`, background: `linear-gradient(90deg, ${t.color}80, ${t.color})` }} /></span>}
                </span>
              </li>
            ); })}
          </ul>
        </section>
      )}
      {c.con && (
        <section>
          <h4 className="mb-3 text-sm font-black text-white">What happens to the team</h4>
          <div className={cn("grid grid-cols-2 gap-2.5", c.defOn != null && c.defOff != null ? "md:grid-cols-3" : "md:grid-cols-4")}>
            <Tile label="Net rating on court" about={M.netRtg.about} color={C.court} icon={Scale} value={<span style={{ color: good(net) }}>{signed(net)}</span>} note={off === null ? undefined : <>On the bench: <strong className="font-mono text-white/90">{signed(off)}</strong></>} />
            <Tile label="On/off difference" about={M.onOff.about} color={C.court} icon={Scale} value={<span style={{ color: good(diff) }}>{signed(diff)}</span>} percentile={percentileOf(M.onOff, diff, pool.map(M.onOff.get))} note="per 100 possessions" />
            <Tile label="Plus-minus" about="Points the team has outscored its opponents by with the player on the floor, all season." color={C.impact} icon={TrendingUp} value={<span style={{ color: good(c.pm ?? null) }}>{c.pm == null ? "—" : fmt(c.pm, 0, true)}</span>} note={c.pm == null ? undefined : `${fmt(c.pm / p.stats.gp, 1, true)} a game`} />
            <Tile label="Record when playing" color={C.reb} icon={Trophy} value={record(c.con)} note={without ? <>Without: <strong className="font-mono text-white/90">{record(c.sin!)}</strong>{without >= 4 && winPct(c.con) !== null && <> ({fmt(winPct(c.con)!, 0)}% to {fmt(winPct(c.sin!)!, 0)}%)</>}</> : "Has not missed a game"} />
            {c.defOn != null && c.defOff != null && <>
              <Tile label="Points allowed on court" about="Points the team allows per 100 possessions with the player on the floor." color={C.def} icon={Shield} value={fmt(c.defOn)} percentile={percentileOf(M.defRating, c.defOn, pool.map(M.defRating.get))} note="per 100 possessions" />
              <Tile label="Points allowed off court" color={C.def} icon={Shield} value={fmt(c.defOff)} note={<strong style={{ color: good(c.defOff - c.defOn) }}>{Math.abs(c.defOff - c.defOn) < 0.05 ? "No change" : `${fmt(Math.abs(c.defOff - c.defOn))} ${c.defOff > c.defOn ? "better" : "worse"} with the player`}</strong>} />
            </>}
          </div>
        </section>
      )}
      <section>
        <h4 className="mb-3 text-sm font-black text-white">The numbers</h4>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{keys.map((k) => <MetricTile key={k} metric={M[k]} value={M[k].get(p)} percentile={k === "usg" ? null : percentileOf(M[k], M[k].get(p), pool.map(M[k].get))} />)}</div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-4"><TierLegend /><Link to={playerUrl(p.id)} className="flex items-center gap-1.5 rounded-full bg-white/[0.07] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/15">Full profile<ArrowUpRight className="h-4 w-4" aria-hidden /></Link></div>
    </div>
  );
}
