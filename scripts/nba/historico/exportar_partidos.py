"""Pasa las actas históricas (1996-97 a 2025-26) al mismo formato que usa el robot diario.

La temporada regular va a datos/historico/partidos; el play-in y los playoffs, a datos/historico/playoffs.
Origen: data/historical/kaggle_raw/PlayerStatistics.csv (actas oficiales de la NBA). Lo que ahí falta (toda la 2021-22
y siete partidos aplazados de 2024-25) sale de SIMULATOR_BACKEND/omni_core/data/silver/boxscores_<temporada>.parquet.
Uso: python scripts/nba/historico/exportar_partidos.py
"""
import json, os, sys
import numpy as np, pandas as pd
import pyarrow as pa, pyarrow.compute as pc, pyarrow.csv as pcsv

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
SALIDA = os.path.join(RAIZ, 'datos/historico/partidos')
ELIMINATORIAS = os.path.join(RAIZ, 'datos/historico/playoffs')
# Partidos de temporada regular que se jugaron de verdad (1999, 2012, 2020 y 2021 fueron cortas; en 2013 se suspendió el Boston-Indiana).
ESPERADOS = {**{y: 1230 for y in range(2005, 2027)}, **{y: 1189 for y in range(1997, 2005)}, 1999: 725, 2012: 990, 2013: 1229, 2020: 1059, 2021: 1080}
TOTALES = ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf']


def siglas(fin):
    """Siglas de cada franquicia en la temporada que termina en `fin`."""
    s = {1610612737: 'ATL', 1610612738: 'BOS', 1610612739: 'CLE', 1610612741: 'CHI', 1610612742: 'DAL', 1610612743: 'DEN', 1610612744: 'GSW', 1610612745: 'HOU', 1610612746: 'LAC', 1610612747: 'LAL',
         1610612748: 'MIA', 1610612749: 'MIL', 1610612750: 'MIN', 1610612752: 'NYK', 1610612753: 'ORL', 1610612754: 'IND', 1610612755: 'PHI', 1610612756: 'PHX', 1610612757: 'POR', 1610612758: 'SAC',
         1610612759: 'SAS', 1610612761: 'TOR', 1610612762: 'UTA', 1610612764: 'WAS', 1610612765: 'DET',
         1610612751: 'NJN' if fin <= 2012 else 'BKN', 1610612760: 'SEA' if fin <= 2008 else 'OKC', 1610612763: 'VAN' if fin <= 2001 else 'MEM', 1610612766: 'CHH' if fin <= 2002 else 'CHA',
         1610612740: 'NOK' if fin in (2006, 2007) else 'NOH' if fin <= 2013 else 'NOP'}
    return {str(k): v for k, v in s.items()}


def cargar():
    nombres = {'personId': 'pid', 'gameId': 'gid', 'gameDateTimeEst': 'fecha', 'firstName': 'n1', 'lastName': 'n2', 'home': 'casa', 'numMinutes': 'mp', 'points': 'pts', 'fieldGoalsMade': 'fgm', 'fieldGoalsAttempted': 'fga',
               'threePointersMade': 'tpm', 'threePointersAttempted': 'tpa', 'freeThrowsMade': 'ftm', 'freeThrowsAttempted': 'fta', 'reboundsOffensive': 'orb', 'reboundsDefensive': 'drb', 'assists': 'ast', 'steals': 'stl',
               'blocks': 'blk', 'turnovers': 'tov', 'foulsPersonal': 'pf', 'plusMinusPoints': 'pm', 'playerteamId': 'tid', 'playerteamName': 'apodo', 'startingPosition': 'pos', 'comment': 'nota'}
    t = pcsv.read_csv(os.path.join(RAIZ, 'data/historical/kaggle_raw/PlayerStatistics.csv'), read_options=pcsv.ReadOptions(block_size=1 << 24),
                      convert_options=pcsv.ConvertOptions(include_columns=list(nombres), column_types={k: pa.string() for k in nombres}, strings_can_be_null=True))
    t = t.filter(pc.greater_equal(t['gameDateTimeEst'], '1996-10-01'))
    d = t.to_pandas().rename(columns=nombres)
    d['gid'] = d.gid.str.lstrip('0')
    d = d[d.gid.str.match(r'^[245]\d{7}$')]  # 002 temporada regular, 004 playoffs, 005 play-in; la final de la NBA Cup (006) no cuenta
    d['fin'] = d.gid.str[1:3].astype(int).map(lambda a: a + (1901 if a > 50 else 2001))
    d['nombre'] = d.n1.fillna('') + ' ' + d.n2.fillna('')
    m = d.mp.astype('string'); dos = m.str.contains(':', na=False)
    d['mp'] = pd.to_numeric(m.where(~dos), errors='coerce')
    if dos.any():
        p = m[dos].str.split(':', expand=True).astype(float); d.loc[dos, 'mp'] = p[0] + p[1] / 60
    d = d[(d.fin != 2022) | ~d.gid.str.startswith('2')]
    for fin in (2022, 2025):
        s = pd.read_parquet(os.path.join(RAIZ, f'SIMULATOR_BACKEND/omni_core/data/silver/boxscores_{fin - 1}-{fin % 100}.parquet')).rename(columns={
            'PLAYER_ID': 'pid', 'PLAYER_NAME': 'nombre', 'TEAM_ID': 'tid', 'GAME_ID': 'gid', 'MIN': 'mp', 'PTS': 'pts', 'FGA': 'fga', 'FGM': 'fgm', 'FG3A': 'tpa', 'FG3M': 'tpm', 'FTA': 'fta', 'FTM': 'ftm', 'OREB': 'orb', 'DREB': 'drb',
            'AST': 'ast', 'STL': 'stl', 'BLK': 'blk', 'TO': 'tov', 'PF': 'pf', 'PLUS_MINUS': 'pm', 'GAME_DATE': 'fecha'})
        s['fin'] = fin; s['casa'] = s.MATCHUP.str.contains('vs.', regex=False).astype(int); s['gid'] = s.gid.astype(str).str.lstrip('0'); s['pos'] = None; s['apodo'] = None; s['nota'] = None
        s = s[~s.gid.isin(set(d.gid[d.fin == fin])) & s.gid.str.match(r'^2\d{7}$')]
        d = pd.concat([d, s[[c for c in d.columns if c in s]]], ignore_index=True)
    for c in TOTALES + ['mp', 'pm', 'casa']: d[c] = pd.to_numeric(d[c], errors='coerce')
    d['tid'] = d.tid.astype('string').str.replace(r'\.0$', '', regex=True); d['pid'] = d.pid.astype(str)
    # Algunas filas no traen el identificador del equipo: se deduce del apodo dentro de la misma temporada (o de la siguiente).
    conocidos = d[d.tid.notna() & d.apodo.notna()].groupby(['fin', 'apodo']).tid.agg(lambda x: x.mode().iat[0]).to_dict()
    falta = d.tid.isna(); d.loc[falta, 'tid'] = [conocidos.get((f, a), conocidos.get((f + 1, a))) for f, a in zip(d.fin[falta], d.apodo[falta])]
    return d


def exportar(fin, t, sig, sin_jugar, carpeta=SALIDA):
    """Una temporada. Devuelve los partidos escritos."""
    np_ = {}
    for gid, pid, tid, nota in zip(sin_jugar.gid, sin_jugar.pid, sin_jugar.tid, sin_jugar.nota): np_.setdefault(gid, []).append([pid, sig[tid], "COACH'S DECISION" if 'coach' in nota.lower() else nota.split(' - ')[-1].upper()])
    t = t.sort_values(['fecha', 'gid', 'tid'], kind='stable')
    e = t.groupby(['gid', 'tid'], sort=False).agg(**{c: (c, 'sum') for c in TOTALES}, casa=('casa', 'max'), mp=('mp', 'sum'), fecha=('fecha', 'first')).reset_index()
    titulares = t.assign(x=t.pos.notna() & (t.pos != '')).groupby('gid').x.sum().to_dict()
    jugadores = {}
    for r in zip(t.gid, t.pid, t.tid, t.pos, t.mp.round(2), *(t[c].astype(int) for c in TOTALES), t.pm):
        jugadores.setdefault(r[0], []).append([r[1], sig[r[2]], (1 if isinstance(r[3], str) and r[3] else 0) if titulares[r[0]] == 10 else None, r[4], *r[5:-1], None if r[-1] != r[-1] else int(r[-1])])
    lados = {}
    for r in e.itertuples(index=False): lados.setdefault(r.gid, []).append(r)
    lineas = []
    for gid, ls in lados.items():
        if len(ls) != 2 or {x.casa for x in ls} != {0, 1}: continue
        loc, vis = sorted(ls, key=lambda x: -x.casa)
        # Las actas no traen las pérdidas de equipo (24 segundos, 8 segundos...): la media de la liga es de 0,65 por partido.
        eq = {sig[x.tid]: {c: round(getattr(x, c) + 0.65, 2) if c == 'tov' else int(getattr(x, c)) for c in TOTALES} for x in ls}
        tipo = {'4': {'tipo': 'playoffs'}, '5': {'tipo': 'playin'}}.get(gid[0], {})
        lineas.append(json.dumps({'id': gid, **tipo, 'inicio': loc.fecha, 'dia': loc.fecha[:10], 'cuenta': True, 'local': sig[loc.tid], 'visitante': sig[vis.tid], 'ptsL': int(loc.pts), 'ptsV': int(vis.pts),
                                  'prorrogas': int(max(0, round((max(loc.mp, vis.mp) - 236) / 25))), 'eq': eq, 'j': jugadores[gid], 'np': np_.get(gid, []), 'decisivo': False, 'dec': {}}, separators=(',', ':'), ensure_ascii=False))
    with open(os.path.join(carpeta, f'{fin - 1}-{fin % 100:02d}.jsonl'), 'w', encoding='utf-8') as f: f.write('\n'.join(lineas) + '\n')
    return lineas


def series_incompletas(lineas, fin):
    """Cada eliminatoria de playoffs debe acabar con un equipo en 4 victorias (3 en la primera ronda hasta 2002)."""
    v = {}
    for l in map(json.loads, lineas):
        if l['tipo'] == 'playoffs':
            s = v.setdefault(tuple(sorted((l['local'], l['visitante']))), {}); g = l['local'] if l['ptsL'] > l['ptsV'] else l['visitante']; s[g] = s.get(g, 0) + 1
    return len(v), [f'{a}-{b}' for (a, b), s in v.items() if max(s.values()) != 4 and not (fin <= 2002 and max(s.values()) == 3)]


def main():
    os.makedirs(SALIDA, exist_ok=True); os.makedirs(ELIMINATORIAS, exist_ok=True)
    d = cargar(); d['fecha'] = d.fecha.astype(str)
    for c in TOTALES + ['mp']: d[c] = d[c].fillna(0)
    jugo = (d.mp > 0) | (d[TOTALES].sum(axis=1) > 0); fuera = d[~jugo & d.nota.notna() & d.tid.isin(siglas(2026))]; d = d[jugo]
    mal = 0
    regular = d.gid.str.startswith('2')
    for fin, t in d[~regular].groupby('fin'):
        l = exportar(fin, t, siglas(fin), fuera[fuera.fin == fin], ELIMINATORIAS); series, faltan = series_incompletas(l, fin); mal += series != 15 or bool(faltan)
        print(f'{fin - 1}-{fin % 100:02d}: {len(l)} partidos de eliminatorias, {series} series' + (f'  <-- incompletas: {faltan}' if faltan else ''), flush=True)
    for fin, t in d[regular].groupby('fin'):
        n = len(exportar(fin, t, siglas(fin), fuera[fuera.fin == fin])); mal += n != ESPERADOS[fin]
        print(f'{fin - 1}-{fin % 100:02d}: {n} partidos, {t.pid.nunique()} jugadores' + ('' if n == ESPERADOS[fin] else f'  <-- se esperaban {ESPERADOS[fin]}'), flush=True)
    d = d.sort_values('fecha')
    with open(os.path.join(SALIDA, 'nombres.json'), 'w', encoding='utf-8') as f: json.dump(dict(zip(d.pid, d.nombre.str.strip())), f, ensure_ascii=False)
    sys.exit(1 if mal else 0)


main()
