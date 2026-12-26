/**
 * Reparto de los 240 minutos de un equipo. Lo usan el robot y la web, para que quitar a un jugador dé lo mismo en los dos.
 *
 * Cada jugador parte de los minutos que suele jugar. Si falta alguien, el hueco no se reparte en proporción: lo recogen
 * sobre todo los suplentes, y a un titular de 35 minutos casi no le toca nada. Cuando hay gente de más pasa lo mismo al
 * revés. La forma de la curva sale de 32.000 alineaciones reales de 2011-12 a 2025-26.
 */
const TOPE = 42;
const elasticidad = (m) => m ** .75 * (43 - Math.min(m, TOPE)) ** 2;

/** `jugadores`: [{ minutos: los que suele jugar, prob: probabilidad de que juegue }]. Devuelve los minutos esperados de cada uno, que suman 240. */
export function repartir(jugadores) {
  const m = jugadores.map((p) => p.minutos), w = m.map(elasticidad);
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    let hueco = 240, peso = 0; jugadores.forEach((p, i) => { hueco -= p.prob * m[i]; });
    if (Math.abs(hueco) < .01) break;
    const libre = m.map((x) => (hueco > 0 ? x < TOPE : x > 0)); jugadores.forEach((p, i) => { if (libre[i]) peso += p.prob * w[i]; });
    if (!(peso > 0)) break;
    m.forEach((x, i) => { if (libre[i]) m[i] = Math.min(TOPE, Math.max(0, x + hueco * w[i] / peso)); });
  }
  return m.map((x, i) => x * jugadores[i].prob);
}
