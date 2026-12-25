"""
03_advanced_math_engine.py
==========================
Fase 3A: Motor Matemático de Métricas Avanzadas (Nivel 1).
Calcula métricas exactas basadas en Boxscore (TS%, eFG%, Game Score, etc.)
sin usar proxys. Todo basado en fórmulas oficiales de la NBA.
"""

import os
import logging
import pandas as pd
import numpy as np

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("AdvancedMathEngine")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")

def calculate_advanced_metrics(season="2025-26"):
    input_path = os.path.join(GOLD_DIR, f"raw_player_averages_{season}.parquet")
    
    if not os.path.exists(input_path):
        logger.error("No se encuentra la Capa Oro. Asegúrate de ejecutar el Paso 2 antes.")
        return

    logger.info("Cargando métricas crudas para transformación avanzada...")
    df = pd.read_parquet(input_path)

    # ---------------------------------------------------------
    # 1. SHOOTING EFFICIENCY (Eficiencia de Tiro)
    # ---------------------------------------------------------
    logger.info("Calculando TS%, eFG% y Ratios de Tiro...")
    
    # Effective Field Goal Percentage (eFG%)
    # Fórmula exacta: (FGM + 0.5 * 3PM) / FGA
    df['eFG%'] = np.where(df['FGA_tot'] > 0, 
                          ((df['FGM_tot'] + 0.5 * df['TPM_tot']) / df['FGA_tot']) * 100, 0).round(1)

    # True Shooting Percentage (TS%)
    # Fórmula exacta NBA: PTS / (2 * (FGA + 0.44 * FTA))
    ts_denominator = 2 * (df['FGA_tot'] + 0.44 * df['FTA_tot'])
    df['TS%'] = np.where(ts_denominator > 0, 
                         (df['PTS_tot'] / ts_denominator) * 100, 0).round(1)

    # Free Throw Rate (FTr) & 3-Point Attempt Rate (3PAr)
    df['FTr'] = np.where(df['FGA_tot'] > 0, (df['FTA_tot'] / df['FGA_tot']), 0).round(3)
    df['3PAr'] = np.where(df['FGA_tot'] > 0, (df['TPA_tot'] / df['FGA_tot']), 0).round(3)

    # ---------------------------------------------------------
    # 2. PLAYMAKING & BALL SECURITY
    # ---------------------------------------------------------
    logger.info("Calculando AST/TO Ratio...")
    
    # Assist to Turnover Ratio
    df['AST/TO'] = np.where(df['TOV_tot'] > 0, (df['AST_tot'] / df['TOV_tot']), df['AST_tot']).round(2)

    # ---------------------------------------------------------
    # 3. OVERALL IMPACT (Nivel Básico)
    # ---------------------------------------------------------
    logger.info("Calculando Game Score de Hollinger (GmSc)...")
    
    # Game Score (Fórmula de John Hollinger) - Aproximación individual de PER
    # PTS + 0.4 * FGM - 0.7 * FGA - 0.4 * (FTA - FTM) + 0.7 * OREB + 0.3 * DREB + STL + 0.7 * AST + 0.7 * BLK - 0.4 * PF - TOV
    df['DREB_tot'] = df['REB_tot'] - df['OREB_tot']
    
    df['GmSc_tot'] = (
        df['PTS_tot'] + 
        (0.4 * df['FGM_tot']) - 
        (0.7 * df['FGA_tot']) - 
        (0.4 * (df['FTA_tot'] - df['FTM_tot'])) + 
        (0.7 * df['OREB_tot']) + 
        (0.3 * df['DREB_tot']) + 
        df['STL_tot'] + 
        (0.7 * df['AST_tot']) + 
        (0.7 * df['BLK_tot']) - 
        (0.4 * df['PF_tot']) - 
        df['TOV_tot']
    )
    df['GmSc_PG'] = (df['GmSc_tot'] / df['GP']).round(1)

    # Limpiar columnas temporales si se desea, o dejarlas
    df = df.drop(columns=['DREB_tot', 'GmSc_tot'])

    # Ordenar por Game Score Promedio para ver a los MVP reales
    df = df.sort_values(by='GmSc_PG', ascending=False)

    # ---------------------------------------------------------
    # 4. EXPORTACIÓN
    # ---------------------------------------------------------
    out_parquet = os.path.join(GOLD_DIR, f"advanced_metrics_p1_{season}.parquet")
    out_csv = os.path.join(GOLD_DIR, f"advanced_metrics_p1_{season}.csv")
    
    df.to_parquet(out_parquet, index=False)
    df.to_csv(out_csv, index=False)
    
    logger.info(f"✅ Fase 3A Completada: Métricas guardadas exitosamente.")
    
    logger.info("--- TOP 3 JUGADORES POR IMPACTO (Game Score) ---")
    for _, row in df.head(3).iterrows():
        logger.info(f"{row['PLAYER_NAME']}: {row['GmSc_PG']} GmSc | {row['TS%']}% TS | {row['eFG%']}% eFG | {row['AST/TO']} AST/TO")

if __name__ == "__main__":
    seasons = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
    for s in seasons:
        logger.info(f"=== 🧮 CALCULANDO MÉTRICAS AVANZADAS (Fase 3A) TEMPORADA {s} ===")
        calculate_advanced_metrics(season=s)