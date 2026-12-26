// Motor de pronóstico de partidos.
//
// Recorre los partidos en orden y, antes de cada uno, calcula lo que se sabía en ese momento; después se actualiza con
// el acta. El mismo código sirve para aprender de 22 temporadas, para examinarse y para pronosticar en directo, de modo
// que un pronóstico nunca puede usar información posterior al partido.
//
// Tres piezas:
//   1. Equipos: fuerza en ataque, en defensa y ritmo, corregida tras cada partido según el rival y la cancha.
//   2. Jugadores: lo que hace cada uno por minuto, los minutos que se le esperan y un valor propio que no sale en el
//      acta y que se aprende de su más/menos, descontando a los compañeros y a los rivales.
//   3. Una fórmula lineal que pesa todo lo anterior, aprendida en prediccion/partidos/aprender.mjs.

export const STATS = ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'];
const NS = STATS.length, NQ = NS + 1; // las 15 estadísticas y el valor propio
const DIA = 864e5;

/** Franquicias que cambiaron de siglas: su fuerza y su historial continúan. */
const HOY = { NJN: 'BKN', SEA: 'OKC', VAN: 'MEM', CHH: 'CHA', NOK: 'NOP', NOH: 'NOP' };
export const siglasHoy = (x) => HOY[x] ?? x;

/** Latitud, longitud y huso horario (0 = Este) de cada pabellón, para los viajes. */
const LUGAR = {
  ATL: [33.76, -84.4, 0], BOS: [42.37, -71.06, 0], BKN: [40.68, -73.98, 0], CHA: [35.23, -80.84, 0], CHI: [41.88, -87.67, 1], CLE: [41.5, -81.69, 0], DAL: [32.79, -96.81, 1], DEN: [39.75, -105.01, 2],
  DET: [42.34, -83.06, 0], GSW: [37.77, -122.39, 3], HOU: [29.75, -95.36, 1], IND: [39.76, -86.16, 0], LAC: [33.95, -118.34, 3], LAL: [34.04, -118.27, 3], MEM: [35.14, -90.05, 1], MIA: [25.78, -80.19, 0],
  MIL: [43.05, -87.92, 1], MIN: [44.98, -93.28, 1], NOP: [29.95, -90.08, 1], NYK: [40.75, -73.99, 0], OKC: [35.46, -97.52, 1], ORL: [28.54, -81.38, 0], PHI: [39.9, -75.17, 0], PHX: [33.45, -112.07, 2],
  POR: [45.53, -122.67, 3], SAC: [38.58, -121.5, 3], SAS: [29.43, -98.44, 1], TOR: [43.64, -79.38, 0], UTA: [40.77, -111.9, 2], WAS: [38.9, -77.02, 0],
};
/** Miles de kilómetros entre dos pabellones. */
function distancia(a, b) {
  const R = Math.PI / 180, x = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2;
  return 12.742 * Math.asin(Math.sqrt(x));
}

// Ajustes elegidos probando unas cincuenta variantes con los partidos de 2016-17 a 2025-26 (ver prediccion/partidos).
const A = {
  k: .02, kRapida: .06, arrastre: .75, kRitmo: .06, inicio: 12, // equipos: cuánto corrige cada partido y cuánto queda de un año a otro
  kCancha: .003, suerte3: .6, suerteTL: .6, //                      la ventaja de campo evoluciona; el 60 % de la suerte del tiro no cuenta
  previos: 250, tauLargo: 800, tauMedio: 120, tauCorto: 18, //      jugadores: minutos de prudencia y memoria (en días)
  var0: 3, deriva: .001, ruido: 450, //                             valor propio: incertidumbre inicial, cuánto cambia y ruido del más/menos
  memoriaHabitual: .9,
};
/** Puntos que vale cada estadística; solo sirve para repartir el más/menos entre compañeros. */
const REPARTO = [0.09, 0.17, -0.12, -0.08, 0.11, 0.56, -0.32, 0.24, 0.14, 0.21, 0.75, 0.23, -0.14, -0.22, 0.19];
/** Valoraciones propias del total de puntos: [cuánto corrige la anotación, cuánto corrige el ritmo]. */
const TOTAL = [[.02, .04], [.06, .12]], ARRASTRE_TOTAL = .7, INICIO_TOTAL = 10;

const posesiones = (e) => e.fga + .44 * e.fta - e.orb + e.tov;
const entre = (x, a, b) => Math.min(b, Math.max(a, x));

/** Pasa un acta (histórica o de la temporada en curso) a lo que necesita el motor. */
export function desdeActa(a, fin, { neutral = false, id = (x) => x } = {}) {
  const lado = (eq) => (siglasHoy(eq) === siglasHoy(a.local) ? 1 : 0);
  return {
    id: a.id, fin, dia: Math.round(Date.parse(a.dia) / DIA), tipo: a.tipo ?? 'regular', neutral: neutral || enBurbuja(a.dia), L: siglasHoy(a.local), V: siglasHoy(a.visitante),
    pL: a.ptsL, pV: a.ptsV, prorrogas: a.prorrogas, eL: a.eq[a.local], eV: a.eq[a.visitante],
    j: a.j.map((x) => [id(x[0]), lado(x[1]), ...x.slice(2)]), np: (a.np ?? []).map(([j, eq, motivo]) => [id(j), lado(eq), /coach/i.test(motivo ?? '') ? 1 : 0]),
  };
}
/** Entre julio y octubre de 2020 se jugó todo en Orlando: ningún equipo era local. */
const enBurbuja = (dia) => dia >= '2020-07-22' && dia <= '2020-10-12';
/** Quiénes estaban disponibles en un partido ya jugado: los que jugaron y los que se quedaron en el banquillo por decisión técnica. */
export const disponibles = (g) => [0, 1].map((z) => [...g.j.filter((x) => x[1] === z && x[3] > 0).map((x) => ({ id: x[0], prob: 1 })), ...g.np.filter((x) => x[1] === z && x[2]).map((x) => ({ id: x[0], prob: 1 }))]);

export function crearMotor(guardado) {
  const equipos = new Map(), jugadores = new Map();
  const liga = { temp: 0, mu: 105, ritmo: 97, cancha: 2.6, t: TOTAL.map(() => ({ mu: 210, ritmo: 97 })), tiro: [350, 1000, 770, 1000], bajaMin: 1e-9, baja: new Float64Array(NS) };
  if (guardado) {
    Object.assign(liga, structuredClone(guardado.liga), { baja: Float64Array.from(guardado.liga.baja) });
    for (const [eq, e] of Object.entries(guardado.equipos)) equipos.set(eq, structuredClone(e));
    for (const [id, u, ult, min, n, minC, nC, minM, nM, b, v, ...s] of guardado.jugadores) jugadores.set(id, { u, ult, min, n, minC, nC, minM, nM, b, v, s: Float64Array.from(s) });
  }
  const equipo = (t) => equipos.get(t) ?? equipos.set(t, { o: 0, d: 0, o2: 0, d2: 0, r: 0, t: TOTAL.map(() => [0, 0]), n: 0, w: 0, dias: [], sitio: null, hab: null }).get(t);

  /** Ficha de un jugador puesta al día: lo antiguo va pesando menos. */
  function ficha(id, dia) {
    let P = jugadores.get(id);
    if (!P) jugadores.set(id, (P = { u: dia, ult: null, min: 0, n: 0, minC: 0, nC: 0, minM: 0, nM: 0, b: 0, v: A.var0, s: new Float64Array(NS) }));
    const dt = dia - P.u;
    if (dt > 0) {
      const l = Math.exp(-dt / A.tauLargo), m = Math.exp(-dt / A.tauMedio), c = Math.exp(-dt / A.tauCorto);
      for (let s = 0; s < NS; s++) P.s[s] *= l;
      P.min *= l; P.n *= l; P.minM *= m; P.nM *= m; P.minC *= c; P.nC *= c; P.v = Math.min(A.var0, P.v + A.deriva * dt); P.u = dia;
    }
    return P;
  }
  /** Producción por minuto, acercada a la de un suplente cuando hay pocos minutos. */
  const tasa = (P, s) => (P.s[s] + A.previos * liga.baja[s] / liga.bajaMin) / (P.min + A.previos);
  /** Lo que se sabe de los minutos de un jugador: media reciente, media de la temporada, media larga, partidos recientes y si vuelve de una ausencia. */
  function minutos(P, dia) {
    const l = P.n < .05 ? 10 : P.min / P.n, m = P.nM < .05 ? l : P.minM / P.nM, c = P.nC < .05 ? m : P.minC / P.nC;
    return [c, m, l, Math.min(P.nC, 6), P.ult === null || dia - P.ult > 20 ? 1 : 0];
  }

  function cambioDeTemporada(fin) {
    if (fin === liga.temp) return;
    for (const e of equipos.values()) { for (const c of ['o', 'd', 'o2', 'd2', 'r']) e[c] *= A.arrastre; e.t = e.t.map(([a, b]) => [a * ARRASTRE_TOTAL, b * ARRASTRE_TOTAL]); Object.assign(e, { n: 0, w: 0, dias: [], sitio: null, hab: null }); }
    for (const P of jugadores.values()) P.v = Math.min(A.var0, P.v + A.var0 * .25);
    liga.temp = fin;
  }

  /**
   * Lo que se sabe antes de un partido. `plantel`: [visitantes, locales], cada jugador con su probabilidad de jugar.
   * `sabido`: último día con información, si el partido está lejos; `pleno`: ya habrá recuperado sus minutos tras la lesión.
   */
  function previa({ fin, dia, L, V, neutral = false, tipo = 'regular' }, plantel, edad = () => null, sabido = dia) {
    cambioDeTemporada(fin); const hoy = Math.min(dia, sabido);
    const H = equipo(L), W = equipo(V), cancha = neutral ? 0 : liga.cancha, ritmo = liga.ritmo + H.r + W.r;
    const eH = liga.mu + H.o - W.d + cancha / 2, eW = liga.mu + W.o - H.d - cancha / 2;
    const descanso = (e) => (e.dias.length ? Math.min(dia - e.dias.at(-1), 6) : 6), viaje = (e) => (e.sitio && !neutral && descanso(e) < 5 ? distancia(LUGAR[e.sitio], LUGAR[L]) : 0);
    const lado = (e) => { const d = descanso(e); return { n: e.n, pct: (e.w + 4) / (e.n + 8), descanso: d, seguido: d === 1 ? 1 : 0, carga: e.dias.filter((x) => dia - x <= 4).length, km: viaje(e) }; };
    return {
      L, V, tipo, neutral, casa: lado(H), fuera: lado(W), ritmo, cancha: cancha * ritmo / 100, base: (eH - eW) * ritmo / 100, total: (eH + eW) * ritmo / 100, rapida: (H.o2 - W.d2 - W.o2 + H.d2) * ritmo / 100,
      husos: neutral ? 0 : Math.abs(LUGAR[W.sitio ?? V][2] - LUGAR[L][2]), altura: !neutral && (L === 'DEN' || L === 'UTA') ? 1 : 0,
      propias: liga.t.map((l, i) => [l.mu + H.t[i][0] + W.t[i][0], l.ritmo + H.t[i][1] + W.t[i][1]]), habitual: [W.hab, H.hab],
      j: plantel.map((l) => l.map(({ id, prob, pleno }) => { const P = ficha(id, hoy), t = new Float64Array(NQ), x = minutos(P, hoy); for (let s = 0; s < NS; s++) t[s] = 36 * tasa(P, s); t[NS] = P.b * .75; if (pleno) x[4] = 0; return { id, prob, t, x, edad: edad(id) ?? 27 }; })), // el valor propio va por 48 minutos; aquí, por 36
    };
  }

  /** Aprende de un partido terminado. `q`: lo que sumaban las dos plantillas antes de jugar ([visitante, local]). */
  function tras(g, q) {
    cambioDeTemporada(g.fin);
    const H = equipo(g.L), W = equipo(g.V), cancha = g.neutral ? 0 : liga.cancha, ritmo = liga.ritmo + H.r + W.r, esperaH = liga.mu + H.o - W.d + cancha / 2, esperaW = liga.mu + W.o - H.d - cancha / 2;
    const pos = (posesiones(g.eL) + posesiones(g.eV)) / 2, real = pos / ((48 + 5 * g.prorrogas) / 48);
    // Puntos sin la suerte del tiro: parte del acierto en triples y tiros libres vuelve a lo esperado de quienes tiraron.
    const [tpm, tpa, ftm, fta] = liga.tiro, p3 = tpm / tpa, p1 = ftm / fta, azar = [0, 0];
    for (const x of g.j) {
      const P = jugadores.get(x[0]), s = P?.s ?? [];
      if (x[8] > 0) azar[x[1]] += A.suerte3 * 3 * (x[8] * ((s[3] ?? 0) + 240 * p3) / ((s[4] ?? 0) + 240) - x[7]);
      if (x[10] > 0) azar[x[1]] += A.suerteTL * (x[10] * ((s[5] ?? 0) + 60 * p1) / ((s[6] ?? 0) + 60) - x[9]);
    }
    const aH = 100 * (g.pL + azar[1]) / pos, aW = 100 * (g.pV + azar[0]) / pos, e1 = aH - esperaH, e2 = aW - esperaW, eR = real - ritmo;
    const kH = Math.max(A.k, .5 / (H.n + A.inicio)), kW = Math.max(A.k, .5 / (W.n + A.inicio));
    const f1 = aH - (liga.mu + H.o2 - W.d2 + cancha / 2), f2 = aW - (liga.mu + W.o2 - H.d2 - cancha / 2);
    H.o += kH * e1; W.d -= kW * e1; W.o += kW * e2; H.d -= kH * e2; H.r += A.kRitmo * eR; W.r += A.kRitmo * eR;
    H.o2 += A.kRapida * f1; W.d2 -= A.kRapida * f1; W.o2 += A.kRapida * f2; H.d2 -= A.kRapida * f2;
    liga.mu += .004 * ((aH + aW) / 2 - liga.mu); liga.ritmo += .008 * eR;
    if (!g.neutral) liga.cancha += A.kCancha * (e1 - e2);
    TOTAL.forEach(([kp, kr], i) => {
      const l = liga.t[i], h = H.t[i], w = W.t[i], d = 100 * (g.pL + g.pV) / pos - (l.mu + h[0] + w[0]), r = real - (l.ritmo + h[1] + w[1]), ih = .5 / (H.n + INICIO_TOTAL), iw = .5 / (W.n + INICIO_TOTAL);
      h[0] += Math.max(kp, ih) * d; w[0] += Math.max(kp, iw) * d; h[1] += Math.max(kr, ih) * r; w[1] += Math.max(kr, iw) * r; l.mu += .01 * d; l.ritmo += .01 * r;
    });

    // Valor propio: el más/menos de cada jugador frente a lo que cabía esperar de sus compañeros y de sus rivales.
    const valor = (P) => { let t = 0; for (let s = 0; s < NS; s++) t += REPARTO[s] * tasa(P, s); return 48 * t + P.b; }, enPista = [[], []];
    for (const x of g.j) if (x[3] > 0) { const P = ficha(x[0], g.dia); enPista[x[1]].push([P, x[3], valor(P), x[18]]); }
    const suma = enPista.map((l) => l.reduce(([m, u], [, mm, uu]) => [m + mm, u + mm * uu], [0, 0])), cambios = [];
    for (const z of [0, 1]) {
      const rival = 5 * suma[1 - z][1] / suma[1 - z][0], casa = (z ? 1 : -1) * cancha * ritmo / 100;
      for (const [P, m, u, masMenos] of enPista[z]) {
        if (masMenos === null || masMenos === undefined) continue;
        const companeros = 4 * (suma[z][1] - m * u) / (suma[z][0] - m), x = m / 48, e = masMenos - x * (u + companeros - rival + casa), K = P.v * x / (P.v * x * x + A.ruido * x);
        cambios.push([P, K * e, K * x]);
      }
    }
    for (const [P, mas, menos] of cambios) { P.b += mas; P.v *= 1 - menos; }

    if (g.tipo === 'regular') { H.n++; W.n++; if (g.pL > g.pV) H.w++; else W.w++; }
    for (const e of [H, W]) { e.dias = [...e.dias.slice(-3), g.dia]; e.sitio = g.neutral ? null : g.L; }
    if (q) [[W, q[0]], [H, q[1]]].forEach(([e, v]) => { e.hab = e.hab ? { n: e.hab.n * A.memoriaHabitual + 1, s: e.hab.s.map((x, i) => x * A.memoriaHabitual + v[i]) } : { n: 1, s: Array.from(v) }; });
    for (const x of g.j) {
      const t = liga.tiro; t[0] = t[0] * .9999 + x[7]; t[1] = t[1] * .9999 + x[8]; t[2] = t[2] * .9999 + x[9]; t[3] = t[3] * .9999 + x[10];
      if (!(x[3] > 0)) continue;
      const P = ficha(x[0], g.dia), suplente = (P.n < .05 ? 10 : P.min / P.n) < 18;
      for (let s = 0; s < NS; s++) { const v = x[4 + s] ?? 0; P.s[s] += v; if (suplente) liga.baja[s] += v; }
      if (suplente) liga.bajaMin += x[3];
      P.min += x[3]; P.minM += x[3]; P.minC += x[3]; P.n++; P.nM++; P.nC++; P.ult = g.dia;
    }
    for (const x of g.np) if (x[2]) { const P = ficha(x[0], g.dia); P.n++; P.nM++; P.nC++; } // disponible y sin jugar: cero minutos
  }

  /** Apunta un partido por jugar: cuenta para el descanso y los viajes de los siguientes. `prob`: probabilidad de que gane el local. */
  function programar({ dia, L, V, neutral, tipo = 'regular' }, prob) {
    for (const [t, p] of [[L, prob], [V, 1 - prob]]) { const e = equipo(t); if (tipo === 'regular') { e.n++; e.w += p; } e.dias = [...e.dias.slice(-3), dia]; e.sitio = neutral ? null : L; }
  }

  /** Estado compacto para seguir otro día. Deja fuera a quien lleva más de cuatro años sin jugar. */
  function guardar(dia) {
    const r = (x) => (typeof x === 'number' ? Number(x.toPrecision(6)) : x), limpio = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' ? r(v) : v)));
    return {
      liga: limpio({ ...liga, baja: Array.from(liga.baja) }), equipos: limpio(Object.fromEntries([...equipos].sort())),
      jugadores: [...jugadores].filter(([, P]) => P.ult !== null && dia - P.ult < 1461).sort((a, b) => a[0].localeCompare(b[0])).map(([id, P]) => [id, P.u, P.ult, ...[P.min, P.n, P.minC, P.nC, P.minM, P.nM, P.b, P.v, ...P.s].map(r)]),
    };
  }
  return { previa, tras, programar, guardar, ficha, equipos, jugadores, liga };
}

// ── De lo que se sabe a la fórmula ──────────────────────────────────────────

const lineal = (m, x) => { let t = m.c0; for (let i = 0; i < x.length; i++) t += m.c[i] * x[i]; return t; };
/** Reparte los 240 minutos de un equipo entre los disponibles. Nadie pasa de 42. */
export function repartir(crudos) { const t = crudos.reduce((a, b) => a + b, 0) || 1; return crudos.map((m) => Math.min(42, m * 240 / t)); }

/** Minutos esperados de cada jugador y lo que suma cada plantilla, por estadística. */
export function plantillas(f, pesosMinutos) {
  const pm = f.tipo === 'regular' ? pesosMinutos.regular : pesosMinutos.eliminatorias;
  f.min = f.j.map((l) => repartir(l.map((p) => p.prob * (p.crudo = entre(lineal(pm, p.x), 1, 40)))));
  f.q = f.j.map((l, z) => { const q = new Float64Array(NQ); l.forEach((p, i) => { const m = f.min[z][i] / 36; for (let s = 0; s < NQ; s++) q[s] += m * p.t[s]; }); return q; });
  return f;
}

/** Descanso y carga de partidos, local menos visitante. */
const cansancio = ({ casa, fuera }) => [casa.seguido - fuera.seguido, casa.carga - fuera.carga, Math.min(casa.descanso, 4) - Math.min(fuera.descanso, 4)];
/** Primera regresión: qué vale cada estadística de una plantilla. */
export const variablesPlantilla = (f) => [...Array.from({ length: NS }, (_, s) => f.q[1][s] - f.q[0][s]), ...cansancio(f), f.q[1][NS] - f.q[0][NS]];

/** Minutos que se llevan los menores de 25 años y los mayores de 31. */
function edades(f) {
  const e = [0, 0];
  for (const z of [0, 1]) f.j[z].forEach((p, i) => { const m = (z ? 1 : -1) * f.min[z][i] * 5 / 240; e[0] += m * Math.max(0, 25 - p.edad); e[1] += m * Math.max(0, p.edad - 31); });
  return e;
}
/** Nombre de cada variable de la fórmula del margen, en orden. */
export const VARIABLES = ['fuerza', 'plantilla', 'novedades', 'fuerzaInicio', 'plantillaInicio', 'seguidos', 'carga', 'descanso', 'viaje', 'husos', 'altura', 'rapida', 'jovenes', 'veteranos', 'hundidos', 'balance', 'plantillaFinal', 'fuerzaFinal', 'fuerzaPlayoffs', 'plantillaPlayoffs', 'canchaPlayoffs'];
export function variables(f, valores) {
  const valor = (q) => { let t = 0; for (let s = 0; s < NQ; s++) t += valores[s] * q[s]; return t; };
  const val = f.q.map(valor), nuevo = f.q.map((q, z) => (f.habitual[z] ? val[z] - valor(f.habitual[z].s) / f.habitual[z].n : 0)), dif = val[1] - val[0];
  const regular = f.tipo === 'regular', inicio = Math.exp(-(f.casa.n + f.fuera.n) / 20), final = regular ? entre((Math.min(f.casa.n, f.fuera.n) - 62) / 18, 0, 1) : 0, hunde = (p) => entre((.46 - p) / .12, 0, 1), po = regular ? 0 : 1;
  return [f.base, dif, nuevo[1] - nuevo[0], f.base * inicio, dif * inicio, ...cansancio(f), f.fuera.km - f.casa.km, f.husos, f.altura, f.rapida, ...edades(f),
    final * (hunde(f.casa.pct) - hunde(f.fuera.pct)), final * (f.casa.pct - f.fuera.pct), final * dif, final * f.base, po * f.base, po * dif, po && !f.neutral ? 1 : 0];
}
/** Variables del total de puntos: equipos, plantillas y calendario. */
export function variablesTotal(f) {
  const suma = Array.from({ length: NS }, (_, s) => f.q[0][s] + f.q[1][s]), dif = Array.from({ length: NS }, (_, s) => [0, 1].reduce((t, z) => t + (f.habitual[z] ? f.q[z][s] - f.habitual[z].s[s] / f.habitual[z].n : 0), 0));
  const regular = f.tipo === 'regular', n = f.casa.n + f.fuera.n;
  return [f.total, f.ritmo, f.casa.seguido + f.fuera.seguido, f.casa.carga + f.fuera.carga, Math.exp(-n / 20), f.altura, f.casa.km + f.fuera.km, ...suma, ...dif, ...f.propias.flatMap(([p, r]) => [p, r, p * r / 100]), regular ? entre((Math.min(f.casa.n, f.fuera.n) - 62) / 18, 0, 1) : 0, regular ? 0 : 1];
}

/** Probabilidad acumulada de la campana de Gauss. */
export function campana(x) {
  const t = 1 / (1 + .2316419 * Math.abs(x)), q = .3989422804 * Math.exp(-x * x / 2) * t * (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - q : q;
}

/** Pronóstico de un partido: margen (local menos visitante), total y probabilidad de que gane el local. */
export function pronostico(f, pesos, sesgo = [0, 0]) {
  plantillas(f, pesos.minutos);
  const x = variables(f, pesos.valores), casa = f.neutral ? 0 : 1; // en campo neutral no hay ventaja de local
  const margen = lineal({ c: pesos.margen.c, c0: casa * (pesos.margen.c0 + sesgo[0]) }, x), total = lineal(pesos.total, variablesTotal(f)) + sesgo[1];
  return { margen, total, prob: campana(margen / pesos.margen.desvioProb), x };
}

/**
 * Lo que aporta cada minuto de cada jugador al margen de su equipo y al total del partido. Como la fórmula es lineal,
 * con estos valores la web puede rehacer el pronóstico al quitar o poner jugadores y obtiene el mismo resultado.
 */
export function aportes(f, pesos) {
  const m = Object.fromEntries(VARIABLES.map((v, i) => [v, pesos.margen.c[i]])), t = pesos.total.c, regular = f.tipo === 'regular';
  const inicio = Math.exp(-(f.casa.n + f.fuera.n) / 20), final = regular ? entre((Math.min(f.casa.n, f.fuera.n) - 62) / 18, 0, 1) : 0;
  return f.j.map((l, z) => l.map((p) => {
    const conocido = f.habitual[z] ? 1 : 0, k = m.plantilla + m.novedades * conocido + m.plantillaInicio * inicio + m.plantillaFinal * final + (regular ? 0 : m.plantillaPlayoffs);
    let margen = 0, total = 0;
    for (let s = 0; s < NQ; s++) margen += k * pesos.valores[s] * p.t[s] / 36;
    for (let s = 0; s < NS; s++) total += (t[7 + s] + t[7 + NS + s] * conocido) * p.t[s] / 36;
    return { margen: margen + 5 / 240 * (m.jovenes * Math.max(0, 25 - p.edad) + m.veteranos * Math.max(0, p.edad - 31)), total };
  }));
}
/** De dónde sale el margen: cancha, descanso y viajes, y calidad de los dos equipos. Suma exactamente el margen. */
export function desglose(f, pesos, sesgo, p) {
  const c = Object.fromEntries(VARIABLES.map((v, i) => [v, pesos.margen.c[i] * p.x[i]])), m = Object.fromEntries(VARIABLES.map((v, i) => [v, pesos.margen.c[i]]));
  const inicio = Math.exp(-(f.casa.n + f.fuera.n) / 20), regular = f.tipo === 'regular', final = regular ? entre((Math.min(f.casa.n, f.fuera.n) - 62) / 18, 0, 1) : 0;
  const cancha = f.neutral ? 0 : pesos.margen.c0 + sesgo[0] + c.altura + c.canchaPlayoffs + f.cancha * (m.fuerza + m.fuerzaInicio * inicio + m.fuerzaFinal * final + (regular ? 0 : m.fuerzaPlayoffs));
  const descanso = c.seguidos + c.carga + c.descanso + c.viaje + c.husos;
  return { cancha, descanso, calidad: p.margen - cancha - descanso };
}
