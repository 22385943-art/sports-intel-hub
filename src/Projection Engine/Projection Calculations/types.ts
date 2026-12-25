// ============================================================================
// types.ts — Contratos de Datos Compartidos (NUSE Quant Engine)
// ----------------------------------------------------------------------------
// Fuente de verdad: quantScraper.js. Convención de anotación:
//   [CONFIRMADO]      -> leído literalmente del ETL (nombre de campo exacto)
//   [SCHEMA ESTÁNDAR NBA] -> convención pública estable de stats.nba.com /
//                            nba_api, de alta confianza pero NO verificada
//                            byte-a-byte contra tu caché real. Si un campo no
//                            cuadra, es un cambio de UNA línea aquí, no una
//                            reescritura de la lógica de negocio.
// ============================================================================

// ---- daily_boxscores.json ---------------------------------------------------
// [CONFIRMADO] quantScraper.js:342-354 — boxscoretraditionalv3, playByPlay=false
export interface BoxScorePlayerStatistics {
  minutes: string; // [CONFIRMADO] ISO-8601, ej. "PT34M12.00S" o "" si no jugó
  points?: number; // [SCHEMA ESTÁNDAR NBA]
  fieldGoalsMade?: number;
  fieldGoalsAttempted?: number;
  threePointersMade?: number;
  threePointersAttempted?: number;
  freeThrowsMade?: number;
  freeThrowsAttempted?: number;
  reboundsOffensive?: number;
  reboundsDefensive?: number;
  reboundsTotal?: number;
  assists?: number;
  steals?: number;
  blocks?: number;
  turnovers?: number;
  foulsPersonal?: number;
  plusMinusPoints?: number;
}

export interface BoxScorePlayer {
  personId: number; // [CONFIRMADO] línea 350
  comment: string; // [CONFIRMADO] línea 351 — clasifica DNP-CD / DND / NWT
  status: string; // [CONFIRMADO] línea 352 — "ACTIVE" | "INACTIVE" observados
  statistics: BoxScorePlayerStatistics;
}

export interface BoxScoreTeamBlock {
  teamId: number;
  players: BoxScorePlayer[];
}

export interface BoxScoreTraditional {
  gameId?: string;
  homeTeam?: BoxScoreTeamBlock; // opcional: el ETL ya los trata como posiblemente ausentes (línea 343-347)
  awayTeam?: BoxScoreTeamBlock;
}

/** daily_boxscores.json: Record<teamId, BoxScoreTraditional[]> — [CONFIRMADO] línea 338/387 */
export type DailyBoxscores = Record<string, BoxScoreTraditional[]>;

// ---- rotation_status.json ---------------------------------------------------
// [CONFIRMADO] quantScraper.js:356-384
export interface RotationStatusEntry {
  totalTeamGames: number;
  /** ⚠️ Incluye partidos de baja por lesión (ver auditoría en RotationOrchestrator.ts).
   *  NO USAR crudo para calcular P(jugar) — usar computeCorrectedRotationRate(). */
  activeGames: number;
  dnpCd: number;
  nwt: number;
  dndInjury: number;
  /** rotationRate tal como lo calcula el ETL (activeGames/totalTeamGames, línea 382).
   *  Se conserva en el tipo por trazabilidad, pero el motor la ignora. */
  rotationRate: number;
}

/** rotation_status.json: Record<personId, RotationStatusEntry> — GLOBAL, no por equipo
 *  (rotationData se declara una sola vez fuera del loop de equipos, línea 298/378-384) */
export type RotationStatus = Record<string, RotationStatusEntry>;

// ---- wowy_master_{SEASON}.json ----------------------------------------------
// [CONFIRMADO] quantScraper.js:400-463, campos de PBPStats en 433-454
// ⚠️ DIRECCIÓN SEMÁNTICA (no obvia por el naming — ver trazado en el código):
//   entry.playerId    = jugador CUYAS estadísticas se muestran (onStats/offStats.EntityId)
//   entry.teammateId  = jugador "pivote" cuya presencia define el split on/off
//   entry.onCourt.*   = stats de playerId CON teammateId en cancha
//   entry.offCourt.*  = stats de playerId SIN teammateId en cancha
// Ej.: para "Jalen Williams +10% USG sin Shai": buscar playerId=JDub,
// teammateId=Shai, y leer offCourt.usgPct - onCourt.usgPct.
export interface WowySplit {
  minutes: number;
  usgPct: number; // [CONFIRMADO] ya escalado *100 por el ETL, línea 435/446
  tsPct: number;
  ptsPer100: number;
  fgaPer100: number;
  fg3aPer100: number;
  ftaPer100: number;
  plusMinusPer100: number;
  astPct: number;
}

export interface WowyEntry {
  playerId: string;
  teammateId: string;
  teammateName: string;
  onCourt: WowySplit;
  offCourt: WowySplit;
}

export type WowyMaster = WowyEntry[];

// ---- bref_advanced_{SEASON}.json (PIE real de NBA.com, ver Fase 4) ---------
// [CONFIRMADO] quantScraper.js:84-98 — per/ws48/obpm/dbpm/bpm/vorp SIEMPRE 0, no usar.
// ⚠️ Esta tabla NO tiene personId, solo `name` (string) — join frágil.
// Preferir extractPlayerBaseline() sobre league_players.advanced (tiene PLAYER_ID).
export interface ImpactMetricsEntry {
  name: string;
  pie: number;
  net_rating: number;
  ts_pct: number;
  usg_pct: number;
  ast_pct: number;
}
export type ImpactMetrics = ImpactMetricsEntry[];

// ---- Envoltorio genérico stats.nba.com --------------------------------------
// [SCHEMA ESTÁNDAR NBA] resultSets[0].{headers,rowSet} — convención estable en
// TODOS los endpoints leaguedash*/league* que usa el ETL.
export interface NbaResultSet {
  name?: string;
  headers: string[];
  rowSet: (string | number | null)[][];
}
export interface NbaStatsResponse {
  resultSets: NbaResultSet[];
}

// ---- league_synergy.json -----------------------------------------------------
// [CONFIRMADO] quantScraper.js:219 — los 9 playtypes exactos que scrapea
export type SynergyPlayType =
  | "Isolation" | "PRBallHandler" | "PRRollman" | "Postup"
  | "Spotup" | "Handoff" | "Cut" | "OffScreen" | "Transition";
export type LeagueSynergy = Partial<Record<SynergyPlayType, NbaStatsResponse | null>>;

// ---- league_players.json -----------------------------------------------------
// [CONFIRMADO] quantScraper.js:154-187 — claves exactas del objeto guardado
export interface LeaguePlayersFile {
  base: NbaStatsResponse | null;
  advanced: NbaStatsResponse | null;
  scoring: NbaStatsResponse | null;
  misc: NbaStatsResponse | null;
  hustle: NbaStatsResponse | null;
  possessions: NbaStatsResponse | null;
  passing: NbaStatsResponse | null;
  rebounding: NbaStatsResponse | null;
  drives: NbaStatsResponse | null;
  postTouches: NbaStatsResponse | null;
  paintTouches: NbaStatsResponse | null;
  defRim: NbaStatsResponse | null; // leaguedashptdefend DefenseCategory=Less+Than+6+Ft [CONFIRMADO línea 171]
  defMid: NbaStatsResponse | null; // leaguedashptdefend DefenseCategory=Greater+Than+15+Ft [CONFIRMADO línea 172]
}

// ---- daily_matchups.json ------------------------------------------------------
// [CONFIRMADO] quantScraper.js:240 — OJO: lineups2/lineups3/lineups5/weak_spots
// viven DENTRO de este único archivo, keyed por teamId, NO son archivos propios.
export interface DailyMatchups {
  h2h_defense: Record<string, NbaStatsResponse | null>; // leagueseasonmatchups?DefTeamID=
  h2h_offense: Record<string, NbaStatsResponse | null>;
  on_off: Record<string, NbaStatsResponse | null>;
  lineups: Record<string, NbaStatsResponse | null>; // alias de lineups5
  lineups2: Record<string, NbaStatsResponse | null>;
  lineups3: Record<string, NbaStatsResponse | null>;
  lineups5: Record<string, NbaStatsResponse | null>;
  weak_spots: Record<string, NbaStatsResponse | null>; // teamdashptshots — ver nota metodológica en PointsProjectionCalculator.ts
  rosters: Record<string, NbaStatsResponse | null>;
}

// ============================================================================
// Contratos internos del motor NUSE
// ============================================================================

export interface GameContext {
  teamId: string;
  opponentTeamId: string;
  missingPlayerIds: string[];
  /** Minutos reglamentarios totales a repartir. Default 240. Ajustar a
   *  240 + 25*N si se proyectan N prórrogas. */
  regulationMinutes?: number;
}

export interface RotationOrchestratorConfig {
  regulationMinutes: number;
  maxRealisticMinutes: number;
  minMinutesFloor: number;
  /** Fuerza (pseudo-partidos) del prior de suavizado Laplace para rotationRate. */
  rotationRateSmoothingPriorStrength: number;
  rotationRateSmoothingPriorMean: number;
  /** Fuerza (pseudo-partidos de descanso) del encogimiento bayesiano del β de sustitución. */
  substitutionBetaShrinkagePriorStrength: number;
  waterFillMaxIterations: number;
  waterFillEpsilon: number;
  /** Piso aditivo a la varianza histórica al usarla como peso — evita división por cero
   *  cuando un jugador tiene una muestra perfectamente constante. */
  varianceWeightEpsilon: number;
}

export interface PlayerMinutesProjection {
  personId: string;
  /** E[Minutos | Jugó] — media condicional, excluye partidos con 0 minutos. */
  baseConditionalMinutes: number;
  /** P(Jugó) corregida y suavizada — ver computeCorrectedRotationRate(). */
  rotationRate: number;
  /** baseConditionalMinutes * rotationRate — Esperanza Matemática cruda (modelo Hurdle). */
  rawExpectedMinutes: number;
  /** Minutos absorbidos de las bajas de esta noche vía sustitución por covarianza. */
  redistributedMinutes: number;
  /** Varianza histórica de minutos condicionales — usada como peso de elasticidad
   *  en la recalibración a 240 (y reutilizable aguas abajo). */
  historicalVarianceMinutes: number;
  /** Resultado final, tras water-filling. Σ finalMinutes (jugadores disponibles) = regulationMinutes. */
  finalMinutes: number;
}

export interface PointsProjectionConfig {
  regulationMinutes: number;
  /** Elasticidad USG->TS% para PIE muy por ENCIMA de la media de liga (estrellas). */
  elasticityMin: number;
  /** Elasticidad USG->TS% para PIE muy por DEBAJO de la media de liga (rol profundo). */
  elasticityMax: number;
  /** τ — controla qué tan rápido pasa de elasticityMin a elasticityMax alrededor de la media. */
  elasticityTemperature: number;
  /** Fuerza (minutos-equivalentes) del encogimiento bayesiano de los deltas WOWY. */
  wowyShrinkagePriorStrength: number;
  /** Fuerza (minutos-equivalentes) del encogimiento bayesiano del ajuste H2H. */
  h2hShrinkagePriorStrength: number;
  maxRealisticUsage: number;
  minRealisticUsage: number;
}

export interface PlayerBaseline {
  pie: number;
  baselineUsgPct: number;
  baselineTsPct: number;
}

export interface PlayerShotProfile {
  rimShare: number; // 0..1
  midPerimeterShare: number; // 0..1
  residualShare: number; // 1 - rimShare - midPerimeterShare (zona sin cobertura de datos)
}

export interface OpponentZoneDefense {
  rimFactor: number; // multiplicativo, 1.0 = neutro respecto a la liga
  midPerimeterFactor: number;
}

export interface PlayerPointsProjection {
  personId: string;
  minutes: number;
  baselineUsgPct: number;
  wowyUsageDelta: number; // ya encogido bayesianamente, antes de la renormalización
  projectedUsgPct: number; // final, tras la Ley de Conservación de Uso
  baselineTsPct: number;
  elasticityCoefficient: number;
  usageEfficiencyAdjustmentPts: number; // -ε * ΔUSG, en puntos porcentuales de TS%
  matchupFactor: number; // multiplicador del Fusion Multi-Vector
  h2hAdjustmentPts: number; // nudge H2H ya encogido
  projectedTsPct: number;
  projectedPlays: number; // FGA + 0.44*FTA + TOV proyectados
  projectedTurnovers: number;
  projectedTrueShootingAttempts: number; // FGA + 0.44*FTA
  projectedPoints: number;
}

export interface PointsProjectionInputs {
  advancedStats: NbaStatsResponse | null; // league_players.advanced
  baseStats: NbaStatsResponse | null; // league_players.base (para FGA total)
  paintTouches: NbaStatsResponse | null; // league_players.paintTouches
  synergy: LeagueSynergy; // league_synergy.json
  defRim: NbaStatsResponse | null; // league_players.defRim
  defMid: NbaStatsResponse | null; // league_players.defMid
  h2hDefense: NbaStatsResponse | null; // daily_matchups.h2h_defense[opponentTeamId]
  wowyMaster: WowyMaster;
  /** FG% promedio de liga (ej. desde league_teams.base), usado como prior del shrinkage H2H. */
  leagueAvgFgPct: number;
  /** Team Plays proyectados para esta noche (ver estimateProjectedTeamPlays). */
  projectedTeamPlays: number;
}
