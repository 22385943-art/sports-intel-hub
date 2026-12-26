// Examina las curvas de desarrollo: se coloca al final de cada temporada, de 2015-16 a 2024-25, proyecta a todos los jugadores solo
// con lo que se sabía ese día y lo compara con lo que hicieron en los cinco años siguientes.
//
//   node prediccion/curvas/examinar.mjs            enseña las mediciones
//   node prediccion/curvas/examinar.mjs --guardar  además escribe scripts/nba/lib/examen-curvas.json, que enseña la web
//   node prediccion/curvas/examinar.mjs --ajustar  aprende con las temporadas anteriores a 2015-16 las dos correcciones de curvas.mjs (SIGUE y ALGUNA)
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { PUBLICO, leer } from '../../scripts/nba/lib/almacen.mjs';
import { nombreTemporada } from '../../scripts/nba/lib/espn.mjs';
import { cuentan, CIFRAS, deAlguna, deSigue, HORIZONTE, llegan, MEDIDAS, prepararCurvas, proyectar, ROTACION } from '../../scripts/nba/lib/curvas.mjs';
import { logistica } from '../partidos/regresion.mjs';

const PRIMERA = 2016, h = leer(path.join(PUBLICO, 'curvas.json')), e = prepararCurvas(h), ULTIMA = h.hasta, anos = Array.from({ length: HORIZONTE }, (_, i) => i + 1);
const despues = (r, n) => e.filas.get(`${r.id}|${r.fin + n}`), sigue = (y) => (y?.m82 >= ROTACION ? 1 : 0), redondo = (x, d = 3) => Number(x.toFixed(d));
/** Lo que hizo de verdad, en las cifras de su temporada. */
const real = (r, k) => (CIFRAS.includes(k) ? r[k] * e.medias[r.fin][k] * r.mpg / 36 : k === 'ts' ? r.ts * e.medias[r.fin].ts : r[k]);

if (process.argv.includes('--ajustar')) {
  const X = [], y = [], XA = [], yA = [];
  for (const r of e.base) if (r.fin >= 2003 && r.fin < PRIMERA) {
    const { parecidos, anos: a } = proyectar(e, r, { conocido: r.fin }); XA.push(deAlguna(llegan(e, parecidos, r.fin), Math.max(...a.map((x) => x.estrella)))); yA.push(anos.some((n) => despues(r, n)?.estrella) ? 1 : 0);
    for (const n of anos) { X.push(deSigue(cuentan(parecidos, r.fin - n).reduce((t, { x, k }) => t + (sigue(despues(x, n)) ? k : 0), 0), r.m82, n)); y.push(sigue(despues(r, n))); }
  }
  console.log(`SIGUE = [${logistica(X, y).map((x) => redondo(x)).join(', ')}]  ALGUNA = [${logistica(XA, yA).map((x) => redondo(x)).join(', ')}]  (${yA.length} temporadas)`);
}

const s = Object.fromEntries(MEDIDAS.map((k) => [k, anos.map(() => ({ peso: 0, modelo: 0, igual: 0, n: 0, dentro: 0 }))])), rotacion = [], estrella = [], alguna = [], valor = []; let partidas = 0;
for (const r of e.base) {
  if (r.fin < PRIMERA || r.fin >= ULTIMA) continue; const p = proyectar(e, r, { conocido: r.fin, medias: e.medias[r.fin] }); partidas++;
  if (r.fin + HORIZONTE <= ULTIMA) alguna.push([p.alguna, anos.some((n) => despues(r, n)?.estrella) ? 1 : 0]);
  for (const a of p.anos) {
    if (r.fin + a.h > ULTIMA) continue; const y = despues(r, a.h); rotacion.push([a.sigue, sigue(y), a.h]); estrella.push([a.estrella, y?.estrella ? 1 : 0, a.h]); valor.push([a.valor[0], y?.valor ?? 0, a.h, r]);
    for (const k of MEDIDAS) { // las cifras de quien juega más cuentan más; el valor se mide también en quien se quedó fuera
      if (k !== 'valor' && (!sigue(y) || !a[k])) continue; const peso = k === 'valor' ? 1 : Math.sqrt(y.min), v = k === 'valor' ? y?.valor ?? 0 : real(y, k), [m, bajo, alto] = a[k], o = s[k][a.h - 1]; o.peso += peso; o.modelo += peso * Math.abs(m - v); o.igual += peso * Math.abs(real(r, k) - v); o.n++; o.dentro += v >= bajo && v <= alto;
    }
  }
}
const CORTES = [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.01], tramos = (l, cortes = CORTES) => cortes.slice(1).map((c, i) => l.filter((x) => x[0] >= cortes[i] && x[0] < c)).filter((g) => g.length >= 20).map((g) => [redondo(g.reduce((a, x) => a + x[0], 0) / g.length), redondo(g.reduce((a, x) => a + x[1], 0) / g.length), g.length]);
const medidas = Object.fromEntries(MEDIDAS.map((k) => [k, { modelo: s[k].map((o) => redondo(o.modelo / o.peso)), igual: s[k].map((o) => redondo(o.igual / o.peso)), dentro: s[k].map((o) => redondo(o.dentro / o.n, 2)) }]));
// Los que más se apartaron de lo previsto tres años después, uno por jugador.
const sorpresas = (signo) => { const vistos = new Set(); return valor.filter((x) => x[2] === 3).sort((a, b) => signo * ((b[1] - b[0]) - (a[1] - a[0]))).filter(([, , , r]) => !vistos.has(r.id) && vistos.add(r.id)).slice(0, 6).map(([m, v, n, r]) => [r.id, h.nombres[r.id], nombreTemporada(r.fin), r.edad, redondo(m, 1), redondo(v, 1)]); };
const examen = { partidas, desde: nombreTemporada(PRIMERA), hasta: nombreTemporada(ULTIMA - 1), medidas, sigue: tramos(rotacion), estrella: tramos(estrella, [0, .02, .1, .2, .3, .4, .5, .6, .7, .8, 1.01]), alguna: tramos(alguna, [0, .02, .1, .2, .3, .4, .5, .6, .7, .8, 1.01]), sorpresas: { mejor: sorpresas(1), peor: sorpresas(-1) } };

console.log(`${partidas} proyecciones desde temporadas de ${examen.desde} a ${examen.hasta}`);
console.table(Object.fromEntries(MEDIDAS.map((k) => [k, Object.fromEntries(anos.flatMap((n, i) => [[`+${n}`, medidas[k].modelo[i]], [`igual ${n}`, medidas[k].igual[i]], [`dentro ${n}`, medidas[k].dentro[i]]]))])));
const lee = (l) => l.map(([a, b, n]) => `${Math.round(100 * a)}→${Math.round(100 * b)} (${n})`).join('  ');
console.log('Sigue en una rotación, dicho→pasado:', lee(examen.sigue)); console.log('All-Star ese año:', lee(examen.estrella)); console.log('All-Star alguna vez en cinco años:', lee(examen.alguna));
console.log('Mucho mejor de lo previsto a los tres años:', examen.sorpresas.mejor.map((x) => x.slice(1).join(' ')).join(' · ')); console.log('Mucho peor:', examen.sorpresas.peor.map((x) => x.slice(1).join(' ')).join(' · '));
if (process.argv.includes('--guardar')) { writeFileSync(new URL('../../scripts/nba/lib/examen-curvas.json', import.meta.url), `${JSON.stringify(examen).replace(/("(?:bpm|valor|mpg|pts|reb|ast|tpm|stl|blk|tov|ts|sigue|estrella|alguna|sorpresas|mejor|peor|medidas)":)/g, '\n$1')}\n`); console.log('Guardado en scripts/nba/lib/examen-curvas.json'); }
