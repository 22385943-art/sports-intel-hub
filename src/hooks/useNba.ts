/** Datos de la NBA para las páginas. La caché es común: si dos páginas piden lo mismo, se descarga una sola vez. */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "@/hooks/useSettings";
import { currentSeason, nbaDay, nbaService, type InjuryReport } from "@/services/sports/nbaService";

/** Jugadores, equipos y medias de la liga de una temporada. */
export function useLeague(season = currentSeason()) {
  return useQuery({
    queryKey: ["nba", "league", season],
    queryFn: async () => {
      const [players, teams] = await Promise.all([nbaService.fetchAllOfficialPlayers(season), nbaService.fetchAllOfficialTeams(season)]);
      if (!players.length || !teams.length) throw new Error(`No data for ${season}`);
      return { season, players, teams, averages: nbaService.getLeagueAverages(season)! };
    },
    staleTime: Infinity,
  });
}

export const useAwards = () => useQuery({ queryKey: ["nba", "awards"], queryFn: nbaService.getAwards, staleTime: Infinity });

export const useGameIndex = (enabled = true) => useQuery({ queryKey: ["nba", "games"], queryFn: nbaService.getGameIndex, staleTime: Infinity, enabled });

/** Pronósticos: el robot los revisa cada hora los días de partido. */
export const useForecasts = () => useQuery({ queryKey: ["nba", "forecasts"], queryFn: nbaService.getForecasts, staleTime: 300_000, refetchInterval: 600_000 });

/** Lo que se dijo de cada jugador antes de un partido ya jugado. */
export const usePlayedLines = (gameId: string, day: string, enabled = true) => useQuery({ queryKey: ["nba", "played-lines", gameId], queryFn: () => nbaService.getPlayedLines(gameId, day), staleTime: Infinity, enabled });

/** Lo mismo para todos los partidos de un día (AAAA-MM-DD): se descarga su mes entero una vez. */
export const usePlayedDay = (day?: string) => useQuery({ queryKey: ["nba", "played-month", day?.slice(0, 7)], queryFn: () => nbaService.getPlayedMonth(day!.slice(0, 7)), staleTime: Infinity, enabled: !!day });
/** Con qué medias acabará cada jugador. */
export const useSeasonStats = (enabled = true) => useQuery({ queryKey: ["nba", "season-stats"], queryFn: nbaService.getSeasonStats, staleTime: 600_000, enabled });

/** Proyección de la temporada y su evolución. Se rehace con cada tanda de partidos y con cada cambio en las bajas. */
export const useProjection = (enabled = true) => useQuery({ queryKey: ["nba", "projection"], queryFn: nbaService.getProjection, staleTime: 600_000, enabled });
export const useProjectionHistory = () => useQuery({ queryKey: ["nba", "projection-history"], queryFn: nbaService.getProjectionHistory, staleTime: 600_000 });

/** Historia para las curvas de desarrollo, y la proyección a cinco años de toda la liga. */
export const useCurves = (enabled = true) => useQuery({ queryKey: ["nba", "curves"], queryFn: nbaService.getCurves, staleTime: Infinity, enabled });
export const useFuture = (enabled = true) => useQuery({ queryKey: ["nba", "future"], queryFn: nbaService.getFuture, staleTime: Infinity, enabled });

/** Salarios de toda la liga, y las debilidades e ideas de traspaso de cada equipo. */
export const useSalaries = (enabled = true) => useQuery({ queryKey: ["nba", "salaries"], queryFn: nbaService.getSalaries, staleTime: 600_000, enabled });
export const useTrades = (enabled = true) => useQuery({ queryKey: ["nba", "trades"], queryFn: nbaService.getTrades, staleTime: 600_000, enabled });

export const useRecords = () => useQuery({ queryKey: ["nba", "records"], queryFn: nbaService.getRecords, staleTime: Infinity });

/** Parte de lesiones de esta temporada, por jugador, con la fecha en que se publicó. */
export const useInjuries = () => useQuery({
  queryKey: ["nba", "injuries"], staleTime: Infinity,
  queryFn: async () => { const f = await nbaService.getInjuries(); return { updated: f?.actualizado ?? null, byPlayer: new Map<string, InjuryReport>((f?.filas ?? []).map((i) => [i.id, i] as const)) }; },
});

export const useCareer = (playerId: string) => useQuery({ queryKey: ["nba", "career", playerId], queryFn: () => nbaService.getPlayerCareer(playerId), staleTime: Infinity });

export const useGameLog = (playerId: string, season: string, enabled = true) => useQuery({ queryKey: ["nba", "log", playerId, season], queryFn: () => nbaService.getPlayerGameLog(playerId, season), staleTime: Infinity, enabled });

/** Plantilla, próximos partidos y pabellón de un equipo. */
export const useRoster = (abbr: string, season: string) => useQuery({ queryKey: ["nba", "roster", abbr, season], queryFn: () => nbaService.getTeamRosterAndCoaches(abbr, season), staleTime: Infinity });
export const useArena = (abbr: string) => useQuery({ queryKey: ["nba", "arena", abbr], queryFn: () => nbaService.getArena(abbr), staleTime: Infinity });

/** Partidos jugados de un equipo en una temporada (el más reciente primero) y los siguientes si es la que está en curso. */
export const useTeamGames = (abbr: string, season: string) => useQuery({
  queryKey: ["nba", "team-games", abbr, season], staleTime: Infinity,
  queryFn: async () => { const [played, upcoming] = await Promise.all([nbaService.getTeamSchedule(abbr, season), season === currentSeason() ? nbaService.getUpcomingGames(abbr, 5) : []]); return { played, upcoming }; },
});

export const useFranchise = (abbr: string) => useQuery({ queryKey: ["nba", "franchise", abbr], queryFn: () => nbaService.getFranchise(abbr), staleTime: Infinity });

/** Todos los partidos de la temporada en curso. */
export const useCalendar = () => useQuery({ queryKey: ["nba", "calendar"], queryFn: nbaService.getCalendar, staleTime: Infinity });

/** Grupos de `size` jugadores que han compartido pista. `team`: siglas o «all». */
export const useLineups = (team: string, size: number, season: string, enabled = true) => useQuery({ queryKey: ["nba", "lineups", team, size, season], queryFn: () => nbaService.getLineups(team, size, season), staleTime: Infinity, enabled });

/** Tiros de esta temporada (de un jugador, de un equipo o de los rivales de un equipo) y la media de la liga en cada zona. */
export const useShots = (kind: "player" | "team" | "opponents", id: string, enabled = true) => useQuery({
  queryKey: ["nba", "shots", kind, id], staleTime: Infinity, enabled,
  queryFn: async () => { const [shots, league] = await Promise.all([kind === "player" ? nbaService.getPlayerShotChart(id) : nbaService.getTeamShotChart(id, kind === "opponents"), nbaService.getLeagueZones()]); return { shots, league }; },
});

/** Cada cuánto volver a pedir unos partidos: 30 segundos si hay alguno en juego (o que ya debería haber empezado), 5 minutos si no. */
const pace = (games: any[] | undefined) => (games?.some((g) => g.status === "live" || (g.status === "upcoming" && Date.parse(g.startTime) < Date.now())) ? 30_000 : 300_000);

/** Partidos de un día (AAAA-MM-DD, hora de la costa este), en directo. */
export function useGames(day = nbaDay()) {
  const { settings } = useSettings();
  return useQuery({ queryKey: ["nba", "games", day], queryFn: () => nbaService.fetchLiveGames(day), staleTime: 20_000, refetchInterval: (q) => settings.autoRefresh && pace(q.state.data) });
}

/** Un partido: antes, durante y después de jugarse. */
export function useGame(gameId: string) {
  const { settings } = useSettings();
  return useQuery({ queryKey: ["nba", "game", gameId], queryFn: () => nbaService.fetchBoxScore(gameId), staleTime: 20_000, refetchInterval: (q) => settings.autoRefresh && !!q.state.data && q.state.data.status !== "final" && pace([q.state.data]) });
}

export function useStandings() {
  const { settings } = useSettings();
  return useQuery({ queryKey: ["nba", "standings"], queryFn: () => nbaService.fetchStandings(), staleTime: 60_000, refetchInterval: settings.autoRefresh && 300_000 });
}

/** Con la web abierta, mira de vez en cuando si el robot ha publicado datos nuevos y los carga sin tener que recargar la página. */
export function useFreshData() {
  const client = useQueryClient(), [, redraw] = useState(0);
  useEffect(() => {
    let last = Date.now();
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 300_000) return;
      last = Date.now();
      if (await nbaService.refresh()) { await client.invalidateQueries({ queryKey: ["nba"] }); redraw((n) => n + 1); }
    };
    const timer = setInterval(check, 600_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [client]);
}
