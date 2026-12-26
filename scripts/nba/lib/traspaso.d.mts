/** Tipos de las reglas salariales para la web. Los contratos llevan las claves en español porque salen tal cual del archivo publicado. */
export interface Contrato { nombre?: string; equipo?: string; salario: number | null; como?: string; hasta?: number | null; total?: number; dosVias?: boolean; veto?: boolean; bloqueado?: string; sinJuntar?: string; prima?: number; extension?: [number, number] }
export interface Topes { cap: number; impuesto: number; primero: number; segundo: number; margen: number; intermedio: number; minimo: number; cierre: string }
export interface DatosSalariales { topes: Topes; duro: { primero: string[]; segundo: string[] }; equipos: Record<string, { nomina: number; otros?: number; fichas: number }>; jugadores: Record<string, Contrato> }
export interface Lado { equipo: string; da: string[]; recibe: string[] }
export interface Revision { legal: boolean; /** Primer día posible, si hay que esperar. */ desde: string | null; equipos: { equipo: string; sale: number; entra: number; maximo: number | null; antes: number; despues: number; fichas: number; problemas: string[]; avisos: string[] }[] }
export function alEntrar(c: Contrato): number;
export function maximo(sale: number, holgado: boolean, t: Topes): number;
export function revisarTraspaso(lados: Lado[], datos: DatosSalariales, hoy: string): Revision;
