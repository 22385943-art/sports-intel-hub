// Con qué medias acabará cada jugador la temporada. Aprende y examina la fórmula de scripts/nba/lib/final.mjs.
//
//   node prediccion/jugadores/final.mjs            examen: cada temporada desde 2016-17 se proyecta solo con las anteriores
//   node prediccion/jugadores/final.mjs --guardar  además escribe scripts/nba/lib/pesos-final.json
//
// En cuatro momentos de cada temporada (15, 30, 45 y 60 partidos de su equipo) se toma lo que lleva cada jugador y lo que
// el modelo de partidos espera de él en el siguiente, y se compara con lo que hizo desde ahí hasta el final.
import { readFileSync, writeFileSync } from 'node:fs';
import { crearIndividuales, hecho, INDIVIDUALES, tasas } from '../../scripts/nba/lib/individuales.mjs';
import { crearMotor, disponibles, pronostico } from '../../scripts/nba/lib/prediccion.mjs';
import { esperado, pesosJugadores } from '../../scripts/nba/lib/pronosticos.mjs';
import { proyectarFinal, variables } from '../../scripts/nba/lib/final.mjs';
import { edades, partidos, temporada } from '../partidos/historia.mjs';

const RAIZ = new URL('../../', import.meta.url), pesos = JSON.parse(readFileSync(new URL('scripts/nba/lib/pesos-partidos.json', RAIZ), 'utf8'));
const PRIMERA = 2009, DESDE = 2012, EXAMEN = 2017, ULTIMA = 2026, MOMENTOS = [15, 30, 45, 60], K = INDIVIDUALES.length, r = (x, d = 4) => Number(x.toFixed(d));
const G = partidos(PRIMERA, ULTIMA), edad = edades(PRIMERA, ULTIMA), motor = crearMotor(), ind = crearIndividuales(pesosJugadores.media);
const van = new Map(), jugadores = new Map(), casos = [];
for (const g of G) {
  const f = motor.previa(g, disponibles(g), (id) => edad.get(g.fin)?.get(id)), q = pronostico(f, pesos);
  if (g.tipo === 'regular' && g.fin >= DESDE) {
    let dicho = null;
    for (const z of [0, 1]) {
      const eq = z ? g.L : g.V, c = `${g.fin} ${eq}`, n = van.get(c) ?? 0; van.set(c, n + 1);
      if (MOMENTOS.includes(n)) {
        dicho ??= esperado(f, tasas(ind.previa(f, g, motor.liga), q, pesosJugadores), q);
        const ahora = new Map(f.j[z].map((p, i) => [p.id, [f.min[z][i], ...dicho[z][i]]]));
        for (const [id, j] of jugadores) if (j.fin === g.fin && j.eq === eq && j.n >= 5) casos.push({ j, fin: g.fin, momento: n, equipo: eq, n: j.n, jugo: j.ult.filter((d) => g.dia - d <= 21).length, media: [j.min / j.n, ...j.s.map((x) => x / j.n)], modelo: ahora.get(id) ?? null, desde: n, hechos: { n: j.n, min: j.min, s: [...j.s] } });
      }
    }
    for (const x of g.j) if (x[3] > 0) { let j = jugadores.get(x[0]); if (j?.fin !== g.fin) jugadores.set(x[0], (j = { fin: g.fin, n: 0, min: 0, s: Array(K).fill(0), ult: [] })); j.eq = x[1] ? g.L : g.V; j.n++; j.min += x[3]; hecho(x).forEach((v, k) => { j.s[k] += v; }); j.ult.push(g.dia); if (j.ult.length > 12) j.ult.shift(); }
  }
  ind.tras(g, f); motor.tras(g, f.q);
}
const largo = (fin) => ({ 2012: 66, 2020: 67, 2021: 72 })[fin] ?? 82; // temporadas cortas
for (const c of casos) { const { j, hechos: h } = c; c.quedan = Math.max(0, largo(c.fin) - c.momento); c.resto = { n: j.n - h.n, min: j.min - h.min, s: j.s.map((x, k) => x - h.s[k]) }; delete c.j; }
const utiles = casos.filter((c) => c.quedan >= 10 && c.fin !== 2020 && c.media[0] >= 8); console.log(casos.length, 'casos;', utiles.length, 'útiles');

const resolver = (A, b) => { const M = A.map((f, i) => [...f, b[i]]), n = b.length; for (let i = 0; i < n; i++) { let m = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[m][i])) m = j; [M[i], M[m]] = [M[m], M[i]]; for (let j = 0; j < n; j++) if (j !== i) { const x = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= x * M[i][c]; } } return M.map((f, i) => f[n] / f[i]); };
const minimos = (X, y, w) => { const n = X[0].length, A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1e-6 : 0))), b = Array(n).fill(0); X.forEach((x, t) => { for (let i = 0; i < n; i++) { b[i] += w[t] * x[i] * y[t]; for (let j = 0; j < n; j++) A[i][j] += w[t] * x[i] * x[j]; } }); return resolver(A, b); };
const cuantil = (l, q) => { const o = [...l].sort((a, b) => a - b); return o[Math.floor(q * (o.length - 1))]; };
/** Aprende la fórmula con las temporadas dadas. */
function aprender(l) {
  const activos = l.filter((c) => c.modelo), base = { presencia: minimos(activos.map((c) => [1, c.n / c.momento, Math.min(1, c.jugo / 8), Math.min(36, c.media[0]) / 36]), activos.map((c) => Math.min(1, c.resto.n / c.quedan)), activos.map(() => 1)).map((x) => r(x)) };
  base.presenciaBaja = r(l.filter((c) => !c.modelo).reduce((t, c) => t + Math.min(1, c.resto.n / c.quedan), 0) / Math.max(1, l.filter((c) => !c.modelo).length));
  const h = activos.filter((c) => c.resto.n >= 10);
  // Peso de lo que dice el modelo y de la media que lleva, para los minutos y cada estadística por partido.
  base.mezcla = Array.from({ length: K + 1 }, (_, k) => minimos(h.map((c) => variables(c)[k]), h.map((c) => (k ? c.resto.s[k - 1] : c.resto.min) / c.resto.n), h.map((c) => c.resto.n / (c.media[k] + .3))).map((x) => r(x)));
  base.error = Array.from({ length: K + 1 }, () => [0, 0]);
  const p = h.map((c) => [c, proyectarFinal(c, base)]);
  for (let k = 0; k <= K; k++) { const e = p.map(([c, o]) => ((k ? c.hechos.s[k - 1] + c.resto.s[k - 1] : c.hechos.min + c.resto.min) / (c.n + c.resto.n) - o.media[k]) / (o.parte * Math.sqrt(o.media[k] + .3))); base.error[k] = [r(cuantil(e, .1)), r(cuantil(e, .9))]; }
  const pres = p.map(([c, o]) => c.resto.n / c.quedan - o.presencia); base.errorPresencia = [r(cuantil(activos.map((c) => Math.min(1, c.resto.n / c.quedan) - proyectarFinal(c, base).presencia), .1)), r(cuantil(pres, .9))];
  return base;
}
// ── Examen ──
const cuentas = {}, NOMBRES = ['min', ...INDIVIDUALES]; let puntosTotal = [0, 0, 0], parts = [0, 0, 0];
for (let t = EXAMEN; t <= ULTIMA; t++) {
  const w = aprender(utiles.filter((c) => c.fin < t));
  for (const c of utiles.filter((x) => x.fin === t)) {
    const o = proyectarFinal(c, w); if (c.media[0] >= 15) { const y = Math.min(c.quedan, c.resto.n); parts[0] += Math.abs(o.partidos - c.n - y); parts[1] += Math.abs(c.quedan * c.n / c.momento - y); parts[2]++; puntosTotal[0] += Math.abs(o.partidos * o.media[1] - (c.hechos.s[0] + c.resto.s[0])); puntosTotal[1] += Math.abs(c.media[1] * c.n / c.momento * (c.momento + c.quedan) - (c.hechos.s[0] + c.resto.s[0])); puntosTotal[2]++; }
    if (c.resto.n < 10 || c.media[0] < 15) continue;
    const m = cuentas[c.momento] ??= { n: 0, e: NOMBRES.map(() => [0, 0, 0]) }; m.n++;
    NOMBRES.forEach((_, k) => { const y = (k ? c.hechos.s[k - 1] + c.resto.s[k - 1] : c.hechos.min + c.resto.min) / (c.n + c.resto.n), s = m.e[k]; s[0] += Math.abs(o.media[k] - y); s[1] += Math.abs(c.media[k] - y); s[2] += y >= o.bajo[k] && y <= o.alto[k]; });
  }
}
const examen = { desde: temporada(EXAMEN), hasta: temporada(ULTIMA), momentos: Object.entries(cuentas).map(([m, c]) => ({ partidos: Number(m), casos: c.n, ...Object.fromEntries(NOMBRES.map((s, k) => [s, { error: r(c.e[k][0] / c.n, 3), media: r(c.e[k][1] / c.n, 3), dentro: r(c.e[k][2] / c.n, 3) }])) })), presencia: { error: r(parts[0] / parts[2], 1), ritmo: r(parts[1] / parts[2], 1), casos: parts[2] }, puntos: { error: r(puntosTotal[0] / puntosTotal[2], 0), ritmo: r(puntosTotal[1] / puntosTotal[2], 0) } };
for (const m of examen.momentos) console.log(m.partidos, m.casos, NOMBRES.map((s) => `${s} ${m[s].error}/${m[s].media} ${(100 * m[s].dentro).toFixed(0)}%`).join(' · '));
console.log('partidos que jugará', examen.presencia, 'puntos totales', examen.puntos);
const final = { aprendido: `${temporada(DESDE)} a ${temporada(ULTIMA)}`, casos: utiles.length, ...aprender(utiles), examen }; console.log(JSON.stringify({ ...final, examen: undefined }));
if (process.argv.includes('--guardar')) writeFileSync(new URL('scripts/nba/lib/pesos-final.json', RAIZ), JSON.stringify(final, null, 1) + '\n');
