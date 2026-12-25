// src/Projection Engine/Breakdown Ingestors/ImpactMetricsDataIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES DE IMPACTO PURO (Advanced All-In-One Metrics)
// ============================================================================

export interface AdvancedImpactMetrics {
    // 1. Métricas Base NBA (Pace y NetRtg individuales)
    min: number | null;
    pie: number | null;     // Player Impact Estimate (NBA)
    offRtg: number | null;
    defRtg: number | null;
    netRtg: number | null;
    pace: number | null;    // El ritmo al que juega el equipo cuando él está en pista

    // 2. Box Score Geeks / Basketball-Reference (Scraping)
    per: number | null;     // Player Efficiency Rating
    tsPct: number | null;   // True Shooting %
    usgPct: number | null;  // Usage %
    ws48: number | null;    // Win Shares per 48 minutes
    obpm: number | null;    // Offensive Box Plus/Minus
    dbpm: number | null;    // Defensive Box Plus/Minus
    bpm: number | null;     // Total Box Plus/Minus
    vorp: number | null;    // Value Over Replacement Player

    // 3. Advanced Impact Models (Extraídos de nuestro ETL Automatizado)
    epm: number | null;     // Estimated Plus-Minus (DunksAndThrees)
    lebron: number | null;  // LEBRON metric (BBall-Index)
    darko: number | null;   // Daily Plus-Minus (DARKO)
}

export interface PlayerImpactProfile {
    playerId: string;
    playerName: string;
    teamId: string;
    impact: AdvancedImpactMetrics;
}

// ============================================================================
// 2. EL INGESTOR DE IMPACTO (El "Tasador" de Jugadores)
// ============================================================================

export class ImpactMetricsDataIngestor extends BaseIngestor {
    
    private externalImpactCache: any[] | null = null;

    // 🔥 CARGA AUTOMATIZADA DESDE NUESTRO ETL NODE.JS (Backend) 🔥
    public async preloadExternalImpactData(season: string) {
        try {
            // Apuntamos a nuestro propio servidor ETL local que hace el scraping pesado de madrugada
            const res = await fetch(`http://localhost:3000/api/etl/advanced-impact?season=${season}`);
            if (res.ok) {
                this.externalImpactCache = await res.json();
                console.log(`[ImpactQuant] Métricas Avanzadas Externas (EPM/LEBRON/DARKO) inyectadas desde el ETL automatizado.`);
            }
        } catch (e) {
            console.log(`[ImpactQuant] Servidor ETL local apagado o sin datos. Se usará BPM/VORP/NetRtg como base predictiva.`);
        }
    }

    public async buildLeagueImpactProfiles(season: string): Promise<Map<string, PlayerImpactProfile>> {
        console.log(`[ImpactQuant] INICIANDO INGESTA DE IMPACTO GLOBAL. Season: ${season}`);
        const profiles = new Map<string, PlayerImpactProfile>();

        // ====================================================================
        // FASE 1: INGESTA BASE (NBA API - Advanced Stats)
        // Crea los perfiles y extrae NetRtg, Pace y PIE
        // ====================================================================
        const advData = await this.fetchNBA(`/leaguedashplayerstats?LastNGames=0&LeagueID=00&MeasureType=Advanced&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`);
        
        if (advData && advData.resultSets) {
            const h = advData.resultSets[0].headers;
            advData.resultSets[0].rowSet.forEach((r: any[]) => {
                const pId = String(r[h.indexOf("PLAYER_ID")]);
                // getString se hereda de forma limpia desde BaseIngestor
                const pName = this.getString(r, h, "PLAYER_NAME"); 

                profiles.set(pId, {
                    playerId: pId,
                    playerName: pName,
                    teamId: this.getString(r, h, "TEAM_ID"),
                    impact: this.createEmptyImpact()
                });

                const p = profiles.get(pId)!;
                p.impact.min = this.safeNum(r[h.indexOf("MIN")]);
                p.impact.pie = this.safeNum(r[h.indexOf("PIE")]);
                p.impact.offRtg = this.safeNum(r[h.indexOf("OFF_RATING")]);
                p.impact.defRtg = this.safeNum(r[h.indexOf("DEF_RATING")]);
                p.impact.netRtg = this.safeNum(r[h.indexOf("NET_RATING")]);
                p.impact.pace = this.safeNum(r[h.indexOf("PACE")]);
                p.impact.usgPct = this.safeNum(r[h.indexOf("USG_PCT")]);
                p.impact.tsPct = this.safeNum(r[h.indexOf("TS_PCT")]);

                // Asignar EPM/LEBRON si el ETL Node.js logró scrapearlos y servirlos
                if (this.externalImpactCache) {
                    const ext = this.externalImpactCache.find(x => String(x.playerId) === pId);
                    if (ext) {
                        p.impact.epm = ext.epm || null;
                        p.impact.lebron = ext.lebron || null;
                        p.impact.darko = ext.darko || null;
                    }
                }
            });
        }

        // ====================================================================
        // FASE 2: SCRAPING DE BASKETBALL-REFERENCE (BPM, VORP, WS/48)
        // ====================================================================
        await this.scrapeBRefAdvanced(season, profiles);

        console.log(`[ImpactQuant] ✅ INGESTA DE IMPACTO COMPLETADA. Jugadores tasados: ${profiles.size}`);
        return profiles;
    }

    // ========================================================================
    // MÉTODOS DE SCRAPING Y HELPERS
    // ========================================================================

    private async scrapeBRefAdvanced(season: string, profiles: Map<string, PlayerImpactProfile>) {
        console.log("[ImpactQuant] Scraping B-Ref Advanced Stats (BPM, VORP, WS/48)...");
        
        // Basketball-Reference usa el año en el que termina la temporada. Ej: 2025-26 -> 2026
        const year = season.split("-")[0].substring(0, 2) + season.split("-")[1]; 
        const url = `https://www.basketball-reference.com/leagues/NBA_${year}_advanced.html`;
        
        try {
            // Usamos un proxy público de AllOrigins para saltar el CORS del cliente en B-Ref
            const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`);
            const data = await res.json();
            const html = data.contents;

            const parser = new DOMParser();
            const doc = parser.parseFromString(html, "text/html");
            const rows = doc.querySelectorAll("#advanced_stats tbody tr:not(.thead)");

            rows.forEach(row => {
                const nameNode = row.querySelector('[data-stat="player"] a');
                if (!nameNode) return;
                
                const rawName = nameNode.textContent || "";
                const name = this.normalizeName(rawName);
                
                const per = Number(row.querySelector('[data-stat="per"]')?.textContent) || null;
                const ws48 = Number(row.querySelector('[data-stat="ws_per_48"]')?.textContent) || null;
                const obpm = Number(row.querySelector('[data-stat="obpm"]')?.textContent) || null;
                const dbpm = Number(row.querySelector('[data-stat="dbpm"]')?.textContent) || null;
                const bpm = Number(row.querySelector('[data-stat="bpm"]')?.textContent) || null;
                const vorp = Number(row.querySelector('[data-stat="vorp"]')?.textContent) || null;

                // Mapeo exhaustivo por nombre (ya que B-Ref no tiene los mismos PLAYER_ID que la NBA)
                for (const profile of profiles.values()) {
                    if (this.normalizeName(profile.playerName) === name) {
                        profile.impact.per = per;
                        profile.impact.ws48 = ws48;
                        profile.impact.obpm = obpm;
                        profile.impact.dbpm = dbpm;
                        profile.impact.bpm = bpm;
                        profile.impact.vorp = vorp;
                        break;
                    }
                }
            });
            console.log("[ImpactQuant] ✅ B-Ref BPM/VORP mapeado correctamente.");
        } catch (e) {
            console.warn("[ImpactQuant] ⚠️ Fallo scrapeando B-Ref localmente. El Orchestrator usará NetRtg y PIE como fallback.", e);
        }
    }

    private normalizeName(name: string): string {
        // Limpia acentos, puntos, y sufijos (Jr., Sr.) para que B-Ref y NBA.com coincidan al 100%
        return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[.'-]/g, "")
            .replace(/\sjr|\ssr|\siii|\sii/ig, "")
            .trim().toLowerCase();
    }

    private safeNum(val: any): number | null {
        if (val === null || val === undefined || isNaN(val) || !isFinite(val)) return null;
        return Number(val);
    }

    private createEmptyImpact(): AdvancedImpactMetrics {
        return {
            min: null, pie: null, offRtg: null, defRtg: null, netRtg: null, pace: null,
            per: null, tsPct: null, usgPct: null, ws48: null, obpm: null, dbpm: null, bpm: null, vorp: null,
            epm: null, lebron: null, darko: null
        };
    }
}

export const impactMetricsDataIngestor = new ImpactMetricsDataIngestor();