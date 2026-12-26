/**
 * Reglas salariales de un traspaso en la NBA (convenio de 2023). Las usan el robot, para sus ideas, y la web, para comprobar los que se
 * invente el usuario. Son las que deciden casi todos los traspasos; no se miran las rondas del draft ni las excepciones por traspasos pasados.
 *
 * datos: { topes: { cap, primero, segundo, margen, intermedio, cierre }, duro: { primero: [siglas], segundo: [siglas] },
 *          equipos: { SIGLAS: { nomina, fichas } }, jugadores: { id: contrato } }   · contrato: ver salarios.mjs
 */
const M = (x) => `$${(x / 1e6).toFixed(1)}M`;
const fecha = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Lo que cuenta un jugador para el equipo que lo recibe. Con una extensión de novato recién firmada, la media de este año y los nuevos. */
export const alEntrar = (c) => (c.extension ? (c.salario + c.extension[0]) / (1 + c.extension[1]) : c.salario ?? 0);

/** Lo máximo que se puede recibir a cambio de `sale`. `holgado`: el equipo queda por debajo del primer límite después del traspaso. */
export function maximo(sale, holgado, { margen, intermedio }) {
  return holgado ? Math.max(Math.min(2 * sale + margen, sale + intermedio), 1.25 * sale + margen) : sale;
}

/** ¿Se pueden repartir las entradas entre grupos de salida, cada uno con su máximo? */
function caben(entradas, maximos) {
  if (!entradas.length) return true;
  const [e, ...resto] = entradas;
  return maximos.some((m, i) => e <= m + 1 && caben(resto, maximos.map((x, k) => (k === i ? x - e : x))));
}

/**
 * `lados`: [{ equipo, da: [ids], recibe: [ids] }]. `hoy`: AAAA-MM-DD. Devuelve { legal, desde, equipos: [{ equipo, sale, entra, maximo, antes, despues,
 * fichas, problemas, avisos }] }. `desde`: primer día en el que se puede hacer, si hay que esperar por algún jugador.
 */
export function revisarTraspaso(lados, datos, hoy) {
  const { topes, duro, jugadores } = datos;
  let desde = null;
  const equipos = lados.map(({ equipo, da, recibe }) => {
    const E = datos.equipos[equipo], problemas = [], avisos = [], ficha = (id) => jugadores[id] ?? {}, nombre = (id) => ficha(id).nombre ?? 'This player';
    const suma = (ids, f) => ids.reduce((s, id) => s + f(ficha(id)), 0), propio = (c) => c.salario ?? 0;
    const sale = suma(da, propio), entra = suma(recibe, alEntrar), antes = E.nomina, despues = antes - sale + suma(recibe, propio);
    const fichas = E.fichas - da.filter((id) => !ficha(id).dosVias).length + recibe.filter((id) => !ficha(id).dosVias).length;
    if (hoy > topes.cierre) problemas.push(`The trade deadline was ${fecha(topes.cierre)}.`);
    for (const id of da) {
      const c = ficha(id);
      if (!c.salario && !c.dosVias) problemas.push(`We do not know ${nombre(id)}'s salary.`);
      if (c.bloqueado > topes.cierre) problemas.push(`${nombre(id)} cannot be traded this season.`);
      else if (c.bloqueado > hoy) { if (!desde || c.bloqueado > desde) desde = c.bloqueado; avisos.push(`${nombre(id)} cannot be traded until ${fecha(c.bloqueado)}.`); }
      if (c.veto) avisos.push(`${nombre(id)} can veto any trade.`);
      if (c.prima) avisos.push(`${nombre(id)} gets a bonus of up to ${c.prima}% if traded, unless it is waived.`);
    }
    // Quién se puede juntar: nadie por encima del segundo límite; quien acaba de llegar en otro traspaso, tampoco durante dos meses.
    const holgado = despues <= topes.primero, sinMas = despues > topes.segundo;
    const solos = da.filter((id) => sinMas || ficha(id).sinJuntar > hoy), juntos = da.filter((id) => !solos.includes(id));
    const grupos = [...solos.map((id) => propio(ficha(id))), ...(juntos.length ? [suma(juntos, propio)] : [])], maximos = grupos.map((g) => maximo(g, holgado, topes));
    const tope = maximo(sale, holgado, topes), enCap = despues <= topes.cap + 1e5;
    if (!enCap && entra > tope + 1) problemas.push(holgado ? `${equipo} sends ${M(sale)}, so it can take back ${M(tope)} at most, not ${M(entra)}.` : `${equipo} ends up over the first apron, so it cannot take back more salary than it sends (${M(entra)} for ${M(sale)}).`);
    else if (!enCap && !caben(recibe.map((id) => alEntrar(ficha(id))).sort((a, b) => b - a), maximos)) {
      problemas.push(sinMas ? `${equipo} is over the second apron and cannot add up several salaries to match a bigger one.`
        : `Players who have just been traded cannot be added up with others yet (${solos.map((id) => `${nombre(id)} until ${fecha(ficha(id).sinJuntar)}`).join(', ')}).`);
    }
    const alPrimero = duro.primero.includes(equipo) || (!enCap && entra > sale + 1), alSegundo = duro.segundo.includes(equipo);
    const limite = alPrimero ? topes.primero : alSegundo ? topes.segundo : null;
    if (limite && despues > limite && despues > antes) problemas.push(`${equipo} is hard-capped at ${M(limite)} and would reach ${M(despues)}.`);
    if (fichas > 15) problemas.push(`${equipo} would have ${fichas} players: it must release ${fichas - 15} to get back to 15.`);
    else if (fichas < 14 && fichas < E.fichas) avisos.push(`${equipo} would be left with ${fichas} players and has two weeks to get back to 14.`);
    return { equipo, sale, entra, maximo: enCap ? null : tope, antes, despues, fichas, problemas, avisos };
  });
  return { legal: equipos.every((e) => !e.problemas.length), desde, equipos };
}
