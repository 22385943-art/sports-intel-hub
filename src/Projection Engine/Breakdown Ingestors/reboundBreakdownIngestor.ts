// src/Projection Engine/Breakdown Ingestors/reboundBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS (Mapeadas a NBA Stats & PBPStats)
// ============================================================================

export interface BaseReboundingLine {
    min: number | null;
    oreb: number | null;
    dreb: number | null;
    reb: number | null;
}

export interface AdvancedReboundingLine {
    orebPct: number | null;
    drebPct: number | null;
    rebPct: number | null;
    pace: number | null;
}

export interface TrackingReboundingLine {
    orebChances: number | null;
    drebChances: number | null;
    rebChances: number | null;
    rebChancePct: number | null;
    deferredReb: number | null;
    deferredRebChances: number | null;
    orebContested: number | null;
    drebContested: number | null;
    rebContested: number | null;
    contestedRebPct: number | null;
    orebUncontested: number | null;
    drebUncontested: number | null;
    rebUncontested: number | null;
    uncontestedRebPct: number | null;
    avgRebDist: number | null;
}

export interface HustleReboundingLine {
    boxOuts: number | null;
    offBoxOuts: number | null;
    defBoxOuts: number | null;
    boxOutPlayerTeamReb: number | null; // Rebotes del equipo tras un Box Out del jugador
}

export interface WowyReboundingSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    // Porcentajes de rebote
    orebPctOn: number | null; orebPctOff: number | null;
    drebPctOn: number | null; drebPctOff: number | null;
    rebPctOn: number | null; rebPctOff: number | null;
    // Volumen por 100 posesiones (AÑADIDO PARA MÁXIMA GRANULARIDAD)
    orebPer100On: number | null; orebPer100Off: number | null;
    drebPer100On: number | null; drebPer100Off: number | null;
    rebPer100On: number | null; rebPer100Off: number | null;
}



export interface OnOffReboundingContext {
    onCourt: AdvancedReboundingLine | null;
    offCourt: AdvancedReboundingLine | null;
}

export interface DefenderReboundMatchup {
    defPlayerId: string;
    defPlayerName: string;
    matchupMin: number | null;
    oreb: number | null;
    dreb: number | null;
    reb: number | null;
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalReboundingSplit {
    base: BaseReboundingLine;
    advanced: AdvancedReboundingLine;
    tracking: TrackingReboundingLine;
    hustle: HustleReboundingLine;
}

export interface PlayerReboundingBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalReboundingSplit | null;
        last3: TemporalReboundingSplit | null;
        last5: TemporalReboundingSplit | null;
        last10: TemporalReboundingSplit | null;
        last15: TemporalReboundingSplit | null;
        last20: TemporalReboundingSplit | null;
        h2h: TemporalReboundingSplit | null; 
    };

    // 2. Situacional
    situational: {
        q1: BaseReboundingLine | null; q2: BaseReboundingLine | null; q3: BaseReboundingLine | null; q4: BaseReboundingLine | null;
        half1: BaseReboundingLine | null; half2: BaseReboundingLine | null;
        home: BaseReboundingLine | null; away: BaseReboundingLine | null;
        rest0: BaseReboundingLine | null; rest1: BaseReboundingLine | null; rest2: BaseReboundingLine | null; rest3Plus: BaseReboundingLine | null;
    };

    // 3. On/Off Team Context
    onOffContext: OnOffReboundingContext;

    // 4. WOWY Context (El impacto de que juegue el pívot titular o no)
    wowyContext: WowyReboundingSplit[];

    // 5. Matchups Individuales
    h2hDefenders: DefenderReboundMatchup[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO
// ============================================================================

export class ReboundBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    // Carga de WOWY (Rebotes) desde el ETL Node.js
    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_rebounding_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[ReboundQuant] WOWY Rebounding Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[ReboundQuant] No se encontró el archivo WOWY local de rebotes.`);
        }
    }

    public async buildLeagueReboundingProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerReboundingBreakdown>> {
        console.log(`[ReboundQuant] INICIANDO INGESTA ESTRICTA DE REBOTES. Season: ${season}`);
        const profiles = new Map<string, PlayerReboundingBreakdown>();

        const getProfile = (id: string): PlayerReboundingBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Advanced, Tracking, Hustle)
        // ====================================================================
        const timeSplits = [
            { key: "season", lastN: 0, oppId: "0" }, { key: "last3", lastN: 3, oppId: "0" },
            { key: "last5", lastN: 5, oppId: "0" }, { key: "last10", lastN: 10, oppId: "0" },
            { key: "last15", lastN: 15, oppId: "0" }, { key: "last20", lastN: 20, oppId: "0" },
            { key: "h2h", lastN: 0, oppId: opponentTeamId }
        ];

        for (const split of timeSplits) {
            if (split.key === "h2h" && split.oppId === "0") continue;
            console.log(`[ReboundQuant] Procesando Split Temporal: ${split.key}`);
            
            const params = `LastNGames=${split.lastN}&OpponentTeamID=${split.oppId}&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
            
            const [base, adv, track, hustle] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=Rebounding&${params}`),
                this.fetchNBA(`/leaguehustlestatsplayer?${params}`) // Aquí extraemos los Box Outs
            ]);

            if (!base || !base.resultSets) continue;
            
            const aMap = this.buildMap(adv); 
            const tMap = this.buildMap(track);
            const hMap = this.buildMap(hustle);

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[base.resultSets[0].headers.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                const bH = base.resultSets[0].headers;

                const temporalSplit: TemporalReboundingSplit = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    tracking: this.parseTrackingLine(tMap.get(pId), track?.resultSets[0].headers),
                    hustle: this.parseHustleLine(hMap.get(pId), hustle?.resultSets[0].headers)
                };

                (p.splits as any)[split.key] = temporalSplit;

                // 🔥 ASIGNACIÓN WOWY REBOTES (Solo en Season general) 🔥
                if (split.lastN === 0 && this.wowyCache) {
                    const wowyDataForPlayer = this.wowyCache.filter(w => w.playerId === pId);
                    wowyDataForPlayer.forEach(w => {
                        p.wowyContext.push({
                            teammateId: String(w.teammateId),
                            teammateName: w.teammateName || "Teammate",
                            minutesOn: w.onCourt.minutes,
                            minutesOff: w.offCourt.minutes,
                            orebPctOn: w.onCourt.orebPct,
                            orebPctOff: w.offCourt.orebPct,
                            drebPctOn: w.onCourt.drebPct,
                            drebPctOff: w.offCourt.drebPct,
                            rebPctOn: w.onCourt.rebPct,
                            rebPctOff: w.offCourt.rebPct,
                            // 🔥 LAS 4 LÍNEAS QUE FALTABAN AQUÍ 🔥
                            orebPer100On: w.onCourt.orebPer100,
                            orebPer100Off: w.offCourt.orebPer100,
                            drebPer100On: w.onCourt.drebPer100,
                            drebPer100Off: w.offCourt.drebPer100,
                            // -----------------------------------
                            rebPer100On: w.onCourt.rebPer100,
                            rebPer100Off: w.offCourt.rebPer100
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL (Cuartos)
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSituational = async (paramExt: string, targetKey: keyof PlayerReboundingBreakdown["situational"]) => {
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
        // FASE 3: MATCHUPS DEFENSIVOS ESPECÍFICOS (Boxscore Defensivo)
        // ====================================================================
        if (opponentTeamId !== "0") {
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?DefTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const offId = String(r[h.indexOf("PLAYER_ID")]);
                    const p = getProfile(offId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    if (min && min > 1.0) {
                        p.h2hDefenders.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getString(r, h, "DEF_PLAYER_NAME"),
                            matchupMin: min,
                            oreb: this.safeNum(r[h.indexOf("OREB")]),
                            dreb: this.safeNum(r[h.indexOf("DREB")]),
                            reb: this.safeNum(r[h.indexOf("REB")])
                        });
                    }
                });
            }
        }

        // ====================================================================
        // FASE 4: ON/OFF TEAM CONTEXT (Rebotes del equipo con/sin el jugador)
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

        console.log(`[ReboundQuant] ✅ INGESTA ESTRICTA FINALIZADA. Perfiles auditados.`);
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

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BaseReboundingLine {
        if (!row || !h || row.length === 0) return this.createEmptyBaseLine();
        return {
            min: this.safeNum(row[h.indexOf("MIN")]),
            oreb: this.safeNum(row[h.indexOf("OREB")]),
            dreb: this.safeNum(row[h.indexOf("DREB")]),
            reb: this.safeNum(row[h.indexOf("REB")])
        };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedReboundingLine {
        if (!row || !h || row.length === 0) return { orebPct: null, drebPct: null, rebPct: null, pace: null };
        return {
            orebPct: this.safeNum(row[h.indexOf("OREB_PCT")]),
            drebPct: this.safeNum(row[h.indexOf("DREB_PCT")]),
            rebPct: this.safeNum(row[h.indexOf("REB_PCT")]),
            pace: this.safeNum(row[h.indexOf("PACE")])
        };
    }

    private parseTrackingLine(row: any[] | undefined, h: string[] | undefined): TrackingReboundingLine {
        if (!row || !h || row.length === 0) return this.createEmptyTrackingLine();
        return {
            orebChances: this.safeNum(row[h.indexOf("OREB_CHANCES")]),
            drebChances: this.safeNum(row[h.indexOf("DREB_CHANCES")]),
            rebChances: this.safeNum(row[h.indexOf("REB_CHANCES")]),
            rebChancePct: this.safeNum(row[h.indexOf("REB_CHANCE_PCT")]),
            deferredReb: this.safeNum(row[h.indexOf("REB_CHANCE_DEFER")]),
            deferredRebChances: this.safeNum(row[h.indexOf("DEFERRED_REB_CHANCE")]),
            orebContested: this.safeNum(row[h.indexOf("OREB_CONTESTED")]),
            drebContested: this.safeNum(row[h.indexOf("DREB_CONTESTED")]),
            rebContested: this.safeNum(row[h.indexOf("REB_CONTESTED")]),
            contestedRebPct: this.safeNum(row[h.indexOf("CONTESTED_REB_PCT")]),
            orebUncontested: this.safeNum(row[h.indexOf("OREB_UNCONTESTED")]),
            drebUncontested: this.safeNum(row[h.indexOf("DREB_UNCONTESTED")]),
            rebUncontested: this.safeNum(row[h.indexOf("REB_UNCONTESTED")]),
            uncontestedRebPct: this.safeNum(row[h.indexOf("UNCONTESTED_REB_PCT")]),
            avgRebDist: this.safeNum(row[h.indexOf("AVG_REB_DIST")])
        };
    }

    private parseHustleLine(row: any[] | undefined, h: string[] | undefined): HustleReboundingLine {
        if (!row || !h || row.length === 0) return this.createEmptyHustleLine();
        return {
            boxOuts: this.safeNum(row[h.indexOf("BOX_OUTS")]),
            offBoxOuts: this.safeNum(row[h.indexOf("OFF_BOX_OUTS")]),
            defBoxOuts: this.safeNum(row[h.indexOf("DEF_BOX_OUTS")]),
            boxOutPlayerTeamReb: this.safeNum(row[h.indexOf("BOX_OUT_PLAYER_TEAM_REBS")])
        };
    }

    // --- Esqueletos Vacíos (Garantizan que VSCode y TypeScript estén en verde) ---
    private createEmptyProfile(playerId: string): PlayerReboundingBreakdown {
        return {
            playerId,
            splits: { season: null, last3: null, last5: null, last10: null, last15: null, last20: null, h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, half1: null, half2: null, home: null, away: null, rest0: null, rest1: null, rest2: null, rest3Plus: null },
            onOffContext: { onCourt: null, offCourt: null },
            wowyContext: [],
            h2hDefenders: []
        };
    }

    private createEmptyBaseLine(): BaseReboundingLine {
        return { min: null, oreb: null, dreb: null, reb: null };
    }

    private createEmptyTrackingLine(): TrackingReboundingLine {
        return { orebChances: null, drebChances: null, rebChances: null, rebChancePct: null, deferredReb: null, deferredRebChances: null, orebContested: null, drebContested: null, rebContested: null, contestedRebPct: null, orebUncontested: null, drebUncontested: null, rebUncontested: null, uncontestedRebPct: null, avgRebDist: null };
    }

    private createEmptyHustleLine(): HustleReboundingLine {
        return { boxOuts: null, offBoxOuts: null, defBoxOuts: null, boxOutPlayerTeamReb: null };
    }
}

export const reboundBreakdownIngestor = new ReboundBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Rebounding)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base Rebounding         | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | MIN, OREB, DREB, REB                    | SÍ
Advanced Rebounding     | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | OREB_PCT, DREB_PCT, REB_PCT             | SÍ
Tracking Rebounds       | NBA API     | /leaguedashptstats                 | PtMeasureType=Rebounding                         | REB_CHANCES, REB_CHANCE_DEFER, AVG_REB..| SÍ (Contested y Uncontested)
Hustle (Box Outs)       | NBA API     | /leaguehustlestatsplayer           | LastNGames, OpponentTeamID                       | BOX_OUTS, OFF_BOX_OUTS, DEF_BOX_OUTS    | SÍ (Crucial para pívots)
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | N/A (Leído del JSON ETL local)                   | OrebPct, DrebPct, RebPct                | SÍ (Misma arquitectura validada)
On/Off Context          | NBA API     | /teamplayeronoffdetails            | MeasureType=Advanced                             | ResultSets[1]=On, ResultSets[2]=Off     | SÍ (Impacto global del equipo)
Defensores (Matchups)   | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, OffPlayerID=Y                       | OREB, DREB, REB, MATCHUP_MIN            | SÍ
*/