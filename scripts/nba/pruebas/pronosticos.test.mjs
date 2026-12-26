/** Pruebas del predictor de partidos. Uso: npm run test:datos */
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { leer, leerLineas, PUBLICO, TRABAJO } from '../lib/almacen.mjs';
import { EQUIPOS } from '../lib/equipos.mjs';
import { cargar } from '../lib/identidades.mjs';
import { direccion, leerParte } from '../lib/parte.mjs';
import { repartir } from '../lib/minutos.mjs';
import { aportes, campana, crearMotor, desdeActa, desglose, disponibles, plantillas, pronostico } from '../lib/prediccion.mjs';
import { leerLineas as leerLineasCasa } from '../lib/lineas.mjs';
import { examinar, jugadoresPorMes, linea, pesos, pronosticar, revisar } from '../lib/pronosticos.mjs';
import { alMenos, rango, reparto } from '../lib/reparto.mjs';
import { desdeColumnas } from '../lib/valorar.mjs';

const TEMPORADA = '2026-27', FIN = 2027, estado = leer(path.join(TRABAJO, 'prediccion/estado-2025-26.json')), ids = cargar(), idWeb = (e) => ids.get(e) ?? `e${e}`;
const actas = leerLineas(path.join(TRABAJO, TEMPORADA, 'actas.jsonl')).sort((a, b) => a.inicio.localeCompare(b.inicio)), sinCampo = { neutral: new Map(), idWeb, edad: () => 27 };

test('un pronóstico no cambia aunque cambie lo que pasó después', () => {
  const corte = 200, normal = examinar(crearMotor(estado), actas, FIN, sinCampo).retro;
  const otras = actas.map((a, i) => (i < corte ? a : { ...a, ptsL: a.ptsV, ptsV: a.ptsL, j: a.j.map((x) => x.map((v, k) => (k > 3 && k < 18 ? 0 : v))) }));
  const distinto = examinar(crearMotor(estado), otras, FIN, sinCampo).retro, dia = actas[corte].dia;
  for (const a of actas) if (a.dia < dia) assert.deepEqual(normal.get(a.id), distinto.get(a.id));
  assert.notDeepEqual(normal.get(actas.at(-1).id), distinto.get(actas.at(-1).id));
});

test('guardar el estado y seguir otro día da el mismo pronóstico', () => {
  const G = actas.slice(0, 150).map((a) => desdeActa(a, FIN, { id: idWeb })), motor = crearMotor(estado);
  for (const g of G) { const f = motor.previa(g, disponibles(g)); pronostico(f, pesos); motor.tras(g, f.q); }
  const otro = crearMotor(JSON.parse(JSON.stringify(motor.guardar(G.at(-1).dia)))), g = desdeActa(actas[160], FIN, { id: idWeb });
  const [a, b] = [motor, otro].map((m) => pronostico(m.previa(g, disponibles(g)), pesos));
  assert.ok(Math.abs(a.margen - b.margen) < .05 && Math.abs(a.total - b.total) < .05, `${a.margen} ${b.margen}`);
});

test('las razones suman el margen y quitar a un jugador da lo mismo en la web que en el motor', () => {
  const motor = crearMotor(estado); let g;
  for (const a of actas.slice(0, 300)) { g = desdeActa(a, FIN, { id: idWeb }); const f = motor.previa(g, disponibles(g)); pronostico(f, pesos); motor.tras(g, f.q); }
  g = desdeActa(actas[301], FIN, { id: idWeb }); const plantel = disponibles(g), f = motor.previa(g, plantel), p = pronostico(f, pesos, [-.5, 1]), d = desglose(f, pesos, [-.5, 1], p);
  assert.ok(Math.abs(d.cancha + d.descanso + d.calidad - p.margen) < 1e-9);
  const v = aportes(f, pesos), suma = (min) => min.map((l, z) => l.reduce((t, m, i) => [t[0] + m * v[z][i].margen, t[1] + m * v[z][i].total], [0, 0])), s = suma(f.min), base = [p.margen - s[1][0] + s[0][0], p.total - s[0][1] - s[1][1]];
  for (const quien of [0, 1, 2]) {
    const sin = plantel.map((l, z) => l.map((j, i) => ({ ...j, prob: z === 1 && i === quien ? 0 : 1 }))), real = pronostico(motor.previa(g, sin), pesos, [-.5, 1]);
    const w = suma(f.j.map((l, z) => repartir(l.map((j, i) => ({ minutos: j.crudo, prob: sin[z][i].prob })))));
    assert.ok(Math.abs(base[0] + w[1][0] - w[0][0] - real.margen) < 1e-6, 'margen'); assert.ok(Math.abs(base[1] + w[0][1] + w[1][1] - real.total) < 1e-6, 'total');
  }
});

test('los minutos esperados suman 240 y en campo neutral no hay ventaja de local', () => {
  const motor = crearMotor(estado), g = desdeActa(actas[0], FIN, { id: idWeb }), f = plantillas(motor.previa(g, disponibles(g)), pesos.minutos);
  for (const l of f.min) assert.ok(Math.abs(l.reduce((a, b) => a + b, 0) - 240) < .1);
  const p = (x) => pronostico(motor.previa(x, x === g ? disponibles(g) : x.plantel), pesos).margen, n = { ...g, neutral: true, plantel: disponibles(g) }, vuelta = { ...n, L: g.V, V: g.L, plantel: [...disponibles(g)].reverse() };
  assert.ok(Math.abs(p(n) + p(vuelta)) < 1e-6, 'al cambiar los lados en campo neutral el margen cambia de signo');
});

test('la campana y la línea de la casa', () => {
  assert.ok(Math.abs(campana(0) - .5) < 1e-6 && Math.abs(campana(1.96) - .975) < 1e-4 && Math.abs(campana(-1) + campana(1) - 1) < 1e-9);
  assert.deepEqual(linea({ handicap: -5, total: 220.5, mlL: -200, mlV: 170 }), { prob: .6429, margen: 5, total: 220.5 });
  assert.equal(linea(null), null);
});

test('lee el parte oficial: motivos en dos líneas, cambio de página y equipos sin entregar', () => {
  const celda = (x, y, t) => `BT\n/F1 -10 Tf\n${x} ${y} Td ${t.split(' ').map((w, i) => `${i ? '30 0 Td ' : ''}(${w.replace(/([()])/g, '\\$1')}) Tj`).join(' ')}\nET\n`;
  const pagina = (filas) => filas.map(([x, y, t]) => celda(x, y, t)).join(''), titulo = [84, 62, 'Injury Report: 01/15/26 05:30 PM'];
  const p1 = pagina([titulo, [200, 115, 'Matchup'], [23, 140, '01/15/2026'], [119, 140, '07:00 (ET)'], [200, 140, 'BOS@NYK'], [264, 140, 'Boston Celtics'], [425, 140, 'Brown, Jaylen'], [590, 140, 'Questionable'], [669, 134, 'Injury/Illness - Left Knee'], [669, 146, 'Soreness'], [425, 165, 'Doe Jr., J.D.'], [590, 165, 'Out'], [669, 165, 'Rest']]);
  const p2 = pagina([titulo, [264, 98, 'New York Knicks'], [425, 98, 'Hart, Josh'], [590, 98, 'Probable'], [669, 98, 'Illness'], [23, 120, '01/16/2026'], [119, 120, '08:00 (ET)'], [200, 120, 'MIA@CHI'], [264, 120, 'Miami Heat'], [669, 120, 'NOT YET SUBMITTED']]);
  const trozos = [], objeto = (n, cab, datos) => trozos.push(Buffer.from(`${n} 0 obj\n${cab}\n`), ...(datos ? [Buffer.from('stream\n'), datos, Buffer.from('\nendstream\n')] : []), Buffer.from('endobj\n'));
  objeto(4, '<<\n/Type/Pages\n/Count 2\n/Kids[5 0 R 7 0 R]\n>>'); [p1, p2].forEach((p, i) => { const z = zlib.deflateSync(Buffer.from(p, 'latin1')); objeto(5 + 2 * i, `<<\n/Type/Page\n/Contents ${6 + 2 * i} 0 R\n>>`); objeto(6 + 2 * i, `<<\n/Length ${z.length}\n/Filter/FlateDecode\n>>`, z); });
  const r = leerParte(Buffer.concat([Buffer.from('%PDF-1.7\n'), ...trozos]));
  assert.equal(r.emitido, '01/15/26 05:30 PM'); assert.deepEqual(r.sinEntregar, [{ dia: '2026-01-16', equipo: 'MIA' }]);
  assert.deepEqual(r.filas.map((f) => [f.dia, f.local, f.equipo, f.jugador, f.estado, f.motivo]), [['2026-01-15', 'NYK', 'BOS', 'Brown, Jaylen', 'Questionable', 'Injury/Illness - Left Knee Soreness'], ['2026-01-15', 'NYK', 'BOS', 'Doe Jr., J.D.', 'Out', 'Rest'], ['2026-01-15', 'NYK', 'NYK', 'Hart, Josh', 'Probable', 'Illness']]);
  assert.match(direccion(Date.parse('2026-12-25T22:40:00Z')), /Injury-Report_2026-12-25_05_30PM\.pdf$/);
});

// Un día inventado a partir de datos reales: los dos últimos partidos se tratan como si aún no se hubieran jugado.
const ultimas = actas.slice(-2), jugadas = actas.slice(0, -2), plantel = leer(path.join(PUBLICO, TEMPORADA, 'plantillas.json')).equipos;
const cal = desdeColumnas(leer(path.join(PUBLICO, TEMPORADA, 'calendario.json'))).map((p) => ({ ...p, dia: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(p.inicio)), cuenta: !!p.cuenta })).map((p) => (ultimas.some((u) => u.id === p.id) ? { ...p, estado: 'pendiente' } : p)).filter((p) => p.estado === 'final' || p.estado === 'pendiente');
const entrada = { T: { fin: FIN, nombre: TEMPORADA }, cal, actas: jugadas, plantillas: EQUIPOS.map((e) => plantel[e.abbr]), lesiones: { filas: [] }, idWeb, nombreWeb: (_, n) => n, pedirParte: async () => null, pedirLineas: async () => null };
const primero = ultimas[0], antes = Date.parse(primero.inicio) - 3 * 3600_000;

test('un pronóstico queda congelado cuando empieza el partido', async () => {
  const a = await pronosticar({ ...entrada, ahora: antes }), dicho = a.registro[primero.id];
  assert.ok(a.cambiado && Date.parse(dicho.calculado) < Date.parse(primero.inicio)); assert.deepEqual(revisar(a.web, cal.filter((p) => p.estado === 'pendiente'), antes), []);
  // Mismo momento, sin novedades: nada que publicar. Con una baja importante, cambia.
  const b = await pronosticar({ ...entrada, ahora: antes + 60_000, registro: a.registro, anterior: a.web }); assert.equal(b.cambiado, false); assert.equal(b.registro[primero.id].calculado, dicho.calculado);
  const estrella = a.web.proximos.find((p) => p.id === primero.id).local[0], espnId = [...ids].find(([, nba]) => nba === estrella[0])[0], baja = { filas: [{ espnId, estado: 'Out', tipo: 'Knee', detalle: 'ruled out', vuelta: '2027-10-01' }] };
  const c = await pronosticar({ ...entrada, lesiones: baja, ahora: antes + 120_000, registro: b.registro, anterior: b.web }); assert.ok(c.cambiado); assert.notEqual(c.registro[primero.id].margen, dicho.margen);
  // Ya empezado: aunque cambien los datos, lo dicho no se toca.
  const d = await pronosticar({ ...entrada, cal: cal.map((p) => (p.id === primero.id ? { ...p, estado: 'en juego' } : p)), ahora: Date.parse(primero.inicio) + 60_000, registro: c.registro, anterior: c.web });
  assert.deepEqual(d.registro[primero.id], c.registro[primero.id]); assert.equal(d.web.proximos.find((p) => p.id === primero.id).congelado, true);
  // Terminado: el marcador lo cuenta como pronóstico hecho a tiempo.
  const e = await pronosticar({ ...entrada, cal: cal.map((p) => (p.id === primero.id ? { ...p, estado: 'final' } : p)), actas: actas.filter((x) => x !== ultimas[1]), ahora: Date.parse(primero.inicio) + 4 * 3600_000, registro: d.registro, anterior: d.web });
  const fila = e.web.jugados.find((f) => f[0] === primero.id); assert.deepEqual([fila[1], fila[2], fila[3]], [1, c.registro[primero.id].prob, c.registro[primero.id].margen]);
  assert.ok(e.web.jugados.filter((f) => f[1] === 0).length === jugadas.length);
});

test('esta temporada acierta como un modelo serio', () => {
  const { retro } = examinar(crearMotor(estado), actas, FIN, sinCampo); let n = 0, bien = 0, error = 0;
  for (const a of actas) { const p = retro.get(a.id), m = a.ptsL - a.ptsV; n++; bien += (p.prob > .5) === (m > 0); error += Math.abs(p.margen - m); }
  assert.ok(bien / n > .6 && error / n < 12.5, `${(100 * bien / n).toFixed(1)} % y ${(error / n).toFixed(2)} puntos en ${n} partidos`);
});

// ── Estadísticas de cada jugador ──
const suma = (l) => l.reduce((a, b) => a + b, 0);

test('si falta un titular, sus minutos los recogen sobre todo los suplentes', () => {
  const equipo = [36, 34, 33, 30, 28, 22, 20, 16, 12, 9].map((minutos) => ({ minutos, prob: 1 })), todos = repartir(equipo), sin = repartir(equipo.map((p, i) => (i ? p : { ...p, prob: 0 })));
  assert.ok(Math.abs(suma(todos) - 240) < .05 && Math.abs(suma(sin) - 240) < .05); assert.equal(sin[0], 0); assert.ok(Math.max(...sin) <= 42);
  assert.ok(sin[8] - todos[8] > 2 * (sin[1] - todos[1]), `suplente +${(sin[8] - todos[8]).toFixed(1)}, titular +${(sin[1] - todos[1]).toFixed(1)}`);
  const duda = repartir(equipo.map((p, i) => (i ? p : { ...p, prob: .5 }))); assert.ok(duda[8] > todos[8] && duda[8] < sin[8]);
});

test('de la media a los porcentajes: suman 100, respetan la media y el rango contiene ocho de cada diez', () => {
  for (const [media, anchura] of [[24.3, [3.6, -.034]], [6.1, [1.3, .018]], [.7, [1.08, .05]], [1.4, [1.22, -.016]]]) {
    const p = reparto(media, anchura), [a, b] = rango(p); assert.ok(Math.abs(suma(p) - 1) < 1e-3); assert.ok(Math.abs(suma(p.map((x, i) => x * i)) - media) < .02);
    assert.ok(suma(p.slice(a, b + 1)) >= .8); assert.equal(alMenos(p, 0), 1); assert.ok(alMenos(p, 5) >= alMenos(p, 6));
  }
});

test('lee las líneas de la casa solo cuando «más» y «menos» van en pareja', () => {
  const apuesta = (atleta, tipo, linea, cuota) => ({ athlete: { $ref: `http://x/athletes/${atleta}?lang=en` }, type: { name: tipo }, odds: { american: { value: cuota } }, current: { target: { value: linea } }, open: { target: { value: linea } }, lastUpdated: '2026-12-26T05:17Z' });
  const l = leerLineasCasa([apuesta(1, 'Total Points', 26.5, '-120'), apuesta(1, 'Total Points', 26.5, '-106'), apuesta(2, 'Total Rebounds', 7.5, 'EVEN'), apuesta(2, 'Total Rebounds', 7.5, '-130'), apuesta(3, 'Total Assists', 4.5, '-110'), apuesta(4, '1st Half Total', 110.5, '-110'), apuesta(4, '1st Half Total', 110.5, '-110')]);
  assert.deepEqual(l.map((x) => x.slice(0, 3)), [['1', 'pts', 26.5], ['2', 'reb', 7.5]]); assert.ok(Math.abs(l[0][3] - .5146) < 1e-3 && Math.abs(l[1][3] - .4694) < 1e-3);
});

test('lo que se espera de cada jugador: suma el marcador, se congela al empezar y se examina después', async () => {
  const estrella = actas.find((a) => a.id === primero.id).j.filter((x) => x[1] === primero.local).sort((a, b) => b[3] - a[3])[0], atleta = estrella[0], id = idWeb(atleta), lineas = async (p) => (p === primero.id ? [[atleta, 'pts', 18.5, .52, 18.5, ''], [atleta, 'reb', 5.5, .48, 5.5, '']] : null);
  const a = await pronosticar({ ...entrada, ahora: antes, pedirLineas: lineas }), p = a.web.proximos.find((x) => x.id === primero.id), k = a.web.columnasJugador.indexOf('pts'); assert.deepEqual(p.lineas[id].pts, [18.5, .52]);
  // La web reparte los puntos del equipo entre sus jugadores: con los minutos del robot, la suma es el marcador previsto.
  const dichos = a.registroJugadores[primero.id].j; for (const z of [0, 1]) { const total = suma(dichos.filter((j) => j[1] === z).map((j) => j[3] * j[4])), equipo = (p.total + (z ? p.margen : -p.margen)) / 2; assert.ok(total <= equipo + .2 && total > .93 * equipo, `${total.toFixed(1)} de ${equipo}`); }
  assert.ok(p.local.every((j) => j[k] > 0 && j[k] < 50));
  // Empieza el partido y cambian los datos: lo dicho no se toca. Terminado, se compara con lo que hizo y con la línea.
  const b = await pronosticar({ ...entrada, cal: cal.map((x) => (x.id === primero.id ? { ...x, estado: 'en juego' } : x)), ahora: Date.parse(primero.inicio) + 60_000, registro: a.registro, registroJugadores: a.registroJugadores, anterior: a.web, pedirLineas: async () => { throw new Error('ya no se pide'); } }); assert.deepEqual(b.registroJugadores[primero.id], a.registroJugadores[primero.id]);
  const jugados = actas.filter((x) => x !== ultimas[1]), c = await pronosticar({ ...entrada, cal: cal.map((x) => (x.id === primero.id ? { ...x, estado: 'final' } : x)), actas: jugados, ahora: Date.parse(primero.inicio) + 4 * 3600_000, registro: b.registro, registroJugadores: b.registroJugadores, anterior: b.web });
  assert.equal(c.web.individuales.directo.partidos, 1); assert.equal(c.web.individuales.directo.estadisticas.pts.lineas, 1);
  const mes = jugadoresPorMes(c.registroJugadores, jugados, idWeb, TEMPORADA)[primero.dia.slice(0, 7)], fila = Object.fromEntries(mes.partidos[primero.id].find((f) => f[0] === id).map((v, i) => [mes.columnas[i], v])); assert.equal(fila.ptsReal, estrella[4]); assert.deepEqual(fila.lineas.pts, [18.5, .52]);
  // Los demás partidos salen de lo calculado después, marcados como tales, y solo con jugadores de esos dos equipos.
  const meses = jugadoresPorMes(c.registroJugadores, jugados, idWeb, TEMPORADA, c.retroJ), partidos = Object.assign({}, ...Object.values(meses).map((m) => m.partidos)); assert.equal(Object.keys(partidos).length, jugados.length); assert.deepEqual(Object.values(meses).flatMap((m) => m.antes), [primero.id]);
  for (const x of jugados.slice(100, 110)) { const suyos = new Set([...x.j, ...x.np].map((y) => idWeb(y[0]))); assert.ok(partidos[x.id].length >= 14 && partidos[x.id].every((f) => suyos.has(f[0]) && f[2] >= 5)); }
});

test('en esta temporada las estadísticas de jugadores se acercan más que la media de cada uno', () => {
  const { jugadores } = examinar(crearMotor(estado), actas, FIN, sinCampo); assert.ok(jugadores.actuaciones > 1000);
  for (const s of ['pts', 'reb', 'ast']) assert.ok(jugadores.errores[s].modelo < jugadores.errores[s].media, `${s}: ${JSON.stringify(jugadores.errores[s])}`);
});

test('las medias finales: entre lo que lleva y lo que se espera, con su rango, y los líderes suman 100 %', async () => {
  const { finales } = await import('../lib/final.mjs'), { leer } = await import('../lib/almacen.mjs'), w = leer(new URL('../lib/pesos-final.json', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1').replaceAll('%20', ' '));
  const media = [34, 25, 7, 5, 2, 1, .6, 3], caso = (id, x = {}) => ({ id, n: 28, momento: 30, quedan: 52, jugo: 9, media, modelo: media, ...x });
  const [igual, mejor, baja, tarde] = finales([caso('a'), caso('b', { modelo: media.map((m) => m * 1.2) }), caso('c', { modelo: null, disponible: 0 }), caso('d', { disponible: .5 })], w);
  assert.ok(Math.abs(igual.media[1] - 25) < 1.5 && igual.bajo[1] < igual.media[1] && igual.alto[1] > igual.media[1]); assert.ok(mejor.media[1] > igual.media[1]);
  assert.equal(baja.partidos, 28); assert.equal(baja.media[1], 25); assert.ok(tarde.partidos < igual.partidos && tarde.partidos > 28);
  for (let k = 0; k < 7; k++) { const t = [igual, mejor, baja, tarde].reduce((s, f) => s + f.lider[k], 0); assert.ok(t > .9 && t < 1.001, `${k}: ${t}`); }
});
