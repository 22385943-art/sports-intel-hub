/**
 * De las actas de los partidos a las fichas de jugadores y equipos de una temporada.
 * Lo usan el robot diario (temporada en curso) y la construcción del histórico.
 */
import { CAMPOS, calcular, combinar, posesiones, ratingsAjustados } from './metricas.mjs';
import { COLUMNAS } from './espn.mjs';
import { resumirDecisivas, valorarEquipos, valorarJugadores } from './valorar.mjs';

const cero = () => Object.fromEntries(CAMPOS.map((c) => [c, 0]));
const sumar = (a, b, campos = CAMPOS) => { for (const c of campos) a[c] = (a[c] ?? 0) + (b[c] ?? 0); return a; };
const DEC = ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov'];

/** Suma las actas: totales por jugador y equipo, totales del equipo y de sus rivales, y jugadas decisivas. */
export function sumarActas(actas) {
  const jugadores = new Map(), equipos = new Map(), juegos = [];
  for (const a of [...actas].sort((x, y) => x.inicio.localeCompare(y.inicio))) {
    const minutos = 240 + 25 * a.prorrogas, lados = [[a.local, a.visitante, a.ptsL > a.ptsV], [a.visitante, a.local, a.ptsV > a.ptsL]];
    juegos.push({ local: a.local, visitante: a.visitante, ptsL: a.ptsL, ptsV: a.ptsV, pos: posesiones(a.eq[a.local], a.eq[a.visitante]) });
    const deEquipo = new Map(a.j.map((x) => [x[0], x[1]]));
    for (const [eq, rival, gana] of lados) {
      const t = equipos.get(eq) ?? equipos.set(eq, { g: 0, mp: 0, v: 0, d: 0, ...cero(), rival: { mp: 0, ...cero() }, extra: { n: 0, contra: 0, pintura: 0, trasPerdida: 0, rival: { contra: 0, pintura: 0, trasPerdida: 0 } }, dec: { gp: 0, v: 0, a: {}, c: {} } }).get(eq);
      const propio = a.eq[eq], otro = a.eq[rival];
      t.g++; t.mp += minutos; t.rival.mp += minutos; if (gana) t.v++; else t.d++;
      sumar(t, propio); sumar(t.rival, otro);
      if (Number.isFinite(propio.pintura)) {
        const x = t.extra; x.n++;
        x.contra += propio.contra; x.pintura += propio.pintura; x.rival.contra += otro.contra; x.rival.pintura += otro.pintura;
        // ESPN anota en cada equipo los puntos que ENCAJA tras sus pérdidas: los que anota son los del rival.
        x.trasPerdida += otro.trasPerdida; x.rival.trasPerdida += propio.trasPerdida;
      }
      if (a.decisivo) {
        t.dec.gp++; if (gana) t.dec.v++;
        for (const [id, s] of Object.entries(a.dec)) { if (deEquipo.get(id) === eq) sumar(t.dec.a, s, DEC); else if (deEquipo.get(id) === rival) sumar(t.dec.c, s, DEC); }
      }
      // Los minutos de las actas vienen redondeados: se escalan para que el equipo sume exactamente los del partido.
      const filas = a.j.filter((x) => x[1] === eq), escala = minutos / filas.reduce((s, x) => s + x[3], 0);
      for (const x of filas) {
        const l = Object.fromEntries(COLUMNAS.map((c, i) => [c, x[i]])), clave = `${l.id}|${eq}`;
        const j = jugadores.get(clave) ?? jugadores.set(clave, { id: l.id, equipo: eq, g: 0, gs: 0, mp: 0, pm: 0, gan: 0, ...cero(), ultimo: '', dec: { gp: 0, v: 0, t: {} } }).get(clave);
        j.g++; j.gs += l.titular ?? 0; j.mp += l.mp * escala; j.pm = l.pm === null || j.pm === null ? null : j.pm + l.pm; j.gan += gana ? 1 : 0; j.ultimo = a.inicio; sumar(j, l);
        if (l.titular === null) j.gs = null;
        const s = a.decisivo ? a.dec[l.id] : null;
        if (s) { j.dec.gp++; if (gana) j.dec.v++; sumar(j.dec.t, s, DEC); }
      }
    }
  }
  return { jugadores: [...jugadores.values()].sort((a, b) => a.ultimo.localeCompare(b.ultimo)), equipos, juegos };
}

/** Eficiencia en los minutos decisivos: posesiones estimadas con los tiros, los rebotes de ataque y las pérdidas de esos minutos. */
function decisivasEquipo({ gp, v, a, c }) {
  if (!gp) return null;
  const pos = (x) => (x.fga ?? 0) + 0.44 * (x.fta ?? 0) - (x.orb ?? 0) + (x.tov ?? 0), n = (pos(a) + pos(c)) / 2;
  if (!n) return null;
  const r1 = (x) => Math.round(10 * x) / 10, of = (100 * (a.pts ?? 0)) / n, de = (100 * (c.pts ?? 0)) / n, reb = (x) => (x.orb ?? 0) + (x.drb ?? 0);
  return { ...resumirDecisivas(a, gp, v), possessions: Math.round(n), offRtg: r1(of), defRtg: r1(de), netRtg: r1(of - de), rebPct: reb(a) + reb(c) ? r1((100 * reb(a)) / (reb(a) + reb(c))) : null };
}

/**
 * Construye las fichas. `info`:
 *   persona(idActa) -> { id, espnId, nombre, pos, edad, novato, ficha }   · equipo(abbr) -> { id, nombre, conferencia, division }
 *   pbp: Map(id -> resumen) o null · pbpEquipos: Map(abbr -> { propio, rival }) o null
 *   oficial(id, equipos) -> métricas publicadas que sustituyen a las calculadas, o null (solo temporadas pasadas)
 */
export function construir(actas, info) {
  const S = sumarActas(actas), ajustes = ratingsAjustados(S.juegos);
  const { filas, equipos: E, liga } = calcular(S.jugadores.map((j) => ({ ...j, pos: info.persona(j.id).pos })), S.equipos, ajustes);
  const partidosEquipo = new Map([...S.equipos].map(([e, t]) => [e, t.g]));
  const porJugador = new Map();
  for (const f of S.jugadores) porJugador.set(f.id, [...(porJugador.get(f.id) ?? []), f]);

  const unidas = combinar(filas).map((f) => {
    const p = info.persona(f.id), partes = porJugador.get(f.id), pbp = info.pbp?.get(p.id) ?? null;
    const suma = (k) => (partes.some((x) => x[k] === null) ? null : partes.reduce((s, x) => s + x[k], 0));
    const dec = { gp: 0, v: 0, t: {} };
    for (const x of partes) { dec.gp += x.dec.gp; dec.v += x.dec.v; sumar(dec.t, x.dec.t, DEC); }
    // Eficiencia del equipo sin él: solo tiene sentido si ha jugado toda la temporada en el mismo sitio.
    const eq = f.equipos.length === 1 ? info.pbpEquipos?.get(f.equipo) : null;
    let fuera = null;
    if (pbp && eq && pbp.onOf !== null && pbp.onDef !== null) {
      const of = eq.propio.posOf - pbp.posOf, de = eq.propio.posDef - pbp.posDef;
      if (of > 100 && de > 100) fuera = { of: (100 * (eq.propio.pts - (pbp.onOf * pbp.posOf) / 100)) / of, de: (100 * (eq.rival.pts - (pbp.onDef * pbp.posDef) / 100)) / de };
    }
    const fila = { ...f, ...p, id: p.id, equipo: f.equipo, gs: suma('gs'), pctGan: suma('gan') / f.g, pm: suma('pm'), pbp, fuera, dec: dec.gp ? resumirDecisivas(dec.t, dec.gp, dec.v) : null };
    const oficial = info.oficial?.(fila);
    return oficial ? { ...fila, ...oficial } : fila;
  });

  const tsLiga = (100 * liga.pts) / (2 * (liga.fga + 0.44 * liga.fta));
  const jugadores = valorarJugadores(unidas, { partidosEquipo, tsLiga });
  const equipos = valorarEquipos([...E].map(([abbr, t]) => {
    const pb = info.pbpEquipos?.get(abbr), x = S.equipos.get(abbr).extra, completo = x.n === t.g;
    const extra = completo || pb ? { ...(completo ? { contra: x.contra, pintura: x.pintura, trasPerdida: x.trasPerdida } : {}), segunda: pb ? (pb.propio.segunda / pb.propio.pj) * t.g : undefined,
      rival: { ...(completo ? x.rival : {}), segunda: pb ? (pb.rival.segunda / pb.rival.pj) * t.g : undefined } } : null;
    return { ...info.equipo(abbr), abbr, v: t.v, d: t.d, t, aj: ajustes.get(abbr), extra, asistidas2: pb?.propio.asistidas2, asistidas3: pb?.propio.asistidas3, dec: decisivasEquipo(t.dec) };
  }), { ortgLiga: liga.ortg });

  const r1 = (x) => Math.round(10 * x) / 10;
  return { jugadores, equipos, liga: { offRtg: r1(liga.ortg), pace: r1(liga.ritmo), ppg: r1(liga.ppg), ts: r1(tsLiga), efg: r1((100 * (liga.fgm + 0.5 * liga.tpm)) / liga.fga), threePct: r1((100 * liga.tpm) / liga.tpa), ftPct: r1((100 * liga.ftm) / liga.fta), threeRate: r1((100 * liga.tpa) / liga.fga) } };
}
