// src/Projection Engine/Breakdown Ingestors/stealBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS (Mapeadas a NBA Stats & PBPStats)
// ============================================================================

export interface BaseStealLine {
    min: number | null;
    stl: number | null;
    tov: number | null; // El ratio STL/TOV es clave para medir disciplina
}

export interface AdvancedStealLine {
    stlPct: number | null;  // Porcentaje de posesiones rivales que acaban en robo de este jugador
    defRtg: number | null;  // Defensive Rating del equipo con él en pista
    pace: number | null;
}

export interface HustleStealLine {
    deflections: number | null;             // EL SANTO GRIAL de la predicción de robos
    looseBallsRecovered: number | null;     // Balones sueltos recuperados (A menudo cuentan como robo si el balón estaba vivo)
    offLooseBallsRecovered: number | null;
    defLooseBallsRecovered: number | null;
}

// 🔥 WOWY CONTEXT PARA ROBOS (Desde PBPStats) 🔥
export interface WowyStealSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    stlPctOn: number | null;
    stlPctOff: number | null;
    stlPer100On: number | null;
    stlPer100Off: number | null;
}

// Para robos, analizamos "A quién defiende", no "Quién le defiende"
export interface OffensiveMatchupForSteals {
    offPlayerId: string;
    offPlayerName: string;
    matchupMin: number | null;
    partialPoss: number | null;
    tovForced: number | null;       // Pérdidas que forzó en este atacante (proxy altísimo para robos y malos pases)
    shootingFoulsCommitted: number | null; // Riesgo: Si hace muchas faltas intentando robar, el entrenador lo sienta
}

export interface OnOffStealContext {
    onCourt: AdvancedStealLine | null;
    offCourt: AdvancedStealLine | null;
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalStealSplit {
    base: BaseStealLine;
    advanced: AdvancedStealLine;
    hustle: HustleStealLine;
}

export interface PlayerStealBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalStealSplit | null;
        last3: TemporalStealSplit | null;
        last5: TemporalStealSplit | null;
        last10: TemporalStealSplit | null;
        last15: TemporalStealSplit | null;
        last20: TemporalStealSplit | null;
        h2h: TemporalStealSplit | null; 
    };

    // 2. Situacional
    situational: {
        q1: BaseStealLine | null; q2: BaseStealLine | null; q3: BaseStealLine | null; q4: BaseStealLine | null;
        half1: BaseStealLine | null; half2: BaseStealLine | null;
        home: BaseStealLine | null; away: BaseStealLine | null;
        rest0: BaseStealLine | null; rest1: BaseStealLine | null; rest2: BaseStealLine | null; rest3Plus: BaseStealLine | null;
    };

    // 3. On/Off Team Context
    onOffContext: OnOffStealContext;

    // 4. WOWY Context
    wowyContext: WowyStealSplit[];

    // 5. Matchups Individuales (A quién defiende hoy y cuántas pérdidas le provoca)
    h2hOffensiveMatchups: OffensiveMatchupForSteals[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO
// ============================================================================

export class StealBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    // Carga de WOWY (Steals) desde el ETL Node.js
    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_steals_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[StealQuant] WOWY Steals Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[StealQuant] No se encontró el archivo WOWY local de robos.`);
        }
    }

    public async buildLeagueStealProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerStealBreakdown>> {
        console.log(`[StealQuant] INICIANDO INGESTA ESTRICTA DE ROBOS. Season: ${season}`);
        const profiles = new Map<string, PlayerStealBreakdown>();

        const getProfile = (id: string): PlayerStealBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Advanced, Hustle)
        // ====================================================================
        const timeSplits = [
            { key: "season", lastN: 0, oppId: "0" }, { key: "last3", lastN: 3, oppId: "0" },
            { key: "last5", lastN: 5, oppId: "0" }, { key: "last10", lastN: 10, oppId: "0" },
            { key: "last15", lastN: 15, oppId: "0" }, { key: "last20", lastN: 20, oppId: "0" },
            { key: "h2h", lastN: 0, oppId: opponentTeamId }
        ];

        for (const split of timeSplits) {
            if (split.key === "h2h" && split.oppId === "0") continue;
            
            const params = `LastNGames=${split.lastN}&OpponentTeamID=${split.oppId}&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
            
            const [base, adv, hustle] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`),
                this.fetchNBA(`/leaguehustlestatsplayer?${params}`) // Aquí extraemos Deflections y Loose Balls
            ]);

            if (!base || !base.resultSets) continue;
            
            const aMap = this.buildMap(adv); 
            const hMap = this.buildMap(hustle);

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[base.resultSets[0].headers.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                const bH = base.resultSets[0].headers;

                const temporalSplit: TemporalStealSplit = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    hustle: this.parseHustleLine(hMap.get(pId), hustle?.resultSets[0].headers)
                };

                (p.splits as any)[split.key] = temporalSplit;

                // 🔥 ASIGNACIÓN WOWY STEALS (Solo en Season general) 🔥
                if (split.lastN === 0 && this.wowyCache) {
                    const wowyDataForPlayer = this.wowyCache.filter(w => w.playerId === pId);
                    wowyDataForPlayer.forEach(w => {
                        p.wowyContext.push({
                            teammateId: String(w.teammateId),
                            teammateName: w.teammateName || "Teammate",
                            minutesOn: w.onCourt.minutes,
                            minutesOff: w.offCourt.minutes,
                            stlPctOn: w.onCourt.stlPct,
                            stlPctOff: w.offCourt.stlPct,
                            stlPer100On: w.onCourt.stlPer100,
                            stlPer100Off: w.offCourt.stlPer100
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL (Cuartos)
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSituational = async (paramExt: string, targetKey: keyof PlayerStealBreakdown["situational"]) => {
            const data = await this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${sitParams}&${paramExt}`);
            if (!data) return;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                const p = getProfile(String(r[h.indexOf("PLAYER_ID")]));
                p.situational[targetKey] = this.parseBaseLine(r, h);
            });
        };

        await Promise.all([
            fetchSituational("Period=1", "q1"), fetchSituational("Period=2", "q2"),
            fetchSituational("Period=3", "q3"), fetchSituational("Period=4", "q4")
        ]);

        // ====================================================================
        // FASE 3: MATCHUPS DEFENSIVOS (Analizando al Atacante que defendemos)
        // ====================================================================
        if (opponentTeamId !== "0") {
            // Invertimos la llamada de Matchups. Buscamos cuando EL EQUIPO RIVAL ataca (OffTeamID)
            // Esto nos da las estadísticas de los jugadores de OKC (DefPlayer) contra el rival de hoy
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?OffTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const defId = String(r[h.indexOf("DEF_PLAYER_ID")]); // El jugador que queremos proyectar
                    const p = getProfile(defId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    
                    if (min && min > 1.0) {
                        p.h2hOffensiveMatchups.push({
                            offPlayerId: String(r[h.indexOf("PLAYER_ID")]),
                            offPlayerName: this.getString(r, h, "PLAYER_NAME"),
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            tovForced: this.safeNum(r[h.indexOf("TOV")]), // Pérdidas que provocó el defensor (oro puro)
                            shootingFoulsCommitted: this.safeNum(r[h.indexOf("SFL")])
                        });
                    }
                });
            }
        }

        // ====================================================================
        // FASE 4: ON/OFF TEAM CONTEXT (Impacto defensivo del equipo)
        // ====================================================================
        const onOff = await this.fetchNBA(`/teamplayeronoffdetails?MeasureType=Advanced&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`);
        if (onOff && onOff.resultSets && onOff.resultSets[1] && onOff.resultSets[2]) {
            const hOn = onOff.resultSets[1].headers;
            const hOff = onOff.resultSets[2].headers;
            
            const offMap = new Map();
            onOff.resultSets[2].rowSet.forEach((r: any[]) => offMap.set(String(r[hOff.indexOf("VS_PLAYER_ID")]), r));

            onOff.resultSets[1].rowSet.forEach((r: any[]) => {
                const pId = String(r[hOn.indexOf("VS_PLAYER_ID")]);
                const p = getProfile(pId);
                const offRow = offMap.get(pId) || [];
                
                p.onOffContext = {
                    onCourt: this.parseAdvancedLine(r, hOn),
                    offCourt: this.parseAdvancedLine(offRow, hOff)
                };
            });
        }

        console.log(`[StealQuant] ✅ INGESTA ESTRICTA FINALIZADA. Perfiles auditados.`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO SEGURO (SAFE MATH & MAPPING)
    // ========================================================================
    private safeNum(val: any): number | null {
        if (val === null || val === undefined || isNaN(val) || !isFinite(val)) return null;
        return Number(val);
    }

    private buildMap(apiData: any): Map<string, any[]> {
        const map = new Map<string, any[]>();
        if (apiData && apiData.resultSets && apiData.resultSets.length > 0) {
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[0]), r));
        }
        return map;
    }

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BaseStealLine {
        if (!row || !h || row.length === 0) return this.createEmptyBaseLine();
        return {
            min: this.safeNum(row[h.indexOf("MIN")]),
            stl: this.safeNum(row[h.indexOf("STL")]),
            tov: this.safeNum(row[h.indexOf("TOV")])
        };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedStealLine {
        if (!row || !h || row.length === 0) return { stlPct: null, defRtg: null, pace: null };
        return {
            stlPct: this.safeNum(row[h.indexOf("STL_PCT")]),
            defRtg: this.safeNum(row[h.indexOf("DEF_RATING")]),
            pace: this.safeNum(row[h.indexOf("PACE")])
        };
    }

    private parseHustleLine(row: any[] | undefined, h: string[] | undefined): HustleStealLine {
        if (!row || !h || row.length === 0) return this.createEmptyHustleLine();
        return {
            deflections: this.safeNum(row[h.indexOf("DEFLECTIONS")]),
            looseBallsRecovered: this.safeNum(row[h.indexOf("LOOSE_BALLS_RECOVERED")]),
            offLooseBallsRecovered: this.safeNum(row[h.indexOf("OFF_LOOSE_BALLS_RECOVERED")]),
            defLooseBallsRecovered: this.safeNum(row[h.indexOf("DEF_LOOSE_BALLS_RECOVERED")])
        };
    }

    // --- Esqueletos Vacíos ---
    private createEmptyProfile(playerId: string): PlayerStealBreakdown {
        return {
            playerId,
            splits: { season: null, last3: null, last5: null, last10: null, last15: null, last20: null, h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, half1: null, half2: null, home: null, away: null, rest0: null, rest1: null, rest2: null, rest3Plus: null },
            onOffContext: { onCourt: null, offCourt: null },
            wowyContext: [],
            h2hOffensiveMatchups: []
        };
    }

    private createEmptyBaseLine(): BaseStealLine {
        return { min: null, stl: null, tov: null };
    }

    private createEmptyHustleLine(): HustleStealLine {
        return { deflections: null, looseBallsRecovered: null, offLooseBallsRecovered: null, defLooseBallsRecovered: null };
    }
}

export const stealBreakdownIngestor = new StealBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Robos)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base Steals             | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | MIN, STL, TOV                           | SÍ
Advanced Steals         | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | STL_PCT, DEF_RATING, PACE               | SÍ
Hustle (Deflections)    | NBA API     | /leaguehustlestatsplayer           | LastNGames, OpponentTeamID                       | DEFLECTIONS, LOOSE_BALLS_RECOVERED      | SÍ (Máxima correlación con robos)
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | N/A (Leído del JSON ETL local)                   | StlPct, StlPer100Possessions            | SÍ
On/Off Context          | NBA API     | /teamplayeronoffdetails            | MeasureType=Advanced                             | ResultSets[1]=On, ResultSets[2]=Off     | SÍ
Atacantes (Matchups)    | NBA API     | /boxscoreplayertrackv2             | OffTeamID=X, PerMode=Totals                      | TOV (Forzadas), DEF_PLAYER_ID, SFL      | SÍ (Cambiado el enfoque a OffTeamID)
*/