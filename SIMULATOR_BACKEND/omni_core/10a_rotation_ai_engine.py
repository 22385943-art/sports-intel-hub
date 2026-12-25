"""
10a_rotation_ai_engine.py
=========================
Fase 10A: Motor de Inteligencia de Entrenador (Rotation AI - V2).
Usa un Vector de Prioridad de Minutos para generar un escalonamiento
(Staggering) realista. Los titulares cierran los partidos, los suplentes
cubren los inicios del 2º y 4º cuarto.
"""

import os
import logging
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_CoachAI")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")

def generate_team_rotation(team_abbr, season="2025-26"):
    logger.info(f"🧠 Inicializando IA de Entrenador (V2 Staggering) para: {team_abbr}")
    
    roster_path = os.path.join(GOLD_DIR, f"daily_rosters_{season}.csv")
    master_path = os.path.join(GOLD_DIR, f"master_profiles_v3_FINAL_{season}.parquet")
    
    if not os.path.exists(roster_path) or not os.path.exists(master_path):
        logger.error("Faltan archivos de la Capa Oro.")
        return None
        
    df_roster = pd.read_csv(roster_path)
    df_master = pd.read_parquet(master_path)
    
    team_roster = df_roster[df_roster['TEAM_ABBREVIATION'] == team_abbr].copy()
    if team_roster.empty:
        logger.error(f"No se encontró el equipo {team_abbr}.")
        return None
        
    team_stats = pd.merge(team_roster, df_master[['PLAYER_ID', 'MINpg']], on='PLAYER_ID', how='inner')
    team_stats['MINpg'] = pd.to_numeric(team_stats['MINpg'], errors='coerce').fillna(0)
    team_stats = team_stats.sort_values(by='MINpg', ascending=False).reset_index(drop=True)
    
    total_projected_mins = team_stats['MINpg'].sum()
    if total_projected_mins == 0:
        return None
        
    # Ajustamos a 240 minutos exactos
    adj_factor = 240.0 / total_projected_mins
    team_stats['ADJ_MIN'] = (team_stats['MINpg'] * adj_factor).round().astype(int)
    
    diff = 240 - team_stats['ADJ_MIN'].sum()
    team_stats.loc[0, 'ADJ_MIN'] += diff
    
    # -------------------------------------------------------------------
    # EL VECTOR DE PRIORIDAD (La clave de la rotación NBA)
    # Ordenamos los 48 minutos del más crítico al menos crítico.
    # Clutch (42-47) > Arranque (0-5) > 3er Cuarto (24-29) > Final 2Q (18-23) > Relleno
    # -------------------------------------------------------------------
    importance_order = [
        47, 46, 45, 44, 43, 42,  # Clutch Time (Q4)
        0, 1, 2, 3, 4, 5,        # Arranque del partido (Q1)
        24, 25, 26, 27, 28, 29,  # Arranque 2ª Parte (Q3)
        23, 22, 21, 20, 19, 18,  # Cierre de la 1ª Parte (Q2)
        11, 10, 9, 8, 7, 6,      # Final Q1
        35, 34, 33, 32, 31, 30,  # Final Q3
        36, 37, 38, 39, 40, 41,  # Principio Q4 (Minutos de suplentes)
        12, 13, 14, 15, 16, 17   # Principio Q2 (Minutos de suplentes)
    ]
    
    rotation_matrix = {m: [] for m in range(48)}
    minutes_pool = team_stats[['PLAYER_NAME', 'ADJ_MIN']].to_dict('records')
    
    # Iteramos por el minuto más importante primero
    for minute in importance_order:
        # En cada minuto, ordenamos la plantilla por la gasolina que les queda
        minutes_pool = sorted(minutes_pool, key=lambda x: x['ADJ_MIN'], reverse=True)
        
        # Metemos en pista a los 5 con más minutos restantes
        for player in minutes_pool:
            if player['ADJ_MIN'] > 0 and len(rotation_matrix[minute]) < 5:
                rotation_matrix[minute].append(player['PLAYER_NAME'])
                player['ADJ_MIN'] -= 1

    # Formateamos para visualizar
    df_rotation = pd.DataFrame.from_dict(rotation_matrix, orient='index', columns=['P1', 'P2', 'P3', 'P4', 'P5'])
    df_rotation.index.name = 'Minute'
    df_rotation = df_rotation.sort_index() # Ordenamos cronológicamente (0 a 47)
    
    logger.info("\n--- 🏀 QUINTETO TITULAR (Min 1 al 5) ---")
    print(df_rotation.head(5).to_string())
    
    logger.info("\n--- 🔄 SEGUNDA UNIDAD EN PISTA (Min 13 al 17) ---")
    print(df_rotation.iloc[12:17].to_string())
    
    logger.info("\n--- 🚨 QUINTETO DE CIERRE CLUTCH (Min 43 al 48) ---")
    print(df_rotation.tail(5).to_string())
    
    return df_rotation

if __name__ == "__main__":
    generate_team_rotation(team_abbr="DAL", season="2025-26")