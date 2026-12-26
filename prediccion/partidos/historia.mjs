// Carga los partidos históricos y los pasa por el motor. Lo comparten aprender.mjs y simular.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { crearMotor, desdeActa, disponibles, plantillas } from '../../scripts/nba/lib/prediccion.mjs';
import { desdeColumnas } from '../../scripts/nba/lib/valorar.mjs';

const RAIZ = new URL('../../', import.meta.url);
export const temporada = (fin) => `${fin - 1}-${String(fin % 100).padStart(2, '0')}`;
const lineas = (u) => (existsSync(u) ? readFileSync(u, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

export function partidos(desde, hasta) {
  const todos = [];
  for (let fin = desde; fin <= hasta; fin++) for (const carpeta of ['partidos', 'playoffs']) for (const a of lineas(new URL(`datos/historico/${carpeta}/${temporada(fin)}.jsonl`, RAIZ))) todos.push(desdeActa(a, fin));
  return todos.sort((a, b) => a.dia - b.dia || a.id.localeCompare(b.id));
}
/** Edad de cada jugador en cada temporada. */
export function edades(desde, hasta) {
  const e = new Map();
  for (let fin = desde; fin <= hasta; fin++) e.set(fin, new Map(desdeColumnas(JSON.parse(readFileSync(new URL(`public/data/temporadas/${temporada(fin)}/jugadores.json`, RAIZ), 'utf8'))).map((j) => [j.id, j.age])));
  return e;
}
/** Líneas de cierre: {partido: [margen esperado del local, total, probabilidad del local]}. */
export const cierres = () => JSON.parse(readFileSync(new URL('prediccion/datos/cierres.json', RAIZ), 'utf8'));

/** Recorre los partidos. `minutos`: pesos para repartir los minutos; sin ellos solo se recoge lo necesario para aprenderlos. */
export function recorrer(G, edad, minutos, motor = crearMotor()) {
  const F = G.map((g) => {
    const f = motor.previa(g, disponibles(g), (id) => edad.get(g.fin)?.get(id));
    if (minutos) plantillas(f, minutos);
    motor.tras(g, f.q);
    if (minutos) for (const l of f.j) for (const p of l) delete p.t; // ya sumado en f.q: fuera, que ocupa mucho
    return f;
  });
  return { F, motor };
}
