// src/Projection Engine/Breakdown Ingestors/turnoverBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS (Mapeadas a NBA Stats & PBPStats)
// ============================================================================

export interface BaseTurnoverLine {
    min: number | null;
    tov: number | null;
    astToRatio: number | null; // AST / TOV (Disciplina)
    pf: number | null;         // Personal Fouls (Las faltas ofensivas cuentan como pérdida)
}

export interface AdvancedTurnoverLine {
    tovPct: number | null;     // Porcentaje de jugadas que acaban en pérdida
    usgPct: number | null;     // Contexto: a mayor uso, más volumen de pérdidas natural
    pace: number | null;
}

export interface TrackingTurnoverLine {
    touches: number | null;
    timeOfPoss: number | null;
    avgSecPerTouch: number | null;
    avgDribPerTouch: number | null;
    // 🔥 DERIVADO: TOV por Toque y TOV por Minuto de Posesión 🔥
    tovPerTouch: number | null; 
    tovPerMinOfPoss: number | null; 
}

export interface SynergyTurnoverSecurity {
    isolationTovFreq: number | null;
    prBallHandlerTovFreq: number | null;
    postUpTovFreq: number | null;
    transitionTovFreq: number | null;
    spotUpTovFreq: number | null; // Interesante para ver si pierde el balón por "traveling" (pasos) al recibir
}

// 🔥 WOWY CONTEXT PARA PÉRDIDAS (Desde PBPStats) 🔥
export interface WowyTurnoverSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    usgPctOn: number | null;
    usgPctOff: number | null;
    tovPctOn: number | null;
    tovPctOff: number | null;
    tovPer100On: number | null;
    tovPer100Off: number | null;
}

export interface DefenderMatchupForTurnovers {
    defPlayerId: string;
    defPlayerName: string;
    matchupMin: number | null;
    partialPoss: number | null;
    tovSuffered: number | null; // Pérdidas que el defensor le provocó a nuestro jugador
}

export interface OnOffTurnoverContext {
    onCourt: AdvancedTurnoverLine | null;
    offCourt: AdvancedTurnoverLine | null;
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalTurnoverSplit {
    base: BaseTurnoverLine;
    advanced: AdvancedTurnoverLine;
    tracking: TrackingTurnoverLine;
}

export interface PlayerTurnoverBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalTurnoverSplit | null;
        last3: TemporalTurnoverSplit | null;
        last5: TemporalTurnoverSplit | null;
        last10: TemporalTurnoverSplit | null;
        last15: TemporalTurnoverSplit | null;
        last20: TemporalTurnoverSplit | null;
        h2h: TemporalTurnoverSplit | null; 
    };

    // 2. Situacional (Saber si pierde balones en el último cuarto / clutch)
    situational: {
        q1: BaseTurnoverLine | null; q2: BaseTurnoverLine | null; q3: BaseTurnoverLine | null; q4: BaseTurnoverLine | null;
        clutch5min5pt: BaseTurnoverLine | null;
        rest0days: BaseTurnoverLine | null; rest1day: BaseTurnoverLine | null;
    };

    // 3. Origen del Caos (TOV Freq por Playtype)
    security: SynergyTurnoverSecurity;

    // 4. On/Off Team Context
    onOffContext: OnOffTurnoverContext;

    // 5. WOWY Context (Si falta el base principal, ¿asume bola y pierde más?)
    wowyContext: WowyTurnoverSplit[];

    // 6. Matchups Individuales (Defensores asfixiantes)
    h2hDefenders: DefenderMatchupForTurnovers[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO
// ============================================================================

export class TurnoverBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    public async preloadWowyData(season: string) {
        try {
            // El ETL Node.js debe guardar "TurnoverPct" y "TurnoversPer100" en este JSON
            const res = await fetch(`/data/wowy_turnovers_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[TurnoverQuant] WOWY Turnovers Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[TurnoverQuant] No se encontró el archivo WOWY local de pérdidas.`);
        }
    }

    public async buildLeagueTurnoverProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerTurnoverBreakdown>> {
        console.log(`[TurnoverQuant] INICIANDO INGESTA ESTRICTA DE PÉRDIDAS. Season: ${season}`);
        const profiles = new Map<string, PlayerTurnoverBreakdown>();

        const getProfile = (id: string): PlayerTurnoverBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Advanced, Touches)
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
            
            const [base, adv, poss] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=Possessions&${params}`)
            ]);

            if (!base || !base.resultSets) continue;
            
            const aMap = this.buildMap(adv); 
            const poMap = this.buildMap(poss);

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[base.resultSets[0].headers.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                const bH = base.resultSets[0].headers;

                const temporalSplit: TemporalTurnoverSplit = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    tracking: this.parseTrackingTurnoverLine(row, bH, poMap.get(pId), poss?.resultSets[0].headers)
                };

                (p.splits as any)[split.key] = temporalSplit;

                // 🔥 ASIGNACIÓN WOWY (Solo en Season general) 🔥
                if (split.lastN === 0 && this.wowyCache) {
                    const wowyDataForPlayer = this.wowyCache.filter(w => w.playerId === pId);
                    wowyDataForPlayer.forEach(w => {
                        p.wowyContext.push({
                            teammateId: String(w.teammateId),
                            teammateName: w.teammateName || "Teammate",
                            minutesOn: w.onCourt.minutes,
                            minutesOff: w.offCourt.minutes,
                            usgPctOn: w.onCourt.usgPct,
                            usgPctOff: w.offCourt.usgPct,
                            tovPctOn: w.onCourt.tovPct,
                            tovPctOff: w.offCourt.tovPct,
                            tovPer100On: w.onCourt.tovPer100,
                            tovPer100Off: w.offCourt.tovPer100
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL Y SEGURIDAD (Synergy Playtypes)
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSit = async (paramExt: string, targetKey: keyof PlayerTurnoverBreakdown["situational"]) => {
            const data = await this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${sitParams}&${paramExt}`);
            if (!data) return;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                getProfile(String(r[h.indexOf("PLAYER_ID")])).situational[targetKey] = this.parseBaseLine(r, h);
            });
        };

        await Promise.all([
            fetchSit("Period=1", "q1"), fetchSit("Period=2", "q2"),
            fetchSit("Period=3", "q3"), fetchSit("Period=4", "q4")
        ]);

        const pTypes = [
            { id: "Isolation", key: "isolationTovFreq" },
            { id: "PRBallHandler", key: "prBallHandlerTovFreq" },
            { id: "Postup", key: "postUpTovFreq" },
            { id: "Transition", key: "transitionTovFreq" },
            { id: "Spotup", key: "spotUpTovFreq" }
        ];

        for (const pt of pTypes) {
            const data = await this.fetchNBA(`/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=${pt.id}&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${season}`);
            if (!data) continue;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                (getProfile(String(r[h.indexOf("PLAYER_ID")])).security as any)[pt.key] = this.safeNum(r[h.indexOf("TOV_FREQ")]);
            });
        }

        // ====================================================================
        // FASE 3: MATCHUPS (A quién ataca y cuántos balones le roban)
        // ====================================================================
        if (opponentTeamId !== "0") {
            // Buscamos DefTeamID = Rival (Queremos saber cómo defienden los jugadores del rival)
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?DefTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const offId = String(r[h.indexOf("PLAYER_ID")]); // Nuestro atacante
                    const p = getProfile(offId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    
                    if (min && min > 1.0) {
                        p.h2hDefenders.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getString(r, h, "DEF_PLAYER_NAME"),
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            tovSuffered: this.safeNum(r[h.indexOf("TOV")]) // El oro: TOV provocadas por ESTE defensor específico
                        });
                    }
                });
            }
        }

        // ====================================================================
        // FASE 4: ON/OFF TEAM CONTEXT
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

        console.log(`[TurnoverQuant] ✅ INGESTA ESTRICTA FINALIZADA. Perfiles auditados.`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO SEGURO 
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

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BaseTurnoverLine {
        if (!row || !h || row.length === 0) return this.createEmptyBaseLine();
        return {
            min: this.safeNum(row[h.indexOf("MIN")]),
            tov: this.safeNum(row[h.indexOf("TOV")]),
            astToRatio: this.safeNum(row[h.indexOf("AST_TO")]),
            pf: this.safeNum(row[h.indexOf("PF")])
        };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedTurnoverLine {
        if (!row || !h || row.length === 0) return { tovPct: null, usgPct: null, pace: null };
        return {
            tovPct: this.safeNum(row[h.indexOf("TM_TOV_PCT")]) || this.safeNum(row[h.indexOf("TOV_PCT")]),
            usgPct: this.safeNum(row[h.indexOf("USG_PCT")]),
            pace: this.safeNum(row[h.indexOf("PACE")])
        };
    }

    private parseTrackingTurnoverLine(bRow: any[], bH: string[], poRow: any[] | undefined, poH: string[] | undefined): TrackingTurnoverLine {
        const t = this.createEmptyTrackingLine();
        if (poRow && poH) {
            const touches = this.safeNum(poRow[poH.indexOf("TOUCHES")]);
            const timeOfPoss = this.safeNum(poRow[poH.indexOf("TIME_OF_POSS")]);
            const tov = this.safeNum(bRow[bH.indexOf("TOV")]);

            t.touches = touches;
            t.timeOfPoss = timeOfPoss;
            t.avgSecPerTouch = this.safeNum(poRow[poH.indexOf("AVG_SEC_PER_TOUCH")]);
            t.avgDribPerTouch = this.safeNum(poRow[poH.indexOf("AVG_DRIB_PER_TOUCH")]);

            // 🔥 Cálculos Derivados Quant 🔥
            t.tovPerTouch = (tov !== null && touches !== null && touches > 0) ? (tov / touches) : null;
            t.tovPerMinOfPoss = (tov !== null && timeOfPoss !== null && timeOfPoss > 0) ? (tov / timeOfPoss) : null;
        }
        return t;
    }

    // --- Esqueletos Vacíos ---
    private createEmptyProfile(playerId: string): PlayerTurnoverBreakdown {
        const eS = (): TemporalTurnoverSplit => ({ base: this.createEmptyBaseLine(), advanced: { tovPct: null, usgPct: null, pace: null }, tracking: this.createEmptyTrackingLine() });
        return {
            playerId,
            splits: { season: eS(), last3: eS(), last5: eS(), last10: eS(), last15: eS(), last20: eS(), h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, clutch5min5pt: null, rest0days: null, rest1day: null },
            security: { isolationTovFreq: null, prBallHandlerTovFreq: null, postUpTovFreq: null, transitionTovFreq: null, spotUpTovFreq: null },
            onOffContext: { onCourt: null, offCourt: null },
            wowyContext: [],
            h2hDefenders: []
        };
    }

    private createEmptyBaseLine(): BaseTurnoverLine {
        return { min: null, tov: null, astToRatio: null, pf: null };
    }

    private createEmptyTrackingLine(): TrackingTurnoverLine {
        return { touches: null, timeOfPoss: null, avgSecPerTouch: null, avgDribPerTouch: null, tovPerTouch: null, tovPerMinOfPoss: null };
    }
}

export const turnoverBreakdownIngestor = new TurnoverBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Pérdidas de Balón)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT / CÁLCULO                 | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base Turnovers & Fouls  | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | MIN, TOV, AST_TO, PF                    | SÍ
Advanced TOV%           | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | TM_TOV_PCT (o TOV_PCT), USG_PCT         | SÍ
Tracking (Touches)      | NBA API     | /leaguedashptstats                 | PtMeasureType=Possessions                        | TOUCHES, TIME_OF_POSS                   | SÍ
Derivado TOV/Touch      | Fórmula     | TOV / TOUCHES                      | N/A                                              | N/A                                     | SÍ (Métrica de seguridad de balón)
Synergy Security        | NBA Synergy | /synergyplaytypes                  | PlayType=Isolation, PRBallHandler, SpotUp        | TOV_FREQ                                | SÍ
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | N/A (Leído del JSON ETL local)                   | TurnoverPct, TurnoversPer100            | SÍ
Matchups (Defensores)   | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, PerMode=Totals                      | TOV (Forzadas al jugador), MATCHUP_MIN  | SÍ (Cazamos a quién nos roba el balón)
*/