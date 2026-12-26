/**
 * De una media a todos los resultados posibles. Si a un jugador se le esperan 20 puntos, ¿cada cuánto pasa de 30?
 * La forma es una binomial negativa cuya anchura está medida con cientos de miles de actuaciones: varianza = a·media + b·media².
 * Lo usan el robot y la web.
 */

/** Probabilidad de cada total: 0, 1, 2... */
export function reparto(media, [a, b]) {
  const m = Math.max(media, .001), v = Math.max(a * m + b * m * m, m * 1.001), r = m * m / (v - m), q = m / (m + r), p = [Math.exp(-r * Math.log(1 + m / r))]; let suma = p[0];
  for (let x = 0; suma < .99995 && x < 120; x++) { p.push(p[x] * (x + r) / (x + 1) * q); suma += p[x + 1]; }
  return p;
}
/** Probabilidad de llegar al menos a `n`. */
export const alMenos = (p, n) => Math.max(0, 1 - p.slice(0, Math.max(0, Math.ceil(n))).reduce((t, x) => t + x, 0));
/** Rango que contiene, como poco, 8 de cada 10 resultados: deja fuera el 10 % más bajo y el 10 % más alto. */
export function rango(p) {
  let t = 0, bajo = null, alto = p.length - 1;
  for (let x = 0; x < p.length; x++) { t += p[x]; if (bajo === null && t >= .1) bajo = x; if (t >= .9) { alto = x; break; } }
  return [bajo ?? 0, alto];
}
