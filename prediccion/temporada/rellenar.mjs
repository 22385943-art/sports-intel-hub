// Evolución de la temporada en curso desde el primer día: calcula cada lunes lo que se habría proyectado entonces, solo con
// lo que se sabía. Esos puntos quedan marcados como calculados después; desde que el robot está en marcha, añade el suyo cada día.
//   node prediccion/temporada/rellenar.mjs
import path from 'node:path';
import { PUBLICO, TRABAJO, escribir, leer, leerLineas } from '../../scripts/nba/lib/almacen.mjs';
import { cargar } from '../../scripts/nba/lib/identidades.mjs';
import { crearMotor, desdeActa, disponibles, pronostico } from '../../scripts/nba/lib/prediccion.mjs';
import { pesos } from '../../scripts/nba/lib/pronosticos.mjs';
import { SIGLAS } from '../../scripts/nba/lib/proyecciones.mjs';
import { simular } from '../../scripts/nba/lib/simulacion.mjs';
import { desdeColumnas } from '../../scripts/nba/lib/valorar.mjs';
import { fechaEste, nombreTemporada } from '../../scripts/nba/lib/espn.mjs';
import { escenario, momento } from './congelar.mjs';

const T = leer(path.join(PUBLICO, 'estado.json')).temporada, fin = Number(T.slice(0, 4)) + 1, dir = path.join(PUBLICO, T), VECES = 20000, ids = cargar(), idWeb = (e) => ids.get(e) ?? `e${e}`, num = (d) => Math.round(Date.parse(d) / 864e5), texto = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const cal = desdeColumnas(leer(path.join(dir, 'calendario.json'))), neutral = new Map(cal.map((p) => [p.id, p.neutral])), actas = leerLineas(path.join(TRABAJO, T, 'actas.jsonl')), edadDe = new Map(Object.values(leer(path.join(dir, 'plantillas.json')).equipos).flatMap((e) => e.jugadores).map((j) => [j.id, j.edad])), edad = (id) => edadDe.get(id);
const orden = (a, b) => a.dia - b.dia || a.id.localeCompare(b.id), todos = actas.map((a) => ({ ...desdeActa(a, fin, { neutral: neutral.get(a.id), id: idWeb }), cuenta: a.cuenta })).sort(orden), hechos = new Set(todos.map((g) => g.id));
const regular = [...todos.filter((g) => g.tipo === 'regular' && g.cuenta), ...cal.filter((p) => p.tipo === 'regular' && p.cuenta && !hechos.has(p.id) && p.estado !== 'aplazado').map((p) => ({ id: p.id, fin, dia: num(fechaEste(p.inicio)), L: p.local, V: p.visitante, neutral: !!p.neutral, tipo: 'regular' }))].sort(orden);
const motor = crearMotor(leer(path.join(TRABAJO, 'prediccion', `estado-${nombreTemporada(fin - 1)}.json`))), sesgo = [...pesos.sesgo.inicial], jugados = new Map(SIGLAS.map((s) => [s, []])), puntos = [], primero = regular[0].dia;
const foto = (dia) => { const inicio = dia < primero, m = { ...momento({ motor, fin, dia, regular, jugados, edad, sesgo, inicio }), dia, jugados: todos.filter((g) => g.dia <= dia && g.tipo === 'regular' && g.cuenta) }, o = simular(escenario(m), { veces: VECES, semilla: fin }), r = (l, n, d) => [...l].map((x) => Number((x / n).toFixed(d))); puntos.push([texto(dia), 1, r(o.victorias, VECES, 1), r(o.playoffs, VECES, 4), r(o.titulo, VECES, 4)]); };
let sig = primero - 1; const lunes = (d) => { let x = d + 1; while (new Date(x * 864e5).getUTCDay() !== 1) x++; return x; };
for (const g of todos) {
  while (g.dia > sig) { foto(sig); sig = lunes(sig); }
  const f = motor.previa(g, disponibles(g), edad); pronostico(f, pesos, sesgo); motor.tras(g, f.q); if (g.cuenta && g.tipo === 'regular') { jugados.get(g.L).push(g); jugados.get(g.V).push(g); }
}
const ruta = path.join(dir, 'proyecciones-historia.json'), h = leer(ruta, { equipos: SIGLAS, columnas: ['dia', 'despues', 'victorias', 'playoffs', 'titulo'], puntos: [] }), vivos = h.puntos.filter((x) => !x[1]);
h.puntos = [...puntos.filter((x) => !vivos.some((v) => v[0] <= x[0])), ...vivos].sort((a, b) => a[0].localeCompare(b[0])); escribir(ruta, h);
console.log(h.puntos.map((p) => `${p[0]}${p[1] ? '*' : ''}: ${SIGLAS.map((s, i) => [s, p[4][i]]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s, x]) => `${s} ${(100 * x).toFixed(0)}`).join(' ')}`).join('\n'));
