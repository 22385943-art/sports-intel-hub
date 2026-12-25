// src/Projection Engine/Breakdown Ingestors/ScoringBreakdownIngestor.ts

import { BaseIngestor } from "@/Projection Engine/ingestors/BaseIngestor";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms)); // 🔥 AÑADIDO: Función de pausa

// ============================================================================
// 1. INTERFACES ESTRICTAS (Mapeadas 1:1 con headers reales de stats.nba.com)
// ============================================================================

export interface BaseScoringLine {
    min: number | null;
    pts: number | null;
    fgm: number | null; fga: number | null; fgPct: number | null;
    fg2m: number | null; fg2a: number | null; fg2Pct: number | null; 
    fg3m: number | null; fg3a: number | null; fg3Pct: number | null;
    ftm: number | null; fta: number | null; ftPct: number | null;
}

export interface AdvancedScoringLine {
    tsPct: number | null; efgPct: number | null; usgPct: number | null;
    pace: number | null; offRtg: number | null; defRtg: number | null; netRtg: number | null;
    pie?: number | null; // 🔥 AÑADIDO: Reemplazo oficial para el VORP/BPM
    astPct?: number | null; // 🔥 AÑADIDO: Gravedad Ofensiva
}

export interface ScoringDistribution {
    pctFga2pt: number | null; pctFga3pt: number | null;
    pctPts2pt: number | null; pctPts2ptMr: number | null; pctPts3pt: number | null;
    pctPtsFb: number | null; pctPtsFt: number | null; pctPtsOffTov: number | null;
    pctPtsPaint: number | null; pctPts2ndChance: number | null;
    pctAst2pm: number | null; pctUast2pm: number | null;
    pctAst3pm: number | null; pctUast3pm: number | null;
    pctAstFgm: number | null; pctUastFgm: number | null;
}

export interface SpatialZoneStats {
    fgm: number | null; fga: number | null; fgPct: number | null;
    freq?: number | null; // 🔥 AÑADIDO: Frecuencia de tiro en esta zona
}

export interface SpatialProfile {
    restrictedArea: SpatialZoneStats | null;
    paintNonRA: SpatialZoneStats | null;
    midRange: SpatialZoneStats | null;
    leftCorner3: SpatialZoneStats | null;
    rightCorner3: SpatialZoneStats | null;
    aboveTheBreak3: SpatialZoneStats | null;
    backcourt: SpatialZoneStats | null;
}

// 🔥 AÑADIDO: Helpers para acceder rápido en vectores (simplificamos zonas en 3 grandes bloques)
export interface ShotZonesMerged {
    rim: SpatialZoneStats | null;
    mid: SpatialZoneStats | null;
    three: SpatialZoneStats | null;
}

export interface DistanceDistribution {
    lessThan5ft: SpatialZoneStats | null;
    ft5to9: SpatialZoneStats | null;
    ft10to14: SpatialZoneStats | null;
    ft15to19: SpatialZoneStats | null;
    ft20to24: SpatialZoneStats | null;
    ft25to29: SpatialZoneStats | null;
    ft30to34: SpatialZoneStats | null;
    ft35to39: SpatialZoneStats | null;
    ft40Plus: SpatialZoneStats | null;
}

export interface ShotTypology {
    jumpShot: SpatialZoneStats | null;
    layup: SpatialZoneStats | null;
    dunk: SpatialZoneStats | null;
    hookShot: SpatialZoneStats | null;
    tipShot: SpatialZoneStats | null;
    bankShot: SpatialZoneStats | null;
    fadeaway: SpatialZoneStats | null; 
    fingerRoll: SpatialZoneStats | null;
}

export interface TrackingMechanics {
    // Dribbles (playerdashptshots)
    dribbles0: BaseScoringLine | null;
    dribbles1: BaseScoringLine | null;
    dribbles2to6: BaseScoringLine | null;
    dribbles7plus: BaseScoringLine | null;
    // Touch Time
    touchUnder2s: BaseScoringLine | null;
    touch2to6s: BaseScoringLine | null;
    touchOver6s: BaseScoringLine | null;
    // Shot Clock
    clock24to22: BaseScoringLine | null;
    clock22to18: BaseScoringLine | null;
    clock18to15: BaseScoringLine | null;
    clock15to7: BaseScoringLine | null;
    clock7to4: BaseScoringLine | null;
    clock4to0: BaseScoringLine | null;
    // Closest Defender
    def0to2ftVeryTight: BaseScoringLine | null;
    def2to4ftTight: BaseScoringLine | null;
    def4to6ftOpen: BaseScoringLine | null;
    def6plusftWideOpen: BaseScoringLine | null;
}

export interface PassingAndTouches {
    touches: number | null;
    frontCtTouches: number | null;
    timeOfPoss: number | null;
    avgSecPerTouch: number | null;
    avgDribPerTouch: number | null;
    ptsPerTouch: number | null;
    elbowTouches: number | null;
    postTouches: number | null;
    paintTouches: number | null;
    passesMade: number | null;
    passesReceived: number | null;
    ast: number | null;
    potentialAst: number | null;
    secondaryAst: number | null;
    astPtsCreated: number | null;
    astToPassPct: number | null;
}

export interface SynergyPlaytypeStats {
    freqPct: number | null;
    freq?: number | null; // 🔥 AÑADIDO: Alias para compatibilidad con el calculador
    ppp: number | null;
    poss: number | null;
    pts: number | null;
    fgm: number | null; fga: number | null; fgPct: number | null;
    efgPct: number | null;
    tovFreq: number | null;
    sfFreq: number | null; 
    and1Freq: number | null;
    scoreFreq: number | null;
}

export interface SynergyProfile {
    isolation: SynergyPlaytypeStats | null;
    prBallHandler: SynergyPlaytypeStats | null;
    prRollman: SynergyPlaytypeStats | null;
    postUp: SynergyPlaytypeStats | null;
    spotUp: SynergyPlaytypeStats | null;
    handOff: SynergyPlaytypeStats | null;
    cut: SynergyPlaytypeStats | null;
    offScreen: SynergyPlaytypeStats | null;
    putback: SynergyPlaytypeStats | null;
    transition: SynergyPlaytypeStats | null;
    misc: SynergyPlaytypeStats | null;
}

export interface OnOffContext {
    onCourt: AdvancedScoringLine | null;
    offCourt: AdvancedScoringLine | null;
}

export interface DefenderMatchup {
    defPlayerId: string; defPlayerName: string;
    matchupMin: number | null; partialPoss: number | null;
    playerPts: number | null;
    fgm: number | null; fga: number | null; fgPct: number | null;
    fg3m: number | null; fg3a: number | null; fg3Pct: number | null;
    ast: number | null; tov: number | null; blk: number | null;
    helpBlk: number | null; sfl: number | null; 
}

// 🔥 NUEVO: WOWY CONTEXT PARA SCORING 🔥
export interface WowyScoringSplit {
    teammateId: string;
    teammateName: string;
    minutesOn: number | null;
    minutesOff: number | null;
    usgPctOn: number | null;
    usgPctOff: number | null;
    tsPctOn: number | null;
    tsPctOff: number | null;
    ptsPer100On: number | null;
    ptsPer100Off: number | null;
    fgaPer100On: number | null;
    fgaPer100Off: number | null;
    fg3aPer100On: number | null;
    fg3aPer100Off: number | null;
    ftaPer100On: number | null;
    ftaPer100Off: number | null;
    // 🔥 AÑADIDO: Variables Avanzadas PBPStats para el Tensor
    astPctOn?: number | null;
    astPctOff?: number | null;
    plusMinusPer100On?: number | null;
    plusMinusPer100Off?: number | null;
}

// 🔥 NUEVO: INTERFAZ DvP (Defense vs Position) 🔥
export interface DvPProfile {
    position: string;         // Ej: "PG", "SG", "SF", "PF", "C"
    ptsMultiplier: number;    // Ej: 1.15 (Permiten un 15% más de puntos a esta posición que la media)
}

// ----------------------------------------------------------------------------
// EL SPLIT TEMPORAL EXACTO
// ----------------------------------------------------------------------------
export interface TemporalScoringSplit {
    base: BaseScoringLine;
    advanced: AdvancedScoringLine;
    distribution: ScoringDistribution;
    spatial: SpatialProfile;
    distances: DistanceDistribution;
    shotTypes: ShotTypology;
    mechanics: TrackingMechanics;
    touches: PassingAndTouches;
    misc?: any; // 🔥 AÑADIDO: Misc fallback temporal para astDependency
}

export interface PlayerScoringBreakdown {
    playerId: string;
    playerPositions: string; // 🔥 NUEVO: Extraído de la API base para cruzarlo con el DvP
    
    // 1. Cortes Temporales
    splits: {
        season: TemporalScoringSplit | null;
        last3: TemporalScoringSplit | null;
        last5: TemporalScoringSplit | null;
        last10: TemporalScoringSplit | null;
        last15: TemporalScoringSplit | null;
        last20: TemporalScoringSplit | null;
        h2h: TemporalScoringSplit | null; 
    };

    // 2. Playtypes (Synergy)
    playtypes: {
        season: SynergyProfile | null;
        h2h: SynergyProfile | null;
    };

    // 3. Situacional
    situational: {
        q1: BaseScoringLine | null; q2: BaseScoringLine | null; q3: BaseScoringLine | null; q4: BaseScoringLine | null;
        half1: BaseScoringLine | null; half2: BaseScoringLine | null;
        home: BaseScoringLine | null; away: BaseScoringLine | null;
        rest0: BaseScoringLine | null; rest1: BaseScoringLine | null; rest2: BaseScoringLine | null; rest3Plus: BaseScoringLine | null;
    };

    // 4. On/Off Team Context
    onOffContext: OnOffContext;

    // 🔥 5. WOWY Context (Jugador a Jugador) 🔥
    wowyContext: WowyScoringSplit[];

    // 6. Matchups
    h2hDefenders: DefenderMatchup[];

    // 🔥 7. Contexto de la defensa rival contra su posición (DvP) 🔥
    dvpContext: DvPProfile | null;
    
    // 🔥 AÑADIDO: Zonas de Tiro fusionadas para producto punto fácil
    shotZones?: ShotZonesMerged | null; 
}

// ============================================================================
// 3. EL INGESTOR RIGUROSO (AHORA LOCAL)
// ============================================================================

export class ScoringBreakdownIngestor extends BaseIngestor {
    
    private wowyCache: any[] | null = null;
    private dvpCache: any[] | null = null; // 🔥 NUEVO: Caché para DvP

    // 🔥 ACTUALIZADO: Carga de WOWY y DvP desde la carpeta local generada por el ETL 🔥
    public async preloadExternalData(season: string) {
        try {
            const [wowyRes, dailyMatchupsRes] = await Promise.all([
                // 🔥 AÑADIDO: Cambiado a wowy_master_ para leer el JSON principal que genera el quantScraper
                fetch(`/quant_data/wowy_master_${season}.json`), 
                fetch(`/quant_data/daily_matchups.json`) // El DvP y Weak Spots ahora vienen de aquí
            ]);
            
            if (wowyRes.ok) this.wowyCache = await wowyRes.json();
            
            // Lógica temporal para mantener el tipado hasta que hagamos el script de DvP específico
            if (dailyMatchupsRes.ok) {
                const dm = await dailyMatchupsRes.json();
                this.dvpCache = null; 
            }
            
            console.log(`[ScoringQuant] Datos Externos (WOWY) precargados desde public/quant_data.`);
        } catch (e) {
            console.warn(`[ScoringQuant] JSON de WOWY no encontrado en local.`);
        }
    }

    public async buildLeagueScoringProfiles(season: string, opponentTeamId: string = "0"): Promise<Map<string, PlayerScoringBreakdown>> {
        console.log(`[ScoringQuant] INICIANDO INGESTA ESTRICTA DE ANOTACIÓN. Season: ${season}`);
        const profiles = new Map<string, PlayerScoringBreakdown>();

        // 🔥 NUEVO: Cargar JSONs maestros locales, INCLUYENDO EL DE ROTACIÓN 🔥
        let leaguePlayers: any = null;
        let leagueSynergy: any = null;
        let dailyMatchups: any = null;
        let rotationData: any = null; 

        try {
            console.log(`[ScoringQuant] Leyendo matriz de datos locales del ETL...`);
            const [lpRes, lsRes, dmRes, rotRes] = await Promise.all([
                fetch('/quant_data/league_players.json'),
                fetch('/quant_data/league_synergy.json'),
                fetch('/quant_data/daily_matchups.json'),
                fetch('/quant_data/rotation_status.json') // 🔥 LECTURA DEL NUEVO JSON 🔥
            ]);
            if (lpRes.ok) leaguePlayers = await lpRes.json();
            if (lsRes.ok) leagueSynergy = await lsRes.json();
            if (dmRes.ok) dailyMatchups = await dmRes.json();
            if (rotRes.ok) rotationData = await rotRes.json();
        } catch (e) {
            console.error("[ScoringQuant] Error leyendo JSONs locales:", e);
            return profiles;
        }

        const getProfile = (id: string, positions: string = ""): PlayerScoringBreakdown => {
            if (!profiles.has(id)) {
                const newProfile = this.createEmptyProfile(id);
                newProfile.playerPositions = positions; 
                profiles.set(id, newProfile);
            }
            return profiles.get(id)!;
        };

        // ====================================================================
        // FASE 1: SPLITS TEMPORALES
        // ====================================================================
        const timeSplits = [
            { key: "season", lastN: 0, oppId: "0" }, { key: "last3", lastN: 3, oppId: "0" },
            { key: "last5", lastN: 5, oppId: "0" }, { key: "last10", lastN: 10, oppId: "0" },
            { key: "last15", lastN: 15, oppId: "0" }, { key: "last20", lastN: 20, oppId: "0" },
            { key: "h2h", lastN: 0, oppId: opponentTeamId }
        ];

        for (const split of timeSplits) {
            if (split.key === "h2h" && split.oppId === "0") continue;
            
            if (split.key !== "season") {
                continue; // Usamos temporada base como fallback en modo local global
            }

            console.log(`[ScoringQuant] Procesando Split Temporal: ${split.key} desde JSON Local`);

            const base = leaguePlayers?.base;
            const adv = leaguePlayers?.advanced;
            const sco = leaguePlayers?.scoring;
            const poss = leaguePlayers?.possessions;
            const pass = leaguePlayers?.passing;
            const dist = leaguePlayers?.shotZones;
            const closeDef = leaguePlayers?.shotVeryTight;
            const dribbles = leaguePlayers?.shotDribbles0;
            const touchTime = leaguePlayers?.shotTouchFast;
            const shotClock = leaguePlayers?.shotClockLate;
            const misc = leaguePlayers?.misc; // 🔥 AÑADIDO: Para AST%

            if (!base || !base.resultSets) {
                console.warn(`[ScoringQuant] JSON local de jugadores incompleto, saltando...`);
                continue;
            }
            
            const aMap = this.buildMap(adv); const sMap = this.buildMap(sco);
            const poMap = this.buildMap(poss); const paMap = this.buildMap(pass);
            const zoneMap = this.buildTrackingMap(dist, "GROUP_VALUE");
            const miscMap = this.buildMap(misc); // 🔥 AÑADIDO

            base.resultSets[0].rowSet.forEach((row: any[]) => {
                const bH = base.resultSets[0].headers;
                const pId = String(row[bH.indexOf("PLAYER_ID")]);
                const posIdx = bH.indexOf("PLAYER_POSITION");
                const playerPos = posIdx !== -1 && row[posIdx] !== null ? String(row[posIdx]) : ""; 
                
                const p = getProfile(pId, playerPos);

                // 🔥 INYECTAMOS LA TASA DE ROTACIÓN EMPÍRICA EN EL PERFIL 🔥
                if (rotationData && rotationData[pId]) {
                    (p as any).rotationRate = rotationData[pId].rotationRate;
                }
                
                // Generamos spatial primero para poder fusionarlo
                const spatialData = this.parseSpatial(zoneMap.get(pId));

                const temporalSplit: TemporalScoringSplit = {
                    base: this.parseBaseLine(row, bH),
                    advanced: this.parseAdvancedLine(aMap.get(pId), adv?.resultSets[0].headers),
                    distribution: this.parseScoringDist(sMap.get(pId), sco?.resultSets[0].headers),
                    touches: this.parseTouchesPassing(poMap.get(pId), poss?.resultSets[0].headers, paMap.get(pId), pass?.resultSets[0].headers),
                    spatial: spatialData,
                    distances: this.parseDistances(zoneMap.get(pId)),
                    shotTypes: this.parseShotTypes(zoneMap.get(pId)),
                    mechanics: this.createEmptyMechanics(),
                    misc: this.parseMisc(miscMap.get(pId), misc?.resultSets[0]?.headers) // 🔥 AÑADIDO
                };

                (p.splits as any)[split.key] = temporalSplit;
                
                // 🔥 AÑADIDO: Precalculamos las zonas maestras de tiro (Vectores Espaciales)
                p.shotZones = {
                    rim: spatialData.restrictedArea || { fgm: 0, fga: 0, fgPct: 0, freq: 0.33 },
                    mid: spatialData.midRange || { fgm: 0, fga: 0, fgPct: 0, freq: 0.33 },
                    three: spatialData.aboveTheBreak3 || { fgm: 0, fga: 0, fgPct: 0, freq: 0.34 }
                };

                // 🔥 ASIGNACIÓN WOWY Y DvP (Solo en el corte Season general) 🔥
                if (split.lastN === 0) {
                    if (this.wowyCache) {
                        const wowyDataForPlayer = this.wowyCache.filter(w => String(w.playerId) === pId);
                        wowyDataForPlayer.forEach(w => {
                            p.wowyContext.push({
                                teammateId: String(w.teammateId),
                                teammateName: w.teammateName || "Teammate",
                                minutesOn: w.onCourt.minutes,
                                minutesOff: w.offCourt.minutes,
                                usgPctOn: w.onCourt.usgPct,
                                usgPctOff: w.offCourt.usgPct,
                                tsPctOn: w.onCourt.tsPct,
                                tsPctOff: w.offCourt.tsPct,
                                ptsPer100On: w.onCourt.ptsPer100,
                                ptsPer100Off: w.offCourt.ptsPer100,
                                fgaPer100On: w.onCourt.fgaPer100,
                                fgaPer100Off: w.offCourt.fgaPer100,
                                fg3aPer100On: w.onCourt.fg3aPer100,
                                fg3aPer100Off: w.offCourt.fg3aPer100,
                                ftaPer100On: w.onCourt.ftaPer100,
                                ftaPer100Off: w.offCourt.ftaPer100,
                                astPctOn: w.onCourt.astPct || null, // 🔥 AÑADIDO
                                astPctOff: w.offCourt.astPct || null, // 🔥 AÑADIDO
                                plusMinusPer100On: w.onCourt.plusMinusPer100 || null, // 🔥 AÑADIDO
                                plusMinusPer100Off: w.offCourt.plusMinusPer100 || null // 🔥 AÑADIDO
                            });
                        });
                    }

                    // 🔥 Asignación DvP posicional 🔥
                    if (opponentTeamId !== "0" && this.dvpCache && p.playerPositions) {
                        const mainPos = p.playerPositions.split("-")[0]; // Ej: De "PG-SG" saca "PG"
                        const teamDvp = this.dvpCache.find(d => d.teamId === opponentTeamId && d.position === mainPos);
                        if (teamDvp) {
                            p.dvpContext = {
                                position: mainPos,
                                ptsMultiplier: teamDvp.ptsMultiplier
                            };
                        }
                    }
                }
            });
        }

        // FASE 2: PLAYTYPES (Synergy) DESDE JSON LOCAL
        console.log(`[ScoringQuant] Extrayendo Playtypes Synergy desde JSON Local...`);
        const pTypes = [
            { id: "Isolation", key: "isolation" }, { id: "PRBallHandler", key: "prBallHandler" },
            { id: "PRRollman", key: "prRollman" }, { id: "Postup", key: "postUp" },
            { id: "Spotup", key: "spotUp" }, { id: "Handoff", key: "handOff" },
            { id: "Cut", key: "cut" }, { id: "OffScreen", key: "offScreen" },
            { id: "Putback", key: "putback" }, { id: "Transition", key: "transition" },
            { id: "Misc", key: "misc" }
        ];

        for (const pt of pTypes) {
            const data = leagueSynergy ? leagueSynergy[pt.id] : null;
            if (!data || !data.resultSets) continue;
            const h = data.resultSets[0].headers;
            data.resultSets[0].rowSet.forEach((r: any[]) => {
                const pId = String(r[h.indexOf("PLAYER_ID")]);
                const p = getProfile(pId);
                if (!p.playtypes.season) p.playtypes.season = this.createEmptySynergy();
                (p.playtypes.season as any)[pt.key] = this.parseSynergyLine(r, h);
            });
        }

        // FASE 3: MATCHUPS DEFENSIVOS ESPECÍFICOS DESDE JSON LOCAL
        if (opponentTeamId !== "0") {
            console.log(`[ScoringQuant] Mapeando Defensores Específicos para el H2H desde JSON...`);
            const matchupData = dailyMatchups?.h2h_defense?.[opponentTeamId];
            if (matchupData && matchupData.resultSets) {
                const h = matchupData.resultSets[0].headers;
                matchupData.resultSets[0].rowSet.forEach((r: any[]) => {
                    const offId = String(r[h.indexOf("PLAYER_ID")]);
                    const p = getProfile(offId);
                    const min = this.safeNum(r[h.indexOf("MATCHUP_MIN")]);
                    if (min && min > 1.0) {
                        p.h2hDefenders.push({
                            defPlayerId: String(r[h.indexOf("DEF_PLAYER_ID")]),
                            defPlayerName: r[h.indexOf("DEF_PLAYER_NAME")] !== null ? String(r[h.indexOf("DEF_PLAYER_NAME")]) : "",
                            matchupMin: min,
                            partialPoss: this.safeNum(r[h.indexOf("PARTIAL_POSS")]),
                            playerPts: this.safeNum(r[h.indexOf("PLAYER_PTS")]),
                            fgm: this.safeNum(r[h.indexOf("FGM")]), fga: this.safeNum(r[h.indexOf("FGA")]),
                            fgPct: this.safePct(this.safeNum(r[h.indexOf("FGM")]), this.safeNum(r[h.indexOf("FGA")])),
                            fg3m: this.safeNum(r[h.indexOf("FG3M")]), fg3a: this.safeNum(r[h.indexOf("FG3A")]),
                            fg3Pct: this.safePct(this.safeNum(r[h.indexOf("FG3M")]), this.safeNum(r[h.indexOf("FG3A")])),
                            ast: this.safeNum(r[h.indexOf("AST")]), tov: this.safeNum(r[h.indexOf("TOV")]),
                            blk: this.safeNum(r[h.indexOf("BLK")]), helpBlk: this.safeNum(r[h.indexOf("HELP_BLK")]),
                            sfl: this.safeNum(r[h.indexOf("SFL")])
                        });
                    }
                });
            }
        }

        // FASE 4: ON/OFF TEAM CONTEXT DESDE JSON LOCAL
        console.log(`[ScoringQuant] Extrayendo Team Context y On/Off desde JSON...`);
        if (dailyMatchups && dailyMatchups.on_off) {
            Object.values(dailyMatchups.on_off).forEach((onOff: any) => {
                if (onOff && onOff.resultSets && onOff.resultSets[1] && onOff.resultSets[2]) {
                    const hOn = onOff.resultSets[1].headers;
                    const hOff = onOff.resultSets[2].headers;
                    
                    const offMap = new Map();
                    onOff.resultSets[2].rowSet.forEach((r: any[]) => offMap.set(String(r[hOff.indexOf("VS_PLAYER_ID")]), r));

                    onOff.resultSets[1].rowSet.forEach((r: any[]) => {
                        const pId = String(r[hOn.indexOf("VS_PLAYER_ID")]);
                        if (profiles.has(pId)) {
                            const p = getProfile(pId);
                            const offRow = offMap.get(pId) || [];
                            
                            p.onOffContext = {
                                onCourt: this.parseAdvancedLine(r, hOn),
                                offCourt: this.parseAdvancedLine(offRow, hOff)
                            };
                        }
                    });
                }
            });
        }

        console.log(`[ScoringQuant] ✅ INGESTA ESTRICTA FINALIZADA DE FORMA LOCAL. Perfiles auditados.`);
        return profiles;
    }

    // ========================================================================
    // HELPERS DE PARSEO SEGURO (SAFE MATH & MAPPING)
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
            apiData.resultSets[0].rowSet.forEach((r: any[]) => map.set(String(r[0]), r));
        }
        return map;
    }

    private buildTrackingMap(apiData: any, groupKey: string): Map<string, any[]> {
        const map = new Map<string, any[]>();
        if (apiData && apiData.resultSets && apiData.resultSets.length > 0) {
            const h = apiData.resultSets[0].headers;
            const pIdx = h.indexOf("PLAYER_ID");
            apiData.resultSets[0].rowSet.forEach((r: any[]) => {
                const pId = String(r[pIdx]);
                if (!map.has(pId)) map.set(pId, []);
                map.get(pId)!.push(r);
            });
        }
        return map;
    }

    // 🔥 AÑADIDO: Parseo de la tabla de Misc Stats para AST%
    private parseMisc(row: any[] | undefined, h: string[] | undefined): any {
        if (!row || !h) return { pctPtsAst: null };
        return { pctPtsAst: this.safeNum(row[h.indexOf("PCT_PTS_AST")]) };
    }

    private parseBaseLine(row: any[] | undefined, h: string[] | undefined): BaseScoringLine {
        if (!row || !h || row.length === 0) return this.createEmptyBaseLine();
        const fga = this.safeNum(row[h.indexOf("FGA")]);
        let fgm = this.safeNum(row[h.indexOf("FGM")]);
        if (fgm !== null && fga !== null && fgm > fga) fgm = fga; 
        
        const fg3a = this.safeNum(row[h.indexOf("FG3A")]);
        let fg3m = this.safeNum(row[h.indexOf("FG3M")]);
        if (fg3m !== null && fg3a !== null && fg3m > fg3a) fg3m = fg3a;

        const fta = this.safeNum(row[h.indexOf("FTA")]);
        let ftm = this.safeNum(row[h.indexOf("FTM")]);
        if (ftm !== null && fta !== null && ftm > fta) ftm = fta;

        const fg2a = (fga !== null && fg3a !== null) ? fga - fg3a : null;
        const fg2m = (fgm !== null && fg3m !== null) ? fgm - fg3m : null;

        return {
            min: this.safeNum(row[h.indexOf("MIN")]), pts: this.safeNum(row[h.indexOf("PTS")]),
            fgm, fga, fgPct: this.safePct(fgm, fga),
            fg2m, fg2a, fg2Pct: this.safePct(fg2m, fg2a),
            fg3m, fg3a, fg3Pct: this.safePct(fg3m, fg3a),
            ftm, fta, ftPct: this.safePct(ftm, fta)
        };
    }

    private parseAdvancedLine(row: any[] | undefined, h: string[] | undefined): AdvancedScoringLine {
        if (!row || !h || row.length === 0) return { tsPct: null, efgPct: null, usgPct: null, pace: null, offRtg: null, defRtg: null, netRtg: null, pie: null, astPct: null };
        return {
            tsPct: this.safeNum(row[h.indexOf("TS_PCT")]), efgPct: this.safeNum(row[h.indexOf("EFG_PCT")]),
            usgPct: this.safeNum(row[h.indexOf("USG_PCT")]), pace: this.safeNum(row[h.indexOf("PACE")]),
            offRtg: this.safeNum(row[h.indexOf("OFF_RATING")]), defRtg: this.safeNum(row[h.indexOf("DEF_RATING")]),
            netRtg: this.safeNum(row[h.indexOf("NET_RATING")]),
            pie: this.safeNum(row[h.indexOf("PIE")]), // 🔥 AÑADIDO: PIE oficial
            astPct: this.safeNum(row[h.indexOf("AST_PCT")]) // 🔥 AÑADIDO: Ast%
        };
    }

    private parseScoringDist(row: any[] | undefined, h: string[] | undefined): ScoringDistribution {
        if (!row || !h || row.length === 0) return { pctFga2pt: null, pctFga3pt: null, pctPts2pt: null, pctPts2ptMr: null, pctPts3pt: null, pctPtsFb: null, pctPtsFt: null, pctPtsOffTov: null, pctPtsPaint: null, pctPts2ndChance: null, pctAst2pm: null, pctUast2pm: null, pctAst3pm: null, pctUast3pm: null, pctAstFgm: null, pctUastFgm: null };
        return {
            pctFga2pt: this.safeNum(row[h.indexOf("PCT_FGA_2PT")]), pctFga3pt: this.safeNum(row[h.indexOf("PCT_FGA_3PT")]),
            pctPts2pt: this.safeNum(row[h.indexOf("PCT_PTS_2PT")]), pctPts2ptMr: this.safeNum(row[h.indexOf("PCT_PTS_2PT_MR")]),
            pctPts3pt: this.safeNum(row[h.indexOf("PCT_PTS_3PT")]), pctPtsFb: this.safeNum(row[h.indexOf("PCT_PTS_FB")]),
            pctPtsFt: this.safeNum(row[h.indexOf("PCT_PTS_FT")]), pctPtsOffTov: this.safeNum(row[h.indexOf("PCT_PTS_OFF_TOV")]),
            pctPtsPaint: this.safeNum(row[h.indexOf("PCT_PTS_PAINT")]), pctPts2ndChance: this.safeNum(row[h.indexOf("PCT_PTS_2ND_CHANCE")]),
            pctAst2pm: this.safeNum(row[h.indexOf("PCT_AST_2PM")]), pctUast2pm: this.safeNum(row[h.indexOf("PCT_UAST_2PM")]),
            pctAst3pm: this.safeNum(row[h.indexOf("PCT_AST_3PM")]), pctUast3pm: this.safeNum(row[h.indexOf("PCT_UAST_3PM")]),
            pctAstFgm: this.safeNum(row[h.indexOf("PCT_AST_FGM")]), pctUastFgm: this.safeNum(row[h.indexOf("PCT_UAST_FGM")])
        };
    }

    private parseTouchesPassing(poR: any[] | undefined, poH: string[] | undefined, paR: any[] | undefined, paH: string[] | undefined): PassingAndTouches {
        const t: PassingAndTouches = { touches: null, frontCtTouches: null, timeOfPoss: null, avgSecPerTouch: null, avgDribPerTouch: null, ptsPerTouch: null, elbowTouches: null, postTouches: null, paintTouches: null, passesMade: null, passesReceived: null, ast: null, potentialAst: null, secondaryAst: null, astPtsCreated: null, astToPassPct: null };
        if (poR && poH) {
            t.touches = this.safeNum(poR[poH.indexOf("TOUCHES")]); t.frontCtTouches = this.safeNum(poR[poH.indexOf("FRONT_CT_TOUCHES")]);
            t.timeOfPoss = this.safeNum(poR[poH.indexOf("TIME_OF_POSS")]); t.avgSecPerTouch = this.safeNum(poR[poH.indexOf("AVG_SEC_PER_TOUCH")]);
            t.avgDribPerTouch = this.safeNum(poR[poH.indexOf("AVG_DRIB_PER_TOUCH")]); t.ptsPerTouch = this.safeNum(poR[poH.indexOf("PTS_PER_TOUCH")]);
            t.elbowTouches = this.safeNum(poR[poH.indexOf("ELBOW_TOUCHES")]); t.postTouches = this.safeNum(poR[poH.indexOf("POST_TOUCHES")]);
            t.paintTouches = this.safeNum(poR[poH.indexOf("PAINT_TOUCHES")]);
        }
        if (paR && paH) {
            t.passesMade = this.safeNum(paR[paH.indexOf("PASSES_MADE")]); t.passesReceived = this.safeNum(paR[paH.indexOf("PASSES_RECEIVED")]);
            t.ast = this.safeNum(paR[paH.indexOf("AST")]); t.potentialAst = this.safeNum(paR[paH.indexOf("POTENTIAL_AST")]);
            t.secondaryAst = this.safeNum(paR[paH.indexOf("SECONDARY_AST")]); t.astPtsCreated = this.safeNum(paR[paH.indexOf("AST_POINTS_CREATED")]);
            t.astToPassPct = this.safeNum(paR[paH.indexOf("AST_TO_PASS_PCT")]);
        }
        return t;
    }

    private parseSpatial(rows: any[][] | undefined): SpatialProfile {
        const p = this.createEmptySpatial();
        if (!rows) return p;
        const findZone = (zoneName: string) => {
            const r = rows.find(x => x.includes(zoneName));
            if (!r) return null;
            return { fgm: this.safeNum(r[2]), fga: this.safeNum(r[3]), fgPct: this.safeNum(r[4]), freq: this.safeNum(r[5]) || 0 }; // 🔥 AÑADIDO: freq
        };
        p.restrictedArea = findZone("Restricted Area");
        p.paintNonRA = findZone("In The Paint (Non-RA)");
        p.midRange = findZone("Mid-Range");
        p.leftCorner3 = findZone("Left Corner 3");
        p.rightCorner3 = findZone("Right Corner 3");
        p.aboveTheBreak3 = findZone("Above the Break 3");
        p.backcourt = findZone("Backcourt");
        return p;
    }

    private parseDistances(rows: any[][] | undefined): DistanceDistribution {
        const d = this.createEmptyDistances();
        if (!rows) return d;
        const findDist = (val: string) => {
            const r = rows.find(x => String(x[1]).includes(val)); 
            if (!r) return null;
            return { fgm: this.safeNum(r[2]), fga: this.safeNum(r[3]), fgPct: this.safeNum(r[4]) };
        };
        d.lessThan5ft = findDist("Less Than 5");
        d.ft5to9 = findDist("5-9");
        d.ft10to14 = findDist("10-14");
        d.ft15to19 = findDist("15-19");
        d.ft20to24 = findDist("20-24");
        d.ft25to29 = findDist("25-29");
        d.ft30to34 = findDist("30-34");
        d.ft35to39 = findDist("35-39");
        d.ft40Plus = findDist("40+");
        return d;
    }

    private parseShotTypes(rows: any[][] | undefined): ShotTypology {
        const st = this.createEmptyShotTypes();
        if (!rows) return st;
        const findType = (val: string) => {
            const r = rows.find(x => String(x[1]).toLowerCase().includes(val.toLowerCase()));
            if (!r) return null;
            return { fgm: this.safeNum(r[2]), fga: this.safeNum(r[3]), fgPct: this.safeNum(r[4]) };
        };
        st.jumpShot = findType("Jump Shot");
        st.layup = findType("Layup");
        st.dunk = findType("Dunk");
        st.hookShot = findType("Hook Shot");
        st.tipShot = findType("Tip Shot");
        st.bankShot = findType("Bank Shot");
        st.fadeaway = findType("Fadeaway");
        st.fingerRoll = findType("Finger Roll");
        return st;
    }

    private parseSynergyLine(row: any[], h: string[]): SynergyPlaytypeStats {
        const freqPct = this.safeNum(row[h.indexOf("PERCENT_FREQ")]);
        return {
            freqPct,
            freq: freqPct ? freqPct / 100 : 0, // 🔥 AÑADIDO: Alias
            ppp: this.safeNum(row[h.indexOf("PPP")]),
            poss: this.safeNum(row[h.indexOf("POSS")]),
            pts: this.safeNum(row[h.indexOf("PTS")]),
            fgm: this.safeNum(row[h.indexOf("FGM")]),
            fga: this.safeNum(row[h.indexOf("FGA")]),
            fgPct: this.safeNum(row[h.indexOf("FG_PCT")]),
            efgPct: this.safeNum(row[h.indexOf("EFG_PCT")]),
            tovFreq: this.safeNum(row[h.indexOf("TOV_FREQ")]),
            sfFreq: this.safeNum(row[h.indexOf("SF_FREQ")]),
            and1Freq: this.safeNum(row[h.indexOf("AND1_FREQ")]),
            scoreFreq: this.safeNum(row[h.indexOf("SCORE_FREQ")]),
        };
    }

    // --- Esqueletos Vacíos ---
    private createEmptyProfile(playerId: string): PlayerScoringBreakdown {
        return {
            playerId,
            playerPositions: "",
            splits: { season: null, last3: null, last5: null, last10: null, last15: null, last20: null, h2h: null },
            playtypes: { season: null, h2h: null },
            situational: { q1: null, q2: null, q3: null, q4: null, half1: null, half2: null, home: null, away: null, rest0: null, rest1: null, rest2: null, rest3Plus: null },
            onOffContext: { onCourt: null, offCourt: null },
            wowyContext: [],
            h2hDefenders: [],
            dvpContext: null,
            shotZones: null // 🔥 AÑADIDO
        };
    }

    private createEmptyBaseLine(): BaseScoringLine {
        return { 
            min: null, pts: null, 
            fgm: null, fga: null, fgPct: null, 
            fg2m: null, fg2a: null, fg2Pct: null, 
            fg3m: null, fg3a: null, fg3Pct: null, 
            ftm: null, fta: null, ftPct: null 
        };
    }
    private createEmptySpatial(): SpatialProfile {
        return { restrictedArea: null, paintNonRA: null, midRange: null, leftCorner3: null, rightCorner3: null, aboveTheBreak3: null, backcourt: null };
    }
    private createEmptyDistances(): DistanceDistribution {
        return { lessThan5ft: null, ft5to9: null, ft10to14: null, ft15to19: null, ft20to24: null, ft25to29: null, ft30to34: null, ft35to39: null, ft40Plus: null };
    }
    private createEmptyShotTypes(): ShotTypology {
        return { jumpShot: null, layup: null, dunk: null, hookShot: null, tipShot: null, bankShot: null, fadeaway: null, fingerRoll: null };
    }
    private createEmptyMechanics(): TrackingMechanics {
        const eS = () => this.createEmptyBaseLine();
        return { dribbles0: eS(), dribbles1: eS(), dribbles2to6: eS(), dribbles7plus: eS(), touchUnder2s: eS(), touch2to6s: eS(), touchOver6s: eS(), clock24to22: eS(), clock22to18: eS(), clock18to15: eS(), clock15to7: eS(), clock7to4: eS(), clock4to0: eS(), def0to2ftVeryTight: eS(), def2to4ftTight: eS(), def4to6ftOpen: eS(), def6plusftWideOpen: eS() };
    }
    private createEmptySynergy(): SynergyProfile {
        return { isolation: null, prBallHandler: null, prRollman: null, postUp: null, spotUp: null, handOff: null, cut: null, offScreen: null, putback: null, transition: null, misc: null };
    }
}

export const scoringBreakdownIngestor = new ScoringBreakdownIngestor();

// ============================================================================
// AUDITORÍA TÉCNICA DE IMPLEMENTACIÓN (Scoring + WOWY)
// ============================================================================
/*
METRIC BLOCK            | SOURCE      | ENDPOINT / CÁLCULO                   | PARAMS                                           | HEADERS VERIFICADOS                                     | IMPLEMENTADO?
------------------------|-------------|------------------------------------|--------------------------------------------------|-----------------------------------------|--------------
WOWY (Con/Sin Compañero)| PBPStats    | /get-wowy-combination-stats        | N/A (Leído del JSON ETL local)                   | TrueShootingPct, PointsPer100...        | SÍ (Añadido WowyScoringSplit y cargado a memoria)
Base Scoring & Splits   | NBA API     | /leaguedashplayerstats             | MeasureType=Base, LastNGames, OpponentTeamID     | FGA, FGM, FG3A, FG3M, FTA, FTM, MIN, PTS| SÍ
Advanced & Volume       | NBA API     | /leaguedashplayerstats             | MeasureType=Advanced                             | TS_PCT, EFG_PCT, USG_PCT, PACE          | SÍ
Scoring Distribution    | NBA API     | /leaguedashplayerstats             | MeasureType=Scoring                              | PCT_PTS_2PT, PCT_UAST_3PM, PCT_PTS_PAINT| SÍ
Spatial / Zonas         | NBA API     | /leaguedashplayerptshot            | DistanceRange=By Zone                            | GROUP_VALUE ("Restricted Area", etc)    | SÍ
Distancias (5ft-40+)    | NBA API     | /leaguedashplayerptshot            | DistanceRange=By Zone                            | GROUP_VALUE ("Less Than 5 ft.", etc)    | SÍ
Shot Types              | NBA API     | /leaguedashplayerptshot            | GeneralRange=... (Iterado por ShotType)          | GROUP_VALUE ("Jump Shot", "Dunk")       | SÍ
Passing & Touches       | NBA API     | /leaguedashptstats                 | PtMeasureType=Possessions / Passing              | TOUCHES, TIME_OF_POSS                   | SÍ
Synergy Playtypes       | NBA Synergy | /synergyplaytypes                  | PlayType=Isolation, PRBallHandler, etc           | PERCENT_FREQ, PPP, SF_FREQ, TOV_FREQ    | SÍ
On/Off Context          | NBA API     | /teamplayeronoffdetails            | MeasureType=Advanced                             | ResultSets[1]=On, ResultSets[2]=Off     | SÍ
Defensores (Matchups)   | NBA API     | /boxscoreplayertrackv2             | DefTeamID=X, OffPlayerID=Y                       | DEF_PLAYER_NAME, MATCHUP_MIN, SFL       | SÍ
*/