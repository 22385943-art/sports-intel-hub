// src/Projection Engine/Non Breakdown Ingestors/nba_etl_engine.js
// Ejecución desde la raíz del proyecto: node "src/Projection Engine/Non Breakdown Ingestors/nba_etl_engine.js"

const fs = require('fs');
const path = require('path');
const https = require('https');

const SEASON = "2025-26"; 

// Ajuste crítico de ruta: Retrocedemos 3 niveles para llegar a la raíz y entrar en public/data
// (Non Breakdown Ingestors -> Projection Engine -> src -> raíz -> public/data)
const DATA_DIR = path.join(__dirname, '../../../public/data');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const headersNBA = {
    'Host': 'stats.nba.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Referer': 'https://stats.nba.com/',
    'Connection': 'keep-alive',
};

// Fetcher para NBA API
const fetchNBA = (endpoint) => {
    return new Promise((resolve, reject) => {
        https.get(`https://stats.nba.com/stats${endpoint}`, { headers: headersNBA }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } 
                catch (e) { reject(`Error parseando JSON de ${endpoint}`); }
            });
        }).on('error', reject);
    });
};

// Fetcher para PBPStats API (WOWY)
const fetchPBPStats = (endpoint) => {
    return new Promise((resolve, reject) => {
        https.get(`https://api.pbpstats.com${endpoint}`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } 
                catch (e) { resolve(null); }
            });
        }).on('error', reject);
    });
};

async function runPipeline() {
    console.log("🚀 Iniciando Pipeline ETL de Precisión Quant...");

    try {
        // 1. INGESTA DE LINEUPS DE 5 HOMBRES (Buscando el Net Rating real de los quintetos)
        console.log("📥 Descargando Lineups (5-men) Avanzados...");
        const lineupsData = await fetchNBA(`/leaguedashlineups?GroupQuantity=5&LastNGames=0&LeagueID=00&MeasureType=Advanced&Month=0&OpponentTeamID=0&PaceAdjust=N&PerMode=Totals&Period=0&PlusMinus=N&Rank=N&Season=${SEASON}&SeasonType=Regular%20Season&TeamID=0`);
        
        if (lineupsData && lineupsData.resultSets) {
            const lineups = lineupsData.resultSets[0].rowSet.map(r => ({
                groupId: r[1],
                teamId: r[3],
                minutes: r[9],
                offRtg: r[10],
                defRtg: r[11],
                netRtg: r[12],
                tsPct: r[17],
                pace: r[23]
            })).filter(l => l.minutes > 15); // Filtro de relevancia

            fs.writeFileSync(path.join(DATA_DIR, `lineups_advanced_${SEASON}.json`), JSON.stringify(lineups, null, 2));
        }

        // 2. INGESTA DE SYNERGIES / PLAYTYPES (Ej: Aislamiento)
        console.log("📥 Descargando Sinergias y Playtypes...");
        const isoData = await fetchNBA(`/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=Isolation&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${SEASON}`);
        
        if (isoData && isoData.resultSets) {
            const playtypes = isoData.resultSets[0].rowSet.map(r => ({
                playerId: r[1],
                playType: "Isolation",
                freq: r[7],
                ppp: r[9],
                efg: r[13]
            }));

            fs.writeFileSync(path.join(DATA_DIR, `playtypes_${SEASON}.json`), JSON.stringify(playtypes, null, 2));
        }

        // 3. INGESTA DE ON/OFF BÁSICO GLOBAL
        console.log("📥 Calculando Deltas On/Off Globales...");
        const onOffData = await fetchNBA(`/leaguedashplayerstats?LeagueID=00&MeasureType=Advanced&PerMode=PerGame&PlusMinus=N&Rank=N&Season=${SEASON}&SeasonType=Regular%20Season`);
        
        if (onOffData && onOffData.resultSets) {
            const onOff = onOffData.resultSets[0].rowSet.map(r => ({
                playerId: r[0],
                bpm: r[27] || 0, 
                pie: r[32] || 0
            }));

            fs.writeFileSync(path.join(DATA_DIR, `on_off_metrics_${SEASON}.json`), JSON.stringify(onOff, null, 2));
        }

        // 4. INGESTA WOWY VÍA PBPSTATS
        console.log("📥 Extrayendo datos WOWY desde PBPStats...");
        
        // Iteración de prueba para tu entorno (OKC: SGA & J-Dub)
        const teamId = "1610612760"; 
        const player1Id = "1628983"; 
        const player2Id = "1631114"; 
        
        const wowyData = await fetchPBPStats(`/get-wowy-combination-stats/nba?TeamId=${teamId}&Season=${SEASON}&SeasonType=Regular%2BSeason&PlayerIds=${player1Id},${player2Id}`);
        
        const wowyResults = [];

        if (wowyData && wowyData.results) {
            const bothOn = wowyData.results.find(r => r.DefPlayer1Id && r.DefPlayer2Id);
            const p1OnOff2 = wowyData.results.find(r => r.DefPlayer1Id && !r.DefPlayer2Id);

            if (bothOn && p1OnOff2) {
                wowyResults.push({
                    playerId: player1Id,
                    teammateId: player2Id,
                    onCourt: {
                        minutes: bothOn.Minutes,
                        astPct: bothOn.AssistPct || 0,
                        tovPct: bothOn.TurnoverPct || 0,
                        usgPct: bothOn.UsagePct || 0,
                        astPer100: bothOn.AssistsPer100Possessions || 0,
                        tovPer100: bothOn.TurnoversPer100Possessions || 0
                    },
                    offCourt: {
                        minutes: p1OnOff2.Minutes,
                        astPct: p1OnOff2.AssistPct || 0,
                        tovPct: p1OnOff2.TurnoverPct || 0,
                        usgPct: p1OnOff2.UsagePct || 0,
                        astPer100: p1OnOff2.AssistsPer100Possessions || 0,
                        tovPer100: p1OnOff2.TurnoversPer100Possessions || 0
                    }
                });
            }
        }

        fs.writeFileSync(path.join(DATA_DIR, `wowy_playmaking_${SEASON}.json`), JSON.stringify(wowyResults, null, 2));
        
        console.log("✅ Pipeline Completado. Datos guardados en /public/data/");
        console.log("💡 INFO: Para DARKO, EPM y LEBRON, debes descargar sus archivos CSV oficiales y convertirlos a JSON en la misma carpeta public/data/.");

    } catch (err) {
        console.error("❌ Error Crítico en el Pipeline:", err);
    }
}

runPipeline();