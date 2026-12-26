import { ListOrdered, Ticket, Trophy } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader, Panel, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useLeague, useStandings } from "@/hooks/useNba";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime } from "@/lib/dates";
import { LOTTERY_DRAFTS, lotteryField, lotteryLimits, type LotteryEntry } from "@/lib/draftLottery";
import { currentSeason, fmt, getSeasonStatus, type NBATeam } from "@/services/sports/nbaService";

const VIEWS = [{ id: "picture", label: "Playoff picture", icon: Trophy }, { id: "table", label: "Standings", icon: ListOrdered }, { id: "lottery", label: "Draft lottery", icon: Ticket }] as const;
const GROUPS = [{ id: "conference", label: "Conference" }, { id: "division", label: "Division" }, { id: "league", label: "League" }] as const;
type View = (typeof VIEWS)[number]["id"];
type Group = (typeof GROUPS)[number]["id"];

const GREEN = "#34d399", AMBER = "#fbbf24";
/** Marcas de ESPN cuando un equipo asegura (o pierde) algo. */
const CLINCHED: Record<string, string> = { "*": "best record in the league", z: "best record in the conference", y: "division winner", x: "in the playoffs", xp: "in the playoffs through the play-in", pb: "at least in the play-in", e: "eliminated" };
const pct3 = (p: number) => p.toFixed(3).replace(/^0/, "");
/** Partidos de diferencia entre dos equipos. */
const gap = (above: any, below: any) => (above.wins - below.wins + below.losses - above.losses) / 2;
const games = (n: number) => (n === 0 ? "level" : `${n} game${n === 1 ? "" : "s"}`);

export default function NBAStandings() {
  const [params, setParams] = useSearchParams(), { data, isError } = useStandings(), { data: league } = useLeague(), { timeZone } = useSettings();
  const season = currentSeason(), draft = Number(season.slice(0, 4)) + 1, running = getSeasonStatus()?.fase === 2, set = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  const views = VIEWS.filter((v) => v.id !== "lottery" || (draft >= LOTTERY_DRAFTS.first && draft <= LOTTERY_DRAFTS.last)), view = (views.find((v) => v.id === params.get("view"))?.id ?? "picture") as View;
  if (isError || data?.rows.length === 0) return <EmptyState title="The standings could not be loaded" className="my-16"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (!data) return <PageLoader />;
  const { rows } = data, started = rows.some((r) => r.wins + r.losses > 0);
  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-12">
      <PageHeader kicker={`${season} regular season`} title="Standings" actions={<Tabs label="View" value={view} onChange={(v) => set("view", v === "picture" ? "" : v)} items={views} />}>
        {data.live ? `Live from ESPN, ${formatDateTime(data.updated, timeZone)}.` : `ESPN is not answering: this is the copy we saved on ${formatDateTime(data.updated, timeZone)}.`}
      </PageHeader>
      {!started ? <EmptyState title="No games played yet"><p>The standings start with the first game of the season.</p></EmptyState>
        : view === "picture" ? <Picture rows={rows} running={running} />
        : view === "table" ? <Tables rows={rows} teams={league?.teams} group={(GROUPS.find((g) => g.id === params.get("group"))?.id ?? "conference") as Group} onGroup={(g) => set("group", g === "conference" ? "" : g)} running={running} />
        : <Lottery rows={rows} draft={draft} running={running} />}
    </div>
  );
}

// ── Cuadro de playoffs ─────────────────────────────────────────────────────────
const TeamLine = ({ team, seed }: { team: any; seed: number }) => (
  <Link to={teamUrl(team.abbreviation)} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.04]">
    <span className="w-5 text-right font-mono text-sm font-black text-white/60">{seed}</span><TeamLogo team={team.abbreviation} />
    <span className="min-w-0 flex-1 truncate text-sm font-bold text-white group-hover:text-cyan-300" title={team.name}>{team.name.split(" ").pop()}</span><span className="font-mono text-sm text-muted-foreground">{team.wins}-{team.losses}</span>
  </Link>
);
const Slot = ({ label }: { label: string }) => <p className="flex items-center gap-3 px-4 py-2.5 text-sm text-muted-foreground"><span className="w-5 text-right font-mono font-black">?</span><span className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-white/25" />{label}</p>;
const Match = ({ children, title }: { children: React.ReactNode; title?: string }) => <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-black/30">{title && <p className="border-b border-white/[0.06] px-4 py-2 text-xs font-bold text-muted-foreground">{title}</p>}<div className="divide-y divide-white/[0.06]">{children}</div></div>;

function Picture({ rows, running }: { rows: any[]; running: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {["East", "West"].map((conference) => {
        const t = rows.filter((r) => r.conference === conference).sort((a, b) => a.rank - b.rank), line = (n: number) => <TeamLine team={t[n - 1]} seed={n} />;
        return (
          <Panel key={conference} title={`${conference}ern Conference`} note={running ? "If the season ended today" : "Final seeds"}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-4">
                <h3 className="text-sm font-black" style={{ color: GREEN }}>First round</h3>
                <Match>{line(1)}{running ? <Slot label="Last team out of the play-in" /> : line(8)}</Match>
                <Match>{line(4)}{line(5)}</Match><Match>{line(3)}{line(6)}</Match>
                <Match>{line(2)}{running ? <Slot label="Winner of 7 v 8" /> : line(7)}</Match>
              </div>
              <div className="space-y-4">
                {running && <>
                  <h3 className="text-sm font-black" style={{ color: AMBER }}>Play-in</h3>
                  <Match title="The winner is the 7th seed">{line(7)}{line(8)}</Match>
                  <Match title="The winner plays the loser of 7 v 8 for the 8th seed">{line(9)}{line(10)}</Match>
                  <h3 className="pt-1 text-sm font-black text-white">Cut lines</h3>
                  <dl className="space-y-2 text-sm">
                    {[[6, 7, "To skip the play-in"], [10, 11, "To reach the play-in"]].map(([a, b, label]) => { const above = t[Number(a) - 1], below = t[Number(b) - 1], g = gap(above, below); return (
                      <div key={label} className="flex items-baseline justify-between gap-4 border-b border-white/[0.06] pb-2 last:border-0"><dt className="text-muted-foreground">{label}</dt><dd className="text-right text-white/90"><strong className="text-white">{above.abbreviation}</strong> {g > 0 ? <>leads <strong className="text-white">{below.abbreviation}</strong> by {games(g)}</> : <>is level with <strong className="text-white">{below.abbreviation}</strong></>}</dd></div>
                    ); })}
                  </dl>
                </>}
              </div>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

// ── Tablas ─────────────────────────────────────────────────────────────────────
const HEAD: [label: string, about: string][] = [
  ["W-L", "Wins and losses"], ["PCT", "Share of games won"], ["GB", "Games behind the leader"], ["Home", "Home record"], ["Road", "Road record"], ["Conf", "Record against its own conference"], ["Div", "Record against its own division"], ["L10", "Last ten games"], ["Streak", "Current streak"],
  ["PTS", "Points scored per game"], ["OPP", "Points allowed per game"], ["Diff", "Point difference per game"], ["Deserved", "Record that matches the points scored and allowed so far (Pythagorean expectation, exponent 13.91). A better real record usually means luck in close games"], ["Adj net", "Point difference per 100 possessions, corrected for the opponents faced and home court"],
];

function Tables({ rows, teams, group, onGroup, running }: { rows: any[]; teams?: NBATeam[]; group: Group; onGroup: (g: Group) => void; running: boolean }) {
  const strength = new Map((teams ?? []).map((t) => [t.abbreviation, t.adjNet as number])), best = (a: any, b: any) => b.winPct - a.winPct || b.ppg - b.oppPpg - (a.ppg - a.oppPpg);
  const lists: [string, any[]][] = group === "league" ? [["All 30 teams", [...rows].sort(best)]]
    : group === "division" ? [...new Set(rows.map((r) => r.division as string))].sort().map((d): [string, any[]] => [`${d} Division`, rows.filter((r) => r.division === d).sort((a, b) => best(a, b) || a.rank - b.rank)])
    : ["East", "West"].map((c): [string, any[]] => [`${c}ern Conference`, rows.filter((r) => r.conference === c).sort((a, b) => a.rank - b.rank)]);
  const marks = [...new Set(rows.map((r) => r.clincher).filter((m) => CLINCHED[m]))];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs small label="Group by" value={group} onChange={(g) => onGroup(g)} items={[...GROUPS]} />
        {group === "conference" && running && <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className="h-3 w-1 rounded" style={{ backgroundColor: GREEN }} />Playoffs (1–6)</span><span className="flex items-center gap-2"><span className="h-3 w-1 rounded" style={{ backgroundColor: AMBER }} />Play-in (7–10)</span></p>}
      </div>
      <div className={group === "division" ? "grid grid-cols-1 gap-6 2xl:grid-cols-2" : "space-y-6"}>
        {lists.map(([title, list]) => (
          <section key={title} className="overflow-hidden rounded-[2rem] border border-white/[0.06] bg-[#050914]/80">
            <h2 className="px-5 pb-3 pt-5 text-lg font-black tracking-tight text-white">{title}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-sm">
                <thead className="border-y border-white/10 text-xs text-muted-foreground"><tr><th scope="col" className="sticky left-0 z-10 bg-[#070c18] px-4 py-2.5 text-left font-bold">Team</th>{HEAD.map(([h, about]) => <th key={h} scope="col" title={about} className="px-2.5 py-2.5 text-right font-bold">{h}</th>)}</tr></thead>
                <tbody>{list.map((r, i) => {
                  const played = r.wins + r.losses, diff = r.ppg - r.oppPpg, expected = Math.round(played / (1 + (r.oppPpg / r.ppg) ** 13.91)), adj = strength.get(r.abbreviation), edge = group === "conference" && running ? (i < 6 ? GREEN : i < 10 ? AMBER : "transparent") : "transparent", cell = "px-2.5 text-right font-mono text-white/85";
                  return (
                    <tr key={r.id} className={`border-b last:border-0 hover:bg-white/[0.03] ${group === "conference" && (i === 5 || i === 9) ? "border-white/20" : "border-white/[0.04]"}`}>
                      <th scope="row" className="sticky left-0 z-10 bg-[#070c18] p-0 text-left" style={{ boxShadow: `inset 3px 0 0 ${edge}` }}>
                        <Link to={teamUrl(r.abbreviation)} className="flex items-center gap-3 whitespace-nowrap py-2.5 pl-4 pr-3 font-bold text-white hover:text-cyan-300"><span className="w-5 text-right font-mono text-xs text-white/60">{i + 1}</span><TeamLogo team={r.abbreviation} className="h-6 w-6" /><span className="hidden sm:inline">{r.name}</span><span className="sm:hidden">{r.abbreviation}</span>{CLINCHED[r.clincher] && <span title={CLINCHED[r.clincher]} className="font-mono text-xs text-muted-foreground">{r.clincher}</span>}</Link>
                      </th>
                      <td className="px-2.5 text-right font-mono font-black text-white">{r.wins}-{r.losses}</td><td className={cell}>{pct3(r.winPct)}</td><td className={cell}>{gap(list[0], r) || "—"}</td>
                      {[r.home, r.road, r.confRecord, r.divRecord, r.l10].map((v, k) => <td key={k} className={cell}>{v ?? "—"}</td>)}
                      <td className="px-2.5 text-right font-mono font-bold" style={{ color: /^W/.test(r.streak ?? "") ? GREEN : /^L/.test(r.streak ?? "") ? "#fb7185" : undefined }}>{r.streak ?? "—"}</td>
                      <td className={cell}>{fmt(r.ppg)}</td><td className={cell}>{fmt(r.oppPpg)}</td><td className="px-2.5 text-right font-mono font-bold text-white">{fmt(diff, 1, true)}</td>
                      <td className={cell}>{expected}-{played - expected}</td><td className="px-2.5 pr-5 text-right font-mono text-white/85">{fmt(adj, 1, true)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
      {marks.length > 0 && <p className="text-xs text-muted-foreground">{marks.map((m) => `${m}: ${CLINCHED[m]}`).join(" · ")}</p>}
      <p className="max-w-4xl text-xs text-muted-foreground"><strong className="text-white/80">Deserved</strong> is the record that matches the points a team has scored and allowed: a real record well above it usually means luck in close games. <strong className="text-white/80">Adj net</strong> is the point difference per 100 possessions once the opponents and home court are taken into account; it is the best single guess of how good a team really is.</p>
    </div>
  );
}

// ── Lotería del draft ──────────────────────────────────────────────────────────
const KINDS: Record<LotteryEntry["kind"], string> = { relegated: "Three worst records", out: "Out of the play-in", "play-in": "9th and 10th seeds", loser: "Loser of 7 v 8" };
const percent = (p: number) => `${(100 * p).toFixed(1)}%`;

function Lottery({ rows, draft, running }: { rows: any[]; draft: number; running: boolean }) {
  if (!running) return <EmptyState title="The regular season is over"><p>The odds are shown while the race is on. The play-in games have already changed the seeds they depend on.</p></EmptyState>;
  const field = lotteryField(rows, draft), limits = lotteryLimits(draft), top = Math.max(...field.map((e) => e.topFive)), name = (abbr: string) => rows.find((r) => r.abbreviation === abbr)?.name.split(" ").pop();
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Panel title={`${draft} draft lottery`} note="Odds if the season ended today">
        <div className="-mx-5 overflow-x-auto md:-mx-7">
          <table className="w-full text-sm sm:min-w-[560px]">
            <thead className="border-y border-white/10 text-xs text-muted-foreground"><tr><th scope="col" className="py-2.5 pl-5 pr-2 text-left font-bold md:pl-7">Team</th><th scope="col" className="hidden px-3 text-right font-bold sm:table-cell">W-L</th><th scope="col" className="px-2 text-left font-bold sm:px-3">Balls</th><th scope="col" className="px-2 text-right font-bold sm:px-3">No. 1<span className="hidden sm:inline"> pick</span></th><th scope="col" className="px-2 text-right font-bold sm:px-3">Top 5</th><th scope="col" className="pl-2 pr-5 text-right font-bold sm:pl-3 md:pr-7">Can pick</th></tr></thead>
            {(Object.keys(KINDS) as LotteryEntry["kind"][]).map((kind) => (
              <tbody key={kind}>
                <tr><th scope="colgroup" colSpan={6} className="bg-white/[0.03] py-2 pl-5 text-left text-xs font-bold text-white/80 md:pl-7">{KINDS[kind]}</th></tr>
                {field.filter((e) => e.kind === kind).map((e) => (
                  <tr key={e.teams.map((t) => t.abbreviation).join()} className="border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]">
                    <td className="py-2.5 pl-5 pr-2 md:pl-7"><span className="flex items-center gap-1.5 sm:gap-3">{e.teams.map((t, i) => <span key={t.abbreviation} className="flex items-center gap-1.5 sm:gap-2">{i > 0 && <span className="text-xs text-muted-foreground">or</span>}<Link to={teamUrl(t.abbreviation)} className="flex items-center gap-2 font-bold text-white hover:text-cyan-300"><TeamLogo team={t.abbreviation} className={`h-6 w-6 ${e.teams.length > 1 ? "hidden sm:block" : ""}`} />{e.teams.length > 1 ? t.abbreviation : <><span className="hidden sm:inline">{(t as any).name}</span><span className="sm:hidden">{t.abbreviation}</span></>}</Link></span>)}</span></td>
                    <td className="hidden px-3 text-right font-mono text-white/85 sm:table-cell">{e.teams.length > 1 ? "—" : `${e.teams[0].wins}-${e.teams[0].losses}`}</td>
                    <td className="px-2 sm:px-3"><span className="flex gap-1" role="img" aria-label={`${e.balls} balls`}>{Array.from({ length: e.balls }, (_, i) => <span key={i} className="h-3 w-3 rounded-full bg-amber-400" />)}</span></td>
                    <td className="px-2 text-right font-mono font-black text-white sm:px-3">{percent(e.first)}</td>
                    <td className="px-2 sm:px-3"><span className="flex items-center justify-end gap-2"><span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08] sm:block"><span className="block h-full rounded-full bg-cyan-400" style={{ width: `${(100 * e.topFive) / top}%` }} /></span><span className="w-12 text-right font-mono text-white/85">{percent(e.topFive)}</span></span></td>
                    <td className="pl-2 pr-5 text-right font-mono text-white/85 sm:pl-3 md:pr-7">{e.best}–{e.worst}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Panel>
      <Panel title="How it works">
        <div className="space-y-4 text-sm leading-relaxed text-white/80">
          <p>The rules are new for {LOTTERY_DRAFTS.first}. The owners approved them in May 2026, for three drafts, so that losing on purpose stops paying off: the three worst teams now get <strong className="text-white">fewer</strong> balls than the seven above them.</p>
          <ul className="list-disc space-y-1.5 pl-5 marker:text-white/40"><li>16 teams share 37 balls, and all of the first 16 picks are drawn.</li><li>The three worst teams cannot pick later than 12th. Anyone else can fall to 16th.</li><li>A team cannot get the No. 1 pick two years in a row, or a top-five pick three years in a row.</li></ul>
          {limits ? <p>{limits.noFirst.map((t) => `The ${name(t)} had the No. 1 pick in ${draft - 1}, so theirs can be 2nd at best.`).join(" ")} {limits.noTopFive.map((t) => `The ${name(t)} picked in the top five in ${draft - 2} and ${draft - 1}, so theirs can be 6th at best.`).join(" ")} Their balls do not count for the No. 1 pick, so everyone else's odds rise a little above the standard 8.1%, 5.4% and 2.7% for three, two and one balls.</p> : <p>Those two limits depend on the last two drafts and are not applied here yet for {draft}.</p>}
          <p className="text-muted-foreground">Each row is the team's own pick. Some of those picks have been traded and will be used by another team. Teams level on record are ordered by point difference here; the league has its own tie-break.</p>
          <p className="text-muted-foreground">We work the odds out from the number of balls. <a href="https://www.hoopsrumors.com/2026/05/nbas-board-of-governors-approves-3-2-1-lottery-reform-plan.html" target="_blank" rel="noreferrer" className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300">Rules explained at Hoops Rumors</a></p>
        </div>
      </Panel>
    </div>
  );
}
