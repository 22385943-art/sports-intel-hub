/**
 * Métricas avanzadas de la NBA con las fórmulas publicadas por Basketball-Reference:
 *   PER            https://www.basketball-reference.com/about/per.html
 *   ORtg y DRtg    https://www.basketball-reference.com/about/ratings.html   (Dean Oliver)
 *   Win Shares     https://www.basketball-reference.com/about/ws.html
 *   BPM 2.0, VORP  https://www.basketball-reference.com/about/bpm2.html      (Daniel Myers)
 *
 * Entrada: totales de temporada (no medias). Cada fila es un jugador en un equipo; quien
 * cambia de equipo tiene una fila por equipo y se combina después con `combinar()`.
 * Las pruebas (metricas.test.mjs) comparan el resultado con los valores publicados.
 */
export const CAMPOS = ['fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pts'];

const entre = (x, a, b) => Math.min(b, Math.max(a, x));
const div = (a, b) => (b ? a / b : 0);

/** Posesiones de un equipo en la temporada, estimadas con los totales propios y del rival. */
export function posesiones(e, r) {
  const lado = (a, b) => a.fga + 0.4 * a.fta - 1.07 * div(a.orb, a.orb + b.drb) * (a.fga - a.fgm) + a.tov;
  return 0.5 * (lado(e, r) + lado(r, e));
}

/** Medias de la liga que usan las demás fórmulas. */
export function contextoLiga(equipos) {
  const L = Object.fromEntries(CAMPOS.map((c) => [c, 0]));
  let mp = 0, partidos = 0, pos = 0;
  for (const e of equipos) {
    for (const c of CAMPOS) L[c] += e[c];
    mp += e.mp; partidos += e.g; pos += e.pos;
  }
  const trb = L.orb + L.drb;
  return {
    ...L, mp, partidos, pos,
    ppg: L.pts / partidos,
    ppp: L.pts / pos,
    ortg: (100 * L.pts) / pos,
    ritmo: (48 * pos) / (mp / 5),
    factor: 2 / 3 - (0.5 * (L.ast / L.fgm)) / (2 * (L.fgm / L.ftm)),
    vop: L.pts / (L.fga - L.orb + L.tov + 0.44 * L.fta),
    drbPct: (trb - L.orb) / trb,
  };
}

/** Completa cada equipo con posesiones, ritmo y eficiencias. `rival` son los totales de sus rivales contra él. */
export function prepararEquipo(e) {
  const pos = posesiones(e, e.rival);
  return {
    ...e, pos,
    ritmo: (48 * pos) / (e.mp / 5),
    ortg: (100 * e.pts) / pos,
    drtg: (100 * e.rival.pts) / pos,
  };
}

/**
 * Eficiencia ajustada por calendario: a cada equipo se le suma el nivel medio de sus rivales.
 * `partidos`: [{ local, visitante, ptsL, ptsV, pos }]. Devuelve Map(equipo -> { of, de, neto }) por 100 posesiones,
 * donde `of` y `de` son la diferencia con la media de la liga (positivo es mejor en ambos).
 */
export function ratingsAjustados(partidos) {
  const eq = new Map();
  const de = (id) => eq.get(id) ?? eq.set(id, { juegos: [], of: 0, de: 0 }).get(id);
  let pts = 0, pos = 0;
  for (const p of partidos) { pts += p.ptsL + p.ptsV; pos += 2 * p.pos; }
  const media = (100 * pts) / pos;
  for (const p of partidos) {
    const eL = (100 * p.ptsL) / p.pos - media, eV = (100 * p.ptsV) / p.pos - media;
    de(p.local).juegos.push({ rival: p.visitante, a: eL, c: eV });
    de(p.visitante).juegos.push({ rival: p.local, a: eV, c: eL });
  }
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    const nuevo = new Map();
    for (const [id, t] of eq) {
      let of = 0, df = 0;
      for (const j of t.juegos) { const r = eq.get(j.rival); of += j.a + r.de; df += -j.c + r.of; }
      nuevo.set(id, { of: of / t.juegos.length, de: df / t.juegos.length });
    }
    for (const [id, v] of nuevo) { const t = eq.get(id); t.of = 0.5 * t.of + 0.5 * v.of; t.de = 0.5 * t.de + 0.5 * v.de; }
  }
  return new Map([...eq].map(([id, t]) => [id, { of: t.of, de: t.de, neto: t.of + t.de }]));
}

// ── PER ────────────────────────────────────────────────────────────────────────
function aPER(j, e, L) {
  const astFg = e.ast / e.fgm;
  const { vop, drbPct, factor } = L;
  const u = j.tpm + (2 / 3) * j.ast + (2 - factor * astFg) * j.fgm
    + j.ftm * 0.5 * (1 + (1 - astFg) + (2 / 3) * astFg)
    - vop * j.tov - vop * drbPct * (j.fga - j.fgm) - vop * 0.44 * (0.44 + 0.56 * drbPct) * (j.fta - j.ftm)
    + vop * (1 - drbPct) * j.drb + vop * drbPct * j.orb + vop * j.stl + vop * drbPct * j.blk
    - j.pf * (L.ftm / L.pf - 0.44 * (L.fta / L.pf) * vop);
  return (L.ritmo / e.ritmo) * div(u, j.mp);
}

// ── Eficiencias individuales y Win Shares ──────────────────────────────────────
function oliver(j, e) {
  const r = e.rival, tMP5 = e.mp / 5;
  const parteMin = j.mp / tMP5;
  const qAST = parteMin * (1.14 * div(e.ast - j.ast, e.fgm))
    + div((e.ast / e.mp) * j.mp * 5 - j.ast, (e.fgm / e.mp) * j.mp * 5 - j.fgm) * (1 - parteMin);
  const canastas = j.fga ? (j.pts - j.ftm) / (2 * j.fga) : 0;
  const resto = div(e.pts - e.ftm - (j.pts - j.ftm), 2 * (e.fga - j.fga));
  const fgPart = j.fgm * (1 - 0.5 * canastas * qAST);
  const astPart = 0.5 * resto * j.ast;
  const tl = j.fta ? 1 - (1 - j.ftm / j.fta) ** 2 : 0;
  const ftPart = tl * 0.4 * j.fta;
  const tScPoss = e.fgm + (1 - (1 - e.ftm / e.fta) ** 2) * e.fta * 0.4;
  const tOrbPct = e.orb / (e.orb + r.drb);
  const tPlay = tScPoss / (e.fga + e.fta * 0.4 + e.tov);
  const wOrb = ((1 - tOrbPct) * tPlay) / ((1 - tOrbPct) * tPlay + tOrbPct * (1 - tPlay));
  const freno = 1 - (e.orb / tScPoss) * wOrb * tPlay;
  const orbPart = j.orb * wOrb * tPlay;
  const scPoss = (fgPart + astPart + ftPart) * freno + orbPart;
  const totPoss = scPoss + (j.fga - j.fgm) * (1 - 1.07 * tOrbPct) + (j.fta ? (1 - j.ftm / j.fta) ** 2 * 0.4 * j.fta : 0) + j.tov;
  const ppFg = 2 * (j.fgm + 0.5 * j.tpm) * (1 - 0.5 * canastas * qAST);
  const ppAst = 2 * div(e.fgm - j.fgm + 0.5 * (e.tpm - j.tpm), e.fgm - j.fgm) * 0.5 * resto * j.ast;
  const ppOrb = j.orb * wOrb * tPlay * (e.pts / tScPoss);
  const pprod = (ppFg + ppAst + j.ftm) * freno + ppOrb;

  const dor = r.orb / (r.orb + e.drb), dfg = r.fgm / r.fga;
  const fm = (dfg * (1 - dor)) / (dfg * (1 - dor) + (1 - dfg) * dor);
  const paradas1 = j.stl + j.blk * fm * (1 - 1.07 * dor) + j.drb * (1 - fm);
  const paradas2 = (((r.fga - r.fgm - e.blk) / e.mp) * fm * (1 - 1.07 * dor) + (r.tov - e.stl) / e.mp) * j.mp
    + (j.pf / e.pf) * 0.4 * r.fta * (1 - r.ftm / r.fta) ** 2;
  const paradaPct = div((paradas1 + paradas2) * r.mp, e.pos * j.mp);
  const ptsPorPos = r.pts / (r.fgm + (1 - (1 - r.ftm / r.fta) ** 2) * r.fta * 0.4);
  const drtg = e.drtg + 0.2 * (100 * ptsPorPos * (1 - paradaPct) - e.drtg);
  return { pprod, totPoss, ortg: totPoss ? (100 * pprod) / totPoss : null, drtg };
}

function winShares(j, e, L, o) {
  const porVictoria = 0.32 * L.ppg * (e.ritmo / L.ritmo);
  const ows = (o.pprod - 0.92 * L.ppp * o.totPoss) / porVictoria;
  const dws = ((j.mp / e.mp) * e.pos * (1.08 * L.ppp - o.drtg / 100)) / porVictoria;
  return { ows, dws, ws: ows + dws };
}

// ── BPM 2.0 ────────────────────────────────────────────────────────────────────
// Orden: puntos ajustados, triples, asistencias, pérdidas, reb. of., reb. def., robos, tapones, faltas, FGA, FTA.
// _1 y _5 son los extremos de la escala: posición 1 (base) a 5 (pívot), o rol 1 (creador) a 5 (receptor) en los tiros.
const BPM_1 = [0.860, 0.389, 0.580, -0.964, 0.613, 0.116, 1.369, 1.327, -0.367, -0.560, -0.246];
const BPM_5 = [0.860, 0.389, 1.034, -0.964, 0.181, 0.181, 1.008, 0.703, -0.367, -0.780, -0.343];
const OBPM_1 = [0.605, 0.477, 0.476, -0.579, 0.606, -0.112, 0.177, 0.725, -0.439, -0.330, -0.145];
const OBPM_5 = [0.605, 0.477, 0.476, -0.882, 0.422, 0.103, 0.294, 0.097, -0.439, -0.472, -0.208];
const TIRO_VERDADERO = 0.44;
const LISTADA = { PG: 1, SG: 2, SF: 3, PF: 4, C: 5, G: 1.5, F: 3.5, GF: 2.5, FG: 2.5, FC: 4.5, CF: 4.5 };

export function posicionNumerica(p) {
  if (!p) return 3;
  const partes = String(p).toUpperCase().split(/[-/]/).map((x) => LISTADA[x]).filter(Boolean);
  return partes.length ? partes[0] : 3;
}

/** Ajusta `valores` por minutos hacia `defecto` (50 min), los limita a 1-5 y centra el equipo en 3. */
function centrar(valores, mp, mp5, defecto) {
  const base = valores.map((v, i) => (v * mp[i] + defecto[i] * 50) / (mp[i] + 50));
  let ajuste = 0, x = base.map((v) => entre(v, 1, 5));
  for (let k = 0; k < 12; k++) {
    const media = x.reduce((s, v, i) => s + v * mp[i], 0) / mp5;
    ajuste += 3 - media;
    x = base.map((v) => entre(v + ajuste, 1, 5));
  }
  return x;
}

/** Calcula BPM, OBPM y DBPM de toda la plantilla de un equipo. `neto` y `ataque`: eficiencia ajustada frente a la media. */
function bpmEquipo(jugadores, e, { neto, ataque }) {
  const mp = jugadores.map((j) => j.mp), mpTotal = mp.reduce((a, b) => a + b, 0), tMP5 = e.mp / 5;
  const tsa = (x) => x.fga + TIRO_VERDADERO * x.fta;
  const ptsTsa = e.pts / tsa(e), umbral = ptsTsa - 0.33;
  const parte = (j, propio, equipo) => div(propio, (j.mp / tMP5) * equipo);
  const pos = centrar(jugadores.map((j) => 2.13 + 8.668 * parte(j, j.orb + j.drb, e.orb + e.drb) - 2.486 * parte(j, j.stl, e.stl)
    + 0.992 * parte(j, j.pf, e.pf) - 3.536 * parte(j, j.ast, e.ast) + 1.667 * parte(j, j.blk, e.blk)), mp, mpTotal, jugadores.map((j) => posicionNumerica(j.pos)));
  const rol = centrar(jugadores.map((j) => 6 - 6.642 * parte(j, j.ast, e.ast)
    - 8.544 * parte(j, j.pts - umbral * tsa(j), e.pts - umbral * tsa(e))), mp, mpTotal, jugadores.map(() => 4));

  const crudos = jugadores.map((j, i) => {
    const por100 = 100 / ((e.ritmo * j.mp) / 48);
    const ptsAjustados = j.pts - (ptsTsa - 1) * tsa(j);
    const x = [ptsAjustados, j.tpm, j.ast, j.tov, j.orb, j.drb, j.stl, j.blk, j.pf, j.fga, j.fta].map((v) => v * por100);
    // Los tiros (FGA y FTA, los dos últimos) se valoran según el rol ofensivo; lo demás, según la posición.
    const escala = (k) => ((k >= 9 ? rol[i] : pos[i]) - 1) / 4;
    const suma = (a, b) => x.reduce((s, v, k) => s + v * (a[k] + escala(k) * (b[k] - a[k])), 0);
    const faltaBase = Math.max(0, 3 - pos[i]) / 2;
    return {
      bpm: suma(BPM_1, BPM_5) - 0.818 * faltaBase + (rol[i] - 3) * 1.387,
      obpm: suma(OBPM_1, OBPM_5) - 1.698 * faltaBase + (rol[i] - 3) * 0.43,
    };
  });
  // Un equipo que va ganando rinde algo menos de lo que vale: 0,35 puntos por cada punto de ventaja media.
  const ventaja = (neto * e.ritmo) / 100 / 2, extra = (0.35 / 2) * ventaja;
  const reparto = (campo) => crudos.reduce((s, c, i) => s + (c[campo] * mp[i]) / tMP5, 0);
  const cB = (neto + extra - reparto('bpm')) / 5, cO = (ataque + extra / 2 - reparto('obpm')) / 5;
  return crudos.map((c, i) => {
    const bpm = c.bpm + cB, obpm = c.obpm + cO;
    return { bpm, obpm, dbpm: bpm - obpm, posEstimada: pos[i], rol: rol[i] };
  });
}

/**
 * Calcula todas las métricas.
 * jugadores: [{ id, equipo, pos, g, mp, ...CAMPOS }]  ·  equipos: Map(equipo -> { g, mp, ...CAMPOS, rival })
 * ajustes: Map(equipo -> { of, de, neto }) de `ratingsAjustados`.
 */
export function calcular(jugadores, equipos, ajustes) {
  const E = new Map([...equipos].map(([id, e]) => [id, prepararEquipo(e)]));
  const L = contextoLiga([...E.values()]);
  const filas = [];
  for (const [id, e] of E) {
    const plantilla = jugadores.filter((j) => j.equipo === id && j.mp > 0);
    const aj = ajustes.get(id) ?? { of: e.ortg - L.ortg, neto: e.ortg - e.drtg };
    const bpm = bpmEquipo(plantilla, e, { neto: aj.neto, ataque: aj.of });
    plantilla.forEach((j, i) => {
      const o = oliver(j, e), ws = winShares(j, e, L, o), t = e.mp / 5, trb = j.orb + j.drb, r = e.rival;
      const posUsadas = j.fga + 0.44 * j.fta + j.tov;
      filas.push({
        ...j, ...bpm[i], ...ws, aper: aPER(j, e, L), ortg: o.ortg, drtg: o.drtg,
        vorp: (bpm[i].bpm + 2) * (j.mp / t) * (e.g / 82),
        usg: (100 * posUsadas * t) / (j.mp * (e.fga + 0.44 * e.fta + e.tov)),
        astPct: (100 * j.ast) / ((j.mp / t) * e.fgm - j.fgm),
        orbPct: (100 * j.orb * t) / (j.mp * (e.orb + r.drb)),
        drbPct: (100 * j.drb * t) / (j.mp * (e.drb + r.orb)),
        trbPct: (100 * trb * t) / (j.mp * (e.orb + e.drb + r.orb + r.drb)),
        stlPct: (100 * j.stl * t) / (j.mp * e.pos),
        blkPct: (100 * j.blk * t) / (j.mp * (r.fga - r.tpa)),
        tovPct: posUsadas ? (100 * j.tov) / posUsadas : null,
      });
    });
  }
  const mediaPER = filas.reduce((s, f) => s + f.aper * f.mp, 0) / filas.reduce((s, f) => s + f.mp, 0);
  for (const f of filas) { f.per = (f.aper * 15) / mediaPER; f.ws48 = (48 * f.ws) / f.mp; }
  return { filas, equipos: E, liga: L };
}

/** Une las filas de un jugador que ha pasado por varios equipos: suma lo sumable y pondera por minutos el resto. */
export function combinar(filas) {
  const sumables = ['g', 'gs', 'mp', ...CAMPOS, 'ows', 'dws', 'ws', 'vorp', 'pm'];
  const ponderables = ['per', 'bpm', 'obpm', 'dbpm', 'usg', 'astPct', 'orbPct', 'drbPct', 'trbPct', 'stlPct', 'blkPct', 'ortg', 'drtg', 'posEstimada', 'rol'];
  const porJugador = new Map();
  for (const f of filas) porJugador.set(f.id, [...(porJugador.get(f.id) ?? []), f]);
  return [...porJugador.values()].map((fs) => {
    if (fs.length === 1) return { ...fs[0], equipos: [fs[0].equipo] };
    const ultimo = fs[fs.length - 1], t = { ...ultimo, equipos: fs.map((f) => f.equipo) };
    for (const c of sumables) t[c] = fs.reduce((s, f) => s + (f[c] ?? 0), 0);
    for (const c of ponderables) t[c] = fs.reduce((s, f) => s + (f[c] ?? 0) * f.mp, 0) / t.mp;
    const u = t.fga + 0.44 * t.fta + t.tov;
    t.tovPct = u ? (100 * t.tov) / u : null;
    t.ws48 = (48 * t.ws) / t.mp;
    return t;
  });
}
