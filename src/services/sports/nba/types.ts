/** Formas de los datos de la NBA que usa la web. Un `null` significa siempre «dato no disponible». */
export type Num = number | null;

export interface PlayerRating {
  ovr: number;
  tier: string;
  color: string;
  /** Pocos minutos todavía: la nota puede cambiar mucho. */
  provisional: boolean;
  pillars: Record<"sco" | "reb" | "ply" | "def", { grade: string; pct: Num; raw: string; label: string }>;
}

export interface NBAPlayer {
  id: string;
  espnId: string | null;
  name: string;
  position: string | null;
  teamId: string;
  teams: string[];
  /** Partidos que lleva jugados su equipo: de ellos dependen los mínimos de las clasificaciones. */
  teamGames: number;
  age: Num;
  imageUrl: string;
  rookie: boolean | null;
  awards: string | null;
  active?: boolean;
  /** En plantilla, pero sin minutos esta temporada. */
  ghostPlayer?: boolean;
  bio: { jersey: string | null; height: string | null; weight: string | null; birthDate: string | null; experience: Num; college: string | null; country: string | null } | null;
  stats: Record<string, any>;
  totals: Record<string, any>;
  per36Stats: Record<string, any>;
  adv: Record<string, any>;
  scoring: Record<string, any>;
  playmaking: { astTo: Num; astPct: Num };
  shotZones: Record<"rim" | "shortMid" | "longMid" | "corner3" | "arc3", [number, number]> | null;
  percentiles: Record<string, Num>;
  clutch: Record<string, any> | null;
  rating: PlayerRating | null;
}

export interface NBATeam {
  id: string;
  name: string;
  abbreviation: string;
  conference: string;
  division: string | null;
  wins: number;
  losses: number;
  gp: number;
  winPct: number;
  imageUrl: string;
  stats: Record<string, any>;
  adv: Record<string, any>;
  opp: Record<string, any>;
  clutch: Record<string, any> | null;
  percentiles: Record<string, Num>;
  rating: { ovr: number; off: number; def: number; tier: string; color: string };
  [key: string]: any;
}

export interface LeagueAverages { offRtg: number; pace: number; ppg: number; ts: number; efg: number; threePct: number; ftPct: number; threeRate: number }

export interface SeasonStatus {
  temporada: string;
  fase: number;
  actualizado: string;
  partidos: number;
  ultimoPartido: string;
  temporadas: string[];
  fuentes: { partidos: { nombre: string; fecha: string }; posesiones: { nombre: string; fecha: string | null; aviso: string | null } };
  proxima?: { temporada: string; inicio: string | null };
}

export interface Game {
  id: string; inicio: string; tipo: "regular" | "playoffs" | "play-in"; local: string; visitante: string;
  estado: "final" | "en juego" | "aplazado" | "pendiente"; ptsL: Num; ptsV: Num; prorrogas: number;
  pabellon: string | null; ciudad: string | null; neutral: boolean; nota: string | null; cuenta: number;
}

export interface InjuryReport { id: string; nombre: string; equipo: string; estado: string; tipo: string | null; detalle: string | null; vuelta: string | null; fecha: string | null }

export interface CareerSeason {
  temporada: string; equipo: string; edad: Num; gp: number; gs: Num; mpg: number; ppg: number; rpg: number; apg: number; spg: Num; bpg: Num; topg: Num;
  fgPct: Num; threePct: Num; ftPct: Num; ts: Num; usg: Num; per: Num; bpm: Num; obpm: Num; dbpm: Num; ws: Num; vorp: Num; ovr: number; premios: string | null;
}

/** Carrera de un jugador: sus temporadas terminadas y las sumas de todas ellas. */
export interface Career { name: string | null; /** Está en alguna plantilla esta temporada. */ active: boolean; seasons: CareerSeason[]; totals: Record<"gp" | "min" | "pts" | "reb" | "ast" | "stl" | "blk" | "tov" | "fgm" | "fga" | "tpm" | "tpa" | "ftm" | "fta", number> | null }

export interface FranchiseSeason { temporada: string; siglas: string; nombre: string; v: number; d: number; offRtg: Num; defRtg: Num; netRtg: Num; adjNet: Num; pace: Num; ovr: number; puestoOff: number; puestoDef: number; puestoNet: number }
/** Historia de una franquicia, con los nombres y siglas que tuvo en cada época. */
export interface Franchise {
  /** Primera temporada con estadísticas. Las Finales llegan hasta 1947. */
  from: string;
  /** Temporadas terminadas, de la más antigua a la más reciente. */
  seasons: FranchiseSeason[];
  finals: { year: number; won: boolean; as: string; rival: string; result: string }[];
  /** Mejores temporadas de un jugador que pasó allí el año entero, por VORP. */
  best: { id: string; nombre: string; temporada: string; vorp: number; bpm: number; ppg: number; gp: number; ovr: number }[];
}

export interface Shot { x: number; y: number; made: boolean; value: number }
/** Aciertos e intentos de toda la liga en cada zona de tiro. */
export type ZoneTotals = Record<string, [made: number, attempts: number]>;

export interface AwardCandidate { id: string; prob?: number; /** Partidos que ya cuentan para la regla de los 65. */ cuentan?: number; /** Partidos que aún se puede perder. */ margen?: number; antes?: number;
  /** En qué lugar queda entre los candidatos (0-100) en cada faceta de la fórmula, en el orden de `facetas`. */ facetas?: number[];
  /** Más/menos total y diferencia por 100 posesiones con él en la pista y sin él. */ pm?: number | null; on?: number | null; off?: number | null;
  /** Victorias y derrotas del equipo cuando juega y cuando falta. */ con?: [number, number]; sin?: [number, number];
  /** Puntos encajados por 100 posesiones con él en la pista y sin él. */ defOn?: number; defOff?: number }
/** `parte`: % de la fórmula que supone. */
export interface AwardFacet { clave: string; parte: number }
export interface CoachCandidate { equipo: string; entrenador: string | null; pct: number; antes: number; prob: number }
export type AwardKey = "MVP" | "DPOY" | "6MOY" | "ROY" | "MIP" | "CPOY" | "ALL-NBA" | "ALL-DEFENSE" | "ALL-ROOKIE";
/** Cuántas veces acertó la fórmula, a estas alturas, en temporadas que no había visto. */
export interface AwardRecord { favorito?: number; tres?: number; temporadas: number; dentro?: number; de?: number }
export interface AwardRace {
  temporada: string; actualizado: string; partidos: number; parte: number; aprendidoDe: string;
  premios: Record<AwardKey, { aciertos: AwardRecord | null; lista: AwardCandidate[]; facetas?: AwardFacet[]; candidatos?: number }> & { COTY: { aciertos: AwardRecord; lista: CoachCandidate[] } };
  fuera: { id: string; cuentan: number; premios: string[] }[];
  semanas: ({ dia: string } & Partial<Record<"MVP" | "DPOY" | "6MOY" | "ROY" | "MIP", Record<string, number>>>)[];
}

/** Récords desde 1996-97. Temporadas: [id, nombre, temporada, equipo, valor]. Carreras: [id, nombre, primera, última, valor]. */
export type RecordRow = [id: string, name: string, a: string, b: string, value: number];
export interface Records {
  desde: string; hasta: string;
  temporadas: Record<string, RecordRow[]>; carreras: Record<string, RecordRow[]>;
  /** Mediana de cada métrica en cada nivel de jugador. */
  niveles: Record<string, { rotacion: number; allStar: number; allNba: number; mvp: number }>;
}
