/** Futuro de un jugador: proyección a cinco años, una carrera posible cada vez y los jugadores en los que se basa. */
import { useEffect, useMemo, useState } from "react";
import { Dices, Star, Telescope } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { useCurves, useFuture, useLeague, useRecords } from "@/hooks/useNba";
import { currentSeason, DEV_STATS, developmentOf, FIRST_PROJECTION, fmt, likely, nbaService, type Development, type DevStat, type DevStatInfo, type FutureFile, type Num, type PossibleCareer, type Surprise } from "@/services/sports/nbaService";
import { SERIES, TrendLines } from "./charts";
import { Panel, PlayerFace, playerUrl, Tabs } from "./common";

const REAL = "#f8fafc", OURS = SERIES[0], ONE = SERIES[1];
const show = (s: DevStatInfo, v: Num | undefined) => (v === null || v === undefined ? "—" : `${fmt(v, s.decimals, s.signed)}${s.percent ? "%" : ""}`);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function FutureTab({ id, name, season }: { id: string; name: string; season: string }) {
  const { data: curves, isError } = useCurves(), { data: now } = useLeague(), { data: future } = useFuture(), [stat, setStat] = useState<DevStat>("bpm"), [career, setCareer] = useState<PossibleCareer | null>(null), past = season !== currentSeason();
  const d = useMemo(() => (curves && now ? developmentOf(curves, id, season, now) : undefined), [curves, now, id, season]), info = DEV_STATS.find((s) => s.id === stat)!;
  useEffect(() => setCareer(null), [id, season]);
  if (isError) return <EmptyState title="The projection could not be loaded"><p>Check your connection and try again.</p><RetryButton /></EmptyState>;
  if (d === undefined) return <PageLoader label="Looking for similar players..." />;
  if (!d) return <EmptyState icon={Telescope} title={past && season < FIRST_PROJECTION ? "Too early to look ahead" : "Not enough minutes to look ahead"}><p>{past && season < FIRST_PROJECTION ? `Our data starts in 1996-97, so projections are possible from ${FIRST_PROJECTION} on. Choose a later season above.` : `A projection needs the pace of 300 minutes over a full season${past ? "" : ", this year or last"}.`}</p></EmptyState>;
  const last = d.seasons.at(-1)!, best = d.seasons.reduce((a, s) => ((s.ranges.bpm?.[0] ?? -99) > (a.ranges.bpm?.[0] ?? -99) ? s : a)), rising = (best.ranges.bpm?.[0] ?? -99) > d.now.bpm + 0.15;
  return (
    <div className="space-y-6">
      <Panel title={past ? `What could be expected after ${season}` : `The next ${d.seasons.length === 5 ? "five" : "four"} seasons`}
        note={<>{past ? <>Worked out only with what was known at the end of {season}. The white line is what really happened.</> : <>Based on what came next for the players since 1996-97 who looked most like {name} at {d.age}: same level, role, style and path. The line is their average and the band holds 8 out of 10.</>}
          {d.fallback && <span className="mt-2 block text-amber-300">{name} has hardly played this season, so the projection starts from {d.from}. It knows nothing about injuries.</span>}
          {d.unique && <span className="mt-2 block text-amber-300">Hardly anyone has ever looked like this, so take it with extra care: even the closest matches are not that close.</span>}</>}>
        <dl className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">{([
          [`All-Star at least once, ${d.seasons[0].season} to ${last.season}`, likely(d.everAllStar)], [`In a rotation in ${last.season}`, likely(last.stays)],
          ["Best season expected", rising ? `${best.season} · age ${best.age}` : past ? "That same one" : "Right now"],
        ] as [string, string][]).map(([k, v]) => <div key={k} className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.06] px-4 py-3 sm:block"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="shrink-0 font-mono text-lg font-black text-white sm:mt-1">{v}</dd></div>)}</dl>
        <Tabs small label="Statistic" value={stat} onChange={(k) => setStat(k)} items={DEV_STATS.map((s) => ({ id: s.id, label: s.label }))} />
        <p className="mb-4 mt-3 text-xs text-muted-foreground">{info.about}</p>
        <Curve d={d} info={info} past={past} career={career} />
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => setCareer(d.play())} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"><Dices className="h-4 w-4" aria-hidden />{career ? "Play another career" : "Play one career"}</button>
          <p aria-live="polite" className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{career ? <Story career={career} seasons={d.seasons.map((s) => s.season)} /> : "Picks one of the similar players at random and gives this one the same ups and downs."}</p>
        </div>
        <FutureTable d={d} info={info} past={past} />
      </Panel>
      <Based d={d} name={name} />
      {future && <Trust exam={future.exam} info={info} past={past} />}
    </div>
  );
}

const Story = ({ career: c, seasons }: { career: PossibleCareer; seasons: string[] }) => { const stars = c.seasons.filter((s) => s?.allStar).length, out = c.seasons.findIndex((s) => !s), back = c.seasons.slice(out).some(Boolean); return (
  <>This time, what came next for <strong className="text-white">{c.like.name}</strong> after {c.like.season}, at {c.like.age}. {stars ? `All-Star in ${stars} of the ${seasons.length} seasons.` : "No All-Star seasons."}{out >= 0 && ` Out of the rotation ${back ? "in" : "from"} ${seasons[out]}${back ? "" : " on"}.`}</>
); };

/** Temporadas jugadas, media esperada con su rango y, si se ha pedido, una carrera posible. */
function Curve({ d, info, past, career }: { d: Development; info: DevStatInfo; past: boolean; career: PossibleCareer | null }) {
  const { data: records } = useRecords(), k = info.id, before = d.history.length - 1, gap = d.history.slice(0, -1).map((): Num => null), range = d.seasons.map((s) => s.ranges[k]), real = d.history.map((h) => h.values?.[k] ?? null);
  const low = [...gap, d.now[k], ...range.map((r) => r?.[1] ?? null)], high = [...gap, d.now[k], ...range.map((r) => r?.[2] ?? null)], drawn = [...real, ...low, ...high].filter((v): v is number => v !== null), levels = k === "bpm" ? records?.niveles.bpm : undefined;
  const reference = k !== "bpm" ? undefined : [{ value: 0, label: "average player" }, ...(levels ? [{ value: levels.allStar, label: "typical All-Star" }, { value: levels.mvp, label: "typical MVP" }] : [])].filter((r) => r.value > Math.min(...drawn) - 0.5 && r.value < Math.max(...drawn) + 0.5);
  return <TrendLines direct={false} height={300} labels={[...d.history.map((h) => h.season), ...d.seasons.map((s) => s.season)]} format={(v) => show(info, v)} from={k === "bpm" || k === "valor" || k === "ts" ? undefined : 0} reference={reference} band={{ low, high, color: OURS }}
    series={[{ name: past ? "What happened" : "Seasons played", color: REAL, values: [...real, ...d.seasons.map((s) => s.real?.[k] ?? null)] }, { name: past ? "Expected" : "Projection", color: OURS, dashed: true, values: [...gap, d.now[k], ...range.map((r) => r?.[0] ?? null)] },
      ...(career ? [{ name: `Like ${career.like.name}`, color: ONE, values: [...gap, d.now[k], ...career.seasons.map((s) => s?.[k] ?? null)] }] : [])]} key={before} />;
}

const FutureTable = ({ d, info, past }: { d: Development; info: DevStatInfo; past: boolean }) => (
  <table className="mt-6 w-full text-sm">
    <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Season</th><th className="px-2 py-2 text-right font-medium">In a rotation</th><th className="px-2 py-2 text-right font-medium">All-Star</th><th className="py-2 pl-2 text-right font-medium">{info.label}</th><th className="hidden py-2 pl-2 text-right font-medium sm:table-cell">8 out of 10</th>{past && <th className="py-2 pl-2 text-right font-medium">Really</th>}</tr></thead>
    <tbody>{d.seasons.map((s) => { const r = s.ranges[info.id], span = r ? `${show(info, r[1])} to ${show(info, r[2])}` : "—"; return (
      <tr key={s.season} className="border-b border-white/[0.05] last:border-0"><th scope="row" className="py-2.5 text-left font-bold text-white">{s.season}<span className="block text-xs font-medium text-muted-foreground">age {s.age}</span></th>
        <td className="px-2 text-right font-mono text-white/85">{likely(s.stays)}</td><td className="px-2 text-right font-mono text-white/85">{likely(s.allStar)}</td>
        <td className="pl-2 text-right font-mono font-black text-white">{show(info, r?.[0])}<span className="block text-xs font-medium text-muted-foreground sm:hidden">{span}</span></td><td className="hidden pl-2 text-right font-mono text-muted-foreground sm:table-cell">{span}</td>
        {past && <td className="pl-2 text-right font-mono text-white">{s.real ? show(info, s.real[info.id]) : <span className="text-xs text-muted-foreground">{s.known ? "out" : "—"}</span>}</td>}</tr>
    ); })}</tbody>
  </table>
);

const LATER = [0, 1, 2, 3, 4];
/** Los jugadores que más pesan en la proyección y lo que hicieron después. */
function Based({ d, name }: { d: Development; name: string }) {
  const [all, setAll] = useState(false), rows = d.comparables.slice(0, all ? 24 : 8);
  return (
    <Panel title="Who this is based on" note={<>The players who looked most like {name} at a similar age, how much each one weighs in the projection, and their impact (BPM) before and after. A star marks an All-Star season; a dash, a season out of the rotation.</>}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-white/10 text-xs text-muted-foreground"><th className="py-2 text-left font-medium">Player</th><th className="px-2 py-2 text-right font-medium">Weight</th><th className="py-2 pl-2 text-right font-medium">Then</th>{LATER.map((i) => <th key={i} className="hidden py-2 pl-2 text-right font-medium md:table-cell">+{i + 1}</th>)}<th className="py-2 pl-2 text-right font-medium md:hidden">Best after</th></tr></thead>
        <tbody>{rows.map((c) => { const stars = c.later.filter((l) => l.allStar).length, best = Math.max(...c.later.map((l) => l.impact ?? -99)); return (
          <tr key={c.id} className="border-b border-white/[0.05] last:border-0">
            <th scope="row" className="py-2 text-left"><Link to={playerUrl(c.id, c.season)} className="group flex items-center gap-3"><PlayerFace player={{ name: c.name, imageUrl: nbaService.getImageUrl(c.id) }} /><span className="min-w-0"><span className="block font-bold text-white group-hover:text-cyan-300">{c.name}</span><span className="block text-xs font-medium text-muted-foreground">{c.season} · age {c.age}{c.more > 0 && <span className="hidden sm:inline"> · {count(c.more, "more season")}</span>}</span></span></Link></th>
            <td className="px-2 text-right font-mono text-white/85">{likely(c.weight)}</td><td className="pl-2 text-right font-mono text-white/85">{fmt(c.impact, 1, true)}</td>
            {LATER.map((i) => { const l = c.later[i]; return <td key={i} title={l?.season} className="hidden whitespace-nowrap pl-2 text-right font-mono text-white md:table-cell">{l?.allStar && <Star className="mr-1 inline h-3 w-3 fill-amber-400 text-amber-400" aria-label="All-Star" />}{l ? fmt(l.impact, 1, true) : ""}</td>; })}
            <td className="whitespace-nowrap pl-2 text-right font-mono text-white md:hidden">{best > -99 ? fmt(best, 1, true) : "—"}{stars > 0 && <span className="block text-xs text-amber-300">{stars}× All-Star</span>}</td>
          </tr>
        ); })}</tbody>
      </table>
      {!all && d.comparables.length > 8 && <button type="button" onClick={() => setAll(true)} className="mt-4 w-full rounded-2xl border border-white/[0.08] py-3 text-sm font-bold text-muted-foreground transition-colors hover:text-white">Show more similar players</button>}
    </Panel>
  );
}

const Miss = ({ list }: { list: Surprise[] }) => <>{list.slice(0, 3).map((s, i) => <span key={s.id}>{i > 0 && (i === 2 ? " and " : ", ")}<Link to={`${playerUrl(s.id, s.season)}${s.season === currentSeason() ? "?" : "&"}tab=future`} className="font-bold text-white hover:text-cyan-300">{s.name} after {s.season}</Link></span>)}</>;
/** Qué tal ha acertado en temporadas que ya se conocen. */
const Trust = ({ exam: x, info, past }: { exam: FutureFile["exam"]; info: DevStatInfo; past: boolean }) => { const s = x.stats[info.id], f = (v: number) => `${v.toFixed(info.decimals)}${info.percent ? "%" : ""}`; return (
  <Panel title="How far to trust it">
    <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
      <p>We made {x.projections.toLocaleString("en-US")} projections from the end of every season between {x.from} and {x.to}, each with only what was known that day, and compared them with what happened. In {info.short}, the average miss was <strong className="text-white">{f(s.model[0])}</strong> one season later, {f(s.model[2])} after three and {f(s.model[4])} after five. Assuming that nothing would change missed by {f(s.same[0])}, {f(s.same[2])} and {f(s.same[4])}.</p>
      <p>It cannot see injuries, a new team or a summer of hard work, and the players who break the mould are the ones it misses: it fell far short with <Miss list={x.better} />, and expected much more from <Miss list={x.worse} />.</p>
      {!past && <p>To judge it yourself, choose an older season at the top of the page: you will see what it would have said then, next to what really happened.</p>}
    </div>
  </Panel>
); };
