/**
 * Estadística por posesiones de las temporadas pasadas (pbpstats la tiene desde 2000-01). Se descarga una sola vez.
 * Va despacio a propósito: es un servicio gratuito. Uso: node scripts/nba/historico/descargar-posesiones.mjs [primera] [última]
 */
import path from 'node:path';
import { TRABAJO, escribir, leer } from '../lib/almacen.mjs';
import { nombreTemporada } from '../lib/espn.mjs';
import { descargar } from '../lib/pbpstats.mjs';
import { esperar } from '../lib/red.mjs';

const [desde = 2001, hasta = 2026] = process.argv.slice(2).map(Number);
for (let fin = hasta; fin >= desde; fin--) {
  const t = nombreTemporada(fin), ruta = path.join(TRABAJO, 'historico', 'posesiones', `${t}.json`);
  if (leer(ruta)) continue;
  try { const d = await descargar(t); escribir(ruta, d); console.log(`${t}: ${d.jugadores.length} jugadores, ${d.equipos.length} equipos`); } catch (e) { console.error(`${t}: ${e.message}`); await esperar(20_000); }
  await esperar(4000);
}
