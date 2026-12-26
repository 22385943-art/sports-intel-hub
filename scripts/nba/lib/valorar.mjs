/**
 * Convierte los totales de una temporada en las fichas que enseña la web: medias, valores por 36 minutos,
 * percentiles y nota global. Sirve igual para la temporada en curso y para las pasadas.
 *
 * Regla de la casa: lo que no se ha medido vale `null`. Nunca se rellena con una media ni con un valor supuesto.
 */
import { CAMPOS } from './metricas.mjs';

const red = (x, n = 1) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** n) / 10 ** n);
const div = (a, b) => (b ? a / b : null);
const pct = (a, b, n = 1) => red(b ? (100 * a) / b : null, n);
const entre = (x, a, b) => Math.min(b, Math.max(a, x));

/** Percentil de `v` dentro de `lista` (0-100). Sin valor o sin lista, `null`. */
export function percentil(v, lista) {
  if (v === null || v === undefined || !Number.isFinite(v) || !lista.length) return null;
  let menos = 0, iguales = 0;
  for (const x of lista) { if (x < v) menos++; else if (x === v) iguales++; }
  return Math.round((100 * (menos + 0.5 * iguales)) / lista.length);
}

/** Media ponderada de percentiles. Si falta alguno de los que la forman, no se inventa: `null`. */
const mezcla = (partes) => (partes.some(([v]) => v === null || v === undefined) ? null
  : Math.round(partes.reduce((s, [v, p]) => s + v * p, 0) / partes.reduce((s, [, p]) => s + p, 0)));

// ── Nota global (OVR) ──────────────────────────────────────────────────────────
/**
 * Valor del jugador en puntos por 100 posesiones: impacto (BPM), más lo que anota y lo que juega.
 * Los pesos no están puestos a ojo: son los que mejor distinguen a los All-NBA de 2010-11 a 2024-25
 * (acierto del 77 % en cada temporada usando solo las demás).
 * El BPM se acerca a -2, el nivel de un suplente, cuando hay pocos minutos; esa corrección crece con la temporada
 * para que la nota de diciembre y la de abril se puedan comparar.
 */
export function valorJugador({ bpm, mp, g, pts }, partidosEquipo) {
  const freno = 400 * Math.min(1, partidosEquipo / 82);
  return (bpm * mp - 2 * freno) / (mp + freno) + 0.174 * (pts / g) + 0.193 * (mp / g);
}

/** Escala de la nota: valor medio que han tenido en 16 temporadas el mejor de la liga, el 2.º, el 5.º, el 30.º... */
const ESCALA = [[-6, 58], [-2, 65], [-0.5, 68], [0.3, 70], [1.1, 72], [1.8, 73], [2.4, 74], [3.1, 75], [3.8, 76], [4.6, 77], [5.3, 78], [6.2, 79], [6.8, 80],
  [7.5, 81], [8.3, 82], [9, 83], [9.7, 84], [10.3, 85], [11.1, 86], [12, 87], [12.6, 88], [13.2, 89], [14.1, 90], [14.7, 91], [15.8, 92], [17, 93], [17.8, 94], [18.8, 95], [19.9, 96], [21.7, 97], [23, 98], [24.5, 99]];

export function notaGlobal(v) {
  if (!Number.isFinite(v)) return null;
  if (v <= ESCALA[0][0]) return ESCALA[0][1];
  for (let i = 1; i < ESCALA.length; i++) {
    const [x0, y0] = ESCALA[i - 1], [x1, y1] = ESCALA[i];
    if (v <= x1) return Math.round(y0 + ((v - x0) / (x1 - x0)) * (y1 - y0));
  }
  return 99;
}


// ── Jugadores ──────────────────────────────────────────────────────────────────
const ZONAS_LARGAS = { aro: 'rim', corta: 'shortMid', larga: 'longMid', esquina: 'corner3', arco: 'arc3' };

/**
 * filas: salida de `combinar()` con { id, espnId, nombre, equipo, equipos, pos, g, gs, mp, pctGan, pm, ...totales, ...métricas,
 *        pbp (resumen de pbpstats o null), fuera ({ of, de } sin el jugador en pista o null), dec (jugadas decisivas o null), ficha }.
 * partidosEquipo: Map(equipo -> partidos jugados) · tsLiga: % de tiro verdadero de la liga.
 */
export function valorarJugadores(filas, { partidosEquipo, tsLiga }) {
  const maximo = Math.max(...partidosEquipo.values());
  const parte = Math.min(1, maximo / 82); // qué parte de una temporada completa se ha jugado
  const fichas = filas.map((f) => {
    const { g, mp } = f, por = (x, n = 1) => red(x / g, n), p36 = (x, n = 1) => (mp >= 1 ? red((36 * x) / mp, n) : null);
    const reb = f.orb + f.drb, tsa = 2 * (f.fga + 0.44 * f.fta), z = f.pbp?.zonas ?? null;
    const dosM = f.fgm - f.tpm, dosA = f.fga - f.tpa;
    // Canastas sin asistencia: se deduce de los porcentajes de asistidas de 2 y de 3.
    const asist = f.pbp && f.pbp.asistidas2 !== null ? (f.pbp.asistidas2 / 100) * dosM + ((f.pbp.asistidas3 ?? 0) / 100) * f.tpm : null;
    const ts = pct(f.pts, tsa), of = red(f.pbp?.onOf), de = red(f.pbp?.onDef);
    const neto = of !== null && de !== null ? red(of - de) : null;
    const netoFuera = f.fuera ? f.fuera.of - f.fuera.de : null;
    const media = z ? [z.corta[0] + z.larga[0], z.corta[1] + z.larga[1]] : null;
    return {
      id: f.id, espnId: f.espnId ?? null, name: f.nombre, teamId: f.equipo, teams: f.equipos, position: f.pos ?? null, age: f.edad ?? null,
      bio: f.ficha ?? null, rookie: f.novato ?? null, awards: f.premios ?? null,
      stats: {
        gp: g, gs: f.gs ?? null, min: Math.round(mp), mpg: por(mp), winPct: red(f.pctGan, 3),
        ppg: por(f.pts), rpg: por(reb), apg: por(f.ast), oreb: por(f.orb), dreb: por(f.drb), spg: por(f.stl), bpg: por(f.blk), topg: por(f.tov), pf: por(f.pf),
        fgm: por(f.fgm), fga: por(f.fga), fgPct: pct(f.fgm, f.fga), fg3m: por(f.tpm), fg3a: por(f.tpa), threePct: pct(f.tpm, f.tpa),
        fg2m: por(dosM), fg2a: por(dosA), fg2Pct: pct(dosM, dosA), ftm: por(f.ftm), fta: por(f.fta), ftPct: pct(f.ftm, f.fta),
        plusMinus: f.pm === null || f.pm === undefined ? null : por(f.pm),
      },
      totals: Object.fromEntries(CAMPOS.map((c) => [c, f[c]])),
      per36Stats: {
        ppg: p36(f.pts), rpg: p36(reb), apg: p36(f.ast), spg: p36(f.stl), bpg: p36(f.blk), oreb: p36(f.orb), dreb: p36(f.drb), topg: p36(f.tov), fg3m: p36(f.tpm), fg3a: p36(f.tpa),
        astPts: f.pbp ? p36(f.pbp.ptsAsist) : null, secondChance: f.pbp ? p36(f.pbp.segunda) : null, foulsDrawn: f.pbp ? p36(f.pbp.faltasRecibidas) : null, charges: f.pbp ? p36(f.pbp.cargas, 2) : null,
        rimFgm: z ? p36(z.aro[0]) : null, midFgm: media ? p36(media[0]) : null,
      },
      adv: {
        ts, efg: pct(f.fgm + 0.5 * f.tpm, f.fga), rTS: ts === null ? null : red(ts - tsLiga), usg: red(f.usg), per: red(f.per), bpm: red(f.bpm), obpm: red(f.obpm), dbpm: red(f.dbpm), vorp: red(f.vorp),
        ows: red(f.ows), dws: red(f.dws), ws: red(f.ws), ws48: red(f.ws48, 3), astPct: red(f.astPct), orebPct: red(f.orbPct), drebPct: red(f.drbPct), rebPct: red(f.trbPct), stlPct: red(f.stlPct), blkPct: red(f.blkPct), tovPct: red(f.tovPct),
        astTo: red(div(f.ast, f.tov), 2), ftaRate: pct(f.fta, f.fga), threeRate: pct(f.tpa, f.fga), ortg: red(f.ortg), drtg: red(f.drtg),
        offRtg: of, defRating: de, netRtg: neto, net: neto, onOff: neto === null || netoFuera === null ? null : red(neto - netoFuera),
        // Índice propio de la web (SI+): 100 es un jugador medio de esa temporada en impacto, producción y acierto.
        si: ts === null ? null : Math.round(100 + 4.5 * f.bpm + 1.5 * (f.per - 15) + 0.5 * (ts - tsLiga)),
      },
      scoring: { pctPts2pt: pct(2 * dosM, f.pts), pctPts3pt: pct(3 * f.tpm, f.pts), pctPtsFt: pct(f.ftm, f.pts), pctFgmUast: asist === null || !f.fgm ? null : pct(f.fgm - asist, f.fgm), pctAst2fgm: f.pbp?.asistidas2 ?? null, pctAst3fgm: f.pbp?.asistidas3 ?? null },
      shotZones: z ? Object.fromEntries(Object.entries(ZONAS_LARGAS).map(([k, n]) => [n, z[k]])) : null,
      shotQuality: f.pbp?.calidadTiro ?? null,
      clutch: f.dec ?? null,
      _: f,
    };
  });

  // Los percentiles comparan con jugadores de rotación: al menos 15 minutos por partido y el 40 % de los partidos.
  const rotacion = fichas.filter((j) => j.stats.mpg >= 15 && j.stats.gp >= Math.max(1, 0.4 * (partidosEquipo.get(j.teamId) ?? maximo)));
  // Un porcentaje de tiro solo dice algo con un mínimo de intentos (cifras para 82 partidos).
  const minimo = (campo, n) => (j) => j._[campo] >= n * parte;
  const MEDIDAS = {
    Scoring: [(j) => j.per36Stats.ppg], Playmaking: [(j) => j.per36Stats.apg], Rebounding: [(j) => j.per36Stats.rpg],
    Efficiency: [(j) => j.adv.ts, minimo('fga', 200)], EFG: [(j) => j.adv.efg, minimo('fga', 200)], Impact: [(j) => j.adv.bpm], Defense: [(j) => j.adv.dbpm], Offense: [(j) => j.adv.obpm],
    OReb: [(j) => j.adv.orebPct], DReb: [(j) => j.adv.drebPct], AstPct: [(j) => j.adv.astPct], Steals: [(j) => j.adv.stlPct], Blocks: [(j) => j.adv.blkPct], Stocks: [(j) => j.per36Stats.spg + j.per36Stats.bpg],
    OffRtg: [(j) => j.adv.offRtg], DefRtg: [(j) => (j.adv.defRating === null ? null : -j.adv.defRating)], NetRtg: [(j) => j.adv.netRtg], OnOff: [(j) => j.adv.onOff],
    PER: [(j) => j.adv.per], WS48: [(j) => j.adv.ws48], VORP: [(j) => j.adv.vorp], USG: [(j) => j.adv.usg], WinPct: [(j) => j.stats.winPct],
    ThreePct: [(j) => j.stats.threePct, minimo('tpa', 80)], FtPct: [(j) => j.stats.ftPct, minimo('fta', 60)], ThreePM: [(j) => j.per36Stats.fg3m], ThreePA: [(j) => j.per36Stats.fg3a],
    FtaRate: [(j) => j.adv.ftaRate, minimo('fga', 200)], BallSecurity: [(j) => j.adv.astTo, minimo('ast', 60)],
    ShotCreation: [(j) => j.scoring.pctFgmUast, minimo('fgm', 100)], AstPtsCreated: [(j) => j.per36Stats.astPts], SecondChance: [(j) => j.per36Stats.secondChance],
    RimFgm: [(j) => j.per36Stats.rimFgm], RimPct: [(j) => (j.shotZones ? pct(...j.shotZones.rim) : null), (j) => (j.shotZones?.rim[1] ?? 0) >= 60 * parte],
    MidFgm: [(j) => j.per36Stats.midFgm], MidPct: [(j) => (j.shotZones ? pct(j.shotZones.shortMid[0] + j.shotZones.longMid[0], j.shotZones.shortMid[1] + j.shotZones.longMid[1]) : null), (j) => (j.shotZones ? j.shotZones.shortMid[1] + j.shotZones.longMid[1] : 0) >= 60 * parte],
  };
  const listas = Object.fromEntries(Object.entries(MEDIDAS).map(([k, [leer, vale]]) => [k, rotacion.filter((j) => !vale || vale(j)).map(leer).filter((x) => x !== null && Number.isFinite(x))]));

  for (const j of fichas) {
    const p = Object.fromEntries(Object.entries(MEDIDAS).map(([k, [leer, vale]]) => [k, vale && !vale(j) ? null : percentil(leer(j), listas[k])]));
    p.Shooting = p.ThreePct === null ? p.ThreePM : mezcla([[p.ThreePM, 2.5], [p.ThreePct, 1]]);
    p.ScoringIndex = mezcla([[p.Scoring, 2], [p.Efficiency, 0.8]]);
    p.PlayCreation = mezcla([[p.Playmaking, 1], [p.AstPct, 1]]);
    p.PlaymakingLoad = mezcla([[p.AstPct, 1], [p.USG, 1]]);
    p.PerimeterD = mezcla([[p.Steals, 2], [p.Defense, 2]]);
    p.InteriorD = mezcla([[p.Blocks, 2], [p.DReb, 1], [p.Defense, 1]]);
    p.OverallImpact = p.NetRtg === null ? mezcla([[p.Impact, 1], [p.PER, 1], [p.WS48, 1]]) : mezcla([[p.Impact, 1], [p.PER, 1], [p.WS48, 1], [p.NetRtg, 1]]);
    p.Finishing = p.RimPct === null ? null : mezcla([[p.RimFgm, 1], [p.RimPct, 1]]);
    p.MidRange = p.MidPct === null ? null : mezcla([[p.MidFgm, 1], [p.MidPct, 1]]);
    j.percentiles = p;

    const f = j._, valor = valorJugador(f, partidosEquipo.get(j.teamId) ?? maximo), ovr = notaGlobal(valor);
    j.rating = {
      ovr, value: red(valor),
      // Muestra corta (menos de 480 minutos a ritmo de temporada completa): la web la marca como provisional.
      provisional: f.mp < 480 * parte ? 1 : 0,
      // Percentil de cada faceta; la letra y el texto los pone la web.
      sco: p.ScoringIndex ?? p.Scoring, reb: mezcla([[p.Rebounding, 2], [p.DReb, 1], [p.OReb, 1]]), ply: p.PlayCreation, def: p.Defense,
    };
  }

  // Jugadas decisivas: últimos 5 minutos del último cuarto o prórroga con 5 puntos o menos de diferencia.
  const conDec = fichas.filter((j) => j.clutch), suficientes = conDec.filter((j) => j.clutch.gp >= Math.max(3, 0.12 * maximo));
  const DEC = { Scoring: (c) => c.ppg, Playmaking: (c) => c.apg, Rebounding: (c) => c.rpg, Defense: (c) => c.stocks, Efficiency: (c) => (c.fga + 0.44 * c.fta >= 10 * parte + 2 ? c.ts : null), Impact: (c) => c.winPct };
  const listasDec = Object.fromEntries(Object.entries(DEC).map(([k, leer]) => [k, suficientes.map((j) => leer(j.clutch)).filter((x) => x !== null)]));
  for (const j of conDec) j.clutch.percentiles = Object.fromEntries(Object.entries(DEC).map(([k, leer]) => [k, percentil(leer(j.clutch), listasDec[k])]));

  for (const j of fichas) delete j._;
  return fichas.sort((a, b) => b.rating.ovr - a.rating.ovr || b.rating.value - a.rating.value);
}

/** Resume los totales en jugadas decisivas de un jugador o de un equipo. */
export function resumirDecisivas(t, gp, ganados) {
  const n = (k) => t[k] ?? 0, tsa = 2 * (n('fga') + 0.44 * n('fta')), por = (x) => red(x / gp, 2);
  return {
    gp, wins: ganados, losses: gp - ganados, winPct: pct(ganados, gp), pts: n('pts'), fgm: n('fgm'), fga: n('fga'), fg3m: n('tpm'), fg3a: n('tpa'), ftm: n('ftm'), fta: n('fta'), ast: n('ast'), reb: n('orb') + n('drb'), stl: n('stl'), blk: n('blk'), tov: n('tov'),
    ppg: por(n('pts')), apg: por(n('ast')), rpg: por(n('orb') + n('drb')), stocks: por(n('stl') + n('blk')), fgPct: pct(n('fgm'), n('fga')), ts: pct(n('pts'), tsa),
  };
}

// ── Equipos ────────────────────────────────────────────────────────────────────
const pie = (e) => e.pts + e.fgm + e.ftm - e.fga - e.fta + e.drb + 0.5 * e.orb + e.ast + e.stl + 0.5 * e.blk - e.pf - e.tov;

/**
 * equipos: [{ id, abbr, nombre, conferencia, division, v, d, t (equipo con totales, ritmo, ortg, drtg, rival), aj (ajuste por calendario),
 *             extra ({ contra, pintura, trasPerdida, segunda, rival: {...} } o null), asistidas2, asistidas3, dec (o null) }].
 */
export function valorarEquipos(equipos, { ortgLiga }) {
  const fichas = equipos.map(({ id, abbr, nombre, conferencia, division, v, d, t, aj, extra, asistidas2, asistidas3, dec }) => {
    const g = t.g, r = t.rival, por = (x) => (x === null || x === undefined ? null : red(x / g)), dosM = t.fgm - t.tpm, dosA = t.fga - t.tpa, x = extra ?? {}, xr = extra?.rival ?? {};
    const stats = {
      ppg: por(t.pts), oppPpg: por(r.pts), fgm: por(t.fgm), fga: por(t.fga), fgPct: pct(t.fgm, t.fga), fg3m: por(t.tpm), fg3a: por(t.tpa), threePct: pct(t.tpm, t.tpa), fg2Pct: pct(dosM, dosA), ftm: por(t.ftm), fta: por(t.fta), ftPct: pct(t.ftm, t.fta),
      oreb: por(t.orb), dreb: por(t.drb), reb: por(t.orb + t.drb), apg: por(t.ast), tov: por(t.tov), spg: por(t.stl), bpg: por(t.blk), pf: por(t.pf), plusMinus: red((t.pts - r.pts) / g), ftaRate: pct(t.fta, t.fga), winPct: pct(v, v + d),
    };
    const adv = {
      offRtg: red(t.ortg), defRtg: red(t.drtg), netRtg: red(t.ortg - t.drtg), pace: red(t.ritmo), tsPct: pct(t.pts, 2 * (t.fga + 0.44 * t.fta)), efgPct: pct(t.fgm + 0.5 * t.tpm, t.fga), astTo: red(t.ast / t.tov, 2), astPct: pct(t.ast, t.fgm),
      rebPct: pct(t.orb + t.drb, t.orb + t.drb + r.orb + r.drb), orebPct: pct(t.orb, t.orb + r.drb), drebPct: pct(t.drb, t.drb + r.orb), tovPct: pct(t.tov, t.pos), pie: pct(pie(t), pie(t) + pie(r)),
      adjOff: aj ? red(aj.of) : null, adjDef: aj ? red(aj.de) : null, adjNet: aj ? red(aj.neto) : null,
    };
    return {
      id, abbreviation: abbr, name: nombre, conference: conferencia, division: division ?? null, wins: v, losses: d, gp: g, winPct: stats.winPct,
      ...stats, ...adv, stats, adv,
      pctFgmAst: adv.astPct, pct2fgmAst: asistidas2 ?? null, pct3fgmAst: asistidas3 ?? null, pctPts2pt: pct(2 * dosM, t.pts), pctPts3pt: pct(3 * t.tpm, t.pts), pctPtsFt: pct(t.ftm, t.pts),
      ptsOffTov: por(x.trasPerdida), ptsFb: por(x.contra), ptsPaint: por(x.pintura), pts2ndChance: por(x.segunda), pctPtsOffTov: x.trasPerdida === undefined ? null : pct(x.trasPerdida, t.pts), pctPtsPitp: x.pintura === undefined ? null : pct(x.pintura, t.pts),
      opp: {
        oppFgPct: pct(r.fgm, r.fga), opp3ptPct: pct(r.tpm, r.tpa), opp2ptPct: pct(r.fgm - r.tpm, r.fga - r.tpa), oppEfgPct: pct(r.fgm + 0.5 * r.tpm, r.fga), oppTov: por(r.tov), oppFtaRate: pct(r.fta, r.fga),
        oppPtsPaint: por(xr.pintura), oppPtsOffTov: por(xr.trasPerdida), oppPtsFb: por(xr.contra), oppPts2ndChance: por(xr.segunda),
      },
      clutch: dec ?? null,
    };
  });
  const inv = (f) => (t) => { const x = f(t); return x === null || x === undefined ? null : -x; };
  const MEDIDAS = {
    Offense: (t) => t.offRtg, Defense: inv((t) => t.defRtg), NetRating: (t) => t.netRtg, Pace: (t) => t.pace, Efficiency: (t) => t.tsPct, Rebounding: (t) => t.rebPct, Points: (t) => t.ppg, RawReb: (t) => t.reb,
    FgPct: (t) => t.fgPct, ThreePct: (t) => t.threePct, FtPct: (t) => t.ftPct, Playmaking: (t) => t.apg, BallSecurity: (t) => t.astTo, OffReb: (t) => t.orebPct, DefReb: (t) => t.drebPct, Steals: (t) => t.spg, Blocks: (t) => t.bpg,
    InteriorDef: inv((t) => t.opp.opp2ptPct), PerimDefense: inv((t) => t.opp.opp3ptPct), TransitionDef: inv((t) => t.opp.oppPtsFb), PaintDef: inv((t) => t.opp.oppPtsPaint), TurnoversForced: (t) => t.opp.oppTov, FastBreak: (t) => t.ptsFb, SecondChance: (t) => t.pts2ndChance,
    PtsOffTov: (t) => t.ptsOffTov, PaintPts: (t) => t.ptsPaint, TurnoverAvoidance: inv((t) => t.tovPct), FtaRate: (t) => t.ftaRate, ShotProfile: (t) => t.pctPts3pt, BallMovement: (t) => t.pctFgmAst,
  };
  const DEC = { Offense: (c) => c.offRtg, Defense: inv((c) => c.defRtg), NetRating: (c) => c.netRtg, Efficiency: (c) => c.ts, Rebounding: (c) => c.rebPct, WinPct: (c) => c.winPct };
  const valores = (leer, lista) => lista.map(leer).filter((x) => x !== null && x !== undefined);
  const conDec = fichas.filter((t) => t.clutch).map((t) => t.clutch);
  for (const t of fichas) {
    t.percentiles = Object.fromEntries(Object.entries(MEDIDAS).map(([k, leer]) => [k, percentil(leer(t), valores(leer, fichas))]));
    if (t.clutch) t.clutch.percentiles = Object.fromEntries(Object.entries(DEC).map(([k, leer]) => [k, percentil(leer(t.clutch), valores(leer, conDec))]));
    // Nota del equipo: eficiencia frente a la media de la liga, corregida por la dificultad del calendario.
    const base = { of: t.adjOff ?? t.offRtg - ortgLiga, de: t.adjDef ?? ortgLiga - t.defRtg }, nota = (x) => Math.round(entre(80 + 1.6 * x, 60, 99));
    const ovr = nota(base.of + base.de);
    t.rating = { ovr, off: nota(base.of), def: nota(base.de) };
  }
  return fichas.sort((a, b) => b.rating.ovr - a.rating.ovr || b.netRtg - a.netRtg);
}

// ── Formato de archivo ─────────────────────────────────────────────────────────
/** Guarda una lista de fichas por columnas: cada nombre de campo aparece una sola vez y el archivo pesa cinco veces menos. */
export function enColumnas(fichas) {
  const columnas = [];
  const recorrer = (obj, ruta) => {
    for (const [k, v] of Object.entries(obj)) {
      const r = ruta ? `${ruta}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) recorrer(v, r);
      else if (!columnas.includes(r)) columnas.push(r);
    }
  };
  for (const f of fichas) recorrer(f, '');
  // Un grupo que falta en una ficha (por ejemplo, `clutch: null`) no debe quedar como columna suelta.
  const utiles = columnas.filter((c) => !columnas.some((o) => o.startsWith(`${c}.`)));
  const leer = (f, ruta) => ruta.split('.').reduce((o, k) => (o === null || o === undefined ? null : o[k] ?? null), f);
  const tabla = fichas.map((f) => utiles.map((c) => leer(f, c))), conDatos = utiles.map((_, i) => tabla.some((x) => x[i] !== null));
  // `vacias`: datos que no existen para esa temporada. Se nombran una vez y la web los lee como `null`.
  return { columnas: utiles.filter((_, i) => conDatos[i]), vacias: utiles.filter((_, i) => !conDatos[i]), filas: tabla.map((x) => x.filter((_, i) => conDatos[i])) };
}

const OPCIONALES = ['clutch', 'shotZones', 'bio'];
const sinDatos = (o) => Object.values(o).every((v) => v === null || (typeof v === 'object' && !Array.isArray(v) && sinDatos(v)));

/** Lo contrario de `enColumnas`. La web tiene su copia en TypeScript. */
export function desdeColumnas({ columnas, vacias = [], filas }) {
  const rutas = [...columnas, ...vacias].map((c) => c.split('.'));
  return filas.map((fila) => {
    const f = {};
    rutas.forEach((ruta, i) => {
      let o = f;
      for (let k = 0; k < ruta.length - 1; k++) o = o[ruta[k]] ??= {};
      o[ruta.at(-1)] = fila[i] ?? null;
    });
    // Un grupo opcional sin ningún dato vuelve a ser `null`.
    for (const k of OPCIONALES) if (f[k] && sinDatos(f[k])) f[k] = null;
    return f;
  });
}
