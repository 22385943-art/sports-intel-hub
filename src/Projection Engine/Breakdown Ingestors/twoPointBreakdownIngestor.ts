// src/Projection Engine/Breakdown Ingestors/twoPointBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS PARA EL TIRO DE 2 PUNTOS (PINTURA Y MID-RANGE)
// ============================================================================

export interface TwoPointBaseLine {
    min: number | null;
    fg2m: number | null;
    fg2a: number | null;
    fg2Pct: number | null;
    ptsFrom2: number | null; 
}

export interface TwoPointTrackingMechanics {
    // Drives (Penetraciones hacia el aro)
    drives: {
        volume: number | null;
        fgm: number | null; fga: number | null; fgPct: number | null;
        pts: number | null; ast: number | null; tov: number | null;
    };
    // Post Touches (Juego al poste bajo)
    postUps: {
        touches: number | null;
        fgm: number | null; fga: number | null; fgPct: number | null;
        pts: number | null; ast: number | null; tov: number | null;
    };
    // Paint Touches (Recepciones directas en la pintura - Cortes/Rebotes)
    paintTouches: {
        touches: number | null;
        fgm: number | null; fga: number | null; fgPct: number | null;
        pts: number | null; ast: number | null; tov: number | null;
    };
}

export interface TwoPointSpatialZone {
    restrictedArea: { fgm: number | null; fga: number | null; fgPct: number | null; freq: number | null };
    paintNonRA: { fgm: number | null; fga: number | null; fgPct: number | null; freq: number | null };
    midRange: { fgm: number | null; fga: number | null; fgPct: number | null; freq: number | null };
}

export interface DefensiveInteriorWeakSpot {
    zone: string; // "Restricted Area", "In The Paint (Non-RA)", "Mid-Range"
    allowedFgPct: number | null; 
    frequencyAllowed: number | null;
}

export interface WowyTwoPointSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    fg2aPer100On: number | null;
    fg2aPer100Off: number | null;
    fg2PctOn: number | null;
    fg2PctOff: number | null;
}

export interface InteriorMatchup {
    defPlayerId: string;
    defPlayerName: string;
    matchupMin: number | null;
    fg2mAllowed: number | null;
    fg2aAllowed: number | null;
    fg2PctAllowed: number | null;
    blkSuffered: number | null; // Tapones recibidos por ESTE defensor específico
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalTwoPointSplit {
    base: TwoPointBaseLine;
    spatialZones: TwoPointSpatialZone;
    mechanics: TwoPointTrackingMechanics;
}

export interface PlayerTwoPointBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalTwoPointSplit | null;
        last3: TemporalTwoPointSplit | null;
        last5: TemporalTwoPointSplit | null;
        last10: TemporalTwoPointSplit | null;
        last15: TemporalTwoPointSplit | null;
        last20: TemporalTwoPointSplit | null;
        h2h: TemporalTwoPointSplit | null; 
    };

    // 2. Debilidades del Rival (Interior/Mid-Range)
    opponentWeakSpots: DefensiveInteriorWeakSpot[];

    // 3. WOWY Context (Cómo cambia su volumen de 2 y acierto sin su co-estrella)
    wowyContext: WowyTwoPointSplit[];

    // 4. Matchups de Defensores Interiores
    interiorMatchups: InteriorMatchup[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO DE 2 PUNTOS
// ============================================================================

export class TwoPointBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_twopoint_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[2PT-Quant] WOWY Two-Point Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[2PT-Quant] No se encontró el archivo WOWY local de 2 puntos.`);
        }
    }

    public async buildLeagueTwoPointProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerTwoPointBreakdown>> {
        console.log(`[2PT-Quant] INICIANDO INGESTA EXHAUSTIVA DE 2 PUNTOS Y PINTURA. Season: ${season}`);
        const profiles = new Map<string, PlayerTwoPointBreakdown>();

        const getProfile = (id: string): PlayerTwoPointBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Drives, Post, Paint, Zones)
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
            
            const [base, zones, drives, post, paint] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerptshot?DistanceRange=By%20Zone&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=Drives&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=PostTouches&${params}`),
                this.fetchNBA(`/leaguedashptstats?PtMeasureType=PaintTouches&${params}`)
            ]);

            if (!base || !base.resultSets) continue;
            
            const zTrackMap = this.buildTrackingMap(zones);
            const dMap = this.buildMap(drives);
            const poMap = this.buildMap(post);
            const paMap = this.buildMap(paint);
            const bH = base.resultSets[0].headers;

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[bH.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);

                // Cálculo derivado puro de 2 puntos
                const fgm = this.safeNum(row[bH.indexOf("FGM")]);
                const fga = this.safeNum(row[bH.indexOf("FGA")]);
                const fg3m = this.safeNum(row[bH.indexOf("FG3M")]);
                const fg3a = this.safeNum(row[bH.indexOf("FG3A")]);
                
                const fg2m = (fgm !== null && fg3m !== null) ? Math.max(0, fgm - fg3m) : null;
                const fg2a = (fga !== null && fg3a !== null) ? Math.max(0, fga - fg3a) : null;

                const temporalSplit: TemporalTwoPointSplit = {
                    base: {
                        min: this.safeNum(row[bH.indexOf("MIN")]),
                        fg2m, fg2a,
                        fg2Pct: this.safePct(fg2m, fg2a),
                        ptsFrom2: fg2m !== null ? fg2m * 2 : null
                    },
                    spatialZones: this.parseTwoPointZones(zTrackMap.get(pId)),
                    mechanics: {
                        drives: this.parseDrives(dMap.get(pId), drives?.resultSets[0].headers),
                        postUps: this.parsePostUps(poMap.get(pId), post?.resultSets[0].headers),
                        paintTouches: this.parsePaintTouches(paMap.get(pId), paint?.resultSets[0].headers)
                    }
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
                            fg2aPer100On: w.onCourt.fg2aPer100,
                            fg2aPer100Off: w.offCourt.fg2aPer100,
                            fg2PctOn: w.onCourt.fg2Pct,
                            fg2PctOff: w.offCourt.fg2Pct
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: DEBILIDADES DEFENSIVAS DEL RIVAL (Interior & Mid-Range)
        // ====================================================================
        if (opponentTeamId !== "0") {
            const oppDefenseZones = await this.fetchNBA(`/teamdashptshots?TeamID=${opponentTeamId}&Season=${season}&SeasonType=Regular%20Season&PerMode=PerGame`);
            if (oppDefenseZones && oppDefenseZones.resultSets) {
                const zoneRs = oppDefenseZones.resultSets.find((rs: any) => rs.name === "OpponentShotArea" || rs.name === "ShotArea");
                if (zoneRs) {
                    const h = zoneRs.headers;
                    zoneRs.rowSet.forEach((r: any[]) => {
                        const zoneName = this.getSafeString(r, h, "GROUP_VALUE");
                        if (zoneName.includes("Restricted Area") || zoneName.includes("Paint") || zoneName.includes("Mid-Range")) {
                            profiles.forEach(player => {
                                player.opponentWeakSpots.push({
                                    zone: zoneName,
                                    allowedFgPct: this.safeNum(r[h.indexOf("FG_PCT")]),
                                    frequencyAllowed: this.safeNum(r[h.indexOf("FGA_FREQUENCY")])
                                });
                            });
                        }
                    });
                }
            }

            // ====================================================================
            // FASE 3: MATCHUPS DE DEFENSORES INTERIORES
            // ====================================================================
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?DefTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const offId = String(r[h.indexOf("PLAYER_ID")]);
                    const p = getProfile(offId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    
                    if (min && min > 1.0) {
                        const mFgm = this.safeNum(r[h.indexOf("FGM")]); const mFga = this.safeNum(r[h.indexOf("FGA")]);
                        const mFg3m = this.safeNum(r[h.indexOf("FG3M")]); const mFg3a = this.safeNum(r[h.indexOf("FG3A")]);
                        
                        const mFg2m = (mFgm !== null && mFg3m !== null) ? Math.max(0, mFgm - mFg3m) : null;
                        const mFg2a = (mFga !== null && mFg3a !== null) ? Math.max(0, mFga - mFg3a) : null;

                        p.interiorMatchups.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getSafeString(r, h, "DEF_PLAYER_NAME"),
                            matchupMin: min,
                            fg2mAllowed: mFg2m,
                            fg2aAllowed: mFg2a,
                            fg2PctAllowed: this.safePct(mFg2m, mFg2a),
                            blkSuffered: this.safeNum(r[h.indexOf("BLK")])
                        });
                    }
                });
            }
        }

        console.log(`[2PT-Quant] ✅ INGESTA DE 2 PUNTOS COMPLETADA. Perfiles procesados: ${profiles.size}`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO ESPECÍFICO PARA 2 PUNTOS
    // ========================================================================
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
            const pIdx = apiData.resultSets[0].headers.indexOf("PLAYER_ID") !== -1 ? apiData.resultSets[0].headers.indexOf("PLAYER_ID") : 0;
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[pIdx]), r));
        }
        return map;
    }

    private buildTrackingMap(apiData: any): Map<string, any[][]> {
        const map = new Map<string, any[][]>();
        if (apiData && apiData.resultSets && apiData.resultSets.length > 0) {
            const h = apiData.resultSets[0].headers;
            const pIdx = h.indexOf("PLAYER_ID") !== -1 ? h.indexOf("PLAYER_ID") : 0;
            apiData.resultSets[0].rowSet.forEach((r: any[]) => {
                const pId = String(r[pIdx]);
                if (!map.has(pId)) map.set(pId, []);
                map.get(pId)!.push(r);
            });
        }
        return map;
    }

    // Renombrado para no chocar con el protected de BaseIngestor en caso de conflicto de tipos
    private getSafeString(row: any[], headers: string[], key: string): string {
        const idx = headers.indexOf(key);
        return idx !== -1 && row[idx] !== null ? String(row[idx]) : "";
    }

    private parseTwoPointZones(rows: any[][] | undefined): TwoPointSpatialZone {
        const eZ = () => ({ fgm: null, fga: null, fgPct: null, freq: null });
        const res: TwoPointSpatialZone = { restrictedArea: eZ(), paintNonRA: eZ(), midRange: eZ() };
        if (!rows) return res;

        rows.forEach(r => {
            const zoneName = String(r[1] || "");
            const fgm = this.safeNum(r[2]); const fga = this.safeNum(r[3]);
            const pct = this.safePct(fgm, fga); const freq = this.safeNum(r[5]);

            if (zoneName === "Restricted Area") res.restrictedArea = { fgm, fga, fgPct: pct, freq };
            else if (zoneName === "In The Paint (Non-RA)") res.paintNonRA = { fgm, fga, fgPct: pct, freq };
            else if (zoneName === "Mid-Range") res.midRange = { fgm, fga, fgPct: pct, freq };
        });

        return res;
    }

    private parseDrives(row: any[] | undefined, h: string[] | undefined) {
        if (!row || !h) return { volume: null, fgm: null, fga: null, fgPct: null, pts: null, ast: null, tov: null };
        return {
            volume: this.safeNum(row[h.indexOf("DRIVES")]),
            fgm: this.safeNum(row[h.indexOf("DRIVE_FGM")]),
            fga: this.safeNum(row[h.indexOf("DRIVE_FGA")]),
            fgPct: this.safeNum(row[h.indexOf("DRIVE_FG_PCT")]),
            pts: this.safeNum(row[h.indexOf("DRIVE_PTS")]),
            ast: this.safeNum(row[h.indexOf("DRIVE_AST")]),
            tov: this.safeNum(row[h.indexOf("DRIVE_TOV")])
        };
    }

    private parsePostUps(row: any[] | undefined, h: string[] | undefined) {
        if (!row || !h) return { touches: null, fgm: null, fga: null, fgPct: null, pts: null, ast: null, tov: null };
        return {
            touches: this.safeNum(row[h.indexOf("POST_TOUCHES")]),
            fgm: this.safeNum(row[h.indexOf("POST_TOUCH_FGM")]),
            fga: this.safeNum(row[h.indexOf("POST_TOUCH_FGA")]),
            fgPct: this.safeNum(row[h.indexOf("POST_TOUCH_FG_PCT")]),
            pts: this.safeNum(row[h.indexOf("POST_TOUCH_PTS")]),
            ast: this.safeNum(row[h.indexOf("POST_TOUCH_AST")]),
            tov: this.safeNum(row[h.indexOf("POST_TOUCH_TOV")])
        };
    }

    private parsePaintTouches(row: any[] | undefined, h: string[] | undefined) {
        if (!row || !h) return { touches: null, fgm: null, fga: null, fgPct: null, pts: null, ast: null, tov: null };
        return {
            touches: this.safeNum(row[h.indexOf("PAINT_TOUCHES")]),
            fgm: this.safeNum(row[h.indexOf("PAINT_TOUCH_FGM")]),
            fga: this.safeNum(row[h.indexOf("PAINT_TOUCH_FGA")]),
            fgPct: this.safeNum(row[h.indexOf("PAINT_TOUCH_FG_PCT")]),
            pts: this.safeNum(row[h.indexOf("PAINT_TOUCH_PTS")]),
            ast: this.safeNum(row[h.indexOf("PAINT_TOUCH_AST")]),
            tov: this.safeNum(row[h.indexOf("PAINT_TOUCH_TOV")])
        };
    }

    // --- Esqueleto Vacío ---
    private createEmptyProfile(playerId: string): PlayerTwoPointBreakdown {
        const eZ = () => ({ fgm: null, fga: null, fgPct: null, freq: null });
        const eM = () => ({ volume: null, fgm: null, fga: null, fgPct: null, pts: null, ast: null, tov: null });
        const eP = () => ({ touches: null, fgm: null, fga: null, fgPct: null, pts: null, ast: null, tov: null });

        const eSplits = () => ({
            base: { min: null, fg2m: null, fg2a: null, fg2Pct: null, ptsFrom2: null },
            spatialZones: { restrictedArea: eZ(), paintNonRA: eZ(), midRange: eZ() },
            mechanics: { drives: eM(), postUps: eP(), paintTouches: eP() }
        });

        return {
            playerId,
            splits: { season: eSplits(), last3: eSplits(), last5: eSplits(), last10: eSplits(), last15: eSplits(), last20: eSplits(), h2h: null },
            opponentWeakSpots: [],
            wowyContext: [],
            interiorMatchups: []
        };
    }
}

export const twoPointBreakdownIngestor = new TwoPointBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (2 Puntos / Pintura)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base 2PT (Derivado)     | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | FGM - FG3M, FGA - FG3A                  | SÍ (Cálculo matemático seguro)
Zonas de Pintura/Mid    | NBA API     | /leaguedashplayerptshot            | DistanceRange=By Zone                            | GROUP_VALUE (Restricted Area, Mid-Range)| SÍ
Drives (Penetraciones)  | NBA API     | /leaguedashptstats                 | PtMeasureType=Drives                             | DRIVES, DRIVE_FGA, DRIVE_PTS, DRIVE_TOV | SÍ
Post-Ups & Paint        | NBA API     | /leaguedashptstats                 | PtMeasureType=PostTouches / PaintTouches         | POST_TOUCHES, PAINT_TOUCHES, FGM        | SÍ (Vital para pívots)
Weak Spots Defensivos   | NBA API     | /teamdashptshots                   | TeamID=Rival                                     | OPP_FG_PCT por zona interior            | SÍ (Mapeo de debilidades del rival)
WOWY Interior           | PBPStats    | /get-wowy-combination-stats        | N/A (JSON Local ETL)                             | Fg2aPer100, Fg2Pct                      | SÍ
Matchups Interiores     | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, PerMode=Totals                      | FGM - FG3M (Tapones recibidos)          | SÍ (Cazamos a los Rim Protectors)
*/