"""
01_data_harvester.py
====================
Fase 1 (V6 - The Ghost Protocol): Extracción Institucional.
- Bypass de firewall Akamai mediante suplantación criptográfica (curl_cffi).
- Generación matemática de calendario (O(1) complejidad).
"""
import os
import time
import logging
import pandas as pd
from tqdm import tqdm
from curl_cffi import requests # El Bypass Cuantitativo

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("OmniHarvester_Ghost")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BRONZE_DIR = os.path.join(BASE_DIR, "data", "bronze", "2025_26")
SILVER_DIR = os.path.join(BASE_DIR, "data", "silver")

for d in [BRONZE_DIR, SILVER_DIR]:
    os.makedirs(d, exist_ok=True)

STATS_HEADERS = {
    'Host': 'stats.nba.com',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.nba.com/',
    'Origin': 'https://stats.nba.com',
}

class GhostNBAHarvester:
    def __init__(self, season="2025-26"):
        self.season = season
        # Calculamos el prefijo de la temporada (ej: "25" para "2025-26")
        self.season_prefix = season[2:4] 

    def extract_bulk_boxscores(self):
        logger.info("Iniciando Golpe Maestro (Bulk Boxscores) con Bypass Criptográfico...")
        url = "https://stats.nba.com/stats/leaguegamelog"
        params = {
            "Counter": "1000", "DateFrom": "", "DateTo": "",
            "Direction": "ASC", "LeagueID": "00", "PlayerOrTeam": "P",
            "Season": self.season, "SeasonType": "Regular Season", "Sorter": "DATE"
        }
        
        try:
            # IMPERSONATE='chrome120' es lo que destruye el firewall
            resp = requests.get(url, params=params, headers=STATS_HEADERS, impersonate="chrome120", timeout=30)
            if resp.status_code == 200:
                data = resp.json()
                headers = data['resultSets'][0]['headers']
                rows = data['resultSets'][0]['rowSet']
                df = pd.DataFrame(rows, columns=headers)
                
                # Normalización para Fase 2
                if 'TOV' in df.columns:
                    df = df.rename(columns={'TOV': 'TO'})
                    
                output_path = os.path.join(SILVER_DIR, f"boxscores_{self.season}.parquet")
                df.to_parquet(output_path, index=False)
                logger.info(f"✅ ¡GOLPE MAESTRO! {len(df)} registros descargados limpiamente.")
                return True
            else:
                logger.error(f"Error HTTP {resp.status_code}")
                return False
        except Exception as e:
            logger.error(f"Fallo en Bulk: {e}")
            return False

    def generate_game_ids(self):
        """Generación Matemática sin consultar a la API."""
        logger.info("Generando matriz de Game IDs mediante algoritmo determinista...")
        game_ids = [f"002{self.season_prefix}0{str(i).zfill(4)}" for i in range(1, 1231)]
        return game_ids

    def harvest_pbp(self, game_ids):
        logger.info("Iniciando extracción masiva de Play-by-Play...")
        all_pbp = []
        cdn_url = "https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_{}.json"
        stats_url = "https://stats.nba.com/stats/playbyplayv2"

        for gid in tqdm(game_ids, desc="Procesando PBP (Ghost Mode)"):
            success = False
            # 1. Intento rápido en CDN 
            try:
                r_cdn = requests.get(cdn_url.format(gid), impersonate="chrome120", timeout=5)
                # Si el CDN devuelve JSON válido, lo asimilamos
                if r_cdn.status_code == 200 and "application/json" in r_cdn.headers.get("content-type", ""):
                    data = r_cdn.json()["game"]["actions"]
                    for d in data: d["GAME_ID"] = gid
                    all_pbp.append(pd.DataFrame(data))
                    success = True
            except: pass

            # 2. Respaldo a API Histórica
            if not success:
                try:
                    params = {"GameID": gid, "StartPeriod": "0", "EndPeriod": "0"}
                    r_stats = requests.get(stats_url, params=params, headers=STATS_HEADERS, impersonate="chrome120", timeout=10)
                    if r_stats.status_code == 200:
                        data = r_stats.json()
                        headers = data['resultSets'][0]['headers']
                        rows = data['resultSets'][0]['rowSet']
                        df_pbp = pd.DataFrame(rows, columns=headers)
                        if not df_pbp.empty:
                            df_pbp["GAME_ID"] = gid
                            all_pbp.append(df_pbp)
                    time.sleep(0.3) # Pausa cortísima (Akamai ya nos ve como navegador real)
                except:
                    pass

        if all_pbp:
            logger.info("Consolidando Capa Plata (Play-by-Play Parquet)...")
            final_pbp = pd.concat(all_pbp, ignore_index=True)
            output_path = os.path.join(SILVER_DIR, f"playbyplay_{self.season}.parquet")
            final_pbp.to_parquet(output_path, index=False)
            logger.info(f"✅ ¡PBP Completado! {len(final_pbp)} jugadas procesadas.")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    
    for s in seasons:
        logger.info(f"=== ⏳ INICIANDO EXTRACCIÓN TEMPORADA {s} ===")
        harvester = GhostNBAHarvester(season=s)
        # 1. Extrae los boxscores masivos
        if harvester.extract_bulk_boxscores():
            # 2. Genera IDs
            gids = harvester.generate_game_ids()
            # 3. Descarga el PBP blindado
            harvester.harvest_pbp(gids)
        else:
            logger.error(f"Omitiendo PBP de la temporada {s} debido a fallo en Boxscores.")
            
        time.sleep(5) # Pausa larga por respeto al firewall entre temporadas