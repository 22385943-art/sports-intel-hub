import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// 1. CONFIGURACIÓN DEL SISTEMA Y CACHÉ
// ============================================================================
const SEASON = "2025-26";
const OFFSEASON_MODE = true; // 🔥 Modo desarrollo: Fuerza a OKC y SAS

const DATA_DIR = path.join(__dirname, '..', '..', '..', 'public', 'quant_data');
const CACHE_DIR = path.join(DATA_DIR, 'cache');
const BOXSCORE_CACHE = path.join(CACHE_DIR, 'boxscores');
const PBP_CACHE = path.join(CACHE_DIR, 'pbp');

[DATA_DIR, CACHE_DIR, BOXSCORE_CACHE, PBP_CACHE].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Headers indetectables robustos
const NBA_HEADERS = {
    'Host': 'stats.nba.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.nba.com/',
    'Origin': 'https://www.nba.com',
    'x-nba-stats-origin': 'stats',
    'x-nba-stats-token': 'true',
    'Connection': 'keep-alive'
};

const PBP_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Accept': 'application/json'
};

// Sleep dinámico y generoso (Anti-Baneos)
const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms || (Math.floor(Math.random() * 1000) + 1500)));
const longSleep = () => new Promise(r => setTimeout(r, 6000));

// ============================================================================
// 2. MOTORES DE EXTRACCIÓN (Con Graceful Degradation)
// ============================================================================
async function fetchNBA(endpoint) {
    const url = `https://stats.nba.com/stats${endpoint}`;
    console.log(`   📡 Petición: ${endpoint.split('?')[0]}...`);
    
    try {
        const res = await fetch(url, { headers: NBA_HEADERS, method: 'GET' });
        if (!res.ok) {
            console.error(`   ❌ Error API (${res.status}) en ${endpoint.split('?')[0]}`);
            return null;
        }
        return await res.json();
    } catch (e) {
        console.error(`   ❌ Fallo Red:`, e.message);
        return null;
    }
}

async function scrapeBRefAdvanced(season) {
    // 🔥 CORRECCIÓN FASE 4: Migración a PIE oficial de NBA.com
    console.log(`\n🕸️  Fase 4: Extrayendo Métricas de Impacto (PIE) en lugar de B-Ref...`);
    const pGen = `LastNGames=0&LeagueID=00&Month=0&OpponentTeamID=0&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlusMinus=N&Rank=N&Season=${season}&SeasonType=Regular%20Season&TeamID=0`;
    
    const advancedStats = await fetchNBA(`/leaguedashplayerstats?MeasureType=Advanced&${pGen}`);
    const data = [];

    if (advancedStats && advancedStats.resultSets && advancedStats.resultSets[0].rowSet) {
        const headers = advancedStats.resultSets[0].headers;
        const nameIdx = headers.indexOf("PLAYER_NAME");
        const pieIdx = headers.indexOf("PIE");
        const netRtgIdx = headers.indexOf("NET_RATING");
        const tsIdx = headers.indexOf("TS_PCT");
        const usgIdx = headers.indexOf("USG_PCT");
        const astPctIdx = headers.indexOf("AST_PCT");

        advancedStats.resultSets[0].rowSet.forEach(row => {
            data.push({
                name: row[nameIdx],
                pie: row[pieIdx],
                net_rating: row[netRtgIdx],
                ts_pct: row[tsIdx],
                usg_pct: row[usgIdx],
                ast_pct: row[astPctIdx],
                // Mapeamos a 0 las antiguas para no romper la estructura de la base de datos si ya las espera
                per: 0, 
                ws48: 0,
                obpm: 0,
                dbpm: 0,
                bpm: 0,
                vorp: 0
            });
        });
        console.log(`   ✅ Métricas de Impacto extraídas con éxito: ${data.length} jugadores en base de datos.`);
    } else {
        console.log(`   ❌ ALERTA: No se pudieron extraer las métricas de impacto de la API de la NBA.`);
    }
    return data;
}

async function fetchPBPStats(endpoint) {
    const url = `https://api.pbpstats.com${endpoint}`;
    console.log(`   📡 PBPStats: ${endpoint.split('?')[0]}...`);
    try {
        const res = await fetch(url, { headers: PBP_HEADERS });
        if (!res.ok) {
            console.log(`      [DEBUG] Error HTTP en PBPStats: Status ${res.status} - ${res.statusText}`);
            return null;
        }
        return await res.json();
    } catch (e) {
        console.error(`   ❌ Fallo PBPStats:`, e.message);
        return null;
    }
}

// Controladores del Data Lake (Caché)
function getFromCache(cachePath, id) {
    const file = path.join(cachePath, `${id}.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    return null;
}

function saveToCache(cachePath, id, data) {
    const file = path.join(cachePath, `${id}.json`);
    fs.writeFileSync(file, JSON.stringify(data));
}

// ============================================================================
// 3. EL PIPELINE MAESTRO
// ============================================================================
async function runPipeline() {
    console.log(`\n🚀 [ETL NIGHTLY] INICIANDO EXTRACCIÓN GLOBAL QUANT - SEASON: ${SEASON}`);
    console.log(`====================================================================`);

    let teamsPlayingToday = OFFSEASON_MODE ? ['1610612760', '1610612759'] : [];

    const pGen = `LastNGames=0&LeagueID=00&Month=0&OpponentTeamID=0&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlusMinus=N&Rank=N&Season=${SEASON}&SeasonType=Regular%20Season&TeamID=0`;
    
    // 🔥 CORRECCIÓN FASE 1: Volvemos a las variables globales para la liga entera. Eliminamos parámetros problemáticos.
    const pTracking = `LastNGames=0&LeagueID=00&Month=0&OpponentTeamID=0&PORound=0&PerMode=PerGame&PlayerOrTeam=Player&Season=${SEASON}&SeasonType=Regular%20Season&TeamID=0`;

    // ---------------------------------------------------------
    // FASE 1: JUGADORES
    // ---------------------------------------------------------
    console.log(`\n📦 FASE 1: Extrayendo Perfiles de Jugadores...`);
    
    const globalEndpoints = [
        { key: 'base', url: `/leaguedashplayerstats?MeasureType=Base&${pGen}` },
        { key: 'advanced', url: `/leaguedashplayerstats?MeasureType=Advanced&${pGen}` },
        { key: 'scoring', url: `/leaguedashplayerstats?MeasureType=Scoring&${pGen}` },
        { key: 'misc', url: `/leaguedashplayerstats?MeasureType=Misc&${pGen}` },
        { key: 'hustle', url: `/leaguehustlestatsplayer?${pGen}` },
        // 🔥 NUEVO (TENSOR B): Zonas de Tiro Granulares del Jugador
        { key: 'shotLocations', url: `/leaguedashplayershotlocations?DistanceRange=By+Zone&${pGen}` }
    ];

    // 🔥 CORRECCIÓN FASE 1: Usamos la URL limpia para toda la liga de una vez y eliminamos los endpoints de defensa/tiro que dan 400
    const trackingEndpoints = [
        { key: 'possessions', url: `/leaguedashptstats?PtMeasureType=Possessions&${pTracking}` },
        { key: 'passing', url: `/leaguedashptstats?PtMeasureType=Passing&${pTracking}` },
        { key: 'rebounding', url: `/leaguedashptstats?PtMeasureType=Rebounding&${pTracking}` },
        { key: 'drives', url: `/leaguedashptstats?PtMeasureType=Drives&${pTracking}` },
        { key: 'postTouches', url: `/leaguedashptstats?PtMeasureType=PostTouches&${pTracking}` },
        { key: 'paintTouches', url: `/leaguedashptstats?PtMeasureType=PaintTouches&${pTracking}` },
        // 🔥 NUEVO: Tracking defensivo granular (Zonas) para el Multiplicador Espacial
        { key: 'defRim', url: `/leaguedashptdefend?DefenseCategory=Less+Than+6+Ft&${pTracking}` },
        { key: 'defMid', url: `/leaguedashptdefend?DefenseCategory=Greater+Than+15+Ft&${pTracking}` }
    ];

    const playerData = {};

    for (const ep of globalEndpoints) {
        await sleep();
        playerData[ep.key] = await fetchNBA(ep.url);
    }

    for (const ep of trackingEndpoints) {
        await sleep();
        playerData[ep.key] = await fetchNBA(ep.url);
    }

    fs.writeFileSync(path.join(DATA_DIR, 'league_players.json'), JSON.stringify(playerData));
    console.log(`   ✅ Guardado: league_players.json`);

    // ---------------------------------------------------------
    // FASE 2: EQUIPOS
    // ---------------------------------------------------------
    console.log(`\n🏢 FASE 2: Extrayendo Perfiles de Equipos...`);
    const teamEndpoints = [
        { key: 'base', url: `/leaguedashteamstats?MeasureType=Base&${pGen}` },
        { key: 'advanced', url: `/leaguedashteamstats?MeasureType=Advanced&${pGen}` },
        { key: 'opponent', url: `/leaguedashteamstats?MeasureType=Opponent&${pGen}` },
        { key: 'fourFactors', url: `/leaguedashteamstats?MeasureType=Four%20Factors&${pGen}` },
        { key: 'misc', url: `/leaguedashteamstats?MeasureType=Misc&${pGen}` },
        { key: 'scoring', url: `/leaguedashteamstats?MeasureType=Scoring&${pGen}` },
        { key: 'clutchBase', url: `/leaguedashteamclutch?ClutchTime=Last%205%20Minutes&AheadBehind=Ahead%20or%20Behind&PointDiff=5&MeasureType=Base&${pGen}` },
        { key: 'clutchAdv', url: `/leaguedashteamclutch?ClutchTime=Last%205%20Minutes&AheadBehind=Ahead%20or%20Behind&PointDiff=5&MeasureType=Advanced&${pGen}` },
        { key: 'hustle', url: `/leaguehustlestatsteam?${pGen}` },
        { key: 'standings', url: `/leaguestandingsv3?LeagueID=00&Season=${SEASON}&SeasonType=Regular%20Season` },
        // 🔥 NUEVO (TENSOR B): Zonas de Tiro Defendidas por el Equipo (Weak Spots reales)
        { key: 'opponentShotLocations', url: `/leaguedashteamshotlocations?DistanceRange=By+Zone&MeasureType=Opponent&${pGen}` }
    ];

    const teamData = {};
    for (const ep of teamEndpoints) {
        await sleep();
        teamData[ep.key] = await fetchNBA(ep.url);
    }
    fs.writeFileSync(path.join(DATA_DIR, 'league_teams.json'), JSON.stringify(teamData));
    console.log(`   ✅ Guardado: league_teams.json`);

// ---------------------------------------------------------
    // FASE 3: SYNERGY PLAYTYPES
    // ---------------------------------------------------------
    console.log(`\n⚔️ FASE 3: Extrayendo Synergy (Playtypes Ofensivos y Defensivos)...`);
    const playtypesList = ["Isolation", "PRBallHandler", "PRRollman", "Postup", "Spotup", "Handoff", "Cut", "OffScreen", "Transition"];
    const synergyData = {};
    
    // 🔥 CORRECCIÓN: La API de la NBA ahora exige declarar "offensive" explícitamente
    const pSynOffense = `LeagueID=00&PerMode=PerGame&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${SEASON}&TypeGrouping=offensive`;
    const pSynDefense = `LeagueID=00&PerMode=PerGame&PlayerOrTeam=T&SeasonType=Regular%20Season&SeasonYear=${SEASON}&TypeGrouping=defensive`;

    for (const pt of playtypesList) {
        await sleep();
        synergyData[pt] = await fetchNBA(`/synergyplaytypes?PlayType=${pt}&${pSynOffense}`);
        
        await sleep();
        synergyData[`${pt}Defense`] = await fetchNBA(`/synergyplaytypes?PlayType=${pt}&${pSynDefense}`);
    }
    fs.writeFileSync(path.join(DATA_DIR, 'league_synergy.json'), JSON.stringify(synergyData));
    console.log(`   ✅ Guardado: league_synergy.json`);

    // ---------------------------------------------------------
    // FASE 4: SCRAPING B-REF (IMPACT METRICS)
    // ---------------------------------------------------------
    const brefData = await scrapeBRefAdvanced(SEASON);
    fs.writeFileSync(path.join(DATA_DIR, `bref_advanced_${SEASON}.json`), JSON.stringify(brefData));
    console.log(`   ✅ Guardado: bref_advanced_${SEASON}.json`);

    // ---------------------------------------------------------
    // FASE 5: DAILY MATCHUPS Y ON/OFF
    // ---------------------------------------------------------
    console.log(`\n🔥 FASE 5: Matchups del Día (Tracking Defensivo y On/Off)...`);
    const dailyData = { h2h_defense: {}, h2h_offense: {}, on_off: {}, lineups: {}, lineups2: {}, lineups3: {}, lineups5: {}, weak_spots: {}, rosters: {} };

    for (const tid of teamsPlayingToday) {
        console.log(`   -> Analizando Team ID: ${tid}`);
        
        const matchupParams = `DateFrom=&DateTo=&LeagueID=00&PORound=0&PerMode=Totals&Season=${SEASON}&SeasonType=Regular%20Season`;
        await sleep();
        dailyData.h2h_defense[tid] = await fetchNBA(`/leagueseasonmatchups?DefTeamID=${tid}&${matchupParams}`);
        await sleep();
        dailyData.h2h_offense[tid] = await fetchNBA(`/leagueseasonmatchups?OffTeamID=${tid}&${matchupParams}`);
        
        await sleep();
        dailyData.on_off[tid] = await fetchNBA(`/teamplayeronoffdetails?TeamID=${tid}&MeasureType=Advanced&${pGen}`);
        
        // 🔥 NUEVO: Lineups Granulares para Claude (Stat Line Shifts de Quintetos)
        await sleep();
        dailyData.lineups5[tid] = await fetchNBA(`/leaguedashlineups?GroupQuantity=5&TeamID=${tid}&MeasureType=Advanced&${pGen}`);
        await sleep();
        dailyData.lineups3[tid] = await fetchNBA(`/leaguedashlineups?GroupQuantity=3&TeamID=${tid}&MeasureType=Advanced&${pGen}`);
        await sleep();
        dailyData.lineups2[tid] = await fetchNBA(`/leaguedashlineups?GroupQuantity=2&TeamID=${tid}&MeasureType=Advanced&${pGen}`);
        // Mantenemos el legacy "lineups" para no romper el Front-End actual si lo está leyendo
        dailyData.lineups[tid] = dailyData.lineups5[tid];

        await sleep();
        dailyData.weak_spots[tid] = await fetchNBA(`/teamdashptshots?TeamID=${tid}&${pGen}`);
        await sleep();
        dailyData.rosters[tid] = await fetchNBA(`/commonteamroster?LeagueID=00&Season=${SEASON}&TeamID=${tid}`);
    }
    fs.writeFileSync(path.join(DATA_DIR, 'daily_matchups.json'), JSON.stringify(dailyData));
    console.log(`   ✅ Guardado: daily_matchups.json`);

    // ---------------------------------------------------------
    // FASE 6: PASSING NETWORKS
    // ---------------------------------------------------------
    console.log(`\n🏀 FASE 6: Redes de Pase (Passing Networks) para jugadores de hoy...`);
    const passingNetworks = {};
    for (const tid of teamsPlayingToday) {
        const roster = dailyData.rosters[tid]?.resultSets?.[0]?.rowSet || [];
        for (const row of roster) {
            const playerId = row[14] || row[13]; 
            if (playerId) {
                await sleep();
                console.log(`      Extrayendo pases de PlayerID: ${playerId}`);
                const pPass = `DateFrom=&DateTo=&GameSegment=&LastNGames=0&LeagueID=00&Location=&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PerMode=Totals&PlayerID=${playerId}&Season=${SEASON}&SeasonSegment=&SeasonType=Regular%20Season&TeamID=0&VsConference=&VsDivision=`;
                passingNetworks[playerId] = await fetchNBA(`/playerdashptpass?${pPass}`);
            }
        }
    }
    fs.writeFileSync(path.join(DATA_DIR, 'passing_networks.json'), JSON.stringify(passingNetworks));
    console.log(`   ✅ Guardado: passing_networks.json`);

    // ---------------------------------------------------------
    // FASE 8: EXTRACCIÓN DE BOX SCORES Y CLASIFICACIÓN DE DNP/DND/NWT
    // ---------------------------------------------------------
    console.log(`\n🕵️ FASE 8: Extrayendo Box Scores y Play-By-Play Timeline...`);
    const boxscoresData = {};
    const playByPlayData = {}; // 🔥 NUEVO: Data Lake de Eventos Temporales
    const rotationData = {}; 

    for (const tid of teamsPlayingToday) {
        console.log(`   -> Buscando calendario de Team ID: ${tid}`);
        await sleep();
        const schedule = await fetchNBA(`/leaguegamefinder?TeamID=${tid}&PlayerOrTeam=T&Season=${SEASON}&SeasonType=Regular%20Season`);
        
        if (schedule && schedule.resultSets && schedule.resultSets[0].rowSet.length > 0) {
            const h = schedule.resultSets[0].headers;
            const gameIds = schedule.resultSets[0].rowSet.map(r => r[h.indexOf("GAME_ID")]);
            
            boxscoresData[tid] = [];
            playByPlayData[tid] = [];
            const playerAppearances = {};
            const gamesToAnalyze = gameIds.length; 
            console.log(`      -> Procesando ${gamesToAnalyze} partidos históricos con Sistema de Caché...`);

            for (const gid of gameIds) {
                // 1. Caché BoxScore
                let box = getFromCache(BOXSCORE_CACHE, gid);
                if (!box) {
                    await sleep();
                    const rawBox = await fetchNBA(`/boxscoretraditionalv3?GameID=${gid}&LeagueID=00&playByPlay=false`);
                    if (rawBox && rawBox.boxScoreTraditional) {
                        box = rawBox.boxScoreTraditional;
                        saveToCache(BOXSCORE_CACHE, gid, box);
                    }
                }

                // 🔥 NUEVO: 2. Caché Play-by-Play (Para que Claude entienda Fouls/Garbage Time)
                let pbp = getFromCache(PBP_CACHE, gid);
                if (!pbp) {
                    await sleep(1000); // Pausa ligera extra por seguridad
                    const rawPbp = await fetchNBA(`/playbyplayv3?GameID=${gid}&LeagueID=00`);
                    if (rawPbp && rawPbp.game && rawPbp.game.actions) {
                        pbp = rawPbp.game.actions;
                        saveToCache(PBP_CACHE, gid, pbp);
                    }
                }

                if (box) boxscoresData[tid].push(box);
                if (pbp) playByPlayData[tid].push({ gameId: gid, actions: pbp });

                if (box) {
                    let allPlayers = [];
                    if (String(box.homeTeam?.teamId) === String(tid)) {
                        allPlayers = box.homeTeam?.players || [];
                    } else if (String(box.awayTeam?.teamId) === String(tid)) {
                        allPlayers = box.awayTeam?.players || [];
                    }

                    allPlayers.forEach(p => {
                        const pid = String(p.personId);
                        const comment = String(p.comment || "").toUpperCase();
                        const status = String(p.status || "").toUpperCase();
                        const minutes = p.statistics?.minutes || "";
                        const played = minutes !== "" && minutes !== "PT00M00.00S";

                        if (!playerAppearances[pid]) {
                            playerAppearances[pid] = { totalTeamGames: 0, activeGames: 0, dnpCd: 0, nwt: 0, dndInjury: 0 };
                        }
                        
                        playerAppearances[pid].totalTeamGames += 1;

                        if (status === "ACTIVE" && played) {
                            playerAppearances[pid].activeGames += 1;
                        } else if (comment.includes("DNP") && comment.includes("COACH")) {
                            playerAppearances[pid].dnpCd += 1;
                        } else if (comment.includes("NWT") || comment.includes("G LEAGUE") || comment.includes("ASSIGNMENT")) {
                            playerAppearances[pid].nwt += 1;
                        } else if (comment.includes("DND") || comment.includes("INJURY") || comment.includes("ILLNESS") || status === "INACTIVE") {
                            playerAppearances[pid].activeGames += 1;
                            playerAppearances[pid].dndInjury += 1;
                        } else {
                            playerAppearances[pid].activeGames += 1;
                        }
                    });
                }
            }

            for (const pid in playerAppearances) {
                const stats = playerAppearances[pid];
                rotationData[pid] = {
                    ...stats,
                    rotationRate: stats.totalTeamGames > 0 ? Number((stats.activeGames / stats.totalTeamGames).toFixed(3)) : 1.0
                };
            }
        }
    }
    fs.writeFileSync(path.join(DATA_DIR, 'daily_boxscores.json'), JSON.stringify(boxscoresData));
    fs.writeFileSync(path.join(DATA_DIR, 'rotation_timeline.json'), JSON.stringify(playByPlayData)); // 🔥 NUEVO JSON 
    fs.writeFileSync(path.join(DATA_DIR, 'rotation_status.json'), JSON.stringify(rotationData));
    console.log(`   ✅ Guardado: daily_boxscores.json, rotation_timeline.json y rotation_status.json`);

    // ---------------------------------------------------------
    // 🔥 FASE 7: WOWY (INYECCIÓN REAL DE PBPSTATS) 🔥
    // ---------------------------------------------------------
    console.log(`\n🏥 FASE 7: Creando Matrices de WOWY reales vía PBPStats...`);
    
    const injuries = { lastUpdated: new Date().toISOString(), inactivePlayers: [] };
    fs.writeFileSync(path.join(DATA_DIR, 'live_injuries.json'), JSON.stringify(injuries));

    const wowyDataGlobal = [];
    const pbpSeason = SEASON; 

    for (const tid of teamsPlayingToday) {
        console.log(`   -> Extrayendo combinaciones WOWY para Team ID: ${tid}`);
        const roster = dailyData.rosters[tid]?.resultSets?.[0]?.rowSet || [];
        
        for (const row of roster) {
            const playerId = row[14] || row[13]; 
            const playerName = row[3] || "Player";

            if (playerId) {
                console.log(`      Descargando impacto ON/OFF de ${playerName} (${playerId})... Esperando 6s.`);
                
                await longSleep(); 
                const onData = await fetchPBPStats(`/get-wowy-stats/nba?Type=Player&Season=${pbpSeason}&SeasonType=Regular%2BSeason&TeamId=${tid}&OnId=${playerId}`);
                
                await longSleep();
                const offData = await fetchPBPStats(`/get-wowy-stats/nba?Type=Player&Season=${pbpSeason}&SeasonType=Regular%2BSeason&TeamId=${tid}&OffId=${playerId}`);

                const onArray = onData?.multi_row_table_data || onData?.results || onData?.data || [];
                const offArray = offData?.multi_row_table_data || offData?.results || offData?.data || [];

                if (onArray.length > 0 && offArray.length > 0) {
                    onArray.forEach(onStats => {
                        const teammateId = String(onStats.EntityId);
                        const offStats = offArray.find(o => String(o.EntityId) === teammateId);

                        if (offStats && teammateId !== String(playerId)) {
                            wowyDataGlobal.push({
                                playerId: teammateId, 
                                teammateId: String(playerId), 
                                teammateName: playerName,
                                onCourt: {
                                    minutes: onStats.Minutes || 0,
                                    // PBPStats ya devuelve el Usage en formato 15.2 (entero), no multiplicamos
                                    usgPct: onStats.Usage || onStats.UsagePct || 0, 
                                    // PBPStats devuelve el TS en decimal (0.54), lo multiplicamos
                                    tsPct: (onStats.TsPct || onStats.TrueShooting || 0) * 100,
                                    ptsPer100: onStats.PtsPer100Poss || onStats.PointsPer100Possessions || 0,
                                    fgaPer100: onStats.FGA || onStats.FGAPer100Possessions || 0,
                                    fg3aPer100: onStats.FG3A || onStats.FG3APer100Possessions || 0,
                                    ftaPer100: onStats.FTA || onStats.FTAPer100Possessions || 0,
                                    plusMinusPer100: onStats.PlusMinus || onStats.PlusMinusPer100Possessions || 0,
                                    astPct: (onStats.AstPct || onStats.AssistPercent || 0) * 100
                                },
                                offCourt: {
                                    minutes: offStats.Minutes || 0,
                                    usgPct: offStats.Usage || offStats.UsagePct || 0,
                                    tsPct: (offStats.TsPct || offStats.TrueShooting || 0) * 100,
                                    ptsPer100: offStats.PtsPer100Poss || offStats.PointsPer100Possessions || 0,
                                    fgaPer100: offStats.FGA || offStats.FGAPer100Possessions || 0,
                                    fg3aPer100: offStats.FG3A || offStats.FG3APer100Possessions || 0,
                                    ftaPer100: offStats.FTA || offStats.FTAPer100Possessions || 0,
                                    plusMinusPer100: offStats.PlusMinus || offStats.PlusMinusPer100Possessions || 0,
                                    astPct: (offStats.AstPct || offStats.AssistPercent || 0) * 100
                                }
                            });
                        }
                    });
                }
            }
        }
    }

    fs.writeFileSync(path.join(DATA_DIR, `wowy_master_${SEASON}.json`), JSON.stringify(wowyDataGlobal));
    console.log(`   ✅ Guardado: wowy_master_${SEASON}.json (El archivo centralizado)`);

    const wowyCategories = ['scoring', 'playmaking', 'rebounding', 'blocks', 'steals', 'turnovers', 'threepoint', 'twopoint', 'freethrow'];
    for (const cat of wowyCategories) {
        fs.writeFileSync(path.join(DATA_DIR, `wowy_${cat}_${SEASON}.json`), JSON.stringify(wowyDataGlobal));
    }
    
    console.log(`   ✅ Guardado: 9 Archivos WOWY (Legacy) y live_injuries.json`);
    console.log(`\n🏆 [ETL NIGHTLY] Extracción Total completada con éxito. Listo para calcular.\n`);
}

runPipeline();