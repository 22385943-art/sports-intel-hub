// src/Projection Engine/advancedMetricsIngestor.ts
import { supabase } from "@/services/sports/supabaseClient";

export interface IndependentMetrics {
  playerId: string;
  darkoDpm?: number;      // DARKO Daily Plus-Minus (El mejor predictor prospectivo)
  lebronOverall?: number; // LEBRON (BBall Index)
  epmOverall?: number;    // Estimated Plus-Minus (DunksAndThrees)
  rapmOnCourt?: number;   // Regularized Adjusted Plus-Minus
}

export interface PlaytypePPP {
  isolation: { freq: number; ppp: number };
  prHandler: { freq: number; ppp: number };
  prRollman: { freq: number; ppp: number };
  postUp: { freq: number; ppp: number };
  spotUp: { freq: number; ppp: number };
  transition: { freq: number; ppp: number };
}

export interface LineupSynergyData {
  groupId: string;
  netRating: number;
  offRating: number;
  defRating: number;
  minutes: number;
}

class AdvancedMetricsIngestor {
  private cacheIndependent: Map<string, IndependentMetrics> = new Map();
  private cacheSynergies: Map<string, LineupSynergyData[]> = new Map();

  /**
   * Fetcher Blindado Anti-CORS y Anti-Cloudflare.
   * Utiliza AllOrigins en modo /get para recibir un JSON seguro sin bloqueos 521.
   */
  private async secureNbaFetch(endpoint: string): Promise<any> {
    const targetUrl = encodeURIComponent(`https://stats.nba.com/stats${endpoint}`);
    const proxies = [
      `https://api.allorigins.win/get?url=${targetUrl}`,
      `https://corsproxy.io/?${targetUrl}`
    ];

    for (const proxy of proxies) {
      try {
        const res = await fetch(proxy);
        if (res.ok) {
          const data = await res.json();
          // AllOrigins empaqueta la respuesta real dentro de "contents"
          if (data.contents) return JSON.parse(data.contents);
          if (data.resultSets) return data;
        }
      } catch (e) {
        continue; // Si falla un proxy, intentamos el siguiente sin romper la app
      }
    }
    return null;
  }

  /**
   * 1. INGESTA DE MÉTRICAS PRIVADAS (DARKO, LEBRON, EPM)
   * Extrae de tu propia base de datos Supabase. Si no las tienes actualizadas,
   * devuelve el mapa vacío y el simulador calculará el WIR usando BPM y VORP.
   */
  async fetchIndependentMetrics(playerIds: string[]): Promise<Map<string, IndependentMetrics>> {
    const resultMap = new Map<string, IndependentMetrics>();
    
    try {
      const { data, error } = await supabase
        .from("player_advanced_analytics")
        .select("player_id, darko_dpm, lebron_overall, epm_overall, rapm_net")
        .in("player_id", playerIds);

      if (!error && data && data.length > 0) {
        data.forEach((row: any) => {
          const item: IndependentMetrics = {
            playerId: String(row.player_id),
            darkoDpm: row.darko_dpm ? Number(row.darko_dpm) : undefined,
            lebronOverall: row.lebron_overall ? Number(row.lebron_overall) : undefined,
            epmOverall: row.epm_overall ? Number(row.epm_overall) : undefined,
            rapmOnCourt: row.rapm_net ? Number(row.rapm_net) : undefined,
          };
          resultMap.set(item.playerId, item);
          this.cacheIndependent.set(item.playerId, item);
        });
      }
    } catch (err) {
      console.warn("[Ingestor] Supabase no disponible para métricas avanzadas. Se usará WIR algorítmico.");
    }

    // Rellenamos vacíos para evitar crashes
    playerIds.forEach((id) => {
      if (!resultMap.has(id)) resultMap.set(id, { playerId: id });
    });

    return resultMap;
  }

  /**
   * 2. INGESTA DE LINEUPS (2, 3, 4 y 5 Men)
   * Captura el Net Rating real de combinaciones específicas en pista.
   */
  async fetchLineupSynergies(teamId: string, season: string, groupQuantity: 2 | 3 | 4 | 5 = 5): Promise<LineupSynergyData[]> {
    const cacheKey = `${teamId}-${groupQuantity}`;
    if (this.cacheSynergies.has(cacheKey)) return this.cacheSynergies.get(cacheKey)!;

    const endpoint = `/leaguedashlineups?GroupQuantity=${groupQuantity}&LastNGames=0&LeagueID=00&MeasureType=Advanced&Month=0&OpponentTeamID=0&PaceAdjust=N&PerMode=Totals&Period=0&PlusMinus=N&Rank=N&Season=${season}&SeasonType=Regular%20Season&TeamID=${teamId}`;
    
    const json = await this.secureNbaFetch(endpoint);
    
    if (!json || !json.resultSets || !json.resultSets[0]) return [];
    
    const headers = json.resultSets[0].headers;
    const rows = json.resultSets[0].rowSet;
    const getIdx = (key: string) => headers.indexOf(key);

    const synergies = rows.map((r: any[]) => ({
      groupId: String(r[getIdx("GROUP_ID")]),
      netRating: Number(r[getIdx("NET_RATING")] || 0),
      offRating: Number(r[getIdx("OFF_RATING")] || 115),
      defRating: Number(r[getIdx("DEF_RATING")] || 115),
      minutes: Number(r[getIdx("MIN")] || 0)
    }));

    this.cacheSynergies.set(cacheKey, synergies);
    return synergies;
  }

  /**
   * 3. INGESTA DE PLAYTYPES (Synergy Sports)
   * Extrae cómo ataca un jugador exactamente (Aislado, Pick&Roll, etc) y sus Puntos por Posesión.
   */
  async fetchSynergyPlaytypes(season: string, type: "Isolation" | "PRBallHandler" | "PRRollman" | "Postup" | "Spotup" | "Transition"): Promise<Map<string, { freq: number, ppp: number }>> {
    const endpoint = `/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=${type}&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${season}`;
    const json = await this.secureNbaFetch(endpoint);
    const resultMap = new Map<string, { freq: number, ppp: number }>();

    if (!json || !json.resultSets || !json.resultSets[0]) return resultMap;

    const headers = json.resultSets[0].headers;
    const rows = json.resultSets[0].rowSet;
    const getIdx = (key: string) => headers.indexOf(key);

    rows.forEach((r: any[]) => {
      const pId = String(r[getIdx("PLAYER_ID")]);
      resultMap.set(pId, {
        freq: Number(r[getIdx("PERCENT_FREQ")] || 0),
        ppp: Number(r[getIdx("PPP")] || 0.9)
      });
    });

    return resultMap;
  }
}

export const advancedMetricsIngestor = new AdvancedMetricsIngestor();