// Descarga el parte oficial de lesiones de las 17:30 (hora de la costa este) de cada día con partidos y lo guarda ya leído.
// Sirve para medir cuántas veces juega de verdad un «questionable», un «probable» o un «doubtful».
//   node prediccion/partidos/partes.mjs 2025-12-01 2026-12-25
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { leerParte } from '../../scripts/nba/lib/parte.mjs';

const RUTA = new URL('../datos/partes.jsonl', import.meta.url), [desde, hasta] = process.argv.slice(2), espera = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(new URL('../datos/', import.meta.url), { recursive: true });
const ya = new Set(existsSync(RUTA) ? readFileSync(RUTA, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).dia) : []);
let bien = 0, sin = 0;
for (let t = Date.parse(desde); t <= Date.parse(hasta); t += 864e5) {
  const dia = new Date(t).toISOString().slice(0, 10); if (ya.has(dia) || /-0[6-9]-/.test(dia)) continue;
  const r = await fetch(`https://ak-static.cms.nba.com/referee/injury/Injury-Report_${dia}_05_30PM.pdf`, { signal: AbortSignal.timeout(20000) }).catch((e) => ({ status: e.name }));
  if (r.status === 200) { const p = leerParte(Buffer.from(await r.arrayBuffer())); appendFileSync(RUTA, `${JSON.stringify({ dia, ...p })}\n`); bien++; } else { sin++; if (sin < 12 || r.status !== 403) console.log(dia, r.status); }
  await espera(600);
}
console.log(`${bien} partes nuevos, ${sin} días sin parte`);
