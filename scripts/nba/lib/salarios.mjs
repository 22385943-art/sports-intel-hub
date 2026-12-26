/**
 * Contratos de la temporada en curso. La base es ESPN, que se lee a diario; lo que ESPN no trae o trae atrasado está en contratos.json,
 * leído a mano y con sus fuentes. Quien no aparece en ninguno de los dos se queda sin salario: nunca se inventa.
 */
import path from 'node:path';
import { leer } from './almacen.mjs';

const MANO = leer(path.join(import.meta.dirname, 'contratos.json'));

/**
 * `plantillas`: [{ equipo, jugadores: [{ espnId, equipo, salario, anos }] }] como salen de ESPN. Devuelve los contratos por identificador de la web:
 * { equipo, salario, como, hasta, dosVias, veto, bloqueado, sinJuntar, prima, extension }, los límites y lo que cada equipo paga además de su plantilla.
 */
export function contratos({ temporada, fin, plantillas, idWeb }) {
  const vale = MANO.temporada === temporada, jugadores = {};
  for (const j of plantillas.flatMap((p) => p.jugadores)) {
    const m = vale ? MANO.jugadores[j.espnId] : null, dosVias = m?.como === 'dos-vias' && m.equipo === j.equipo;
    // Un contrato que hemos apuntado se mueve con el jugador en un traspaso; si ha cambiado de equipo y ESPN da otra cifra, manda ESPN.
    const mudado = m && m.equipo !== j.equipo && j.salario && Math.abs(j.salario - (m.salario ?? 0)) > 5000, propio = m?.salario && !mudado;
    const c = { equipo: j.equipo, salario: dosVias ? null : propio ? m.salario : j.salario ?? null, hasta: propio && m.hasta ? m.hasta : j.anos ? fin - 1 + j.anos : m?.hasta ?? null };
    if (dosVias) c.dosVias = true; else if (c.salario) c.como = propio ? m.como : 'espn';
    if (m && !mudado) for (const k of ['total', 'veto', 'bloqueado', 'sinJuntar', 'prima', 'extension']) if (m[k] !== undefined) c[k] = m[k];
    jugadores[idWeb(j.espnId)] = c;
  }
  return { revisado: vale ? MANO.revisado : null, fuentes: MANO.fuentes, topes: vale ? MANO.topes : null, duro: vale ? MANO.duro : null, otros: vale ? MANO.otros : {}, jugadores };
}
