/**
 * Simulador de temporadas. Juega miles de veces lo que queda: calendario, desempates, play-in, eliminatorias y sorteo.
 *
 * Lo usan el robot (para publicar las probabilidades) y la web (para jugar una temporada suelta o probar un traspaso),
 * así que no depende de nada de Node ni del navegador.
 *
 * La incertidumbre tiene dos partes, medidas con pronósticos hechos a meses vista en 14 temporadas pasadas
 * (prediccion/temporada):
 *   - la del partido: la misma que en el pronóstico de un día cualquiera;
 *   - la del equipo: nadie sabe exactamente lo bueno que es hoy ni cuánto cambiará por lesiones, traspasos o
 *     evolución. En cada simulación, cada equipo recibe un desvío propio que se va moviendo con el paso de los días.
 */

/** Varianza (puntos²) del desvío de un equipo: la de hoy y la que se añade cada día. */
export const DERIVA = { hoy: 5.2, dia: .085 };
/** En temporada regular, cuánto se acercan a la media las diferencias entre equipos por cada día que falta. */
export const RECORTE = .0012;
export const recorte = (dias) => Math.max(.6, 1 - RECORTE * Math.max(0, dias));
/**
 * En eliminatorias pasa lo contrario: las rotaciones se acortan y la calidad pesa más. Es el valor que mejor explica
 * hasta dónde llegó cada equipo en 14 temporadas, visto desde siete momentos de cada una.
 */
export const PLAYOFFS = 1.15;
export const varianza = (dias) => DERIVA.hoy + DERIVA.dia * Math.max(0, dias);
const BLOQUE = 10; // días que dura cada tramo del desvío

/** Azar repetible: con la misma semilla salen siempre las mismas temporadas, y así las cifras solo cambian si cambian los datos. */
export function azar(semilla) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Valor de la campana de Gauss que deja por debajo una proporción p (Acklam). */
function cuantil(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > .97575) return -cuantil(1 - p);
  const q = p - .5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
const TABLA = 16384, NORMAL = Float64Array.from({ length: TABLA }, (_, i) => cuantil((i + .5) / TABLA));

/** Orden de los partidos en casa del mejor clasificado en una serie a siete. */
const EN_CASA = [1, 1, 0, 0, 1, 0, 1];
/** Cruces de primera ronda por puesto (0 = primero), en el orden del cuadro. */
const CUADRO = [[0, 7], [3, 4], [2, 5], [1, 6]];

/**
 * Prepara una temporada para simularla.
 * `equipos`: [{conf: 0|1, div}], `actual`: balance hasta hoy, `quedan`: [[local, visitante, margen esperado, días que faltan]],
 * `fuerza`: puntos de ventaja de cada equipo sobre uno medio, en campo neutral y en eliminatorias, tal como se ve hoy, `cancha`: ventaja del
 * local en eliminatorias (puede ser una lista por equipo), `dias`: cuándo empiezan el play-in y cada ronda, `desvio`: el del partido,
 * `real`: victorias ya conseguidas en el play-in y en las series, `oficial`: puestos de cada conferencia según la NBA.
 */
export function preparar({ equipos, actual, quedan, fuerza, cancha, dias, desvio, playin = true, sorteo = null, real = null, oficial = null }) {
  const N = equipos.length, conf = Uint8Array.from(equipos, (e) => e.conf), div = Uint8Array.from(equipos, (e) => e.div), n = quedan.length, tramo = (d) => Math.floor(Math.max(0, d) / BLOQUE);
  const L = new Uint8Array(n), V = new Uint8Array(n), M = new Float64Array(n), T = new Uint8Array(n);
  quedan.forEach(([l, v, m, d], i) => { L[i] = l; V[i] = v; M[i] = m; T[i] = tramo(d); });
  const rondas = [dias.playin, ...dias.rondas].map(tramo), tramos = Math.max(...rondas, ...T, 0) + 1, casa = Array.isArray(cancha) ? Float64Array.from(cancha) : new Float64Array(N).fill(cancha);
  const E = {
    N, conf, div, n, L, V, M, T, tramos, yaPlayin: real && Uint8Array.from(real.playin.flat()), yaSeries: real && Uint8Array.from(real.series.flat()), fijos: null, rondas, casa, fuerza: Float64Array.from(fuerza, (x) => x * PLAYOFFS), playin, sorteo, desvio: Math.sqrt(desvio * desvio - 2 * DERIVA.hoy),
    g0: Float64Array.from(actual.ganados), p0: Float64Array.from(actual.perdidos), h0: Float64Array.from(actual.entre.flat()), c0: Float64Array.from(actual.conf), d0: Float64Array.from(actual.div), dif0: Float64Array.from(actual.dif),
    mismaConf: Uint8Array.from({ length: n }, (_, i) => (conf[L[i]] === conf[V[i]] ? 1 : 0)), mismaDiv: Uint8Array.from({ length: n }, (_, i) => (div[L[i]] === div[V[i]] ? 1 : 0)),
    // Partidos que habrá jugado cada uno al final, para los porcentajes de los desempates.
    s: { g: new Float64Array(N), p: new Float64Array(N), h: new Float64Array(N * N), c: new Float64Array(N), d: new Float64Array(N), dif: new Float64Array(N), z: new Float64Array(N * tramos), lider: new Uint8Array(N) },
  };
  if (!n) E.fijos = puestosFinales(E, real, oficial);
  return E;
}

/** Acabada la temporada regular, el orden que cuadra con los cruces que ya se han jugado: el oficial o el de los desempates de aquí. */
function puestosFinales(E, real, oficial) {
  const { s } = E; s.g.set(E.g0); s.p.set(E.p0); s.h.set(E.h0); s.c.set(E.c0); s.d.set(E.d0); s.dif.set(E.dif0);
  const propios = clasificar(E).puestos, primeros = (real?.pares ?? []).filter(([tipo]) => tipo !== 'playoffs').slice(0, 4), vale = (o) => o?.every((l) => l.length === 15) && primeros.every(([, a, b]) => o.some((l) => { const x = [l.indexOf(a), l.indexOf(b)].sort((p, q) => p - q).join(); return x === '6,7' || x === '8,9'; }));
  const elegido = [oficial, propios].find(vale); if (!elegido) throw new Error('Los puestos finales no cuadran con los cruces del play-in');
  return elegido;
}

/**
 * Ordena un grupo de equipos empatados según las reglas de la NBA. Entre dos: partidos entre ellos, campeón de división,
 * balance en la división si comparten, balance en la conferencia y diferencia de puntos. Entre más de dos, el campeón de
 * división va por delante de los enfrentamientos. Cuando un criterio separa a alguien, el resto vuelve a empezar.
 */
function desempatar(E, grupo, conLider = true) {
  if (grupo.length === 1) return grupo;
  const { s, N, div } = E, entre = (t) => { let g = 0, p = 0; for (const u of grupo) if (u !== t) { g += s.h[t * N + u]; p += s.h[u * N + t]; } return g + p ? g / (g + p) : .5; };
  const lider = conLider ? (t) => s.lider[t] : () => 0, suDiv = grupo.every((t) => div[t] === div[grupo[0]]) ? (t) => s.d[t] : () => 0;
  for (const criterio of [...(grupo.length === 2 ? [entre, lider] : [lider, entre]), suDiv, (t) => s.c[t], (t) => s.dif[t]]) {
    const v = grupo.map(criterio), max = Math.max(...v); if (v.every((x) => x === max)) continue;
    const niveles = [...new Set(v)].sort((a, b) => b - a);
    return niveles.flatMap((x) => desempatar(E, grupo.filter((_, i) => v[i] === x), conLider));
  }
  return grupo;
}
/** De mejor a peor, con los desempates. */
export function ordenar(E, lista, conLider = true) {
  const { s } = E, pct = (t) => s.g[t] / (s.g[t] + s.p[t] || 1), l = [...lista].sort((a, b) => pct(b) - pct(a)), out = [];
  for (let i = 0; i < l.length;) { let j = i + 1; while (j < l.length && Math.abs(pct(l[j]) - pct(l[i])) < 1e-9) j++; out.push(...(j - i > 1 ? desempatar(E, l.slice(i, j), conLider) : [l[i]])); i = j; }
  return out;
}

/** Un partido de play-in, si no se ha jugado ya. */
const unico = (E, casa, fuera, r) => (E.yaPlayin && (E.yaPlayin[casa * E.N + fuera] || E.yaPlayin[fuera * E.N + casa]) ? E.yaPlayin[casa * E.N + fuera] > 0 : gana(E, casa, fuera, 0, r));
/** Un partido de eliminatorias: ¿gana el de casa? */
const gana = (E, casa, fuera, ronda, r) => E.fuerza[casa] - E.fuerza[fuera] + E.casa[casa] + E.s.z[casa * E.tramos + E.rondas[ronda]] - E.s.z[fuera * E.tramos + E.rondas[ronda]] + E.desvio * NORMAL[(r() * TABLA) | 0] > 0;
/** Serie al mejor de siete. `a` tiene la ventaja de campo. Devuelve [ganador, partidos ganados por el perdedor]. */
function serie(E, a, b, ronda, r) {
  let x = E.yaSeries ? E.yaSeries[a * E.N + b] : 0, y = E.yaSeries ? E.yaSeries[b * E.N + a] : 0;
  for (let k = x + y; x < 4 && y < 4; k++) if (EN_CASA[k] ? gana(E, a, b, ronda, r) : !gana(E, b, a, ronda, r)) x++; else y++;
  return x === 4 ? [a, y] : [b, x];
}

/** Juega una temporada entera. Deja el balance en `E.s` y devuelve clasificación, play-in, cuadro y campeón. */
export function jugar(E, r) {
  const { N, s, n, L, V, M, T, tramos, desvio } = E, paso = Math.sqrt(DERIVA.dia * BLOQUE), inicio = Math.sqrt(DERIVA.hoy);
  for (let t = 0; t < N; t++) { let z = inicio * NORMAL[(r() * TABLA) | 0]; const b = t * tramos; for (let k = 0; k < tramos; k++) { s.z[b + k] = z; z += paso * NORMAL[(r() * TABLA) | 0]; } }
  s.g.set(E.g0); s.p.set(E.p0); s.h.set(E.h0); s.c.set(E.c0); s.d.set(E.d0); s.dif.set(E.dif0);
  for (let i = 0; i < n; i++) {
    const l = L[i], v = V[i], m = M[i] + s.z[l * tramos + T[i]] - s.z[v * tramos + T[i]] + desvio * NORMAL[(r() * TABLA) | 0], a = m > 0 ? l : v, b = m > 0 ? v : l;
    s.g[a]++; s.p[b]++; s.h[a * N + b]++; s.dif[l] += m; s.dif[v] -= m;
    // Todos los de una conferencia juegan los mismos partidos dentro de ella: basta con la diferencia entre ganados y perdidos.
    if (E.mismaConf[i]) { s.c[a]++; s.c[b]--; if (E.mismaDiv[i]) { s.d[a]++; s.d[b]--; } }
  }
  const { puestos: calculados } = clasificar(E), puestos = E.fijos ?? calculados, playin = [], cuadro = [];
  const cabezas = puestos.map((o) => {
    if (!E.playin) return o.slice(0, 8);
    const [siete, ocho, nueve, diez] = [o[6], o[7], o[8], o[9]], a = unico(E, siete, ocho, r) ? siete : ocho, cae = a === siete ? ocho : siete, b = unico(E, nueve, diez, r) ? nueve : diez, c = unico(E, cae, b, r) ? cae : b;
    playin.push({ siete: a, cae, nueve: b, ocho: c }); return [...o.slice(0, 6), a, c];
  });
  const finalistas = cabezas.map((q) => {
    let vivos = CUADRO.map(([x, y]) => [x, y]); const rondas = [];
    for (let ronda = 1; ronda <= 3; ronda++) {
      const partidos = vivos.map(([x, y]) => { const [mejor, peor] = x < y ? [x, y] : [y, x], [w, d] = serie(E, q[mejor], q[peor], ronda, r); return { a: q[mejor], b: q[peor], gana: w, perdidos: d, puesto: w === q[mejor] ? mejor : peor }; });
      rondas.push(partidos); if (ronda < 3) vivos = Array.from({ length: partidos.length / 2 }, (_, i) => [partidos[2 * i].puesto, partidos[2 * i + 1].puesto]);
    }
    cuadro.push(rondas); return rondas[2][0].gana;
  });
  const [a, b] = ordenar(E, finalistas, false), [campeon, d] = serie(E, a, b, 4, r);
  return { puestos, playin, cuadro, final: { a, b, gana: campeon, perdidos: d }, campeon };
}
/** Clasificación de cada conferencia con el balance que haya en `E.s`. */
export function clasificar(E) {
  const { s, N, div, conf } = E; s.lider.fill(0);
  const divisiones = new Map(); for (let t = 0; t < N; t++) (divisiones.get(div[t]) ?? divisiones.set(div[t], []).get(div[t])).push(t);
  const lideres = [...divisiones.values()].map((l) => ordenar(E, l, false)[0]); for (const t of lideres) s.lider[t] = 1;
  return { lideres, puestos: [0, 1].map((c) => ordenar(E, [...Array(N).keys()].filter((t) => conf[t] === c))) };
}

/**
 * Sorteo «3-2-1» del draft, bola a bola (las reglas, en src/lib/draftLottery.ts). `limites`: equipos que no pueden elegir
 * primeros o entre los cinco primeros. Devuelve los 16 primeros puestos en orden.
 */
export function sortear(E, { puestos, playin }, { sinPrimero = [], sinCinco = [] } = {}, r) {
  const { s } = E, pct = (t) => s.g[t] / (s.g[t] + s.p[t]), peor = (a, b) => pct(a) - pct(b) || s.dif[a] - s.dif[b], fuera = puestos.flatMap((o) => o.slice(10)).sort(peor), medio = puestos.flatMap((o) => o.slice(8, 10)).sort(peor);
  let quedan = [...fuera.map((t, i) => [t, i < 3 ? 2 : 3, i < 3]), ...medio.map((t) => [t, 2, false]), ...playin.map((p) => [p.cae, 1, false])];
  const total = quedan.length, orden = Array(total).fill(-1), primero = (t) => (sinCinco.includes(t) ? 5 : sinPrimero.includes(t) ? 1 : 0);
  for (let hueco = 0; hueco < total; hueco++) while (orden[hueco] === -1) {
    const pendientes = quedan.filter((x) => x[2]); let x = pendientes.length && 12 - hueco <= pendientes.length ? pendientes[0] : null; // los tres peores, nunca más tarde del 12
    if (!x) { let k = r() * quedan.reduce((t, y) => t + y[1], 0); x = quedan.find((y) => (k -= y[1]) < 0) ?? quedan.at(-1); }
    quedan = quedan.filter((y) => y !== x); let i = Math.max(hueco, primero(x[0])); while (orden[i] !== -1) i++; orden[i] = x[0];
  }
  return orden;
}

/** Simula `veces` temporadas y cuenta qué pasa con cada equipo. */
export function simular(E, { veces = 20000, semilla = 1 } = {}) {
  const { N, s } = E, r = azar(semilla), cero = () => new Float64Array(N), max = Math.max(...Array.from(E.g0, (g, t) => g + E.p0[t])) + 83;
  const o = { veces, victorias: cero(), histograma: Array.from({ length: N }, () => new Uint32Array(max)), puestos: Array.from({ length: N }, () => new Uint32Array(15)), directo: cero(), playin: cero(), playoffs: cero(), segunda: cero(), finalConf: cero(), final: cero(), titulo: cero(), mejor: cero(), division: cero(), primero: cero(), cinco: cero(), eleccion: cero() };
  for (let k = 0; k < veces; k++) {
    const x = jugar(E, r), mejores = x.puestos.map((l) => l[0]), [a, b] = mejores.map((t) => s.g[t] / (s.g[t] + s.p[t])); o.mejor[a === b ? ordenar(E, mejores, false)[0] : a > b ? mejores[0] : mejores[1]]++;
    for (let t = 0; t < N; t++) { o.victorias[t] += s.g[t]; o.histograma[t][s.g[t]]++; if (s.lider[t]) o.division[t]++; }
    x.puestos.forEach((l, c) => { l.forEach((t, i) => { o.puestos[t][i]++; if (E.playin ? i < 6 : i < 8) o.directo[t]++; if (E.playin && i >= 6 && i < 10) o.playin[t]++; }); for (const p of x.cuadro[c][0]) { o.playoffs[p.a]++; o.playoffs[p.b]++; o.segunda[p.gana]++; } for (const p of x.cuadro[c][1]) o.finalConf[p.gana]++; o.final[x.cuadro[c][2][0].gana]++; });
    o.titulo[x.campeon]++;
    if (E.sorteo) sortear(E, x, E.sorteo, r).forEach((t, i) => { if (i === 0) o.primero[t]++; if (i < 5) o.cinco[t]++; o.eleccion[t] += i + 1; });
  }
  return o;
}
