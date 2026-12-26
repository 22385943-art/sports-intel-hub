/**
 * Para aprender qué premian los votantes: cómo iba cada candidato en distintos momentos de las 30 temporadas pasadas.
 * De cada temporada se calculan las estadísticas con el 20 %, 30 %... 100 % de los partidos jugados, con las mismas fórmulas que usa la web.
 * Uso: node prediccion/premios/instantaneas.mjs <temporada> [...]   -> prediccion/datos/premios/<temporada>.json
 */
import path from 'node:path';
import { PUBLICO, TRABAJO, escribir, leer, leerLineas } from '../../scripts/nba/lib/almacen.mjs';
import { construir } from '../../scripts/nba/lib/temporada.mjs';
import { contextoRasgos, impactoEnElEquipo, rasgos } from '../../scripts/nba/lib/impacto.mjs';
import { desdeColumnas } from '../../scripts/nba/lib/valorar.mjs';

export const PARTES = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const SALIDA = path.resolve(TRABAJO, '../prediccion/datos/premios');

const nombre = (a) => `${a}-${String((a + 1) % 100).padStart(2, '0')}`;
const fichas = (t) => new Map((desdeColumnas(leer(path.join(PUBLICO, t, 'jugadores.json'), null) ?? { columnas: [], filas: [] })).map((j) => [j.id, j]));
// Temporada en la que debutó cada uno. De los que ya jugaban en 1996-97, la primera con datos, no se sabe.
const debut = new Map();
for (let i = 0; i < 10; i++) for (const [id, j] of Object.entries(leer(path.join(PUBLICO, 'carreras', `${i}.json`)).jugadores)) { const primera = j.filas.map((f) => f[0]).sort((a, b) => Number(a.slice(0, 4)) - Number(b.slice(0, 4)))[0]; if (primera !== '1996-97') debut.set(id, primera); }

for (const t of process.argv.slice(2)) {
  const actas = leerLineas(path.join(TRABAJO, 'historico/partidos', `${t}.jsonl`)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const ficha = fichas(t), antes = fichas(nombre(Number(t.slice(0, 4)) - 1));
  const previa = (id) => { const a = antes.get(id); return a && a.stats.min >= 300 ? { ppg: a.stats.ppg, rpg: a.stats.rpg, apg: a.stats.apg, mpg: a.stats.mpg, ts: a.adv.ts, bpm: a.adv.bpm, novato: debut.get(id) === nombre(Number(t.slice(0, 4)) - 1) } : null; };
  const momentos = PARTES.map((parte) => {
    const hasta = actas.slice(0, Math.round(parte * actas.length)), impacto = impactoEnElEquipo(hasta), R = construir(hasta, {
      persona: (id) => { const f = ficha.get(id); return { id, espnId: null, nombre: f?.name ?? id, pos: f?.position ?? null, edad: f?.age ?? null, novato: null, ficha: null, premios: null }; },
      equipo: (abbr) => ({ id: abbr, nombre: abbr, conferencia: null, division: null }), pbp: null, pbpEquipos: null,
    });
    const c = contextoRasgos(R), porEquipo = new Map(R.equipos.map((e) => [e.abbreviation, e]));
    return {
      parte,
      equipos: R.equipos.map((e) => ({ id: e.abbreviation, g: e.gp, pct: e.winPct, neto: e.adjNet, of: e.adjOff, de: e.adjDef })),
      jugadores: R.jugadores.filter((j) => j.stats.mpg >= 12 && j.stats.gp >= 0.4 * parte * 82 * (actas.length / 1230)).map((j) => ({
        id: j.id, n: j.name, eq: j.teamId, edad: j.age, g: j.stats.gp, valor: j.rating.value,
        r: Object.fromEntries(Object.entries(rasgos(j, porEquipo.get(j.teamId), impacto.get(j.id), previa(j.id), c)).map(([k, v]) => [k, v === null || v === undefined ? null : Number(v.toPrecision(5))])),
      })),
    };
  });
  const final = [...ficha.values()].map((j) => ({ id: j.id, gs: j.stats.gs, gp: j.stats.gp, premios: j.awards, ppg: j.stats.ppg, mpg: j.stats.mpg, bpm: j.adv.bpm, ts: j.adv.ts, min: j.stats.min }));
  escribir(path.join(SALIDA, `${t}.json`), { temporada: t, momentos, final });
  console.log(t, momentos.map((m) => m.jugadores.length).join(' '));
}
