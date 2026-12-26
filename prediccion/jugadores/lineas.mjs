// Descarga las líneas de jugador de DraftKings (puntos, rebotes, asistencias...) que ESPN conserva de los partidos ya
// jugados. Solo sirven para comparar: el modelo no aprende de ellas. Se puede cortar y seguir otro día.
//
//   node prediccion/jugadores/lineas.mjs 2026-04-11 2026-06-30     de esa fecha a esa otra
//   node prediccion/jugadores/lineas.mjs 2026-10-20                hasta hoy
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pedirJSON } from '../../scripts/nba/lib/red.mjs';
import { lineasDe } from '../../scripts/nba/lib/lineas.mjs';

const FICHERO = fileURLToPath(new URL('../datos/lineas-jugadores.jsonl', import.meta.url)), espera = (ms) => new Promise((s) => setTimeout(s, ms));
mkdirSync(new URL('../datos/', import.meta.url), { recursive: true });
const [desde, hasta = new Date().toISOString().slice(0, 10)] = process.argv.slice(2), hechos = new Set(existsSync(FICHERO) ? readFileSync(FICHERO, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);
const dias = []; for (let t = Date.parse(desde); t <= Date.parse(hasta); t += 864e5) dias.push(new Date(t).toISOString().slice(0, 10));
const cola = []; let n = 0, sin = 0;
for (const d of dias) { const j = await pedirJSON(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d.replaceAll('-', '')}`); for (const e of j.events ?? []) if (e.status.type.completed && !hechos.has(e.id)) cola.push({ id: e.id, dia: d, inicio: e.date }); await espera(120); }
console.log(`${cola.length} partidos por descargar`);
await Promise.all([0, 1, 2].map(async () => { while (cola.length) { const p = cola.shift(), l = await lineasDe(p.id).catch(() => null); if (l?.length) { appendFileSync(FICHERO, JSON.stringify({ ...p, l }) + '\n'); n++; } else sin++; await espera(250); } }));
console.log(`${n} con líneas, ${sin} sin ellas`);
