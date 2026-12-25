"""
06_lineups_synergy_engine.py
============================
Fase 4: Sinergias y Quintetos (Lineup Intelligence).
Extrae las combinaciones de 2, 3, 4 y 5 jugadores de cada equipo,
obteniendo sus métricas avanzadas (Net Rating, TS%, AST Ratio, etc.).
"""

import os
import time
import logging
import pandas as pd
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_Lineups")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")
os.makedirs(GOLD_DIR, exist_ok=True)

STATS_HEADERS = {
    'Host': 'stats.nba.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Referer': 'https://www.nba.com/',
    'Origin': 'https://stats.nba.com',
    'x-nba-stats-origin': 'stats',
    'x-nba-stats-token': 'true',
}

def extract_lineups(season="2025-26"):
    logger.info("Iniciando Fase 4: Hackeo de Sinergias y Lineups...")
    url_lineups = "https://stats.nba.com/stats/leaguedashlineups"
    
    # Tamaños de combinación que pediste: Duplas, Tríos, Cuartetos y Quintetos
    group_sizes = [2, 3, 4, 5]
    
    for size in group_sizes:
        logger.info(f"Extrayendo métricas para combinaciones de {size} jugadores (GroupQuantity={size})...")
        
        # Parámetros estrictos para el endpoint Advanced Lineups
        params = {
            "Conference": "", "DateFrom": "", "DateTo": "", "Division": "",
            "GameID": "", "GameSegment": "", "GroupQuantity": str(size), "LastNGames": "0",
            "LeagueID": "00", "Location": "", "MeasureType": "Advanced", # Advanced para NetRtg
            "Month": "0", "OpponentTeamID": "0", "Outcome": "", "PORound": "0",
            "PaceAdjust": "N", "PerMode": "Totals", "Period": "0", "PlusMinus": "N",
            "Rank": "N", "Season": season, "SeasonSegment": "", "SeasonType": "Regular Season",
            "ShotClockRange": "", "TeamID": "0", "VsConference": "", "VsDivision": ""
        }
        
        try:
            r = requests.get(url_lineups, params=params, headers=STATS_HEADERS, impersonate="chrome120", timeout=20)
            
            if r.status_code == 200:
                data = r.json()['resultSets'][0]
                df_lineup = pd.DataFrame(data['rowSet'], columns=data['headers'])
                
                # Filtrar basura: Solo queremos lineups que hayan jugado más de 30 minutos juntos en todo el año
                df_lineup = df_lineup[df_lineup['MIN'] > 30].copy()
                
                # Columnas críticas de impacto colectivo
                cols_to_keep = [
                    'GROUP_ID', 'GROUP_NAME', 'TEAM_ABBREVIATION', 'MIN', 
                    'OFF_RATING', 'DEF_RATING', 'NET_RATING', 
                    'AST_PCT', 'TS_PCT', 'PACE'
                ]
                df_lineup = df_lineup[cols_to_keep]
                
                # Ordenar por Net Rating
                df_lineup = df_lineup.sort_values(by='NET_RATING', ascending=False)
                
                # Exportar
                out_parquet = os.path.join(GOLD_DIR, f"lineups_{size}man_{season}.parquet")
                out_csv = os.path.join(GOLD_DIR, f"lineups_{size}man_{season}.csv")
                df_lineup.to_parquet(out_parquet, index=False)
                df_lineup.to_csv(out_csv, index=False)
                
                logger.info(f"✅ {size}-Men Lineups: {len(df_lineup)} combinaciones válidas guardadas.")
                
                # Mostrar el mejor lineup de ese tamaño por consola
                if not df_lineup.empty:
                    best = df_lineup.iloc[0]
                    logger.info(f"   🔥 Mejor {size}-Man (Min >30m): {best['GROUP_NAME']} ({best['TEAM_ABBREVIATION']}) -> +{best['NET_RATING']} NetRtg | {best['MIN']} Minutos")
            else:
                logger.error(f"Fallo HTTP {r.status_code} al extraer lineups de {size}")
                
        except Exception as e:
            logger.error(f"Error extrayendo lineups de {size}: {e}")
            
        time.sleep(2.0) # Pausa larga para no asustar al servidor con peticiones tan pesadas

    logger.info("✅ FASE 4 COMPLETADA: Sinergias almacenadas en la Capa Oro.")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== 👥 HACKEANDO SINERGIAS (Lineups) TEMPORADA {s} ===")
        extract_lineups(season=s)
        time.sleep(3)