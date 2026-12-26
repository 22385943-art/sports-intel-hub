/** Piezas que comparten las páginas de la NBA. */
import { useEffect, useRef, type ReactNode } from "react";
import { MoveUpRight, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, RetryButton } from "@/components/shared/States";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { currentSeason, fmt, nbaService, rankPlayers, rankTeams, showMetric, type InjuryReport, type Lineup, type Metric, type NBAPlayer, type NBATeam, type Num, type Profile, type Ranked } from "@/services/sports/nbaService";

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

interface PanelProps { title?: ReactNode; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }
export const Panel = ({ title, note, actions, children, className }: PanelProps) => (
  <section className={cn("rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 md:p-7", className)}>
    {(title || actions) && <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div>{title && <h2 className="text-lg font-black tracking-tight text-white">{title}</h2>}{note && <div className="mt-1 max-w-2xl text-sm text-muted-foreground">{note}</div>}</div>{actions}</div>}
    {children}
  </section>
);

interface TabsProps<T extends string> { items: { id: T; label: string; icon?: LucideIcon }[]; value: T; onChange: (id: T) => void; label: string; small?: boolean }
export function Tabs<T extends string>({ items, value, onChange, label, small }: TabsProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  // Si en el móvil no caben todas, la elegida queda siempre a la vista.
  useEffect(() => { const b = box.current, t = b?.querySelector<HTMLElement>('[aria-selected="true"]'); if (b && t) b.scrollLeft = t.offsetLeft - (b.clientWidth - t.offsetWidth) / 2; }, [value]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (items.findIndex((x) => x.id === value) + step + items.length) % items.length;
    onChange(items[i].id); (box.current?.children[i] as HTMLElement | undefined)?.focus();
  };
  return (
    <div ref={box} role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cn("relative flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#050914]/80 p-1.5", small ? "w-fit" : "w-full md:w-fit")}>
      {items.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={id === value} tabIndex={id === value ? 0 : -1} onClick={() => onChange(id)} className={cn("flex shrink-0 items-center gap-2 rounded-xl font-bold transition-colors", small ? "px-3 py-1.5 text-xs" : "px-3 py-2 text-[13px] sm:px-4 sm:py-2.5 sm:text-sm", id === value ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white")}>{Icon && <Icon className={cn("h-4 w-4", !small && "hidden sm:block")} aria-hidden />}{label}</button>
      ))}
    </div>
  );
}

/** Nota global en su hexágono. Con pocos minutos lleva una virgulilla: puede cambiar mucho. Sin nota, una raya. */
export function RatingHex({ rating, size = 48, className }: { rating: { ovr: number; color: string; provisional?: boolean } | null; size?: number; className?: string }) {
  const color = rating?.color ?? "#64748b";
  return (
    <span className={cn("relative inline-flex shrink-0 flex-col items-center justify-center", className)} style={{ width: size, height: size }} title={!rating ? "No minutes this season" : rating.provisional ? "Few minutes so far: this rating can still change a lot" : "Overall rating"}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden><polygon points="50,3 92,26 92,74 50,97 8,74 8,26" fill={`${color}20`} stroke={color} strokeWidth={4} strokeLinejoin="round" strokeDasharray={rating?.provisional ? "7 6" : undefined} /></svg>
      <span className="relative font-mono font-black leading-none text-white" style={{ fontSize: size * 0.36 }}>{rating ? `${rating.provisional ? "~" : ""}${rating.ovr}` : "—"}</span>
      {size >= 72 && <span className="relative mt-1 text-xs font-black tracking-widest" style={{ color }}>OVR</span>}
    </span>
  );
}

export const ProfileTag = ({ profile }: { profile: Profile | null }) => profile && (
  <span title={profile.why} className="inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none" style={{ color: profile.color, borderColor: `${profile.color}50`, backgroundColor: `${profile.color}14` }}><profile.icon className="h-3 w-3" aria-hidden />{profile.label}</span>
);

const INJURY: Record<string, string> = { Out: "#fb7185", "Day-To-Day": "#fbbf24", Doubtful: "#fb923c", Questionable: "#fbbf24", Probable: "#34d399", Suspension: "#94a3b8" };
export const InjuryTag = ({ injury }: { injury?: InjuryReport }) => injury ? (
  <span title={[injury.tipo, injury.detalle].filter(Boolean).join(" · ")} className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] font-bold leading-none text-white"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: INJURY[injury.estado] ?? "#fbbf24" }} />{injury.estado}</span>
) : null;

/** Puesto escrito como en inglés: 1st, 2nd, 3rd… */
export { ordinal as place } from "./charts";
/** Puesto de un jugador o equipo en una clasificación ya ordenada, o `null` si no entra en ella. */
export const rankOf = (rows: Ranked<any>[], id: string): Num => { const i = rows.findIndex((r) => r.item.id === id); return i < 0 ? null : i + 1; };

const withSeason = (url: string, season: string) => (season === currentSeason() ? url : `${url}${url.includes("?") ? "&" : "?"}season=${season}`);
export const playerUrl = (id: string, season = currentSeason()) => withSeason(`/nba/players/${id}`, season);
export const teamUrl = (abbr: string, season = currentSeason()) => withSeason(`/nba/teams/${abbr}`, season);
export const rankingUrl = (type: "player" | "team", metric: string, season = currentSeason()) => withSeason(`/nba/rankings?type=${type}&metric=${metric}`, season);

/** Un grupo que ha compartido pista: quiénes son y qué hizo el equipo con ellos. En el móvil, las cifras van debajo. */
export const LineupRow = ({ lineup: l, season = currentSeason(), rank, showTeam, more }: { lineup: Lineup; season?: string; rank?: number; showTeam?: boolean; /** Con tiro, asistencias, rebote, pérdidas y ritmo. */ more?: boolean }) => (
  <li className={cn("flex flex-col gap-3 border-b border-white/[0.06] py-4 last:border-0", !more && "lg:flex-row lg:items-center lg:gap-6")}>
    <div className="flex min-w-0 flex-1 items-center gap-3">
      {rank && <span className="w-5 shrink-0 text-right font-mono text-xs font-black text-white/50">{rank}</span>}{showTeam && <Link to={teamUrl(l.team, season)} title={l.team}><TeamLogo team={l.team} className="h-8 w-8" /></Link>}
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">{l.players.map((p) => <Link key={p.id} to={playerUrl(p.id, season)} title={p.name} className="flex items-center gap-1.5 text-[13px] font-bold text-white hover:text-cyan-300"><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="h-7 w-7" />{p.name.split(" ").slice(1).join(" ") || p.name}</Link>)}</span>
    </div>
    <dl className={cn("grid shrink-0 grid-cols-6 gap-2 text-right", more ? "gap-y-3 sm:grid-cols-12" : l.gp === null ? "grid-cols-5 lg:w-[340px]" : "lg:w-[400px]")}>{([["MIN", String(l.min)], ...(l.gp === null ? [] : [["GP", String(l.gp)]]), ["ORTG", fmt(l.offRtg)], ["DRTG", fmt(l.defRtg)], ["NET", fmt(l.netRtg, 1, true)], ["+/−", fmt(l.plusMinus, 0, true)], ...(more ? [["POSS", String(l.possessions)], ["TS%", fmt(l.tsPct)], ["AST%", fmt(l.astPct)], ["REB%", fmt(l.rebPct)], ["TOV%", fmt(l.tovPct)], ["PACE", fmt(l.pace)]] : [])] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className={cn("font-mono text-[13px] sm:text-sm", k === "NET" ? cn("font-black", (l.netRtg ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400") : "text-white/85")}>{v}</dd></div>)}</dl>
  </li>
);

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
