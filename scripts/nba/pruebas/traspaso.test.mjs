import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alEntrar, maximo, revisarTraspaso } from '../lib/traspaso.mjs';

const topes = { cap: 165e6, primero: 209e6, segundo: 222e6, margen: 250000, intermedio: 9.1e6, cierre: '2027-02-11' };
const contrato = (k, v) => (typeof v === 'number' ? { nombre: k, salario: v * 1e6 } : { nombre: k, ...v, salario: v.salario * 1e6 });
const datos = (nominas, jugadores, duro = { primero: [], segundo: [] }) => ({
  topes, duro, equipos: Object.fromEntries(Object.entries(nominas).map(([k, n]) => [k, { nomina: n * 1e6, fichas: 14 }])), jugadores: Object.fromEntries(Object.entries(jugadores).map(([k, v]) => [k, contrato(k, v)])),
});
const entre = (D, a, b, hoy = '2026-12-26') => revisarTraspaso([{ equipo: 'A', da: a, recibe: b }, { equipo: 'B', da: b, recibe: a }], D, hoy);

test('cuánto se puede recibir según lo que se envía', () => {
  assert.equal(maximo(5e6, true, topes), 10.25e6);
  assert.equal(maximo(20e6, true, topes), 29.1e6);
  assert.equal(maximo(40e6, true, topes), 50.25e6);
  assert.equal(maximo(40e6, false, topes), 40e6);
});

test('por debajo del primer límite hay margen; por encima, ni un dólar más', () => {
  assert.ok(entre(datos({ A: 180, B: 180 }, { x: 20, y: 26 }), ['x'], ['y']).legal);
  const r = entre(datos({ A: 212, B: 180 }, { x: 20, y: 20.5 }), ['x'], ['y']);
  assert.ok(!r.legal);
  assert.match(r.equipos[0].problemas[0], /first apron/);
  assert.equal(r.equipos[1].problemas.length, 0);
  assert.ok(entre(datos({ A: 212, B: 180 }, { x: 20, y: 19 }), ['x'], ['y']).legal);
});

test('por encima del segundo límite no se pueden juntar salarios', () => {
  assert.ok(!entre(datos({ A: 230, B: 180 }, { x: 10, z: 10, y: 19 }), ['x', 'z'], ['y']).legal);
  assert.ok(entre(datos({ A: 230, B: 180 }, { x: 10, z: 10, y: 9, w: 9.5 }), ['x', 'z'], ['y', 'w']).legal);
  assert.ok(entre(datos({ A: 200, B: 180 }, { x: 10, z: 10, y: 19 }), ['x', 'z'], ['y']).legal);
});

test('el tope duro, las fechas, el veto, el cierre y las quince fichas', () => {
  const D = datos({ A: 207, B: 180 }, { x: 10, y: 13 }, { primero: ['A'], segundo: [] });
  assert.match(entre(D, ['x'], ['y']).equipos[0].problemas.join(), /hard-capped|first apron/);
  const F = datos({ A: 180, B: 180 }, { x: { salario: 10, bloqueado: '2027-01-15' }, y: { salario: 10, veto: true } }), r = entre(F, ['x'], ['y']);
  assert.ok(r.legal);
  assert.equal(r.desde, '2027-01-15');
  assert.match(r.equipos[1].avisos[0], /veto/);
  assert.ok(!entre(datos({ A: 180, B: 180 }, { x: { salario: 10, bloqueado: '2027-07-01' }, y: 10 }), ['x'], ['y']).legal);
  assert.ok(!entre(F, ['x'], ['y'], '2027-02-12').legal);
  const G = datos({ A: 180, B: 180 }, { x: 10, y: 4, z: 3, w: 3 });
  G.equipos.A.fichas = 15;
  assert.match(entre(G, ['x'], ['y', 'z', 'w']).equipos[0].problemas[0], /release 2/);
});

test('quien acaba de llegar no se suma a otros, y una extensión de novato cuenta como la media', () => {
  const D = datos({ A: 180, B: 180 }, { x: { salario: 10, sinJuntar: '2027-02-10' }, z: 10, y: 27 });
  assert.match(entre(D, ['x', 'z'], ['y']).equipos[0].problemas[0], /just been traded/);
  assert.ok(entre(D, ['x'], ['z']).legal);
  assert.equal(alEntrar({ salario: 10e6, extension: [200e6, 5] }), 35e6);
});
