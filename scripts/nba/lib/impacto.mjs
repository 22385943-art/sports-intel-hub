/**
 * Lo que le pasa al equipo con y sin cada jugador, sacado solo de las actas: más/menos, diferencia de puntos por 100 posesiones
 * con él en la pista y en el banquillo («on/off»), y victorias cuando juega y cuando falta.
 * Vale para cualquier temporada desde 1996-97 y para cualquier momento de ella: es lo que permite aprender de ello.
 */
import { posesiones } from './metricas.mjs';

const r1 = (x) => Math.round(10 * x) / 10;

/** Map(id del acta -> { pm, on, off, onOff, fiable, con: [v, d], sin: [v, d] }). `on` y `off` son null si no hay minutos suficientes para decir nada. */
export function impactoEnElEquipo(actas) {
  const orden = [...actas].sort((a, b) => a.inicio.localeCompare(b.inicio)), partidos = new Map(), jugador = new Map();
  for (const a of orden) {
    const pos = posesiones(a.eq[a.local], a.eq[a.visitante]), minutos = 48 + 5 * a.prorrogas;
    for (const [eq, dif] of [[a.local, a.ptsL - a.ptsV], [a.visitante, a.ptsV - a.ptsL]]) {
      const lista = partidos.get(eq) ?? partidos.set(eq, []).get(eq), n = lista.push({ dif, pos }) - 1, filas = a.j.filter((x) => x[1] === eq), escala = (5 * minutos) / filas.reduce((s, x) => s + x[3], 0);
      for (const x of filas) {
        const etapas = jugador.get(x[0]) ?? jugador.set(x[0], []).get(x[0]);
        if (etapas.at(-1)?.eq !== eq) etapas.push({ eq, juega: new Map() });
        etapas.at(-1).juega.set(n, { pm: x[18], parte: Math.min(1, (x[3] * escala) / minutos) });
      }
    }
  }
  const out = new Map();
  for (const [id, etapas] of jugador) {
    let pm = 0, posOn = 0, difOff = 0, posOff = 0; const con = [0, 0], sin = [0, 0];
    etapas.forEach((et, i) => {
      // Un partido sin él solo cuenta si ya (o todavía) era de ese equipo: desde el principio en el primero y hasta el final en el último.
      const lista = partidos.get(et.eq), nums = [...et.juega.keys()], desde = i === 0 ? 0 : nums[0], hasta = i === etapas.length - 1 ? lista.length - 1 : nums.at(-1);
      for (let n = desde; n <= hasta; n++) {
        const p = lista[n], y = et.juega.get(n), cuenta = y ? con : sin; cuenta[p.dif > 0 ? 0 : 1]++;
        if (y && pm !== null) { if (y.pm === null) pm = null; else pm += y.pm; }
        posOn += y ? y.parte * p.pos : 0; posOff += y ? (1 - y.parte) * p.pos : p.pos; difOff += p.dif - (y ? y.pm ?? 0 : 0);
      }
    });
    const vale = pm !== null && posOn >= 200 && posOff >= 200, on = vale ? (100 * pm) / posOn : null, off = vale ? (100 * difOff) / posOff : null, h = (posOn * posOff) / (posOn + posOff);
    out.set(id, { pm, on: vale ? r1(on) : null, off: vale ? r1(off) : null, onOff: vale ? r1(on - off) : null, fiable: vale ? h / (h + 800) : 0, con, sin });
  }
  return out;
}

const pct = ([v, d]) => (v + d ? (100 * v) / (v + d) : 0);
/** Cuánto gana de más el equipo con él, en puntos de porcentaje. Con pocos partidos de ausencia la diferencia se acerca a cero: casi todo es azar. */
export const ganaConEl = ({ con, sin }) => { const n = sin[0] + sin[1]; return n && con[0] + con[1] ? ((pct(con) - pct(sin)) * n) / (n + 12) : 0; };

/**
 * Todo lo que se sabe de un candidato en un momento de la temporada. De aquí elige cada premio (prediccion/premios/aprender.py decide cuánto pesa cada cosa).
 * j: ficha de construir() · e: su equipo · x: su impacto · a: su temporada anterior ({ ppg, rpg, apg, mpg, ts, bpm, novato }) o null · c: { puesto: Map, mejor: Map }
 */
export function rasgos(j, e, x, a, c) {
  const s = j.stats, v = j.adv, g = s.gp, por48 = s.mpg / 48, R = {
    ppg: s.ppg, rpg: s.rpg, apg: s.apg, spg: s.spg, bpg: s.bpg, topg: s.topg, robosTapones: s.spg + s.bpg, orb: s.oreb, drb: s.dreb, mpg: s.mpg, triples: s.fg3m,
    ts: v.ts, rts: v.rTS, efg: v.efg, tc: s.fgPct, tl: s.ftPct, usg: v.usg, per: v.per, bpm: v.bpm, obpm: v.obpm, dbpm: v.dbpm, bpmin: (v.bpm + 2) * por48, dbpmin: (v.dbpm + 1) * por48,
    vorp: (82 * v.vorp) / e.gp, ws: (82 * v.ws) / e.gp, dws: (82 * v.dws) / e.gp, ws48: v.ws48, stlPct: v.stlPct, blkPct: v.blkPct, drebPct: v.drebPct, astPct: v.astPct, tovPct: v.tovPct, drtg: v.drtg,
    extra: ((v.rTS / 100) * 2 * s.ppg) / Math.max(0.3, (2 * v.ts) / 100), // puntos por partido que mete de más con los mismos tiros que un jugador medio
    pct: e.winPct, puesto: c.puesto.get(e.abbreviation), neto: e.adjNet, defensa: e.adjDef, ataque: e.adjOff, presencia: g / e.gp,
    pm: x?.pm != null ? x.pm / g : 0, onOff: x?.onOff != null ? x.onOff * x.fiable : 0, enPista: x?.on != null ? x.on * x.fiable : 0, ganaConEl: x ? ganaConEl(x) : 0, mejor: c.mejor.get(j.teamId) === j.id ? 1 : 0,
  };
  if (a) Object.assign(R, { mPpg: s.ppg - a.ppg, mBpm: v.bpm - a.bpm, mResto: s.rpg + s.apg - a.rpg - a.apg, mMpg: s.mpg - a.mpg, mTs: v.ts - a.ts, mP36: (36 * s.ppg) / s.mpg - (36 * a.ppg) / a.mpg, segundo: a.novato ? 1 : 0 });
  return R;
}

/** Lo que hay que saber de la liga entera para los rasgos: puesto de cada equipo y mejor jugador de cada uno. */
export function contextoRasgos(R) {
  const equipos = [...R.equipos].sort((a, b) => b.winPct - a.winPct || b.adjNet - a.adjNet), mejor = new Map(), nota = new Map();
  for (const j of R.jugadores) { const n = ((j.adv.bpm + 2) * j.stats.min) / 48; if (n > (nota.get(j.teamId) ?? -99)) { nota.set(j.teamId, n); mejor.set(j.teamId, j.id); } }
  return { puesto: new Map(equipos.map((e, i) => [e.abbreviation, i + 1])), mejor };
}
