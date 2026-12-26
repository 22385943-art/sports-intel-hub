/** Lectura y escritura de los archivos de datos. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** Datos que lee la web. */
export const PUBLICO = path.join(RAIZ, 'public/data/temporadas');
/** Datos de trabajo del robot y del predictor: no se sirven en la web. */
export const TRABAJO = path.join(RAIZ, 'datos');

export const leer = (ruta, defecto = null) => (fs.existsSync(ruta) ? JSON.parse(fs.readFileSync(ruta, 'utf8')) : defecto);

/** Escribe primero en un archivo temporal y luego lo renombra: nunca queda un archivo a medias. */
export function escribir(ruta, contenido) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const texto = typeof contenido === 'string' ? contenido : JSON.stringify(contenido);
  fs.writeFileSync(`${ruta}.tmp`, texto);
  fs.renameSync(`${ruta}.tmp`, ruta);
  return texto.length;
}

/** Un JSON por línea: al añadir partidos solo crecen las últimas líneas, y git guarda solo la diferencia. */
export const leerLineas = (ruta) => (fs.existsSync(ruta) ? fs.readFileSync(ruta, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
export const escribirLineas = (ruta, filas) => escribir(ruta, filas.map((f) => JSON.stringify(f)).join('\n') + '\n');
