"""
05_impact_metrics_engine.py
===========================
Fase 3C: El Santo Grial (Impact & Advanced Ratings).
Diccionario de parámetros completo restaurado para evitar el HTTP 500.
"""

import os
import time
import logging
import pandas as pd
import unicodedata
from io import StringIO
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_Impact")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")
os.makedirs(GOLD_DIR, exist_ok=True)

STATS_HEADERS = {
    'Host': 'stats.nba.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Accept': 'application/json, text/plain, */*',
    'Referer': 'https://www.nba.com/',
    'Origin': 'https://stats.nba.com',
}

def normalize_name(name):
    if pd.isna(name): return name
    n = unicodedata.normalize('NFKD', str(name)).encode('ASCII', 'ignore').decode('utf-8')
    n = n.replace('.', '').replace(' Jr', '').replace(' Sr', '').replace(' II', '').replace(' III', '')
    return n.strip().lower()

def extract_impact_metrics(season="2025-26"):
    logger.info("Iniciando Fase 3C: Extracción de Métricas de Impacto...")
    
    logger.info("1/2: Obteniendo de NBA Advanced Ratings...")
    url_nba = "https://stats.nba.com/stats/leaguedashplayerstats"
    # DICCIONARIO COMPLETO RESTAURADO (Evita el HTTP 500)
    params_nba = {
        "MeasureType": "Advanced", "PerMode": "PerGame", "PlusMinus": "N",
        "PaceAdjust": "N", "Rank": "N", "LeagueID": "00", "Season": season, 
        "SeasonType": "Regular Season", "PORound": "0", "Outcome": "", "Location": "",
        "Month": "0", "SeasonSegment": "", "DateFrom": "", "DateTo": "",
        "OpponentTeamID": "0", "VsConference": "", "VsDivision": "", "TeamID": "0",
        "Conference": "", "Division": "", "GameSegment": "", "Period": "0", "ShotClockRange": "",
        "LastNGames": "0", "GameScope": "", "PlayerExperience": "", "PlayerPosition": "",
        "StarterBench": "", "DraftYear": "", "DraftPick": "", "College": "", "Country": "",
        "Height": "", "Weight": "", "TwoWay": "0"
    }
    
    df_nba_adv = pd.DataFrame()
    for attempt in range(3):
        try:
            r = requests.get(url_nba, params=params_nba, headers=STATS_HEADERS, impersonate="chrome120", timeout=15)
            if r.status_code == 200:
                data = r.json()['resultSets'][0]
                df_nba_adv = pd.DataFrame(data['rowSet'], columns=data['headers'])
                cols_to_keep = ['PLAYER_ID', 'OFF_RATING', 'DEF_RATING', 'NET_RATING', 'AST_PCT', 'REB_PCT', 'USG_PCT', 'PIE', 'PACE']
                df_nba_adv = df_nba_adv[cols_to_keep]
                logger.info(f"✅ NBA Advanced extraído: {len(df_nba_adv)} jugadores.")
                break
            else:
                logger.warning(f"Intento {attempt+1} fallido en NBA Advanced - HTTP {r.status_code}")
                time.sleep(2)
        except Exception as e:
            logger.warning(f"Excepción en NBA Advanced (Intento {attempt+1}): {e}")
            time.sleep(2)

    time.sleep(2)

    logger.info("2/2: Obteniendo de Basketball Reference...")
    season_end_year = "20" + season[-2:] 
    url_bref = f"https://www.basketball-reference.com/leagues/NBA_{season_end_year}_advanced.html"
    
    df_bref = pd.DataFrame()
    for attempt in range(3):
        try:
            r_bref = requests.get(url_bref, impersonate="chrome120", timeout=15)
            if r_bref.status_code == 200:
                tables = pd.read_html(StringIO(r_bref.text))
                temp_df = tables[0]
                temp_df = temp_df[temp_df['Player'] != 'Player'].copy()
                temp_df['Player'] = temp_df['Player'].str.replace('*', '', regex=False)
                
                if 'Tm' in temp_df.columns:
                    temp_df['Tm'] = temp_df['Tm'].astype(str)
                    temp_df = temp_df.sort_values('Tm', ascending=False).drop_duplicates(subset=['Player'])
                else:
                    temp_df = temp_df.drop_duplicates(subset=['Player'])
                
                cols_bref = ['Player', 'PER', 'TS%', 'BPM', 'VORP', 'WS', 'WS/48']
                available_cols = [c for c in cols_bref if c in temp_df.columns]
                temp_df = temp_df[available_cols]
                
                temp_df = temp_df.rename(columns={'Player': 'PLAYER_NAME', 'TS%': 'TS%_Bref'})
                temp_df['JOIN_NAME'] = temp_df['PLAYER_NAME'].apply(normalize_name)
                temp_df = temp_df.drop(columns=['PLAYER_NAME'])
                
                df_bref = temp_df
                logger.info(f"✅ Basketball Reference extraído: {len(df_bref)} jugadores únicos.")
                break
            else:
                logger.warning(f"Intento {attempt+1} fallido en B-Ref - HTTP {r.status_code}")
                time.sleep(2)
        except Exception as e:
            logger.warning(f"Excepción en B-Ref (Intento {attempt+1}): {e}")
            time.sleep(2)

    v2_path = os.path.join(GOLD_DIR, f"master_profiles_v2_{season}.parquet")
    if os.path.exists(v2_path):
        df_master = pd.read_parquet(v2_path)
        
        if not df_nba_adv.empty:
            df_master = pd.merge(df_master, df_nba_adv, on='PLAYER_ID', how='left')
            
        if not df_bref.empty:
            df_master['JOIN_NAME'] = df_master['PLAYER_NAME'].apply(normalize_name)
            df_master = pd.merge(df_master, df_bref, on='JOIN_NAME', how='left')
            df_master = df_master.drop(columns=['JOIN_NAME'])
            
        df_master['MINpg'] = pd.to_numeric(df_master.get('MINpg', 0), errors='coerce')
        
        if 'NET_RATING' in df_master.columns:
            df_sorted = df_master[df_master['MINpg'] > 15].sort_values(by='NET_RATING', ascending=False)
        else:
            df_sorted = df_master[df_master['MINpg'] > 15]
            logger.warning("No se pudo ordenar por NET_RATING porque el endpoint de NBA Advanced falló.")
        
        out_parquet = os.path.join(GOLD_DIR, f"master_profiles_v3_FINAL_{season}.parquet")
        out_csv = os.path.join(GOLD_DIR, f"master_profiles_v3_FINAL_{season}.csv")
        
        df_master.to_parquet(out_parquet, index=False)
        df_master.to_csv(out_csv, index=False)
        
        logger.info("✅ FASE 3C Completada: PERFIL MAESTRO FINAL CREADO.")
        
        logger.info("--- MVP RACE SEGÚN IMPACTO GLOBAL ---")
        try:
            if 'VORP' in df_sorted.columns:
                top_mvps = df_sorted.sort_values(by='VORP', ascending=False).head(3)
                for _, row in top_mvps.iterrows():
                    logger.info(f"{row['PLAYER_NAME']}: {row.get('VORP', 'N/A')} VORP | {row.get('BPM', 'N/A')} BPM | {row.get('NET_RATING', 'N/A')} NetRtg")
        except: pass

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== 🏆 CONSTRUYENDO PERFIL MAESTRO TEMPORADA {s} ===")
        extract_impact_metrics(season=s)
        time.sleep(3)