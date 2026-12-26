/**
 * Construye las 30 temporadas anteriores (1996-97 a 2025-26) con el mismo cálculo que la actual.
 * Las métricas avanzadas de los jugadores (PER, BPM, VORP, Win Shares...) son las publicadas por Basketball-Reference (data/raw_manual).
 * Uso: node scripts/nba/historico/construir.mjs [1996-97 ...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLICO, TRABAJO, escribir, leer, leerLineas } from '../lib/almacen.mjs';
import { comprobar } from '../lib/comprobar.mjs';
import { porIdNba } from '../lib/equipos.mjs';
import { nombreTemporada } from '../lib/espn.mjs';
import { normalizar } from '../lib/identidades.mjs';
import { construir } from '../lib/temporada.mjs';
import { enColumnas } from '../lib/valorar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(TRABAJO, 'historico');

/** Nombre, siglas y conferencia de cada franquicia en su época. */
export function equiposDeEpoca(fin) {
  const cambios = {
    1610612751: fin <= 2012 && ['NJN', 'New Jersey Nets'], 1610612760: fin <= 2008 && ['SEA', 'Seattle SuperSonics'], 1610612763: fin <= 2001 && ['VAN', 'Vancouver Grizzlies'],
    1610612766: (fin <= 2002 && ['CHH', 'Charlotte Hornets']) || (fin <= 2014 && ['CHA', 'Charlotte Bobcats']), 1610612764: fin <= 1997 && ['WAS', 'Washington Bullets'], 1610612746: fin <= 2015 && ['LAC', 'Los Angeles Clippers'],
    1610612740: ((fin === 2006 || fin === 2007) && ['NOK', 'New Orleans/Oklahoma City Hornets']) || (fin <= 2013 && ['NOH', 'New Orleans Hornets']),
  };
  return new Map([...porIdNba.values()].map((e) => {
    const [abbr, nombre] = cambios[e.id] || [e.abbr, e.nombre];
    // Nueva Orleans jugó en el Este sus dos primeras temporadas; las divisiones actuales existen desde 2004-05.
    return [abbr, { id: e.id, nombre, conferencia: e.id === '1610612740' && fin <= 2004 ? 'East' : e.conferencia, division: fin >= 2005 ? e.division : null }];
  }));
}

const numero = (x) => (x === undefined || x === '' ? null : Number.isFinite(Number(x)) ? Number(x) : null);
/** Tabla oficial de avanzadas. De quien pasó por varios equipos se queda con la fila del total, que es la de más minutos. */
function leerOficial(temporada) {
  const lineas = fs.readFileSync(path.join(RAIZ, 'data/raw_manual', `${temporada}.csv`), 'utf8').split(/\r?\n/).filter(Boolean), cab = lineas[0].split(',').map((x) => x.replace(/[^\x20-\x7e]/g, '').trim()); // alguna cabecera trae la flecha de ordenar («MP▼»)
  const porId = new Map();
  for (const l of lineas.slice(1)) {
    const c = l.split(','), r = Object.fromEntries(cab.map((k, i) => [k, c[i]]));
    if (!r.Player || r.Player === 'Player' || r.Player === 'League Average') continue;
    const clave = r['Player-additional'] || r.Rk, antes = porId.get(clave); // en 2018-19 no viene el identificador, pero sí el número de orden
    if (!antes || Number(r.MP) > Number(antes.MP)) porId.set(clave, r);
  }
  return [...porId.values()];
}

/**
 * Empareja la tabla oficial con las actas. En las actas los minutos vienen sin segundos y faltan las apariciones de menos
 * de un minuto, así que el oficial siempre tiene unos pocos partidos y minutos más.
 */
function emparejar(oficiales, nuestros) {
  const pareja = new Map(), libres = new Set(oficiales);
  for (const x of oficiales) { x.n = normalizar(x.Player); x.G = Number(x.G); x.MP = Number(x.MP); }
  for (const x of nuestros) x.n = normalizar(x.nombre);
  const orden = (n) => n.split(' ').sort().join(' '), fin = (n) => n.split(' ').at(-1), ini = (n) => n.split(' ')[0];
  const cerca = (o, n) => o.G - n.g >= -1 && o.G - n.g <= 3 + 0.15 * n.g && o.MP - n.mp >= -15 && o.MP - n.mp <= 1.1 * o.G + 10;
  const pasada = (mismo) => {
    for (const n of nuestros) {
      if (pareja.has(n.id)) continue;
      const c = [...libres].filter((o) => mismo(o, n) && cerca(o, n));
      if (c.length === 1) { pareja.set(n.id, c[0]); libres.delete(c[0]); }
    }
  };
  pasada((o, n) => orden(o.n) === orden(n.n));
  pasada((o, n) => fin(o.n) === fin(n.n) || ini(o.n) === ini(n.n)); // apodos y cambios de nombre: «Ron Artest», «Slava» o «Stanislav» Medvedenko
  pasada((o, n) => Math.abs(o.G - n.g) <= 1 && n.mp > 300);
  // Muchas apariciones de segundos: no cuadran los partidos, pero el nombre es idéntico y único en los dos lados.
  for (const n of nuestros) { const c = [...libres].filter((o) => o.n === n.n && o.MP >= n.mp - 15); if (!pareja.has(n.id) && c.length === 1 && nuestros.filter((x) => x.n === n.n).length === 1) { pareja.set(n.id, c[0]); libres.delete(c[0]); } }
  return { pareja, sobran: [...libres] };
}

/** «MVP-1CPOY-4ASNBA1» (así llega, sin separadores) -> «MVP-1, CPOY-4, AS, NBA1». */
const PREMIO = /(MVP|DPOY|6MOY|MIP|ROY|CPOY)-(\d+?)(?=MVP|DPOY|6MOY|MIP|ROY|CPOY|AS|NBA|DEF|$)|AS|NBA[123]|DEF[12]/g;
const premiosSueltos = (texto) => String(texto ?? '').replace(/[^A-Z0-9-]/g, '').match(PREMIO) ?? [];
const EXTRA = leer(path.join(path.dirname(fileURLToPath(import.meta.url)), 'premios.json'));

const nombres = leer(path.join(DIR, 'partidos', 'nombres.json'));
// Las actas quitan los acentos; las posesiones los traen (Dončić, Jokić). Vale el nombre más reciente.
for (const f of fs.readdirSync(path.join(DIR, 'posesiones')).sort()) for (const j of leer(path.join(DIR, 'posesiones', f)).jugadores) if (j.nombre) nombres[j.id] = j.nombre;
const pedidas = process.argv.slice(2), todas = Array.from({ length: 30 }, (_, i) => 1997 + i);
// Primera temporada de cada jugador. Las actas empiezan en 1996-97: hasta 1999-00 no se puede asegurar quién debuta.
const debut = new Map();
for (const fin of todas) for (const l of leerLineas(path.join(DIR, 'partidos', `${nombreTemporada(fin)}.jsonl`))) for (const x of l.j) if (!debut.has(x[0])) debut.set(x[0], fin);
let mal = 0;
for (const fin of todas) {
  const t = nombreTemporada(fin);
  if (pedidas.length && !pedidas.includes(t)) continue;
  const actas = leerLineas(path.join(DIR, 'partidos', `${t}.jsonl`)), pos = leer(path.join(DIR, 'posesiones', `${t}.json`)), epoca = equiposDeEpoca(fin), porId = new Map([...epoca].map(([abbr, e]) => [e.id, abbr]));
  const sumas = new Map();
  for (const a of actas) for (const x of a.j) { const s = sumas.get(x[0]) ?? sumas.set(x[0], { id: x[0], nombre: nombres[x[0]], g: 0, mp: 0, pts: 0 }).get(x[0]); s.g++; s.mp += x[3]; s.pts += x[4]; }
  const { pareja, sobran } = emparejar(leerOficial(t), [...sumas.values()]);
  const sin = [...sumas.values()].filter((s) => !pareja.has(s.id));
  const sinFaltas = pos && pos.equipos[0].faltasRecibidas < 100; // antes de 2004-05 no se apuntaban
  if (sinFaltas) for (const j of pos.jugadores) { j.faltasRecibidas = null; j.cargas = null; }
  const extra = Object.entries(EXTRA[t] ?? {}).flatMap(([premio, gente]) => gente.map((n) => [normalizar(n), premio]));
  const sinDueno = extra.filter(([n]) => ![...sumas.values()].some((s) => normalizar(s.nombre) === n));
  if (sinDueno.length) { console.log(`${t}: premiados sin encontrar: ${sinDueno.map(([n, p]) => `${n} (${p})`).join(', ')}`); mal++; }
  const persona = (id) => {
    const o = pareja.get(id), premios = [...new Set([...premiosSueltos(o?.Awards), ...extra.filter(([n]) => n === normalizar(nombres[id])).map(([, p]) => p)])];
    return { id, espnId: null, nombre: nombres[id], pos: o?.Pos || null, edad: numero(o?.Age), novato: fin >= 2000 ? debut.get(id) === fin : null, ficha: null, premios: premios.join(', ') || null };
  };
  const oficial = (f) => {
    const o = pareja.get(f.id); if (!o) return null;
    const m = { g: o.G, gs: numero(o.GS), mp: numero(o.MP), per: numero(o.PER), usg: numero(o['USG%']), astPct: numero(o['AST%']), orbPct: numero(o['ORB%']), drbPct: numero(o['DRB%']), trbPct: numero(o['TRB%']), stlPct: numero(o['STL%']), blkPct: numero(o['BLK%']), tovPct: numero(o['TOV%']),
      ows: numero(o.OWS), dws: numero(o.DWS), ws: numero(o.WS), ws48: numero(o['WS/48']), obpm: numero(o.OBPM), dbpm: numero(o.DBPM), bpm: numero(o.BPM), vorp: numero(o.VORP) };
    return Object.fromEntries(Object.entries(m).filter(([k, v]) => v !== null && (!['mp', 'g'].includes(k) || v > 0)));
  };
  const pbpEquipos = pos ? new Map(pos.equipos.map((e) => [porId.get(e.id), { propio: e, rival: pos.rivales.find((r) => r.id === e.id) }])) : null;
  const R = construir(actas, { persona, equipo: (abbr) => epoca.get(abbr), pbp: pos ? new Map(pos.jugadores.map((j) => [j.id, j])) : null, pbpEquipos, oficial });
  const fallos = comprobar(R, { tabla: null, partidos: actas.length, pos: null, equipos: epoca.size - (fin <= 2004 ? 1 : 0) });
  console.log(`${t}: ${actas.length} partidos, ${R.jugadores.length} jugadores, sin dato oficial ${sin.length}${sin.length ? ` (${sin.slice(0, 6).map((s) => `${s.nombre} ${s.g}p ${Math.round(s.mp)}m`).join(', ')})` : ''}, sobran ${sobran.filter((o) => Number(o.MP) > 0).length}${fallos.length ? `\n   NO CUADRA: ${fallos.join(' · ')}` : ''}`);
  if (fallos.length) { mal++; continue; }
  const dir = path.join(PUBLICO, t), cab = { temporada: t, liga: R.liga, fuente: 'NBA, Basketball-Reference y pbpstats.com' };
  escribir(path.join(dir, 'jugadores.json'), { ...cab, ...enColumnas(R.jugadores) });
  escribir(path.join(dir, 'equipos.json'), { ...cab, ...enColumnas(R.equipos) });
}
process.exit(mal ? 1 : 0);
