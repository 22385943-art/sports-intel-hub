"""
08_daily_roster_engine.py
=========================
Fase 8: Motor de Realidad Diaria.
Extrae la estructura actual de la liga: 
- Rosters oficiales.
- Parte de lesiones (Injury Report) mediante scraping de CBSSports.
- Estadísticas globales de los 30 equipos.
"""

import os
import time
import logging
import pandas as pd
from bs4 import BeautifulSoup
from curl_cffi import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Omni_Daily")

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

def robust_get(url, params=None, headers=None, retries=3):
    for attempt in range(retries):
        try:
            r = requests.get(url, params=params, headers=headers, impersonate="chrome120", timeout=15)
            if r.status_code == 200:
                return r
            time.sleep(2)
        except:
            time.sleep(2)
    return None

def extract_team_ratings(season="2025-26"):
    logger.info("1/3: Descargando Team Ratings Generales (NetRtg, Pace)...")
    url_teams = "https://stats.nba.com/stats/leaguedashteamstats"
    params = {
        "Conference": "", "DateFrom": "", "DateTo": "", "Division": "",
        "GameScope": "", "GameSegment": "", "LastNGames": "0", "LeagueID": "00",
        "Location": "", "MeasureType": "Advanced", "Month": "0",
        "OpponentTeamID": "0", "Outcome": "", "PORound": "0", "PaceAdjust": "N",
        "PerMode": "PerGame", "Period": "0", "PlayerExperience": "",
        "PlayerPosition": "", "PlusMinus": "N", "Rank": "N",
        "Season": season, "SeasonSegment": "", "SeasonType": "Regular Season",
        "ShotClockRange": "", "StarterBench": "", "TeamID": "0",
        "TwoWay": "0", "VsConference": "", "VsDivision": ""
    }
    
    r = robust_get(url_teams, params=params, headers=STATS_HEADERS)
    if r:
        data = r.json()['resultSets'][0]
        df_teams = pd.DataFrame(data['rowSet'], columns=data['headers'])
        cols = ['TEAM_ID', 'TEAM_NAME', 'MIN', 'OFF_RATING', 'DEF_RATING', 'NET_RATING', 'AST_PCT', 'TS_PCT', 'PACE']
        df_teams = df_teams[[c for c in cols if c in df_teams.columns]]
        
        out_path = os.path.join(GOLD_DIR, f"team_ratings_{season}.csv")
        df_teams.to_csv(out_path, index=False)
        logger.info(f"✅ Team Ratings guardados: 30 franquicias. Mejor NetRtg: {df_teams.sort_values('NET_RATING', ascending=False).iloc[0]['TEAM_NAME']}")
    else:
        logger.error("❌ Fallo extrayendo Team Ratings.")

def extract_rosters(season="2025-26"):
    logger.info("2/3: Mapeando Rosters Oficiales (Traspasos y Contratos)...")
    url_roster = "https://stats.nba.com/stats/leaguedashplayerstats"
    params = {
        "MeasureType": "Base", "PerMode": "Totals", "PlusMinus": "N",
        "PaceAdjust": "N", "Rank": "N", "LeagueID": "00", "Season": season, 
        "SeasonType": "Regular Season", "PORound": "0", "Outcome": "", "Location": "",
        "Month": "0", "SeasonSegment": "", "DateFrom": "", "DateTo": "",
        "OpponentTeamID": "0", "VsConference": "", "VsDivision": "", "TeamID": "0",
        "Conference": "", "Division": "", "GameSegment": "", "Period": "0", "ShotClockRange": "",
        "LastNGames": "0", "GameScope": "", "PlayerExperience": "", "PlayerPosition": "",
        "StarterBench": "", "DraftYear": "", "DraftPick": "", "College": "", "Country": "",
        "Height": "", "Weight": "", "TwoWay": "0"
    }
    
    r = robust_get(url_roster, params=params, headers=STATS_HEADERS)
    if r:
        data = r.json()['resultSets'][0]
        df_roster = pd.DataFrame(data['rowSet'], columns=data['headers'])
        
        # Guardamos el mapeo Jugador -> Equipo Actual
        df_roster = df_roster[['PLAYER_ID', 'PLAYER_NAME', 'TEAM_ID', 'TEAM_ABBREVIATION']].copy()
        
        # Si un jugador fue traspasado, la API suele poner 'TOT' (Total) como equipo. 
        # Lo limpiamos quedándonos con su última afiliación real.
        df_roster = df_roster[df_roster['TEAM_ABBREVIATION'] != 'TOT']
        df_roster = df_roster.drop_duplicates(subset=['PLAYER_ID'], keep='last')
        
        out_path = os.path.join(GOLD_DIR, f"daily_rosters_{season}.csv")
        df_roster.to_csv(out_path, index=False)
        logger.info(f"✅ Rosters guardados: {len(df_roster)} jugadores asignados a franquicias.")
    else:
        logger.error("❌ Fallo extrayendo Rosters.")

def extract_injuries():
    logger.info("3/3: Hackeando CBS Sports (Injury Report Diario)...")
    url_injuries = "https://www.cbssports.com/nba/injuries/"
    
    r = robust_get(url_injuries)
    if r:
        soup = BeautifulSoup(r.text, 'html.parser')
        injuries = []
        
        # CBS estructura las lesiones en tablas por equipo
        teams = soup.find_all('div', class_='TableBaseWrapper')
        for team in teams:
            team_name = team.find('span', class_='TeamName').text.strip() if team.find('span', class_='TeamName') else "Unknown"
            rows = team.find_all('tr', class_='TableBase-bodyTr')
            for row in rows:
                cols = row.find_all('td')
                if len(cols) >= 5:
                    player_name = cols[0].find('span', class_='CellPlayerName--long').text.strip() if cols[0].find('span', class_='CellPlayerName--long') else cols[0].text.strip()
                    status = cols[4].text.strip() # Ej: 'Expected to be out until...', 'Game Time Decision'
                    
                    # Normalizamos el estado para el simulador
                    is_out = 1 if "Out" in status or "Expected to be out" in status or "Injured Reserve" in status else 0
                    is_gtd = 1 if "Day-to-day" in status or "Game Time Decision" in status else 0
                    
                    injuries.append({
                        "PLAYER_NAME": player_name,
                        "TEAM_CBS": team_name,
                        "INJURY_STATUS": status,
                        "IS_OUT": is_out,
                        "IS_GTD": is_gtd
                    })
                    
        df_injuries = pd.DataFrame(injuries)
        if not df_injuries.empty:
            out_path = os.path.join(GOLD_DIR, f"daily_injuries_CURRENT.csv")
            df_injuries.to_csv(out_path, index=False)
            logger.info(f"✅ Parte Médico guardado: {len(df_injuries)} jugadores en la lista. Bajas confirmadas: {df_injuries['IS_OUT'].sum()}")
        else:
            logger.warning("⚠️ No se encontraron lesiones (Quizás es temporada baja).")
    else:
        logger.error("❌ Fallo extrayendo Lesiones de CBS.")

if __name__ == "__main__":
    season_target = "2025-26"
    extract_team_ratings(season=season_target)
    extract_rosters(season=season_target)
    extract_injuries()
    logger.info("🔥 FASE 8 COMPLETADA: EL MOTOR DIARIO ESTÁ EN LÍNEA.")