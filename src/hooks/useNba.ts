/** Datos de la NBA para las páginas. La caché es común: si dos páginas piden lo mismo, se descarga una sola vez. */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "@/hooks/useSettings";
import { currentSeason, nbaDay, nbaService } from "@/services/sports/nbaService";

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

export const useRecords = () => useQuery({ queryKey: ["nba", "records"], queryFn: nbaService.getRecords, staleTime: Infinity });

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
