// src/Projection Engine/Breakdown Ingestors/assistBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS
// ============================================================================

export interface BasePlaymakingLine {
    min: number | null;
    ast: number | null;
    tov: number | null;
    astToRatio: number | null; 
}

export interface AdvancedPlaymakingLine {
    astPct: number | null;
    tovPct: number | null;
    astRatio: number | null;
    usgPct: number | null;   
    pace: number | null;
}

export interface PassingTracking {
    touches: number | null;
    timeOfPoss: number | null;
    passesMade: number | null;
    passesReceived: number | null;
    ast: number | null;
    potentialAst: number | null;   
    secondaryAst: number | null;   
    astPtsCreated: number | null;  
    astAdj: number | null;         
    astToPassPct: number | null;
    
    // 🔥 DERIVACIONES MATEMÁTICAS CUANTITATIVAS 🔥
    ast3pmDerived: number | null;  // Triples Asistidos
    ast2pmDerived: number | null;  // Tiros de 2 Asistidos
    ftAstDerived: number | null;   // Faltas de tiro generadas por pases de este jugador
}

// 🔥 NUEVO: INTERFAZ WOWY ESTRICTA (Basada en PBPStats) 🔥
export interface WowyPlaymakingSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    astPer100On: number | null;
    astPer100Off: number | null;
    tovPer100On: number | null;
    tovPer100Off: number | null;
    astPctOn: number | null;
    astPctOff: number | null;
    usgPctOn: number | null;
    usgPctOff: number | null;
}

export interface TeammateReceiver {
    teammatePlayerId: string;
    teammateName: string;
    passesReceivedFromPlayer: number | null;
    astReceivedFromPlayer: number | null;
    fgm: number | null; fga: number | null; fgPct: number | null;
    fg3m: number | null; fg3a: number | null; fg3Pct: number | null;
}

export interface PlaytypeSecurity {
    isolationTovFreq: number | null;
    prBallHandlerTovFreq: number | null;
    postUpTovFreq: number | null;
    transitionTovFreq: number | null;
}

export interface DefenderPlaymakingMatchup {
    defPlayerId: string;
    defPlayerName: string;
    matchupMin: number | null;
    partialPoss: number | null;
    astAllowed: number | null;
    tovForced: number | null;
}

export interface TemporalPlaymakingSplit {
    base: BasePlaymakingLine;
    advanced: AdvancedPlaymakingLine;
    passing: PassingTracking;
}

export interface PlayerPlaymakingBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales Base
    splits: {
        season: TemporalPlaymakingSplit | null;
        last3: TemporalPlaymakingSplit | null;
        last5: TemporalPlaymakingSplit | null;
        last10: TemporalPlaymakingSplit | null;
        last15: TemporalPlaymakingSplit | null;
        last20: TemporalPlaymakingSplit | null;
        h2h: TemporalPlaymakingSplit | null;
    };

    // 2. Situacional (Cuartos y Descanso)
    situational: {
        q1: BasePlaymakingLine | null; q2: BasePlaymakingLine | null; 
        q3: BasePlaymakingLine | null; q4: BasePlaymakingLine | null;
        clutch5min5pt: BasePlaymakingLine | null;
        rest0days: BasePlaymakingLine | null; rest1day: BasePlaymakingLine | null;
        rest2days: BasePlaymakingLine | null; rest3Plus: BasePlaymakingLine | null;
    };

    // 3. Seguridad de Balón (TOV Freq por Jugada)
    security: PlaytypeSecurity;

    // 4. Passing Network (Con quién se asocia)
    passingNetwork: TeammateReceiver[];

    // 5. WOWY (El impacto de la ausencia de sus compañeros)
    wowyContext: WowyPlaymakingSplit[];

    // 6. Matchups Individuales
    h2hDefenders: DefenderPlaymakingMatchup[];
}

// ============================================================================
// 2. EL INGESTOR DE ASISTENCIAS
// ============================================================================

export class AssistBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    // Precargamos los datos WOWY locales generados por nuestro ETL de Node.js
    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_playmaking_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[AssistQuant] WOWY PBPStats Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[AssistQuant] No se encontró el archivo WOWY local.`);
        }
    }

    public async buildLeaguePlaymakingProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerPlaymakingBreakdown>> {
        console.log(`[AssistQuant] INICIANDO INGESTA EXHAUSTIVA DE PLAYMAKING. Season: ${season}`);
        const profiles = new Map<string, PlayerPlaymakingBreakdown>();

        const getProfile = (id: string): PlayerPlaymakingBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Adv, Passing, Possessions)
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
            
            const [base, adv, pass, poss] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=Passing&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=Possessions&${params}`)
            ]);

            if (!base || !base.resultSets) continue;

            const aMap = this.buildMap(adv);
            const paMap = this.buildMap(pass);
            const poMap = this.buildMap(poss);
            const bH = base.resultSets[0].headers;

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[bH.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                
                (p.splits as any)[split.key] = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    passing: this.parsePassingAndMathDerivations(paMap.get(pId), pass?.resultSets[0].headers, poMap.get(pId), poss?.resultSets[0].headers)
                };

                // Asignamos el WOWY solo en el split de Season general
                if (split.lastN === 0 && this.wowyCache) {
                    const wowySplits = this.wowyCache.filter(w => w.playerId === pId);
                    wowySplits.forEach(w => {
                        p.wowyContext.push({
                            teammateId: String(w.teammateId),
                            teammateName: "Teammate", // Extraído externamente
                            minutesOn: w.onCourt.minutes,
                            minutesOff: w.offCourt.minutes,
                            astPer100On: w.onCourt.astPer100,
                            astPer100Off: w.offCourt.astPer100,
                            tovPer100On: w.onCourt.tovPer100,
                            tovPer100Off: w.offCourt.tovPer100,
                            astPctOn: w.onCourt.astPct,
                            astPctOff: w.offCourt.astPct,
                            usgPctOn: w.onCourt.usgPct,
                            usgPctOff: w.offCourt.usgPct
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL Y SEGURIDAD
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSit = async (paramExt: string, key: keyof PlayerPlaymakingBreakdown["situational"]) => {
            const data = await this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${sitParams}&${paramExt}`);
            if (!data) return;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                getProfile(String(r[h.indexOf("PLAYER_ID")])).situational[key] = this.parseBaseLine(r, h);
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
            { id: "Transition", key: "transitionTovFreq" }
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
        // FASE 3: MATCHUPS DEFENSIVOS
        // ====================================================================
        if (opponentTeamId !== "0") {
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?DefTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    if (min && min > 2.0) {
                        getProfile(String(r[h.indexOf("PLAYER_ID")])).h2hDefenders.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getString(r, h, "DEF_PLAYER_NAME"),
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            astAllowed: this.safeNum(r[h.indexOf("AST")]),
                            tovForced: this.safeNum(r[h.indexOf("TOV")])
                        });
                    }
                });
            }
        }

        console.log(`[AssistQuant] ✅ INGESTA DE PLAYMAKING COMPLETADA. Perfiles auditados: ${profiles.size}`);
        return profiles;
    }

    // ====================================================================
    // FASE 4: PASSING NETWORK (Llamada específica por jugador activo)
    // ====================================================================
    public async ingestTeammatePassingNetwork(playerId: string, season: string, profile: PlayerPlaymakingBreakdown): Promise<void> {
        const prms = `PlayerID=${playerId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`;
        const data = await this.fetchNBA(`/playerdashptpass?${prms}`);
        
        if (data && data.resultSets && data.resultSets[0]) {
            const h = data.resultSets[0].headers;
            const network: TeammateReceiver[] = [];
            
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                const passes = this.safeNum(r[h.indexOf("PASS")]);
                if (passes && passes > 5) { 
                    network.push({
                        teammatePlayerId: String(r[h.indexOf("PASS_TO")]),
                        teammateName: this.getString(r, h, "PASS_TEAMMATE_PLAYER_NAME") || this.getString(r, h, "PASS_TEAMMATE"),
                        passesReceivedFromPlayer: passes,
                        astReceivedFromPlayer: this.safeNum(r[h.indexOf("AST")]),
                        fgm: this.safeNum(r[h.indexOf("FGM")]), fga: this.safeNum(r[h.indexOf("FGA")]),
                        fgPct: this.safePct(this.safeNum(r[h.indexOf("FGM")]), this.safeNum(r[h.indexOf("FGA")])),
                        fg3m: this.safeNum(r[h.indexOf("FG3M")]), fg3a: this.safeNum(r[h.indexOf("FG3A")]),
                        fg3Pct: this.safePct(this.safeNum(r[h.indexOf("FG3M")]), this.safeNum(r[h.indexOf("FG3A")]))
                    });
                }
            });
            profile.passingNetwork = network.sort((a, b) => (b.passesReceivedFromPlayer || 0) - (a.passesReceivedFromPlayer || 0));
        }
    }

    // ========================================================================
    // PARSEO MATEMÁTICO (Extrayendo el oro de la API)
    // ========================================================================
    private parsePassingAndMathDerivations(paR: any[] | undefined, paH: string[] | undefined, poR: any[] | undefined, poH: string[] | undefined): PassingTracking {
        const t: PassingTracking = { touches: null, timeOfPoss: null, passesMade: null, passesReceived: null, ast: null, potentialAst: null, secondaryAst: null, astPtsCreated: null, astAdj: null, astToPassPct: null, ast3pmDerived: null, ast2pmDerived: null, ftAstDerived: null };
        
        if (poR && poH) {
            t.touches = this.safeNum(poR[poH.indexOf("TOUCHES")]);
            t.timeOfPoss = this.safeNum(poR[poH.indexOf("TIME_OF_POSS")]);
        }
        
        if (paR && paH) {
            t.passesMade = this.safeNum(paR[paH.indexOf("PASSES_MADE")]); t.passesReceived = this.safeNum(paR[paH.indexOf("PASSES_RECEIVED")]);
            const ast = this.safeNum(paR[paH.indexOf("AST")]); const ptsCreated = this.safeNum(paR[paH.indexOf("AST_POINTS_CREATED")]);
            const secAst = this.safeNum(paR[paH.indexOf("SECONDARY_AST")]); const astAdj = this.safeNum(paR[paH.indexOf("AST_ADJ")]);
            
            t.ast = ast; t.astPtsCreated = ptsCreated; t.potentialAst = this.safeNum(paR[paH.indexOf("POTENTIAL_AST")]);
            t.secondaryAst = secAst; t.astAdj = astAdj; t.astToPassPct = this.safeNum(paR[paH.indexOf("AST_TO_PASS_PCT")]);

            // Sistema de Ecuaciones (Asistencias de 3 vs 2)
            if (ast !== null && ptsCreated !== null) {
                const ast3 = Math.max(0, ptsCreated - (2 * ast));
                t.ast3pmDerived = ast3;
                t.ast2pmDerived = Math.max(0, ast - ast3);
            }
            // Asistencias Ajustadas menos Secundarias y Asistencias Normales = Free Throw Assists
            if (astAdj !== null && ast !== null && secAst !== null) {
                t.ftAstDerived = Math.max(0, astAdj - ast - secAst);
            }
        }
        return t;
    }

    private safeNum(val: any): number | null {
        if (val === null || val === undefined || isNaN(val) || !isFinite(val)) return null;
        return Number(val);
    }

    private safePct(made: number | null, att: number | null): number | null {
        if (made === null || att === null || att === 0) return null;
        if (made > att) return 1.0; 
        return made / att;
    }

    private buildMap(apiData: any): Map<string, any[]> {
        const map = new Map<string, any[]>();
        if (apiData && apiData.resultSets && apiData.resultSets.length > 0) {
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[0]), r));
        }
        return map;
    }

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BasePlaymakingLine {
        if (!row || !h || row.length === 0) return { min: null, ast: null, tov: null, astToRatio: null };
        return { min: this.safeNum(row[h.indexOf("MIN")]), ast: this.safeNum(row[h.indexOf("AST")]), tov: this.safeNum(row[h.indexOf("TOV")]), astToRatio: this.safeNum(row[h.indexOf("AST_TO")]) };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedPlaymakingLine {
        if (!row || !h || row.length === 0) return { astPct: null, tovPct: null, astRatio: null, usgPct: null, pace: null };
        return { astPct: this.safeNum(row[h.indexOf("AST_PCT")]), tovPct: this.safeNum(row[h.indexOf("TM_TOV_PCT")]), astRatio: this.safeNum(row[h.indexOf("AST_RATIO")]), usgPct: this.safeNum(row[h.indexOf("USG_PCT")]), pace: this.safeNum(row[h.indexOf("PACE")]) };
    }

    private createEmptyProfile(playerId: string): PlayerPlaymakingBreakdown {
        const eS = (): TemporalPlaymakingSplit => ({ base: { min: null, ast: null, tov: null, astToRatio: null }, advanced: { astPct: null, tovPct: null, astRatio: null, usgPct: null, pace: null }, passing: { touches: null, timeOfPoss: null, passesMade: null, passesReceived: null, ast: null, potentialAst: null, secondaryAst: null, astPtsCreated: null, astAdj: null, astToPassPct: null, ast3pmDerived: null, ast2pmDerived: null, ftAstDerived: null } });
        return {
            playerId,
            splits: { season: eS(), last3: eS(), last5: eS(), last10: eS(), last15: eS(), last20: eS(), h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, clutch5min5pt: null, rest0days: null, rest1day: null, rest2days: null, rest3Plus: null },
            security: { isolationTovFreq: null, prBallHandlerTovFreq: null, postUpTovFreq: null, transitionTovFreq: null },
            passingNetwork: [], wowyContext: [], h2hDefenders: []
        };
    }
}

export const assistBreakdownIngestor = new AssistBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT / CÁLCULO                 | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|-----------------------------------------|--------------
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | AssistPct, AssistsPer100Possessions     | SÍ (Leído del JSON ETL local)
Puntos Generados / AST  | NBA API     | /leaguedashptstats (Passing)       | AST, AST_POINTS_CREATED                 | SÍ
Derivación 3PT Assists  | Sistema Ecs.| (AST_POINTS_CREATED) - (2*AST)     | N/A                                     | SÍ (Fórmula Quant Integrada)
Derivación FT Assists   | Fórmula     | AST_ADJ - AST - SECONDARY_AST      | N/A                                     | SÍ (Glosario oficial NBA Stats)
Touches & Time          | NBA API     | /leaguedashptstats (Possessions)   | TIME_OF_POSS, TOUCHES                   | SÍ (En todos los splits temporales L5, L10)
Passing Network         | NBA API     | /playerdashptpass                  | PASS_TO, FGM, FGA, FG3M                 | SÍ (Aislado en método individual anti-CORS)
Vulnerabilidad (TOV)    | NBA Synergy | /synergyplaytypes                  | TOV_FREQ (PlayType=Isolation, etc)      | SÍ
*/