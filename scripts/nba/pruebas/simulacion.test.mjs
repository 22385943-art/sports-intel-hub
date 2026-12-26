// Pruebas del simulador de temporadas: node --test "scripts/nba/pruebas/*.test.mjs"
import assert from 'node:assert/strict';
import test from 'node:test';
import { azar, clasificar, jugar, ordenar, preparar, simular } from '../lib/simulacion.mjs';
import { encuadre, INDICE, revisarProyeccion, SIGLAS } from '../lib/proyecciones.mjs';

const N = 30, cero = () => Array(N).fill(0), tabla = () => Array.from({ length: N }, cero), t = (s) => INDICE.get(s), dias = { playin: 100, rondas: [105, 119, 133, 147] };
/** Liga de laboratorio: el balance de cada equipo y, si hace falta, los enfrentamientos directos. */
function liga({ ganados = cero(), perdidos = cero(), entre = tabla(), conf = cero(), div = cero(), dif = cero(), quedan = [], fuerza = cero(), cancha = 2, ...resto } = {}) { return preparar({ equipos: encuadre, actual: { ganados, perdidos, entre, conf, div, dif }, quedan, fuerza, cancha, dias, desvio: 12.8, ...resto }); }
const listo = (E) => { E.s.g.set(E.g0); E.s.p.set(E.p0); E.s.h.set(E.h0); E.s.c.set(E.c0); E.s.d.set(E.d0); E.s.dif.set(E.dif0); clasificar(E); return E; };

test('desempate entre dos: manda el cara a cara y después ser campeón de división', () => {
  // Boston y Nueva York comparten división; Miami, en otra, la gana con el mismo balance.
  const ganados = cero().map(() => 20), perdidos = cero().map(() => 62), entre = tabla(); for (const s of ['BOS', 'NYK', 'MIA']) { ganados[t(s)] = 50; perdidos[t(s)] = 32; }
  entre[t('NYK')][t('BOS')] = 3; entre[t('BOS')][t('NYK')] = 1; let E = listo(liga({ ganados, perdidos, entre }));
  assert.deepEqual(ordenar(E, [t('BOS'), t('NYK')]), [t('NYK'), t('BOS')]);
  // Empatados también entre ellos: gana la campeona de división, aunque tenga peor balance en la conferencia.
  const conf = cero(); conf[t('BOS')] = 20; conf[t('MIA')] = 4; E = listo(liga({ ganados, perdidos, conf, entre }));
  assert.equal(E.s.lider[t('MIA')], 1); assert.deepEqual(ordenar(E, [t('BOS'), t('MIA')]), [t('MIA'), t('BOS')]);
});

test('desempate entre tres: al separar a uno, los otros dos vuelven a empezar', () => {
  const ganados = cero().map(() => 20), perdidos = cero().map(() => 62), entre = tabla(); for (const s of ['CHI', 'IND', 'CLE']) { ganados[t(s)] = 45; perdidos[t(s)] = 37; } ganados[t('DET')] = 60; perdidos[t('DET')] = 22; // el líder de la división es otro
  const g = (a, b, x, y) => { entre[t(a)][t(b)] = x; entre[t(b)][t(a)] = y; }; g('CHI', 'IND', 4, 0); g('CHI', 'CLE', 1, 3); g('IND', 'CLE', 3, 1); // 5-3, 3-5 y 4-4 entre los tres
  const E = listo(liga({ ganados, perdidos, entre })); assert.deepEqual(ordenar(E, ['IND', 'CLE', 'CHI'].map(t)), ['CHI', 'CLE', 'IND'].map(t));
});

test('con todos iguales nadie es favorito y las cuentas cuadran', () => {
  const quedan = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) quedan.push([i, j, 2, 60]);
  const veces = 4000, o = simular(liga({ quedan, sorteo: {} }), { veces, semilla: 3 }), suma = (l) => l.reduce((a, b) => a + b, 0) / veces;
  for (const [k, v] of [['titulo', 1], ['final', 2], ['finalConf', 4], ['segunda', 8], ['playoffs', 16], ['directo', 12], ['playin', 8], ['division', 6], ['mejor', 1], ['primero', 1], ['cinco', 5]]) assert.equal(suma(o[k]), v, k);
  assert.ok(Math.max(...o.titulo) / veces < .055 && Math.min(...o.titulo) / veces > .018); assert.equal(suma(o.victorias), quedan.length);
  for (let i = 0; i < N; i++) assert.equal(o.puestos[i].reduce((a, b) => a + b, 0), veces);
});

test('la misma semilla da la misma temporada, y el mejor equipo gana más', () => {
  const quedan = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) quedan.push([i, j, 2 + (i === 4 ? 9 : 0) - (j === 4 ? 9 : 0), 60]);
  const fuerza = cero(); fuerza[4] = 9; const E = liga({ quedan, fuerza }), a = simular(E, { veces: 800, semilla: 9 }), b = simular(E, { veces: 800, semilla: 9 });
  assert.deepEqual([...a.titulo], [...b.titulo]); assert.equal(a.titulo.indexOf(Math.max(...a.titulo)), 4); assert.ok(a.titulo[4] > 800 * .3);
});

test('durante las eliminatorias parte de cómo van las series', () => {
  const ganados = cero().map((_, i) => 60 - i), perdidos = ganados.map((g) => 82 - g), E0 = liga({ ganados, perdidos }), [este, oeste] = E0.fijos, mat = tabla, playin = mat(), series = mat(), pares = [];
  const gana = (a, b) => { playin[a][b] = 1; pares.push(['play-in', a, b]); }; const dos = [este, oeste]; for (const l of dos) gana(l[7], l[6]); for (const l of dos) gana(l[9], l[8]); for (const l of dos) gana(l[6], l[9]); // el 8 gana al 7, que se repone contra el 10
  series[este[0]][este[6]] = 4; series[este[6]][este[0]] = 1; series[este[4]][este[3]] = 3; pares.push(['playoffs', este[0], este[6]], ['playoffs', este[3], este[4]]);
  const o = simular(liga({ ganados, perdidos, real: { playin, series, pares }, oficial: [este, oeste] }), { veces: 3000, semilla: 5 });
  assert.equal(o.segunda[este[0]], 3000); assert.equal(o.segunda[este[6]], 0); assert.equal(o.playoffs[este[9]], 0); assert.equal(o.playoffs[este[7]], 3000);
  assert.ok(o.segunda[este[4]] / 3000 > .85, 'un 3-0 está casi decidido'); assert.ok(o.segunda[este[3]] > 0);
  // Si los puestos oficiales no cuadran con lo ya jugado, se usan los calculados; si tampoco, se avisa.
  assert.deepEqual(liga({ ganados, perdidos, real: { playin, series, pares }, oficial: [[...este].reverse(), oeste] }).fijos, [este, oeste]);
  assert.throws(() => liga({ ganados, perdidos, real: { playin, series, pares: [['play-in', este[0], este[14]]] } }), /no cuadran/);
});

test('el cuadro cruza a quien debe y la serie acaba a la cuarta victoria', () => {
  const ganados = cero().map((_, i) => 60 - i), E = liga({ ganados, perdidos: ganados.map((g) => 82 - g) }), x = jugar(E, azar(1));
  x.cuadro.forEach((rondas, c) => { const o = E.fijos[c], cabezas = [...o.slice(0, 6), x.playin[c].siete, x.playin[c].ocho]; assert.deepEqual(rondas[0].map((p) => [p.a, p.b]), [[0, 7], [3, 4], [2, 5], [1, 6]].map(([a, b]) => [cabezas[a], cabezas[b]])); for (const p of rondas.flat()) assert.ok(p.perdidos >= 0 && p.perdidos <= 3 && [p.a, p.b].includes(p.gana)); });
  assert.ok([x.final.a, x.final.b].includes(x.campeon)); assert.equal(SIGLAS.length, 30);
});

test('una proyección imposible no se publica', () => {
  const columnas = ['equipo', 'ganados', 'perdidos', 'victorias', 'p10', 'p50', 'p90', 'directo', 'playin', 'playoffs', 'segunda', 'finalConf', 'final', 'titulo', 'mejor', 'division', 'primero', 'cinco', 'fuerza'];
  const fila = (s) => [s, 20, 10, 41, 35, 41, 47, 12 / 30, 8 / 30, 16 / 30, 8 / 30, 4 / 30, 2 / 30, 1 / 30, 1 / 30, 6 / 30, 1 / 30, 5 / 30, 0], w = { columnas, filas: SIGLAS.map(fila), partidosPorJugar: 630 };
  assert.deepEqual(revisarProyeccion(w), []); w.filas[0][13] = .5; assert.ok(revisarProyeccion(w).length >= 2);
});
