import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { leer } from '../lib/almacen.mjs';
import { activo, arreglo, falta, momento, precios, puntosDe, temporadaCon } from '../lib/gerencia.mjs';
import { revisarTraspaso } from '../lib/traspaso.mjs';

const RAIZ = path.join(import.meta.dirname, '../../../public/data/temporadas'), ACTUAL = path.join(RAIZ, leer(path.join(RAIZ, 'estado.json')).temporada);
const C = leer(path.join(ACTUAL, 'contratos.json')), T = leer(path.join(ACTUAL, 'traspasos.json')), suma = (l) => l.reduce((a, b) => a + b, 0);

test('Un jugador vale el mínimo más sus victorias a precio de mercado', () => {
  const P = precios({ topes: { minimo: 2e6 }, jugadores: { a: { salario: 22e6 }, b: { salario: 12e6 }, c: { salario: null }, d: { salario: 9e6, dosVias: true } } }, { a: [0, 0, 0, 4], b: [0, 0, 0, 1], d: [0, 0, 0, 3] });
  assert.equal(P.precio, 6e6); assert.equal(P.vale(2), 14e6); assert.equal(P.vale(-3), 2e6); // rendir por debajo del mínimo no resta sueldo
});

test('Un contrato barato vale más cuantos más años quedan, y uno caro, menos', () => {
  const P = { vale: (v) => 2e6 + 6e6 * Math.max(0, v) }, d = [2027, 26, 2, 4, 0, [1, 2, 3].map((h) => [2027 + h, 1, 0, 2, 30, 15, 4, 2, 6])], de = (salario, hasta) => activo({ salario, hasta }, d, P, 2027, .6);
  assert.ok(de(5e6, 2029) > de(5e6, 2027)); assert.ok(de(5e6, 2027) > 0); assert.ok(de(50e6, 2029) < de(50e6, 2027)); assert.ok(de(50e6, 2027) < 0);
  assert.equal(activo({ salario: null }, d, P, 2027, .6), 0);
});

test('Momento, necesidades y puntos', () => {
  assert.deepEqual([{ playoffs: 1, titulo: .2 }, { playoffs: .8, titulo: .01 }, { playoffs: .4, titulo: 0 }, { playoffs: .1, titulo: 0 }].map(momento), ['aspirante', 'playoffs', 'frontera', 'reconstruccion']);
  assert.equal(falta(80), 0); assert.equal(falta(0), 1);
  const tirador = { minutos: 28, percentiles: { Shooting: 100 } }, malo = { minutos: 28, percentiles: { Shooting: 0 } };
  assert.equal(arreglo([tirador], [malo]).tiro, 2); assert.equal(arreglo([{ ...tirador, minutos: 14 }], []).tiro, .5); assert.equal(arreglo([tirador], []).rebote, 0);
  assert.equal(puntosDe(1, [2.6], [0]), 1); assert.equal(puntosDe(1, [0], [2.6]), 0);
});

test('Más fuerza da más victorias al que mejora y no toca lo ya jugado', () => {
  const base = leer(path.join(ACTUAL, 'proyecciones.json')).base, sin = temporadaCon(base, {}, { veces: 400 }), con = temporadaCon(base, { 0: 3, 1: -3 }, { veces: 400 });
  if (!base.quedan.length) return;
  assert.ok(con[0].victorias > sin[0].victorias); assert.ok(con[1].victorias < sin[1].victorias);
  assert.ok(Math.abs(suma(con.map((x) => x.victorias)) - suma(sin.map((x) => x.victorias))) < 1e-6);
});

test('Los contratos publicados están completos y cuadran con las nóminas', () => {
  if (!C) return; // temporada nueva: aún sin revisar
  const l = Object.values(C.jugadores); assert.ok(l.filter((c) => c.salario).length > 380); assert.equal(Object.keys(C.equipos).length, 30);
  for (const c of l) { assert.ok(c.nombre && C.equipos[c.equipo], JSON.stringify(c)); if (c.salario) { assert.ok(c.salario > 3e5 && c.salario < 75e6, c.nombre); assert.ok(['publicado', 'calculado', 'supuesto', 'espn'].includes(c.como), c.nombre); } }
  for (const [eq, e] of Object.entries(C.equipos)) assert.ok(Math.abs(e.nomina - e.otros - suma(l.filter((c) => c.equipo === eq && !c.dosVias).map((c) => c.salario ?? 0))) < 2, eq);
});

test('Todas las ideas publicadas son legales, sin intocables, y convienen a los dos', () => {
  if (!T?.abierto) return;
  let n = 0;
  for (const [eq, e] of Object.entries(T.equipos)) {
    assert.ok(e.ideas.length <= 5); assert.equal(new Set(e.ideas.map((i) => i.objetivo)).size, e.ideas.length, `${eq} repite objetivo`);
    for (const i of e.ideas) {
      n++;
      const r = revisarTraspaso([{ equipo: eq, da: i.da, recibe: i.recibe }, { equipo: i.con, da: i.recibe, recibe: i.da }], C, T.dia); assert.ok(r.legal, `${eq}: ${JSON.stringify(r)}`); assert.equal(r.desde, i.desde);
      for (const id of i.da) { assert.equal(C.jugadores[id].equipo, eq); assert.ok(!e.intocables.includes(id)); }
      for (const id of i.recibe) { assert.equal(C.jugadores[id].equipo, i.con); assert.ok(!T.equipos[i.con].intocables.includes(id)); }
      assert.ok(i.puntos[0] > 0 || i.futuro[0] > 0 || i.pone === 'recibe', `${eq} no gana nada`); assert.ok(i.puntos[1] > 0 || i.futuro[1] > 0 || i.pone === 'da', `${i.con} no gana nada`);
      assert.equal(i.efecto.length, 2);
    }
  }
  assert.ok(n >= 30, `solo ${n} ideas`);
});
