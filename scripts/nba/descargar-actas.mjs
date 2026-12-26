/**
 * Paso 1 del robot: calendario de la temporada y actas de los partidos terminados que falten.
 * Uso: node scripts/nba/descargar-actas.mjs
 */
import path from 'node:path';
import { acta, calendario, temporadaEspn } from './lib/espn.mjs';
import { enParalelo } from './lib/red.mjs';
import { TRABAJO, PUBLICO, escribir, escribirLineas, leer, leerLineas } from './lib/almacen.mjs';
import { EQUIPOS } from './lib/equipos.mjs';
import { shotZone, toCourt } from '../../src/lib/shotZones.ts';

export async function descargarActas() {
  const T = await temporadaEspn();
  const cal = await calendario(T.fin);
  const dir = path.join(TRABAJO, T.nombre), rutaActas = path.join(dir, 'actas.jsonl');
  const guardadas = new Map(leerLineas(rutaActas).map((a) => [a.id, a]));
  const terminados = cal.filter((p) => p.estado === 'final');
  const faltan = terminados.filter((p) => { const g = guardadas.get(p.id); return !g || g.ptsL !== p.ptsL || g.ptsV !== p.ptsV; });
  console.log(`Temporada ${T.nombre}: ${cal.length} partidos en el calendario, ${terminados.length} terminados, ${faltan.length} actas por descargar`);

  const nombres = leer(path.join(dir, 'nombres.json'), {});
  const tiros = new Map(EQUIPOS.map((e) => [e.abbr, leer(path.join(PUBLICO, T.nombre, 'tiros', `${e.abbr}.json`), { partidos: [], jugadores: {}, rival: [] })]));
  const revisar = { valores: 0, distintos: 0 };
  const nuevas = await enParalelo(faltan, async (p, i) => {
    const r = await acta(p);
    // El acta tiene que cuadrar por dentro: los puntos de los jugadores suman los del equipo.
    for (const [eq, t] of Object.entries(r.acta.eq)) {
      const suma = r.acta.j.filter((x) => x[1] === eq).reduce((s, x) => s + x[4], 0);
      if (suma !== t.pts) throw new Error(`Acta ${p.id} (${p.visitante}-${p.local}): los jugadores de ${eq} suman ${suma} puntos y el equipo ${t.pts}`);
    }
    for (const x of r.acta.j) { const c = r.control[x[0]] ?? {}; revisar.valores += 2; revisar.distintos += (c.pts ?? 0) !== x[4]; revisar.distintos += (c.fga ?? 0) !== x[6]; }
    if ((i + 1) % 100 === 0) console.log(`  ${i + 1} de ${faltan.length}`);
    return r;
  }, 5);

  for (const r of nuevas) {
    guardadas.set(r.acta.id, r.acta);
    Object.assign(nombres, r.nombres);
    if (!r.acta.cuenta) continue; // los mapas de tiro son de temporada regular
    const { local, visitante, id } = r.acta;
    for (const [eq, rival] of [[local, visitante], [visitante, local]]) {
      const t = tiros.get(eq);
      if (t.partidos.includes(id)) continue;
      t.partidos.push(id);
      for (const [j, lista] of Object.entries(r.tiros)) {
        const suyo = r.acta.j.find((x) => x[0] === j)?.[1];
        if (suyo === eq) (t.jugadores[j] ??= []).push(...lista);
        else if (suyo === rival) t.rival.push(...lista);
      }
    }
  }
  if (nuevas.length) {
    const orden = [...guardadas.values()].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id));
    escribirLineas(rutaActas, orden);
    escribir(path.join(dir, 'nombres.json'), nombres);
    for (const [eq, t] of tiros) escribir(path.join(PUBLICO, T.nombre, 'tiros', `${eq}.json`), t);
    console.log(`Actas guardadas: ${orden.length}. Control con el jugada a jugada: ${revisar.distintos} diferencias en ${revisar.valores} valores`);
  }
  // Media de la liga en cada zona: la referencia de los mapas de tiro. Cada tiro es una vez «del rival» de alguien.
  const zonas = {};
  for (const t of tiros.values()) for (const [ex, ey, dentro, valor] of t.rival) { const [x, y] = toCourt(ex, ey), z = shotZone(x, y, valor); if (z) { (zonas[z] ??= [0, 0])[1]++; zonas[z][0] += dentro; } }
  escribir(path.join(PUBLICO, T.nombre, 'tiros', 'liga.json'), { zonas });
  return { T, cal, actas: [...guardadas.values()], nombres };
}

if (process.argv[1]?.endsWith('descargar-actas.mjs')) await descargarActas();
