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

# ── Lo que se sabía antes de empezar cada temporada: quién había jugado ya y quién había sido All-Star ──
veteranos, estrellas, conocidos, vistos = {}, {}, set(), set()
for t in T:
    veteranos[t], estrellas[t] = set(conocidos), set(vistos)
    for f in tablas[t]['final']:
        conocidos.add(f['id'])
        if re.search(r'(^|, )(AS|NBA\d)', f['premios'] or ''): vistos.add(f['id'])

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


ganadores = {(t, p): {i for i, n in puestos(t, p).items() if n == 1} for t in T for p in ('MVP', 'DPOY', '6MOY', 'ROY', 'MIP')}

# ── Facetas: cada premio mira varios aspectos y cada aspecto resume varias estadísticas (las calcula scripts/nba/lib/impacto.mjs) ──
# Dentro de una faceta todas pesan lo mismo; lo que se aprende de los votos es cuánto pesa cada faceta. Con 30 votaciones, dejar
# suelta cada estadística hace que se pisen entre sí y acierta menos en temporadas no vistas.
AL_REVES = {'topg', 'tovPct', 'puesto', 'drtg', 'segundo'}  # cuanto más bajo, mejor
AVANZADAS = ['bpm', 'per', 'ws48', 'vorp']
suplente = lambda j, f, t: f['gs'] is not None and f['gs'] < f['gp'] / 2
novato = lambda j, f, t: j['id'] not in veteranos[t] and (j['edad'] or 99) <= 27
# Ninguno de los 29 ganadores del premio al jugador que más mejora había sido All-Star antes, y solo dos estaban en su segundo año
# (Arenas y Ellis, el último en 2006-07): del segundo año ya se espera el salto.
mejora = lambda j, f, t: 'mPpg' in j['r'] and j['id'] not in estrellas[t]

PREMIOS = {
    'MVP': dict(l2=.005, facetas={'produccion': ['ppg', 'rpg', 'apg'], 'anotacion': ['ppg'], 'eficiencia': ['rts', 'ts', 'extra', 'topg'], 'impacto': AVANZADAS, 'pista': ['onOff', 'enPista', 'ganaConEl', 'pm'],
                                  'defensa': ['spg', 'bpg', 'dbpm', 'dws'], 'victorias': ['pct', 'puesto', 'neto'], 'presencia': ['presencia']}),
    'DPOY': dict(l2=.01, vida=15, criba=lambda j: j['r']['dbpmin'], tope=60, facetas={'tapones': ['bpg', 'blkPct'], 'robos': ['spg', 'stlPct'], 'rebote': ['rpg', 'drebPct'], 'impactoDef': ['dbpm', 'dbpmin', 'dws', 'drtg'],
                                  'pista': ['onOff', 'enPista', 'ganaConEl'], 'equipoDef': ['defensa', 'pct'], 'presencia': ['presencia', 'mpg'], 'prestigio': ['vigente', 'ganados']}),
    '6MOY': dict(l2=.005, filtro=suplente, facetas={'anotacion': ['ppg'], 'resto': ['rpg', 'apg'], 'eficiencia': ['rts', 'extra', 'tovPct'], 'impacto': AVANZADAS, 'pista': ['onOff', 'enPista', 'pm'],
                                  'defensa': ['spg', 'bpg', 'dbpm'], 'victorias': ['pct', 'puesto'], 'presencia': ['presencia']}),
    'ROY': dict(l2=.02, filtro=novato, desde=4, facetas={'anotacion': ['ppg'], 'resto': ['rpg', 'apg'], 'impacto': [*AVANZADAS, 'rts', 'extra'], 'pista': ['onOff', 'enPista', 'ganaConEl'],
                                  'defensa': ['spg', 'bpg', 'dbpm'], 'victorias': ['pct'], 'presencia': ['presencia']}),
    'MIP': dict(l2=.02, filtro=mejora, desde=1, solo=True, criba=lambda j: j['r']['ppg'], tope=120, facetas={'mejoraPts': ['mPpg', 'mP36'], 'mejoraResto': ['mResto'], 'mejoraImpacto': ['mBpm', 'mTs', 'mMpg'], 'veterania': ['segundo'], 'anotacion': ['ppg'],
                                  'impacto': AVANZADAS, 'pista': ['onOff', 'enPista', 'ganaConEl'], 'victorias': ['pct'], 'presencia': ['presencia']}),
}
rasgos_de = lambda facetas: list(dict.fromkeys(r for f in facetas.values() for r in f))


def ejemplos(premio, rasgos, filtro=None, desde=0, criba=lambda j: j['valor'], tope=45):
    """[(temporada, parte, ids, X, orden de los votados, ganadores)]. Solo entran los `tope` mejores según `criba`: el resto no tiene opciones reales."""
    out, ganados = [], {}
    for n, t in enumerate(T):
        votos = puestos(t, premio); final = {x['id']: x for x in tablas[t]['final']}; vigente = ganadores[T[n - 1], premio] if n else set()
        for m in tablas[t]['momentos'] if n >= desde else []:
            c = sorted((j for j in m['jugadores'] if filtro is None or filtro(j, final[j['id']], t)), key=lambda j: -criba(j))
            c = [j for k, j in enumerate(c) if k < tope or votos.get(j['id'], 9) <= 5]
            ids = [j['id'] for j in c]
            X = np.array([[(j['r'] | {'vigente': j['id'] in vigente, 'ganados': ganados.get(j['id'], 0)})[r] for r in rasgos] for j in c], float)
            orden = [ids.index(i) for i, p in sorted(votos.items(), key=lambda x: x[1]) if i in ids and p <= 5]
            out.append((t, m['parte'], ids, X, orden, [ids.index(i) for i, p in votos.items() if p == 1 and i in ids]))
        for i in ganadores[t, premio]: ganados[i] = ganados.get(i, 0) + 1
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


def entrenar(ej, solo_ganador=False, l2=0.02, vida=None, rasgos=None, facetas=None):
    """
    Pesos que mejor explican el orden de los votados. El segundo puesto cuenta la mitad que el primero, el tercero un tercio...
    vida: años en los que una votación pierde la mitad de su peso. facetas: un solo peso por faceta, y siempre a favor (nadie pierde votos por taponar).
    """
    todo = np.vstack([e[3] for e in ej]); med, des = todo.mean(0), todo.std(0) + 1e-9
    if facetas:
        Z = (todo - med) / des; A = np.array([[(-1 if r in AL_REVES else 1) * (r in f) for f in facetas.values()] for r in rasgos], float); A /= (Z @ A).std(0)
        m = entrenar([(*e[:3], ((e[3] - med) / des) @ A, *e[4:]) for e in ej], solo_ganador, l2, vida, True)
        return {'media': med, 'desv': des, 'w': A @ (m['w'] / m['desv']), 'facetas': m['w']}
    positivos = rasgos is True
    X, vivo, orden, falta = tensores(ej, med, des); E, K, k = X.shape; filas = np.arange(E); n = len({e[0] for e in ej})
    antiguedad = np.array([.5 ** ((int(T[-1][:4]) - int(e[0][:4])) / vida) if vida else 1 for e in ej], float); antiguedad /= antiguedad.mean()

    def perdida(p):
        w, c = p[:k], p[k]; tau = 1 - c * falta; s0 = X @ w; s = tau[:, None] * s0; a = vivo.copy(); L = 0; D = np.zeros((E, K))
        for r in range(1 if solo_ganador else 5):
            i = orden[:, r]; ok = i >= 0; peso = antiguedad * ok / (r + 1) / 9
            q = np.where(a, s, -np.inf); lse = logsumexp(q, axis=1); pr = np.exp(q - lse[:, None]); y = np.zeros((E, K)); y[filas[ok], i[ok]] = 1
            L -= (peso * (s[filas, i] - lse))[ok].sum(); D += peso[:, None] * (pr - y); a[filas[ok], i[ok]] = False
        g = np.r_[np.einsum('ek,ekj,e->j', D, X, tau), -(D * s0).sum(1) @ falta]; g[:k] += 2 * l2 * n * w
        return L + l2 * n * (w @ w), g
    r = minimize(perdida, np.r_[np.zeros(k), 0.3], jac=True, method='L-BFGS-B', bounds=[(0 if positivos else None, None)] * k + [(0, 0.95)])
    return {'media': med, 'desv': des, 'w': r.x[:k]}


puntuar = lambda m, X: ((X - m['media']) / m['desv']) @ m['w']


def calibrar(fuera):
    """
    De puntuaciones a probabilidades: escala = a + b · (parte jugada). Se ajusta con la puntuación que recibió cada temporada
    de una fórmula aprendida SIN ella: así, un «40 %» se ha cumplido en el pasado unas 4 de cada 10 veces.
    """
    L = lambda p: -sum(np.mean(e * s[g]) - logsumexp(e * s) for f, s, g in fuera for e in [max(0.05, p[0] + p[1] * f)])
    return minimize(L, [0.6, 0.4], method='Nelder-Mead').x


def evaluar(premio, ej, rasgos, solo=False, **ajuste):
    """Prueba dejando fuera una temporada cada vez. Devuelve lo que necesita el robot y los ajustes de cada prueba."""
    ajuste |= {'rasgos': rasgos} if ajuste.get('facetas') else {}
    ajustes = {t: entrenar([e for e in ej if e[0] != t], solo, **ajuste) for t in sorted({e[0] for e in ej})}
    fuera = [(e[1], puntuar(ajustes[e[0]], e[3]), e[5]) for e in ej if e[5]]; escala = calibrar(fuera); res = {}
    for f, s, g in fuera:
        z = max(0.05, escala[0] + escala[1] * f) * s; p = np.exp(z - logsumexp(z)); pos = min(int((s > s[i]).sum()) for i in g)
        res.setdefault(f'{f:.1f}', []).append((pos == 0, pos < 3, pos < 5, -np.log(max(p[i] for i in g)), p.max()))
    todas = [x for v in res.values() for x in v]; print(f'\n{premio}: {len(ajustes)} temporadas, escala {escala.round(2)}, pérdida media {np.mean([x[3] for x in todas]):.4f}, favorito {sum(x[0] for x in todas)}/{len(todas)}')
    for f, v in sorted(res.items()):
        v = np.array(v, float); print(f'  con {f}: gana el favorito {v[:, 0].mean():.0%} (se le daba {v[:, 4].mean():.0%}), uno de los 3 primeros {v[:, 1].mean():.0%}, de los 5 {v[:, 2].mean():.0%}, pérdida {v[:, 3].mean():.2f}')
    m = entrenar(ej, solo, **ajuste); nombres = ajuste.get('facetas') or rasgos; propios = m.get('facetas', m['w']); print('  pesos:', {k: round(float(x), 2) for k, x in zip(nombres, propios)})
    r = lambda x, n: [round(float(v), n) for v in x]
    return {'rasgos': rasgos, 'media': r(m['media'], 5), 'desv': r(m['desv'], 5), 'peso': r(m['w'], 4), 'escala': r(escala, 4),
            **({'facetas': {k: {'rasgos': f, 'parte': round(100 * float(x / propios.sum()), 1)} for (k, f), x in zip(ajuste['facetas'].items(), propios)}} if ajuste.get('facetas') else {}),
            'aciertos': {f: [int(sum(x[0] for x in v)), int(sum(x[1] for x in v)), len(v)] for f, v in sorted(res.items())}}, ajustes


def equipos_ideales(clave, premio, ajustes, cuantos):
    """Cuántos de los elegidos al final para los equipos ideales estaban ya entre los `cuantos` primeros. Cada temporada, con los pesos aprendidos sin ella."""
    out = {}; rasgos = rasgos_de(PREMIOS[premio]['facetas']); gano = {t: ganadores[T[n - 1], premio] if n else set() for n, t in enumerate(T)}
    for t in T:
        elegidos = {x['id'] for x in tablas[t]['final'] if re.search(clave, x['premios'] or '')}
        for m in tablas[t]['momentos']:
            antes = lambda i: sum(i in ganadores[u, premio] for u in T[:T.index(t)])
            s = puntuar(ajustes[t], np.array([[(j['r'] | {'vigente': j['id'] in gano[t], 'ganados': antes(j['id'])})[r] for r in rasgos] for j in m['jugadores']], float))
            o = out.setdefault(f"{m['parte']:.1f}", [0, 0, 0]); o[0] += sum(m['jugadores'][i]['id'] in elegidos for i in np.argsort(-s)[:cuantos]); o[1] += len(elegidos); o[2] += 1
    return {k: [int(x) for x in v] for k, v in out.items()}


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    salida, ajustes = {}, {}
    for k, v in PREMIOS.items():
        v = dict(v); facetas = v.pop('facetas'); ajuste = {'l2': v.pop('l2'), 'vida': v.pop('vida', None), 'rasgos': rasgos_de(facetas), 'facetas': facetas}; solo = v.pop('solo', False)
        salida[k], ajustes[k] = evaluar(k, ejemplos(k, ajuste['rasgos'], **v), solo=solo, **ajuste)
    salida['COTY'], _ = evaluar('COTY', ejemplos_entrenador(), ['pct', 'mejora'], True)
    salida['equipos'] = {'ALL-NBA': equipos_ideales(r'NBA\d', 'MVP', ajustes['MVP'], 15), 'ALL-DEFENSE': equipos_ideales(r'DEF\d', 'DPOY', ajustes['DPOY'], 10)}
    print('\nEquipos ideales (elegidos que ya estaban en la lista, de cuántos, temporadas):', json.dumps(salida['equipos']))
    if '--guardar' in sys.argv:
        nota = 'Generado por prediccion/premios/aprender.py. aciertos: {parte de la temporada: [ganó el favorito, ganó uno de los 3 primeros, temporadas]}, medidos en temporadas que el ajuste no había visto.'
        (RAIZ / 'scripts/nba/lib/pesos-premios.json').write_text(json.dumps({'_': nota, 'temporadas': f'{T[0]} a {T[-1]}', **salida}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
