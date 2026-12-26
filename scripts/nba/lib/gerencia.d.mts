/** Tipos del director deportivo para la web. */
import type { Temporada } from "./simulacion.mjs";
export type Necesidad = "tiro" | "creacion" | "pase" | "cuidado" | "rebote" | "aro" | "perimetro";
export type Momento = "aspirante" | "playoffs" | "frontera" | "reconstruccion";
export interface Pieza { minutos: number; percentiles: Record<string, number | null> }
export const MOMENTOS: Record<Momento, { hoy: number; futuro: number }>;
export const NECESIDADES: Record<Necesidad, { equipo: (e: any) => number[]; jugador: (p: Record<string, number | null>) => number | null; peso: number }>;
export function arreglo(entran: Pieza[], salen: Pieza[]): Record<Necesidad, number>;
export function falta(percentil: number): number;
export function valorar(l: { minutos: number; prob: number; margen: number; grupo?: "G" | "F" | "C" }[]): { puntos: number; m: number[] };
export function puntosDe(modelo: number, entran: number[], salen: number[]): number;
export function temporadaCon(base: Temporada, puntos: Record<number, number>, o?: { veces?: number; semilla?: number }): { victorias: number; playoffs: number; titulo: number }[];
