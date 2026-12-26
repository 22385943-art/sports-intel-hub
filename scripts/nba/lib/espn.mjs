/** Lectura de la API pública de ESPN. Cada función devuelve datos ya limpios, con las siglas de la NBA. */
import { pedirJSON } from './red.mjs';
import { porIdEspn } from './equipos.mjs';

const SITIO = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const CLASIF = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings';

const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : null; };
const par = (t) => String(t ?? '').split('-').map((x) => num(x) ?? 0);
export const siglas = (idEspn) => porIdEspn.get(String(idEspn))?.abbr ?? null;

/** Fecha del partido en la costa este, que es la que usa la NBA (un partido nocturno en UTC ya es el día siguiente). */
export const fechaEste = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));

export const nombreTemporada = (fin) => `${fin - 1}-${String(fin % 100).padStart(2, '0')}`;

/** Temporada que ESPN considera en curso. */
export async function temporadaEspn() {
  const d = await pedirJSON(`${SITIO}/scoreboard`);
  const s = d.leagues?.[0]?.season;
  if (!s?.year) throw new Error('ESPN no indica la temporada en curso');
  return { fin: s.year, nombre: nombreTemporada(s.year), fase: s.type?.type ?? s.type, inicio: s.startDate, final: s.endDate };
}

const TIPOS = { 1: 'pretemporada', 2: 'regular', 3: 'playoffs', 5: 'play-in' };

/** Todos los partidos de una temporada (jugados y por jugar), mes a mes. */
export async function calendario(fin) {
  const meses = [];
  for (let a = fin - 1, m = 10; a < fin || m <= 6; m === 12 ? (a++, m = 1) : m++) meses.push(`${a}${String(m).padStart(2, '0')}`);
  const vistos = new Map();
  for (const mes of meses) {
    const d = await pedirJSON(`${SITIO}/scoreboard?dates=${mes}&limit=400`);
    for (const e of d.events ?? []) {
      const c = e.competitions[0], tipo = TIPOS[e.season?.type];
      if (!tipo || tipo === 'pretemporada' || e.season.year !== fin) continue;
      const L = c.competitors.find((x) => x.homeAway === 'home'), V = c.competitors.find((x) => x.homeAway === 'away');
      const l = siglas(L?.team?.id), v = siglas(V?.team?.id);
      if (!l || !v) continue; // rivales por decidir (eliminatorias) o partidos de exhibición
      const nota = (c.notes ?? []).map((n) => n.headline).filter(Boolean).join(' · ');
      const estado = e.status.type;
      vistos.set(e.id, {
        id: e.id, inicio: e.date, dia: fechaEste(e.date), tipo, local: l, visitante: v,
        estado: estado.completed ? 'final' : estado.state === 'in' ? 'en juego' : estado.name === 'STATUS_POSTPONED' ? 'aplazado' : 'pendiente',
        ptsL: estado.state === 'pre' ? null : num(L.score), ptsV: estado.state === 'pre' ? null : num(V.score),
        prorrogas: Math.max(0, (e.status.period ?? 4) - 4),
        pabellon: c.venue?.fullName ?? null, ciudad: c.venue?.address?.city ?? null,
        neutral: !!c.neutralSite, nota: nota || null,
        // La final de la NBA Cup no cuenta para las estadísticas ni la clasificación.
        cuenta: tipo === 'regular' && c.type?.abbreviation !== 'CC',
      });
    }
  }
  return [...vistos.values()].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id));
}

const NOMBRES_JUGADOR = ['minutes', 'points', 'fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted', 'assists', 'turnovers', 'steals', 'blocks', 'offensiveRebounds', 'defensiveRebounds', 'fouls', 'plusMinus'];

/** Cuota de cierre (o la vigente si aún no se ha jugado). El hándicap va desde el lado local: -5 = local favorito por 5. */
export function leerCuotas(d) {
  const p = (d.pickcenter ?? []).find((x) => x.provider?.id === '100') ?? d.pickcenter?.[0];
  if (!p) return null;
  const linea = (x) => num(String(x ?? '').replace(/^[ou+]/i, ''));
  const q = {
    casa: p.provider?.name ?? null,
    handicap: num(p.spread), total: num(p.overUnder),
    mlL: num(p.homeTeamOdds?.moneyLine), mlV: num(p.awayTeamOdds?.moneyLine),
    abreHandicap: linea(p.pointSpread?.home?.open?.line), abreTotal: linea(p.total?.over?.open?.line),
  };
  return q.handicap === null && q.mlL === null ? null : q;
}

/** Jugadas decisivas y tiros, a partir del jugada a jugada. */
function leerJugadas(d, equipoDe) {
  const decisivas = new Map(), tiros = new Map(), control = new Map();
  let antesL = 0, antesV = 0, decisivo = false;
  const suma = (mapa, id, campo, n = 1) => { if (!id) return; const x = mapa.get(id) ?? mapa.set(id, {}).get(id); x[campo] = (x[campo] ?? 0) + n; };
  for (const p of d.plays ?? []) {
    const reloj = String(p.clock?.displayValue ?? '').split(':').map(Number);
    const seg = reloj.length === 2 ? reloj[0] * 60 + reloj[1] : reloj[0];
    const cerca = Math.abs(antesL - antesV) <= 5;
    const enDecisivo = cerca && ((p.period?.number === 4 && seg <= 300) || p.period?.number > 4);
    const tipo = String(p.type?.text ?? '').replace(/\s+/g, ' '), texto = p.text ?? '';
    const [a, b] = (p.participants ?? []).map((x) => x.athlete?.id);
    const apuntar = (id, campo, n) => { suma(control, id, campo, n); if (enDecisivo) suma(decisivas, id, campo, n); };
    if (enDecisivo && (p.shootingPlay || /Turnover|Rebound/.test(tipo))) decisivo = true;
    if (/^Free Throw/.test(tipo)) {
      apuntar(a, 'fta'); if (p.scoringPlay) { apuntar(a, 'ftm'); apuntar(a, 'pts', 1); }
    } else if (p.shootingPlay) {
      // Los tiros a la desesperada fallados cuentan para el equipo, no para el jugador (norma desde 2025-26).
      if (/Heave/.test(tipo) && !p.scoringPlay) continue;
      const triple = p.pointsAttempted === 3;
      apuntar(a, 'fga'); if (triple) apuntar(a, 'tpa');
      if (p.scoringPlay) { apuntar(a, 'fgm'); if (triple) apuntar(a, 'tpm'); apuntar(a, 'pts', triple ? 3 : 2); if (/assists\)/.test(texto)) apuntar(b, 'ast'); }
      else if (/ blocks /.test(texto)) apuntar(b, 'blk');
      const { x, y } = p.coordinate ?? {};
      if (a && Math.abs(x) < 1000 && Math.abs(y) < 1000) { if (!tiros.has(a)) tiros.set(a, []); tiros.get(a).push([x, y, p.scoringPlay ? 1 : 0, triple ? 3 : 2]); }
    } else if (/Turnover/.test(tipo)) {
      if (equipoDe.has(a)) apuntar(a, 'tov');
      if (/steals\)/.test(texto)) apuntar(b, 'stl');
    } else if (/Rebound/.test(tipo) && equipoDe.has(a)) apuntar(a, /Offensive/.test(tipo) ? 'orb' : 'drb');
    if (Number.isFinite(p.homeScore)) { antesL = p.homeScore; antesV = p.awayScore; }
  }
  return { decisivo, decisivas, tiros, control };
}

/** Acta completa de un partido terminado. */
export async function acta(partido) {
  const d = await pedirJSON(`${SITIO}/summary?event=${partido.id}`);
  const cab = d.header?.competitions?.[0];
  if (!cab?.status?.type?.completed) throw new Error(`El partido ${partido.id} no consta como terminado`);
  const eq = {}, j = [], np = [], nombres = {};
  for (const t of d.boxscore?.teams ?? []) {
    const s = Object.fromEntries(t.statistics.map((x) => [x.name, x.displayValue])), sig = siglas(t.team.id);
    const [fgm, fga] = par(s['fieldGoalsMade-fieldGoalsAttempted']), [tpm, tpa] = par(s['threePointFieldGoalsMade-threePointFieldGoalsAttempted']), [ftm, fta] = par(s['freeThrowsMade-freeThrowsAttempted']);
    eq[sig] = {
      fgm, fga, tpm, tpa, ftm, fta, orb: num(s.offensiveRebounds), drb: num(s.defensiveRebounds), ast: num(s.assists), stl: num(s.steals), blk: num(s.blocks),
      tov: num(s.totalTurnovers), tovJ: num(s.turnovers), pf: num(s.fouls), contra: num(s.fastBreakPoints), pintura: num(s.pointsInPaint), trasPerdida: num(s.turnoverPoints), ventajaMax: num(s.largestLead),
    };
  }
  for (const c of cab.competitors) eq[siglas(c.team.id)].pts = num(c.score);
  const equipoDe = new Map();
  for (const t of d.boxscore?.players ?? []) {
    const sig = siglas(t.team.id), b = t.statistics[0], idx = NOMBRES_JUGADOR.map((k) => b.keys.indexOf(k));
    if (idx.some((i) => i < 0)) throw new Error(`Acta ${partido.id}: han cambiado las columnas de ESPN`);
    for (const a of b.athletes) {
      const id = a.athlete.id; equipoDe.set(id, sig); nombres[id] = a.athlete.displayName;
      if (a.didNotPlay || !a.stats?.length) { np.push([id, sig, a.reason ?? '']); continue; }
      const v = idx.map((i) => a.stats[i]);
      const [fgm, fga] = par(v[2]), [tpm, tpa] = par(v[3]), [ftm, fta] = par(v[4]);
      j.push([id, sig, a.starter ? 1 : 0, num(v[0]) ?? 0, num(v[1]) ?? 0, fgm, fga, tpm, tpa, ftm, fta, num(v[9]) ?? 0, num(v[10]) ?? 0, num(v[5]) ?? 0, num(v[7]) ?? 0, num(v[8]) ?? 0, num(v[6]) ?? 0, num(v[11]) ?? 0, num(v[12]) ?? 0]);
    }
  }
  const { decisivo, decisivas, tiros, control } = leerJugadas(d, equipoDe);
  return {
    acta: {
      id: partido.id, dia: partido.dia, inicio: partido.inicio, tipo: partido.tipo, cuenta: partido.cuenta, local: partido.local, visitante: partido.visitante,
      ptsL: eq[partido.local].pts, ptsV: eq[partido.visitante].pts, prorrogas: partido.prorrogas, eq, j, np,
      decisivo, dec: Object.fromEntries(decisivas), cuotas: leerCuotas(d),
    },
    nombres, tiros: Object.fromEntries(tiros), control: Object.fromEntries(control),
  };
}

/** Columnas de cada línea de jugador dentro de un acta (`acta.j`). */
export const COLUMNAS = ['id', 'equipo', 'titular', 'mp', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'];

/** Salario de la temporada que acaba en `fin` y años que le quedan, contando esta. ESPN no los tiene de todos. */
function contratoDe(a, fin) {
  const deEsta = [a.contract, ...(a.contracts ?? [])].find((c) => c?.season?.year === fin && c.salary > 0);
  return { salario: deEsta?.salary ?? null, anos: deEsta && a.contract?.season?.year === fin && a.contract.yearsRemaining > 0 ? a.contract.yearsRemaining : null };
}

/** Plantilla de un equipo con su ficha. */
export async function plantilla(equipo, fin) {
  const d = await pedirJSON(`${SITIO}/teams/${equipo.espnId}/roster`);
  return {
    entrenador: (d.coach ?? []).map((c) => `${c.firstName} ${c.lastName}`.trim())[0] ?? null,
    jugadores: (d.athletes ?? []).map((a) => ({
      espnId: a.id, nombre: a.displayName, equipo: equipo.abbr, dorsal: a.jersey ?? null, posicion: a.position?.abbreviation ?? null,
      edad: a.age ?? null, nacimiento: a.dateOfBirth?.slice(0, 10) ?? null, altura: a.displayHeight ?? null, peso: a.displayWeight ?? null,
      experiencia: a.experience?.years ?? null, universidad: a.college?.name ?? null, pais: a.birthPlace?.country ?? null,
      ...contratoDe(a, fin),
    })),
  };
}

/** Parte de lesiones oficial, tal como lo publica ESPN. */
export async function lesiones() {
  const d = await pedirJSON(`${SITIO}/injuries`);
  const filas = [];
  for (const t of d.injuries ?? []) for (const i of t.injuries ?? []) {
    filas.push({
      espnId: String(i.athlete?.links?.[0]?.href ?? '').match(/\/id\/(\d+)/)?.[1] ?? i.athlete?.id ?? null, nombre: i.athlete?.displayName, equipo: siglas(t.id),
      estado: i.status, tipo: i.details?.type ?? null, detalle: i.shortComment ?? null, vuelta: i.details?.returnDate ?? null, fecha: i.date ?? null,
    });
  }
  return { actualizado: d.timestamp ?? null, filas };
}

/** Clasificación oficial. */
export async function clasificacion(fin) {
  const d = await pedirJSON(`${CLASIF}?season=${fin}`);
  const filas = [];
  for (const conf of d.children ?? []) for (const e of conf.standings?.entries ?? []) {
    const s = Object.fromEntries(e.stats.map((x) => [x.name ?? x.type, x]));
    const v = (k) => num(s[k]?.value), t = (k) => s[k]?.displayValue ?? s[k]?.summary ?? null;
    filas.push({
      equipo: siglas(e.team.id), conferencia: /East/.test(conf.name) ? 'East' : 'West', v: v('wins'), d: v('losses'), pct: v('winPercent'), dif: v('gamesBehind'), puesto: v('playoffSeed'),
      racha: t('streak'), ult10: t('Last Ten Games'), casa: t('Home'), fuera: t('Road'), conf: t('vs. Conf.'), div: t('vs. Div.'), ptsF: v('avgPointsFor'), ptsC: v('avgPointsAgainst'), marca: t('clincher'),
    });
  }
  if (filas.length !== 30) throw new Error(`La clasificación trae ${filas.length} equipos`);
  return filas.sort((a, b) => a.conferencia.localeCompare(b.conferencia) || a.puesto - b.puesto);
}

const NUCLEO = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba';
/** Nombre de cada premio en ESPN y cómo se guarda (igual que en las temporadas anteriores, que vienen de Basketball-Reference). */
const PREMIOS = {
  MVP: 'MVP-1', 'Defensive Player of the Year': 'DPOY-1', 'Rookie of the Year': 'ROY-1', 'Sixth Man of the Year': '6MOY-1', 'Most Improved Player': 'MIP-1', 'Clutch Player of the Year': 'CPOY-1',
  'All-NBA 1st Team': 'NBA1', 'All-NBA 2nd Team': 'NBA2', 'All-NBA 3rd Team': 'NBA3', 'All-Defensive 1st Team': 'DEF1', 'All-Defensive 2nd Team': 'DEF2',
};
/** All-Stars y premios ya entregados de una temporada: { espnId: 'AS, MVP-1, NBA1' }. Vacío hasta el All-Star. */
export async function reconocimientos(fin) {
  const suyos = {}, pon = (id, que) => { if (id) (suyos[id] ??= new Set()).add(que); };
  const febrero = await pedirJSON(`${SITIO}/scoreboard?dates=${fin}02&limit=400`);
  for (const e of febrero.events ?? []) {
    if (e.competitions[0].type?.abbreviation !== 'ALLSTAR') continue;
    const s = await pedirJSON(`${SITIO}/summary?event=${e.id}`);
    for (const t of s.boxscore?.players ?? []) for (const a of t.statistics?.[0]?.athletes ?? []) pon(a.athlete.id, 'AS');
  }
  const lista = await pedirJSON(`${NUCLEO}/seasons/${fin}/awards?limit=100`);
  for (const { $ref } of lista.items ?? []) {
    const p = await pedirJSON($ref.replace('http:', 'https:')), clave = PREMIOS[p.name]; if (!clave) continue;
    for (const g of p.winners ?? []) pon(g.athlete?.$ref?.match(/athletes\/(\d+)/)?.[1], clave);
  }
  const orden = ['AS', ...Object.values(PREMIOS)];
  return Object.fromEntries(Object.entries(suyos).map(([id, s]) => [id, [...s].sort((a, b) => orden.indexOf(a) - orden.indexOf(b)).join(', ')]));
}
