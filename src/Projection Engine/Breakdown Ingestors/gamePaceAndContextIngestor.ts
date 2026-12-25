// src/Projection Engine/Breakdown Ingestors/gamePaceAndContextIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms)); // 🔥 AÑADIDO: Función de pausa

// ============================================================================
// 1. INTERFACES DE CONTEXTO MACRO (EL PARTIDO)
// ============================================================================

export interface TeamPaceMetrics {
    pace: number | null;
    offRtg: number | null;
    defRtg: number | null;
    netRtg: number | null;
}

export interface FourFactorsMetrics {
    efgPct: number | null;      // Eficiencia de tiro global
    tovPct: number | null;      // Caos y pérdidas
    orebPct: number | null;     // Segundas oportunidades
    ftaRate: number | null;     // Parones de reloj / Agresividad
}

export interface TeamContextSplit {
    advanced: TeamPaceMetrics;
    fourFactors: FourFactorsMetrics;
}

export interface MatchupDynamics {
    projectedGamePace: number | null; // Ritmo proyectado DEL PARTIDO (Colisión de ambos)
    netRtgDelta: number | null;       // (Team NetRtg - Opp NetRtg)
    blowoutRisk: "LOW" | "MEDIUM" | "HIGH" | "EXTREME";
    gameStyle: "FAST_PACE" | "GRIND_OUT" | "FOUL_HEAVY" | "BALANCED";
}

// 🔥 AÑADIDO: Zonas Defensivas (Oponentes permitiendo tiros)
export interface DefensiveZoneModifiers {
    rimModifier: number;   // < 1.0 es que defienden bien el aro, > 1.0 es que son un coladero
    midModifier: number;
    threeModifier: number;
}

// Interfaz para inyectar las bajas y recalcular el contexto del partido
export interface MissingPlayerAdjustment {
    playerId: string;
    playerName: string;
    seasonMinutes: number;       
    onOffNetRtgDelta: number;    
    onOffOffRtgDelta: number;    // 🔥 NUEVO: Impacto Ofensivo separado
    onOffDefRtgDelta: number;    // 🔥 NUEVO: Impacto Defensivo separado
    onOffPaceDelta: number;      
}

export interface GameContextProfile {
    teamId: string;
    opponentTeamId: string;
    isHomeTeam: boolean;
    
    team: {
        season: TeamContextSplit | null;
        last5: TeamContextSplit | null;   
        homeAway: TeamContextSplit | null;
    };
    opponent: {
        season: TeamContextSplit | null;
        last5: TeamContextSplit | null;
        homeAway: TeamContextSplit | null;
        defensiveZones?: DefensiveZoneModifiers | null; // 🔥 AÑADIDO: Para los vectores de tiro del calculador
    };

    baseDynamics: MatchupDynamics | null;
    adjustedDynamics: MatchupDynamics | null;

    // 🔥 CORRECCIÓN: Exportamos los stats de equipo re-calculados para que el Calculador lea la nueva defensa
    adjustedTeamStats?: TeamPaceMetrics | null;
    adjustedOppStats?: TeamPaceMetrics | null;
}

// ============================================================================
// 2. EL INGESTOR DE CONTEXTO DE PARTIDO (GAME INGESTOR)
// ============================================================================

export class GamePaceAndContextIngestor extends BaseIngestor {

    public async buildBaseGameContext(teamId: string, opponentTeamId: string, season: string, isHomeTeam: boolean): Promise<GameContextProfile | null> {
        console.log(`[GameContextQuant] Extrayendo Macro-Contexto del Partido. ${teamId} vs ${opponentTeamId}`);

        try {
            const teamData = await this.fetchTeamData(teamId, season, isHomeTeam ? "Home" : "Road");
            const oppData = await this.fetchTeamData(opponentTeamId, season, isHomeTeam ? "Road" : "Home");

            if (!teamData || !oppData) return null;

            const profile: GameContextProfile = {
                teamId, opponentTeamId, isHomeTeam,
                team: teamData,
                opponent: oppData, // oppData ya contiene defensiveZones si están disponibles
                baseDynamics: this.calculateDynamics(teamData.season, oppData.season),
                adjustedDynamics: null 
            };

            return profile;

        } catch (error) {
            console.error("[GameContextQuant] Error generando contexto base:", error);
            return null;
        }
    }

    public applyRosterAdjustments(
        profile: GameContextProfile, 
        teamMissingPlayers: MissingPlayerAdjustment[], 
        oppMissingPlayers: MissingPlayerAdjustment[]
    ): GameContextProfile {
        console.log(`[GameContextQuant] Ajustando Partido por Bajas... Team Bajas: ${teamMissingPlayers.length} | Opp Bajas: ${oppMissingPlayers.length}`);

        if (!profile.team.season || !profile.opponent.season) return profile;

        const adjTeam = { ...profile.team.season.advanced };
        const adjOpp = { ...profile.opponent.season.advanced };

        const applyMissingImpact = (baseStats: TeamPaceMetrics, missing: MissingPlayerAdjustment[]) => {
            let totalOffRtgHit = 0;
            let totalDefRtgHit = 0;
            let totalPaceHit = 0;

            missing.forEach(p => {
                const minuteWeight = p.seasonMinutes / 48; 
                // 🔥 CORRECCIÓN: Separamos el impacto. Si Wemby tiene DBPM positivo, empeora la defensa al quitarlo
                totalOffRtgHit += (p.onOffOffRtgDelta * minuteWeight);
                totalDefRtgHit += (p.onOffDefRtgDelta * minuteWeight); 
                totalPaceHit += (p.onOffPaceDelta * minuteWeight);
            });

            // Capamos los impactos extremos
            totalOffRtgHit = Math.max(-15, Math.min(15, totalOffRtgHit)); 
            totalDefRtgHit = Math.max(-15, Math.min(15, totalDefRtgHit)); 
            totalPaceHit = Math.max(-6, Math.min(6, totalPaceHit));

            return {
                pace: baseStats.pace !== null ? baseStats.pace - totalPaceHit : null,
                offRtg: baseStats.offRtg !== null ? baseStats.offRtg - totalOffRtgHit : null, 
                defRtg: baseStats.defRtg !== null ? baseStats.defRtg + totalDefRtgHit : null, // OJO: sumar aquí empeora la defensa (permite más puntos)
                netRtg: baseStats.netRtg !== null ? baseStats.netRtg - (totalOffRtgHit - totalDefRtgHit) : null
            };
        };

        const finalTeamStats = applyMissingImpact(adjTeam, teamMissingPlayers);
        const finalOppStats = applyMissingImpact(adjOpp, oppMissingPlayers);

        // 🔥 CORRECCIÓN: Inyectamos en el perfil para que el PointsProjectionCalculator pueda leerlo
        profile.adjustedTeamStats = finalTeamStats;
        profile.adjustedOppStats = finalOppStats;

        profile.adjustedDynamics = this.calculateDynamics(
            { advanced: finalTeamStats, fourFactors: profile.team.season.fourFactors },
            { advanced: finalOppStats, fourFactors: profile.opponent.season.fourFactors }
        );

        return profile;
    }

    // ========================================================================
    // MÉTODOS PRIVADOS DE EXTRACCIÓN Y CÁLCULO
    // ========================================================================

    private async fetchTeamData(targetTeamId: string, season: string, location: "Home" | "Road") {
        let leagueTeams: any = null;
        
        try {
            const res = await fetch('/quant_data/league_teams.json');
            if (res.ok) leagueTeams = await res.json();
        } catch (e) {
            console.error("[GameContextQuant] Error leyendo league_teams.json local:", e);
        }

        const fetchSplit = async (lastN: number, locFilter: string) => {
            const adv = leagueTeams?.advanced;
            const ff = leagueTeams?.fourFactors;

            return this.parseTeamSplit(targetTeamId, adv, ff);
        };

        const seasonStats = await fetchSplit(0, "");
        const last5Stats = await fetchSplit(5, ""); 
        const locationStats = await fetchSplit(0, location);

        // 🔥 AÑADIDO: Mock de Defensive Zones hasta que implementemos Ingestor de Tracking de Equipo
        // Por defecto asume que defienden en la media (1.0). Si en el futuro extraes datos de permitir en la pintura, se inyectan aquí.
        const defensiveZones: DefensiveZoneModifiers = {
            rimModifier: 1.0,
            midModifier: 1.0,
            threeModifier: 1.0
        };

        return { season: seasonStats, last5: last5Stats, homeAway: locationStats, defensiveZones };
    }

    private parseTeamSplit(targetTeamId: string, advApi: any, ffApi: any): TeamContextSplit | null {
        if (!advApi || !advApi.resultSets || !ffApi || !ffApi.resultSets) return null;

        const advHeaders = advApi.resultSets[0].headers;
        const ffHeaders = ffApi.resultSets[0].headers;

        const advRow = advApi.resultSets[0].rowSet.find((r: any[]) => String(r[advHeaders.indexOf("TEAM_ID")]) === targetTeamId);
        const ffRow = ffApi.resultSets[0].rowSet.find((r: any[]) => String(r[ffHeaders.indexOf("TEAM_ID")]) === targetTeamId);

        if (!advRow || !ffRow) return null;

        return {
            advanced: {
                pace: this.safeNum(advRow[advHeaders.indexOf("PACE")]),
                offRtg: this.safeNum(advRow[advHeaders.indexOf("OFF_RATING")]),
                defRtg: this.safeNum(advRow[advHeaders.indexOf("DEF_RATING")]),
                netRtg: this.safeNum(advRow[advHeaders.indexOf("NET_RATING")])
            },
            fourFactors: {
                efgPct: this.safeNum(ffRow[ffHeaders.indexOf("EFG_PCT")]),
                tovPct: this.safeNum(ffRow[ffHeaders.indexOf("TM_TOV_PCT")]) || this.safeNum(ffRow[ffHeaders.indexOf("TOV_PCT")]),
                orebPct: this.safeNum(ffRow[ffHeaders.indexOf("OREB_PCT")]),
                ftaRate: this.safeNum(ffRow[ffHeaders.indexOf("FTA_RATE")])
            }
        };
    }

    private calculateDynamics(teamStats: TeamContextSplit | null, oppStats: TeamContextSplit | null): MatchupDynamics {
        const dynamics: MatchupDynamics = {
            projectedGamePace: null, netRtgDelta: null, blowoutRisk: "LOW", gameStyle: "BALANCED"
        };

        if (teamStats && oppStats && teamStats.advanced.pace !== null && oppStats.advanced.pace !== null) {
            dynamics.projectedGamePace = Number(((teamStats.advanced.pace + oppStats.advanced.pace) / 2).toFixed(2));
        }

        if (teamStats && oppStats && teamStats.advanced.netRtg !== null && oppStats.advanced.netRtg !== null) {
            const teamAdvantage = teamStats.advanced.netRtg - oppStats.advanced.netRtg;
            dynamics.netRtgDelta = Number(teamAdvantage.toFixed(2));
            const deltaAbs = Math.abs(teamAdvantage);

            if (deltaAbs > 12.0) dynamics.blowoutRisk = "EXTREME"; 
            else if (deltaAbs > 8.0) dynamics.blowoutRisk = "HIGH";
            else if (deltaAbs > 4.5) dynamics.blowoutRisk = "MEDIUM";
            else dynamics.blowoutRisk = "LOW";
        }

        if (teamStats && oppStats && teamStats.fourFactors.ftaRate !== null && oppStats.fourFactors.ftaRate !== null) {
            const combinedPace = dynamics.projectedGamePace || 100;
            const avgFtaRate = (teamStats.fourFactors.ftaRate + oppStats.fourFactors.ftaRate) / 2;

            if (combinedPace > 102.5) dynamics.gameStyle = "FAST_PACE";
            else if (combinedPace < 97.0) dynamics.gameStyle = "GRIND_OUT";
            else if (avgFtaRate > 0.28) dynamics.gameStyle = "FOUL_HEAVY"; 
        }

        return dynamics;
    }

    private safeNum(val: any): number | null {
        if (val === null || val === undefined || isNaN(val) || !isFinite(val)) return null;
        return Number(val);
    }
}

export const gamePaceAndContextIngestor = new GamePaceAndContextIngestor();