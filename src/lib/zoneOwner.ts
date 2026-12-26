/** Quién tira mejor desde una zona, pesando acierto y volumen. */
export interface ZoneCount { made: number; attempts: number }
export interface ZoneResult { /** 0 o 1; `null` si nadie se la lleva. */ owner: 0 | 1 | null; /** Gana con peor porcentaje, por tener muchos más tiros. */ byVolume: boolean; /** Zona fría: apenas entra nada. */ cold: boolean }

/** Tiros de más con los que se templa cada porcentaje (8 de 20): con pocos intentos, acerca el acierto a un 40 %. */
const MADE = 8, ATTEMPTS = 20;

/**
 * Si uno acierta más y además tira lo mismo o más, es suya. Si el que acierta más tira menos, deciden los porcentajes templados.
 * Quien se la lleve con un 20 % o menos (y al menos 3 tiros) no la domina: es una zona fría. En defensa gana quien concede menos.
 */
export function zoneOwner(a: ZoneCount, b: ZoneCount, defense = false): ZoneResult {
  const none = (cold = false): ZoneResult => ({ owner: null, byVolume: false, cold }), pct = (z: ZoneCount) => (z.attempts ? z.made / z.attempts : 0);
  if (!a.attempts && !b.attempts) return none();
  if (!defense && !a.made && !b.made) return none(true);
  const sign = defense ? -1 : 1, raw = sign * (pct(a) - pct(b)), soft = sign * ((a.made + MADE) / (a.attempts + ATTEMPTS) - (b.made + MADE) / (b.attempts + ATTEMPTS)), volume = a.attempts - b.attempts;
  const lead = !b.attempts ? 1 : !a.attempts ? -1 : raw > 0 && volume >= 0 ? 1 : raw < 0 && volume <= 0 ? -1 : raw === 0 ? volume : soft || raw;
  if (!lead) return none();
  const owner = lead > 0 ? 0 : 1, w = owner ? b : a;
  if (!defense && pct(w) <= 0.2 && w.attempts >= 3) return none(true);
  return { owner, byVolume: !!a.attempts && !!b.attempts && (owner ? raw >= 0 : raw <= 0), cold: false };
}
