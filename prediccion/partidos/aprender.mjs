// Aprende la fórmula que pronostica los partidos y la examina.
//
//   node prediccion/partidos/aprender.mjs            examen: cada temporada de 2016-17 a 2025-26 se pronostica solo con las anteriores
//   node prediccion/partidos/aprender.mjs --guardar  además aprende con todas y escribe los pesos y el estado de partida
//
// Necesita datos/historico (scripts/nba/historico/exportar_partidos.py) y prediccion/datos/cierres.json (cuotas.py).
import { writeFileSync, mkdirSync } from 'node:fs';
import { campana, STATS, variables, variablesPlantilla, variablesTotal } from '../../scripts/nba/lib/prediccion.mjs';
import { ridge } from './regresion.mjs';
import { cierres, edades, partidos, recorrer, temporada } from './historia.mjs';

const PRIMERA = 2005, DESDE = 2011, ULTIMA = 2026, SESGO = .001, SESGO_TOTAL = .005;
// El favorito gana algo más de lo que diría la campana del margen (las faltas y los suplentes del final
// recortan ventajas ya decididas): medido en 12.849 partidos, el desvío que mejor traduce margen a probabilidad es un 8 % menor.
const DESVIO_PROB = .92;
const RAIZ = new URL('../../', import.meta.url), guardar = process.argv.includes('--guardar');
const redondo = (x) => Number(x.toPrecision(6)), pesos = (m) => ({ c0: redondo(m.c0), c: m.c.map(redondo) });

const G = partidos(PRIMERA, ULTIMA), edad = edades(PRIMERA, ULTIMA), CIERRE = cierres();
const y = G.map((g) => g.pL - g.pV), yT = G.map((g) => g.pL + g.pV);

/** Minutos: qué cabe esperar de cada disponible según los que venía jugando. Aparte en eliminatorias, donde se acorta la rotación. */
function aprenderMinutos(F, hasta) {
  const datos = { regular: [[], []], eliminatorias: [[], []] };
  F.forEach((f, i) => { const g = G[i]; if (g.fin < DESDE || g.fin > hasta) return; const [X, Y] = datos[g.tipo === 'regular' ? 'regular' : 'eliminatorias'], jugo = new Map(g.j.map((x) => [x[0], x[3]])); for (const l of f.j) for (const p of l) { X.push(p.x); Y.push(jugo.get(p.id) ?? 0); } });
  return Object.fromEntries(Object.entries(datos).map(([k, [X, Y]]) => [k, pesos(ridge(X, Y, 1))]));
}
/** Aprende con las filas `tr`; devuelve los pesos y las variables de todos los partidos. */
function aprender(F, tr) {
  const de = (X) => tr.map((i) => X[i]);
  const V1 = F.map(variablesPlantilla), m1 = ridge(de(V1), de(y), 60), valores = [...m1.c.slice(0, STATS.length), m1.c.at(-1)].map(redondo);
  const X = F.map((f) => variables(f, valores)), m = ridge(de(X), de(y), 20), ult = Math.max(...tr.map((i) => G[i].fin));
  const recientes = tr.filter((i) => G[i].fin > ult - 3), desvio = Math.sqrt(recientes.reduce((t, i) => t + (y[i] - m.f(X[i])) ** 2, 0) / recientes.length);
  const XT = F.map(variablesTotal), t = ridge(de(XT), de(yT), 400, tr.map((i) => .85 ** (ult - G[i].fin))), desvioT = Math.sqrt(recientes.reduce((s, i) => s + (yT[i] - t.f(XT[i])) ** 2, 0) / recientes.length);
  return { valores, margen: { ...pesos(m), desvio: redondo(desvio), desvioProb: redondo(desvio * DESVIO_PROB) }, total: { ...pesos(t), desvio: redondo(desvioT) }, X, XT };
}
const lineal = (m, x, casa = 1) => x.reduce((t, v, j) => t + m.c[j] * v, casa * m.c0);
/** Recorre partidos en orden y corrige poco a poco la desviación media reciente, siempre con días ya pasados. */
function conSesgo(filas, A, b = [0, 0]) {
  let cola = [], dia = 0; const out = [];
  for (const i of filas) {
    const g = G[i], casa = g.neutral ? 0 : 1;
    if (g.dia !== dia) { for (const [c, dm, dt] of cola) { if (c) b[0] += SESGO * (dm - b[0]); b[1] += SESGO_TOTAL * (dt - b[1]); } cola = []; dia = g.dia; }
    const m = lineal(A.margen, A.X[i], casa), t = lineal(A.total, A.XT[i]); cola.push([casa, y[i] - m, yT[i] - t]);
    out.push({ i, margen: m + casa * b[0], total: t + b[1], prob: campana((m + casa * b[0]) / A.margen.desvioProb) });
  }
  return { out, b };
}

console.time('examen');
const sin = recorrer(G, edad).F, minutosExamen = aprenderMinutos(sin, 2016), { F } = recorrer(G, edad, minutosExamen);
const examen = [];
for (let T = 2017; T <= ULTIMA; T++) {
  const tr = [], te = []; G.forEach((g, i) => { if (g.fin >= DESDE && g.fin < T) tr.push(i); else if (g.fin === T) te.push(i); });
  const A = aprender(F, tr), { b } = conSesgo(tr.slice(-2500), A); examen.push(...conSesgo(te, A, b).out);
}
console.timeEnd('examen');

/** Resumen frente a la línea de cierre, solo en partidos que la tienen. */
function resumen(nombre, filtro) {
  const s = { n: 0, a: 0, b: 0, e: 0, t: 0, av: 0, bv: 0, ev: 0, tv: 0, dm: 0, dv: 0 };
  for (const { i, margen, total, prob } of examen) {
    const c = CIERRE[G[i].id]; if (!c || !filtro(G[i])) continue;
    const gana = y[i] > 0 ? 1 : 0; s.n++; s.a += (prob > .5) === !!gana; s.b += (prob - gana) ** 2; s.e += Math.abs(margen - y[i]); s.t += Math.abs(total - yT[i]); s.av += (c[2] > .5) === !!gana; s.bv += (c[2] - gana) ** 2; s.ev += Math.abs(c[0] - y[i]); s.tv += Math.abs(c[1] - yT[i]); s.dm += margen - y[i]; s.dv += c[0] - y[i];
  }
  const p = (x, d = 2) => (x / s.n).toFixed(d);
  console.log(`${nombre.padEnd(14)} n ${String(s.n).padStart(5)} | modelo: acierto ${(100 * s.a / s.n).toFixed(2)} Brier ${p(s.b, 4)} margen ${p(s.e, 3)} total ${p(s.t, 3)} sesgo ${p(s.dm)} | cierre: ${(100 * s.av / s.n).toFixed(2)} ${p(s.bv, 4)} ${p(s.ev, 3)} ${p(s.tv, 3)} sesgo ${p(s.dv)}`);
  return { partidos: s.n, modelo: { aciertos: s.a, brier: +p(s.b, 4), margen: +p(s.e), total: +p(s.t) }, cierre: { aciertos: s.av, brier: +p(s.bv, 4), margen: +p(s.ev), total: +p(s.tv) } };
}
resumen('regular', (g) => g.tipo === 'regular'); resumen('eliminatorias', (g) => g.tipo !== 'regular');
const porTemporada = Object.fromEntries(Array.from({ length: 10 }, (_, k) => [temporada(2017 + k), resumen(temporada(2017 + k), (g) => g.fin === 2017 + k)]));
/** ¿Se cumple lo que dice? Favoritos agrupados de cinco en cinco puntos: [probabilidad media, veces que ganan, partidos]. */
const grupos = new Map();
for (const { i, prob } of examen) { const p = Math.max(prob, 1 - prob), k = Math.min(18, Math.floor(p * 20)), t = grupos.get(k) ?? grupos.set(k, [0, 0, 0]).get(k); t[0] += p; t[1] += (prob > .5) === (y[i] > 0); t[2]++; }
const calibracion = [...grupos].sort((a, b) => a[0] - b[0]).map(([, [p, g, n]]) => [+(p / n).toFixed(4), +(g / n).toFixed(4), n]);
/** Qué habría pasado apostando siempre contra la línea de cierre con este modelo. Para no perder hace falta acertar el 52,4 %. */
const apuestas = { handicap: [0, 0], total: [0, 0] };
for (const { i, margen, total } of examen) {
  const c = CIERRE[G[i].id]; if (!c) continue;
  if (y[i] !== c[0] && margen !== c[0]) { apuestas.handicap[1]++; apuestas.handicap[0] += (margen > c[0]) === (y[i] > c[0]); }
  if (yT[i] !== c[1] && total !== c[1]) { apuestas.total[1]++; apuestas.total[0] += (total > c[1]) === (yT[i] > c[1]); }
}
console.log('calibración', calibracion.map(([p, g, n]) => `${(100 * p).toFixed(0)}→${(100 * g).toFixed(0)} (${n})`).join('  ')); console.log('contra la línea', apuestas, Object.values(apuestas).map(([a, n]) => `${(100 * a / n).toFixed(1)} %`).join(' y '));
const total10 = resumen('todo', () => true), localGana = examen.filter(({ i }) => y[i] > 0).length;
export { G, F, sin, edad, examen, CIERRE, y, yT, aprender, aprenderMinutos, conSesgo, resumen, lineal, porTemporada, minutosExamen };

if (guardar) {
  const minutos = aprenderMinutos(sin, ULTIMA), { F: todos, motor } = recorrer(G, edad, minutos), tr = G.flatMap((g, i) => (g.fin >= DESDE ? [i] : [])), A = aprender(todos, tr), { b } = conSesgo(tr.slice(-2500), A);
  const { X, XT, ...final } = A;
  writeFileSync(new URL('scripts/nba/lib/pesos-partidos.json', RAIZ), JSON.stringify({ aprendido: `${temporada(DESDE)} a ${temporada(ULTIMA)}`, partidos: tr.length, minutos, ...final, sesgo: { ritmo: [SESGO, SESGO_TOTAL], inicial: b.map(redondo) }, examen: { partidos: examen.length, localGana, total: total10, temporadas: porTemporada, calibracion, apuestas } }, null, 1));
  mkdirSync(new URL('datos/prediccion/', RAIZ), { recursive: true });
  const e = motor.guardar(G.at(-1).dia); writeFileSync(new URL(`datos/prediccion/estado-${temporada(ULTIMA)}.json`, RAIZ), JSON.stringify({ hasta: new Date(G.at(-1).dia * 864e5).toISOString().slice(0, 10), ...e }));
  console.log('guardado:', tr.length, 'partidos,', e.jugadores.length, 'jugadores; desvíos', A.margen.desvio, A.total.desvio, 'sesgo', b);
}
