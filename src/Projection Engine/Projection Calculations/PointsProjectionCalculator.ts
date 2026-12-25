// ============================================================================
// PointsProjectionCalculator.ts
// ----------------------------------------------------------------------------
// MISIÓN: recibir los minutos del RotationOrchestrator y proyectar USG%, TS%
// y Puntos, inyectando WOWY agresivo, elasticidad no lineal por PIE, fusión
// multi-vector de matchup espacial, y shrinkage bayesiano en H2H.
//
// ⚠️ AUDITORÍA DEL ETL:
// 1) bref_advanced_{SEASON}.json (Fase 4) es en realidad PIE de NBA.com, y
//    está indexado por NOMBRE (string), sin personId — join frágil. Este
//    motor usa league_players.advanced (SÍ tiene PLAYER_ID) como fuente
//    primaria de PIE/USG%/TS% baseline; bref_advanced queda como referencia
//    de respaldo no conectada por defecto (ver extractPlayerBaseline).
// 2) wowy_master tiene una dirección semántica NO obvia por el naming del
//    ETL — ver el bloque de comentarios en computeWowyUsageDelta más abajo.
//    Invertirla en silencio habría hecho que el motor reaccionara al revés
//    exactamente en el caso de uso que describiste (Jalen Williams / Shai).
// 3) weak_spots (teamdashptshots) es, técnicamente, el dashboard de TIRO
//    PROPIO de un equipo (no un "FG% permitido"). Se usa aquí como señal
//    SECUNDARIA/contextual; el driver principal y no ambiguo del Fusion
//    Multi-Vector es defRim/defMid (leaguedashptdefend), que sí mide
//    explícitamente FG% permitido vs. normal por zona (PCT_PLUSMINUS).
// 4) El ETL no incluye un endpoint de zona de tiro por jugador (tipo
//    leaguedashplayershotlocations). extractPlayerShotProfile() aproxima
//    rimShare/midPerimeterShare con paintTouches + Synergy Spotup/OffScreen
//    — ver nota metodológica en esa función. Añadir ese endpoint al scraper
//    mejoraría sensiblemente la fidelidad de este componente.
// ============================================================================

import {
  BoxScoreTraditional,
  NbaStatsResponse,
  WowyMaster,
  LeagueSynergy,
  PlayerMinutesProjection,
  PlayerBaseline,
  PlayerShotProfile,
  OpponentZoneDefense,
  PlayerPointsProjection,
  PointsProjectionConfig,
  GameContext,
  PointsProjectionInputs,
} from "./types";
import {
  mean,
  sigmoid,
  bayesianShrink,
  findColumnIndex,
  findRowByColumnValue,
  findAllRowsByColumnValue,
} from "./statsUtils";

export const DEFAULT_POINTS_CONFIG: PointsProjectionConfig = {
  regulationMinutes: 240,
  elasticityMin: 0.15,
  elasticityMax: 0.9,
  elasticityTemperature: 5,
  wowyShrinkagePriorStrength: 150,
  h2hShrinkagePriorStrength: 100,
  maxRealisticUsage: 45,
  minRealisticUsage: 3,
};

// Candidatos de nombre de columna — [SCHEMA ESTÁNDAR NBA], ver types.ts.
const PLAYER_ID_CANDIDATES = ["PLAYER_ID"];
const USG_PCT_CANDIDATES = ["USG_PCT"];
const TS_PCT_CANDIDATES = ["TS_PCT"];
const PIE_CANDIDATES = ["PIE"];
const FGA_CANDIDATES = ["FGA"];
const PAINT_TOUCH_FGA_CANDIDATES = ["PAINT_TOUCH_FGA"];
const POSS_PCT_CANDIDATES = ["POSS_PCT", "FREQ"];
const DEFENDER_TEAM_CANDIDATES = ["PLAYER_LAST_TEAM_ID", "TEAM_ID", "CLOSE_DEF_TEAM_ID"];
const PCT_PLUSMINUS_CANDIDATES = ["PCT_PLUSMINUS", "PLUSMINUS"];
const D_FGA_CANDIDATES = ["D_FGA"];
const OFF_PLAYER_ID_CANDIDATES = ["OFF_PLAYER_ID"];
const MATCHUP_MIN_CANDIDATES = ["MATCHUP_MIN"];
const MATCHUP_FG_PCT_CANDIDATES = ["MATCHUP_FG_PCT"];

// ----------------------------------------------------------------------------
// Línea base: USG% / TS% / PIE desde league_players.advanced (join por PLAYER_ID)
// ----------------------------------------------------------------------------

export function extractPlayerBaseline(
  personId: string,
  advancedStats: NbaStatsResponse | null
): PlayerBaseline {
  const rs = advancedStats?.resultSets?.[0];
  if (rs) {
    const row = findRowByColumnValue(rs.headers, rs.rowSet, PLAYER_ID_CANDIDATES, personId);
    if (row) {
      const usgIdx = findColumnIndex(rs.headers, USG_PCT_CANDIDATES);
      const tsIdx = findColumnIndex(rs.headers, TS_PCT_CANDIDATES);
      const pieIdx = findColumnIndex(rs.headers, PIE_CANDIDATES);
      if (usgIdx !== -1 && tsIdx !== -1 && pieIdx !== -1) {
        return {
          baselineUsgPct: (Number(row[usgIdx]) || 0) * 100, // NBA Stats devuelve *_PCT como fracción 0-1
          baselineTsPct: (Number(row[tsIdx]) || 0) * 100,
          pie: (Number(row[pieIdx]) || 0) * 100,
        };
      }
    }
  }
  // Sin fila para este personId: valores neutros de liga. bref_advanced
  // podría servir de respaldo, pero solo indexa por nombre (ver auditoría) —
  // únelo aguas arriba si decides conectarlo.
  return { baselineUsgPct: 20, baselineTsPct: 55, pie: 10 };
}

/** PIE promedio de TODA la liga (no solo del roster de esta noche) — es el
 *  punto de referencia correcto para la curva de elasticidad. Se calcula de
 *  los datos recibidos, nunca se hardcodea (mismo principio que "prohibido
 *  el mínimo de 7 minutos": los puntos de referencia nacen de los datos). */
export function computeLeaguePieAverage(advancedStats: NbaStatsResponse | null): number {
  const rs = advancedStats?.resultSets?.[0];
  if (!rs) return 10; // valor de referencia conocido (PIE promedio ≈ 10) solo si no hay datos
  const pieIdx = findColumnIndex(rs.headers, PIE_CANDIDATES);
  if (pieIdx === -1) return 10;
  const values = rs.rowSet.map(r => (Number(r[pieIdx]) || 0) * 100).filter(v => v > 0);
  return values.length > 0 ? mean(values) : 10;
}

// ----------------------------------------------------------------------------
// Perfil de tiro del jugador (proxy) — ver nota metodológica #4 arriba
// ----------------------------------------------------------------------------

export function extractPlayerShotProfile(
  personId: string,
  baseStats: NbaStatsResponse | null,
  paintTouches: NbaStatsResponse | null,
  synergy: LeagueSynergy
): PlayerShotProfile {
  const baseRs = baseStats?.resultSets?.[0];
  let totalFga = 0;
  if (baseRs) {
    const row = findRowByColumnValue(baseRs.headers, baseRs.rowSet, PLAYER_ID_CANDIDATES, personId);
    if (row) {
      const idx = findColumnIndex(baseRs.headers, FGA_CANDIDATES);
      if (idx !== -1) totalFga = Number(row[idx]) || 0;
    }
  }

  let rimShare = 0;
  if (totalFga > 0) {
    const ptRs = paintTouches?.resultSets?.[0];
    if (ptRs) {
      const row = findRowByColumnValue(ptRs.headers, ptRs.rowSet, PLAYER_ID_CANDIDATES, personId);
      if (row) {
        const fgaIdx = findColumnIndex(ptRs.headers, PAINT_TOUCH_FGA_CANDIDATES);
        if (fgaIdx !== -1) rimShare = (Number(row[fgaIdx]) || 0) / totalFga;
      }
    }
  }

  let midPerimeterShare = 0;
  for (const key of ["Spotup", "OffScreen"] as const) {
    const rs = synergy[key]?.resultSets?.[0];
    if (!rs) continue;
    const row = findRowByColumnValue(rs.headers, rs.rowSet, PLAYER_ID_CANDIDATES, personId);
    if (!row) continue;
    const idx = findColumnIndex(rs.headers, POSS_PCT_CANDIDATES);
    if (idx !== -1) midPerimeterShare += Number(row[idx]) || 0;
  }

  rimShare = Math.min(1, Math.max(0, rimShare));
  midPerimeterShare = Math.min(1 - rimShare, Math.max(0, midPerimeterShare));

  if (rimShare === 0 && midPerimeterShare === 0) {
    return { rimShare: 0.35, midPerimeterShare: 0.35, residualShare: 0.3 }; // prior neutro de liga
  }
  return { rimShare, midPerimeterShare, residualShare: Math.max(0, 1 - rimShare - midPerimeterShare) };
}

// ----------------------------------------------------------------------------
// Defensa espacial del rival — defRim / defMid (leaguedashptdefend)
// ----------------------------------------------------------------------------

function aggregateZoneFactor(resultSet: NbaStatsResponse | null, opponentTeamId: string): number {
  const rs = resultSet?.resultSets?.[0];
  if (!rs) return 1.0; // neutro si no hay datos

  const teamIdx = findColumnIndex(rs.headers, DEFENDER_TEAM_CANDIDATES);
  const pmIdx = findColumnIndex(rs.headers, PCT_PLUSMINUS_CANDIDATES);
  const volIdx = findColumnIndex(rs.headers, D_FGA_CANDIDATES);
  if (teamIdx === -1 || pmIdx === -1) return 1.0;

  const rows = rs.rowSet.filter(r => String(r[teamIdx]) === String(opponentTeamId));
  if (rows.length === 0) return 1.0;

  let weightedSum = 0;
  let totalWeight = 0;
  for (const row of rows) {
    const pm = Number(row[pmIdx]) || 0;
    const w = volIdx !== -1 ? Number(row[volIdx]) || 1 : 1;
    weightedSum += pm * w;
    totalWeight += w;
  }
  if (totalWeight === 0) return 1.0;

  // PCT_PLUSMINUS > 0: el rival permite MÁS FG% del normal en esa zona (débil,
  // sube el factor). PCT_PLUSMINUS < 0: defensa por encima de la media (baja el factor).
  const avgPctPlusMinus = weightedSum / totalWeight;
  return 1 + avgPctPlusMinus / 100;
}

export function extractOpponentZoneDefense(
  opponentTeamId: string,
  defRim: NbaStatsResponse | null,
  defMid: NbaStatsResponse | null
): OpponentZoneDefense {
  return {
    rimFactor: aggregateZoneFactor(defRim, opponentTeamId),
    midPerimeterFactor: aggregateZoneFactor(defMid, opponentTeamId),
  };
}

/** Fusion Multi-Vector: producto escalar entre el perfil de tiro del jugador
 *  y la fuerza defensiva del rival por zona. >1 = matchup favorable
 *  (el rival es débil justo donde este jugador tira); <1 = desfavorable. */
export function computeMatchupFactor(shotProfile: PlayerShotProfile, zoneDefense: OpponentZoneDefense): number {
  return (
    shotProfile.rimShare * zoneDefense.rimFactor +
    shotProfile.midPerimeterShare * zoneDefense.midPerimeterFactor +
    shotProfile.residualShare * 1.0 // zona sin cobertura de datos -> neutro, no se inventa señal
  );
}

// ----------------------------------------------------------------------------
// Inyector WOWY — con shrinkage bayesiano por tamaño de muestra "off"
// ----------------------------------------------------------------------------
// ⚠️ DIRECCIÓN SEMÁNTICA (ver auditoría en types.ts / cabecera de este archivo):
//   entry.playerId   = jugador cuyas stats se muestran
//   entry.teammateId = jugador "pivote" (la baja de esta noche)
//   offCourt         = stats de playerId SIN teammateId en cancha
// Para "Jalen Williams +10% USG sin Shai": buscamos entry.playerId=JDub,
// entry.teammateId=Shai, y usamos offCourt.usgPct - onCourt.usgPct.
export function computeWowyUsageDelta(
  personId: string,
  missingPlayerIds: string[],
  wowyMaster: WowyMaster,
  config: PointsProjectionConfig
): number {
  let totalDelta = 0;
  for (const missingId of missingPlayerIds) {
    const entry = wowyMaster.find(w => w.playerId === personId && w.teammateId === missingId);
    if (!entry) continue;
    const rawDelta = entry.offCourt.usgPct - entry.onCourt.usgPct;
    // Prior = 0 (sin evidencia, asumimos que la baja no cambia su Uso).
    // Fuerza de evidencia = minutos reales de muestra "off" — un WOWY basado
    // en 400 minutos pesa mucho más que uno basado en 12.
    totalDelta += bayesianShrink(rawDelta, entry.offCourt.minutes, 0, config.wowyShrinkagePriorStrength);
  }
  return totalDelta;
}

// ----------------------------------------------------------------------------
// Curva de elasticidad USG -> TS%, moderada por PIE
// ----------------------------------------------------------------------------
// ε_i = εMin + (εMax-εMin) · sigmoid( -(PIE_i - PIE_liga) / τ )
// PIE alto  -> ε → εMin (inelástico: una estrella aguanta más Uso sin perder TS%)
// PIE bajo  -> ε → εMax (elástico: un jugador de rol se hunde si sube su Uso)
// Constantes por defecto (εMin=0.15, εMax=0.90, τ=5) son hiperparámetros de
// arranque razonables, no verdades reveladas — recalibrar contra un backtest
// histórico de ΔUSG/ΔTS% real antes de arriesgar bankroll con ellos.
export function computeElasticityCoefficient(
  pie: number,
  leaguePieAverage: number,
  config: PointsProjectionConfig
): number {
  const z = -(pie - leaguePieAverage) / config.elasticityTemperature;
  return config.elasticityMin + (config.elasticityMax - config.elasticityMin) * sigmoid(z);
}

// ----------------------------------------------------------------------------
// Ajuste H2H con shrinkage bayesiano (evita sobreajuste a muestras de ~15')
// ----------------------------------------------------------------------------
export function computeH2hAdjustmentPts(
  personId: string,
  leagueAvgFgPct: number,
  h2hDefense: NbaStatsResponse | null,
  config: PointsProjectionConfig
): number {
  const rs = h2hDefense?.resultSets?.[0];
  if (!rs) return 0;

  const minIdx = findColumnIndex(rs.headers, MATCHUP_MIN_CANDIDATES);
  const fgPctIdx = findColumnIndex(rs.headers, MATCHUP_FG_PCT_CANDIDATES);
  if (minIdx === -1 || fgPctIdx === -1) return 0;

  // Un jugador puede tener VARIAS filas (una por defensor rival enfrentado) —
  // se agregan ponderadas por minutos de matchup, no solo la primera coincidencia.
  const rows = findAllRowsByColumnValue(rs.headers, rs.rowSet, OFF_PLAYER_ID_CANDIDATES, personId);
  if (rows.length === 0) return 0;

  let totalMin = 0;
  let weightedFgPctSum = 0;
  for (const row of rows) {
    const m = Number(row[minIdx]) || 0;
    const fgPct = (Number(row[fgPctIdx]) || 0) * 100;
    totalMin += m;
    weightedFgPctSum += fgPct * m;
  }
  if (totalMin <= 0) return 0;

  const observedFgPct = weightedFgPctSum / totalMin;
  const shrunkFgPct = bayesianShrink(observedFgPct, totalMin, leagueAvgFgPct, config.h2hShrinkagePriorStrength);
  return shrunkFgPct - leagueAvgFgPct;
}

// ----------------------------------------------------------------------------
// Turnovers históricos por jugador (para descomponer Plays -> TSA)
// ----------------------------------------------------------------------------
export function computeHistoricalTovRate(personId: string, boxscores: BoxScoreTraditional[], teamId: string): number {
  let totalTov = 0;
  let totalPlays = 0;
  for (const box of boxscores) {
    const teamBlock =
      box.homeTeam && String(box.homeTeam.teamId) === String(teamId)
        ? box.homeTeam
        : box.awayTeam && String(box.awayTeam.teamId) === String(teamId)
        ? box.awayTeam
        : undefined;
    const player = teamBlock?.players.find(p => String(p.personId) === personId);
    if (!player) continue;
    const s = player.statistics;
    const fga = s.fieldGoalsAttempted ?? 0;
    const fta = s.freeThrowsAttempted ?? 0;
    const tov = s.turnovers ?? 0;
    totalTov += tov;
    totalPlays += fga + 0.44 * fta + tov;
  }
  return totalPlays > 0 ? totalTov / totalPlays : 0.12; // prior de liga ~12% si no hay histórico suficiente
}

/** Ajusta los Team Plays promedio de temporada al ritmo esperado del
 *  partido de hoy, mezclando el ritmo propio y el del rival (heurística
 *  estándar: el ritmo real de un partido tiende hacia el promedio de ambos
 *  equipos). Fuente recomendada: league_teams.advanced/misc (PACE, Team Plays). */
export function estimateProjectedTeamPlays(
  teamSeasonAvgPlays: number,
  teamSeasonAvgPace: number,
  opponentSeasonAvgPace: number
): number {
  if (teamSeasonAvgPace <= 0) return teamSeasonAvgPlays;
  const blendedPace = (teamSeasonAvgPace + opponentSeasonAvgPace) / 2;
  return teamSeasonAvgPlays * (blendedPace / teamSeasonAvgPace);
}

// ============================================================================
// LEY DE CONSERVACIÓN DE USO (derivación)
// ----------------------------------------------------------------------------
// USG%_i = 100 · Plays_i · (TeamMP/5) / (MP_i · TeamPlays),  Plays_i = FGA_i+0.44FTA_i+TOV_i
// Multiplicando ambos lados por MP_i y sumando sobre TODO el roster:
//   Σ_i (USG%_i · MP_i) = 100 · (TeamMP/5) / TeamPlays · Σ_i Plays_i
// Por identidad contable, Σ_i Plays_i (sobre todo el equipo) = TeamPlays
// exactamente (cada FGA/FTA/TOV pertenece a un único jugador), así que:
//   Σ_i (USG%_i · MP_i) = 100 · (TeamMP/5)
// Con TeamMP=240 (reglamentario): Σ_i (USG%_i · MP_i) = 4800, exacto.
// Equivalente: el promedio de USG% ponderado por minutos es SIEMPRE 20% —
// el Uso es un recurso de suma cero repartido entre los 5 puestos en cancha.
// Es una restricción DURA, no una aproximación: cualquier vector de USG%
// post-inyección WOWY que no la cumpla es matemáticamente inconsistente, sin
// importar cuán bien fundamentada esté cada delta individual. Por eso el
// motor renormaliza el vector completo tras la inyección, preservando las
// diferencias relativas entre jugadores pero forzando la suma correcta.
// ============================================================================

export class PointsProjectionCalculator {
  constructor(private readonly config: PointsProjectionConfig = DEFAULT_POINTS_CONFIG) {}

  project(
    minutesProjections: PlayerMinutesProjection[],
    boxscores: BoxScoreTraditional[],
    context: GameContext,
    inputs: PointsProjectionInputs
  ): PlayerPointsProjection[] {
    const activePlayers = minutesProjections.filter(p => p.finalMinutes > 0);
    const configRegulationMinutes = context.regulationMinutes ?? this.config.regulationMinutes;
    // TeamMP real = Σ finalMinutes recibidos, NO la constante de configuración.
    // En el caso normal el RotationOrchestrator ya garantiza que coinciden
    // (Σ finalMinutes = 240 exacto), pero la Ley de Conservación de Uso es una
    // identidad sobre el TeamMP REAL, no sobre un parámetro externo — si algún
    // día el Orchestrator no logra completar 240 (ej. una baja masiva deja al
    // equipo con menos cuerpos que el tope de maxRealisticMinutes por jugador,
    // un "mejor esfuerzo" documentado en waterFillRecalibrate), este motor debe
    // seguir siendo internamente consistente con lo que de verdad recibió, no
    // con lo que "debería" haber recibido.
    const actualTeamMinutes = activePlayers.reduce((a, p) => a + p.finalMinutes, 0);
    const regulationMinutes = actualTeamMinutes > 0 ? actualTeamMinutes : configRegulationMinutes;

    // --- Línea base (USG%, TS%, PIE) ---
    const baselines = new Map<string, PlayerBaseline>();
    for (const p of activePlayers) {
      baselines.set(p.personId, extractPlayerBaseline(p.personId, inputs.advancedStats));
    }
    const leaguePieAverage = computeLeaguePieAverage(inputs.advancedStats);

    // --- USG% crudo: baseline + Inyección WOWY (clip a rango realista) ---
    const rawUsg = new Map<string, number>();
    const wowyDeltas = new Map<string, number>();
    for (const p of activePlayers) {
      const base = baselines.get(p.personId)!;
      const delta = computeWowyUsageDelta(p.personId, context.missingPlayerIds, inputs.wowyMaster, this.config);
      wowyDeltas.set(p.personId, delta);
      rawUsg.set(
        p.personId,
        Math.min(this.config.maxRealisticUsage, Math.max(this.config.minRealisticUsage, base.baselineUsgPct + delta))
      );
    }

    // --- Renormalización: Ley de Conservación de Uso, Σ(USG%·MP) = 100·(TeamMP/5) ---
    const usageConservationTarget = 100 * (regulationMinutes / 5);
    const weightedSum = activePlayers.reduce((acc, p) => acc + (rawUsg.get(p.personId) ?? 0) * p.finalMinutes, 0);
    const scaleFactor = weightedSum > 0 ? usageConservationTarget / weightedSum : 1;
    const projectedUsg = new Map<string, number>();
    for (const p of activePlayers) {
      projectedUsg.set(p.personId, (rawUsg.get(p.personId) ?? 0) * scaleFactor);
    }

    // --- TS% proyectado + volumen + puntos ---
    return activePlayers.map(p => {
      const base = baselines.get(p.personId)!;
      const usgFinal = projectedUsg.get(p.personId) ?? base.baselineUsgPct;
      const usgDelta = usgFinal - base.baselineUsgPct;

      const elasticity = computeElasticityCoefficient(base.pie, leaguePieAverage, this.config);
      const usageEfficiencyAdjustment = -elasticity * usgDelta;

      const shotProfile = extractPlayerShotProfile(p.personId, inputs.baseStats, inputs.paintTouches, inputs.synergy);
      const zoneDefense = extractOpponentZoneDefense(context.opponentTeamId, inputs.defRim, inputs.defMid);
      const matchupFactor = computeMatchupFactor(shotProfile, zoneDefense);

      const h2hAdjustment = computeH2hAdjustmentPts(p.personId, inputs.leagueAvgFgPct, inputs.h2hDefense, this.config);

      const tsBeforeMatchup = base.baselineTsPct + usageEfficiencyAdjustment + h2hAdjustment;
      const projectedTs = Math.min(75, Math.max(35, tsBeforeMatchup * matchupFactor));

      const plays = (usgFinal / 100) * p.finalMinutes * (inputs.projectedTeamPlays / (regulationMinutes / 5));
      const tovRate = computeHistoricalTovRate(p.personId, boxscores, context.teamId);
      const projectedTurnovers = plays * tovRate;
      const tsa = Math.max(0, plays - projectedTurnovers);
      const projectedPoints = (projectedTs / 100) * 2 * tsa;

      const result: PlayerPointsProjection = {
        personId: p.personId,
        minutes: p.finalMinutes,
        baselineUsgPct: Number(base.baselineUsgPct.toFixed(2)),
        wowyUsageDelta: Number((wowyDeltas.get(p.personId) ?? 0).toFixed(3)),
        projectedUsgPct: Number(usgFinal.toFixed(2)),
        baselineTsPct: Number(base.baselineTsPct.toFixed(2)),
        elasticityCoefficient: Number(elasticity.toFixed(3)),
        usageEfficiencyAdjustmentPts: Number(usageEfficiencyAdjustment.toFixed(3)),
        matchupFactor: Number(matchupFactor.toFixed(4)),
        h2hAdjustmentPts: Number(h2hAdjustment.toFixed(3)),
        projectedTsPct: Number(projectedTs.toFixed(2)),
        projectedPlays: Number(plays.toFixed(2)),
        projectedTurnovers: Number(projectedTurnovers.toFixed(2)),
        projectedTrueShootingAttempts: Number(tsa.toFixed(2)),
        projectedPoints: Number(projectedPoints.toFixed(2)),
      };
      return result;
    });
  }
}

/** Wrapper funcional de conveniencia — equivalente a `new PointsProjectionCalculator(config).project(...)`. */
export function projectPoints(
  minutesProjections: PlayerMinutesProjection[],
  boxscores: BoxScoreTraditional[],
  context: GameContext,
  inputs: PointsProjectionInputs,
  config: PointsProjectionConfig = DEFAULT_POINTS_CONFIG
): PlayerPointsProjection[] {
  return new PointsProjectionCalculator(config).project(minutesProjections, boxscores, context, inputs);
}

// ============================================================================
// USO TÍPICO (composición de ambos motores):
//
//   const minutes = new RotationOrchestrator().project(
//     dailyBoxscores[teamId], rotationStatus, { teamId, opponentTeamId, missingPlayerIds }
//   );
//   const points = new PointsProjectionCalculator().project(
//     minutes, dailyBoxscores[teamId], { teamId, opponentTeamId, missingPlayerIds },
//     { advancedStats: leaguePlayers.advanced, baseStats: leaguePlayers.base,
//       paintTouches: leaguePlayers.paintTouches, synergy: leagueSynergy,
//       defRim: leaguePlayers.defRim, defMid: leaguePlayers.defMid,
//       h2hDefense: dailyMatchups.h2h_defense[opponentTeamId], wowyMaster,
//       leagueAvgFgPct: 46.5, projectedTeamPlays: estimateProjectedTeamPlays(...) }
//   );
// ============================================================================
