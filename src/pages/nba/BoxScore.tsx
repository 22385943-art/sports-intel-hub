import { Crown } from "lucide-react";
import { Link } from "react-router-dom";
import { Panel, PlayerFace, playerUrl, TeamLogo } from "@/components/nba/common";
import { cn } from "@/lib/utils";
import { fmt, nbaService, type Num } from "@/services/sports/nbaService";

const LEADERS = [["pts", "Points"], ["reb", "Rebounds"], ["ast", "Assists"]] as const;
const name = (p: any) => p.name.split(" ").slice(1).join(" ") || p.name;
/** Nota de partido de Hollinger: resume en una cifra todo lo que un jugador hizo en el acta. Una actuación normal ronda los 10; una de estrella, los 25. */
const gameScore = (s: any): Num => (s.fga === null || s.oreb === null ? null : s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.7 * s.oreb + 0.3 * s.dreb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov);
const trueShooting = (s: any): Num => { const tries = 2 * (s.fga + 0.44 * s.fta); return tries ? (100 * s.pts) / tries : null; };
const n = (x: Num) => (x === null || x === undefined ? "—" : String(x));

const Who = ({ player: p, children, className }: { player: any; children: React.ReactNode; className?: string }) => (p.known ? <Link to={playerUrl(p.id)} className={cn("hover:text-cyan-300", className)}>{children}</Link> : <span className={className}>{children}</span>);

/** Acta de un partido: los mejores de cada equipo, todos los jugadores y las cifras de los dos equipos. */
export default function BoxScore({ game: g }: { game: any }) {
  if (!g.away.players.some((p: any) => p.played) && !g.home.players.some((p: any) => p.played)) return <Panel><p className="py-6 text-center text-sm text-muted-foreground">There is no box score for this game.</p></Panel>;
  return (
    <div className="space-y-6">
      <Leaders game={g} />
      {[g.away, g.home].map((t) => <PlayerTable key={t.abbreviation} team={t} live={g.status === "live"} />)}
      {g.away.stats && g.home.stats && <TeamTable away={g.away} home={g.home} />}
    </div>
  );
}

function Leaders({ game: g }: { game: any }) {
  const best = (t: any, k: string) => t.players.filter((p: any) => p.played).sort((a: any, b: any) => b.stats[k] - a.stats[k])[0];
  return (
    <Panel title={<span className="flex items-center gap-2"><Crown className="h-5 w-5 text-amber-400" aria-hidden />Game leaders</span>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{LEADERS.map(([k, label]) => (
        <div key={k} className="rounded-2xl border border-white/[0.06] p-4"><p className="mb-3 text-center text-xs font-bold text-muted-foreground">{label}</p>
          <div className="grid grid-cols-2 gap-3">{[g.away, g.home].map((t) => { const p = best(t, k); return p ? (
            <Who key={t.abbreviation} player={p} className="flex min-w-0 flex-col items-center gap-1 text-center text-white"><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="h-12 w-12" /><span className="font-mono text-2xl font-black">{p.stats[k]}</span><span className="w-full truncate text-xs font-bold">{name(p)}</span><span className="text-xs text-muted-foreground">{t.abbreviation}</span></Who>
          ) : <span key={t.abbreviation} />; })}</div>
        </div>
      ))}</div>
    </Panel>
  );
}

const HEAD = ["MIN", "PTS", "REB", "AST", "FG", "3P", "FT", "STL", "BLK", "TOV", "PF", "+/−", "TS%", "GmSc"];
const ABOUT: Record<string, string> = { "TS%": "True shooting: points per shooting attempt, free throws included", GmSc: "Game score (Hollinger): one number for the whole line. About 10 is average, 25 is star level", "+/−": "Team points minus opponent points with the player on the floor" };
const cell = "px-2.5 py-2.5 text-right";
const right = (p: any) => { const s = p.stats; return [n(s.min), n(s.pts), n(s.reb), n(s.ast), `${s.fgm}-${s.fga}`, `${s.fg3m}-${s.fg3a}`, `${s.ftm}-${s.fta}`, n(s.stl), n(s.blk), n(s.tov), n(s.pf), fmt(s.plusMinus, 0, true), fmt(trueShooting(s), 0), fmt(gameScore(s))]; };

function PlayerTable({ team: t, live }: { team: any; live: boolean }) {
  const played = t.players.filter((p: any) => p.played), out = t.players.filter((p: any) => !p.played), groups: [string, any[]][] = [["Starters", played.filter((p: any) => p.starter)], ["Bench", played.filter((p: any) => !p.starter)]], s = t.stats;
  return (
    <Panel title={<span className="flex items-center gap-3"><TeamLogo team={t.abbreviation} className="h-8 w-8" />{t.name}</span>}>
      <div className="-mx-5 overflow-x-auto md:-mx-7">
        <table className="w-full min-w-[820px] font-mono text-sm">
          <thead><tr className="border-b border-white/10 font-sans text-xs text-muted-foreground"><th className="sticky left-0 z-10 bg-[#070b16] py-2 pl-5 pr-2 text-left font-medium md:pl-7">Player</th>{HEAD.map((h) => <th key={h} title={ABOUT[h]} className="px-2.5 py-2 text-right font-medium last:pr-5 md:last:pr-7">{h}</th>)}</tr></thead>
          {groups.map(([label, rows]) => rows.length > 0 && <tbody key={label}>
            <tr><th scope="rowgroup" colSpan={HEAD.length + 1} className="sticky left-0 px-5 pb-1 pt-4 text-left font-sans text-xs font-bold text-muted-foreground md:px-7">{label}</th></tr>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-white/[0.05] text-white/85">
                <th scope="row" className="sticky left-0 z-10 bg-[#070b16] py-2 pl-5 pr-2 text-left font-sans font-bold text-white md:pl-7"><Who player={p} className="flex items-center gap-2.5"><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="hidden h-8 w-8 sm:flex" /><span className="max-w-[92px] truncate sm:max-w-[170px]" title={p.name}><span className="sm:hidden">{name(p)}</span><span className="hidden sm:inline">{p.name}</span></span><span className="text-xs font-normal text-muted-foreground">{p.position}</span>{live && p.onCourt && <span title="On the court" className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />}</Who></th>
                {right(p).map((v, i) => <td key={HEAD[i]} className={cn(cell, "last:pr-5 md:last:pr-7", HEAD[i] === "PTS" && "text-base font-black text-white", HEAD[i] === "MIN" && "text-muted-foreground", HEAD[i] === "+/−" && (p.stats.plusMinus > 0 ? "text-emerald-400" : p.stats.plusMinus < 0 ? "text-rose-400" : ""))}>{v}</td>)}
              </tr>
            ))}
          </tbody>)}
          {s && <tfoot><tr className="border-t border-white/15 font-black text-white"><th scope="row" className="sticky left-0 z-10 bg-[#070b16] py-3 pl-5 pr-2 text-left font-sans md:pl-7">Total</th>{["", n(t.score), n(s.reb), n(s.ast), `${s.fgm}-${s.fga}`, `${s.fg3m}-${s.fg3a}`, `${s.ftm}-${s.fta}`, n(s.stl), n(s.blk), n(s.tov), n(s.pf), "", fmt(t.score === null ? null : trueShooting({ ...s, pts: t.score }), 0), ""].map((v, i) => <td key={HEAD[i]} className={cn(cell, "last:pr-5 md:last:pr-7")}>{v}</td>)}</tr></tfoot>}
        </table>
      </div>
      {out.length > 0 && <p className="mt-4 text-xs leading-relaxed text-muted-foreground"><strong className="text-white/80">Did not play: </strong>{out.map((p: any) => `${p.name}${p.reason ? ` (${p.reason.toLowerCase().replace(/^dnp-?/, "")})` : ""}`).join(", ")}.</p>}
    </Panel>
  );
}

const shots = (m: number, a: number, p: Num) => `${m}-${a}${p === null ? "" : ` (${fmt(p)}%)`}`;
/** Cada fila: rótulo, valor para mostrar, valor para comparar (nulo si no hay mejor ni peor) y si conviene que sea bajo. */
const ROWS: [string, (s: any) => string, (s: any) => Num, boolean?][] = [
  ["Field goals", (s) => shots(s.fgm, s.fga, s.fgPct), (s) => s.fgPct], ["Threes", (s) => shots(s.fg3m, s.fg3a, s.fg3Pct), (s) => s.fg3Pct], ["Free throws", (s) => shots(s.ftm, s.fta, s.ftPct), (s) => s.ftPct],
  ["Rebounds", (s) => n(s.reb), (s) => s.reb], ["Offensive rebounds", (s) => n(s.oreb), (s) => s.oreb], ["Assists", (s) => n(s.ast), (s) => s.ast], ["Steals", (s) => n(s.stl), (s) => s.stl], ["Blocks", (s) => n(s.blk), (s) => s.blk],
  ["Turnovers", (s) => n(s.tov), (s) => s.tov, true], ["Points in the paint", (s) => n(s.paint), (s) => s.paint], ["Fast-break points", (s) => n(s.fastBreak), (s) => s.fastBreak], ["Fouls", (s) => n(s.pf), () => null], ["Largest lead", (s) => n(s.largestLead), (s) => s.largestLead],
];
function TeamTable({ away, home }: { away: any; home: any }) {
  return (
    <Panel title="Team comparison">
      <table className="w-full text-sm"><thead><tr className="border-b border-white/10">{[away, null, home].map((t, i) => <th key={i} scope="col" className={cn("w-1/3 pb-3 font-black text-white", i === 0 ? "text-left" : i === 2 ? "text-right" : "")}>{t ? <span className={cn("inline-flex items-center gap-2", i === 2 && "flex-row-reverse")}><TeamLogo team={t.abbreviation} />{t.abbreviation}</span> : <span className="sr-only">Statistic</span>}</th>)}</tr></thead>
        <tbody>{ROWS.map(([label, show, value, low]) => { const a = value(away.stats), h = value(home.stats), won = a === null || h === null || a === h ? null : (a > h) !== !!low ? "away" : "home"; return (
          <tr key={label} className="border-b border-white/[0.05] last:border-0"><td className={cn("py-2.5 font-mono", won === "away" ? "font-black text-white" : "text-white/60")}>{show(away.stats)}</td><th scope="row" className="py-2.5 text-center text-xs font-normal text-muted-foreground">{label}</th><td className={cn("py-2.5 text-right font-mono", won === "home" ? "font-black text-white" : "text-white/60")}>{show(home.stats)}</td></tr>
        ); })}</tbody></table>
    </Panel>
  );
}
