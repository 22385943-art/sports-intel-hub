/**
 * Proyección de la temporada: junta el balance real, el calendario que queda y la fuerza de cada equipo, la simula miles
 * de veces (simulacion.mjs) y prepara lo que enseña la web. Durante el play-in y las eliminatorias parte de cómo van
 * las series.
 */
import path from 'node:path';
import { EQUIPOS } from './equipos.mjs';
import { fechaEste } from './espn.mjs';
import { leer } from './almacen.mjs';
import { pedirJSON } from './red.mjs';
import { aportes, desglose, pronostico } from './prediccion.mjs';
import { preparar, simular } from './simulacion.mjs';
import { finales } from './final.mjs';
import { hecho, INDIVIDUALES } from './individuales.mjs';

const DIA = 864e5, VECES = 20000, AQUI = import.meta.dirname, redondo = (x, d) => Number(x.toFixed(d)), numeroDia = (dia) => Math.round(Date.parse(dia) / DIA);
const pesosFinal = leer(path.join(AQUI, 'pesos-final.json'));
export const SIGLAS = EQUIPOS.map((e) => e.abbr).sort(), INDICE = new Map(SIGLAS.map((s, i) => [s, i]));
const DIVISIONES = [...new Set(EQUIPOS.map((e) => e.division))], ficha = new Map(EQUIPOS.map((e) => [e.abbr, e]));
export const encuadre = SIGLAS.map((s) => ({ conf: ficha.get(s).conferencia === 'East' ? 0 : 1, div: DIVISIONES.indexOf(ficha.get(s).division) }));

/** Balance de cada equipo tras una lista de partidos {L, V, pL, pV}. Conferencia y división: ganados menos perdidos. */
export function balance(G) {
  const n = SIGLAS.length, cero = () => Array(n).fill(0), b = { ganados: cero(), perdidos: cero(), entre: Array.from({ length: n }, cero), conf: cero(), div: cero(), dif: cero() };
  for (const g of G) {
    const l = INDICE.get(g.L), v = INDICE.get(g.V), [a, c] = g.pL > g.pV ? [l, v] : [v, l]; b.ganados[a]++; b.perdidos[c]++; b.entre[a][c]++; b.dif[l] += g.pL - g.pV; b.dif[v] += g.pV - g.pL;
    if (encuadre[l].conf === encuadre[v].conf) { b.conf[a]++; b.conf[c]--; if (encuadre[l].div === encuadre[v].div) { b.div[a]++; b.div[c]--; } }
  }
  return b;
}

/** Fuerza de cada equipo (puntos sobre uno medio, en campo neutral) y ventaja de cada pabellón, enfrentando a todos con todos. */
export function fuerzas(motor, { fin, dia, tipo = 'playoffs' }, plantel, edad, pesos, sesgo, sabido) {
  const n = SIGLAS.length, suma = Array(n).fill(0), cancha = Array(n).fill(0), lados = SIGLAS.map(plantel), minutos = Array(n).fill(null);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue;
    const f = motor.previa({ fin, dia, L: SIGLAS[i], V: SIGLAS[j], tipo }, [lados[j], lados[i]], edad, sabido), q = pronostico(f, pesos, sesgo), d = desglose(f, pesos, sesgo, q); suma[i] += d.calidad / 2; suma[j] -= d.calidad / 2; cancha[i] += d.cancha / (n - 1);
    if (!minutos[i]) { const v = aportes(f, pesos); minutos[i] = f.j[1].map((p, k) => ({ id: p.id, minutos: p.crudo, prob: p.prob, margen: v[1][k].margen, total: v[1][k].total, t: p.t })); }
  }
  return { fuerza: suma.map((x) => x / n), cancha, jugadores: minutos };
}

/** Cuotas de campeón y de cada conferencia, como probabilidades y sin la comisión de la casa. */
async function mercado(fin) {
  const d = await pedirJSON(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/${fin}/futures?limit=100`), out = { fecha: new Date().toISOString(), casa: null, titulo: {}, conferencia: {} };
  const porEspn = new Map(EQUIPOS.map((e) => [e.espnId, e.abbr])), leerTabla = (nombre) => {
    const f = d.items?.find((x) => x.name === nombre)?.futures?.[0]; if (!f) return {}; out.casa = f.provider.name;
    const p = f.books.map((b) => [porEspn.get(b.team?.$ref.match(/teams\/(\d+)/)?.[1]), Number(b.value)]).filter(([e, v]) => e && Number.isFinite(v) && v).map(([e, v]) => [e, v < 0 ? -v / (100 - v) : 100 / (100 + v)]), total = p.reduce((t, x) => t + x[1], 0);
    return Object.fromEntries(p.map(([e, x]) => [e, redondo(x / total, 4)]));
  };
  out.titulo = leerTabla('NBA - Winner'); out.conferencia = { ...leerTabla('NBA - Eastern Conference - Winner'), ...leerTabla('NBA - Western Conference - Winner') };
  return Object.keys(out.titulo).length ? out : null;
}

/** Cómo van el play-in y las series: victorias de cada uno sobre cada otro. */
function eliminatorias(actas) {
  const n = SIGLAS.length, tabla = () => Array.from({ length: n }, () => Array(n).fill(0)), r = { playin: tabla(), series: tabla(), pares: [] };
  for (const a of [...actas].sort((x, y) => x.inicio.localeCompare(y.inicio))) if (a.tipo !== 'regular') { const l = INDICE.get(a.local), v = INDICE.get(a.visitante), [g, p] = a.ptsL > a.ptsV ? [l, v] : [v, l]; r[a.tipo === 'playoffs' ? 'series' : 'playin'][g][p]++; r.pares.push([a.tipo, l, v]); }
  return r.pares.length ? r : null;
}

/**
 * `futuro`: partidos de temporada regular por jugar, {L, V, margen, dias}, con el margen ya corregido por la distancia.
 * `plantelEn(equipo, dia)`: quién se espera que esté disponible ese día.
 */
export async function proyectar({ T, cal, actas, tabla, motor, pesos, sesgo, edad, futuro, plantelEn, ahora, anterior = null, veces = VECES, pedirMercado = mercado }) {
  const hoy = fechaEste(new Date(ahora).toISOString()), nHoy = numeroDia(hoy), n = SIGLAS.length;
  const actual = balance(actas.filter((a) => a.cuenta && a.tipo === 'regular').map((a) => ({ L: a.local, V: a.visitante, pL: a.ptsL, pV: a.ptsV })));
  for (const f of tabla ?? []) { const i = INDICE.get(f.equipo); if (actual.ganados[i] !== f.v || actual.perdidos[i] !== f.d) throw new Error(`Proyección: ${f.equipo} lleva ${actual.ganados[i]}-${actual.perdidos[i]} en las actas y ${f.v}-${f.d} en la clasificación`); }

  // Fechas de las eliminatorias: el play-in empieza dos días después del último partido y cada ronda dura unas dos semanas.
  const ultimo = numeroDia(cal.filter((p) => p.tipo === 'regular').map((p) => p.dia).sort().at(-1)), en = (d) => Math.max(0, ultimo + d - nHoy), dias = { playin: en(2), rondas: [en(6), en(20), en(34), en(48)] }, inicioPO = new Date((ultimo + 7) * DIA).toISOString().slice(0, 10);
  const { fuerza, cancha } = fuerzas(motor, { fin: T.fin, dia: Math.max(ultimo + 7, nHoy) }, (eq) => plantelEn(eq, inicioPO > hoy ? inicioPO : hoy), edad, pesos, sesgo, nHoy);

  // Antes de la fase final de la Cup faltan dos partidos por equipo en el calendario: se juegan contra rivales parecidos.
  const quedan = futuro.map((g) => [INDICE.get(g.L), INDICE.get(g.V), redondo(g.margen, 2), g.dias]), total = SIGLAS.map((_, i) => actual.ganados[i] + actual.perdidos[i]); for (const [l, v] of quedan) { total[l]++; total[v]++; }
  if (Math.min(...total) >= 78) for (let pasada = 0; pasada < 4; pasada++) { const faltan = [...total.keys()].filter((i) => total[i] < 82).sort((a, b) => encuadre[a].conf - encuadre[b].conf || total[a] - total[b]); for (let k = 0; k + 1 < faltan.length; k += 2) { const [l, v] = pasada % 2 ? [faltan[k], faltan[k + 1]] : [faltan[k + 1], faltan[k]]; quedan.push([l, v, redondo(fuerza[l] - fuerza[v] + cancha[l], 2), 30]); total[l]++; total[v]++; } }

  const limites = leer(path.join(AQUI, 'sorteo-limites.json'))[T.fin] ?? {}, indices = (l) => (l ?? []).map((s) => INDICE.get(s));
  const base = {
    equipos: encuadre, actual, quedan, fuerza: fuerza.map((x) => redondo(x, 2)), cancha: cancha.map((x) => redondo(x, 2)), dias, desvio: pesos.margen.desvioProb,
    sorteo: { sinPrimero: indices(limites.noFirst), sinCinco: indices(limites.noTopFive) }, real: eliminatorias(actas), oficial: quedan.length ? null : ['East', 'West'].map((c) => (tabla ?? []).filter((f) => f.conferencia === c).sort((a, b) => a.puesto - b.puesto).map((f) => INDICE.get(f.equipo))),
  };
  const E = preparar(base), o = simular(E, { veces, semilla: T.fin }), p = (x) => redondo(x / veces, 4);
  const cuantil = (h, q) => { let a = 0; for (let k = 0; k < h.length; k++) { a += h[k]; if (a >= q * veces) return k; } return h.length - 1; };
  const filas = SIGLAS.map((s, i) => [s, actual.ganados[i], actual.perdidos[i], redondo(o.victorias[i] / veces, 1), cuantil(o.histograma[i], .1), cuantil(o.histograma[i], .5), cuantil(o.histograma[i], .9), ...['directo', 'playin', 'playoffs', 'segunda', 'finalConf', 'final', 'titulo', 'mejor', 'division', 'primero', 'cinco'].map((k) => p(o[k][i])), base.fuerza[i]]);
  const cuotas = await pedirMercado(T.fin).catch((e) => { console.warn(`Aviso: sin cuotas de campeón (${e.message})`); return null; }) ?? anterior?.mercado ?? null;
  const web = {
    temporada: T.nombre, dia: hoy, veces, partidosPorJugar: quedan.length,
    columnas: ['equipo', 'ganados', 'perdidos', 'victorias', 'p10', 'p50', 'p90', 'directo', 'playin', 'playoffs', 'segunda', 'finalConf', 'final', 'titulo', 'mejor', 'division', 'primero', 'cinco', 'fuerza'], filas,
    puestos: Object.fromEntries(SIGLAS.map((s, i) => [s, [...o.puestos[i]].map(p)])),
    victorias: Object.fromEntries(SIGLAS.map((s, i) => { const h = o.histograma[i], a = h.findIndex((x) => x), z = h.findLastIndex((x) => x); return [s, [a, [...h.slice(a, z + 1)].map(p)]]; })),
    mercado: cuotas, base, examen: leer(path.join(AQUI, 'examen-temporada.json')),
  };
  const fallos = revisarProyeccion(web); if (fallos.length) throw new Error(`Proyección incoherente, no se publica: ${fallos.slice(0, 5).join('; ')}`);
  // Las cuotas se mueven a todas horas: por sí solas no justifican una versión nueva.
  const sinHoras = (w) => JSON.stringify({ ...w, actualizado: null, mercado: null });
  // Lo que aporta cada jugador en temporada regular cuando vuelvan los lesionados: con esto se mide el efecto de un traspaso.
  const plantel = fuerzas(motor, { fin: T.fin, dia: Math.max(ultimo - 30, nHoy), tipo: 'regular' }, (eq) => plantelEn(eq, inicioPO > hoy ? inicioPO : hoy), edad, pesos, sesgo, nHoy).jugadores;
  return { plantillas: Object.fromEntries(SIGLAS.map((s, i) => [s, plantel[i].map(({ id, minutos, prob, margen }) => ({ id, minutos: redondo(minutos, 2), prob, margen: redondo(margen, 5) }))])), web: { actualizado: new Date(ahora).toISOString(), ...web }, cambiado: !anterior || sinHoras(anterior) !== sinHoras({ actualizado: null, ...web }) };
}

/**
 * Con qué medias acabará cada jugador y quién será el líder de cada estadística. `espera`: lo que el predictor suma de cada uno en
 * los partidos que quedan ([partidos, minutos, estadísticas...]). Sale quien lleva cinco partidos y ocho minutos de media.
 */
export function finalJugadores({ T, actas, plantillas, lesiones, idWeb, nombreWeb, espera, ahora }) {
  const van = new Map(), hechos = new Map(), hoy = numeroDia(fechaEste(new Date(ahora).toISOString())), K = INDIVIDUALES.length;
  for (const a of [...actas].sort((x, y) => x.inicio.localeCompare(y.inicio))) if (a.cuenta && a.tipo === 'regular') {
    for (const e of [a.local, a.visitante]) van.set(e, (van.get(e) ?? 0) + 1);
    for (const x of a.j) if (x[3] > 0) { const id = idWeb(x[0]), h = hechos.get(id) ?? hechos.set(id, { n: 0, min: 0, s: Array(K).fill(0), jugo: 0 }).get(id); h.n++; h.min += x[3]; hecho(x).forEach((v, k) => { h.s[k] += v; }); if (hoy - numeroDia(a.dia) <= 21) h.jugo++; }
  }
  const lesion = new Map(lesiones.filas.map((l) => [idWeb(l.espnId), l])), fin = `${T.fin}-04-12`;
  const lista = plantillas.flatMap((p, i) => p.jugadores.map((j) => {
    const id = idWeb(j.espnId), h = hechos.get(id), equipo = EQUIPOS[i].abbr, momento = van.get(equipo) ?? 0, quedan = 82 - momento, e = espera.get(id), l = lesion.get(id);
    if (!h || h.n < 5 || h.min / h.n < 8 || quedan <= 0) return null;
    const baja = l?.estado === 'Out', modelo = e && e[0] > 0 ? e.slice(1).map((x) => x / e[0]) : null;
    return { id, nombre: nombreWeb(j.espnId, j.nombre), equipo, n: h.n, momento, quedan, jugo: baja ? 8 : h.jugo, media: [h.min, ...h.s].map((x) => x / h.n), modelo, ...(baja ? { disponible: modelo ? Math.min(1, e[0] / quedan) : l.vuelta && l.vuelta < fin ? 1 : 0 } : {}) };
  })).filter(Boolean);
  const filas = finales(lista, pesosFinal, { semilla: T.fin }), una = (x) => x.map((v) => redondo(v, 1));
  const web = { temporada: T.nombre, columnas: ['id', 'nombre', 'equipo', 'partidos', 'partidosFinal', 'media', 'final', 'bajo', 'alto', 'lider'], estadisticas: ['min', ...INDIVIDUALES], jugadores: filas.sort((a, b) => b.media[1] - a.media[1]).map((f) => [f.id, f.nombre, f.equipo, f.n, Math.round(f.partidos), una(f.hoy), una(f.media), una(f.bajo), una(f.alto), f.lider.map((x) => redondo(x, 3))]), examen: pesosFinal.examen };
  const mal = web.jugadores.filter((f) => f[4] < f[3] || f[4] > 82 || f[6].some((x, k) => !(x >= 0) || x < f[7][k] - .11 || x > f[8][k] + .11)); if (mal.length) throw new Error(`Finales de jugadores incoherentes: ${mal.slice(0, 3).map((f) => f[1]).join(', ')}`);
  return web;
}

/** Lo que tiene que cumplirse siempre: un campeón, dos finalistas, 16 en playoffs, tantas victorias como partidos... */
export function revisarProyeccion(w) {
  const k = Object.fromEntries(w.columnas.map((c, i) => [c, i])), suma = (c) => w.filas.reduce((t, f) => t + f[k[c]], 0), mal = [], cerca = (c, v, tol = .01) => { if (Math.abs(suma(c) - v) > tol) mal.push(`${c} suma ${suma(c).toFixed(3)} y no ${v}`); };
  for (const [c, v] of [['titulo', 1], ['final', 2], ['finalConf', 4], ['segunda', 8], ['playoffs', 16], ['directo', 12], ['playin', 8], ['mejor', 1], ['division', 6], ['primero', 1], ['cinco', 5]]) cerca(c, v);
  cerca('victorias', suma('ganados') + w.partidosPorJugar, 2);
  for (const f of w.filas) { if (f[k.victorias] < f[k.ganados] || f[k.p10] > f[k.p90] || f[k.titulo] > f[k.final] + 1e-9 || f[k.final] > f[k.finalConf] + 1e-9 || f[k.finalConf] > f[k.segunda] + 1e-9 || f[k.segunda] > f[k.playoffs] + 1e-9) mal.push(`${f[0]}: probabilidades imposibles`); if (Math.abs(f[k.fuerza]) > 25) mal.push(`${f[0]}: fuerza ${f[k.fuerza]}`); }
  return mal;
}
