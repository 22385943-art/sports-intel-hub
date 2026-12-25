// ============================================================================
// RotationOrchestrator.ts
// ----------------------------------------------------------------------------
// MISIÓN: proyectar minutos EXACTOS (Σ = regulationMinutes, 240 por defecto)
// para el roster disponible de un equipo, en función de las bajas
// (missingPlayerIds), sin medias aritméticas crudas y sin pisos hardcodeados.
//
// ⚠️ RESTRICCIÓN DE DATOS (Incidente de Producción — /playbyplayv3 Error 500):
// rotation_timeline.json está vacío/corrupto. Este motor NO toca Play-By-Play
// en ningún punto. Toda la inferencia nace de daily_boxscores.json (82
// partidos) y rotation_status.json.
//
// ⚠️ AUDITORÍA DEL ETL — bug encontrado en rotation_status.json:
// El campo `rotationRate` que escribe el scraper (quantScraper.js:362-373)
// construye `activeGames` sumando DOS cosas distintas en la misma variable:
//   rama 1 (línea 362-363): status==="ACTIVE" && jugó         -> activeGames++
//   rama 4 (línea 368-370): DND/INJURY/ILLNESS/INACTIVE       -> activeGames++ Y dndInjury++
// Es decir, una baja por lesión se cuenta EXACTAMENTE IGUAL que un partido
// jugado de verdad. Eso INFLA rotationRate para cualquier jugador con
// historial de lesiones — el motor lo ignora y recalcula P(jugar) desde los
// contadores granulares (que sí están limpios): ver computeCorrectedRotationRate.
//
// MODELO: Hurdle / Zero-Inflated.
//   E[Minutos_i] = E[Minutos_i | Jugó] × P(Jugó_i)
// Esto hace que el banquillo profundo colapse a ~0 orgánicamente: un DNP-CD
// crónico tiene P(Jugó) baja aunque "en papel" esté disponible cada noche —
// sin necesidad de un piso artificial de "mínimo 7 minutos".
// ============================================================================

import {
  BoxScoreTraditional,
  RotationStatus,
  RotationStatusEntry,
  GameContext,
  PlayerMinutesProjection,
  RotationOrchestratorConfig,
} from "./types";
import {
  parseIsoDurationToMinutes,
  mean,
  variance,
  covariance,
  smoothedRate,
  bayesianShrink,
  waterFillRecalibrate,
} from "./statsUtils";

export const DEFAULT_ROTATION_CONFIG: RotationOrchestratorConfig = {
  regulationMinutes: 240,
  maxRealisticMinutes: 42,
  minMinutesFloor: 0,
  rotationRateSmoothingPriorStrength: 2,
  rotationRateSmoothingPriorMean: 0.5,
  substitutionBetaShrinkagePriorStrength: 4,
  waterFillMaxIterations: 25,
  waterFillEpsilon: 0.01,
  varianceWeightEpsilon: 0.25,
};

// ----------------------------------------------------------------------------
// PASO 1 — Series de minutos por jugador
// ----------------------------------------------------------------------------

interface PlayerMinutesSeries {
  personId: string;
  /** Minutos SOLO en partidos donde jugó (excluye ceros) — media/varianza
   *  condicional del modelo Hurdle: E[Min | Jugó], Var[Min | Jugó]. */
  conditionalMinutes: number[];
  /** Minutos en CADA partido del equipo, incluyendo 0 cuando no jugó,
   *  alineados por índice de partido. Imprescindible para la covarianza de
   *  sustitución: hay que VER los ceros para capturar "cuando él no jugó,
   *  yo jugué más" en el mismo partido. */
  rawMinutesIncludingZeros: number[];
}

/** Recorre el array de 82 partidos de UN equipo (daily_boxscores.json[teamId])
 *  y construye, para cada jugador que vistió la camiseta, sus dos series de
 *  minutos. El orden cronológico del array de entrada (tal como lo escribe
 *  la Fase 8 del ETL, por gameId) define el alineamiento de índices que usa
 *  después la matriz de covarianza. */
export function buildPlayerMinutesSeries(
  boxscores: BoxScoreTraditional[],
  teamId: string
): Map<string, PlayerMinutesSeries> {
  const allPlayerIds = new Set<string>();
  const gamePlayerMinutes: Map<string, number>[] = [];

  for (const box of boxscores) {
    const teamBlock =
      box.homeTeam && String(box.homeTeam.teamId) === String(teamId)
        ? box.homeTeam
        : box.awayTeam && String(box.awayTeam.teamId) === String(teamId)
        ? box.awayTeam
        : undefined;

    const gameMap = new Map<string, number>();
    if (teamBlock) {
      for (const p of teamBlock.players ?? []) {
        const pid = String(p.personId);
        allPlayerIds.add(pid);
        gameMap.set(pid, parseIsoDurationToMinutes(p.statistics?.minutes));
      }
    }
    gamePlayerMinutes.push(gameMap);
  }

  const seriesMap = new Map<string, PlayerMinutesSeries>();
  for (const pid of allPlayerIds) {
    const rawSeries = gamePlayerMinutes.map(gm => gm.get(pid) ?? 0);
    seriesMap.set(pid, {
      personId: pid,
      conditionalMinutes: rawSeries.filter(m => m > 0),
      rawMinutesIncludingZeros: rawSeries,
    });
  }
  return seriesMap;
}

// ----------------------------------------------------------------------------
// PASO 2 — Tasa de rotación corregida: P(Jugó | Disponible esta noche)
// ----------------------------------------------------------------------------

/** Recalcula P(jugar) desde los contadores granulares de rotation_status.json,
 *  corrigiendo el doble conteo de dndInjury dentro de activeGames (ver
 *  auditoría arriba) y condicionando el DENOMINADOR a partidos donde el
 *  jugador estaba realmente disponible — se excluyen del universo de
 *  "oportunidades" las bajas por lesión y las asignaciones a G-League/NWT,
 *  porque en esas noches el cuerpo técnico ni siquiera tenía la opción de
 *  jugarlo. Lo que queda aislado es exactamente la variable que nos importa:
 *  el riesgo de DNP-CD (decisión del entrenador estando sano y disponible).
 *
 *    trulyPlayedGames = activeGames_reportado − dndInjury
 *    availableGames   = totalTeamGames − dndInjury − nwt
 *    P(Jugó)          = smoothedRate(trulyPlayedGames, availableGames, ...)
 *
 *  Suavizado de Laplace incluido para muestras pequeñas (callup reciente) y
 *  para el caso borde availableGames=0 (nunca estuvo sano y disponible). */
export function computeCorrectedRotationRate(
  entry: RotationStatusEntry,
  config: RotationOrchestratorConfig
): number {
  const trulyPlayedGames = Math.max(0, entry.activeGames - entry.dndInjury);
  const availableGames = Math.max(0, entry.totalTeamGames - entry.dndInjury - entry.nwt);
  const rate = smoothedRate(
    trulyPlayedGames,
    availableGames,
    config.rotationRateSmoothingPriorMean,
    config.rotationRateSmoothingPriorStrength
  );
  return Math.min(1, Math.max(0, rate));
}

// ----------------------------------------------------------------------------
// PASO 3 — Matriz de covarianza de minutos
// ----------------------------------------------------------------------------

/** Matriz de covarianza N×N sobre rawMinutesIncludingZeros de todo el roster
 *  detectado en boxscores. Expuesta como artefacto de primera clase (no solo
 *  un cálculo interno) para que sea auditable: `toRecord()` la vuelca en un
 *  objeto serializable. */
export class MinutesCovarianceMatrix {
  private readonly ids: string[];
  private readonly matrix: number[][];

  constructor(seriesMap: Map<string, PlayerMinutesSeries>) {
    this.ids = Array.from(seriesMap.keys());
    const n = this.ids.length;
    this.matrix = Array.from({ length: n }, () => new Array<number>(n).fill(0));

    for (let i = 0; i < n; i++) {
      const si = seriesMap.get(this.ids[i])!.rawMinutesIncludingZeros;
      for (let j = i; j < n; j++) {
        const sj = seriesMap.get(this.ids[j])!.rawMinutesIncludingZeros;
        const len = Math.min(si.length, sj.length);
        const cov = len >= 2 ? covariance(si.slice(0, len), sj.slice(0, len)) : 0;
        this.matrix[i][j] = cov;
        this.matrix[j][i] = cov;
      }
    }
  }

  get(idA: string, idB: string): number {
    const i = this.ids.indexOf(idA);
    const j = this.ids.indexOf(idB);
    if (i === -1 || j === -1) return 0;
    return this.matrix[i][j];
  }

  variance(id: string): number {
    return this.get(id, id);
  }

  toRecord(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    this.ids.forEach((idA, i) => {
      out[idA] = {};
      this.ids.forEach((idB, j) => {
        out[idA][idB] = this.matrix[i][j];
      });
    });
    return out;
  }
}

// ----------------------------------------------------------------------------
// PASO 4 — Redistribución de minutos liberados por bajas
// ----------------------------------------------------------------------------

interface RedistributionResult {
  freedPool: number;
  absorbedByPlayer: Map<string, number>;
}

/** Para cada jugador de baja, calcula cuántos minutos "libera" (su propia
 *  Esperanza Matemática) y los reparte entre los jugadores DISPONIBLES según
 *  el coeficiente de regresión β = Cov(i, ausente) / Var(ausente): la
 *  pendiente OLS histórica de "cuánto más jugó i, por cada minuto menos que
 *  jugó el ausente". Solo cuentan las correlaciones NEGATIVAS (relación de
 *  suplencia real); las positivas se recortan a 0 — dos suplentes que juegan
 *  más juntos en garbage time no son "sustitutos" entre sí. El β se encoge
 *  bayesianamente hacia 0 usando como fuerza de evidencia el número de
 *  partidos históricos en que el ausente realmente descansó: pocas
 *  observaciones del "experimento natural" implican menos confianza en el
 *  patrón de sustitución observado. Sin señal de covarianza negativa
 *  (muestra escasa), cae a un fallback proporcional al rol actual. */
export function redistributeFreedMinutes(
  availablePlayerIds: string[],
  missingPlayerIds: string[],
  covMatrix: MinutesCovarianceMatrix,
  seriesMap: Map<string, PlayerMinutesSeries>,
  rawExpectedMinutes: Map<string, number>,
  config: RotationOrchestratorConfig
): RedistributionResult {
  const freedPool = missingPlayerIds.reduce((acc, mid) => acc + (rawExpectedMinutes.get(mid) ?? 0), 0);
  const absorbedByPlayer = new Map<string, number>(availablePlayerIds.map(id => [id, 0]));
  if (freedPool <= 0 || missingPlayerIds.length === 0) {
    return { freedPool, absorbedByPlayer };
  }

  for (const missingId of missingPlayerIds) {
    const shareOfPool = rawExpectedMinutes.get(missingId) ?? 0;
    if (shareOfPool <= 0) continue;

    const varMissing = covMatrix.variance(missingId);
    const missingSeries = seriesMap.get(missingId);
    const gamesRestedByMissing = missingSeries
      ? missingSeries.rawMinutesIncludingZeros.filter(m => m === 0).length
      : 0;

    const rawWeights = new Map<string, number>();
    if (varMissing > 0) {
      for (const id of availablePlayerIds) {
        const covRaw = covMatrix.get(id, missingId);
        const betaRaw = covRaw / varMissing;
        const betaShrunk = bayesianShrink(
          betaRaw,
          gamesRestedByMissing,
          0,
          config.substitutionBetaShrinkagePriorStrength
        );
        const absorption = Math.max(0, -betaShrunk); // solo sustitución real (correlación negativa)
        if (absorption > 0) rawWeights.set(id, absorption);
      }
    }

    const totalWeight = Array.from(rawWeights.values()).reduce((a, b) => a + b, 0);
    if (totalWeight > 0) {
      for (const [id, w] of rawWeights) {
        absorbedByPlayer.set(id, (absorbedByPlayer.get(id) ?? 0) + shareOfPool * (w / totalWeight));
      }
    } else {
      // Fallback: sin señal de covarianza negativa fiable — el pool se
      // reparte proporcional al rol actual ("los minutos fluyen hacia quien ya juega").
      const totalRole = availablePlayerIds.reduce((a, id) => a + (rawExpectedMinutes.get(id) ?? 0), 0);
      if (totalRole > 0) {
        for (const id of availablePlayerIds) {
          absorbedByPlayer.set(
            id,
            (absorbedByPlayer.get(id) ?? 0) + shareOfPool * ((rawExpectedMinutes.get(id) ?? 0) / totalRole)
          );
        }
      }
    }
  }

  return { freedPool, absorbedByPlayer };
}

// ----------------------------------------------------------------------------
// PASO 5 — Orquestador principal
// ----------------------------------------------------------------------------

export class RotationOrchestrator {
  constructor(private readonly config: RotationOrchestratorConfig = DEFAULT_ROTATION_CONFIG) {}

  project(
    boxscores: BoxScoreTraditional[],
    rotationStatus: RotationStatus,
    context: GameContext
  ): PlayerMinutesProjection[] {
    const seriesMap = buildPlayerMinutesSeries(boxscores, context.teamId);
    const missingSet = new Set(context.missingPlayerIds);
    const allIds = Array.from(seriesMap.keys());
    const availableIds = allIds.filter(id => !missingSet.has(id));

    // --- Esperanza matemática cruda por jugador (modelo Hurdle) ---
    const baseConditional = new Map<string, number>();
    const historicalVariance = new Map<string, number>();
    const correctedRate = new Map<string, number>();
    const rawExpected = new Map<string, number>();

    for (const id of allIds) {
      const series = seriesMap.get(id)!;
      const condMean = mean(series.conditionalMinutes);
      const condVar = variance(series.conditionalMinutes);
      baseConditional.set(id, condMean);
      historicalVariance.set(id, condVar);

      const statusEntry = rotationStatus[id];
      const rate = statusEntry
        ? computeCorrectedRotationRate(statusEntry, this.config)
        : this.config.rotationRateSmoothingPriorMean;
      correctedRate.set(id, rate);
      rawExpected.set(id, condMean * rate);
    }

    // --- Covarianza y redistribución de bajas ---
    const covMatrix = new MinutesCovarianceMatrix(seriesMap);
    const { absorbedByPlayer } = redistributeFreedMinutes(
      availableIds,
      context.missingPlayerIds,
      covMatrix,
      seriesMap,
      rawExpected,
      this.config
    );

    // --- Recalibración a regulationMinutes (water-filling ponderado por varianza) ---
    const target = context.regulationMinutes ?? this.config.regulationMinutes;
    const preCalibration = availableIds.map(id => ({
      key: id,
      rawValue: (rawExpected.get(id) ?? 0) + (absorbedByPlayer.get(id) ?? 0),
      weight: (historicalVariance.get(id) ?? 0) + this.config.varianceWeightEpsilon,
    }));
    const finalMinutesMap = waterFillRecalibrate(
      preCalibration,
      target,
      this.config.minMinutesFloor,
      this.config.maxRealisticMinutes,
      this.config.waterFillMaxIterations,
      this.config.waterFillEpsilon
    );

    const availableProjections: PlayerMinutesProjection[] = availableIds.map(id => ({
      personId: id,
      baseConditionalMinutes: Number((baseConditional.get(id) ?? 0).toFixed(2)),
      rotationRate: Number((correctedRate.get(id) ?? 0).toFixed(4)),
      rawExpectedMinutes: Number((rawExpected.get(id) ?? 0).toFixed(2)),
      redistributedMinutes: Number((absorbedByPlayer.get(id) ?? 0).toFixed(2)),
      historicalVarianceMinutes: Number((historicalVariance.get(id) ?? 0).toFixed(2)),
      finalMinutes: Number((finalMinutesMap.get(id) ?? 0).toFixed(2)),
    }));

    // Los jugadores de baja se incluyen explícitamente con finalMinutes=0,
    // en vez de omitirlos, para que el consumidor aguas abajo (Calculator)
    // pueda distinguir "está de baja" de "no está en el dataset".
    const missingProjections: PlayerMinutesProjection[] = context.missingPlayerIds.map(id => ({
      personId: id,
      baseConditionalMinutes: Number((baseConditional.get(id) ?? 0).toFixed(2)),
      rotationRate: Number((correctedRate.get(id) ?? 0).toFixed(4)),
      rawExpectedMinutes: Number((rawExpected.get(id) ?? 0).toFixed(2)),
      redistributedMinutes: 0,
      historicalVarianceMinutes: Number((historicalVariance.get(id) ?? 0).toFixed(2)),
      finalMinutes: 0,
    }));

    return [...availableProjections, ...missingProjections];
  }
}

/** Wrapper funcional de conveniencia — equivalente a `new RotationOrchestrator(config).project(...)`. */
export function projectRotation(
  boxscores: BoxScoreTraditional[],
  rotationStatus: RotationStatus,
  context: GameContext,
  config: RotationOrchestratorConfig = DEFAULT_ROTATION_CONFIG
): PlayerMinutesProjection[] {
  return new RotationOrchestrator(config).project(boxscores, rotationStatus, context);
}
