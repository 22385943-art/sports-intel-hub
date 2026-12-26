import { getSeasonStatus } from "@/services/sports/nbaService";
import { useSettings } from "@/hooks/useSettings";
import { formatDateTime, timeAgo } from "@/lib/dates";

/** Al pie de cada página: de qué temporada son los datos, de cuándo y de dónde salen. */
export function DataFooter() {
  const status = getSeasonStatus(), { timeZone } = useSettings();
  if (!status) return null;
  const { posesiones } = status.fuentes;
  return (
    <footer className="relative z-10 mt-4 border-t border-white/[0.06] px-6 lg:px-10 py-5 text-xs leading-relaxed text-muted-foreground">
      <p>
        <strong className="text-foreground">{status.temporada} season</strong> · {status.partidos.toLocaleString("en-US")} games through {formatDateTime(status.ultimoPartido, timeZone)} · stats updated <time dateTime={status.actualizado} title={formatDateTime(status.actualizado, timeZone)}>{timeAgo(status.actualizado)}</time>
      </p>
      <p>
        Sources: ESPN (games, scores, injuries), pbpstats.com (possessions and shot zones{posesiones.aviso ? `, last available ${formatDateTime(posesiones.fecha, timeZone)}` : ""}), NBA and Basketball-Reference (past seasons). A dash (—) means the figure is not available.
      </p>
    </footer>
  );
}
