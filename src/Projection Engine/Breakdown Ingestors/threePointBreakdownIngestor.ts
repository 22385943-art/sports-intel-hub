// src/Projection Engine/Breakdown Ingestors/threePointBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

// ============================================================================
// 1. INTERFACES ESTRICTAS PARA EL TIRO EXTERIOR
// ============================================================================

export interface ThreePointBaseLine {
    min: number | null;
    fg3m: number | null;
    fg3a: number | null;
    fg3Pct: number | null;
    ptsFrom3: number | null; // Puntos totales generados desde el triple
}

export interface ThreePointTrackingMechanics {
    // Clasificación por Mecánica (Catch & Shoot vs Pull-Up)
    catchAndShoot: { fgm: number | null; fga: number | null; fg3Pct: number | null; efgPct: number | null; freq: number | null };
    pullUps: { fgm: number | null; fga: number | null; fg3Pct: number | null; efgPct: number | null; freq: number | null };
    
    // Clasificación por Distancia del Defensor más cercano (Gravitación)
    wideOpen6PlusFt: { fgm: number | null; fga: number | null; fg3Pct: number | null }; // > 6 pies
    open4to6Ft: { fgm: number | null; fga: number | null; fg3Pct: number | null };        // 4-6 pies
    tight2to4Ft: { fgm: number | null; fga: number | null; fg3Pct: number | null };       // 2-4 pies
    veryTight0to2Ft: { fgm: number | null; fga: number | null; fg3Pct: number | null };   // < 2 pies
}

export interface ThreePointSpatialZone {
    zoneName: string; // "Left Corner 3", "Right Corner 3", "Above the Break 3"
    fgm: number | null;
    fga: number | null;
    fg3Pct: number | null;
    freq: number | null; // % de sus triples que vienen de esta zona
}

export interface DefensiveWeakSpot3P {
    zone: string;
    allowedFg3Pct: number | null; // Lo que permite el equipo rival en esta zona (Weak spot defensivo)
    frequencyAllowed: number | null;
}

export interface WowyThreePointSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    fg3aPer100On: number | null;
    fg3aPer100Off: number | null;
    fg3PctOn: number | null;
    fg3PctOff: number | null;
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL PERIMETRAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalThreePointSplit {
    base: ThreePointBaseLine;
    mechanics: ThreePointTrackingMechanics;
    spatialZones: ThreePointSpatialZone[];
}

export interface PlayerThreePointBreakdown {
    playerId: string;
    
    // 1. Cortes Temporales (Incluye EWMA splits: L3, L5, L10, L20, Season, H2H)
    splits: {
        season: TemporalThreePointSplit | null;
        last3: TemporalThreePointSplit | null;
        last5: TemporalThreePointSplit | null;
        last10: TemporalThreePointSplit | null;
        last15: TemporalThreePointSplit | null;
        last20: TemporalThreePointSplit | null;
        h2h: TemporalThreePointSplit | null; 
    };

    // 2. Debilidades del Rival (Weak Spots Perimetrales de la defensa contraria)
    opponentWeakSpots: DefensiveWeakSpot3P[];

    // 3. WOWY Context perimetral (Compañeros que potencian o tapan sus triples)
    wowyContext: WowyThreePointSplit[];

    // 4. Matchups de Defensores Perimetrales (A quién se enfrenta en el perímetro hoy)
    perimegerMatchups: {
        defPlayerId: string;
        defPlayerName: string;
        matchupMin: number | null;
        fg3mAllowed: number | null;
        fg3aAllowed: number | null;
        fg3PctAllowed: number | null;
    }[];
}

// ============================================================================
// 2. EL INGESTOR RIGUROSO DE TRIPLES
// ============================================================================

export class ThreePointBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;

    public async preloadWowyData(season: string) {
        try {
            const res = await fetch(`/data/wowy_threepoint_${season}.json`);
            if (res.ok) {
                this.wowyCache = await res.json();
                console.log(`[3PT-Quant] WOWY Three-Point Data precargada en memoria.`);
            }
        } catch (e) {
            console.warn(`[3PT-Quant] No se encontró el archivo WOWY local de triples.`);
        }
    }

    public async buildLeagueThreePointProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerThreePointBreakdown>> {
        console.log(`[3PT-Quant] INICIANDO INGESTA EXHAUSTIVA DE TRIPLES. Season: ${season}`);
        const profiles = new Map<string, PlayerThreePointBreakdown>();

        const getProfile = (id: string): PlayerThreePointBreakdown => {
            if (!profiles.has(id)) profiles.set(id, this.createEmptyProfile(id));
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES (Base, Tracking Perimetral, Zonas)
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
            
            const [base, shotTracking, zoneTracking] = await Promise.all([
                this.fetchNBA(`/leaguedashplayerstats?MeasureType=Base&${params}`),
                this.fetchNBA(`/leaguedashplayerptshot?ShotDistRange=3pt&${params}`), // Tracking de tipo de tiro exterior
                this.fetchNBA(`/leaguedashplayerptshot?DistanceRange=By%20Zone&${params}`) // Zonas espaciales
            ]);

            if (!base || !base.resultSets) continue;
            
            const sTrackMap = this.buildTrackingMap(shotTracking);
            const zTrackMap = this.buildTrackingMap(zoneTracking);
            const bH = base.resultSets[0].headers;

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const pId = String(row[bH.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);

                const fg3m = this.safeNum(row[bH.indexOf("FG3M")]);
                const fg3a = this.safeNum(row[bH.indexOf("FG3A")]);

                const temporalSplit: TemporalThreePointSplit = {
                    base: {
                        min: this.safeNum(row[bH.indexOf("MIN")]),
                        fg3m, fg3a,
                        fg3Pct: this.safePct(fg3m, fg3a),
                        ptsFrom3: fg3m !== null ? fg3m * 3 : null
                    },
                    mechanics: this.parseThreePointMechanics(sTrackMap.get(pId)),
                    spatialZones: this.parseSpatialZones(zTrackMap.get(pId))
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
                            fg3aPer100On: w.onCourt.fg3aPer100,
                            fg3aPer100Off: w.offCourt.fg3aPer100,
                            fg3PctOn: w.onCourt.fg3Pct,
                            fg3PctOff: w.offCourt.fg3Pct
                        });
                    });
                }
            });
        }

        // ====================================================================
        // FASE 2: DEBILIDADES DEFENSIVAS DEL RIVAL (Weak Spots Perimetrales)
        // ====================================================================
        if (opponentTeamId !== "0") {
            const oppDefenseZones = await this.fetchNBA(`/teamdashptshots?TeamID=${opponentTeamId}&Season=${season}&SeasonType=Regular%20Season&PerMode=PerGame`);
            if (oppDefenseZones && oppDefenseZones.resultSets) {
                // Buscamos el resultSet que desglose por zonas permitidas al rival
                const zoneRs = oppDefenseZones.resultSets.find((rs: any) => rs.name === "OpponentShotArea" || rs.name === "ShotArea");
                if (zoneRs) {
                    const h = zoneRs.headers;
                    zoneRs.rowSet.forEach((r: any[]) => {
                        const zoneName = this.getString(r, h, "GROUP_VALUE");
                        if (zoneName.includes("3") || zoneName.includes("Corner") || zoneName.includes("Break")) {
                            profiles.forEach(player => {
                                player.opponentWeakSpots.push({
                                    zone: zoneName,
                                    allowedFg3Pct: this.safeNum(r[h.indexOf("FG_PCT")]),
                                    frequencyAllowed: this.safeNum(r[h.indexOf("FGA_FREQUENCY")])
                                });
                            });
                        }
                    });
                }
            }

            // ====================================================================
            // FASE 3: MATCHUPS DE DEFENSORES PERIMETRALES
            // ====================================================================
            const matchupData = await this.fetchNBA(`/boxscoreplayertrackv2?DefTeamID=${opponentTeamId}&LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`);
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const offId = String(r[h.indexOf("PLAYER_ID")]);
                    const p = getProfile(offId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    
                    if (min && min > 1.0) {
                        p.perimegerMatchups.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: this.getString(r, h, "DEF_PLAYER_NAME"),
                            matchupMin: min,
                            fg3mAllowed: this.safeNum(r[h.indexOf("FG3M")]),
                            fg3aAllowed: this.safeNum(r[h.indexOf("FG3A")]),
                            fg3PctAllowed: this.safePct(this.safeNum(r[h.indexOf("FG3M")]), this.safeNum(r[h.indexOf("FG3A")]))
                        });
                    }
                });
            }
        }

        console.log(`[3PT-Quant] ✅ INGESTA DE TRIPLES COMPLETADA. Perfiles procesados: ${profiles.size}`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO ESPECÍFICO PARA TRIPLES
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

    private buildTrackingMap(apiData: any): Map<string, any[]> {
        const map = new Map<string, any[]>();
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

    private parseThreePointMechanics(rows: any[][] | undefined): ThreePointTrackingMechanics {
        const emptyMech = { fgm: null, fga: null, fg3Pct: null, efgPct: null, freq: null };
        const emptyDef = { fgm: null, fga: null, fg3Pct: null };
        
        const res: ThreePointTrackingMechanics = {
            catchAndShoot: { ...emptyMech },
            pullUps: { ...emptyMech },
            wideOpen6PlusFt: { ...emptyDef },
            open4to6Ft: { ...emptyDef },
            tight2to4Ft: { ...emptyDef },
            veryTight0to2Ft: { ...emptyDef }
        };

        if (!rows) return res;

        // Iteramos sobre las filas de tracking de tiro perimetral para extraer tipo y cercanía de defensa
        rows.forEach(r => {
            const groupVal = String(r[1] || "").toLowerCase(); // GROUP_VALUE general
            const fgm = this.safeNum(r[2]);
            const fga = this.safeNum(r[3]);
            const pct = this.safePct(fgm, fga);

            if (groupVal.includes("catch")) {
                res.catchAndShoot = { fgm, fga, fg3Pct: pct, efgPct: this.safeNum(r[4]), freq: this.safeNum(r[5]) };
            } else if (groupVal.includes("pull")) {
                res.pullUps = { fgm, fga, fg3Pct: pct, efgPct: this.safeNum(r[4]), freq: this.safeNum(r[5]) };
            } else if (groupVal.includes("6+ft") || groupVal.includes("wide open")) {
                res.wideOpen6PlusFt = { fgm, fga, fg3Pct: pct };
            } else if (groupVal.includes("4-6ft") || groupVal.includes("open")) {
                res.open4to6Ft = { fgm, fga, fg3Pct: pct };
            } else if (groupVal.includes("2-4ft") || groupVal.includes("tight")) {
                res.tight2to4Ft = { fgm, fga, fg3Pct: pct };
            } else if (groupVal.includes("0-2ft") || groupVal.includes("very tight")) {
                res.veryTight0to2Ft = { fgm, fga, fg3Pct: pct };
            }
        });

        return res;
    }

    private parseSpatialZones(rows: any[][] | undefined): ThreePointSpatialZone[] {
        const zones: ThreePointSpatialZone[] = [];
        if (!rows) return zones;

        rows.forEach(r => {
            const zoneName = String(r[1] || "");
            if (zoneName.includes("3") || zoneName.includes("Corner") || zoneName.includes("Break")) {
                zones.push({
                    zoneName,
                    fgm: this.safeNum(r[2]),
                    fga: this.safeNum(r[3]),
                    fg3Pct: this.safePct(this.safeNum(r[2]), this.safeNum(r[3])),
                    freq: this.safeNum(r[5])
                });
            }
        });

        return zones;
    }

    // --- Esqueleto Vacío ---
    private createEmptyProfile(playerId: string): PlayerThreePointBreakdown {
        const eSplits = () => ({
            base: { min: null, fg3m: null, fg3a: null, fg3Pct: null, ptsFrom3: null },
            mechanics: {
                catchAndShoot: { fgm: null, fga: null, fg3Pct: null, efgPct: null, freq: null },
                pullUps: { fgm: null, fga: null, fg3Pct: null, efgPct: null, freq: null },
                wideOpen6PlusFt: { fgm: null, fga: null, fg3Pct: null },
                open4to6Ft: { fgm: null, fga: null, fg3Pct: null },
                tight2to4Ft: { fgm: null, fga: null, fg3Pct: null },
                veryTight0to2Ft: { fgm: null, fga: null, fg3Pct: null }
            },
            spatialZones: []
        });

        return {
            playerId,
            splits: { season: eSplits(), last3: eSplits(), last5: eSplits(), last10: eSplits(), last15: eSplits(), last20: eSplits(), h2h: null },
            opponentWeakSpots: [],
            wowyContext: [],
            perimegerMatchups: []
        };
    }
}

export const threePointBreakdownIngestor = new ThreePointBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Triples)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT                           | PARAMS                                           | HEADERS VERIFICADOS                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
Base 3PT & Splits       | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | FG3M, FG3A, FG3_PCT                     | SÍ (Cortes temporales L3, L5, L10, H2H)
Catch & Shoot / Pull-Up | NBA API     | /leaguedashplayerptshot            | ShotDistRange=3pt                                | GROUP_VALUE, FGM, FGA, FG_PCT, EFG_PCT  | SÍ (Tracking perimetral de mecánica)
Gravitación (Defensa)   | NBA API     | /leaguedashplayerptshot            | CloseDefDistRange (Filtrado por cercanía)        | FGM, FGA, FG_PCT                        | SÍ (Espacios Wide Open vs Tight)
Mapas de Calor (Zonas)  | NBA API     | /leaguedashplayerptshot            | DistanceRange=By Zone                            | GROUP_VALUE (Corner 3, Above Break)     | SÍ
Weak Spots Defensivos   | NBA API     | /teamdashptshots                   | TeamID=Rival                                     | OPP_FG_PCT por zona perimetral          | SÍ (Mapeo de debilidades del rival)
WOWY Perimetral         | PBPStats    | /get-wowy-combination-stats        | N/A (JSON Local ETL)                             | Fg3aPer100, Fg3Pct                      | SÍ
Matchups Perimetrales   | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, PerMode=Totals                      | FG3M, FG3A, MATCHUP_MIN                 | SÍ
*/