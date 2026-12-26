import { useMemo, useState } from "react";
import { ArrowLeftRight, BarChart3, Crosshair, Fingerprint, Flame, Shapes, ShieldAlert, Target, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { RadarPlot, SERIES } from "@/components/nba/charts";
import { DataError, PageHeader, Panel, place, ProfileTag, RatingHex, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { versusRow, VersusTable } from "@/components/nba/versus";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { MAPS, type MapView } from "@/components/ShootingComparison";
import { HeatScale, ShotMap } from "@/components/ShotChart";
import { ZoneOwners, type Owner } from "@/components/ZoneOwners";
import { useCalendar, useLeague, useShots } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatDay } from "@/lib/dates";
import { availableSeasons, currentSeason, nbaDay, nbaService, rankTeams, showMetric, TEAM_METRICS as T, teamProfile, type Metric, type NBATeam, type Num } from "@/services/sports/nbaService";

type TabId = "overview" | "traditional" | "offense" | "defense" | "style" | "clutch" | "shots";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [{ id: "overview", label: "Overview", icon: Fingerprint }, { id: "traditional", label: "Box score", icon: BarChart3 }, { id: "offense", label: "Offense", icon: Flame }, { id: "defense", label: "Defense", icon: ShieldAlert }, { id: "style", label: "Style", icon: Shapes }, { id: "clutch", label: "Clutch", icon: Crosshair }, { id: "shots", label: "Shot maps", icon: Target }];

type M = Pick<Metric<NBATeam>, "label" | "about" | "get" | "decimals" | "percent" | "signed" | "lowerIsBetter"> & { neutral?: boolean };
/** Métrica que no está en el catálogo general: rótulo, ruta del dato y opciones. */
const own = (label: string, path: string, o: Partial<M> = {}): M => ({ label, about: label, get: (t) => { let v: any = t; for (const k of path.split(".")) v = v?.[k]; return typeof v === "number" && Number.isFinite(v) ? v : null; }, decimals: 1, percent: false, signed: false, lowerIsBetter: false, ...o });
const LOW = { lowerIsBetter: true }, PCT = { percent: true }, STYLE = { percent: true, neutral: true };
const ROWS: Record<Exclude<TabId, "overview" | "shots">, M[]> = {
  traditional: [T.ppg, own("Field goals made", "fgm"), own("Field goals attempted", "fga", { neutral: true }), T.fgPct, own("Threes made", "fg3m"), own("Threes attempted", "fg3a", { neutral: true }), T.threePct, own("Free throws made", "ftm"), own("Free throws attempted", "fta"), T.ftPct, own("Rebounds", "reb"), own("Offensive rebounds", "oreb"), own("Defensive rebounds", "dreb"), T.apg, own("Turnovers", "tov", LOW), T.spg, T.bpg, own("Fouls", "pf", LOW), own("Point difference", "plusMinus", { signed: true })],
  offense: [T.offRtg, T.ppg, T.tsPct, T.efgPct, T.threePct, T.ftaRate, T.orebPct, T.tovPct, T.astTo, T.ptsPaint, T.ptsFb, T.pts2ndChance, T.ptsOffTov],
  defense: [T.defRtg, T.oppPpg, T.oppEfgPct, own("Opponent two-point %", "opp.opp2ptPct", { ...PCT, ...LOW }), T.opp3ptPct, T.oppTov, own("Opponent free throw rate", "opp.oppFtaRate", LOW), T.drebPct, T.oppPtsPaint, own("Fast-break points allowed", "opp.oppPtsFb", LOW), own("Second-chance points allowed", "opp.oppPts2ndChance", LOW), T.spg, T.bpg],
  style: [{ ...T.pace, neutral: true }, own("Points from twos", "pctPts2pt", STYLE), own("Points from threes", "pctPts3pt", STYLE), own("Points from free throws", "pctPtsFt", STYLE), own("Points in the paint", "pctPtsPitp", STYLE), own("Points off turnovers", "pctPtsOffTov", STYLE), own("Baskets with an assist", "pctFgmAst", STYLE), own("Assisted twos", "pct2fgmAst", STYLE), own("Assisted threes", "pct3fgmAst", STYLE)],
  clutch: [own("Games with clutch time", "clutch.gp", { decimals: 0, neutral: true }), own("Clutch win %", "clutch.winPct", PCT), own("Clutch offensive rating", "clutch.offRtg"), own("Clutch defensive rating", "clutch.defRtg", LOW), own("Clutch net rating", "clutch.netRtg", { signed: true })],
};
const NOTES: Partial<Record<TabId, string>> = { style: "How each team plays. None of these is better or worse, so nobody wins the row.", clutch: "Last five minutes with the score within five points. Very few minutes: a handful of plays changes these numbers.", traditional: "Per game." };
const AXES: [string, string, string][] = [["Offense", "Offense", "offRtg"], ["Efficiency", "Efficiency", "tsPct"], ["Ball security", "TurnoverAvoidance", "tovPct"], ["Rebounding", "Rebounding", "rebPct"], ["Defense", "Defense", "defRtg"], ["Pace", "Pace", "pace"]];

interface Side { team: NBATeam; teams: NBATeam[]; season: string; label: string }
const select = "w-full min-w-0 cursor-pointer rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400/50";

export default function NBACompareTeams() {
  const [params, setParams] = useSearchParams(), seasons = availableSeasons(), now = currentSeason(), pick = (k: string) => (seasons.includes(params.get(k) ?? "") ? params.get(k)! : now), s1 = pick("s1"), s2 = pick("s2");
  const { data: a, isError: e1 } = useLeague(s1), { data: b, isError: e2 } = useLeague(s2);
  /** Una franquicia conserva su identificador aunque cambie de ciudad o de siglas. */
  const idOf = (k: string) => nbaService.currentTeam((params.get(k) ?? "").toUpperCase())?.id;
  // Sin elegir, los dos mejores equipos de la temporada.
  const best = useMemo(() => rankTeams(a?.teams ?? [], T.adjNet).map((r) => r.item.id), [a]), id1 = idOf("t1") ?? best.find((x) => x !== idOf("t2")) ?? "", id2 = idOf("t2") ?? best.find((x) => x !== id1) ?? "";
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "overview", abbr = (id: string) => nbaService.currentTeam(id)?.abbr ?? "";
  const set = (changes: Record<string, string>) => setParams((p) => { p.set("t1", abbr(id1)); p.set("t2", abbr(id2)); for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  if (e1 || e2) return <DataError season={e1 ? s1 : s2} />;
  if (!a || !b) return <PageLoader />;
  const side = (d: NonNullable<typeof a>, id: string, season: string): Side | null => { const team = d.teams.find((t) => t.id === id); return team ? { team, teams: d.teams, season, label: s1 === s2 && id1 !== id2 ? team.abbreviation : `${team.abbreviation} ’${season.slice(5)}` } : null; };
  const A = side(a, id1, s1), B = side(b, id2, s2), sides = A && B ? ([A, B] as [Side, Side]) : null;
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader kicker="Head to head" title="Compare" accent="teams">Any two teams, from any two seasons since {seasons[seasons.length - 1]}.</PageHeader>
      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
        <TeamCard id={id1} side={A} season={s1} teams={a.teams} color={SERIES[0]} onPick={(id) => set({ t1: abbr(id) })} onSeason={(s) => set({ s1: s === now ? "" : s })} />
        <button type="button" aria-label="Swap the teams" onClick={() => set({ t1: abbr(id2), t2: abbr(id1), s1: s2 === now ? "" : s2, s2: s1 === now ? "" : s1 })} className="mx-auto flex h-11 w-11 items-center justify-center self-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/[0.08]"><ArrowLeftRight className="h-4 w-4" /></button>
        <TeamCard id={id2} side={B} season={s2} teams={b.teams} color={SERIES[1]} onPick={(id) => set({ t2: abbr(id) })} onSeason={(s) => set({ s2: s === now ? "" : s })} />
      </div>
      {!sides ? <EmptyState title="One of them did not play that season"><p>Choose another season or another team above.</p></EmptyState> : <>
        <Tabs label="What to compare" items={TABS} value={tab} onChange={(t) => set({ tab: t === "overview" ? "" : t })} />
        {tab === "overview" ? <Overview sides={sides} /> : tab === "shots" ? <ShotMaps sides={sides} /> : <Numbers sides={sides} tab={tab} />}
      </>}
    </div>
  );
}

interface CardProps { id: string; side: Side | null; season: string; teams: NBATeam[]; color: string; onPick: (id: string) => void; onSeason: (s: string) => void }
function TeamCard({ id, side, season, teams, color, onPick, onSeason }: CardProps) {
  const t = side?.team, club = nbaService.currentTeam(id), list = [...teams].sort((x, y) => x.name.localeCompare(y.name));
  return (
    <section className="flex flex-col gap-4 rounded-[2rem] border bg-[#050914]/80 p-5 md:p-6" style={{ borderColor: `${color}55` }}>
      <div className="flex flex-col gap-3 sm:flex-row"><label className="min-w-0 flex-1"><span className="sr-only">Team</span><select value={id} onChange={(e) => onPick(e.target.value)} className={select}>{!t && <option value={id}>{club?.name}</option>}{list.map((x) => <option key={x.id} value={x.id} className="bg-[#030712]">{x.name}</option>)}</select></label><SeasonSelect value={season} onChange={onSeason} /></div>
      <div className="flex items-center gap-4"><TeamLogo team={t?.abbreviation ?? club?.abbr ?? ""} className="h-20 w-20" />
        <div className="min-w-0 flex-1"><h2 className="text-xl font-black leading-tight text-white">{t ? <Link to={teamUrl(t.abbreviation, season)} className="hover:text-cyan-300">{t.name}</Link> : club?.name}</h2>{t && <p className="mt-1 text-sm text-muted-foreground">{t.wins}-{t.losses} · {t.conference}</p>}{t && <div className="mt-2"><ProfileTag profile={teamProfile(t, teams)} /></div>}</div>
        {t && <RatingHex rating={t.rating} size={60} />}</div>
      {t ? <dl className="mt-auto grid grid-cols-4 gap-2 text-center">{(["offRtg", "defRtg", "netRtg", "pace"] as const).map((k) => <div key={k} title={T[k].about}><dt className="text-[11px] text-muted-foreground">{T[k].short}</dt><dd className="font-mono text-base font-black text-white">{showMetric(T[k], T[k].get(t))}</dd></div>)}</dl> : <p className="text-sm text-muted-foreground">It did not play in {season}.</p>}
    </section>
  );
}

const Radar = ({ sides }: { sides: [Side, Side] }) => <RadarPlot axes={AXES.map(([label, key, m]) => ({ label, values: sides.map((s) => s.team.percentiles[key] ?? null), text: sides.map((s) => `${showMetric(T[m], T[m].get(s.team))} ${T[m].short}`) }))} series={sides.map((s, i) => ({ name: s.label, color: SERIES[i] }))} max={400} />;

// ── Resumen ────────────────────────────────────────────────────────────────────
const SKILLS: [string, string][] = [["offRtg", "offense"], ["defRtg", "defense"], ["tsPct", "shooting efficiency"], ["threePct", "three-point shooting"], ["ftaRate", "getting to the line"], ["astTo", "taking care of the ball"], ["orebPct", "offensive rebounding"], ["drebPct", "defensive rebounding"], ["oppEfgPct", "contesting shots"], ["oppTov", "forcing turnovers"], ["ptsPaint", "scoring in the paint"], ["ptsFb", "running the break"]];
function Report({ side: s, color }: { side: Side; color: string }) {
  const list = SKILLS.map(([k, name]) => ({ name, rank: rankTeams(s.teams, T[k]).findIndex((r) => r.item.id === s.team.id) + 1 })).filter((x) => x.rank > 0).sort((x, y) => x.rank - y.rank), say = (l: typeof list) => l.map((x, i) => `${i ? (i === l.length - 1 ? " and " : ", ") : ""}${x.name} (${place(x.rank)})`).join("");
  // Solo se llama punto débil a lo que está en la mitad de abajo de la liga.
  const strong = list.filter((x) => x.rank <= s.teams.length / 2).slice(0, 3), weak = list.filter((x) => x.rank > s.teams.length / 2).slice(-3).reverse(), last = list[list.length - 1];
  return <p className="border-l-2 pl-4 text-sm leading-relaxed text-white/80" style={{ borderColor: color }}><strong className="text-white">{s.label}</strong>, among the {s.teams.length} teams of its season: {strong.length ? <>strong in {say(strong)}</> : "in the bottom half in every area"}{strong.length > 0 && (weak.length ? <>; weak in {say(weak)}</> : last && <>; its lowest rank is {say([last])}</>)}.</p>;
}

function Overview({ sides }: { sides: [Side, Side] }) {
  const [A, B] = sides, now = currentSeason(), net = sides.map((s) => s.team.adjNet as Num), ahead = net[0] === null || net[1] === null || net[0] === net[1] ? null : net[0] > net[1] ? 0 : 1;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <Panel title="Profile" note="Percentiles among the teams of each season. The dashed ring is an average team."><Radar sides={sides} /></Panel>
      <div className="space-y-6">
        <Panel title="In words" note="Written from each team's league ranks."><div className="space-y-4">{sides.map((s, k) => <Report key={k} side={s} color={SERIES[k]} />)}{ahead !== null && <p className="text-sm text-white/80">With the schedule taken into account, <strong className="text-white">{sides[ahead].label}</strong> is the stronger team{A.season === B.season ? "" : " relative to its own season"}: {showMetric(T.adjNet, net[ahead])} points per 100 possessions against {showMetric(T.adjNet, net[1 - ahead])}.</p>}</div></Panel>
        {A.season === now && B.season === now && A.team.id !== B.team.id && <Series sides={sides} />}
      </div>
    </div>
  );
}

function Series({ sides: [A, B] }: { sides: [Side, Side] }) {
  const { data } = useCalendar(), { settings } = useSettings(), x = A.team.abbreviation, y = B.team.abbreviation, games = (data ?? []).filter((g) => (g.local === x && g.visitante === y) || (g.local === y && g.visitante === x));
  if (!data) return null;
  return <Panel title="Between them this season">{games.length ? <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">{games.map((g) => { const done = g.estado === "final" && !settings.hideResults; return <li key={g.id}><Link to={`/nba/games/${g.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] px-3 py-2.5 text-sm text-white/85 transition-colors hover:bg-white/[0.05]"><span className="text-muted-foreground">{formatDay(nbaDay(g.inicio))}</span><span>{g.visitante} {done && <strong className="font-mono text-white">{g.ptsV}</strong>} @ {g.local} {done && <strong className="font-mono text-white">{g.ptsL}</strong>}</span></Link></li>; })}</ul> : <p className="text-sm text-muted-foreground">They do not meet in the regular season.</p>}</Panel>;
}

// ── Cifras y mapas ─────────────────────────────────────────────────────────────
function Numbers({ sides, tab }: { sides: [Side, Side]; tab: Exclude<TabId, "overview" | "shots"> }) {
  const pools = sides.map((s) => ({ item: s.team, all: s.teams })) as [{ item: NBATeam; all: NBATeam[] }, { item: NBATeam; all: NBATeam[] }], rows = ROWS[tab].map((m) => versusRow<NBATeam>(m, pools, m.neutral));
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Panel title="Profile" note="Percentiles among the teams of each season."><Radar sides={sides} /></Panel>
      <Panel title={TABS.find((t) => t.id === tab)!.label} note={NOTES[tab]}>{rows.some(Boolean) ? <VersusTable rows={rows} names={[sides[0].label, sides[1].label]} what="the teams of each season" /> : <p className="py-6 text-center text-sm text-muted-foreground">{tab === "clutch" ? "Clutch numbers are only recorded for the season in progress." : "Not recorded in these seasons."}</p>}</Panel>
    </div>
  );
}

function ShotMaps({ sides }: { sides: [Side, Side] }) {
  const [kind, setKind] = useState<"team" | "opponents">("team"), now = currentSeason(), a = useShots(kind, sides[0].team.abbreviation, sides[0].season === now), b = useShots(kind, sides[1].team.abbreviation, sides[1].season === now), loads = [a, b], [view, setView] = useState<MapView>("owners"), both = a.data && b.data && sides[0].team.id !== sides[1].team.id, defense = kind === "opponents";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><Tabs small label="Whose shots" value={kind} onChange={(k) => setKind(k)} items={[{ id: "team", label: "Their shots" }, { id: "opponents", label: "Shots allowed" }]} />{both && <Tabs small label="Shot map" value={view} onChange={(v) => setView(v)} items={MAPS} />}{!(both && view === "owners") && <HeatScale />}</div>
      {both && view === "owners" ? <Panel title={defense ? "Who defends each zone better" : "Who owns each zone"}><ZoneOwners defense={defense} owners={sides.map((s, k) => ({ name: s.team.name, short: s.team.abbreviation, image: nbaService.getTeamLogoUrl(s.team.abbreviation), logo: true, color: SERIES[k], shots: loads[k].data!.shots })) as [Owner, Owner]} /></Panel>
      : <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">{sides.map((s, k) => { const q = loads[k]; return (
        <Panel key={k} title={<span className="flex items-center gap-2.5"><span className="h-3 w-3 rounded-sm" style={{ backgroundColor: SERIES[k] }} />{s.team.name}</span>} note={s.season === now ? (kind === "team" ? "What the team makes from each zone." : "What rivals make against its defense: green means it allows less than the league.") : undefined}>
          {s.season !== now ? <p className="py-16 text-center text-sm text-muted-foreground">Shot locations are only available for {now}.</p> : q.isError ? <EmptyState title="The shots could not be loaded"><RetryButton /></EmptyState> : q.data ? <ShotMap shots={q.data.shots} league={q.data.league} defense={defense} /> : <p className="py-16 text-center text-sm text-muted-foreground">Loading shots...</p>}
        </Panel>
      ); })}</div>}
    </div>
  );
}
