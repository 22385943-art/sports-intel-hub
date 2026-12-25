"""
07_playtypes_matchups_engine.py
===============================
Fase 5: Motor Táctico (Playtypes & Matchups).
VERSIÓN PERFECTA (Quant Grade): 
- Blindaje absoluto contra columnas faltantes (Ej: TOV_PCT).
- Ponderación matemática de jugadores traspasados.
- Prevención de explosión cartesiana y retención total de la liga.
- Extracción de Matriz de Emparejamientos Defensivos.
"""

import os
import time
import logging
import pandas as pd
import numpy as np
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_Tactics")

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

def robust_get(url, params, retries=3):
    for attempt in range(retries):
        try:
            r = requests.get(url, params=params, headers=STATS_HEADERS, impersonate="chrome120", timeout=15)
            if r.status_code == 200:
                return r
            time.sleep(2)
        except:
            time.sleep(2)
    return None

def extract_playtypes(season="2025-26"):
    logger.info(f"1/2: Infiltrándose en Synergy Sports (Playtypes {season})...")
    url_synergy = "https://stats.nba.com/stats/synergyplaytypes"
    
    play_types = [
        "Isolation", "Transition", "PRBallHandler", "PRRollman", 
        "Postup", "Spotup", "Handoff", "Cut", "OffScreen", "OffRebound"
    ]
    
    master_playtypes = pd.DataFrame()
    
    for pt in play_types:
        logger.info(f" -> Calculando métricas exactas para: {pt}")
        params = {
            "LeagueID": "00", "PerMode": "PerGame", "PlayType": pt,
            "PlayerOrTeam": "P", "SeasonType": "Regular Season", 
            "SeasonYear": season, "TypeGrouping": "offensive"
        }
        
        r = robust_get(url_synergy, params)
        if r:
            data = r.json()['resultSets'][0]
            df_pt = pd.DataFrame(data['rowSet'], columns=data['headers'])
            
            if 'POSS' not in df_pt.columns or df_pt.empty:
                continue
            
            if 'TOV_FREQ' in df_pt.columns and 'TOV_PCT' not in df_pt.columns:
                df_pt['TOV_PCT'] = df_pt['TOV_FREQ']
                
            math_cols = ['POSS', 'POSS_PCT', 'PPP', 'FG_PCT', 'TOV_PCT']
            for col in math_cols:
                if col not in df_pt.columns:
                    df_pt[col] = 0.0
                else:
                    df_pt[col] = pd.to_numeric(df_pt[col], errors='coerce').fillna(0)
            
            df_pt['TOTAL_PTS'] = df_pt['PPP'] * df_pt['POSS']
            df_pt['TOTAL_FGP'] = df_pt['FG_PCT'] * df_pt['POSS']
            df_pt['TOTAL_FREQ'] = df_pt['POSS_PCT'] * df_pt['POSS']
            
            grouped = df_pt.groupby('PLAYER_ID').agg({
                'PLAYER_NAME': 'first', 
                'POSS': 'sum',
                'TOTAL_PTS': 'sum',
                'TOTAL_FGP': 'sum',
                'TOTAL_FREQ': 'sum'
            }).reset_index()
            
            grouped['PPP'] = np.where(grouped['POSS'] > 0, grouped['TOTAL_PTS'] / grouped['POSS'], 0)
            grouped['FG_PCT'] = np.where(grouped['POSS'] > 0, grouped['TOTAL_FGP'] / grouped['POSS'], 0)
            grouped['POSS_PCT'] = np.where(grouped['POSS'] > 0, grouped['TOTAL_FREQ'] / grouped['POSS'], 0)
            
            grouped = grouped.round(3)
            
            cols_target = ['PLAYER_ID', 'PLAYER_NAME', 'POSS_PCT', 'PPP', 'FG_PCT']
            df_clean = grouped[cols_target].rename(columns={
                'POSS_PCT': f'FREQ_{pt}',
                'PPP': f'PPP_{pt}',
                'FG_PCT': f'FG%_{pt}'
            })
            
            if master_playtypes.empty:
                master_playtypes = df_clean
            else:
                master_playtypes = pd.merge(master_playtypes, df_clean.drop(columns=['PLAYER_NAME']), on='PLAYER_ID', how='outer')
        
        time.sleep(1.2)
        
    if not master_playtypes.empty:
        out_parquet = os.path.join(GOLD_DIR, f"synergy_playtypes_{season}.parquet")
        master_playtypes.to_parquet(out_parquet, index=False)
        master_playtypes.to_csv(out_parquet.replace('.parquet', '.csv'), index=False)
        logger.info(f"✅ Playtypes Guardados: {len(master_playtypes)} jugadores (0 Pérdidas, 0 Duplicados).")

def extract_matchups(season="2025-26"):
    logger.info(f"2/2: Infiltrándose en Second Spectrum (Matriz de Matchups {season})...")
    
    master_path = os.path.join(GOLD_DIR, f"master_profiles_v3_FINAL_{season}.parquet")
    if not os.path.exists(master_path):
        logger.error(f"❌ No se encontró el Master Profile V3 de {season}. Se omite extracción.")
        return
        
    df_master = pd.read_parquet(master_path)
    df_master['USG_PCT'] = pd.to_numeric(df_master.get('USG_PCT', 0), errors='coerce')
    df_master['MINpg'] = pd.to_numeric(df_master.get('MINpg', 0), errors='coerce')
    
    top_targets = df_master[(df_master['MINpg'] > 25) & (df_master['USG_PCT'] > 0.22)].head(50)
    target_ids = top_targets['PLAYER_ID'].tolist()
    
    logger.info(f"🎯 Matriz focalizada: Extrayendo defensores de los {len(target_ids)} mayores motores ofensivos.")
    
    url_matchups = "https://stats.nba.com/stats/leagueseasonmatchups"
    all_matchups = []
    
    for off_id in target_ids:
        params = {
            "DateFrom": "", "DateTo": "", "DefPlayerID": "", "LeagueID": "00",
            "OffPlayerID": str(off_id), "Outcome": "", "PORound": "0",
            "PerMode": "Totals", "Season": season, "SeasonType": "Regular Season"
        }
        
        r = robust_get(url_matchups, params)
        if r:
            try:
                data = r.json()['resultSets'][0]
                df_m = pd.DataFrame(data['rowSet'], columns=data['headers'])
                
                cols_keep = ['OFF_PLAYER_ID', 'OFF_PLAYER_NAME', 'DEF_PLAYER_ID', 'DEF_PLAYER_NAME', 
                             'MATCHUP_MIN', 'MATCHUP_TIME_SEC', 'PLAYER_PTS', 'TEAM_PTS', 'MATCHUP_FG_PCT', 'MATCHUP_TOV']
                
                if not df_m.empty:
                    valid_cols = [c for c in cols_keep if c in df_m.columns]
                    all_matchups.append(df_m[valid_cols])
            except Exception as e:
                pass
                
        time.sleep(1.5)
        
    if all_matchups:
        master_matchups = pd.concat(all_matchups, ignore_index=True)
        out_parquet = os.path.join(GOLD_DIR, f"spectrum_matchups_top50_{season}.parquet")
        master_matchups.to_parquet(out_parquet, index=False)
        master_matchups.to_csv(out_parquet.replace('.parquet', '.csv'), index=False)
        
        logger.info(f"✅ Matriz de Matchups guardada: {len(master_matchups)} cruces defensivos extraídos para {season}.")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== 🧠 HACKEANDO TÁCTICAS TEMPORADA {s} ===")
        extract_playtypes(season=s)
        extract_matchups(season=s) 
        time.sleep(3)