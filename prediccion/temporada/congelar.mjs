// Pronósticos «congelados»: en varios momentos de cada temporada pasada se pronostica todo lo que quedaba sin volver a
// mirar un resultado. Es la única forma honrada de saber cuánto se equivoca una predicción hecha a meses vista.
import { edades, partidos } from '../partidos/historia.mjs';
import { crearMotor, desglose, disponibles, pronostico } from '../../scripts/nba/lib/prediccion.mjs';
import { pesos } from '../../scripts/nba/lib/pronosticos.mjs';
import { balance, encuadre, fuerzas, INDICE, SIGLAS } from '../../scripts/nba/lib/proyecciones.mjs';
import { preparar, recorte } from '../../scripts/nba/lib/simulacion.mjs';

/** Momentos del examen, en partidos jugados por equipo. */
export const CORTES = [0, 10, 20, 31, 41, 55, 68];
export const PRIMERA = 2012, ULTIMA = 2026, CORTADA = 2020; // la de 2019-20 se paró en marzo: no cuenta

/**
 * Probabilidad de que juegue, frente a quien venía jugando, alguien que lleva `faltas` partidos seguidos sin aparecer,
 * según los días que falten. Medida con los jugadores de más de 20 minutos de 2011-12 a 2025-26. En directo no hace
 * falta: el parte de lesiones dice cuándo se le espera.
 */
const TABLA = [[2, [.44, .63, .72, .74, .79, .82, .86]], [7, [.19, .40, .53, .61, .71, .80, .86]], [Infinity, [.08, .16, .27, .38, .52, .63, .74]]], DIAS = [3, 10, 20, 40, 70, 110, Infinity];
const relativa = (faltas, dias) => (faltas === 0 ? 1 : TABLA.find(([f]) => faltas <= f)[1][DIAS.findIndex((d) => dias <= d)]);
const lado = (g, s) => (g.L === s ? 1 : 0);

/**
 * Lo que se habría dicho al acabar el día `dia` de todo lo que quedaba. `regular`: todos los partidos de la temporada
 * regular, jugados o no; `jugados`: los de cada equipo hasta ese día. Al empezar la temporada (`inicio`) se da por
 * conocida la plantilla: quienes aparecen en los tres primeros partidos.
 */
export function momento({ motor, fin, dia, regular, jugados, edad, sesgo, inicio = false }) {
  const clon = crearMotor(structuredClone(motor.guardar(dia))), quedan = regular.filter((g) => g.dia > dia), ultimo = new Map(), plantilla = new Map(), ultimoDia = regular.at(-1).dia;
  const visto = inicio ? new Map(SIGLAS.map((s) => [s, regular.filter((g) => (g.L === s || g.V === s) && g.j).slice(0, 3)])) : jugados;
  if (!inicio) for (const [s, l] of jugados) for (const g of l) for (const x of [...g.j.filter((y) => y[3] > 0), ...g.np]) if (x[1] === lado(g, s)) { const u = ultimo.get(x[0]); if (!u || u[1] < g.dia) ultimo.set(x[0], [s, g.dia]); }
  for (const [s, l] of visto) {
    const u = l.slice(-5), ids = new Map(); u.forEach((g, i) => { const z = lado(g, s); for (const x of g.j) if (x[1] === z && x[3] > 0) ids.set(x[0], u.length - 1 - i); for (const x of g.np) if (x[1] === z) ids.set(x[0], x[2] ? u.length - 1 - i : ids.get(x[0]) ?? 9); });
    plantilla.set(s, [...ids].filter(([id]) => inicio || ultimo.get(id)?.[0] === s).map(([id, faltas]) => [id, inicio ? (faltas < 9 ? 0 : 9) : faltas]));
  }
  const plantel = (dias) => (s) => plantilla.get(s).map(([id, faltas]) => ({ id, prob: relativa(faltas, dias), pleno: dias > 10 })), po = ultimoDia + 7;
  const { fuerza, cancha } = fuerzas(clon, { fin, dia: po }, plantel(po - dia), edad, pesos, sesgo, dia); // antes de apuntar el calendario: con los equipos descansados
  const dichos = quedan.map((g) => { const dias = g.dia - dia, p = plantel(dias), f = clon.previa(g, [p(g.V), p(g.L)], edad, dia), q = pronostico(f, pesos, sesgo), d = desglose(f, pesos, sesgo, q); clon.programar(g, q.prob); return { g, dias, margen: q.margen, cancha: d.cancha, real: g.pL - g.pV }; });
  return { dichos, fuerza, cancha, ultimoDia };
}

/** Prepara el simulador con lo que se sabía en un momento. */
export function escenario({ dichos, fuerza, cancha, ultimoDia, dia, jugados }, { playin = true, sorteo = null } = {}) {
  const acaba = ultimoDia - dia;
  return preparar({ equipos: encuadre, actual: balance(jugados), quedan: dichos.map((x) => [INDICE.get(x.g.L), INDICE.get(x.g.V), x.cancha + recorte(x.dias) * (x.margen - x.cancha), x.dias]), fuerza, cancha, dias: { playin: acaba + 2, rondas: [acaba + 6, acaba + 20, acaba + 34, acaba + 48] }, desvio: pesos.margen.desvioProb, playin, sorteo });
}

/** Recorre las temporadas y llama a `ver` en cada momento del examen con lo que se habría dicho de todo lo que quedaba. */
export function congelar(ver, { desde = PRIMERA, hasta = ULTIMA, cortes = CORTES } = {}) {
  const G = partidos(desde - 7, hasta), todas = edades(desde - 7, hasta), motor = crearMotor(), sesgo = [...pesos.sesgo.inicial];
  for (const [fin, gs] of [...Map.groupBy(G, (g) => g.fin)].sort((a, b) => a[0] - b[0])) {
    const regular = gs.filter((g) => g.tipo === 'regular'), porEquipo = regular.length / 15, edad = (id) => todas.get(fin)?.get(id), jugados = new Map(SIGLAS.map((s) => [s, []])); let k = fin >= desde && fin !== CORTADA ? 0 : cortes.length;
    gs.forEach((g, i) => {
      if (k < cortes.length && g.tipo === 'regular' && (i === 0 || g.dia !== gs[i - 1].dia) && [...jugados.values()].reduce((t, l) => t + l.length, 0) / 30 >= Math.min(cortes[k], porEquipo - 4)) {
        const corte = cortes[k++], dia = g.dia - 1; ver({ fin, corte, dia, ...momento({ motor, fin, dia, regular, jugados, edad, sesgo, inicio: !corte }), jugados: regular.filter((x) => x.dia <= dia), regular, playoffs: gs.filter((x) => x.tipo !== 'regular') });
      }
      const f = motor.previa(g, disponibles(g), edad); pronostico(f, pesos, sesgo); motor.tras(g, f.q);
      if (g.tipo === 'regular') { jugados.get(g.L).push(g); jugados.get(g.V).push(g); }
    });
  }
}
