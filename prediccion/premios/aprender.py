"""
Aprende qué premian los votantes de cada galardón y mide cuánto acierta en temporadas que no ha visto.

Modelo: elección condicional. Cada candidato tiene una puntuación (sus estadísticas por unos pesos) y su probabilidad
es exp(puntuación) dividido entre la suma de las de todos. Los pesos salen de las votaciones reales de 1996-97 a 2025-26.
Con pocos partidos jugados las diferencias cuentan menos: ese descuento también se aprende.

Antes hay que ejecutar prediccion/premios/instantaneas.mjs con las 30 temporadas.
Uso: python prediccion/premios/aprender.py [--guardar]
"""
import json, re, sys
from pathlib import Path
import numpy as np
from scipy.optimize import minimize
from scipy.special import logsumexp

RAIZ = Path(__file__).resolve().parents[2]
DATOS = RAIZ / 'prediccion/datos/premios'
PUBLICO = RAIZ / 'public/data/temporadas'
T = [f'{a}-{(a + 1) % 100:02d}' for a in range(1996, 2026)]
leer = lambda ruta: json.loads(ruta.read_text(encoding='utf-8'))
ENTRENADOR = leer(RAIZ / 'scripts/nba/historico/premios.json')['entrenador']
tablas = {t: leer(DATOS / f'{t}.json') for t in T}

# ── Lo que se sabía de cada jugador antes de empezar cada temporada ──
previo, veteranos, vistos, conocidos, estrellas = {}, {}, {}, set(), set()
for t in T:
    previo[t] = {k: {**v, 'estrella': k in estrellas} for k, v in vistos.items()}; veteranos[t] = set(conocidos)
    for f in tablas[t]['final']:
        conocidos.add(f['id'])
        if re.search(r'(^|, )(AS|NBA\d)', f['premios'] or ''): estrellas.add(f['id'])
        if (f['min'] or 0) >= 300: vistos[f['id']] = {**f, 't': t}

franquicia, victorias = {}, {}
for t in T:
    e = leer(PUBLICO / t / 'equipos.json'); c = e['columnas']; i, a, w = c.index('id'), c.index('abbreviation'), c.index('winPct')
    franquicia[t] = {f[a]: f[i] for f in e['filas']}; victorias[t] = {f[i]: f[w] for f in e['filas']}


def puestos(t, premio):
    """{jugador: puesto en la votación}. En MIP y en 2025-26 solo se conoce al ganador."""
    out = {}
    for f in tablas[t]['final']:
        m = re.search(rf'(?:^|, ){premio}-(\d+)', f['premios'] or '')
        if m: out[f['id']] = int(m.group(1))
    return out


# ── Rasgos de los candidatos. El robot (scripts/nba/lib/premios.mjs) usa los mismos, en el mismo orden ──
presencia = lambda j, e: j['g'] / e['g']
bpmin = lambda j: (j['bpm'] + 2) * j['mpg'] / 48
dbmin = lambda j: (j['dbpm'] + 1) * j['mpg'] / 48
suplente = lambda j, f, t: f['gs'] is not None and f['gs'] < f['gp'] / 2
novato = lambda j, f, t: j['id'] not in veteranos[t] and (j['edad'] or 99) <= 27
# Ninguno de los 29 ganadores del premio al jugador que más mejora había sido All-Star antes.
mejora = lambda j, f, t: t != T[0] and (a := previo[t].get(j['id'])) is not None and a['t'] == T[T.index(t) - 1] and not a['estrella']

PREMIOS = {
    'MVP': dict(rasgos=['bpmin', 'ppg', 'rpg', 'apg', 'pct', 'presencia'], f=lambda j, e, p: [bpmin(j), j['ppg'], j['rpg'], j['apg'], e['pct'], presencia(j, e)]),
    'DPOY': dict(rasgos=['dbpm', 'bpg', 'spg', 'rpg', 'defensaEquipo', 'pct', 'dws', 'presencia'], f=lambda j, e, p: [j['dbpm'], j['bpg'], j['spg'], j['rpg'], e['de'], e['pct'], j['dws'] / j['g'], presencia(j, e)], criba=dbmin, tope=60),
    '6MOY': dict(rasgos=['ppg', 'bpm', 'pct', 'presencia'], f=lambda j, e, p: [j['ppg'], j['bpm'], e['pct'], presencia(j, e)], filtro=suplente),
    'ROY': dict(rasgos=['ppg', 'rpg', 'apg', 'bpm', 'presencia'], f=lambda j, e, p: [j['ppg'], j['rpg'], j['apg'], j['bpm'], presencia(j, e)], filtro=novato, desde=4),
    'MIP': dict(rasgos=['mejoraPpg', 'bpm', 'ppg', 'lejosDe24', 'presencia'], f=lambda j, e, p: [j['ppg'] - p['ppg'], j['bpm'], j['ppg'], abs((j['edad'] or 25) - 24.5), presencia(j, e)], filtro=mejora, desde=1, solo=True, criba=lambda j: j['ppg'], tope=120),
}


def ejemplos(premio, f, filtro=None, desde=0, criba=lambda j: j['valor'], tope=45):
    """[(temporada, parte, ids, X, orden de los votados, ganadores)]. Solo entran los `tope` mejores según `criba`: el resto no tiene opciones reales."""
    out = []
    for t in T[desde:]:
        votos = puestos(t, premio); final = {x['id']: x for x in tablas[t]['final']}
        for m in tablas[t]['momentos']:
            eq = {e['id']: e for e in m['equipos']}
            c = sorted((j for j in m['jugadores'] if filtro is None or filtro(j, final[j['id']], t)), key=lambda j: -criba(j))
            c = [j for n, j in enumerate(c) if n < tope or votos.get(j['id'], 9) <= 5]
            ids = [j['id'] for j in c]
            X = np.array([f(j, eq[j['eq']], previo[t].get(j['id'])) for j in c], float)
            orden = [ids.index(i) for i, p in sorted(votos.items(), key=lambda x: x[1]) if i in ids and p <= 5]
            out.append((t, m['parte'], ids, X, orden, [ids.index(i) for i, p in votos.items() if p == 1 and i in ids]))
    return out


def ejemplos_entrenador():
    """El entrenador del año se elige entre los 30 equipos: cuenta cuánto gana y cuánto ha mejorado."""
    out = []
    for n, t in enumerate(T[1:]):
        antes = victorias[T[n]]
        for m in tablas[t]['momentos']:
            ids = [franquicia[t][e['id']] for e in m['equipos']]
            X = np.array([[e['pct'], e['pct'] - antes.get(i, 50)] for e, i in zip(m['equipos'], ids)], float)
            g = ids.index(franquicia[T[-1]][ENTRENADOR[t]]); out.append((t, m['parte'], ids, X, [g], [g]))
    return out


# ── Ajuste ──
def tensores(ej, med, des):
    """Todos los momentos en una sola tabla (momento, candidato, rasgo), para ajustar en décimas de segundo."""
    K = max(len(e[2]) for e in ej); E = len(ej); X = np.zeros((E, K, ej[0][3].shape[1])); vivo = np.zeros((E, K), bool); orden = np.full((E, 5), -1)
    for n, e in enumerate(ej):
        c = len(e[2]); X[n, :c] = (e[3] - med) / des; vivo[n, :c] = True; orden[n, :len(e[4][:5])] = e[4][:5]
    return X, vivo, orden, np.array([1 - e[1] for e in ej])


def entrenar(ej, solo_ganador=False, l2=0.02):
    """Pesos que mejor explican el orden de los votados. El segundo puesto cuenta la mitad que el primero, el tercero un tercio..."""
    todo = np.vstack([e[3] for e in ej]); med, des = todo.mean(0), todo.std(0) + 1e-9
    X, vivo, orden, falta = tensores(ej, med, des); E, K, k = X.shape; filas = np.arange(E); n = len({e[0] for e in ej})

    def perdida(p):
        w, c = p[:k], p[k]; tau = 1 - c * falta; s0 = X @ w; s = tau[:, None] * s0; a = vivo.copy(); L = 0; D = np.zeros((E, K))
        for r in range(1 if solo_ganador else 5):
            i = orden[:, r]; ok = i >= 0; peso = ok / (r + 1) / 9
            q = np.where(a, s, -np.inf); lse = logsumexp(q, axis=1); pr = np.exp(q - lse[:, None]); y = np.zeros((E, K)); y[filas[ok], i[ok]] = 1
            L -= (peso * (s[filas, i] - lse))[ok].sum(); D += peso[:, None] * (pr - y); a[filas[ok], i[ok]] = False
        g = np.r_[np.einsum('ek,ekj,e->j', D, X, tau), -(D * s0).sum(1) @ falta]; g[:k] += 2 * l2 * n * w
        return L + l2 * n * (w @ w), g
    r = minimize(perdida, np.r_[np.zeros(k), 0.3], jac=True, method='L-BFGS-B', bounds=[(None, None)] * k + [(0, 0.95)])
    return {'media': med, 'desv': des, 'w': r.x[:k]}


puntuar = lambda m, X: ((X - m['media']) / m['desv']) @ m['w']


def calibrar(fuera):
    """
    De puntuaciones a probabilidades: escala = a + b · (parte jugada). Se ajusta con la puntuación que recibió cada temporada
    de una fórmula aprendida SIN ella: así, un «40 %» se ha cumplido en el pasado unas 4 de cada 10 veces.
    """
    L = lambda p: -sum(np.mean(e * s[g]) - logsumexp(e * s) for f, s, g in fuera for e in [max(0.05, p[0] + p[1] * f)])
    return minimize(L, [0.6, 0.4], method='Nelder-Mead').x


def evaluar(premio, ej, rasgos, solo=False):
    """Prueba dejando fuera una temporada cada vez. Devuelve lo que necesita el robot y los ajustes de cada prueba."""
    ajustes = {t: entrenar([e for e in ej if e[0] != t], solo) for t in sorted({e[0] for e in ej})}
    fuera = [(e[1], puntuar(ajustes[e[0]], e[3]), e[5]) for e in ej if e[5]]; escala = calibrar(fuera); res = {}
    for f, s, g in fuera:
        z = max(0.05, escala[0] + escala[1] * f) * s; p = np.exp(z - logsumexp(z)); pos = min(int((s > s[i]).sum()) for i in g)
        res.setdefault(f'{f:.1f}', []).append((pos == 0, pos < 3, pos < 5, -np.log(max(p[i] for i in g)), p.max()))
    print(f'\n{premio}: {len(ajustes)} temporadas, escala {escala.round(2)}')
    for f, v in sorted(res.items()):
        v = np.array(v, float); print(f'  con {f}: gana el favorito {v[:, 0].mean():.0%} (se le daba {v[:, 4].mean():.0%}), uno de los 3 primeros {v[:, 1].mean():.0%}, de los 5 {v[:, 2].mean():.0%}, pérdida {v[:, 3].mean():.2f}')
    m = entrenar(ej, solo); print('  pesos:', {k: round(float(x), 2) for k, x in zip(rasgos, m['w'])})
    r = lambda x, n: [round(float(v), n) for v in x]
    return {'rasgos': rasgos, 'media': r(m['media'], 5), 'desv': r(m['desv'], 5), 'peso': r(m['w'], 4), 'escala': r(escala, 4),
            'aciertos': {f: [int(sum(x[0] for x in v)), int(sum(x[1] for x in v)), len(v)] for f, v in sorted(res.items())}}, ajustes


def equipos_ideales(clave, premio, ajustes, cuantos):
    """Cuántos de los elegidos al final para los equipos ideales estaban ya entre los `cuantos` primeros. Cada temporada, con los pesos aprendidos sin ella."""
    out = {}; f = PREMIOS[premio]['f']
    for t in T:
        elegidos = {x['id'] for x in tablas[t]['final'] if re.search(clave, x['premios'] or '')}
        for m in tablas[t]['momentos']:
            eq = {e['id']: e for e in m['equipos']}; s = puntuar(ajustes[t], np.array([f(j, eq[j['eq']], None) for j in m['jugadores']], float))
            o = out.setdefault(f"{m['parte']:.1f}", [0, 0, 0]); o[0] += sum(m['jugadores'][i]['id'] in elegidos for i in np.argsort(-s)[:cuantos]); o[1] += len(elegidos); o[2] += 1
    return {k: [int(x) for x in v] for k, v in out.items()}


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    salida, ajustes = {}, {}
    for k, v in PREMIOS.items():
        v = dict(v); rasgos, solo = v.pop('rasgos'), v.pop('solo', False); salida[k], ajustes[k] = evaluar(k, ejemplos(k, v.pop('f'), **v), rasgos, solo)
    salida['COTY'], _ = evaluar('COTY', ejemplos_entrenador(), ['pct', 'mejora'], True)
    salida['equipos'] = {'ALL-NBA': equipos_ideales(r'NBA\d', 'MVP', ajustes['MVP'], 15), 'ALL-DEFENSE': equipos_ideales(r'DEF\d', 'DPOY', ajustes['DPOY'], 10)}
    print('\nEquipos ideales (elegidos que ya estaban en la lista, de cuántos, temporadas):', json.dumps(salida['equipos']))
    if '--guardar' in sys.argv:
        nota = 'Generado por prediccion/premios/aprender.py. aciertos: {parte de la temporada: [ganó el favorito, ganó uno de los 3 primeros, temporadas]}, medidos en temporadas que el ajuste no había visto.'
        (RAIZ / 'scripts/nba/lib/pesos-premios.json').write_text(json.dumps({'_': nota, 'temporadas': f'{T[0]} a {T[-1]}', **salida}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
