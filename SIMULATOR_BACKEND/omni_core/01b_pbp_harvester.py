"""
01b_pbp_harvester.py
====================
Fase 1b: Extractor Exclusivo de Play-By-Play (Plan C).
Migración al endpoint playbyplayv3 (El nuevo estándar de la NBA).
"""
import os
import time
import logging
import pandas as pd
from tqdm import tqdm
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("OmniHarvester_PBP")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SILVER_DIR = os.path.join(BASE_DIR, "data", "silver")
os.makedirs(SILVER_DIR, exist_ok=True)

# Cabeceras perfectas: Token + User Agent explícito
STATS_HEADERS = {
    'Host': 'stats.nba.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.nba.com/',
    'Origin': 'https://stats.nba.com',
    'x-nba-stats-origin': 'stats',
    'x-nba-stats-token': 'true',
}

def harvest_pbp_only(season="2025-26"):
    season_prefix = season[2:4]
    game_ids = [f"002{season_prefix}0{str(i).zfill(4)}" for i in range(1, 1231)]
    
    all_pbp = []
    # Usamos el endpoint V3 (Moderno y activo)
    stats_url = "https://stats.nba.com/stats/playbyplayv3"
    output_path = os.path.join(SILVER_DIR, f"playbyplay_{season}.parquet")
    
    logger.info("Activando Plan C: Infiltración en servidor PlayByPlayV3...")
    
    for gid in tqdm(game_ids, desc="Descargando PBP V3"):
        try:
            params = {"GameID": gid, "StartPeriod": "0", "EndPeriod": "0"}
            r = requests.get(stats_url, params=params, headers=STATS_HEADERS, impersonate="chrome120", timeout=15)
            
            if r.status_code == 200:
                data = r.json()
                # El V3 devuelve los datos dentro de 'game' -> 'actions'
                if "game" in data and "actions" in data["game"]:
                    df_pbp = pd.DataFrame(data["game"]["actions"])
                    df_pbp["GAME_ID"] = gid
                    all_pbp.append(df_pbp)
                else:
                    logger.error(f"JSON vacío en {gid}. La liga devolvió: {data}")
            else:
                logger.error(f"Error {r.status_code} en partido {gid}")
                
            time.sleep(0.8) # Pausa técnica para no activar alarmas de volumen
            
        except Exception as e:
            logger.error(f"Fallo de conexión en {gid}: {e}")
            time.sleep(2.0)

    if all_pbp:
        final_pbp = pd.concat(all_pbp, ignore_index=True)
        final_pbp.to_parquet(output_path, index=False)
        logger.info(f"✅ ¡PBP V3 Completado! {len(final_pbp)} jugadas guardadas en Parquet.")
    else:
        logger.error("❌ Extracción fallida.")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== ⏳ INICIANDO EXTRACCIÓN PBP V3 TEMPORADA {s} ===")
        harvest_pbp_only(season=s)
        time.sleep(5)