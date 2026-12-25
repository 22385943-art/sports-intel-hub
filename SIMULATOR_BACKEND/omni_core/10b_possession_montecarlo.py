"""
10b_possession_montecarlo.py
============================
Fase 10B: Motor Monte Carlo de Posesión (Bottom-Up).
Simula la física de una posesión: redistribución de Uso (Suma Cero),
elección de tirador y resolución táctica basada en Playtypes.
"""

import os
import logging
import random
import pandas as pd
import numpy as np

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_MonteCarlo")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GOLD_DIR = os.path.join(BASE_DIR, "data", "gold")

def simulate_single_possession(lineup_names, season="2025-26"):
    logger.info(f"🎲 Iniciando simulación Monte Carlo para el quinteto: {', '.join(lineup_names)}")
    
    # 1. Cargar datos de la Capa Oro
    master_path = os.path.join(GOLD_DIR, f"master_profiles_v3_FINAL_{season}.parquet")
    playtypes_path = os.path.join(GOLD_DIR, f"synergy_playtypes_{season}.parquet")
    
    if not os.path.exists(master_path) or not os.path.exists(playtypes_path):
        logger.error("Faltan archivos en la Capa Oro.")
        return
        
    df_master = pd.read_parquet(master_path)
    df_pt = pd.read_parquet(playtypes_path)
    
    # Filtrar a los jugadores en pista
    on_court = df_master[df_master['PLAYER_NAME'].isin(lineup_names)].copy()
    if on_court.empty:
        logger.error("No se encontraron datos para estos jugadores.")
        return
        
    # 2. La Ley de Suma Cero (Redistribución de Uso)
    on_court['USG_PCT'] = pd.to_numeric(on_court.get('USG_PCT', 0), errors='coerce').fillna(0)
    total_usg = on_court['USG_PCT'].sum()
    
    if total_usg == 0:
        logger.error("El quinteto tiene un Uso acumulado de 0.")
        return
        
    # Normalizamos para que la suma sea exactamente 1.0 (100% de la posesión)
    on_court['USG_NORMALIZED'] = on_court['USG_PCT'] / total_usg
    
    logger.info("📊 Redistribución de Gravedad Ofensiva (Suma Cero):")
    for _, row in on_court.sort_values(by='USG_NORMALIZED', ascending=False).iterrows():
        logger.info(f"   -> {row['PLAYER_NAME']}: {row['USG_NORMALIZED']*100:.1f}% de probabilidad de tiro.")
        
    # 3. Tirada de Dados: ¿Quién asume el tiro?
    players = on_court['PLAYER_NAME'].tolist()
    probabilities = on_court['USG_NORMALIZED'].tolist()
    
    shooter = np.random.choice(players, p=probabilities)
    logger.info(f"\n🎯 ¡El dado ha hablado! El balón va para: **{shooter}**")
    
    # 4. Tirada de Dados Táctica: ¿Qué jugada hace?
    shooter_id = on_court[on_court['PLAYER_NAME'] == shooter]['PLAYER_ID'].iloc[0]
    shooter_pt = df_pt[df_pt['PLAYER_ID'] == shooter_id]
    
    if shooter_pt.empty:
        logger.warning(f"No hay datos de Playtypes para {shooter}. Jugada genérica ejecutada.")
        return
        
    # Extraer las frecuencias de Synergy (las que empiezan por FREQ_)
    freq_cols = [c for c in shooter_pt.columns if c.startswith('FREQ_')]
    play_probs = []
    play_names = []
    
    for col in freq_cols:
        val = shooter_pt[col].iloc[0]
        if val > 0:
            play_probs.append(val)
            play_names.append(col.replace('FREQ_', ''))
            
    # Normalizar las frecuencias tácticas para que sumen 1.0
    total_freq = sum(play_probs)
    if total_freq == 0:
        logger.warning("Frecuencias tácticas nulas.")
        return
        
    play_probs_norm = [p / total_freq for p in play_probs]
    
    # Elegir la jugada
    chosen_play = np.random.choice(play_names, p=play_probs_norm)
    expected_ppp = shooter_pt[f'PPP_{chosen_play}'].iloc[0]
    
    logger.info(f"📋 Decisión Táctica (Synergy): Ejecuta un **{chosen_play}**.")
    logger.info(f"📈 Valor Esperado (EV) de la jugada: {expected_ppp} Puntos Por Posesión.")

if __name__ == "__main__":
    # Usamos un quinteto de prueba basado en tu extracción
    test_lineup = ['P.J. Washington', 'Naji Marshall', 'Klay Thompson', 'Daniel Gafford', 'Cooper Flagg']
    simulate_single_possession(lineup_names=test_lineup, season="2025-26")