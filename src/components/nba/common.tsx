/** Piezas que comparten las páginas de la NBA. */
import type { ReactNode } from "react";
import { MoveUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, RetryButton } from "@/components/shared/States";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { currentSeason, nbaService, rankPlayers, rankTeams, showMetric, type Metric, type NBAPlayer, type NBATeam, type Ranked } from "@/services/sports/nbaService";

export const PlayerFace = ({ player, className }: { player: { name: string; imageUrl: string }; className?: string }) => (
  <Avatar className={cn("h-9 w-9 shrink-0 border border-white/10 bg-[#030712]", className)}>
    <AvatarImage src={player.imageUrl} alt="" loading="lazy" className="object-cover object-top" />
    <AvatarFallback className="bg-[#0b1220] text-xs font-black text-muted-foreground">{player.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</AvatarFallback>
  </Avatar>
);

export const TeamLogo = ({ team, className }: { team: string; className?: string }) => <img src={nbaService.getTeamLogoUrl(team)} alt="" loading="lazy" className={cn("h-7 w-7 shrink-0 object-contain", className)} />;

/** Los datos no han llegado: se dice y se ofrece reintentar. */
export const DataError = ({ season = currentSeason() }: { season?: string }) => (
  <EmptyState title={`The ${season} data could not be loaded`} className="my-16"><p>Check your connection and try again.</p><RetryButton /></EmptyState>
);

interface PageHeaderProps { kicker?: string; title: string; accent?: string; children?: ReactNode; actions?: ReactNode }
export const PageHeader = ({ kicker, title, accent, children, actions }: PageHeaderProps) => (
  <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
    <div>
      {kicker && <p className="mb-2 text-xs font-black uppercase tracking-[0.25em] text-cyan-400">{kicker}</p>}
      <h1 className="text-4xl md:text-5xl font-black text-white tracking-tighter uppercase italic leading-none">
        {title}{accent && <> <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400 pr-1">{accent}</span></>}
      </h1>
      {children && <div className="mt-3 max-w-2xl text-sm text-muted-foreground">{children}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
  </header>
);

const withSeason = (url: string, season: string) => (season === currentSeason() ? url : `${url}${url.includes("?") ? "&" : "?"}season=${season}`);
export const playerUrl = (id: string, season = currentSeason()) => withSeason(`/nba/players/${id}`, season);
export const teamUrl = (abbr: string, season = currentSeason()) => withSeason(`/nba/teams/${abbr}`, season);
export const rankingUrl = (type: "player" | "team", metric: string, season = currentSeason()) => withSeason(`/nba/rankings?type=${type}&metric=${metric}`, season);

interface LeaderboardProps { type: "player" | "team"; metric: Metric<any>; players?: NBAPlayer[]; teams?: NBATeam[]; season?: string; count?: number }
/** Los primeros de una métrica, con enlace a la lista completa. */
export function Leaderboard({ type, metric: m, players = [], teams = [], season = currentSeason(), count = 5 }: LeaderboardProps) {
  const rows: Ranked<any>[] = (type === "player" ? rankPlayers(players, m) : rankTeams(teams, m)).slice(0, count), Icon = m.icon;
  // La barra solo tiene sentido si el cero es el punto de partida y más es mejor.
  const top = m.signed || m.lowerIsBetter || m.key === "pace" ? null : m.percent ? 100 : rows[0]?.value;
  return (
    <section className="flex h-full flex-col rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.8)] transition-colors hover:border-white/[0.12]">
      <h3 className="mb-4 flex items-center gap-3 text-xs font-black uppercase tracking-[0.1em] text-white/90" title={m.about}>
        <span className="rounded-xl border border-white/5 bg-white/[0.03] p-2"><Icon className="h-4 w-4" style={{ color: m.color }} aria-hidden /></span>{m.label}
      </h3>
      {rows.length ? (
        <ol className="flex-1 space-y-1">
          {rows.map(({ item, value }, i) => (
            <li key={item.id}>
              <Link to={type === "player" ? playerUrl(item.id, season) : teamUrl(item.abbreviation, season)} className="group -mx-2 flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/[0.04]">
                <span className="w-4 text-right font-mono text-xs font-black text-white/50">{i + 1}</span>
                {type === "player" ? <PlayerFace player={item} /> : <TeamLogo team={item.abbreviation} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-white/90 group-hover:text-white">{item.name}</span>
                  <span className="block text-[11px] font-bold text-muted-foreground">{type === "player" ? item.teamId : item.conference}</span>
                </span>
                <span className="shrink-0 text-right font-mono text-sm font-black" style={{ color: m.color }}>
                  {showMetric(m, value)}
                  {top !== null && <span className="mt-1 ml-auto block h-1 w-12 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${Math.max(4, (100 * value) / top)}%`, backgroundColor: m.color }} /></span>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="flex-1 py-6 text-sm text-muted-foreground">Not available for {season}.</p>}
      {rows.length > 0 && <Link to={rankingUrl(type, m.key, season)} className="mt-4 flex items-center justify-between border-t border-white/5 pt-3 text-xs font-bold text-muted-foreground transition-colors hover:text-white">Full list <MoveUpRight className="h-3.5 w-3.5" aria-hidden /></Link>}
    </section>
  );
}
