/** Los dos o tres jugadores de los que más se espera en cada equipo, para las fichas de los partidos. */
import { useMemo } from "react";
import { FAMILIES, nbaService, projectedBox, type BoxLine, type Forecast, type ForecastFile } from "@/services/sports/nbaService";
import { PlayerFace, TeamLogo } from "./common";
import { one } from "./playerforecast";

export function TopExpected({ forecast: f, file, home, away, count = 3 }: { forecast: Forecast; file: ForecastFile; home: string; away: string; count?: number }) {
  const box = useMemo(() => (file.players ? projectedBox(f, { sdProb: file.model.sdProb, relief: file.players.relief }) : null), [f, file]);
  if (!box) return null;
  const top = (l: BoxLine[]) => l.filter((r) => r.play >= 0.5).sort((a, b) => b.stats.pts + b.stats.reb + b.stats.ast - a.stats.pts - a.stats.reb - a.stats.ast).slice(0, count);
  return (
    <div className="grid gap-x-6 gap-y-4 border-t border-white/[0.06] pt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))" }}>{([[away, top(box.away)], [home, top(box.home)]] as const).map(([team, rows]) => (
      <div key={team}><p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-muted-foreground"><TeamLogo team={team} className="h-4 w-4" />Expected<span className="ml-auto flex gap-0 font-mono text-[11px]"><span className="w-9 text-right" style={{ color: FAMILIES.scoring.color }}>PTS</span><span className="w-8 text-right" style={{ color: FAMILIES.rebounding.color }}>REB</span><span className="w-8 text-right" style={{ color: FAMILIES.playmaking.color }}>AST</span></span></p>
        <ul className="space-y-1.5">{rows.map(({ player: p, stats }) => <li key={p.id} className="flex items-center gap-2 text-[13px]"><PlayerFace player={{ name: p.name, imageUrl: nbaService.getImageUrl(p.id) }} className="h-8 w-8" /><span className="min-w-0 flex-1 truncate font-bold text-white" title={p.name}>{p.name.split(" ").slice(1).join(" ") || p.name}</span><span className="flex font-mono text-xs"><strong className="w-9 text-right text-[13px] text-white">{one(stats.pts)}</strong><span className="w-8 text-right text-white/80">{one(stats.reb)}</span><span className="w-8 text-right text-white/80">{one(stats.ast)}</span></span></li>)}</ul></div>
    ))}</div>
  );
}
