// Curvas de desarrollo: que la historia sea la de los archivos de temporada y que la proyección no se salga de lo posible.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { PUBLICO, leer } from '../lib/almacen.mjs';
import { azar } from '../lib/simulacion.mjs';
import { CIFRAS, HORIZONTE, MEDIDAS, prepararCurvas, proyectar, vivir } from '../lib/curvas.mjs';
import { desdeColumnas } from '../lib/valorar.mjs';
import { nombreTemporada } from '../lib/espn.mjs';

const h = leer(path.join(PUBLICO, 'curvas.json')), e = prepararCurvas(h), k = Object.fromEntries(h.columnas.map((c, i) => [c, i]));

test('la historia llega hasta la última temporada terminada y no falta ninguna', () => {
  const anos = [...new Set(h.filas.map((f) => f[k.fin]))].sort((a, b) => a - b);
  assert.equal(anos[0], 1997); assert.equal(anos.at(-1), h.hasta); assert.equal(anos.length, h.hasta - 1996); assert.deepEqual(Object.keys(h.medias).map(Number), anos);
  const curso = leer(path.join(PUBLICO, 'estado.json')).temporada; assert.equal(nombreTemporada(h.hasta + 1), curso, 'al empezar una temporada, la anterior tiene que pasar a la historia');
});

test('cada fila coincide con el archivo de su temporada', () => {
  for (const fin of [1997, 2012, h.hasta]) {
    const jugadores = new Map(desdeColumnas(leer(path.join(PUBLICO, nombreTemporada(fin), 'jugadores.json'))).map((j) => [j.id, j])), filas = h.filas.filter((f) => f[k.fin] === fin); assert.ok(filas.length > 330);
    for (const f of filas) { const j = jugadores.get(f[k.id]), t = { ...j.totals, reb: j.totals.orb + j.totals.drb }; assert.equal(f[k.minutos], j.stats.min); assert.equal(f[k.bpm], j.adv.bpm); for (const c of CIFRAS) assert.ok(Math.abs(f[k[c]] - 36 * t[c] / j.stats.min) < .006, `${j.name} ${c}`); }
  }
});

test('hay All-Stars todos los años menos en 1998-99, cuando no se jugó', () => {
  for (let fin = 1997; fin <= h.hasta; fin++) { const n = h.filas.filter((f) => f[k.fin] === fin && f[k.estrella]).length; if (fin === 1999) assert.equal(n, 0); else assert.ok(n >= 22 && n <= 30, `${fin}: ${n}`); }
});

test('desde el pasado solo se mira lo que se sabía, y los rangos y las probabilidades son posibles', () => {
  const muestra = e.base.filter((r) => r.fin >= 2010).filter((_, i) => i % 97 === 0); assert.ok(muestra.length > 50);
  for (const r of muestra) {
    const p = proyectar(e, r, { conocido: r.fin, medias: e.medias[r.fin] }); assert.equal(p.anos.length, HORIZONTE);
    for (const { x } of p.parecidos) { assert.ok(x.fin < r.fin); assert.notEqual(x.id, r.id); }
    for (const a of p.anos) { for (const q of [a.sigue, a.estrella, p.alguna]) assert.ok(q >= 0 && q <= 1); assert.ok(p.alguna >= a.estrella); for (const m of MEDIDAS) if (a[m]) { const [media, bajo, alto] = a[m]; assert.ok(bajo <= media && media <= alto && Number.isFinite(bajo + alto)); if (!['bpm', 'valor'].includes(m)) assert.ok(bajo >= 0); } }
  }
});

test('la media de muchas carreras posibles se acerca a la proyección', () => {
  const r = e.base.filter((x) => x.fin === 2020 && x.edad === 22).sort((a, b) => b.nivel.bpm - a.nivel.bpm)[5], p = proyectar(e, r), suerte = azar(7), l = Array.from({ length: 4000 }, () => vivir(e, r, p.parecidos, suerte)), siguen = l.map((c) => c.anos[2]).filter(Boolean);
  assert.ok(Math.abs(siguen.reduce((t, a) => t + a.pts, 0) / siguen.length - p.anos[2].pts[0]) < 1.5); assert.ok(Math.abs(l.filter((c) => c.anos[2]?.estrella).length / l.length - p.anos[2].estrella) < .08);
});
