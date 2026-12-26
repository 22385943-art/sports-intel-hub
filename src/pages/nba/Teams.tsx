import { useMemo, useState } from "react";
import { ArrowDownUp, LayoutGrid, Table2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { DataError, PageHeader, place, ProfileTag, rankOf, RatingHex, Tabs, TeamLogo, teamUrl } from "@/components/nba/common";
import { SeasonSelect } from "@/components/shared/SeasonSelect";
import { PageLoader } from "@/components/shared/States";
import { useLeague } from "@/hooks/useNba";
import { availableSeasons, currentSeason, rankTeams, showMetric, TEAM_METRICS as T, teamProfile, type NBATeam } from "@/services/sports/nbaService";

const BARS = ["offRtg", "defRtg", "tsPct", "rebPct", "astTo", "pace"], COLUMNS = ["winPct", "netRtg", "adjNet", "offRtg", "defRtg", "pace", "tsPct", "oppEfgPct", "rebPct", "astTo", "tovPct", "threePct"];
const byRating = (a: NBATeam, b: NBATeam) => b.rating.ovr - a.rating.ovr || b.winPct - a.winPct;

export default function NBATeams() {
  const [params, setParams] = useSearchParams(), season = availableSeasons().includes(params.get("season") ?? "") ? params.get("season")! : currentSeason(), view = params.get("view") === "table" ? "table" : "grid";
  const { data, isError } = useLeague(season), set = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  if (isError) return <DataError season={season} />;
  if (!data) return <PageLoader />;
  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-12">
      <PageHeader kicker={`${season} season`} title="Teams" actions={<><SeasonSelect value={season} onChange={(s) => set("season", s === currentSeason() ? "" : s)} /><Tabs small label="View" value={view} onChange={(v) => set("view", v === "grid" ? "" : v)} items={[{ id: "grid", label: "Cards", icon: LayoutGrid }, { id: "table", label: "Table", icon: Table2 }]} /></>}>
        The team rating comes from points scored and allowed per 100 possessions, corrected for the strength of the schedule. 80 is an average team.
      </PageHeader>
      {view === "grid" ? <Grid teams={data.teams} season={season} /> : <Table teams={data.teams} season={season} />}
    </div>
  );
}

function Grid({ teams, season }: { teams: NBATeam[]; season: string }) {
  const ranks = useMemo(() => Object.fromEntries(BARS.map((k) => [k, rankTeams(teams, T[k])])), [teams]), n = teams.length;
  return (
    <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      {[...teams].sort(byRating).map((t) => (
        <li key={t.id}><Link to={teamUrl(t.abbreviation, season)} className="group flex h-full flex-col rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-5 transition-colors hover:border-white/20">
          <span className="flex items-center gap-4">
            <TeamLogo team={t.abbreviation} className="h-14 w-14" />
            <span className="min-w-0 flex-1"><span className="block text-lg font-black leading-tight text-white group-hover:text-cyan-300">{t.name}</span><span className="text-sm text-muted-foreground">{t.wins}-{t.losses} · {t.conference}</span></span>
            <RatingHex rating={t.rating} size={54} />
          </span>
          <span className="mt-4 flex flex-wrap items-center gap-2"><ProfileTag profile={teamProfile(t, teams)} /><span className="text-xs text-muted-foreground">Offense <strong className="font-mono text-white">{t.rating.off}</strong> · Defense <strong className="font-mono text-white">{t.rating.def}</strong></span></span>
          <span className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-white/[0.06] pt-4">
            {BARS.map((k) => { const r = rankOf(ranks[k], t.id); return (
              <span key={k} title={T[k].about}>
                <span className="flex items-baseline justify-between text-xs"><span className="text-muted-foreground">{k === "astTo" ? T[k].short : T[k].label}</span><span className="font-bold text-white/80">{r ? place(r) : "—"}</span></span>
                <span className="mt-1 flex items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">{r && <span className="block h-full rounded-full" style={{ width: `${(100 * (n + 1 - r)) / n}%`, backgroundColor: T[k].color }} />}</span><span className="w-12 text-right font-mono text-xs font-bold text-white">{showMetric(T[k], T[k].get(t))}</span></span>
              </span>
            ); })}
          </span>
        </Link></li>
      ))}
    </ul>
  );
}

function Table({ teams, season }: { teams: NBATeam[]; season: string }) {
  const [sort, setSort] = useState({ key: "ovr", best: true });
  const rows = sort.key === "ovr" ? [...teams].sort(byRating) : [...rankTeams(teams, T[sort.key]).map((r) => r.item), ...teams.filter((t) => T[sort.key].get(t) === null)], list = sort.best ? rows : [...rows].reverse();
  const head = (key: string, label: string, title?: string) => (
    <th key={key} scope="col" aria-sort={sort.key === key ? "other" : undefined} className="p-0"><button type="button" title={title} onClick={() => setSort({ key, best: sort.key === key ? !sort.best : true })} className={`flex w-full items-center justify-end gap-1 whitespace-nowrap px-3 py-3 text-xs font-bold hover:text-white ${sort.key === key ? "text-cyan-300" : "text-muted-foreground"}`}>{label}<ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden /></button></th>
  );
  return (
    <div className="overflow-x-auto rounded-[2rem] border border-white/[0.06] bg-[#050914]/80">
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="border-b border-white/10"><tr><th scope="col" className="sticky left-0 z-10 bg-[#070c18] px-4 py-3 text-left text-xs font-bold text-muted-foreground">Team</th>{head("ovr", "OVR")}{COLUMNS.map((k) => head(k, T[k].short, T[k].about))}</tr></thead>
        <tbody>{list.map((t, i) => (
          <tr key={t.id} className="border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]">
            <th scope="row" className="sticky left-0 z-10 bg-[#070c18] px-4 py-2.5 text-left"><Link to={teamUrl(t.abbreviation, season)} className="flex items-center gap-3 whitespace-nowrap font-bold text-white hover:text-cyan-300"><span className="w-5 text-right font-mono text-xs text-white/50">{i + 1}</span><TeamLogo team={t.abbreviation} />{t.name}<span className="font-mono text-xs font-normal text-muted-foreground">{t.wins}-{t.losses}</span></Link></th>
            <td className="px-3 text-right font-mono font-black" style={{ color: t.rating.color }}>{t.rating.ovr}</td>
            {COLUMNS.map((k) => <td key={k} className={`px-3 text-right font-mono ${sort.key === k ? "font-bold text-cyan-300" : "text-white/85"}`}>{showMetric(T[k], T[k].get(t))}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
