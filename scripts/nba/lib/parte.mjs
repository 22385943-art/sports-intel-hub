/**
 * Parte oficial de lesiones de la NBA. Se publica en PDF cada 15 minutos, con la hora de la costa este en el nombre.
 * El PDF es una tabla sencilla con el texto en claro: cada palabra lleva su posición, y la columna se deduce de ella.
 */
import zlib from 'node:zlib';
import { EQUIPOS } from './equipos.mjs';

const BASE = 'https://ak-static.cms.nba.com/referee/injury/Injury-Report_';
const ESTADOS = ['Available', 'Probable', 'Questionable', 'Doubtful', 'Out'];
const porNombre = new Map(EQUIPOS.map((e) => [e.nombre, e.abbr]));

/** Palabras de una página con su posición. */
function palabras(contenido) {
  const out = []; let x = 0, y = 0;
  for (const m of contenido.matchAll(/(BT)|(-?[\d.]+) (-?[\d.]+) Td|\(((?:\\.|[^\\)])*)\) Tj/g)) {
    if (m[1]) { x = 0; y = 0; } else if (m[2] !== undefined) { x += Number(m[2]); y += Number(m[3]); }
    else out.push({ x, y, t: m[4].replace(/\\(\d{3}|.)/g, (_, c) => (c.length === 3 ? String.fromCharCode(parseInt(c, 8)) : c)) });
  }
  return out;
}
/** Contenido de cada página, en orden. */
function paginas(pdf) {
  const t = pdf.toString('latin1'), objeto = (n) => { const i = t.search(new RegExp(`(?:^|[\\r\\n])${n} 0 obj`)); return i < 0 ? '' : t.slice(i, t.indexOf('endobj', i)); };
  const inicio = (n) => { const i = t.search(new RegExp(`(?:^|[\\r\\n])${n} 0 obj`)), s = t.indexOf('stream', i), largo = Number(t.slice(i, s).match(/\/Length (\d+)/)?.[1]), d = t.startsWith('\r\n', s + 6) ? s + 8 : s + 7; return zlib.inflateSync(pdf.subarray(d, d + largo)).toString('latin1'); };
  const hijas = t.match(/\/Type\/Pages[^>]*?\/Kids\[([^\]]*)\]/)?.[1].match(/\d+(?= 0 R)/g) ?? [];
  return hijas.map((n) => inicio(objeto(n).match(/\/Contents (\d+) 0 R/)[1]));
}

/** Filas del parte: { dia, hora, visitante, local, equipo, jugador («Allen, Grayson»), estado, motivo }. `sinEntregar`: equipos que aún no lo han enviado. */
export function leerParte(pdf) {
  const filas = [], sinEntregar = []; let dia = null, hora = null, partido = null, equipo = null, emitido = null;
  for (const pagina of paginas(pdf)) {
    const w = palabras(pagina); emitido ??= w.filter((p) => p.y < 75).map((p) => p.t).join(' ').match(/(\d\d\/\d\d\/\d\d) (\d\d:\d\d) ([AP]M)/)?.slice(1).join(' ') ?? null;
    const cabecera = w.find((p) => p.t === 'Matchup')?.y ?? 76, cuerpo = w.filter((p) => p.y > cabecera + 3 && p.y < 540), lineas = [], motivos = [];
    for (const p of cuerpo.sort((a, b) => a.y - b.y || a.x - b.x)) {
      if (p.x >= 663) { const m = motivos.find((l) => Math.abs(l.y - p.y) < 2); if (m) m.t += ` ${p.t}`; else motivos.push({ y: p.y, t: p.t }); continue; }
      const l = lineas.find((q) => Math.abs(q.y - p.y) < 2) ?? lineas[lineas.push({ y: p.y, p: [], motivo: [] }) - 1]; l.p.push(p);
    }
    const celda = (l, a, b) => l.p.filter((p) => p.x >= a && p.x < b).map((p) => p.t).join(' ');
    // Un motivo largo ocupa dos líneas, por encima y por debajo de la del jugador: va con la fila más cercana.
    for (const m of motivos) lineas.reduce((a, l) => (Math.abs(l.y - m.y) < Math.abs(a.y - m.y) ? l : a), lineas[0] ?? { y: 0, motivo: [] }).motivo.push(m.t);
    for (const l of lineas) {
      const f = celda(l, 0, 115), h = celda(l, 115, 195), m = celda(l, 195, 260), e = celda(l, 260, 420), j = celda(l, 420, 585), s = celda(l, 585, 663), motivo = l.motivo.join(' ').replace(/- (?=[A-Z][a-z]+$)/, '-').trim();
      if (/^\d\d\/\d\d\/\d{4}$/.test(f)) dia = `${f.slice(6)}-${f.slice(0, 2)}-${f.slice(3, 5)}`;
      if (/^\d\d:\d\d/.test(h)) hora = h.slice(0, 5); if (/^\w{3}@\w{3}$/.test(m)) partido = m.split('@'); if (porNombre.has(e)) equipo = porNombre.get(e);
      if (/NOT YET SUBMITTED/.test(`${motivo} ${j}`)) sinEntregar.push({ dia, equipo });
      else if (ESTADOS.includes(s) && j) filas.push({ dia, hora, visitante: partido?.[0], local: partido?.[1], equipo, jugador: j.replace(/- /g, '-'), estado: s, motivo });
    }
  }
  return { emitido, filas, sinEntregar };
}

/** Nombre del archivo para un instante: cuartos de hora de la costa este. */
export function direccion(fecha) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }).formatToParts(new Date(Math.floor(fecha / 9e5) * 9e5)).map((x) => [x.type, x.value]));
  return `${BASE}${p.year}-${p.month}-${p.day}_${p.hour}_${p.minute}${p.dayPeriod}.pdf`;
}

/** Último parte publicado, buscando hacia atrás hasta tres horas. Si no hay ninguno devuelve null y se usa el de ESPN. */
export async function ultimoParte(ahora = Date.now()) {
  for (let i = 0; i <= 12; i++) {
    const r = await fetch(direccion(ahora - i * 9e5), { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (r?.ok) { try { const p = leerParte(Buffer.from(await r.arrayBuffer())); if (p.filas.length) return p; } catch (e) { console.warn(`Parte de lesiones ilegible: ${e.message}`); } }
    else if (!r) break; // sin conexión con la NBA
  }
  return null;
}
