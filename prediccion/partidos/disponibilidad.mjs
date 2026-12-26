// Mide cuántas veces juega de verdad cada categoría del parte oficial de lesiones, y cuántos minutos.
//   node prediccion/partidos/disponibilidad.mjs            enseña la medición
//   node prediccion/partidos/disponibilidad.mjs --guardar  además la escribe en scripts/nba/lib/disponibilidad.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { normalizar } from '../../scripts/nba/lib/identidades.mjs';

const RAIZ = new URL('../../', import.meta.url), lineas = (r) => (existsSync(new URL(r, RAIZ)) ? readFileSync(new URL(r, RAIZ), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const nombres = { ...JSON.parse(readFileSync(new URL('datos/historico/partidos/nombres.json', RAIZ), 'utf8')) }, nombres27 = JSON.parse(readFileSync(new URL('datos/2026-27/nombres.json', RAIZ), 'utf8'));
const partidos = new Map(), media = new Map();
for (const [ruta, N] of [['datos/historico/partidos/2025-26.jsonl', nombres], ['datos/2026-27/actas.jsonl', nombres27]]) for (const a of lineas(ruta)) {
  const jugo = new Map(a.j.filter((x) => x[3] > 0).map((x) => [`${normalizar(N[x[0]])}|${x[1]}`, x[3]])), temporada = ruta.slice(-13, -6);
  partidos.set(`${a.dia}|${a.visitante}@${a.local}`, { jugo, temporada });
  for (const [k, m] of jugo) { const c = `${temporada}|${k}`, t = media.get(c) ?? [0, 0]; t[0] += m; t[1]++; media.set(c, t); }
}
const cuenta = {}, sinPartido = new Set(); let filas = 0;
for (const p of lineas('prediccion/datos/partes.jsonl')) for (const f of p.filas) {
  const g = partidos.get(`${f.dia}|${f.visitante}@${f.local}`); if (!g) { sinPartido.add(`${f.dia} ${f.visitante}@${f.local}`); continue; }
  const [h, m] = f.hora.split(':').map(Number), mismoDia = f.dia === p.dia; if (mismoDia && (h % 12) * 60 + m < 330) continue; // a las 17:30 ya había empezado
  const nombre = normalizar(f.jugador.split(', ').reverse().join(' ')), k = `${nombre}|${f.equipo}`, t = media.get(`${g.temporada}|${k}`), min = g.jugo.get(k), mpp = t ? t[0] / t[1] : 0;
  filas++; for (const grupo of [mpp >= 15 ? 'rotacion' : 'resto', 'todos']) { const c = (((cuenta[mismoDia ? 'mismoDia' : 'vispera'] ??= {})[f.estado] ??= {})[grupo] ??= { n: 0, juega: 0, razon: 0 }); c.n++; if (min) { c.juega++; c.razon += min / mpp; } }
}
console.log(filas, 'avisos;', sinPartido.size, 'partidos del parte sin acta:', [...sinPartido].slice(0, 6).join(', '));
const tabla = {};
for (const [cuando, e] of Object.entries(cuenta)) for (const [estado, g] of Object.entries(e)) for (const [grupo, c] of Object.entries(g)) {
  console.log(cuando.padEnd(9), estado.padEnd(13), grupo.padEnd(9), `juega ${c.juega}/${c.n} = ${(100 * c.juega / c.n).toFixed(1)} %`, c.juega ? `minutos ${(100 * c.razon / c.juega).toFixed(0)} % de su media` : '');
  if (grupo === 'rotacion') ((tabla[cuando] ??= {})[estado] = { avisos: c.n, juega: +(c.juega / c.n).toFixed(3), minutos: c.juega ? +(c.razon / c.juega).toFixed(3) : null });
}
if (process.argv.includes('--guardar')) writeFileSync(new URL('scripts/nba/lib/disponibilidad.json', RAIZ), JSON.stringify({ fuente: 'Partes oficiales de la NBA de las 17:30 (hora del este) comparados con las actas', desde: lineas('prediccion/datos/partes.jsonl').map((p) => p.dia).sort()[0], hasta: lineas('prediccion/datos/partes.jsonl').map((p) => p.dia).sort().at(-1), grupo: 'jugadores de 15 minutos o más por partido', partes: lineas('prediccion/datos/partes.jsonl').length, ...tabla }, null, 1));
