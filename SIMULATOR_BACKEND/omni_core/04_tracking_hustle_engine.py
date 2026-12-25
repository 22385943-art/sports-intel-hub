"""
04_tracking_hustle_engine.py
============================
Fase 3B: Ingesta de Tracking Data (Second Spectrum).
Versión V3 (Revisión CDO): Reintentos implementados y eliminación de fillna(0) 
para preservar los NaN reales y evitar Data Leakage.
"""

import os
import time
import logging
import pandas as pd
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_Tracking")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")
os.makedirs(GOLD_DIR, exist_ok=True)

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

def extract_tracking_and_hustle(season="2025-26"):
    logger.info("Iniciando infiltración en los servidores de Second Spectrum...")
    
    # --- 1. HUSTLE STATS ---
    logger.info("1/2: Descargando métricas de Hustle...")
    url_hustle = "https://stats.nba.com/stats/leaguehustlestatsplayer"
    params_hustle = {
        "Season": season, "SeasonType": "Regular Season", 
        "PerMode": "PerGame", "LeagueID": "00",
        "College": "", "Conference": "", "Country": "", "DateFrom": "", "DateTo": "",
        "Division": "", "DraftPick": "", "DraftYear": "", "Height": "", "Location": "",
        "Month": "0", "OpponentTeamID": "0", "Outcome": "", "PlayerExperience": "",
        "PlayerPosition": "", "TeamID": "0", "VsConference": "", "VsDivision": "", "Weight": ""
    }
    
    df_hustle = pd.DataFrame()
    for attempt in range(3):
        try:
            r = requests.get(url_hustle, params=params_hustle, headers=STATS_HEADERS, impersonate="chrome120", timeout=15)
            if r.status_code == 200:
                data = r.json()['resultSets'][0]
                df_hustle = pd.DataFrame(data['rowSet'], columns=data['headers'])
                df_hustle = df_hustle[['PLAYER_ID', 'PLAYER_NAME', 'CONTESTED_SHOTS', 'DEFLECTIONS', 'SCREEN_ASSISTS', 'CHARGES_DRAWN', 'LOOSE_BALLS_RECOVERED']]
                logger.info(f"✅ Hustle Data extraído: {len(df_hustle)} jugadores.")
                break
            else:
                logger.warning(f"Intento {attempt+1} fallido en Hustle - HTTP {r.status_code}")
                time.sleep(2)
        except Exception as e:
            logger.warning(f"Excepción en Hustle (Intento {attempt+1}): {e}")
            time.sleep(2)

    time.sleep(1.5)

    # --- 2. TRACKING STATS ---
    logger.info("2/2: Descargando métricas de Tracking (Passing)...")
    url_tracking = "https://stats.nba.com/stats/leaguedashptstats"
    params_tracking = {
        "College": "", "Conference": "", "Country": "", "DateFrom": "", "DateTo": "",
        "Division": "", "DraftPick": "", "DraftYear": "", "Height": "", "LastNGames": "0",
        "LeagueID": "00", "Location": "", "Month": "0", "OpponentTeamID": "0", "Outcome": "",
        "PORound": "0", "PerMode": "PerGame", "PlayerExperience": "", "PlayerOrTeam": "Player",
        "PlayerPosition": "", "PtMeasureType": "Passing", "Season": season, "SeasonSegment": "",
        "SeasonType": "Regular Season", "StarterBench": "", "TeamID": "0", "VsConference": "",
        "VsDivision": "", "Weight": ""
    }
    
    df_passing = pd.DataFrame()
    for attempt in range(3):
        try:
            r = requests.get(url_tracking, params=params_tracking, headers=STATS_HEADERS, impersonate="chrome120", timeout=15)
            if r.status_code == 200:
                data = r.json()['resultSets'][0]
                df_passing = pd.DataFrame(data['rowSet'], columns=data['headers'])
                df_passing = df_passing[['PLAYER_ID', 'PASSES_MADE', 'PASSES_RECEIVED', 'POTENTIAL_AST', 'SECONDARY_AST', 'AST_POINTS_CREATED']]
                logger.info(f"✅ Tracking Data extraído: {len(df_passing)} jugadores.")
                break
            else:
                logger.warning(f"Intento {attempt+1} fallido en Tracking - HTTP {r.status_code}")
                time.sleep(2)
        except Exception as e:
            logger.warning(f"Excepción en Tracking (Intento {attempt+1}): {e}")
            time.sleep(2)

    # --- 3. FUSIÓN MAESTRA (Con Degradación Elegante) ---
    if df_hustle.empty and df_passing.empty:
        logger.error("❌ Ambos endpoints fallaron tras reintentos. No se pudo crear el Master Profile V2.")
        return

    logger.info("Fusionando bases de datos de Inteligencia Avanzada...")
    
    df_advanced = pd.DataFrame()
    if not df_hustle.empty and not df_passing.empty:
        df_advanced = pd.merge(df_hustle, df_passing, on='PLAYER_ID', how='outer')
    elif not df_hustle.empty:
        df_advanced = df_hustle
    elif not df_passing.empty:
        df_advanced = df_passing

    p1_path = os.path.join(GOLD_DIR, f"advanced_metrics_p1_{season}.parquet")
    if os.path.exists(p1_path):
        df_p1 = pd.read_parquet(p1_path)
        
        if 'PLAYER_NAME' in df_advanced.columns:
            df_advanced = df_advanced.drop(columns=['PLAYER_NAME'])
            
        df_master = pd.merge(df_p1, df_advanced, on='PLAYER_ID', how='left')
        
        # ELIMINADO EL df_master.fillna(0) AQUÍ PARA DEJAR LOS NaN PUROS
        
        out_parquet = os.path.join(GOLD_DIR, f"master_profiles_v2_{season}.parquet")
        out_csv = os.path.join(GOLD_DIR, f"master_profiles_v2_{season}.csv")
        
        df_master.to_parquet(out_parquet, index=False)
        df_master.to_csv(out_csv, index=False)
        
        logger.info("✅ FASE 3B Completada: Master Profile V2 generado exitosamente.")
        
        if 'POTENTIAL_AST' in df_master.columns:
            logger.info("--- TOP 3 CREADORES DE JUEGO (Asistencias Potenciales) ---")
            top_ast = df_master.sort_values(by='POTENTIAL_AST', ascending=False).head(3)
            for _, row in top_ast.iterrows():
                logger.info(f"{row['PLAYER_NAME']}: {row['POTENTIAL_AST']} Pot. AST | {row['SECONDARY_AST']} Hockey AST | {row['PASSES_MADE']} Pases")
                
        if 'CONTESTED_SHOTS' in df_master.columns:
            logger.info("--- TOP 3 DEFENSORES SUCIOS (Tiros Punteados) ---")
            top_def = df_master.sort_values(by='CONTESTED_SHOTS', ascending=False).head(3)
            for _, row in top_def.iterrows():
                logger.info(f"{row['PLAYER_NAME']}: {row['CONTESTED_SHOTS']} Tiros Punteados | {row['DEFLECTIONS']} Deflections | {row['SCREEN_ASSISTS']} Screen Assists")
    else:
        logger.error("No se encontró el archivo de la Fase 3A en la Capa Oro.")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== 🛰️ EXTRAYENDO TRACKING & HUSTLE TEMPORADA {s} ===")
        extract_tracking_and_hustle(season=s)
        time.sleep(3)