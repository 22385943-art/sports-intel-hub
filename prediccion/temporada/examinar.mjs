// Examina el simulador de temporadas con las que ya acabaron: en siete momentos de cada una se simula todo lo que quedaba
// y se compara con lo que pasó.
//
//   node prediccion/temporada/examinar.mjs            enseña las mediciones
//   node prediccion/temporada/examinar.mjs --guardar  además escribe scripts/nba/lib/examen-temporada.json, que enseña la web
//
// Necesita datos/historico (scripts/nba/historico/exportar_partidos.py).
import { writeFileSync } from 'node:fs';
import { clasificar, DERIVA, preparar, recorte, simular } from '../../scripts/nba/lib/simulacion.mjs';
import { pesos } from '../../scripts/nba/lib/pronosticos.mjs';
import { balance, encuadre as equipos, INDICE, SIGLAS } from '../../scripts/nba/lib/proyecciones.mjs';
import { congelar, CORTES, escenario } from './congelar.mjs';

const VECES = Number(process.env.VECES ?? 2000), guardar = process.argv.includes('--guardar'), desvio = pesos.margen.desvioProb, fotos = [];
console.time('pronósticos congelados'); congelar((x) => fotos.push(x)); console.timeEnd('pronósticos congelados');
const media = (l) => l.reduce((a, b) => a + b, 0) / l.length, TRAMOS = [[1, 10], [11, 25], [26, 50], [51, 80], [81, 120], [121, 175]], tramo = (d) => TRAMOS.findIndex(([a, b]) => d >= a && d <= b);

// ── 1. ¿Cuánto encoge una diferencia entre equipos con los días? ──
{
  const o = TRAMOS.map(() => [0, 0, 0, 0]);
  for (const f of fotos) for (const { dias, margen, cancha, real } of f.dichos) { const t = o[tramo(dias)]; if (!t) continue; const x = margen - cancha; t[0] += x * (real - cancha); t[1] += x * x; t[2] += (real - margen) ** 2; t[3]++; }
  console.log('Pendiente de la diferencia entre equipos por días vista (y la que usa el simulador):', o.map(([a, b, , n], i) => `${TRAMOS[i].join('-')}: ${(a / b).toFixed(3)} (${recorte((TRAMOS[i][0] + TRAMOS[i][1]) / 2).toFixed(3)}, n ${n})`).join(' · '));
}
// ── 2. ¿Cuánto se mueve la fuerza de un equipo? Covarianza de sus errores en partidos distintos ──
{
  const C = TRAMOS.map(() => [0, 0, 0]);
  for (const f of fotos) { const por = SIGLAS.map(() => []); for (const { g, dias, margen, cancha, real } of f.dichos) { const e = real - cancha - recorte(dias) * (margen - cancha), l = INDICE.get(g.L), v = INDICE.get(g.V); por[l].push([dias, v, e]); por[v].push([dias, l, -e]); } for (const l of por) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i][1] !== l[j][1]) { const t = C[tramo(l[i][0])]; if (!t) continue; t[0] += l[i][2] * l[j][2]; t[1]++; t[2] += l[i][0]; } } // el primero de los dos manda
  console.log('Varianza del desvío de un equipo por días vista (medida → la del simulador):', C.map(([s, n, d], i) => `${TRAMOS[i].join('-')}: ${(s / n).toFixed(1)} → ${(DERIVA.hoy + DERIVA.dia * d / n).toFixed(1)}`).join(' · '));
}

// ── 3. Lo que pasó de verdad ──
const real = new Map();
for (const f of fotos) if (!real.has(f.fin)) {
  const E = preparar({ equipos, actual: balance(f.regular), quedan: [], fuerza: SIGLAS.map(() => 0), cancha: 0, dias: { playin: 0, rondas: [0, 0, 0, 0] }, desvio }); E.s.g.set(E.g0); E.s.p.set(E.p0); E.s.h.set(E.h0); E.s.c.set(E.c0); E.s.d.set(E.d0); E.s.dif.set(E.dif0);
  const { puestos } = clasificar(E), series = new Map(); for (const g of f.playoffs) if (g.tipo === 'playoffs') { const k = [g.L, g.V].sort().join('-'); (series.get(k) ?? series.set(k, []).get(k)).push(g); }
  const rondas = SIGLAS.map(() => 0); for (const [k, l] of series) { for (const t of k.split('-')) rondas[INDICE.get(t)]++; const u = l.at(-1), w = INDICE.get(u.pL > u.pV ? u.L : u.V); if (rondas[w] === 4) rondas[w] = 5; }
  real.set(f.fin, { ganados: balance(f.regular).ganados, puestos, rondas, cruces: [...series.keys()].slice(0, 8) });
}
{ // Los puestos calculados con mis desempates, contra los cruces reales de primera ronda
  let bien = 0, n = 0; const mal = [];
  for (const [fin, r] of real) { const esperados = new Set(r.puestos.flatMap((o) => (fin >= 2021 ? [[2, 5], [3, 4]] : [[0, 7], [1, 6], [2, 5], [3, 4]]).map(([a, b]) => [SIGLAS[o[a]], SIGLAS[o[b]]].sort().join('-')))); for (const c of esperados) { n++; if (r.cruces.includes(c)) bien++; else mal.push(`${fin} ${c}`); } }
  console.log(`Desempates: ${bien} de ${n} cruces de primera ronda iguales a los reales. Distintos: ${mal.join(', ') || 'ninguno'}`);
}

// ── 4. Simular desde cada momento ──
const cuenta = new Map(CORTES.map((c) => [c, { n: 0, error: 0, sesgo: 0, base: 0, dentro: 0, ancho: 0, po: 0, poN: 0, poBase: 0, titulo: [], final: [], z: [] }])), calib = Array.from({ length: 10 }, () => [0, 0, 0]);
console.time('simulaciones');
for (const f of fotos) {
  const r = real.get(f.fin), actual = balance(f.jugados), E = escenario(f, { playin: f.fin >= 2021 });
  const o = simular(E, { veces: VECES, semilla: f.fin * 100 + f.corte }), t = cuenta.get(f.corte);
  SIGLAS.forEach((_, i) => {
    const w = o.victorias[i] / VECES, h = o.histograma[i], q = (p) => { let a = 0; for (let k = 0; k < h.length; k++) { a += h[k]; if (a >= p * VECES) return k; } }, jug = actual.ganados[i] + actual.perdidos[i], total = r.ganados.length && f.regular.filter((g) => g.L === SIGLAS[i] || g.V === SIGLAS[i]).length;
    t.n++; t.error += Math.abs(w - r.ganados[i]); t.sesgo += w - r.ganados[i]; t.base += Math.abs((jug ? actual.ganados[i] / jug : .5) * (total - jug) + actual.ganados[i] - r.ganados[i]); const [a, b] = [q(.1), q(.9)]; t.dentro += r.ganados[i] >= a && r.ganados[i] <= b; t.ancho += b - a;
    const p = o.playoffs[i] / VECES, fue = r.rondas[i] > 0 ? 1 : 0; t.po += (p - fue) ** 2; const k = Math.min(9, Math.floor(p * 10)); calib[k][0] += p; calib[k][1] += fue; calib[k][2]++;
    if (r.rondas[i] === 5) { t.titulo.push(o.titulo[i] / VECES); t.puesto = (t.puesto ?? 0) + (o.titulo.filter((x) => x > o.titulo[i]).length + 1); } if (r.rondas[i] >= 4) t.final.push(o.final[i] / VECES);
  });
}
console.timeEnd('simulaciones');
const temporadas = real.size, geo = (l) => Math.exp(media(l.map((x) => Math.log(Math.max(x, .5 / VECES)))));
const filas = [...cuenta].map(([c, t]) => ({ partidos: c, equipos: t.n, error: +(t.error / t.n).toFixed(2), ritmoActual: +(t.base / t.n).toFixed(2), dentro80: +(t.dentro / t.n).toFixed(3), ancho80: +(t.ancho / t.n).toFixed(1), brierPlayoffs: +(t.po / t.n).toFixed(4), campeon: +media(t.titulo).toFixed(3), campeonGeometrica: +geo(t.titulo).toFixed(3), finalistas: +media(t.final).toFixed(3), puestoCampeon: +(t.puesto / t.titulo.length).toFixed(1) }));
console.table(filas); console.log('¿Se cumple la probabilidad de playoffs?', calib.map(([p, f, n]) => `${(100 * p / n).toFixed(0)}→${(100 * f / n).toFixed(0)} (${n})`).join('  '));
if (process.env.DETALLE) for (const f of fotos) if (f.corte === Number(process.env.DETALLE)) { const r = real.get(f.fin), c = r.rondas.indexOf(5); console.log(f.fin, 'campeón', SIGLAS[c]); }
if (guardar) { writeFileSync(new URL('../../scripts/nba/lib/examen-temporada.json', import.meta.url), `${JSON.stringify({ temporadas, desde: '2011-12', hasta: '2025-26', veces: VECES, momentos: filas, playoffs: calib.map(([p, f, n]) => [+(p / n).toFixed(3), +(f / n).toFixed(3), n]) }, null, 1)}\n`); console.log('guardado'); }
