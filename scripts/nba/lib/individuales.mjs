/**
 * Estadísticas de cada jugador en un partido por jugar. Tres piezas:
 *   1. Lo que hace por minuto: esta temporada, con más peso para lo reciente, y lo que traía de años anteriores. En el
 *      tiro se separan el volumen, que cambia deprisa, y el acierto, que necesita cientos de tiros para significar algo.
 *   2. Los minutos que se le esperan con las bajas de ese día.
 *   3. El partido: los puntos de los jugadores suman los que se esperan de su equipo, y lo demás sube o baja según lo que
 *      suele conceder el rival, el ritmo y quién falta: las asistencias y los rebotes de un ausente no desaparecen, los
 *      recogen en buena parte sus compañeros.
 * Los pesos se aprenden y se examinan en prediccion/jugadores/aprender.mjs.
 */
import { STATS } from './prediccion.mjs';

export const INDIVIDUALES = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'tov'];
const N = 14, S = Object.fromEntries(STATS.map((s, i) => [s, i])), PARTES = [[S.pts], [S.orb, S.drb], [S.ast], [S.tpm], [S.stl], [S.blk], [S.tov]];
/** Días que tarda en pesar la tercera parte un partido de esta temporada. */
const MEMORIA = 45;
/** Minutos de «lo que traía» que se mezclan con lo de esta temporada. Cuanto más ruidosa es una estadística, más minutos. */
const PRUDENCIA = { volumen: 100, triples: 150, acierto: 3000, reb: 200, ast: 200, stl: 800, blk: 400, tov: 400 };
/** Cuánto corrige cada partido lo que concede un equipo. */
const PASO = .04;
/** Lo que suma cada equipo por partido: partidos de equipo medio con los que empieza, lo que pesa cada partido respecto al siguiente y lo que se conserva de una temporada a otra. */
const TOTALES = { previos: 15, memoria: .985, arrastre: .5 };
/** Lo que hizo un jugador en un partido (fila del acta), en el orden de INDIVIDUALES. */
export const hecho = (x) => [x[4], x[11] + x[12], x[13], x[7], x[14], x[15], x[16]];

/** `media`: lo que suma un equipo medio en un partido, en el orden de INDIVIDUALES. */
export function crearIndividuales(media = null) {
  const jugadores = new Map(), equipos = new Map(), K = INDIVIDUALES.length, liga = { n: media ? 60 : 0, total: media ? media.map((x) => 60 * x) : Array(K).fill(0) };
  function equipo(t, fin) {
    let e = equipos.get(t); if (!e) equipos.set(t, (e = { fin, n: 0, concede: new Float64Array(N), propio: new Float64Array(N), partidos: 0, total: Array(K).fill(0) }));
    if (e.fin !== fin) { e.fin = fin; e.n = 0; for (let s = 0; s < N; s++) { e.concede[s] *= .5; e.propio[s] *= .5; } e.partidos *= TOTALES.arrastre; e.total = e.total.map((x) => x * TOTALES.arrastre); }
    return e;
  }
  /** Lo que suele sumar un equipo frente a lo que suman por su cuenta los que juegan hoy: .1 si se quedan un 10 % cortos. */
  function falta(e, minutos, lista) {
    return INDIVIDUALES.map((_, k) => { const suma = lista.reduce((a, x, i) => a + minutos[i] * x.base[k], 0), suele = liga.n ? (e.total[k] + TOTALES.previos * liga.total[k] / liga.n) / (e.partidos + TOTALES.previos) : 0; return suma > 0 && suele > 0 ? Math.max(-.4, Math.min(.8, suele / suma - 1)) : 0; });
  }

  /**
   * Lo que se sabe de cada jugador antes de un partido, por minuto. `f` es la salida de `motor.previa` y `estado`, el
   * de la liga ese día en el motor. Orden: [visitantes, locales], igual que en `f.j`.
   */
  function previa(f, { fin, dia }, estado) {
    const lados = [0, 1].map((z) => {
      const rival = equipo(z ? f.V : f.L, fin).concede, suyo = equipo(z ? f.L : f.V, fin), propio = suyo.propio;
      const lista = f.j[z].map(({ id, t }) => {
        const e = jugadores.get(id), hay = e?.fin === fin, peso = hay ? Math.exp(-(dia - e.dia) / MEMORIA) : 0, min = hay ? e.min * peso : 0;
        const mezcla = (s, k) => ((hay ? e.s[s] * peso : 0) + k * t[s] / 36) / (min + k), P = PRUDENCIA;
        const triple = (mezcla(S.tpm, P.acierto) + .0107) / (mezcla(S.tpa, P.acierto) + .03), dos = (mezcla(S.fgm, P.acierto) - mezcla(S.tpm, P.acierto) + .01) / (mezcla(S.fga, P.acierto) - mezcla(S.tpa, P.acierto) + .02), libre = (mezcla(S.ftm, P.acierto) + .0154) / (mezcla(S.fta, P.acierto) + .02);
        const v3 = mezcla(S.tpa, P.volumen), partes = [[2 * (mezcla(S.fga, P.volumen) - v3) * dos + 3 * v3 * triple + mezcla(S.fta, P.volumen) * libre], [mezcla(S.orb, P.reb), mezcla(S.drb, P.reb)], [mezcla(S.ast, P.ast)], [mezcla(S.tpa, P.triples) * triple], [mezcla(S.stl, P.stl)], [mezcla(S.blk, P.blk)], [mezcla(S.tov, P.tov)]];
        const suma = (x, c) => x.reduce((a, v, i) => a + v * (c ? c[i] : 1), 0);
        return { id, base: partes.map((x) => suma(x)), rival: partes.map((x, k) => suma(x, PARTES[k].map((s) => rival[s]))), propio: partes.map((x, k) => suma(x, PARTES[k].map((s) => propio[s]))) };
      });
      const hueco = falta(suyo, f.min[z], lista); for (const x of lista) x.falta = hueco;
      return lista;
    });
    return { lados, ritmo: f.ritmo / estado.ritmo - 1, puntosLiga: estado.mu * estado.ritmo / 100, final: f.tipo === 'regular' ? 0 : 1 };
  }

  /** Aprende de un partido terminado. `f` es la misma salida de `motor.previa`, con los minutos ya repartidos. */
  function tras(g, f) {
    const ajuste = 48 / (48 + 5 * g.prorrogas);
    for (const z of [0, 1]) {
      const suyo = equipo(z ? g.L : g.V, g.fin), rival = equipo(z ? g.V : g.L, g.fin), hizo = z ? g.eL : g.eV, k1 = Math.max(PASO, .5 / (suyo.n + 12)), k2 = Math.max(PASO, .5 / (rival.n + 12));
      for (let s = 0; s < N; s++) {
        let q = 0; f.j[z].forEach((p, i) => { q += f.min[z][i] * p.t[s] / 36; });
        if (!(q > 0) || !Number.isFinite(hizo[STATS[s]])) continue;
        const e = hizo[STATS[s]] * ajuste / q - (1 + rival.concede[s] + suyo.propio[s]); rival.concede[s] += k2 * e; suyo.propio[s] += k1 * e;
      }
    }
    equipo(g.L, g.fin).n++; equipo(g.V, g.fin).n++;
    const totales = [Array(K).fill(0), Array(K).fill(0)]; for (const x of g.j) if (x[3] > 0) hecho(x).forEach((v, k) => { totales[x[1]][k] += v * ajuste; });
    totales.forEach((t, z) => { const e = equipo(z ? g.L : g.V, g.fin); e.partidos = e.partidos * TOTALES.memoria + 1; e.total = e.total.map((x, k) => x * TOTALES.memoria + t[k]); liga.n = liga.n * .9995 + 1; liga.total = liga.total.map((x, k) => x * .9995 + t[k]); });
    for (const x of g.j) {
      if (!(x[3] > 0)) continue;
      let e = jugadores.get(x[0]); if (e?.fin !== g.fin) jugadores.set(x[0], (e = { fin: g.fin, dia: g.dia, min: 0, s: new Float64Array(N) }));
      const peso = Math.exp(-(g.dia - e.dia) / MEMORIA); e.min = e.min * peso + x[3]; e.dia = g.dia; for (let s = 0; s < N; s++) e.s[s] = e.s[s] * peso + (x[4 + s] ?? 0);
    }
  }
  return { previa, tras, media: () => liga.total.map((x) => x / liga.n) };
}

/**
 * Variables de la fórmula de cada estadística (salvo los puntos), por minuto jugado. `puntos`: los que se esperan de su
 * equipo. El peso de la última es el relevo: qué parte de lo que haría un ausente recogen los demás.
 */
export const variablesIndividuales = (p, x, k, puntos) => [x.base[k], x.rival[k], x.propio[k], x.base[k] * p.ritmo, x.base[k] * (puntos / p.puntosLiga - 1), x.base[k] * p.final, x.base[k] * x.falta[k]];

/** Puntos previstos de cada equipo: [visitante, local]. */
export const puntosPrevistos = ({ margen, total }) => [(total - margen) / 2, (total + margen) / 2];

/**
 * Lo que se espera de cada jugador por 36 minutos en ese partido, en el orden de INDIVIDUALES. Los puntos salen sin
 * ajustar: hay que repartir los del equipo entre todos según minutos × esta cifra (ver `repartirPuntos`).
 */
export function tasas(p, q, pesos) {
  const puntos = puntosPrevistos(q);
  return p.lados.map((l, z) => l.map((x) => INDIVIDUALES.map((s, k) => { if (!k) return 36 * x.base[0]; const v = variablesIndividuales(p, x, k, puntos[z]); return 36 * Math.max(.0001, pesos.contexto[s].reduce((t, c, i) => t + c * v[i], 0)); })));
}
/** Reparte los puntos del equipo. Así el marcador previsto y la suma de sus jugadores siempre coinciden. */
export function repartirPuntos(minutos, porMinuto, puntos) { const t = minutos.reduce((a, m, i) => a + m * porMinuto[i], 0) || 1; return minutos.map((m, i) => puntos * m * porMinuto[i] / t); }
