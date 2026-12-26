// Aprende a pasar de lo que un jugador hace por minuto a sus estadísticas en un partido concreto, y lo examina.
//
//   node prediccion/jugadores/aprender.mjs            examen: cada temporada desde 2016-17 se pronostica solo con las anteriores
//   node prediccion/jugadores/aprender.mjs --guardar  además escribe scripts/nba/lib/pesos-jugadores.json
//
// Se compara con la media de la temporada, con los diez últimos partidos y, en la temporada en curso, con las líneas de
// DraftKings que quedaron fijas antes de empezar el partido (prediccion/jugadores/lineas.mjs). El modelo no aprende de ellas.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PUBLICO, TRABAJO, leer, leerLineas } from '../../scripts/nba/lib/almacen.mjs';
import { cargar } from '../../scripts/nba/lib/identidades.mjs';
import { crearIndividuales, hecho, INDIVIDUALES, puntosPrevistos, repartirPuntos, variablesIndividuales } from '../../scripts/nba/lib/individuales.mjs';
import { crearMotor, desdeActa, disponibles, pronostico } from '../../scripts/nba/lib/prediccion.mjs';
import { alMenos, rango, reparto } from '../../scripts/nba/lib/reparto.mjs';
import { desdeColumnas } from '../../scripts/nba/lib/valorar.mjs';
import { edades, partidos, temporada } from '../partidos/historia.mjs';

const RAIZ = new URL('../../', import.meta.url), guardar = process.argv.includes('--guardar'), pesos = JSON.parse(readFileSync(new URL('scripts/nba/lib/pesos-partidos.json', RAIZ), 'utf8'));
const PRIMERA = 2005, DESDE = 2012, EXAMEN = 2017, ULTIMA = 2026, K = INDIVIDUALES.length, V = 7, MINIMO = 8;
const G = partidos(PRIMERA, ULTIMA), edad = edades(PRIMERA, ULTIMA), NUEVA = ULTIMA + 1, T = temporada(NUEVA), ids = cargar(), idWeb = (e) => ids.get(e) ?? `e${e}`;
if (existsSync(path.join(TRABAJO, T, 'actas.jsonl'))) { // la temporada en curso, que el modelo no ha visto
  const cal = desdeColumnas(leer(path.join(PUBLICO, T, 'calendario.json'))), neutral = new Map(cal.map((p) => [p.id, p.neutral]));
  edad.set(NUEVA, new Map(Object.values(leer(path.join(PUBLICO, T, 'plantillas.json')).equipos).flatMap((e) => e.jugadores).map((j) => [j.id, j.edad])));
  G.push(...leerLineas(path.join(TRABAJO, T, 'actas.jsonl')).map((a) => desdeActa(a, NUEVA, { neutral: neutral.get(a.id), id: idWeb })).sort((a, b) => a.dia - b.dia || a.id.localeCompare(b.id)));
}

// ── 1. Lo que se sabía de cada jugador antes de cada partido y lo que hizo ──
console.time('recorrido');
const motor = crearMotor(), ind = crearIndividuales(), marcha = new Map(), filas = [], sumas = new Map();
for (const g of G) {
  const f = motor.previa(g, disponibles(g), (id) => edad.get(g.fin)?.get(id)), q = pronostico(f, pesos), p = ind.previa(f, g, motor.liga), jugo = new Map(g.j.filter((x) => x[3] > 0).map((x) => [x[0], x]));
  if (g.fin >= DESDE) {
    const puntos = puntosPrevistos(q), S = sumas.get(g.fin) ?? sumas.set(g.fin, Array.from({ length: K }, () => ({ A: Array.from({ length: V }, () => new Float64Array(V)), b: new Float64Array(V) }))).get(g.fin);
    p.lados.forEach((l, z) => {
      const pts = repartirPuntos(f.min[z], l.map((x) => x.base[0]), puntos[z]);
      l.forEach((x, i) => {
        const min = f.min[z][i], r = jugo.get(x.id), y = r ? hecho(r) : null; if (min <= MINIMO) return;
        const v = INDIVIDUALES.map((_, k) => (k ? variablesIndividuales(p, x, k, puntos[z]).map((c) => c * min) : null));
        for (let k = 1; k < K; k++) { const { A, b } = S[k]; for (let a = 0; a < V; a++) { b[a] += v[k][a] * (y?.[k] ?? 0); for (let c = 0; c < V; c++) A[a][c] += v[k][a] * v[k][c]; } }
        const m = marcha.get(x.id), en = m?.fin === g.fin ? m : null; if (!y) return;
        filas.push({ fin: g.fin, g: g.id, id: x.id, regular: g.tipo === 'regular', min, real: r[3], y, v, pts: pts[i], n: en?.n ?? 0, media: en ? en.s.map((t) => t / en.n) : null, mediaMin: en ? en.min / en.n : 0, diez: en ? y.map((_, k) => en.u.reduce((t, u) => t + u[k], 0) / en.u.length) : null });
      });
    });
  }
  ind.tras(g, f); motor.tras(g, f.q);
  for (const [id, x] of jugo) { let m = marcha.get(id); if (m?.fin !== g.fin) marcha.set(id, (m = { fin: g.fin, n: 0, min: 0, s: Array(K).fill(0), u: [] })); const h = hecho(x); m.n++; m.min += x[3]; h.forEach((c, k) => { m.s[k] += c; }); m.u.push(h); if (m.u.length > 10) m.u.shift(); }
}
console.timeEnd('recorrido');

// ── 2. Pesos: mínimos cuadrados sin término fijo ──
function resolver(A, b, lam = 50) {
  const M = A.map((r, i) => [...r.map((x, j) => x + (i === j ? lam : 0)), b[i]]), n = b.length;
  for (let i = 0; i < n; i++) { let m = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[m][i])) m = j; [M[i], M[m]] = [M[m], M[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= f * M[i][c]; } }
  return M.map((r, i) => r[n] / r[i]);
}
const redondo = (x, d = 4) => Number(x.toFixed(d)), pesosHasta = (hasta) => INDIVIDUALES.map((_, k) => { if (!k) return null; const A = Array.from({ length: V }, () => new Float64Array(V)), b = new Float64Array(V); for (const [fin, S] of sumas) if (fin < hasta) for (let i = 0; i < V; i++) { b[i] += S[k].b[i]; for (let j = 0; j < V; j++) A[i][j] += S[k].A[i][j]; } return resolver(A.map((r) => Array.from(r)), b).map((x) => redondo(x)); });
const porAno = new Map(); for (let t = EXAMEN; t <= NUEVA; t++) porAno.set(t, pesosHasta(t));
for (const f of filas) { const w = porAno.get(Math.max(f.fin, EXAMEN)); f.p = f.v.map((v, k) => (k ? Math.max(.001, v.reduce((t, c, i) => t + c * w[k][i], 0)) : f.pts)); }

// ── 3. Anchura: cuánto se separa el resultado de lo previsto ──
const anchura = (l) => INDIVIDUALES.map((_, k) => { let aa = 0, ab = 0, bb = 0, ya = 0, yb = 0; for (const f of l) { const m = f.p[k], e = (f.y[k] - m) ** 2, w = 1 / Math.max(m, .2) ** 2, x = m, z = m * m; aa += w * x * x; ab += w * x * z; bb += w * z * z; ya += w * x * e; yb += w * z * e; } const d = aa * bb - ab * ab; return [redondo((ya * bb - yb * ab) / d), redondo((yb * aa - ya * ab) / d)]; });
const habituales = filas.filter((f) => f.min > 14 && f.fin >= EXAMEN), CORTE = 2022, prueba = anchura(habituales.filter((f) => f.fin < CORTE)), final = anchura(habituales.filter((f) => f.fin <= ULTIMA));

// ── 4. Examen ──
const media = (l, f) => l.reduce((t, x) => t + f(x), 0) / l.length, error = (l, k, f) => redondo(media(l, (x) => Math.abs(f(x) - x.y[k])), 3);
/** Titulares y suplentes importantes: 20 minutos de media y diez partidos jugados. */
const serios = filas.filter((f) => f.fin >= EXAMEN && f.regular && f.n >= 10 && f.mediaMin >= 20), frente = (l) => ({ actuaciones: l.length, errores: Object.fromEntries(INDIVIDUALES.map((s, k) => [s, { modelo: error(l, k, (x) => x.p[k]), media: error(l, k, (x) => x.media[k]), diez: error(l, k, (x) => x.diez[k]) }])) });
const historia = { desde: temporada(EXAMEN), hasta: temporada(ULTIMA), ...frente(serios.filter((f) => f.fin <= ULTIMA)) }, nueva = serios.some((f) => f.fin === NUEVA) ? { temporada: T, ...frente(serios.filter((f) => f.fin === NUEVA)) } : null;
console.table(Object.fromEntries(Object.entries(historia.errores).map(([s, e]) => [s, { ...e, 'mejora %': redondo(100 * (1 - e.modelo / e.media), 1), 'nueva: modelo': nueva?.errores[s].modelo, 'nueva: media': nueva?.errores[s].media }])));

/** ¿Se cumplen los porcentajes? «Al menos 20 puntos», «al menos 8 rebotes»... agrupados de diez en diez. */
const METAS = { pts: [10, 15, 20, 25, 30], reb: [5, 8, 10, 12], ast: [4, 6, 8, 10], tpm: [1, 2, 3, 4], stl: [1, 2], blk: [1, 2] }, grupos = Array.from({ length: 10 }, () => [0, 0, 0]), dentro = Object.fromEntries(INDIVIDUALES.map((s) => [s, [0, 0]]));
for (const f of habituales) if (f.fin >= CORTE) INDIVIDUALES.forEach((s, k) => { const d = reparto(f.p[k], prueba[k]), [a, b] = rango(d); dentro[s][0] += f.y[k] >= a && f.y[k] <= b; dentro[s][1]++; for (const n of METAS[s] ?? []) { const p = alMenos(d, n), t = grupos[Math.min(9, Math.floor(p * 10))]; t[0] += p; t[1] += f.y[k] >= n; t[2]++; } });
const calibracion = grupos.map(([p, g, n]) => [redondo(p / n), redondo(g / n), n]); console.log('dicho → pasó', calibracion.map(([p, g, n]) => `${(100 * p).toFixed(0)}→${(100 * g).toFixed(0)} (${n})`).join('  ')); console.log('dentro del rango', Object.entries(dentro).map(([s, [a, n]]) => `${s} ${(100 * a / n).toFixed(1)} %`).join(' · '));

// Frente a la casa, solo con las líneas que ya no cambiaron después de empezar el partido.
let desacuerdo = null; const DISTANCIA = .05, casa = {}, LINEAS = new URL('prediccion/datos/lineas-jugadores.jsonl', RAIZ);
if (existsSync(LINEAS)) {
  const por = new Map(filas.filter((f) => f.fin === NUEVA).map((f) => [`${f.g}|${f.id}`, f])), l = Object.fromEntries(INDIVIDUALES.map((s) => [s, []])); let usados = new Set();
  for (const p of leerLineas(new URL(LINEAS))) for (const [a, s, linea, prob, , cuando] of p.l) { const f = por.get(`${p.id}|${idWeb(a)}`); if (f && Date.parse(cuando) <= Date.parse(p.inicio)) { l[s].push({ f, linea, prob }); usados.add(p.id); } }
  INDIVIDUALES.forEach((s, k) => {
    const x = l[s]; if (x.length < 100) return; const mia = (o) => alMenos(reparto(o.f.p[k], final[k]), Math.floor(o.linea) + 1), si = (o) => (o.f.y[k] > o.linea ? 1 : 0);
    casa[s] = { lineas: x.length, error: redondo(media(x, (o) => Math.abs(o.f.p[k] - o.f.y[k])), 3), errorCasa: redondo(media(x, (o) => Math.abs(o.linea - o.f.y[k])), 3), errorMedia: redondo(media(x.filter((o) => o.f.media), (o) => Math.abs(o.f.media[k] - o.f.y[k])), 3), brier: redondo(media(x, (o) => (mia(o) - si(o)) ** 2)), brierCasa: redondo(media(x, (o) => (o.prob - si(o)) ** 2)), aciertos: x.filter((o) => (mia(o) > .5) === !!si(o)).length, aciertosCasa: x.filter((o) => (o.prob > .5) === !!si(o)).length };
  });
  console.table(casa); console.log(usados.size, 'partidos con líneas válidas');
  // ¿Quién acierta cuando no estamos de acuerdo? Líneas en las que las dos probabilidades se separan cinco puntos o más.
  const lejos = INDIVIDUALES.flatMap((s, k) => l[s].map((o) => { const mia = alMenos(reparto(o.f.p[k], final[k]), Math.floor(o.linea) + 1), mas = mia > o.prob; return { d: Math.abs(mia - o.prob), nuestra: mas ? mia : 1 - mia, casa: mas ? o.prob : 1 - o.prob, paso: mas === o.f.y[k] > o.linea ? 1 : 0 }; })).filter((x) => x.d >= DISTANCIA);
  if (lejos.length >= 100) desacuerdo = { desde: DISTANCIA, lineas: lejos.length, paso: redondo(media(lejos, (x) => x.paso)), nuestra: redondo(media(lejos, (x) => x.nuestra)), casa: redondo(media(lejos, (x) => x.casa)) };
  console.log('cuando no estamos de acuerdo', desacuerdo);
}
const contexto = Object.fromEntries(INDIVIDUALES.map((s, k) => [s, k ? porAno.get(NUEVA)[k] : null])); console.log('contexto (escala, rival, propio, ritmo, puntos, eliminatorias, relevo)', contexto, 'anchura', Object.fromEntries(INDIVIDUALES.map((s, k) => [s, final[k]])));
if (guardar) {
  delete contexto.pts;
  writeFileSync(new URL('scripts/nba/lib/pesos-jugadores.json', RAIZ), JSON.stringify({ aprendido: `${temporada(DESDE)} a ${temporada(ULTIMA)}`, actuaciones: filas.filter((f) => f.fin <= ULTIMA).length, media: ind.media().map((x) => redondo(x, 2)), contexto, anchura: Object.fromEntries(INDIVIDUALES.map((s, k) => [s, final[k]])), examen: { historia, nueva: nueva && { ...nueva, hasta: new Date(G.at(-1).dia * 864e5).toISOString().slice(0, 10) }, calibracion, dentro: Object.fromEntries(Object.entries(dentro).map(([s, [a, n]]) => [s, redondo(a / n)])), casa, desacuerdo } }, null, 1));
  console.log('guardado');
}
