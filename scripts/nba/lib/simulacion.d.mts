/** Tipos del simulador para la web. */
export interface Balance { ganados: number[]; perdidos: number[]; entre: number[][]; conf: number[]; div: number[]; dif: number[] }
export interface Temporada {
  equipos: { conf: number; div: number }[]; actual: Balance; /** [local, visitante, margen esperado, días que faltan] */ quedan: [number, number, number, number][];
  fuerza: number[]; cancha: number | number[]; dias: { playin: number; rondas: number[] }; desvio: number; playin?: boolean; sorteo?: { sinPrimero: number[]; sinCinco: number[] } | null;
  real?: { playin: number[][]; series: number[][]; pares: [string, number, number][] } | null; oficial?: number[][] | null;
}
export interface Escenario { N: number; s: { g: Float64Array; p: Float64Array; dif: Float64Array; lider: Uint8Array }; sorteo: Temporada["sorteo"] }
export interface Serie { a: number; b: number; gana: number; perdidos: number }
export interface Jugada { puestos: number[][]; playin: { siete: number; cae: number; nueve: number; ocho: number }[]; cuadro: Serie[][][]; final: Serie; campeon: number }
export interface Cuenta { veces: number; victorias: Float64Array; histograma: Uint32Array[]; puestos: Uint32Array[]; directo: Float64Array; playin: Float64Array; playoffs: Float64Array; segunda: Float64Array; finalConf: Float64Array; final: Float64Array; titulo: Float64Array; mejor: Float64Array; division: Float64Array; primero: Float64Array; cinco: Float64Array; eleccion: Float64Array }
export function azar(semilla: number): () => number;
export function recorte(dias: number): number;
export function preparar(t: Temporada): Escenario;
export function jugar(e: Escenario, azar: () => number): Jugada;
export function ordenar(e: Escenario, lista: number[], conLider?: boolean): number[];
export function clasificar(e: Escenario): { lideres: number[]; puestos: number[][] };
export function sortear(e: Escenario, x: Pick<Jugada, "puestos" | "playin">, limites: { sinPrimero?: number[]; sinCinco?: number[] }, azar: () => number): number[];
export function simular(e: Escenario, o?: { veces?: number; semilla?: number }): Cuenta;
