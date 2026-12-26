/**
 * Con qué medias acabará cada jugador la temporada: lo que ya ha hecho más lo que se espera de él en lo que queda.
 * Lo que queda mezcla lo que dice el modelo de partidos y la media que lleva; los partidos que jugará salen de los que ha
 * jugado hasta hoy. Los pesos y los rangos se aprenden y examinan en prediccion/jugadores/final.mjs.
 */

/**
 * De qué se hace la media de lo que queda. Los minutos: los que da el modelo, los que lleva y si es de los que juegan mucho.
 * Lo demás: el ritmo por minuto del modelo con los minutos que lleva, su media, y esa media cuando aún ha jugado poco.
 */
export function variables(c) {
  if (!c.modelo) return null;
  const [min] = c.media, pocos = 20 / (20 + c.n);
  return c.media.map((m, k) => (k ? [c.modelo[k] / Math.max(1, c.modelo[0]) * min, m, m * pocos, c.modelo[k]] : [c.modelo[0], m, m * pocos, 1]));
}
/**
 * `c`: partidos jugados (`n`), de su equipo (`momento`) y por jugar (`quedan`), los que ha jugado en las tres últimas semanas
 * (`jugo`), `media` y `modelo` por partido ([minutos, estadísticas...]; `modelo` nulo si hoy está de baja).
 */
export function proyectarFinal(c, w) {
  const x = w.presencia, presencia = c.modelo ? Math.min(.97, Math.max(.05, x[0] + x[1] * Math.min(1, c.n / c.momento) + x[2] * Math.min(1, c.jugo / 8) + x[3] * Math.min(36, c.media[0]) / 36)) : w.presenciaBaja;
  const resto = c.quedan * presencia, partidos = c.n + resto, parte = partidos ? resto / partidos : 0;
  const v = variables(c), porPartido = c.media.map((m, k) => (v ? v[k].reduce((t, y, i) => t + y * w.mezcla[k][i], 0) : m)), media = c.media.map((m, k) => m * (1 - parte) + porPartido[k] * parte);
  const abre = media.map((m) => parte * Math.sqrt(m + .3));
  return { presencia, partidos, parte, porPartido, media, bajo: media.map((m, k) => Math.max(0, m + w.error[k][0] * abre[k])), alto: media.map((m, k) => m + w.error[k][1] * abre[k]) };
}

/** Para salir en la lista de líderes hay que jugar 58 partidos o llegar a una cifra (reglas de la NBA). En el orden de INDIVIDUALES. */
const CIFRA = [1400, 800, 400, null, 125, 100, null], PARTIDOS = 58;
/** Generador con semilla, para que la misma entrada dé siempre el mismo resultado. */
const azar = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/**
 * Proyección de todos los jugadores y probabilidad de acabar líder de cada estadística, repitiendo el final muchas veces.
 * `lista`: casos como los de `proyectarFinal`, con `id`, `equipo` y, si se sabe, `disponible`: parte de lo que queda para la que se le espera sano.
 */
export function finales(lista, w, { veces = 5000, semilla = 1 } = {}) {
  const u = azar(semilla), normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const filas = lista.map((c) => { const o = proyectarFinal(c, w), presencia = o.presencia * (c.disponible ?? 1); return { ...c, hoy: c.media, ...(c.disponible === undefined ? o : proyectarFinal(c, { ...w, presencia: [presencia, 0, 0, 0], presenciaBaja: presencia })), lider: Array(CIFRA.length).fill(0) }; });
  const ancho = (w.errorPresencia[1] - w.errorPresencia[0]) / 2.563;
  // Solo compiten los que podrían ganar: los quince con la media más alta de cada una.
  CIFRA.forEach((cifra, k) => {
    const rivales = filas.filter((f) => f.partidos >= 40).sort((a, b) => b.media[k + 1] - a.media[k + 1]).slice(0, 15);
    for (let v = 0; v < veces; v++) {
      let mejor = null, tope = -1;
      for (const f of rivales) { const juega = Math.round(f.n + f.quedan * Math.min(1, Math.max(0, f.presencia + ancho * normal()))), m = f.media[k + 1] + (f.alto[k + 1] - f.bajo[k + 1]) / 2.563 * normal(); if ((juega >= PARTIDOS || (cifra && m * juega >= cifra)) && m > tope) { tope = m; mejor = f; } }
      if (mejor) mejor.lider[k] += 1 / veces;
    }
  });
  return filas;
}
