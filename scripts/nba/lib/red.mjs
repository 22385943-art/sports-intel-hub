/** Descargas con reintentos, límite de peticiones simultáneas y errores que no se callan. */
const AGENTE = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Descarga un JSON. Si no lo consigue tras varios intentos, lanza un error con la dirección y el motivo. */
export async function pedirJSON(url, { intentos = 3, limite = 40_000 } = {}) {
  let motivo = '';
  for (let i = 1; i <= intentos; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': AGENTE, Accept: 'application/json' }, signal: AbortSignal.timeout(limite) });
      if (r.ok) return await r.json();
      motivo = `HTTP ${r.status}`;
      if (r.status === 404 || r.status === 400) break; // repetirlo no lo arregla
    } catch (e) {
      motivo = e.name === 'TimeoutError' ? `sin respuesta en ${limite / 1000} s` : e.message;
    }
    if (i < intentos) await esperar(1500 * i * i);
  }
  throw new Error(`No se pudo descargar ${url} (${motivo})`);
}

/** Aplica `tarea` a cada elemento con un máximo de `simultaneas` a la vez, conservando el orden. */
export async function enParalelo(lista, tarea, simultaneas = 4) {
  const salida = new Array(lista.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < lista.length) {
      const i = siguiente++;
      salida[i] = await tarea(lista[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(simultaneas, lista.length) }, trabajador));
  return salida;
}
