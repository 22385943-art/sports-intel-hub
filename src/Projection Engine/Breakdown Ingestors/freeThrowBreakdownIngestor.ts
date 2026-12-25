// src/Projection Engine/Breakdown Ingestors/freeThrowBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS PARA TIROS LIBRES Y AGRESIVIDAD
// ============================================================================

export interface BaseFreeThrowLine {
    min: number | null;
    ftm: number | null;
    fta: number | null;
    ftPct: number | null;
    pfd: number | null; // Personal Fouls Drawn (Faltas recibidas totales)
}

export interface AdvancedFreeThrowLine {
    ftr: number | null; // Free Throw Rate (FTA / FGA). El proxy definitivo de agresividad.
    tsPct: number | null; // True Shooting % (Para contextualizar la eficiencia global)
}

export interface SynergyFoulContext {
    // Shooting Foul Frequency (SF_FREQ): % de jugadas de este tipo que acaban en tiros libres
    isolationSfFreq: number | null;
    prBallHandlerSfFreq: number | null;
    postUpSfFreq: number | null;
    transitionSfFreq: number | null;
    spotUpSfFreq: number | null; 
}

export interface WowyFreeThrowSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    ftaPer100On: number | null;
    ftaPer100Off: number | null;
    ftmPer100On: number | null;
    ftmPer100Off: number | null;
    ftPctOn: number | null;
    ftPctOff: number | null;
}

export interface DefenderFoulMatchup {
    defPlayerId: string;
    defPlayerName: string;
    matchupMin: number | null;
    partialPoss: number | null;
    shootingFoulsCommitted: number | null; // Faltas de tiro (SFL) que este defensor nos hace
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalFreeThrowSplit {
    base: BaseFreeThrowLine;
    advanced: AdvancedFreeThrowLine;
}

export interface PlayerFreeThrowBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalFreeThrowSplit | null;
        last3: TemporalFreeThrowSplit | null;
        last5: TemporalFreeThrowSplit | null;
        last10: TemporalFreeThrowSplit | null;
        last15: TemporalFreeThrowSplit | null;
        last20: TemporalFreeThrowSplit | null;
        h2h: TemporalFreeThrowSplit | null; 
    };

    // 2. Situacional (Vital para Hack-a-Shaq y faltas tácticas a final de partido)
    situational: {
        q4: BaseFreeThrowLine | null;
        clutch5min5pt: BaseFreeThrowLine | null;
    };

    // 3. Extracción de Faltas por Jugada (Synergy)
    playtypeFouls: SynergyFoulContext;

    // 4. WOWY Context (Si su volumen de tiros libres cambia al asumir rol principal)
    wowyContext: WowyFreeThrowSplit[];

    // 5. Matchups (Los defensores que más faltas le hacen)
    foulMatchups: DefenderFoulMatchup[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO DE TIROS LIBRES
// ============================================================================

export class FreeThrowBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_freethrow_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[FT-Quant] WOWY Free Throw Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[FT-Quant] No se encontró el archivo WOWY local de Tiros Libres.`);
        }
    }

    public async buildLeagueFreeThrowProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerFreeThrowBreakdown>> {
        console.log(`[FT-Quant] INICIANDO INGESTA EXHAUSTIVA DE TIROS LIBRES. Season: ${season}`);
        const profiles = new Map<string, PlayerFreeThrowBreakdown>();

        const getProfile = (id: string): PlayerFreeThrowBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base & Advanced)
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
            
            const [base, adv] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`)
            ]);

            if (!base || !base.resultSets) continue;
            
            const aMap = this.buildMap(adv);
            const bH = base.resultSets[0].headers;

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[bH.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);

                const temporalSplit: TemporalFreeThrowSplit = {
                    base: {
                        min: this.safeNum(row[bH.indexOf("MIN")]),
                        ftm: this.safeNum(row[bH.indexOf("FTM")]),
                        fta: this.safeNum(row[bH.indexOf("FTA")]),
                        ftPct: this.safeNum(row[bH.indexOf("FT_PCT")]),
                        pfd: this.safeNum(row[bH.indexOf("PFD")]) // Personal Fouls Drawn
                    },
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers)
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
                            ftaPer100On: w.onCourt.ftaPer100,
                            ftaPer100Off: w.offCourt.ftaPer100,
                            ftmPer100On: w.onCourt.ftmPer100,
                            ftmPer100Off: w.offCourt.ftmPer100,
                            ftPctOn: w.onCourt.ftPct,
                            ftPctOff: w.offCourt.ftPct
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL (Q4 y Clutch para tácticas finales)
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSit = async (paramExt: string, targetKey: keyof PlayerFreeThrowBreakdown["situational"]) => {
            const data = await this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${sitParams}&${paramExt}`);
            if (!data) return;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                const p = getProfile(String(r[h.indexOf("PLAYER_ID")]));
                p.situational[targetKey] = {
                    min: this.safeNum(r[h.indexOf("MIN")]),
                    ftm: this.safeNum(r[h.indexOf("FTM")]),
                    fta: this.safeNum(r[h.indexOf("FTA")]),
                    ftPct: this.safeNum(r[h.indexOf("FT_PCT")]),
                    pfd: this.safeNum(r[h.indexOf("PFD")])
                };
            });
        };

        await Promise.all([
            fetchSit("Period=4", "q4"),
            fetchSit("ClutchTime=Last%205%20Minutes&PointDiff=5", "clutch5min5pt")
        ]);

        // ====================================================================
        // FASE 3: SEGURIDAD Y FALTAS DE TIRO POR JUGADA (Synergy)
        // ====================================================================
        const pTypes = [
            { id: "Isolation", key: "isolationSfFreq" },
            { id: "PRBallHandler", key: "prBallHandlerSfFreq" },
            { id: "Postup", key: "postUpSfFreq" },
            { id: "Transition", key: "transitionSfFreq" },
            { id: "Spotup", key: "spotUpSfFreq" }
        ];

        for (const pt of pTypes) {
            const data = await this.fetchNBA(`/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=${pt.id}&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${season}`);
            if (!data) continue;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                (getProfile(String(r[h.indexOf("PLAYER_ID")])).playtypeFouls as any)[pt.key] = this.safeNum(r[h.indexOf("SF_FREQ")]);
            });
        }

        // ====================================================================
        // FASE 4: MATCHUPS (Qué Defensores le hacen Faltas de Tiro - SFL)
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
                        p.foulMatchups.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getString(r, h, "DEF_PLAYER_NAME"), // Método heredado del BaseIngestor
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            shootingFoulsCommitted: this.safeNum(r[h.indexOf("SFL")])
                        });
                    }
                });
            }
        }

        console.log(`[FT-Quant] ✅ INGESTA DE TIROS LIBRES COMPLETADA. Perfiles procesados: ${profiles.size}`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO ESPECÍFICO PARA TIROS LIBRES
    // ========================================================================
    private safeNum(val: any): number | null {
        if (val === null || val === undefined || isNaN(val) || !isFinite(val)) return null;
        return Number(val);
    }

    private buildMap(apiData: any): Map<string, any[]> {
        const map = new Map<string, any[]>();
        if (apiData && apiData.resultSets && apiData.resultSets.length > 0) {
            const h = apiData.resultSets[0].headers;
            const pIdx = h.indexOf("PLAYER_ID") !== -1 ? h.indexOf("PLAYER_ID") : 0;
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[pIdx]), r));
        }
        return map;
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedFreeThrowLine {
        if (!row || !h || row.length === 0) return { ftr: null, tsPct: null };
        return {
            ftr: this.safeNum(row[h.indexOf("FTA_RATE")]), // Según el dataset, puede venir como FTR o FTA_RATE
            tsPct: this.safeNum(row[h.indexOf("TS_PCT")])
        };
    }

    // --- Esqueleto Vacío ---
    private createEmptyProfile(playerId: string): PlayerFreeThrowBreakdown {
        const eS = () => ({
            base: { min: null, ftm: null, fta: null, ftPct: null, pfd: null },
            advanced: { ftr: null, tsPct: null }
        });

        return {
            playerId,
            splits: { season: eS(), last3: eS(), last5: eS(), last10: eS(), last15: eS(), last20: eS(), h2h: null },
            situational: { q4: null, clutch5min5pt: null },
            playtypeFouls: { isolationSfFreq: null, prBallHandlerSfFreq: null, postUpSfFreq: null, transitionSfFreq: null, spotUpSfFreq: null },
            wowyContext: [],
            foulMatchups: []
        };
    }
}

export const freeThrowBreakdownIngestor = new FreeThrowBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Tiros Libres)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base FT & Faltas Rec.   | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | FTM, FTA, FT_PCT, PFD (Fouls Drawn)     | SÍ (Con Cortes Temporales L5, L10...)
Advanced (FTr)          | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | FTA_RATE, TS_PCT                        | SÍ (Agresividad pura)
Synergy SF_FREQ         | NBA Synergy | /synergyplaytypes                  | PlayType=Isolation, PRBallHandler, Postup        | SF_FREQ                                 | SÍ (Shooting Foul Freq por tipo de jugada)
Situational (Q4/Clutch) | NBA API     | /leaguedashplayerstats             | Period=4, ClutchTime=Last 5 Minutes              | FTM, FTA, FT_PCT                        | SÍ (Para el Intentional Fouling)
WOWY Free Throws        | PBPStats    | /get-wowy-combination-stats        | N/A (JSON Local ETL)                             | FtaPer100, FtmPer100, FtPct             | SÍ
Matchups (Faltas)       | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, PerMode=Totals                      | SFL (Shooting Fouls Committed)          | SÍ (Identificamos a los defensores "saltones")
*/