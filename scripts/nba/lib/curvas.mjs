/**
 * Curvas de desarrollo: qué cabe esperar de un jugador en las cinco temporadas siguientes. Lo usan la web, el robot y el examen.
 *
 * La idea: se buscan desde 1996-97 las temporadas de los jugadores que más se le parecían a su edad (nivel, papel, estilo y
 * trayectoria) y se mira cuánto cambiaron después. Cada uno es una carrera posible: al nivel de nuestro jugador se le suman los
 * cambios que tuvo el otro. La media de todas es la curva; lo que se separan, el rango; y cuántos dejaron de tener sitio en una
 * rotación, el riesgo. El examen está en prediccion/curvas/examinar.mjs.
 */
export const HORIZONTE = 5;
/** Cifras por partido. Por dentro van por 36 minutos y comparadas con la media de la liga de cada año, porque hoy se anota más y se tiran más triples. */
export const CIFRAS = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'tov'];
/**
 * Lo que se proyecta. `valor` son las victorias que da en una temporada de 82 partidos por encima de un jugador que cualquiera podría
 * fichar (VORP × 2,7, como en Basketball-Reference), contando con que puede no tener sitio en la liga.
 */
export const MEDIDAS = ['bpm', 'valor', 'mpg', ...CIFRAS, 'ts'];
const RELATIVAS = [...CIFRAS, 'ts'], SI_SIGUE = ['bpm', 'mpg', ...RELATIVAS];
/** Minutos en 82 partidos para tener sitio en una rotación, y para que una temporada sirva de punto de partida. */
export const ROTACION = 500, MINIMO = 300;

/** Cuánto cuentan las tres últimas temporadas en el nivel de hoy, y minutos de jugador corriente que se añaden para no fiarse de muestras cortas. */
const MEMORIA = [1, .55, .3], PRUDENCIA = { bpm: [700, -2], ts: [300, 1] }, NORMAL = [60, 1];
/** Lo mismo para los minutos que juega al año: haberse perdido una temporada también cuenta. */
const PRESENCIA = [1, .4, .2];
/** Cuánto pesa cada rasgo al buscar parecidos, ya dividido entre lo que varía entre jugadores. */
const RASGOS = { nivel: .95, minutos: .165, edad: 1.05, tiro: 13, ast: 1.15, reb: 1.1, tap: .6, rob: 1.05, anos: .19, tendencia: .55, pts: 4.4, muestra: 1.3 };
/** Con cuántos parecidos se hace la media, a qué distancia dejan de contar, a cuántos años de diferencia se busca y cuántos se guardan. */
const VECINOS = 60, CERCANIA = 1.2, EDADES = 4, GUARDADOS = 400;
/** Cuánto se abre el rango respecto a lo que se separan los parecidos, para que contenga de verdad a 8 de cada 10. */
const ANCHO = { bpm: [1.04, .03], ts: [1.04, .04], mpg: [.9, .03], tpm: [.95, .01], reb: [.97, .02], stl: [.97, .02], valor: [1, 0] }, ensanche = (m, h) => { const [a, b] = ANCHO[m] ?? [1, .025]; return a + b * h; };
/**
 * Correcciones aprendidas con las temporadas anteriores a 2015-16 y comprobadas en las siguientes (examinar.mjs --ajustar).
 * Seguir en una rotación: los parecidos son optimistas con quien juega poco. Ser All-Star alguna vez en cinco años: cuenta sobre todo la opción del mejor de ellos.
 */
const SIGUE = [.222, .933, .63, -.237, -.418], ALGUNA = [1.039, .254, 1.035];
const logit = (p, minimo) => { const q = Math.max(minimo, Math.min(.99, p)); return Math.log(q / (1 - q)); }, mezcla = (x, w) => 1 / (1 + Math.exp(-x.reduce((t, c, i) => t + c * w[i], 0)));
export const deSigue = (p, m82, h) => { const m = Math.log(Math.max(MINIMO, m82) / 1500), a = (h - 1) / 4; return [1, logit(p, .01), m, m * a, a]; }, deAlguna = (p, mejor) => [1, logit(p, .004), logit(mejor, .004)];

const clave = (id, fin) => `${id}|${fin}`, victorias = (bpm, m82) => 2.7 * (bpm + 2) * m82 / (48 * 82), entre = (x, a, b) => Math.max(a, Math.min(b, x));
/** Una temporada: nivel, minutos en 82 partidos y cifras por 36 minutos comparadas con la liga. `parte`: qué parte de una temporada entera se ha jugado. */
function ficha(f, medias, parte) {
  const m82 = f.minutos / parte, bpm = entre(f.bpm, -15, 18), o = { id: f.id, fin: f.fin, edad: f.edad, min: f.minutos, m82, mpg: f.minutos / f.partidos, bpm, valor: victorias(bpm, m82), estrella: f.estrella };
  for (const k of RELATIVAS) o[k] = f[k] / medias[k];
  return o;
}
/** Nivel de cada medida contando las tres últimas temporadas, y los rasgos con los que se buscan parecidos. */
function rasgos(r, antes, primera, desde) {
  const l = [r, ...antes], n = { mpg: r.mpg }, W = RASGOS, p = antes[0]; let a = 0, b = 0;
  for (const k of ['bpm', ...RELATIVAS]) { const [R, m] = PRUDENCIA[k] ?? NORMAL; let s = R * m, t = R; l.forEach((x, i) => { if (x) { s += MEMORIA[i] * x.min * x[k]; t += MEMORIA[i] * x.min; } }); n[k] = s / t; }
  l.forEach((x, i) => { if (x || primera < r.fin - i) { a += PRESENCIA[i] * (x?.m82 ?? 0); b += PRESENCIA[i]; } }); n.valor = victorias(n.bpm, a / b);
  const muestra = l.reduce((t, x, i) => t + (x ? MEMORIA[i] * x.m82 : 0), 0), tendencia = p ? entre((r.bpm - p.bpm) * Math.min(1, p.m82 / 1200) * Math.min(1, r.m82 / 1200), -6, 6) : 0, anos = primera === desde ? 6 : Math.min(8, r.fin - primera);
  r.nivel = n; r.v = Float64Array.of(W.nivel * n.bpm, W.minutos * r.mpg, W.edad * r.edad, W.tiro * entre(n.ts, .7, 1.3), W.ast * Math.min(4, n.ast), W.reb * Math.min(4, n.reb), W.tap * Math.min(6, n.blk), W.rob * Math.min(4, n.stl), W.anos * anos, W.tendencia * tendencia, W.pts * Math.min(2.5, n.pts), W.muestra * Math.log1p(muestra / 500));
  return r;
}

/** Prepara la historia (public/data/temporadas/curvas.json) para buscar en ella. */
export function prepararCurvas(h) {
  const filas = new Map(), primera = new Map(), desde = Math.min(...Object.keys(h.medias).map(Number));
  for (const x of h.filas) { const f = Object.fromEntries(h.columnas.map((c, i) => [c, x[i]])); filas.set(clave(f.id, f.fin), ficha(f, h.medias[f.fin], h.partes[f.fin] ?? 1)); primera.set(f.id, Math.min(primera.get(f.id) ?? 9999, f.fin)); }
  for (const r of filas.values()) rasgos(r, [1, 2].map((k) => filas.get(clave(r.id, r.fin - k))), primera.get(r.id), desde);
  const base = [...filas.values()].filter((r) => r.m82 >= MINIMO && r.edad !== null).sort((a, b) => a.edad - b.edad), N = base[0].v.length, V = new Float64Array(base.length * N); base.forEach((r, i) => V.set(r.v, i * N));
  return { filas, primera, desde, hasta: h.hasta, medias: h.medias, nombres: h.nombres, base, V };
}

/** Las temporadas que más se parecen a `r`, de más a menos, con su distancia. `conocido`: última temporada que se puede mirar. */
function parecidos({ base, V }, r, conocido) {
  const v = r.v, N = v.length, quien = [], lejos = [];
  for (const rango of [EDADES, 99]) { // los muy veteranos no tienen a casi nadie de su edad
    quien.length = lejos.length = 0;
    for (let i = 0; i < base.length; i++) { const x = base[i]; if (x.edad < r.edad - rango || x.fin >= conocido || x.id === r.id) continue; if (x.edad > r.edad + rango) break; let s = 0; for (let k = 0, j = i * N; k < N; k++, j++) s += (v[k] - V[j]) ** 2; quien.push(x); lejos.push(s); }
    if (quien.length >= GUARDADOS) break;
  }
  const corte = Float64Array.from(lejos).sort()[Math.min(quien.length, GUARDADOS) - 1], l = []; quien.forEach((x, i) => { if (lejos[i] <= corte) l.push({ x, d: Math.sqrt(lejos[i]) }); });
  return l.sort((a, b) => a.d - b.d);
}
/** Los que cuentan en la media de una temporada futura, con su peso: solo sirven si ya se sabe qué fue de ellos. */
export const cuentan = (cerca, hasta) => { const l = cerca.filter(({ x }) => x.fin <= hasta).slice(0, VECINOS), w = l.map(({ d }) => Math.exp(-d / CERCANIA)), t = w.reduce((a, b) => a + b, 0); return l.map(({ x }, i) => ({ x, k: w[i] / t })); };
/** La temporada `y` de un parecido, trasladada a nuestro jugador, en cifras de la liga de hoy. */
function posible(r, x, y, medias) {
  const con = (k) => Math.max(0, r.nivel[k] + y[k] - x.nivel[k]), mpg = Math.min(42, con('mpg')), o = { bpm: r.nivel.bpm + y.bpm - x.nivel.bpm, mpg, ts: con('ts') * medias.ts };
  for (const k of CIFRAS) o[k] = con(k) * medias[k] * mpg / 36;
  return o;
}
/** [media, límite bajo, límite alto] de una lista de [cifra, peso]: 8 de cada 10 quedan entre los dos límites. */
function resumen(l, ancho, suelo = -Infinity) {
  const s = [...l].sort((a, b) => a[0] - b[0]), t = s.reduce((a, x) => a + x[1], 0), m = s.reduce((a, x) => a + x[0] * x[1], 0) / t, corte = (q) => { let c = 0; for (const [v, w] of s) if ((c += w) >= q * t) return v; return s.at(-1)[0]; };
  return [m, Math.max(suelo, Math.min(m, m + ancho * (corte(.1) - m))), Math.max(m, m + ancho * (corte(.9) - m))];
}

/**
 * Proyección desde la temporada `r`. Para cada una de las cinco siguientes: la probabilidad de seguir en una rotación y la de ser
 * All-Star, y cada medida con su rango: [media, bajo, alto], o `null` si ninguno de los parecidos siguió. Todas suponen que sigue,
 * menos `valor`. `conocido` es la última temporada terminada (en el examen, la propia `r`); `medias`, la liga en la que se expresan.
 */
export function proyectar(e, r, { conocido = e.hasta, medias = e.medias[e.hasta] } = {}) {
  const cerca = parecidos(e, r, conocido), despues = (x, h) => e.filas.get(clave(x.id, x.fin + h)), anos = [], n = r.nivel;
  for (let h = 1; h <= HORIZONTE; h++) {
    const l = cuentan(cerca, conocido - h).map(({ x, k }) => ({ x, k, y: despues(x, h) })), sigue = l.filter(({ y }) => y?.m82 >= ROTACION), o = { h, sigue: mezcla(deSigue(sigue.reduce((a, x) => a + x.k, 0), r.m82, h), SIGUE), estrella: l.reduce((a, { k, y }) => a + (y?.estrella ? k : 0), 0) };
    const mundos = sigue.map(({ x, k, y }) => [posible(r, x, y, medias), k * Math.sqrt(Math.min(y.min, 2000))]);
    for (const m of SI_SIGUE) o[m] = mundos.length ? resumen(mundos.map(([w, k]) => [w[m], k]), ensanche(m, h), m === 'bpm' ? -Infinity : 0) : null;
    o.valor = resumen(l.map(({ x, k, y }) => [y ? y.valor + (n.valor - x.nivel.valor) / 2 : 0, k]), ensanche('valor', h));
    anos.push(o);
  }
  const ahora = { bpm: n.bpm, valor: n.valor, mpg: n.mpg, ts: n.ts * medias.ts, ...Object.fromEntries(CIFRAS.map((k) => [k, n[k] * medias[k] * n.mpg / 36])) };
  const mejor = Math.max(...anos.map((a) => a.estrella));
  return { ahora, anos, parecidos: cerca, alguna: Math.max(mejor, mezcla(deAlguna(llegan(e, cerca, conocido), mejor), ALGUNA)) };
}
/** Qué parte de los parecidos fue All-Star al menos una vez en los cinco años siguientes. */
export const llegan = (e, cerca, conocido) => cuentan(cerca, conocido - HORIZONTE).reduce((a, { x, k }) => a + (Array.from({ length: HORIZONTE }, (_, h) => e.filas.get(clave(x.id, x.fin + h + 1))).some((y) => y?.estrella) ? k : 0), 0);
/** Una carrera posible: se elige al azar a uno de los parecidos, los más cercanos con más frecuencia, y se le hacen vivir sus mismos cambios. */
export function vivir(e, r, cerca, azar, { conocido = e.hasta, medias = e.medias[e.hasta] } = {}) {
  const l = cuentan(cerca, conocido - HORIZONTE); let u = azar(), i = 0; while (i < l.length - 1 && (u -= l[i].k) > 0) i++;
  const { x } = l[i]; return { como: x, anos: Array.from({ length: HORIZONTE }, (_, h) => { const y = e.filas.get(clave(x.id, x.fin + h + 1)); return y?.m82 >= ROTACION ? { ...posible(r, x, y, medias), valor: y.valor + (r.nivel.valor - x.nivel.valor) / 2, estrella: !!y.estrella } : null; }) };
}

// ── De los archivos de temporada (jugadores.json) a las curvas ────────────────────
/** Medias de la liga: cifras por 36 minutos y porcentaje de tiro real. */
export function mediasDe(jugadores) {
  const t = { min: 0, fga: 0, fta: 0 }; for (const j of jugadores) { const s = sumas(j); for (const k of [...CIFRAS, 'fga', 'fta', 'min']) t[k] = (t[k] ?? 0) + s[k]; }
  return { ...Object.fromEntries(CIFRAS.map((k) => [k, 36 * t[k] / t.min])), ts: 100 * t.pts / (2 * (t.fga + .44 * t.fta)) };
}
const sumas = (j) => ({ ...j.totals, reb: j.totals.orb + j.totals.drb, min: j.stats.min });
/** Edad en años cumplidos el 1 de febrero de la temporada, como en las estadísticas de la NBA. */
const edadEn = (nacimiento, fin) => { const [a, m, d] = nacimiento.split('-').map(Number); return fin - a - (m > 2 || (m === 2 && d > 1) ? 1 : 0); };
/** Un jugador con las columnas de la historia. `null` si no hay datos para proyectarlo. */
export function filaDe(j, fin, medias) {
  if (!j.stats?.min || !Number.isFinite(j.adv.bpm)) return null; const s = sumas(j), edad = j.bio?.birthDate ? edadEn(j.bio.birthDate, fin) : j.age; if (!edad) return null;
  return { id: j.id, fin, edad, partidos: j.stats.gp, minutos: s.min, bpm: j.adv.bpm, ...Object.fromEntries(CIFRAS.map((k) => [k, 36 * s[k] / s.min])), ts: j.adv.ts ?? medias.ts, estrella: /(^|, )AS(,|$)/.test(j.awards ?? '') ? 1 : 0 };
}
/**
 * Proyección de un jugador de la temporada en curso. Si todavía no ha jugado lo suficiente se parte de la anterior, y si tampoco, no hay
 * proyección (`null`). `parte`: qué parte de los 82 partidos lleva jugada su equipo. En `anos` solo quedan las temporadas que están por empezar.
 */
export function proyeccionActual(e, j, { fin, medias, parte }) {
  const f = filaDe(j, fin, medias), primera = Math.min(e.primera.get(j.id) ?? fin, fin); let r = f && f.minutos / parte >= MINIMO ? rasgos(ficha(f, medias, parte), [1, 2].map((k) => e.filas.get(clave(j.id, fin - k))), primera, e.desde) : null;
  if (!r) { const antes = e.filas.get(clave(j.id, fin - 1)); if (!(antes?.m82 >= MINIMO) || antes.edad === null) return null; r = antes; }
  const p = proyectar(e, r, { medias }); return { ...p, r, anos: p.anos.filter((a) => r.fin + a.h > fin) };
}
