"""Une las líneas de cierre de las casas de apuestas con los partidos históricos y comprueba cada cruce con el marcador real.

Sirven solo para medir el modelo; no intervienen en el aprendizaje. Fuentes, las dos públicas:
  - nba_archive_10Y.json (2011-12 a 2021-22): https://github.com/flancast90/sportsbookreview-scraper
  - OddsData.sqlite (desde 2022-23): https://github.com/kyleskom/NBA-Machine-Learning-Sports-Betting
Uso: python prediccion/partidos/cuotas.py <nba_archive_10Y.json> <OddsData.sqlite>
Escribe prediccion/datos/cierres.json: {partido: [margen esperado del local, total, probabilidad del local]}
"""
import json, os, sqlite3, sys
from datetime import date, timedelta
from statistics import NormalDist

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
HOY = {'NJN': 'BKN', 'SEA': 'OKC', 'VAN': 'MEM', 'CHH': 'CHA', 'NOK': 'NOP', 'NOH': 'NOP'}
APODO = {'Hawks': 'ATL', 'Celtics': 'BOS', 'Nets': 'BKN', 'NewJersey': 'BKN', 'Hornets': 'CHA', 'Bobcats': 'CHA', 'Bulls': 'CHI', 'Cavaliers': 'CLE', 'Mavericks': 'DAL', 'Nuggets': 'DEN', 'Pistons': 'DET', 'Warriors': 'GSW', 'Golden State': 'GSW',
         'Rockets': 'HOU', 'Pacers': 'IND', 'Clippers': 'LAC', 'Lakers': 'LAL', 'Grizzlies': 'MEM', 'Heat': 'MIA', 'Bucks': 'MIL', 'Timberwolves': 'MIN', 'Pelicans': 'NOP', 'Knicks': 'NYK', 'Thunder': 'OKC', 'Magic': 'ORL', '76ers': 'PHI', 'Sixers': 'PHI',
         'Seventysixers': 'PHI', 'Suns': 'PHX', 'Trailblazers': 'POR', 'Trail Blazers': 'POR', 'Blazers': 'POR', 'Kings': 'SAC', 'Spurs': 'SAS', 'Raptors': 'TOR', 'Jazz': 'UTA', 'Wizards': 'WAS'}


def equipo(nombre): return APODO.get(nombre) or next((s for a, s in APODO.items() if nombre.endswith(' ' + a)), None)
def numero(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def implicita(ml): return -ml / (-ml + 100) if ml < 0 else 100 / (ml + 100)


def partidos():
    for carpeta in ('partidos', 'playoffs'):
        for f in sorted(os.listdir(os.path.join(RAIZ, 'datos/historico', carpeta))):
            if f.endswith('.jsonl') and int(f[:4]) >= 2010:
                for l in open(os.path.join(RAIZ, 'datos/historico', carpeta, f), encoding='utf-8'):
                    a = json.loads(l); yield a['id'], int(f[:4]) + 1, a['dia'], HOY.get(a['local'], a['local']), a['ptsL'] - a['ptsV'], a['ptsL'] + a['ptsV']


def fuentes(archivo, base):
    for r in json.load(open(archivo, encoding='utf-8')):
        d = str(r['date'])[:8]; h, a, linea = numero(r['home_final']), numero(r['away_final']), numero(r['home_close_spread'])
        if len(d) == 8 and d.isdigit() and None not in (h, a, linea): yield date(int(d[:4]), int(d[4:6]), int(d[6:])), equipo(str(r['home_team'])), h - a, -linea, numero(r['close_over_under']), numero(r['home_close_ml']), numero(r['away_close_ml'])
    c = sqlite3.connect(f'file:{base}?mode=ro', uri=True)
    tablas = [t for (t,) in c.execute("select name from sqlite_master where type='table'")]
    for y in range(2022, 2026):
        s = f'{y}-{(y + 1) % 100}'
        for t in (f'odds_{s}_new', s, f'odds_{s}'):
            if t not in tablas or (t == f'odds_{s}' and f'{t}_new' in tablas): continue  # la versión «_new» corrige las fechas
            col = [x[1].strip() for x in c.execute(f'pragma table_info("{t}")')]
            for r in c.execute(f'select * from "{t}"'):
                r = dict(zip(col, r)); m, linea = numero(r['Win_Margin']), numero(r['Spread'])
                if m is not None and linea is not None: yield date.fromisoformat(str(r['Date'])[:10]), equipo(r['Home']), m, linea, numero(r['OU']), numero(r['ML_Home']), numero(r['ML_Away'])


def main():
    todas = {}
    for dia, local, margen, linea, total, mh, ma in fuentes(sys.argv[1], sys.argv[2]):
        if local and abs(linea) <= 25 and total and 150 <= total <= 275:
            todas.setdefault((dia, local), []).append((margen, linea, total, mh, ma))
    salida, cuenta = {}, {}
    for gid, fin, dia, local, margen, total in partidos():
        d = date.fromisoformat(dia); n = cuenta.setdefault((fin, gid[0]), [0, 0, 0., 0.]); n[0] += 1
        # el día puede bailar en uno según la fuente; el margen final confirma que es el mismo partido
        c = next((x for k in (0, 1, -1) for x in todas.get((d + timedelta(days=k), local), []) if x[0] == margen), None)
        if not c: continue
        _, linea, ou, mh, ma = c
        p = implicita(mh) / (implicita(mh) + implicita(ma)) if mh and ma and abs(mh) >= 100 and abs(ma) >= 100 else NormalDist().cdf(linea / 12.5)
        salida[gid] = [linea, ou, round(p, 4)]; n[1] += 1; n[2] += abs(linea - margen); n[3] += abs(ou - total)
    for (fin, tipo), (n, k, e, t) in sorted(cuenta.items()):
        if k: print(f"{fin} {({'2': 'regular', '4': 'playoffs', '5': 'play-in'})[tipo]:9} {k:5}/{n:<5} error del margen {e / k:5.2f}  del total {t / k:5.2f}")
    json.dump(salida, open(os.path.join(RAIZ, 'prediccion/datos/cierres.json'), 'w'), separators=(',', ':')); print(len(salida), 'partidos con línea')


main()
