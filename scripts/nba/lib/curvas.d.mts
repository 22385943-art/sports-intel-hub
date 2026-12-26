/** Tipos de las curvas de desarrollo para la web. */
export type Cifra = "pts" | "reb" | "ast" | "tpm" | "stl" | "blk" | "tov";
export type Medida = "bpm" | "valor" | "mpg" | "ts" | Cifra;
export type Medias = Record<Cifra | "ts", number>;
/** El archivo public/data/temporadas/curvas.json. */
export interface Historia { hasta: number; columnas: string[]; medias: Record<string, Medias>; partes: Record<string, number>; nombres: Record<string, string>; filas: (string | number | null)[][] }
/** Una temporada de un jugador. Las cifras van por 36 minutos y divididas entre la media de la liga; `nivel` cuenta también las dos anteriores. */
export interface Ficha extends Record<Cifra | "ts", number> { id: string; fin: number; edad: number; min: number; m82: number; mpg: number; bpm: number; valor: number; estrella: number; nivel: Record<Medida, number> }
export interface Curvas { filas: Map<string, Ficha>; primera: Map<string, number>; desde: number; hasta: number; medias: Record<string, Medias>; nombres: Record<string, string>; base: Ficha[] }
export type Rango = [media: number, bajo: number, alto: number];
export interface Ano extends Record<Medida, Rango | null> { h: number; sigue: number; estrella: number }
export interface Parecido { x: Ficha; d: number }
export interface Proyeccion { ahora: Record<Medida, number>; anos: Ano[]; parecidos: Parecido[]; alguna: number }
export interface Vivida extends Record<Medida, number> { estrella: boolean }
export const HORIZONTE: number;
export const CIFRAS: Cifra[];
export const MEDIDAS: Medida[];
export const ROTACION: number;
export const MINIMO: number;
export function prepararCurvas(h: Historia): Curvas;
export function cuentan(cerca: Parecido[], hasta: number): { x: Ficha; k: number }[];
export function proyectar(e: Curvas, r: Ficha, o?: { conocido?: number; medias?: Medias }): Proyeccion;
export function vivir(e: Curvas, r: Ficha, cerca: Parecido[], azar: () => number, o?: { conocido?: number; medias?: Medias }): { como: Ficha; anos: (Vivida | null)[] };
export function mediasDe(jugadores: any[]): Medias;
export function filaDe(j: any, fin: number, medias: Medias): (Record<Cifra | "ts", number> & { id: string; fin: number; edad: number; partidos: number; minutos: number; bpm: number; estrella: number }) | null;
export function proyeccionActual(e: Curvas, j: any, o: { fin: number; medias: Medias; parte: number }): (Proyeccion & { r: Ficha }) | null;
