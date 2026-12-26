/**
 * El director deportivo: cuánto vale cada jugador frente a lo que cobra, qué le falta a cada equipo y qué traspasos mejorarían a los dos lados.
 *
 * No hay opiniones: lo que rinde un jugador sale de las curvas de desarrollo (desarrollo.mjs), lo que cambia un equipo sale del mismo modelo que
 * pronostica los partidos (aporte por minuto y reparto de minutos) y si se puede hacer lo dicen las reglas salariales (traspaso.mjs).
 * Lo que sí es criterio nuestro está aquí arriba, a la vista: cuánto le importa a cada equipo ganar hoy o mañana.
 */
import { repartir } from './minutos.mjs';
import { preparar, recorte, simular } from './simulacion.mjs';
import { revisarTraspaso } from './traspaso.mjs';

const M = 1e6, suma = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0), redondo = (x, d) => Number(x.toFixed(d)), entre = (x, a, b) => Math.min(b, Math.max(a, x));

/** Cuánto pesa ganar esta temporada (hoy) y lo que valdrán los contratos (futuro) según el momento del equipo. */
export const MOMENTOS = {
  aspirante: { hoy: 1, futuro: .6 }, playoffs: { hoy: .7, futuro: .8 }, frontera: { hoy: .4, futuro: .9 }, reconstruccion: { hoy: .05, futuro: 1 },
};
/** Valor aproximado de las elecciones del draft que igualan un traspaso, en millones: lo que suelen rendir por encima de lo que cobran. */
export const RONDAS = [['none', 0], ['second', 3], ['seconds', 6], ['first', 14], ['firsts', 28]];
/** Lo que tiene que aportar (victorias en 82 partidos) el jugador por el que se da una primera ronda, o dos. */
const PIDE = { first: 2.8, firsts: 4.5 };
/** Lo que tiene que ganar cada equipo, como poco, para que sea una idea, en millones. */
const GANA = 2.5;
/** Lo máximo que un equipo que quiere ganar hipoteca su futuro por mejorar hoy, en millones. */
const HIPOTECA = 16;
/** Un punto por partido de más equivale a unas 2,6 victorias en 82 partidos. */
const POR_PUNTO = 2.6;
const DESCUENTO = .88, ANOS = 5;
/** Los demás equipos no se creen del todo ninguna medición, y con razón: un chollo o un mal contrato se cotiza por algo más de la mitad de lo que dice la nuestra. */
const CREDITO = .6;

// ── Chollos y sobrepagados ───────────────────────────────────────────────────────
/**
 * Precio de una victoria en el mercado de esta temporada: lo que paga toda la liga por encima del mínimo entre las victorias que aportan sus jugadores.
 * Un jugador «vale» el mínimo más lo que aporta a ese precio. No hay máximo: por eso las grandes estrellas salen baratas aunque cobren el máximo.
 */
export function precios(C, D) {
  const l = Object.entries(C.jugadores).filter(([, c]) => c.salario && !c.dosVias), minimo = C.topes.minimo, victorias = suma(l, ([id]) => Math.max(0, D[id]?.[3] ?? 0));
  const precio = suma(l, ([, c]) => Math.max(0, c.salario - minimo)) / victorias;
  return { minimo, precio, vale: (v) => minimo + precio * Math.max(0, v) };
}

/** Lo que le queda de valor a un contrato: lo que rendirá menos lo que cobrará, año a año, con los lejanos contando menos. En millones. */
export function activo(c, d, P, fin, queda) {
  if (!c.salario || !d) return 0;
  // Las estrellas valen algo más que la suma de sus partes: solo juegan cinco a la vez.
  const util = (v) => P.vale(v * (1 + Math.max(0, v) / 45)), anos = new Map(d[5].map((a) => [a[0], a[6] ?? 0]));
  let total = queda * (util(d[3]) - c.salario);
  const hasta = Math.min(fin + ANOS, Math.max(c.hasta ?? fin, c.extension ? fin + c.extension[1] : 0));
  for (let t = fin + 1; t <= hasta; t++) {
    const salario = c.extension && t > (c.hasta ?? fin) ? c.extension[0] / c.extension[1] : c.salario;
    total += DESCUENTO ** (t - fin) * (util(anos.get(t) ?? 0) - salario);
  }
  return (CREDITO * total) / M;
}

// ── Qué le falta a cada equipo ───────────────────────────────────────────────────
/** Cada necesidad: cómo se mide en el equipo (siempre más es mejor) y qué percentil de los jugadores la arregla. */
export const NECESIDADES = {
  tiro: { equipo: (e) => [e.threePct, e.fg3m], jugador: (p) => p.Shooting, peso: 1 },
  creacion: { equipo: (e) => [e.offRtg, e.ftaRate], jugador: (p) => media(p.ScoringIndex, p.ShotCreation), peso: 1 },
  pase: { equipo: (e) => [e.astPct, e.astTo], jugador: (p) => p.PlayCreation, peso: .8 },
  cuidado: { equipo: (e) => [-e.tovPct], jugador: (p) => p.BallSecurity, peso: .5 },
  rebote: { equipo: (e) => [e.rebPct], jugador: (p) => media(p.DReb, p.OReb), peso: .9 },
  aro: { equipo: (e) => [-e.opp.oppPtsPaint, e.bpg], jugador: (p) => p.InteriorD, peso: 1 },
  perimetro: { equipo: (e) => [-e.opp.oppEfgPct, e.opp.oppTov], jugador: (p) => p.PerimeterD, peso: 1 },
};
const media = (...l) => { const x = l.filter((v) => v !== null && v !== undefined); return x.length ? suma(x) / x.length : null; };
const lugar = (v, todos) => (100 * (todos.filter((x) => x < v).length + (todos.filter((x) => x === v).length - 1) / 2)) / (todos.length - 1);

/** { SIGLAS: { clave: percentil 0-100 en la liga } } */
export function perfiles(equipos) {
  const out = Object.fromEntries(equipos.map((e) => [e.abbreviation, {}]));
  for (const [k, n] of Object.entries(NECESIDADES)) {
    const cifras = equipos.map(n.equipo), porMedida = cifras[0].map((_, m) => cifras.map((c) => c[m]));
    equipos.forEach((e, i) => { out[e.abbreviation][k] = Math.round(suma(porMedida, (l) => lugar(l[i], l)) / porMedida.length); });
  }
  return out;
}

/**
 * Lo que cambia cada necesidad si entran unos y salen otros: de -1 a 1 por jugador, según su percentil y lo que juega (28 minutos cuentan enteros).
 * `l`: [{ minutos, percentiles }]
 */
export function arreglo(entran, salen) {
  const de = (p, s) => { const x = NECESIDADES[s].jugador(p.percentiles); return x === null || x === undefined ? 0 : ((x - 50) / 50) * Math.min(1, p.minutos / 28); };
  return Object.fromEntries(Object.keys(NECESIDADES).map((k) => [k, suma(entran, (p) => de(p, k)) - suma(salen, (p) => de(p, k))]));
}
/** Cuánto le hace falta algo a un equipo, de 0 a 1: nada a partir del percentil 55. */
export const falta = (percentil) => entre((55 - percentil) / 55, 0, 1);

export const grupo = (pos) => (/G/.test(pos ?? '') ? 'G' : /C/.test(pos ?? '') ? 'C' : 'F');
export const momento = ({ playoffs, titulo }) => (titulo >= .03 ? 'aspirante' : playoffs >= .62 ? 'playoffs' : playoffs >= .22 ? 'frontera' : 'reconstruccion');

// ── Efecto de un traspaso ────────────────────────────────────────────────────────
/** Puntos por partido de una plantilla y minutos de cada grupo de posiciones. `l`: [{ minutos, prob, margen, grupo }], donde margen es lo que aporta cada minuto. */
export function valorar(l) {
  const m = repartir(l), minutos = { G: 0, F: 0, C: 0 };
  let puntos = 0;
  l.forEach((p, i) => { puntos += m[i] * p.margen; minutos[p.grupo] += m[i]; });
  return { puntos, minutos, m };
}
/**
 * Puntos por partido que gana un equipo con un cambio de jugadores. Media de dos medidas que no siempre coinciden, sobre todo en jugadores de rol: la del
 * modelo de partidos (`modelo`, ya con el reparto de minutos nuevo) y las victorias que aporta cada uno (`entran` y `salen`, en 82 partidos).
 */
export const puntosDe = (modelo, entran, salen) => (modelo + (suma(entran) - suma(salen)) / POR_PUNTO) / 2;
/**
 * Lo que cambia la temporada: simula lo que queda con la fuerza nueva de los equipos. `base`: la de proyecciones.json. `puntos`: { posición en la lista
 * de equipos: puntos por partido que gana o pierde }. Con la misma semilla, la diferencia con la simulación original solo se debe al traspaso.
 */
export function temporadaCon(base, puntos, { veces = 4000, semilla = 1 } = {}) {
  const de = (i) => puntos[i] ?? 0, o = simular(preparar({ ...base, fuerza: base.fuerza.map((f, i) => f + de(i)), quedan: base.quedan.map(([l, v, m, d]) => [l, v, m + recorte(d) * (de(l) - de(v)), d]) }), { veces, semilla });
  return base.fuerza.map((_, i) => ({ victorias: o.victorias[i] / veces, playoffs: o.playoffs[i] / veces, titulo: o.titulo[i] / veces }));
}
/** Una plantilla coja paga un precio que el modelo de partidos no ve: menos de lo normal en una posición, o demasiado. En millones. */
const NORMAL = { G: [70, 120], F: [62, 125], C: [34, 66] };
const cojera = (min) => suma(Object.entries(NORMAL), ([g, [a, b]]) => Math.max(0, a - min[g], min[g] - b)) * .35;

/**
 * Todas las ideas de la liga. Prueba uno o dos jugadores por uno o dos entre cada par de equipos (y tres por uno), se queda con las legales que mejoran
 * a los dos y elige para cada equipo las mejores, sin repetir objetivo.
 */
export function buscarTraspasos({ C, D, jugadores, equipos, plantillas, proyeccion, fin, hoy, porEquipo = 5 }) {
  const P = precios(C, D), J = new Map(jugadores.map((j) => [j.id, j])), queda = suma(proyeccion, (p) => 82 - p.ganados - p.perdidos) / 82 / proyeccion.length, perfil = perfiles(equipos), estado = new Map(proyeccion.map((p) => [p.equipo, momento(p)]));
  const ficha = {}, partidos = Math.max(...jugadores.map((j) => j.stats.gp ?? 0));
  for (const [eq, l] of Object.entries(plantillas)) for (const p of l) {
    const c = C.jugadores[p.id], d = D[p.id], j = J.get(p.id); if (!c) continue;
    ficha[p.id] = { ...p, id: p.id, equipo: eq, c, d, v: d?.[3] ?? 0, estrella: d?.[4] ?? 0, edad: j?.age ?? p.edad ?? 27, grupo: grupo(j?.position ?? p.pos), jugado: j?.stats.gp ?? 0, percentiles: j?.percentiles ?? {}, activo: activo(c, d, P, fin, queda) };
  }
  const base = Object.fromEntries(Object.entries(plantillas).map(([eq, l]) => { const x = l.map((p) => ficha[p.id]).filter(Boolean); return [eq, { l: x, ...valorar(x) }]; }));
  /** Quién se puede mover en una idea: ni caras de la franquicia, ni recién llegados, ni quien no puede o puede negarse. */
  const mejores = Object.fromEntries(Object.entries(base).map(([eq, b]) => [eq, [...b.l].sort((a, z) => z.v - a.v).slice(0, 2).map((p) => p.id)]));
  const intocable = (p) => {
    const c = p.c, e = estado.get(p.equipo), cara = mejores[p.equipo][0] === p.id;
    if (!c.salario || c.dosVias || c.veto || c.bloqueado > C.topes.cierre || c.sinJuntar > hoy || c.extension || c.como === 'supuesto') return true;
    if (c.bloqueado && c.salario > 10 * M && (c.hasta ?? fin) > fin) return true; // acaba de firmar un contrato largo: nadie lo mueve a los seis meses
    if (!p.d || p.jugado < .35 * partidos) return true; // sin medición, o sin saber cómo volverá de una lesión larga, no hay idea
    if (p.v >= 10 || p.activo >= 45) return true; // nadie traspasa a quien sostiene un proyecto entero
    if (p.v >= 6 && (e === 'aspirante' || e === 'playoffs')) return true;
    if (p.edad <= 25 && (p.v >= 3.4 || p.estrella >= .2 || p.activo >= 16)) return true; // ni a un joven que ya rinde
    if (cara && (e !== 'reconstruccion' || p.edad <= 27) && p.v >= 3.5) return true;
    if (e === 'aspirante' && mejores[p.equipo].includes(p.id)) return true;
    return (J.get(p.id)?.bio?.experience ?? 9) === 0 && c.salario > 5.4 * M; // los novatos de lotería no se mueven en su primer invierno
  };
  const movibles = Object.fromEntries(Object.entries(base).map(([eq, b]) => [eq, b.l.filter((p) => !intocable(p))]));
  const datos = { ...C, jugadores: C.jugadores };

  /** Cuánto arregla (o empeora) lo que le falta al equipo: de -1 a 1 aprox. Solo cuentan los que juegan. */
  const encaje = (eq, entran, salen) => {
    const nivel = perfil[eq];
    return suma(Object.entries(arreglo(entran, salen)), ([k, x]) => falta(nivel[k]) * NECESIDADES[k].peso * x);
  };
  const evaluar = (eq, salen, entran) => {
    const b = base[eq], w = MOMENTOS[estado.get(eq)], fuera = new Set(salen), n = valorar([...b.l.filter((p) => !fuera.has(p)), ...entran]);
    const puntos = puntosDe(n.puntos - b.puntos, entran.map((p) => p.v), salen.map((p) => p.v)), futuro = suma(entran, (p) => p.activo) - suma(salen, (p) => p.activo), arregla = encaje(eq, entran, salen);
    const deporte = w.hoy * (puntos * POR_PUNTO * P.precio / M + entre(arregla, -1.5, 1.5) * 5) - Math.max(0, cojera(n.minutos) - cojera(b.minutos)) * Math.max(.4, w.hoy);
    return { puntos, futuro, arregla, neto: deporte + w.futuro * futuro, n };
  };

  const siglas = Object.keys(base), combos = (l) => [...l.map((x) => [x]), ...l.flatMap((x, i) => l.slice(i + 1).map((y) => [x, y]))], pares = Object.fromEntries(siglas.map((e) => [e, combos(movibles[e]).map((l) => ({ l, s: suma(l, (p) => p.c.salario) }))]));
  const buenas = [];
  for (let i = 0; i < siglas.length; i++) for (let k = i + 1; k < siglas.length; k++) {
    const A = siglas[i], B = siglas[k], a0 = estado.get(A), b0 = estado.get(B);
    for (const a of pares[A]) for (const b of pares[B]) {
      // Primero lo barato: que los salarios se parezcan y que haya algo de verdad en juego.
      const alto = Math.max(a.s, b.s), bajo = Math.min(a.s, b.s); if (alto < 5 * M || alto > 1.25 * bajo + 9.4 * M || alto > 2 * bajo + .25 * M) continue;
      if (Math.max(...a.l.map((p) => p.v), ...b.l.map((p) => p.v)) < 1.5) continue;
      const W = [MOMENTOS[a0].futuro, MOMENTOS[b0].futuro], tope = RONDAS[RONDAS.length - 1][1], x = evaluar(A, a.l, b.l); if (x.neto + W[0] * tope < GANA) continue; // ni con dos primeras rondas
      const y = evaluar(B, b.l, a.l); if (y.neto + W[1] * tope < GANA) continue;
      // Si a uno no le compensa, el otro añade la elección del draft más pequeña que lo arregle.
      // Quien reconstruye no paga primeras rondas y quien pelea por entrar no paga dos.
      const puede = (e, nombre) => !(nombre === 'first' && e === 'reconstruccion') && !(nombre === 'firsts' && (e === 'reconstruccion' || e === 'frontera'));
      let r = null;
      for (const [nombre, valor] of RONDAS) {
        if (x.neto >= GANA && y.neto >= GANA && !valor) { r = { nombre, valor, de: null }; break; }
        // Una primera ronda se paga por un titular y dos por uno de los mejores de su equipo: cuenta el mejor jugador que recibe quien la pone.
        if (!valor) continue;
        const vale = (l) => !(PIDE[nombre] > Math.max(...l.map((p) => p.v)));
        if (y.neto < GANA && vale(b.l) && puede(a0, nombre) && x.neto - W[0] * valor >= GANA && y.neto + W[1] * valor >= GANA) { r = { nombre, valor, de: A }; break; }
        if (x.neto < GANA && vale(a.l) && puede(b0, nombre) && y.neto - W[1] * valor >= GANA && x.neto + W[0] * valor >= GANA) { r = { nombre, valor, de: B }; break; }
      }
      if (!r) continue;
      // Un aspirante no empeora hoy por muchas elecciones que le den, y nadie se queda sin su mejor hombre a cambio de nadie mejor.
      if ((a0 === 'aspirante' && x.puntos < .15) || (b0 === 'aspirante' && y.puntos < .15) || (a0 === 'playoffs' && x.puntos < -.4) || (b0 === 'playoffs' && y.puntos < -.4)) continue;
      if ((MOMENTOS[a0].hoy > .5 && x.futuro - (r.de === A ? r.valor : 0) < -HIPOTECA - (r.nombre === 'firsts' ? 14 : 0)) || (MOMENTOS[b0].hoy > .5 && y.futuro - (r.de === B ? r.valor : 0) < -HIPOTECA - (r.nombre === 'firsts' ? 14 : 0))) continue;
      const v = revisarTraspaso([{ equipo: A, da: a.l.map((p) => p.id), recibe: b.l.map((p) => p.id) }, { equipo: B, da: b.l.map((p) => p.id), recibe: a.l.map((p) => p.id) }], datos, hoy); if (!v.legal) continue;
      // Cada uno tiene que poder explicarlo: arregla una carencia, mejora de verdad o gana futuro.
      const explica = (z, e) => z.arregla >= .12 || z.puntos >= .9 || (e !== 'aspirante' && z.futuro + (r.de ? r.valor : 0) >= 6); if (!explica(x, a0) || !explica(y, b0)) continue;
      const na = x.neto + (r.de === A ? -1 : r.de ? 1 : 0) * W[0] * r.valor, nb = y.neto + (r.de === B ? -1 : r.de ? 1 : 0) * W[1] * r.valor;
      buenas.push({ equipos: [A, B], da: [a.l.map((p) => p.id), b.l.map((p) => p.id)], ronda: r.nombre, de: r.de, desde: v.desde, neto: [na, nb], puntos: [x.puntos, y.puntos], futuro: [x.futuro, y.futuro], arregla: [x.arregla, y.arregla] });
    }
  }
  // Para cada equipo, las que más le dan sin que el otro salga perdiendo. Se eligen por turnos, una por equipo cada vez, para que toda la liga no persiga a los mismos.
  const listas = Object.fromEntries(siglas.map((eq) => [eq, { vistos: new Set(), rivales: new Map(), enviados: new Map(), out: [], i: 0, suyas: buenas.filter((t) => t.equipos.includes(eq)).map((t) => {
    const z = t.equipos.indexOf(eq);
    return { t, z, nota: t.neto[z] + .5 * Math.min(t.neto[1 - z], t.neto[z]) + 3 * t.arregla[z] - 2.5 * (t.da[0].length + t.da[1].length - 2) - (t.ronda === 'firsts' ? 5 : t.ronda === 'none' ? 0 : 1) };
  }).sort((a, b) => b.nota - a.nota) }])), cuantos = new Map(), mas = (m, x) => m.set(x, (m.get(x) ?? 0) + 1), van = (m, x) => m.get(x) ?? 0;
  for (let ronda = 0; ronda < porEquipo; ronda++) for (const eq of siglas) {
    const L = listas[eq];
    for (; L.i < L.suyas.length; L.i++) {
      const { t, z } = L.suyas[L.i], vende = estado.get(eq) === 'reconstruccion', rival = t.equipos[1 - z];
      const llega = [...t.da[1 - z]].sort((a, b) => (vende ? ficha[b].activo - ficha[a].activo : ficha[b].v - ficha[a].v))[0], sale = [...t.da[z]].sort((a, b) => ficha[b].c.salario - ficha[a].c.salario)[0];
      if (L.vistos.has(llega) || van(L.rivales, rival) >= 2 || van(L.enviados, sale) >= 2 || van(L.rivales, rival + sale) || van(cuantos, llega) >= 3) continue;
      L.vistos.add(llega); mas(L.rivales, rival); mas(L.rivales, rival + sale); mas(L.enviados, sale); mas(cuantos, llega);
      L.out.push({ con: rival, da: t.da[z], recibe: t.da[1 - z], ronda: t.ronda, pone: t.de === null ? null : t.de === eq ? 'da' : 'recibe', desde: t.desde, objetivo: llega, puntos: [redondo(t.puntos[z], 2), redondo(t.puntos[1 - z], 2)], futuro: [redondo(t.futuro[z], 1), redondo(t.futuro[1 - z], 1)] });
      break;
    }
  }
  const ideas = Object.fromEntries(siglas.map((eq) => [eq, listas[eq].out]));
  return { P, queda, ficha, base, perfil, estado, ideas, probadas: buenas.length, intocables: Object.fromEntries(siglas.map((e) => [e, base[e].l.filter(intocable).map((p) => p.id)])) };
}
