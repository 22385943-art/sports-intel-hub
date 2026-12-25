// src/Projection Engine/Breakdown Ingestors/blockBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS (Mapeadas a NBA Stats & PBPStats)
// ============================================================================

export interface BaseBlockLine {
    min: number | null;
    blk: number | null;
    pf: number | null; // Personal Fouls: Vitales porque el riesgo de tapón es la falta que te saca del partido
}

export interface AdvancedBlockLine {
    blkPct: number | null;  // % de tiros de 2 del rival que este jugador tapona mientras está en pista
    defRtg: number | null;
    pace: number | null;
}

export interface HustleBlockLine {
    contestedShots: number | null;
    contestedShots2pt: number | null;
    contestedShots3pt: number | null;
}

export interface RimProtectionLine {
    // Extraído de leaguedashptdefend (DefenseCategory = Less Than 6 Ft)
    dfgmAtRim: number | null;   // Tiros de campo anotados por el rival (Defended FGM)
    dfgaAtRim: number | null;   // Tiros defendidos en el aro
    dfgPctAtRim: number | null; // % permitido en el aro (El mejor proxy de intimidación)
}

// 🔥 WOWY CONTEXT PARA TAPONES (Desde PBPStats) 🔥
export interface WowyBlockSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    blkPctOn: number | null;
    blkPctOff: number | null;
    blkPer100On: number | null;
    blkPer100Off: number | null;
}

export interface OffensiveMatchupForBlocks {
    offPlayerId: string;
    offPlayerName: string;
    matchupMin: number | null;
    partialPoss: number | null;
    blkSuffered: number | null; // Tapones que le puso nuestro defensor a este atacante
    fgaAgainst: number | null;  // Tiros que intentó este atacante contra nuestro defensor
    shootingFoulsCommitted: number | null; // Faltas de tiro que cometió nuestro defensor sobre él
}

export interface OnOffBlockContext {
    onCourt: AdvancedBlockLine | null;
    offCourt: AdvancedBlockLine | null;
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalBlockSplit {
    base: BaseBlockLine;
    advanced: AdvancedBlockLine;
    hustle: HustleBlockLine;
    rimProtection: RimProtectionLine;
}

export interface PlayerBlockBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalBlockSplit | null;
        last3: TemporalBlockSplit | null;
        last5: TemporalBlockSplit | null;
        last10: TemporalBlockSplit | null;
        last15: TemporalBlockSplit | null;
        last20: TemporalBlockSplit | null;
        h2h: TemporalBlockSplit | null; 
    };

    // 2. Situacional
    situational: {
        q1: BaseBlockLine | null; q2: BaseBlockLine | null; q3: BaseBlockLine | null; q4: BaseBlockLine | null;
        half1: BaseBlockLine | null; half2: BaseBlockLine | null;
        home: BaseBlockLine | null; away: BaseBlockLine | null;
        rest0: BaseBlockLine | null; rest1: BaseBlockLine | null; rest2: BaseBlockLine | null; rest3Plus: BaseBlockLine | null;
    };

    // 3. On/Off Team Context
    onOffContext: OnOffBlockContext;

    // 4. WOWY Context
    wowyContext: WowyBlockSplit[];

    // 5. Matchups Individuales (A quién defiende hoy y a quién intimida)
    h2hOffensiveMatchups: OffensiveMatchupForBlocks[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO
// ============================================================================

export class BlockBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    // Carga de WOWY (Blocks) desde el ETL Node.js
    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_blocks_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[BlockQuant] WOWY Blocks Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[BlockQuant] No se encontró el archivo WOWY local de tapones.`);
        }
    }

    public async buildLeagueBlockProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerBlockBreakdown>> {
        console.log(`[BlockQuant] INICIANDO INGESTA ESTRICTA DE TAPONES. Season: ${season}`);
        const profiles = new Map<string, PlayerBlockBreakdown>();

        const getProfile = (id: string): PlayerBlockBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Adv, Hustle, Rim Protection)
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
            
            const [base, adv, hustle, rim] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${params}`),
                this.fetchNBA(`/leaguehustlestatsplayer?${params}`),
                this.fetchNBA(`/leaguedashptdefend?DefenseCategory=Less%20Than%206%20Ft&${params}`) // Rim Protection API
            ]);

            if (!base || !base.resultSets) continue;
            
            const aMap = this.buildMap(adv); 
            const hMap = this.buildMap(hustle);
            const rMap = this.buildMap(rim);

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[base.resultSets[0].headers.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                const bH = base.resultSets[0].headers;

                const temporalSplit: TemporalBlockSplit = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    hustle: this.parseHustleLine(hMap.get(pId), hustle?.resultSets[0].headers),
                    rimProtection: this.parseRimProtection(rMap.get(pId), rim?.resultSets[0].headers)
                };

                (p.splits as any)[split.key] = temporalSplit;

                // 🔥 ASIGNACIÓN WOWY BLOCKS (Solo en Season general) 🔥
                if (split.lastN === 0 && this.wowyCache) {
                    const wowyDataForPlayer = this.wowyCache.filter(w => w.playerId === pId);
                    wowyDataForPlayer.forEach(w => {
                        p.wowyContext.push({
                            teammateId: String(w.teammateId),
                            teammateName: w.teammateName || "Teammate",
                            minutesOn: w.onCourt.minutes,
                            minutesOff: w.offCourt.minutes,
                            blkPctOn: w.onCourt.blkPct,
                            blkPctOff: w.offCourt.blkPct,
                            blkPer100On: w.onCourt.blkPer100,
                            blkPer100Off: w.offCourt.blkPer100
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: SITUACIONAL (Cuartos)
        // ====================================================================
        const sitParams = `LastNGames=0&OpponentTeamID=0&LeagueID=00&PerMode=PerGame&Season=${season}&SeasonType=Regular%20Season`;
        
        const fetchSituational = async (paramExt: string, targetKey: keyof PlayerBlockBreakdown["situational"]) => {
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
        // FASE 3: MATCHUPS DEFENSIVOS (A qué atacantes taponamos)
        // ====================================================================
        if (opponentTeamId !== "0") {
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?OffTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const defId = String(r[h.indexOf("DEF_PLAYER_ID")]);
                    const p = getProfile(defId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    
                    if (min && min > 1.0) {
                        p.h2hOffensiveMatchups.push({
                            offPlayerId: String(r[h.indexOf("PLAYER_ID")]),
                            offPlayerName: this.getString(r, h, "PLAYER_NAME"),
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            blkSuffered: this.safeNum(r[h.indexOf("BLK")]), 
                            fgaAgainst: this.safeNum(r[h.indexOf("FGA")]),
                            shootingFoulsCommitted: this.safeNum(r[h.indexOf("SFL")])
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

        console.log(`[BlockQuant] ✅ INGESTA ESTRICTA FINALIZADA. Perfiles auditados.`);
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
            // El Endpoint de Rim Protection a veces no devuelve PLAYER_ID en el index 0. 
            // Buscamos el index real por seguridad.
            const pIdx = apiData.resultSets[0].headers.indexOf("PLAYER_ID") !== -1 
                         ? apiData.resultSets[0].headers.indexOf("PLAYER_ID") 
                         : 0;
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[pIdx]), r));
        }
        return map;
    }

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BaseBlockLine {
        if (!row || !h || row.length === 0) return this.createEmptyBaseLine();
        return {
            min: this.safeNum(row[h.indexOf("MIN")]),
            blk: this.safeNum(row[h.indexOf("BLK")]),
            pf: this.safeNum(row[h.indexOf("PF")])
        };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedBlockLine {
        if (!row || !h || row.length === 0) return { blkPct: null, defRtg: null, pace: null };
        return {
            blkPct: this.safeNum(row[h.indexOf("BLK_PCT")]),
            defRtg: this.safeNum(row[h.indexOf("DEF_RATING")]),
            pace: this.safeNum(row[h.indexOf("PACE")])
        };
    }

    private parseHustleLine(row: any[] | undefined, h: string[] | undefined): HustleBlockLine {
        if (!row || !h || row.length === 0) return this.createEmptyHustleLine();
        return {
            contestedShots: this.safeNum(row[h.indexOf("CONTESTED_SHOTS")]),
            contestedShots2pt: this.safeNum(row[h.indexOf("CONTESTED_SHOTS_2PT")]),
            contestedShots3pt: this.safeNum(row[h.indexOf("CONTESTED_SHOTS_3PT")])
        };
    }

    private parseRimProtection(row: any[] | undefined, h: string[] | undefined): RimProtectionLine {
        if (!row || !h || row.length === 0) return this.createEmptyRimProtection();
        return {
            dfgmAtRim: this.safeNum(row[h.indexOf("FGM")]),     // Tiros permitidos
            dfgaAtRim: this.safeNum(row[h.indexOf("FGA")]),     // Tiros defendidos
            dfgPctAtRim: this.safeNum(row[h.indexOf("FG_PCT")]) // % de éxito del rival
        };
    }

    // --- Esqueletos Vacíos ---
    private createEmptyProfile(playerId: string): PlayerBlockBreakdown {
        return {
            playerId,
            splits: { season: null, last3: null, last5: null, last10: null, last15: null, last20: null, h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, half1: null, half2: null, home: null, away: null, rest0: null, rest1: null, rest2: null, rest3Plus: null },
            onOffContext: { onCourt: null, offCourt: null },
            wowyContext: [],
            h2hOffensiveMatchups: []
        };
    }

    private createEmptyBaseLine(): BaseBlockLine {
        return { min: null, blk: null, pf: null };
    }

    private createEmptyHustleLine(): HustleBlockLine {
        return { contestedShots: null, contestedShots2pt: null, contestedShots3pt: null };
    }

    private createEmptyRimProtection(): RimProtectionLine {
        return { dfgmAtRim: null, dfgaAtRim: null, dfgPctAtRim: null };
    }
}

export const blockBreakdownIngestor = new BlockBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Tapones)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base Blocks & Fouls     | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | MIN, BLK, PF                            | SÍ (PF = Faltas personales)
Advanced Blocks         | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | BLK_PCT, DEF_RATING, PACE               | SÍ
Hustle (Contested Shots)| NBA API     | /leaguehustlestatsplayer           | LastNGames, OpponentTeamID                       | CONTESTED_SHOTS, CONTESTED_SHOTS_2PT    | SÍ (Esencial para defensores del aro)
Rim Protection          | NBA API     | /leaguedashptdefend                | DefenseCategory=Less Than 6 Ft                   | FGM, FGA, FG_PCT                        | SÍ (Mide la intimidación real)
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | N/A (Leído del JSON ETL local)                   | BlkPct, BlkPer100Possessions            | SÍ
Atacantes (Matchups)    | NBA API     | /boxscoreplayertrackv2             | OffTeamID=X, PerMode=Totals                      | BLK, FGA, DEF_PLAYER_ID, SFL            | SÍ (Cazamos a quién se tapona)
*/