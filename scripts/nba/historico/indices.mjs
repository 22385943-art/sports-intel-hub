/**
 * Índices de las temporadas terminadas, a partir de los archivos ya publicados:
 *   public/data/temporadas/carreras/<0-9>.json   temporada a temporada de cada jugador (repartido por la última cifra de su identificador)
 *   public/data/temporadas/records.json          mejores temporadas y carreras de cada métrica avanzada desde 1996-97, y la cifra normal en cada nivel de jugador
 *   public/data/temporadas/franquicias.json      temporada a temporada de cada franquicia desde 1996-97, sus Finales desde 1947 y las mejores temporadas de sus jugadores
 *   public/data/temporadas/juegos.json           equipos y logros de cada jugador y promociones de novatos, para los juegos
 *   public/data/temporadas/curvas.json           temporada a temporada de toda la liga en pocas columnas, para las curvas de desarrollo
 *   datos/nombres-historicos.json                para reconocer a quien está en plantilla y todavía no ha debutado esta temporada
 * El robot los rehace solo al empezar una temporada nueva. A mano: node scripts/nba/historico/indices.mjs [último año, p. ej. 2026]
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PUBLICO, TRABAJO, escribir, leer } from '../lib/almacen.mjs';
import { CIFRAS, filaDe, mediasDe } from '../lib/curvas.mjs';
import { EQUIPOS } from '../lib/equipos.mjs';
import { nombreTemporada } from '../lib/espn.mjs';
import { normalizar } from '../lib/identidades.mjs';
import { desdeColumnas } from '../lib/valorar.mjs';

const COLUMNAS = ['temporada', 'equipo', 'edad', 'gp', 'gs', 'mpg', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'topg', 'fgPct', 'threePct', 'ftPct', 'ts', 'usg', 'per', 'bpm', 'obpm', 'dbpm', 'ws', 'vorp', 'ovr', 'premios'];
/** Sumas de toda la carrera: con ellas la web calcula medias y porcentajes exactos. */
const TOTALES = ['gp', 'min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta'];

// ── Récords ────────────────────────────────────────────────────────────────────
// Mínimos de una temporada (para 82 partidos): los mismos que usa la web en src/services/sports/nba/metrics.ts.
const minutos = (j, parte) => j.stats.min >= 1500 * parte, canastas = (j, parte) => j.totals.fgm >= 300 * parte;
// Mínimos de una carrera: 15.000 minutos (Basketball-Reference) o 2.000 canastas (NBA).
const conMinutos = (c, k) => (c.pesos[k] ?? 0) >= 15000, conCanastas = (c) => c.fgm >= 2000;
const media = (k) => (c) => (c.pesos[k] ? c.sumas[k] / c.pesos[k] : null);
const METRICAS = {
  si: { decimales: 0, vale: minutos, carrera: media('si'), valeCarrera: conMinutos },
  bpm: { vale: minutos, carrera: media('bpm'), valeCarrera: conMinutos },
  per: { vale: minutos, carrera: media('per'), valeCarrera: conMinutos },
  vorp: { carrera: (c) => c.vorp },
  ws: { carrera: (c) => c.ws },
  ws48: { decimales: 3, vale: minutos, carrera: (c) => (48 * c.ws) / c.min, valeCarrera: conMinutos },
  netRtg: { vale: minutos, carrera: media('netRtg'), valeCarrera: conMinutos },
  onOff: { vale: minutos, carrera: media('onOff'), valeCarrera: conMinutos },
  usg: { vale: minutos, carrera: media('usg'), valeCarrera: conMinutos },
  astPct: { vale: minutos, carrera: media('astPct'), valeCarrera: conMinutos },
  ts: { vale: canastas, carrera: (c) => (100 * c.pts) / (2 * (c.fga + 0.44 * c.fta)), valeCarrera: conCanastas },
  efg: { vale: canastas, carrera: (c) => (100 * (c.fgm + 0.5 * c.tpm)) / c.fga, valeCarrera: conCanastas },
};
// Qué cifra es normal en cada nivel: la mediana de todas las temporadas de ese tipo de jugador.
const NIVELES = { rotacion: (j, parte) => j.stats.mpg >= 15 && j.stats.gp >= 33 * parte, allStar: (j) => /(^|, )AS(,|$)/.test(j.awards ?? ''), allNba: (j) => /(^|, )NBA\d/.test(j.awards ?? ''), mvp: (j) => /(^|, )MVP-1(,|$)/.test(j.awards ?? '') };
const mediana = (l) => { const o = [...l].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const redondo = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

// ── Juegos ─────────────────────────────────────────────────────────────────────
const premio = (texto) => (j) => new RegExp(`(^|, )${texto}(,|$)`).test(j.awards ?? ''), media41 = (k, minimo) => (j, parte) => j.stats.gp >= 41 * parte && j.stats[k] >= minimo;
/** Lo que un jugador puede haber conseguido en una temporada terminada. Las medias piden la mitad de los partidos; los porcentajes, el mínimo oficial. */
const LOGROS = {
  mvp: premio('MVP-1'), dpoy: premio('DPOY-1'), roy: premio('ROY-1'), smoy: premio('6MOY-1'), mip: premio('MIP-1'), nba: premio('NBA\\d'), def: premio('DEF\\d'), as: premio('AS'),
  p20: media41('ppg', 20), r10: media41('rpg', 10), a7: media41('apg', 7), s2: media41('spg', 2), b2: media41('bpg', 2),
  t200: (j) => j.totals.tpm >= 200, t40: (j, parte) => j.totals.tpm >= 82 * parte && j.stats.threePct >= 40, l90: (j, parte) => j.totals.ftm >= 125 * parte && j.stats.ftPct >= 90, c50: (j, parte) => j.totals.fgm >= 300 * parte && j.stats.fgPct >= 50,
};
/** [1997, 1998, 2003] → "97-98 03" */
const tramos = (anios) => anios.reduce((l, a) => { const u = l.at(-1); if (u && u[1] === a - 1) u[1] = a; else l.push([a, a]); return l; }, []).map(([a, b]) => [...new Set([a, b])].map((x) => String(x).slice(2)).join('-')).join(' ');

// ── Curvas de desarrollo ───────────────────────────────────────────────────────
const DE_CURVA = [['id'], ['fin'], ['edad'], ['partidos'], ['minutos'], ['bpm', 1], ...CIFRAS.map((k) => [k, 2]), ['ts', 1], ['estrella']];

// ── Franquicias ────────────────────────────────────────────────────────────────
const DE_FRANQUICIA = ['temporada', 'siglas', 'nombre', 'v', 'd', 'offRtg', 'defRtg', 'netRtg', 'adjNet', 'pace', 'ovr', 'puestoOff', 'puestoDef', 'puestoNet'];
/** Nombres antiguos de las franquicias actuales. Los Bullets campeones de 1948, los Stags y los Capitols desaparecieron. */
const ANTES = { 'Philadelphia Warriors': 'GSW', 'San Francisco Warriors': 'GSW', 'Minneapolis Lakers': 'LAL', 'Syracuse Nationals': 'PHI', 'Rochester Royals': 'SAC', 'Fort Wayne Pistons': 'DET', 'St. Louis Hawks': 'ATL', 'Washington Bullets': 'WAS', 'Seattle SuperSonics': 'OKC', 'New Jersey Nets': 'BKN' };
const HOY = Object.fromEntries(EQUIPOS.map((e) => [e.nombre, e.abbr])), franquicia = (nombre, anio) => HOY[nombre] ?? ANTES[nombre] ?? (nombre === 'Baltimore Bullets' && anio >= 1964 ? 'WAS' : null);

/** Final de una temporada seguida por el robot, sacada de su calendario. Las anteriores están en finales.json. */
function finalDelCalendario(fin) {
  const c = leer(path.join(PUBLICO, nombreTemporada(fin), 'calendario.json')), victorias = {};
  for (const g of c ? desdeColumnas(c) : []) if (g.tipo === 'playoffs' && g.estado === 'final' && /^NBA Finals/.test(g.nota ?? '')) { const gana = g.ptsL > g.ptsV ? g.local : g.visitante; victorias[g.local] ??= 0; victorias[g.visitante] ??= 0; victorias[gana]++; }
  const [campeon, finalista] = Object.keys(victorias).sort((a, b) => victorias[b] - victorias[a]), nombre = (s) => EQUIPOS.find((e) => e.abbr === s).nombre;
  return victorias[campeon] === 4 ? [fin, nombre(campeon), nombre(finalista), `4-${victorias[finalista]}`] : null;
}

function finalesHasta(ultima) {
  const filas = leer(new URL('./finales.json', import.meta.url)).filas.filter(([a]) => a <= ultima);
  for (let fin = filas.at(-1)[0] + 1; fin <= ultima; fin++) { const f = finalDelCalendario(fin); if (f) filas.push(f); }
  return filas;
}

/** Rehace los índices con todas las temporadas publicadas de 1996-97 hasta la que acaba en el año `ultima`. */
export function construirIndices(ultima) {
  const partes = Array.from({ length: 10 }, () => ({})), nombres = {}, marcas = Object.fromEntries(Object.keys(METRICAS).map((k) => [k, []])), carreras = new Map();
  const niveles = Object.fromEntries(Object.keys(METRICAS).map((k) => [k, Object.fromEntries(Object.keys(NIVELES).map((n) => [n, []]))]));
  const franquicias = Object.fromEntries(EQUIPOS.map((e) => [e.abbr, { filas: [], finales: [], mejores: [] }])), porId = new Map(EQUIPOS.map((e) => [e.id, e.abbr]));
  const deJuegos = new Map(), curvas = { hasta: ultima, columnas: DE_CURVA.map(([k]) => k), medias: {}, partes: {}, nombres: {}, filas: [] };
  let filas = 0;
  for (let fin = 1997; fin <= ultima; fin++) {
    const t = nombreTemporada(fin), d = leer(path.join(PUBLICO, t, 'jugadores.json'));
    if (!d) throw new Error(`Falta la temporada ${t}: ejecuta antes construir.mjs`);
    const equipos = desdeColumnas(leer(path.join(PUBLICO, t, 'equipos.json'))), jugados = new Map(equipos.map((e) => [e.abbreviation, e.gp])), casa = new Map(equipos.map((e) => [e.abbreviation, porId.get(String(e.id))]));
    const puesto = (k, signo) => { const l = [...equipos].sort((a, b) => signo * (a[k] - b[k])); return new Map(l.map((e, i) => [e.id, i + 1])); }, ataque = puesto('offRtg', -1), defensa = puesto('defRtg', 1), neto = puesto('netRtg', -1);
    for (const e of equipos) franquicias[casa.get(e.abbreviation)].filas.push([t, e.abbreviation, e.name, e.wins, e.losses, e.offRtg, e.defRtg, e.netRtg, e.adjNet, e.pace, e.rating.ovr, ataque.get(e.id), defensa.get(e.id), neto.get(e.id)]);
    const jugadores = desdeColumnas(d), medias = mediasDe(jugadores), jugada = redondo(equipos.reduce((n, e) => n + e.gp, 0) / equipos.length / 82, 3);
    curvas.medias[fin] = Object.fromEntries(Object.entries(medias).map(([k, v]) => [k, redondo(v, 4)])); if (jugada < 0.99) curvas.partes[fin] = jugada; // cierres patronales y pandemia
    for (const j of jugadores) {
      const f = filaDe(j, fin, medias); if (f && f.minutos >= 100 * jugada) { curvas.nombres[j.id] = j.name; curvas.filas.push(DE_CURVA.map(([k, n]) => (n ? redondo(f[k], n) : f[k]))); }
      const s = j.stats, a = j.adv, c = (partes[Number(j.id.at(-1))][j.id] ??= { nombre: j.name, filas: [], total: TOTALES.map(() => 0) }), suma = { ...j.totals, gp: s.gp, min: s.min, reb: j.totals.orb + j.totals.drb };
      c.nombre = j.name; filas++;
      TOTALES.forEach((k, i) => { c.total[i] += suma[k] ?? 0; });
      c.filas.push([t, j.teams.join('/'), j.age, s.gp, s.gs, s.mpg, s.ppg, s.rpg, s.apg, s.spg, s.bpg, s.topg, s.fgPct, s.threePct, s.ftPct, a.ts, a.usg, a.per, a.bpm, a.obpm, a.dbpm, a.ws, a.vorp, j.rating.ovr, j.awards]);
      // Quien jugó en dos equipos el mismo año no cuenta: sus sumas no están repartidas por equipo.
      if (j.teams.length === 1 && a.vorp > 0) franquicias[casa.get(j.teams[0])].mejores.push([j.id, j.name, t, a.vorp, a.bpm, s.ppg, s.gp, j.rating.ovr]);
      const h = (nombres[normalizar(j.name)] ??= []), ya = h.find((x) => x.id === j.id);
      if (ya) ya.hasta = fin; else h.push({ id: j.id, desde: fin, hasta: fin });

      const parte = Math.min(1, (jugados.get(j.teamId) ?? 82) / 82);
      const u = deJuegos.get(j.id) ?? deJuegos.set(j.id, { equipos: {}, logros: new Set(), vorp: 0, novato: j.rookie ? { fin, equipo: j.teams.map((e) => casa.get(e)).join('/'), edad: j.age, gp: s.gp, min: s.min, mpg: s.mpg, ppg: s.ppg, rpg: s.rpg, apg: s.apg, spg: s.spg, bpg: s.bpg, ts: a.ts } : null }).get(j.id);
      u.nombre = j.name; u.vorp += a.vorp ?? 0;
      for (const e of new Set(j.teams.map((x) => casa.get(x)))) (u.equipos[e] ??= []).push(fin);
      for (const [l, vale] of Object.entries(LOGROS)) if (vale(j, parte)) u.logros.add(l);
      const k = carreras.get(j.id) ?? carreras.set(j.id, { id: j.id, min: 0, fgm: 0, fga: 0, tpm: 0, fta: 0, pts: 0, ws: 0, vorp: 0, sumas: {}, pesos: {}, primera: {}, ultima: {} }).get(j.id);
      k.nombre = j.name; k.min += s.min; k.ws += a.ws ?? 0; k.vorp += a.vorp ?? 0;
      for (const c of ['fgm', 'fga', 'tpm', 'fta', 'pts']) k[c] += j.totals[c];
      for (const [m, { vale }] of Object.entries(METRICAS)) {
        if (a[m] === null || a[m] === undefined) continue;
        k.sumas[m] = (k.sumas[m] ?? 0) + a[m] * s.min; k.pesos[m] = (k.pesos[m] ?? 0) + s.min;
        k.primera[m] ??= t; k.ultima[m] = t;
        for (const [n, es] of Object.entries(NIVELES)) if (es(j, parte)) niveles[m][n].push(a[m]);
        if (!vale || vale(j, parte)) marcas[m].push([j.id, j.name, t, j.teams.join('/'), a[m]]);
      }
    }
  }
  partes.forEach((jugadores, i) => escribir(path.join(PUBLICO, 'carreras', `${i}.json`), { columnas: COLUMNAS, totales: TOTALES, jugadores }));
  escribir(path.join(TRABAJO, 'nombres-historicos.json'), nombres);
  for (const [anio, campeon, finalista, resultado] of finalesHasta(ultima)) for (const [propio, rival, gana] of [[campeon, finalista, true], [finalista, campeon, false]]) franquicias[franquicia(propio, anio)]?.finales.push([anio, gana, propio, rival, resultado]);
  for (const f of Object.values(franquicias)) f.mejores = f.mejores.sort((x, y) => y[3] - x[3]).slice(0, 10);
  escribir(path.join(PUBLICO, 'franquicias.json'), { desde: nombreTemporada(1997), hasta: nombreTemporada(ultima), columnas: DE_FRANQUICIA, columnasMejores: ['id', 'nombre', 'temporada', 'vorp', 'bpm', 'ppg', 'gp', 'ovr'], equipos: franquicias });
  const deCarrera = (k, { carrera, valeCarrera, decimales }) => [...carreras.values()].filter((c) => c.pesos[k] && (!valeCarrera || valeCarrera(c, k))).map((c) => [c.id, c.nombre, c.primera[k], c.ultima[k], carrera(c)])
    .filter((f) => Number.isFinite(f[4])).sort((a, b) => b[4] - a[4]).slice(0, 10).map((f) => [...f.slice(0, 4), redondo(f[4], decimales)]);
  escribir(path.join(PUBLICO, 'records.json'), {
    desde: nombreTemporada(1997), hasta: nombreTemporada(ultima),
    temporadas: Object.fromEntries(Object.entries(marcas).map(([k, l]) => [k, l.sort((a, b) => b[4] - a[4]).slice(0, 10)])),
    carreras: Object.fromEntries(Object.entries(METRICAS).map(([k, m]) => [k, deCarrera(k, m)])),
    niveles: Object.fromEntries(Object.entries(niveles).map(([k, n]) => [k, Object.fromEntries(Object.entries(n).map(([x, l]) => [x, redondo(mediana(l), METRICAS[k].decimales)]))])),
  });
  escribir(path.join(PUBLICO, 'curvas.json'), curvas);
  // Promociones con al menos tres temporadas jugadas: las seis mejores carreras y los novatos con más minutos.
  const PROMOCION = ['id', 'equipo', 'edad', 'gp', 'mpg', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'ts', 'vorp'], promociones = {}, novatos = [...deJuegos].map(([id, u]) => ({ id, vorp: redondo(u.vorp), ...u.novato })).filter((n) => n.fin && n.fin <= ultima - 2);
  for (const n of novatos) (promociones[nombreTemporada(n.fin)] ??= []).push(n);
  for (const [t, l] of Object.entries(promociones)) promociones[t] = [...new Set([...[...l].sort((x, y) => y.vorp - x.vorp).slice(0, 6), ...[...l].sort((x, y) => y.min - x.min).slice(0, 14)])].slice(0, 16).map((n) => PROMOCION.map((k) => n[k]));
  escribir(path.join(PUBLICO, 'juegos.json'), {
    desde: nombreTemporada(1997), hasta: nombreTemporada(ultima), columnasPromocion: PROMOCION, promociones,
    jugadores: Object.fromEntries([...deJuegos].map(([id, u]) => [id, [u.nombre, Object.entries(u.equipos).map(([e, l]) => `${e} ${tramos(l)}`).join(','), [...u.logros].join(' ')]])),
  });
  return { jugadores: carreras.size, filas };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { jugadores, filas } = construirIndices(Number(process.argv[2] ?? 2026));
  console.log(`${jugadores} jugadores, ${filas} temporadas de jugador`);
}
