/**
 * Escribe lo que leen las páginas de contratos y de traspasos: `contratos.json` (salario y rendimiento de cada jugador, límites y nóminas) y
 * `traspasos.json` (qué le falta a cada equipo, qué ideas le mejoran y los datos para que la web compruebe cualquier otro traspaso).
 */
import path from 'node:path';
import { escribir, leer } from './almacen.mjs';
import { buscarTraspasos, precios, temporadaCon } from './gerencia.mjs';
import { desdeColumnas } from './valorar.mjs';

const redondo = (x, d) => Number(x.toFixed(d));

export function publicarGerencia({ dir, C, plantillas, proyeccion, nombres, T, hoy }) {
  // Al empezar una temporada nueva no hay límites ni contratos revisados: hasta que se revisen no se publica nada nuevo.
  if (!C.topes) return null;
  const jugadores = desdeColumnas(leer(path.join(dir, 'jugadores.json'))), equipos = desdeColumnas(leer(path.join(dir, 'equipos.json'))), D = leer(path.join(dir, 'desarrollo.json')).jugadores, J = new Map(jugadores.map((j) => [j.id, j]));
  for (const [id, c] of Object.entries(C.jugadores)) c.nombre = nombres.get(id)?.nombre ?? J.get(id)?.name ?? null;
  C.equipos = Object.fromEntries(equipos.map((e) => {
    const suyos = Object.values(C.jugadores).filter((c) => c.equipo === e.abbreviation && !c.dosVias);
    return [e.abbreviation, { nomina: suyos.reduce((s, c) => s + (c.salario ?? 0), 0) + (C.otros[e.abbreviation] ?? 0), otros: C.otros[e.abbreviation] ?? 0, fichas: suyos.length }];
  }));
  const P = precios(C, D), ahora = new Date().toISOString();
  const filas = Object.fromEntries(Object.entries(C.jugadores).map(([id, { nombre, ...c }]) => [id, { nombre, pos: nombres.get(id)?.pos ?? J.get(id)?.position ?? null, edad: J.get(id)?.age ?? nombres.get(id)?.edad ?? null, exp: nombres.get(id)?.experiencia ?? null, ...c, valor: D[id]?.[3] ?? null }]));
  const cab = { temporada: T.nombre, actualizado: ahora, revisado: C.revisado, fuentes: C.fuentes, topes: C.topes, duro: C.duro, precio: Math.round(P.precio), equipos: C.equipos };
  const sinHora = (w) => JSON.stringify({ ...w, actualizado: null }), guardar = (nombre, w) => { const ruta = path.join(dir, nombre), previo = leer(ruta); if (!previo || sinHora(previo) !== sinHora(w)) escribir(ruta, w); };
  guardar('contratos.json', { ...cab, jugadores: filas });

  const col = (k) => proyeccion.columnas.indexOf(k), P0 = proyeccion.filas.map((f) => ({ equipo: f[col('equipo')], ganados: f[col('ganados')], perdidos: f[col('perdidos')], victorias: f[col('victorias')], playoffs: f[col('playoffs')], titulo: f[col('titulo')] }));
  const abierto = T.fase === 2 && hoy <= C.topes.cierre;
  const g = buscarTraspasos({ C, D, jugadores, equipos, plantillas, proyeccion: P0, fin: T.fin, hoy: abierto ? hoy : C.topes.cierre });
  // Victorias, opciones de playoffs y de título de los dos equipos con cada traspaso, frente a la temporada tal como está.
  const orden = P0.map((p) => p.equipo), veces = 3000, sin = temporadaCon(proyeccion.base, {}, { veces }), dif = (con, i) => [redondo(con[i].victorias - sin[i].victorias, 1), redondo(con[i].playoffs - sin[i].playoffs, 3), redondo(con[i].titulo - sin[i].titulo, 3)], hechos = new Map();
  if (abierto) for (const [eq, ideas] of Object.entries(g.ideas)) for (const t of ideas) {
    const clave = [[eq, ...t.da].join(), [t.con, ...t.recibe].join()].sort().join('|'), i = orden.indexOf(eq), k = orden.indexOf(t.con);
    if (!hechos.has(clave)) hechos.set(clave, temporadaCon(proyeccion.base, { [i]: t.puntos[0], [k]: t.puntos[1] }, { veces }));
    t.efecto = [dif(hechos.get(clave), i), dif(hechos.get(clave), k)];
  }
  guardar('traspasos.json', {
    temporada: T.nombre, actualizado: ahora, dia: hoy, abierto, queda: redondo(g.queda, 3),
    equipos: Object.fromEntries(Object.entries(g.base).map(([eq, b]) => [eq, { momento: g.estado.get(eq), perfil: g.perfil[eq], intocables: g.intocables[eq], ideas: abierto ? g.ideas[eq] : [] }])),
    // De cada jugador: minutos que suele jugar, probabilidad de estar disponible, puntos que aporta por minuto y valor que le queda a su contrato (millones).
    jugadores: Object.fromEntries(Object.values(g.ficha).map((p) => [p.id, [p.minutos, p.prob, p.margen, redondo(p.activo, 1)]])),
  });
  return `${Object.values(filas).filter((f) => f.salario).length} salarios, ${redondo(P.precio / 1e6, 1)} millones por victoria, ${g.probadas} traspasos posibles`;
}
