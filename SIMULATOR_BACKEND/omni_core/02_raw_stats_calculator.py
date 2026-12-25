"""
02_raw_stats_calculator.py
==========================
Fase 2: Promedios Estadísticos Crudos (Capa Oro).
Procesa la base de datos Silver (extraída de stats.nba.com)
con rutas absolutas ancladas a SIMULATOR_BACKEND/omni_core.
"""

import os
import logging
import pandas as pd
import numpy as np

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("RawStatsCalculator")

# ENRUTAMIENTO ABSOLUTO
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SILVER_DIR = os.path.join(BASE_DIR, "data", "silver")
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")
os.makedirs(GOLD_DIR, exist_ok=True)

def parse_minutes(min_str):
    if pd.isna(min_str) or min_str is None: return 0.0
    min_str = str(min_str)
    if ":" in min_str:
        parts = min_str.split(":")
        try: return float(parts[0]) + (float(parts[1]) / 60.0)
        except: return 0.0
    try: return float(min_str)
    except: return 0.0

def calculate_raw_averages(season="2025-26"):
    input_path = os.path.join(SILVER_DIR, f"boxscores_{season}.parquet")
    
    if not os.path.exists(input_path):
        logger.error(f"No se encontró el archivo en {input_path}")
        return

    logger.info("Cargando la base de datos Silver (Boxscores)...")
    df = pd.read_parquet(input_path)
    
    # 1. Limpieza de datos
    df['MIN_FLOAT'] = df['MIN'].apply(parse_minutes)
    
    # Filtrar solo jugadores que sumaron minutos en el partido
    df_played = df[df['MIN_FLOAT'] > 0].copy()
    
    # Columnas que extraemos (nombres estándar de stats.nba.com)
    stat_cols = [
        "PTS", "AST", "REB", "OREB", "BLK", "STL", "TO", "PF",
        "FGA", "FGM", "FG3A", "FG3M", "FTA", "FTM", "PLUS_MINUS"
    ]
    for col in stat_cols:
        df_played[col] = pd.to_numeric(df_played[col], errors='coerce').fillna(0)

    logger.info("Agrupando los 1.230 partidos y calculando métricas...")
    
    # 2. Agrupación por jugador
    grouped = df_played.groupby(['PLAYER_ID', 'PLAYER_NAME']).agg(
        GP=('GAME_ID', 'nunique'),
        MIN_tot=('MIN_FLOAT', 'sum'),
        PTS_tot=('PTS', 'sum'),
        AST_tot=('AST', 'sum'),
        REB_tot=('REB', 'sum'),
        OREB_tot=('OREB', 'sum'),
        BLK_tot=('BLK', 'sum'),
        STL_tot=('STL', 'sum'),
        TOV_tot=('TO', 'sum'),
        PF_tot=('PF', 'sum'),
        FGA_tot=('FGA', 'sum'),
        FGM_tot=('FGM', 'sum'),
        TPA_tot=('FG3A', 'sum'),
        TPM_tot=('FG3M', 'sum'),
        FTA_tot=('FTA', 'sum'),
        FTM_tot=('FTM', 'sum'),
        PM_tot=('PLUS_MINUS', 'sum')
    ).reset_index()

    # 3. Cálculo de Promedios Per Game
    grouped['MINpg'] = (grouped['MIN_tot'] / grouped['GP']).round(2)
    grouped['PPG'] = (grouped['PTS_tot'] / grouped['GP']).round(2)
    grouped['APG'] = (grouped['AST_tot'] / grouped['GP']).round(2)
    grouped['RPG'] = (grouped['REB_tot'] / grouped['GP']).round(2)
    grouped['ORPG'] = (grouped['OREB_tot'] / grouped['GP']).round(2)
    grouped['BPG'] = (grouped['BLK_tot'] / grouped['GP']).round(2)
    grouped['SPG'] = (grouped['STL_tot'] / grouped['GP']).round(2)
    grouped['TOPG'] = (grouped['TOV_tot'] / grouped['GP']).round(2)
    grouped['PFPG'] = (grouped['PF_tot'] / grouped['GP']).round(2)
    grouped['+/- PG'] = (grouped['PM_tot'] / grouped['GP']).round(2)

    # 4. Cálculo de Porcentajes
    grouped['FG%'] = np.where(grouped['FGA_tot'] > 0, (grouped['FGM_tot'] / grouped['FGA_tot']) * 100, 0).round(1)
    grouped['3P%'] = np.where(grouped['TPA_tot'] > 0, (grouped['TPM_tot'] / grouped['TPA_tot']) * 100, 0).round(1)
    grouped['FT%'] = np.where(grouped['FTA_tot'] > 0, (grouped['FTM_tot'] / grouped['FTA_tot']) * 100, 0).round(1)

    grouped = grouped.sort_values(by='PPG', ascending=False)

    # 5. Guardado en Capa Oro (Ahora estrictamente dentro de omni_core/data/gold/)
    out_parquet = os.path.join(GOLD_DIR, f"raw_player_averages_{season}.parquet")
    out_csv = os.path.join(GOLD_DIR, f"raw_player_averages_{season}.csv") 
    
    grouped.to_parquet(out_parquet, index=False)
    grouped.to_csv(out_csv, index=False)
    
    logger.info(f"✅ Perfiles crudos (Full Season) de {len(grouped)} jugadores guardados con éxito.")
    
    logger.info("--- TOP 3 ANOTADORES ---")
    for _, row in grouped.head(3).iterrows():
        logger.info(f"{row['PLAYER_NAME']}: {row['GP']} Partidos Jugados, {row['PPG']} PPG, {row['APG']} APG, {row['RPG']} RPG")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== ⚙️ CALCULANDO PROMEDIOS CRUDOS TEMPORADA {s} ===")
        calculate_raw_averages(season=s)