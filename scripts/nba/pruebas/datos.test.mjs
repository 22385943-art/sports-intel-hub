/** Pruebas del motor de datos. Uso: npm run test:datos */
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { leer, PUBLICO } from '../lib/almacen.mjs';
import { comprobar } from '../lib/comprobar.mjs';
import { leerCuotas, nombreTemporada, fechaEste } from '../lib/espn.mjs';
import { cruzar, normalizar } from '../lib/identidades.mjs';
import { calcular, combinar, ratingsAjustados } from '../lib/metricas.mjs';
import { impactoEnElEquipo, rasgos } from '../lib/impacto.mjs';
import { FORMULAS, PESOS, probabilidades, regla65 } from '../lib/premios.mjs';
import { sumarActas } from '../lib/temporada.mjs';
import { desdeColumnas, enColumnas, notaGlobal, percentil } from '../lib/valorar.mjs';
import { agrupar, combinaciones } from '../quintetos.mjs';

const M = leer(path.join(path.dirname(fileURLToPath(import.meta.url)), 'muestra-2025-26.json'));
const totales = (v) => Object.fromEntries(M.campos.map((c, i) => [c, v[i]]));
const media = (x) => x.reduce((a, b) => a + b, 0) / x.length;

test('las fórmulas reproducen los valores publicados por Basketball-Reference', () => {
  const jugadores = M.jugadores.map(([id, equipo, pos, g, mp, ...v]) => ({ id, equipo, pos, g, mp, ...totales(v) }));
  const equipos = new Map(M.equipos.map(([e, g, mp, propio, mpRival, rival]) => [e, { g, mp, ...totales(propio), rival: { mp: mpRival, ...totales(rival) } }]));
  const { filas, liga } = calcular(jugadores, equipos, ratingsAjustados(M.juegos.map(([local, visitante, ptsL, ptsV, pos]) => ({ local, visitante, ptsL, ptsV, pos }))));
  const nuestros = combinar(filas).filter((f) => M.oficial[f.id]);
  assert.ok(nuestros.length > 350, `solo se comparan ${nuestros.length} jugadores`);
  // Error medio admitido en cada métrica (los valores oficiales van redondeados a un decimal).
  const maximo = { per: 0.12, ws: 0.06, obpm: 0.2, dbpm: 0.2, bpm: 0.3, vorp: 0.12, usg: 0.15 };
  for (const [k, tope] of Object.entries(maximo)) {
    const error = media(nuestros.map((f) => Math.abs(f[k] - M.oficial[f.id][k])));
    assert.ok(error <= tope, `${k}: error medio ${error.toFixed(3)}, máximo admitido ${tope}`);
  }
  assert.ok(Math.abs(liga.ortg - 115.8) < 0.5, `eficiencia de la liga ${liga.ortg}`);
});

const partido = (extra = {}) => {
  const linea = (id, eq, titular, mp, pts) => [id, eq, titular, mp, pts, pts / 2, pts, 0, 1, 0, 0, 1, 4, 2, 1, 0, 1, 2, 5];
  const eq = (abbr, pts, trasPerdida) => ({ fgm: pts / 2, fga: pts, tpm: 0, tpa: 5, ftm: 0, fta: 0, orb: 5, drb: 20, ast: 10, stl: 5, blk: 0, tov: 6, pf: 10, contra: 8, pintura: 40, trasPerdida, pts });
  return { id: '1', inicio: '2026-10-21T00:00Z', dia: '2026-10-20', cuenta: true, local: 'BOS', visitante: 'NYK', ptsL: 100, ptsV: 90, prorrogas: 0, decisivo: true, dec: { a: { pts: 4, fgm: 2, fga: 3 }, f: { pts: 2, fgm: 1, fga: 2 } },
    eq: { BOS: eq('BOS', 100, 12), NYK: eq('NYK', 90, 17) }, j: [...'abcde'].map((x) => linea(x, 'BOS', 1, 47, 20)).concat([...'fghij'].map((x) => linea(x, 'NYK', 1, 48, 18))), ...extra };
};

test('los minutos se escalan al total del partido y las prórrogas suman 25 por equipo', () => {
  const S = sumarActas([partido(), partido({ id: '2', prorrogas: 1 })]);
  const min = (e) => S.jugadores.filter((j) => j.equipo === e).reduce((s, j) => s + j.mp, 0);
  assert.ok(Math.abs(min('BOS') - 505) < 1e-6 && Math.abs(min('NYK') - 505) < 1e-6);
});

test('los puntos tras pérdida son los del rival: ESPN apunta los encajados', () => {
  const S = sumarActas([partido()]);
  assert.equal(S.equipos.get('BOS').extra.trasPerdida, 17);
  assert.equal(S.equipos.get('BOS').extra.rival.trasPerdida, 12);
});

test('los partidos decisivos cuentan para quien produjo algo en esos minutos', () => {
  const S = sumarActas([partido()]), a = S.jugadores.find((j) => j.id === 'a'), b = S.jugadores.find((j) => j.id === 'b');
  assert.deepEqual([a.dec.gp, a.dec.v, a.dec.t.pts, b.dec.gp], [1, 1, 4, 0]);
});

test('percentil y nota no inventan nada cuando falta el dato', () => {
  assert.equal(percentil(null, [1, 2]), null);
  assert.equal(percentil(5, []), null);
  assert.equal(percentil(2, [1, 2, 3]), 50);
  assert.equal(notaGlobal(NaN), null);
  assert.ok(notaGlobal(25) === 99 && notaGlobal(21.7) === 97 && notaGlobal(-20) === 58);
});

test('el formato por columnas se puede deshacer sin perder datos y conserva los huecos', () => {
  const f = [{ id: '1', adv: { bpm: 2.5, per: null }, clutch: { gp: 3, percentiles: { Scoring: 50 } } }, { id: '2', adv: { bpm: null, per: null }, clutch: null }];
  const c = enColumnas(f);
  assert.deepEqual(c.vacias, ['adv.per']);
  assert.deepEqual(desdeColumnas(JSON.parse(JSON.stringify(c))), f);
});

test('los nombres se cruzan solo si los puntos cuadran', () => {
  assert.equal(normalizar('Luka Dončić Jr.'), 'luka doncic');
  const nba = [{ id: '9', nombre: 'Jalen Williams', equipo: 'OKC', pts: 500 }, { id: '8', nombre: 'Jaylin Williams', equipo: 'OKC', pts: 200 }], mapa = new Map();
  cruzar(mapa, [{ id: 'x', nombre: 'Jaylin Williams', equipo: 'OKC', pts: 201 }, { id: 'y', nombre: 'Jalen Williams', equipo: 'OKC', pts: 500 }, { id: 'z', nombre: 'Jalen Williams', equipo: 'BOS', pts: 3 }], nba);
  assert.deepEqual([...mapa], [['x', '8'], ['y', '9']]);
});

test('temporada, fecha de la costa este y cuotas', () => {
  assert.equal(nombreTemporada(2000), '1999-00');
  assert.equal(nombreTemporada(2027), '2026-27');
  assert.equal(fechaEste('2026-12-26T01:00Z'), '2026-12-25');
  assert.equal(leerCuotas({ pickcenter: [] }), null);
  assert.equal(leerCuotas({ pickcenter: [{ provider: { id: '100', name: 'DraftKings' }, spread: -5.5, overUnder: 225 }] }).handicap, -5.5);
});

test('todas las temporadas publicadas pasan las comprobaciones', () => {
  const estado = leer(path.join(PUBLICO, 'estado.json'));
  assert.equal(estado.temporadas[0], estado.temporada);
  assert.equal(estado.temporadas.length, Number(estado.temporada.slice(0, 4)) - 1995);
  for (const t of estado.temporadas) {
    const J = leer(path.join(PUBLICO, t, 'jugadores.json')), E = leer(path.join(PUBLICO, t, 'equipos.json')), equipos = desdeColumnas(E);
    const partidos = equipos.reduce((s, e) => s + e.gp, 0) / 2;
    assert.deepEqual(comprobar({ jugadores: desdeColumnas(J), equipos, liga: J.liga }, { tabla: null, partidos, pos: null, equipos: Number(t.slice(0, 4)) >= 2004 ? 30 : 29 }), [], t);
    assert.equal(equipos.reduce((s, e) => s + e.wins - e.losses, 0), 0, `${t}: las victorias y las derrotas no suman lo mismo`);
  }
});

test('las combinaciones de jugadores suman los quintetos que las contienen', () => {
  assert.deepEqual([...combinaciones(['a', 'b', 'c'], 2)], ['a-b', 'a-c', 'b-c']);
  const q = (ids, pts, enc) => ({ EntityId: ids, SecondsPlayed: 1200, GamesPlayed: 3, OffPoss: 50, DefPoss: 50, Points: pts, OpponentPoints: enc, FG2M: 20, FG2A: 40, Assists: 10, Turnovers: 5, OffRebounds: 5, OffFGReboundPct: 0.25, DefRebounds: 15, DefFGReboundPct: 0.75 });
  const r = agrupar([q('1-2-3-4-5', 60, 50), q('1-2-3-4-6', 50, 55)], 2, 'BOS'), duo = r.find((f) => f[1] === '1-2'), suelto = r.find((f) => f[1] === '1-5');
  assert.deepEqual([duo[2], duo[5], duo[6], duo[7], duo[8], duo[11]], [40, 110, 105, 5, 5, 50]);
  assert.deepEqual([suelto[2], suelto[7]], [20, 20]);
});

test('premios: el robot usa los mismos rasgos que el entrenamiento y las probabilidades suman 100', () => {
  const j = { age: 25, id: 'x', teamId: 'BOS', stats: { gp: 20, gs: 5, mpg: 30, ppg: 20, rpg: 5, apg: 5, spg: 1, bpg: 1, topg: 2 }, adv: { bpm: 3, obpm: 2, dbpm: 1, dws: 1, ws: 2, vorp: 1, per: 20, ws48: .15, ts: 58, rTS: 1, stlPct: 1, blkPct: 1, drebPct: 10, tovPct: 10, drtg: 110 } }, e = { abbreviation: 'BOS', gp: 25, winPct: 60, adjDef: 2, adjNet: 4 };
  const r = { ...rasgos(j, e, { pm: 40, on: 5, off: 1, onOff: 4, fiable: .4, con: [12, 8], sin: [2, 3] }, { ppg: 12, rpg: 4, apg: 3, mpg: 28, ts: 55, bpm: 0, novato: true }, { puesto: new Map([['BOS', 4]]), mejor: new Map([['BOS', 'x']]) }), vigente: 0, ganados: 1 };
  for (const k of Object.keys(FORMULAS)) {
    assert.ok(PESOS[k].rasgos.every((n) => Number.isFinite(r[n])), k);
    assert.ok(Math.abs(Object.values(PESOS[k].facetas).reduce((s, x) => s + x.parte, 0) - 100) < 1, k);
  }
  const notas = [{ id: 'a', nota: 3 }, { id: 'b', nota: 1 }, { id: 'c', nota: 2 }], pronto = probabilidades('MVP', notas, 0.2), tarde = probabilidades('MVP', notas, 1);
  assert.deepEqual(pronto.map((x) => x.id), ['a', 'c', 'b']);
  assert.ok(Math.abs(pronto.reduce((s, x) => s + x.prob, 0) - 100) < 1e-9);
  assert.ok(tarde[0].prob > pronto[0].prob, 'con más partidos jugados la fórmula debe estar más segura');
});

test('impacto: más/menos, con y sin él en la pista y victorias cuando falta', () => {
  const eq = { fga: 90, fta: 20, orb: 10, tov: 12, drb: 30, fgm: 40, ftm: 15, tpm: 10, tpa: 30, pts: 110 }, fila = (id, e, mp, pm) => [id, e, 1, mp, ...Array(14).fill(0), pm];
  const acta = (n, dif, juegaX) => ({ inicio: `2026-11-${String(n).padStart(2, '0')}`, local: 'BOS', visitante: 'NYK', ptsL: 110 + dif, ptsV: 110, prorrogas: 0, eq: { BOS: eq, NYK: eq },
    j: [...(juegaX ? [fila('x', 'BOS', 24, dif + 5)] : []), ...Array.from({ length: juegaX ? 9 : 10 }, (_, i) => fila(`b${i}`, 'BOS', juegaX ? 24 : 24, 0)), ...Array.from({ length: 10 }, (_, i) => fila(`n${i}`, 'NYK', 24, 0))] });
  const x = impactoEnElEquipo([...Array.from({ length: 8 }, (_, i) => acta(i + 1, 10, true)), acta(9, -10, false), acta(10, -10, false)]).get('x');
  assert.equal(x.pm, 8 * 15); assert.deepEqual([x.con, x.sin], [[8, 0], [0, 2]]);
  assert.ok(x.on > 0 && x.off < 0 && Math.abs(x.onOff - (x.on - x.off)) < 0.11);
});

test('premios: la regla de los 65 partidos cuenta los de 20 minutos y hasta dos de entre 15 y 20', () => {
  const acta = (min) => ({ j: [['x', 'BOS', 1, min]] }), regla = regla65([25, 20, 18, 17, 16, 9].map(acta), () => 20);
  assert.deepEqual(regla('x', 'BOS'), { cuentan: 4, margen: 4 + 62 - 65 });
  assert.deepEqual(regla('nadie', 'BOS'), { cuentan: 0, margen: -3 });
});

test('cada temporada terminada tiene su ganador en todos los premios', () => {
  const { temporadas, temporada } = leer(path.join(PUBLICO, 'estado.json'));
  for (const t of temporadas.filter((x) => x !== temporada)) {
    const filas = desdeColumnas(leer(path.join(PUBLICO, t, 'jugadores.json')));
    // El premio al jugador que más mejoró cambia de siglas según el año; en 1999-00 hubo dos mejores novatos.
    for (const p of ['MVP', 'DPOY', '6MOY', 'ROY']) assert.equal(filas.filter((j) => new RegExp(`(^|, )${p}-1(,|$)`).test(j.awards ?? '')).length, t === '1999-00' && p === 'ROY' ? 2 : 1, `${p} ${t}`);
    assert.equal(filas.filter((j) => /(^|, )NBA[123]/.test(j.awards ?? '')).length, 15, `quintetos ideales ${t}`);
  }
});

test('la carrera por los premios publicada solo nombra a jugadores con estadísticas y ordena de más a menos', () => {
  const { temporada } = leer(path.join(PUBLICO, 'estado.json')), P = leer(path.join(PUBLICO, temporada, 'premios.json')), ids = new Set(desdeColumnas(leer(path.join(PUBLICO, temporada, 'jugadores.json'))).map((j) => j.id));
  for (const [k, { lista }] of Object.entries(P.premios)) {
    if (k !== 'COTY') assert.ok(lista.length && lista.every((x) => ids.has(x.id)), k);
    if (lista[0].prob !== undefined) assert.ok(lista.every((x, i) => x.prob >= 0 && x.prob <= 100 && (!i || x.prob <= lista[i - 1].prob)), k);
    if (lista[0].margen !== undefined) assert.ok(lista.every((x) => x.margen >= 0), `${k}: hay alguien que ya no puede cumplir los 65 partidos`);
  }
});
