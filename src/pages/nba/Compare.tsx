import { useMemo } from "react";
import { ArrowLeftRight, BarChart3, Brain, Crosshair, Fingerprint, Flame, ShieldAlert, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { percentileText, RadarPlot, SERIES } from "@/components/nba/charts";
import { DataError, PageHeader, Panel, PlayerFace, playerUrl, ProfileTag, RatingHex, Tabs, TeamLogo } from "@/components/nba/common";
import { PlayerPicker } from "@/components/nba/PlayerPicker";
import { versusRow, VersusTable } from "@/components/nba/versus";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { ShootingComparison } from "@/components/ShootingComparison";
import { EmptyState, PageLoader } from "@/components/shared/States";
import { useCareer, useLeague, useShots } from "@/hooks/useNba";
import { alikeShare, mostAlike } from "@/services/sports/nba/similarity";
import { availableSeasons, currentSeason, fmt, isRotation, PLAYER_METRICS as P, playerProfile, showMetric, type Metric, type NBAPlayer, type NBATeam, type Num } from "@/services/sports/nbaService";

type TabId = "overview" | "box" | "scoring" | "playmaking" | "defense" | "impact" | "clutch" | "shooting";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [{ id: "overview", label: "Overview", icon: Fingerprint }, { id: "box", label: "Box score", icon: BarChart3 }, { id: "scoring", label: "Scoring", icon: Flame }, { id: "playmaking", label: "Playmaking", icon: Brain }, { id: "defense", label: "Defense", icon: ShieldAlert }, { id: "impact", label: "Impact", icon: TrendingUp }, { id: "clutch", label: "Clutch", icon: Crosshair }, { id: "shooting", label: "Shot map", icon: Target }];
const MODES = [{ id: "game", label: "Per game" }, { id: "36", label: "Per 36 min" }, { id: "75", label: "Per 75 poss." }] as const;
type Mode = (typeof MODES)[number]["id"];

/** Métricas de cada pestaña y las que no tienen ganador: describen cómo juega, no lo bien que lo hace. */
const METRICS: Partial<Record<TabId, string[]>> = {
  scoring: ["ppg", "pts36", "ts", "rTS", "efg", "threePct", "ftPct", "rimPct", "midPct", "fg3m", "fta", "usg", "threeRate", "ftaRate", "unassisted"],
  playmaking: ["apg", "ast36", "astPct", "astPts36", "astTo", "topg", "tovPct"],
  defense: ["dbpm", "defRating", "spg", "stlPct", "bpg", "blkPct", "stocks36", "dws", "rpg", "reb36", "drebPct", "orebPct"],
  impact: ["bpm", "obpm", "dbpm", "per", "ws48", "ws", "vorp", "netRtg", "onOff", "si", "ovr", "mpg"],
};
const NEUTRAL = new Set(["usg", "threeRate", "ftaRate", "unassisted"]);
const AXES: Record<Exclude<TabId, "shooting" | "clutch">, [string, string][]> = {
  overview: [["Scoring", "Scoring"], ["Efficiency", "Efficiency"], ["Playmaking", "Playmaking"], ["Impact", "Impact"], ["Defense", "Defense"], ["Rebounding", "Rebounding"]],
  box: [["Points", "Scoring"], ["Rebounds", "Rebounding"], ["Assists", "Playmaking"], ["Steals", "Steals"], ["Blocks", "Blocks"], ["eFG%", "EFG"]],
  scoring: [["Volume", "Scoring"], ["Efficiency", "Efficiency"], ["Threes", "ThreePct"], ["At the rim", "RimPct"], ["Mid-range", "MidPct"], ["Own shots", "ShotCreation"], ["Free throws", "FtaRate"]],
  playmaking: [["Assists", "Playmaking"], ["Assist %", "AstPct"], ["Points created", "AstPtsCreated"], ["Ball security", "BallSecurity"], ["Usage", "USG"]],
  defense: [["Overall", "Defense"], ["Steals", "Steals"], ["Blocks", "Blocks"], ["Def. rebounds", "DReb"], ["On court", "DefRtg"]],
  impact: [["BPM", "Impact"], ["PER", "PER"], ["Win shares", "WS48"], ["VORP", "VORP"], ["Net rating", "NetRtg"], ["On/off", "OnOff"]],
};

/** Un jugador en una temporada, con los jugadores y equipos con los que se le mide. */
interface Side { player: NBAPlayer; season: string; players: NBAPlayer[]; teams: NBATeam[]; label: string }
const surname = (p: NBAPlayer) => p.name.split(" ").slice(1).join(" ") || p.name;

export default function NBAComparePlayers() {
  const [params, setParams] = useSearchParams(), seasons = availableSeasons(), now = currentSeason(), pickSeason = (k: string) => (seasons.includes(params.get(k) ?? "") ? params.get(k)! : now), s1 = pickSeason("s1"), s2 = pickSeason("s2");
  const { data: a, isError: e1 } = useLeague(s1), { data: b, isError: e2 } = useLeague(s2);
  // Sin elegir a nadie se comparan los dos mejor valorados de la temporada.
  const best = useMemo(() => [...(a?.players ?? [])].filter(isRotation).sort((x, y) => (y.adv.bpm ?? -99) - (x.adv.bpm ?? -99)), [a]);
  const id1 = params.get("p1") ?? best.find((p) => p.id !== params.get("p2"))?.id ?? "", id2 = params.get("p2") ?? best.find((p) => p.id !== id1)?.id ?? "";
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "overview", mode = MODES.find((m) => m.id === params.get("per"))?.id ?? "game";
  const set = (changes: Record<string, string>) => setParams((p) => { p.set("p1", id1); p.set("p2", id2); for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  if (e1 || e2) return <DataError season={e1 ? s1 : s2} />;
  if (!a || !b) return <PageLoader />;
  const same = s1 === s2 && id1 !== id2, side = (d: NonNullable<typeof a>, id: string, season: string): Side | null => { const player = d.players.find((p) => p.id === id && !p.ghostPlayer); return player ? { player, season, players: d.players.filter(isRotation), teams: d.teams, label: same ? surname(player) : `${surname(player)} ’${season.slice(5)}` } : null; };
  const A = side(a, id1, s1), B = side(b, id2, s2), sides = A && B ? ([A, B] as [Side, Side]) : null;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader kicker="Head to head" title="Compare" accent="players">Any two players, or the same one in two different seasons.</PageHeader>
      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
        <PlayerCard id={id1} season={s1} side={A} players={a.players} color={SERIES[0]} onPick={(p) => set({ p1: p.id })} onSeason={(s) => set({ s1: s === now ? "" : s })} />
        <button type="button" aria-label="Swap the players" onClick={() => set({ p1: id2, p2: id1, s1: s2 === now ? "" : s2, s2: s1 === now ? "" : s1 })} className="mx-auto flex h-11 w-11 items-center justify-center self-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/[0.08]"><ArrowLeftRight className="h-4 w-4" /></button>
        <PlayerCard id={id2} season={s2} side={B} players={b.players} color={SERIES[1]} onPick={(p) => set({ p2: p.id })} onSeason={(s) => set({ s2: s === now ? "" : s })} />
      </div>
      {!sides ? <EmptyState title="One of them has no minutes that season"><p>Choose another season or another player above.</p></EmptyState> : <>
        <div className="flex flex-wrap items-center gap-3"><Tabs label="What to compare" items={TABS} value={tab} onChange={(t) => set({ tab: t === "overview" ? "" : t })} />{tab === "box" && <Tabs small label="Count" items={MODES.map((m) => ({ ...m }))} value={mode} onChange={(m) => set({ per: m === "game" ? "" : m })} />}</div>
        {tab === "overview" ? <Overview sides={sides} pool={a.players} onPick={(p) => set({ p2: p.id, s2: s1 === now ? "" : s1 })} /> : tab === "shooting" ? <Shooting sides={sides} all={[a.players, b.players]} /> : tab === "clutch" ? <Clutch sides={sides} /> : <Numbers sides={sides} tab={tab} mode={mode} />}
      </>}
    </div>
  );
}

interface CardProps { id: string; season: string; side: Side | null; players: NBAPlayer[]; color: string; onPick: (p: NBAPlayer) => void; onSeason: (s: string) => void }
function PlayerCard({ id, season, side, players, color, onPick, onSeason }: CardProps) {
  const { data: career } = useCareer(id), now = currentSeason(), p = side?.player;
  // Solo se ofrecen las temporadas que ese jugador ha jugado (y la elegida, aunque no la jugara, para poder salir de ella).
  const played = career ? availableSeasons().filter((s) => s === season || career.seasons.some((c) => c.temporada === s) || (s === now && career.active)) : [season];
  return (
    <section className="flex flex-col gap-4 rounded-[2rem] border bg-[#050914]/80 p-5 md:p-6" style={{ borderColor: `${color}55` }}>
      <PlayerPicker players={players} onPick={onPick} label="Choose a player" placeholder="Change player" />
      <div className="flex items-center gap-4">
        <PlayerFace player={{ name: p?.name ?? career?.name ?? "?", imageUrl: p?.imageUrl ?? "" }} className="h-20 w-20 border-2" />
        <div className="min-w-0 flex-1"><h2 className="text-xl font-black leading-tight text-white">{p ? <Link to={playerUrl(id, season)} className="hover:text-cyan-300">{p.name}</Link> : career?.name ?? "—"}</h2>
          {p && <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><TeamLogo team={p.teamId} className="h-5 w-5" />{[p.teams.join("/"), p.position, p.age && `${p.age} years`].filter(Boolean).join(" · ")}</p>}{p && <div className="mt-2"><ProfileTag profile={playerProfile(p)} /></div>}</div>
        {p && <RatingHex rating={p.rating} size={60} />}
      </div>
      {p ? <dl className="grid grid-cols-5 gap-2 text-center">{(["ppg", "rpg", "apg", "ts", "bpm"] as const).map((k) => <div key={k} title={P[k].about}><dt className="text-[11px] text-muted-foreground">{P[k].short}</dt><dd className="font-mono text-base font-black text-white">{showMetric(P[k], P[k].get(p))}</dd></div>)}</dl> : <p className="text-sm text-muted-foreground">No minutes in {season}.</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3"><SeasonSelect value={season} seasons={played} onChange={onSeason} />{p && <span className="text-xs text-muted-foreground">{p.stats.gp} games, {fmt(p.stats.mpg)} minutes each</span>}</div>
    </section>
  );
}

// ── Resumen ────────────────────────────────────────────────────────────────────
/** Lo que se le puede dar bien o mal a un jugador, con el percentil que lo mide. */
const SKILLS: [string, string][] = [["scoring volume", "Scoring"], ["efficiency", "Efficiency"], ["finishing at the rim", "RimPct"], ["the mid-range", "MidPct"], ["three-point shooting", "ThreePct"], ["drawing free throws", "FtaRate"], ["passing", "AstPct"], ["ball security", "BallSecurity"], ["offensive rebounding", "OReb"], ["defensive rebounding", "DReb"], ["steals", "Steals"], ["shot blocking", "Blocks"], ["overall defense", "Defense"], ["overall impact", "Impact"]];
function Report({ side, color }: { side: Side; color: string }) {
  const list = SKILLS.map(([name, k]) => ({ name, v: side.player.percentiles[k] })).filter((x): x is { name: string; v: number } => typeof x.v === "number").sort((x, y) => y.v - x.v), say = (l: typeof list) => l.map((x, i) => `${i ? (i === l.length - 1 ? " and " : ", ") : ""}${x.name} (${percentileText(x.v)})`).join("");
  if (list.length < 6) return null;
  const weak = list.slice(-2).reverse();
  return <p className="border-l-2 pl-4 text-sm leading-relaxed text-white/80" style={{ borderColor: color }}><strong className="text-white">{side.label}</strong> stands out in {say(list.slice(0, 3))}. {weak[0].v < 50 ? "Weakest areas" : "Even the lowest marks are above average"}: {say(weak)}.</p>;
}

function Overview({ sides, pool, onPick }: { sides: [Side, Side]; pool: NBAPlayer[]; onPick: (p: NBAPlayer) => void }) {
  const [A, B] = sides, alike = alikeShare(A.player, B.player, B.players), closest = mostAlike(A.player, pool.filter((p) => p.id !== B.player.id), 5), few = sides.filter((s) => !isRotation(s.player)), value = sides.map((s) => s.player.adv.bpm as Num), ahead = value[0] === null || value[1] === null || value[0] === value[1] ? null : value[0] > value[1] ? 0 : 1;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <Panel title="Profile" note="Percentiles: 99 beats 99% of the rotation players of that season. The dashed ring is an average one."><RadarOf sides={sides} axes={AXES.overview} />{few.length > 0 && <p className="mt-4 text-xs text-muted-foreground">{few.map((s) => s.label).join(" and ")}: few minutes so far, these marks can still change a lot.</p>}</Panel>
      <div className="space-y-6">
        <Panel title="In words" note="Written from the percentiles of each season."><div className="space-y-4">{sides.map((s, k) => <Report key={k} side={s} color={SERIES[k]} />)}{ahead !== null && <p className="text-sm text-white/80">By Box Plus/Minus, <strong className="text-white">{sides[ahead].label}</strong> has given more to the team: {fmt(value[ahead], 1, true)} points per 100 possessions against {fmt(value[1 - ahead], 1, true)}.</p>}</div></Panel>
        <Panel title="Playing style" note="It compares roles (where the shots come from, passing, rebounding, defensive plays), not quality.">
          {alike === null ? <p className="text-sm text-muted-foreground">Not enough data to compare their style.</p> : <><p className="flex items-baseline gap-3"><span className="font-mono text-4xl font-black text-white">{alike}%</span><span className="text-sm text-muted-foreground">of the players of {B.season} are less similar to {A.label} than {B.label} is{A.player.id === B.player.id ? " (the same player)" : ""}.</span></p><div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400" style={{ width: `${Math.max(1, alike)}%` }} /></div></>}
          {closest.length > 0 && <><h3 className="mb-2 mt-6 text-sm font-black text-white">Most like {surname(A.player)} in {A.season}</h3><ul className="flex flex-wrap gap-2">{closest.map((p) => <li key={p.id}><button type="button" onClick={() => onPick(p)} title={`Compare with ${p.name}`} className="flex items-center gap-2 rounded-full border border-white/10 py-1 pl-1 pr-3 text-sm font-bold text-white transition-colors hover:border-cyan-400/40 hover:bg-white/[0.05]"><PlayerFace player={p} className="h-7 w-7" />{p.name}</button></li>)}</ul></>}
        </Panel>
      </div>
    </div>
  );
}

const RadarOf = ({ sides, axes }: { sides: [Side, Side]; axes: [string, string][] }) => <RadarPlot axes={axes.map(([label, k]) => ({ label, values: sides.map((s) => s.player.percentiles[k] ?? null) }))} series={sides.map((s, i) => ({ name: s.label, color: SERIES[i] }))} max={400} />;

// ── Cifras ─────────────────────────────────────────────────────────────────────
const BOX: [string, (t: Record<string, number>) => number, boolean?, boolean?][] = [["Points", (t) => t.pts], ["Rebounds", (t) => t.orb + t.drb], ["Assists", (t) => t.ast], ["Steals", (t) => t.stl], ["Blocks", (t) => t.blk], ["Turnovers", (t) => t.tov, true], ["Fouls", (t) => t.pf, true], ["Offensive rebounds", (t) => t.orb], ["Defensive rebounds", (t) => t.drb], ["Field goals made", (t) => t.fgm], ["Field goals attempted", (t) => t.fga, false, true], ["Threes made", (t) => t.tpm], ["Threes attempted", (t) => t.tpa, false, true], ["Free throws made", (t) => t.ftm], ["Free throws attempted", (t) => t.fta]];
/** Cifras del acta por partido, por 36 minutos o por 75 posesiones. Las posesiones salen del ritmo de su equipo: así se puede comparar una época lenta con una rápida. */
const boxMetrics = (mode: Mode, teams: NBATeam[]) => { const pace = new Map(teams.map((t) => [t.abbreviation, t.pace])), mean = teams.reduce((s, t) => s + t.pace, 0) / teams.length, scale = (p: NBAPlayer) => (mode === "game" ? 1 / p.stats.gp : (mode === "36" ? 36 : 3600 / (pace.get(p.teamId) ?? mean)) / p.stats.min); return BOX.map(([label, get, low, neutral]) => ({ neutral: !!neutral, label, about: label, get: (p: NBAPlayer): Num => { const v = p.stats.min ? get(p.totals) * scale(p) : NaN; return Number.isFinite(v) ? v : null; }, decimals: 1, percent: false, signed: false, lowerIsBetter: !!low })); };

function Numbers({ sides, tab, mode }: { sides: [Side, Side]; tab: Exclude<TabId, "overview" | "shooting" | "clutch">; mode: Mode }) {
  const pools = sides.map((s) => ({ item: s.player, all: s.players })) as [{ item: NBAPlayer; all: NBAPlayer[] }, { item: NBAPlayer; all: NBAPlayer[] }];
  const [x, y] = sides.map((s) => boxMetrics(mode, s.teams));
  const rows = tab === "box" ? [...x.map((m, i) => versusRow<NBAPlayer>(m, [{ ...pools[0], get: m.get }, { ...pools[1], get: y[i].get }], m.neutral)), ...["fgPct", "threePct", "ftPct"].map((k) => versusRow(P[k], pools))] : METRICS[tab]!.map((k) => versusRow(P[k], pools, NEUTRAL.has(k)));
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Panel title="Percentiles" note="Against the rotation players of each season."><RadarOf sides={sides} axes={AXES[tab]} /></Panel>
      <Panel title={TABS.find((t) => t.id === tab)!.label} note={tab === "box" && mode === "75" ? "Per 75 possessions, at the pace of each one's team: about what a starter plays, in any era." : undefined}><VersusTable rows={rows} names={[sides[0].label, sides[1].label]} what="the rotation players of each season" /></Panel>
    </div>
  );
}

const CLUTCH: [string, string, Partial<Metric<NBAPlayer>>?, boolean?][] = [["Games with clutch time", "gp", { decimals: 0 }, true], ["Record in them", ""], ["Points", "pts", { decimals: 0 }], ["Points per game", "ppg"], ["True shooting", "ts", { percent: true }], ["Field goal %", "fgPct", { percent: true }], ["Shots taken", "fga", { decimals: 0 }, true], ["Free throws attempted", "fta", { decimals: 0 }], ["Assists per game", "apg"], ["Rebounds per game", "rpg"]];
function Clutch({ sides }: { sides: [Side, Side] }) {
  const [A, B] = sides, pools = sides.map((s) => ({ item: s.player, all: s.players.filter((p) => p.clutch) })) as [{ item: NBAPlayer; all: NBAPlayer[] }, { item: NBAPlayer; all: NBAPlayer[] }];
  if (!A.player.clutch || !B.player.clutch) return <EmptyState title="No clutch numbers for both"><p>They are recorded only for the season in progress, and only for players with minutes at the end of close games.</p></EmptyState>;
  const rows = CLUTCH.map(([label, k, o = {}, neutral]) => (k ? versusRow<NBAPlayer>({ label, about: label, get: (p) => (typeof p.clutch?.[k] === "number" ? p.clutch[k] : null), decimals: 1, percent: false, signed: false, lowerIsBetter: false, ...o }, pools, neutral) : { label, text: sides.map((s) => `${s.player.clutch!.wins}-${s.player.clutch!.losses}`) as [string, string], percentiles: [null, null] as [Num, Num], winner: null }));
  return <Panel title="Clutch" note="Last five minutes with the score within five points. Very few shots each: read it with care."><VersusTable rows={rows} names={[A.label, B.label]} what="players with clutch minutes" /></Panel>;
}

function Shooting({ sides, all }: { sides: [Side, Side]; all: [NBAPlayer[], NBAPlayer[]] }) {
  const now = currentSeason(), a = useShots("player", sides[0].player.id, sides[0].season === now), b = useShots("player", sides[1].player.id, sides[1].season === now), wait = [a, b].some((q, k) => sides[k].season === now && !q.data && !q.isError);
  if (wait) return <PageLoader label="Loading shots..." />;
  const [x, y] = sides.map((s, k) => ({ name: s.label, season: s.season, player: s.player, players: all[k], shots: [a, b][k].data?.shots }));
  return <div className="space-y-4">{(a.isError || b.isError) && <p className="text-sm text-amber-300">The shot locations could not be loaded; the zones below are still valid.</p>}<ShootingComparison shooters={[x, y]} zones={a.data?.league ?? b.data?.league} /></div>;
}
