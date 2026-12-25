// ============================================================================
// statsUtils.ts — Primitivas estadísticas puras del motor NUSE
// ----------------------------------------------------------------------------
// Sin dependencias externas. Determinista. Cada función es testeable en
// aislamiento — son los mismos bloques que se recombinan en ambos motores.
// ============================================================================

/** Convierte una duración ISO-8601 tipo "PT34M12.00S", "34:12", o "34" 
 *  a minutos decimales. Blindado contra variaciones de la API de la NBA. */
export function parseIsoDurationToMinutes(val: string | undefined | null): number {
  if (!val) return 0;
  
  const str = String(val).trim();
  if (str === "" || str === "PT00M00.00S" || str === "0:00") return 0;

  // 1. NBA V3 ISO Format normal: "PT34M12.00S" o "PT34M12S"
  const isoMatch = /^PT(\d+)M([\d.]+)S$/.exec(str);
  if (isoMatch) {
    return Number(isoMatch[1]) + Number(isoMatch[2]) / 60;
  }
  
  // 2. NBA V3 ISO Format sin segundos: "PT34M"
  const isoMatchMin = /^PT(\d+)M$/.exec(str);
  if (isoMatchMin) {
    return Number(isoMatchMin[1]);
  }
  
  // 3. NBA V3 ISO Format sin minutos: "PT45.00S"
  const isoMatchSec = /^PT([\d.]+)S$/.exec(str);
  if (isoMatchSec) {
    return Number(isoMatchSec[1]) / 60;
  }

  // 4. Standard MM:SS Format: "34:12"
  const mmssMatch = /^(\d+):(\d+)$/.exec(str);
  if (mmssMatch) {
    return Number(mmssMatch[1]) + Number(mmssMatch[2]) / 60;
  }
  
  // 5. Decimal Puro (o "34" crudo)
  if (!isNaN(Number(str))) {
    return Number(str);
  }

  // Fallback si la NBA envía basura ilegible
  console.warn(`[Quant Engine] Formato de minutos desconocido detectado: "${str}"`);
  return 0;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Varianza muestral (ddof=1). Devuelve 0 si hay <2 observaciones —
 *  evita inflar artificialmente la "elasticidad" de un jugador con historial mínimo. */
export function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const sumSq = xs.reduce((acc, x) => acc + (x - m) ** 2, 0);
  return sumSq / (xs.length - 1);
}

/** Covarianza muestral entre dos series PAREADAS por índice (mismo índice =
 *  mismo partido). Lanza si las longitudes no coinciden — un desalineamiento
 *  silencioso aquí corrompería toda la lógica de sustitución. */
export function covariance(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length) {
    throw new Error(`covariance(): series desalineadas (${xs.length} vs ${ys.length})`);
  }
  if (xs.length < 2) return 0;
  const mx = mean(xs);
  const my = mean(ys);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += (xs[i] - mx) * (ys[i] - my);
  }
  return sum / (xs.length - 1);
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/** Encogimiento bayesiano genérico (Normal-Normal / Empirical Bayes): mezcla
 *  un valor observado con una media a priori, ponderado por el tamaño de
 *  muestra relativo a `priorStrength` (pseudo-observaciones del prior).
 *  sampleSize -> 0  =>  resultado -> priorValue
 *  sampleSize -> ∞  =>  resultado -> observedValue */
export function bayesianShrink(
  observedValue: number,
  sampleSize: number,
  priorValue: number,
  priorStrength: number
): number {
  if (sampleSize <= 0) return priorValue;
  return (sampleSize * observedValue + priorStrength * priorValue) / (sampleSize + priorStrength);
}

/** Tasa suavizada de Laplace/Beta — para probabilidades con muestras
 *  pequeñas o denominador 0 (ej. un callup reciente sin historial). */
export function smoothedRate(
  successes: number,
  trials: number,
  priorRate: number = 0.5,
  priorStrength: number = 2
): number {
  return (successes + priorRate * priorStrength) / (trials + priorStrength);
}

export interface WaterFillEntry {
  key: string;
  rawValue: number;
  weight: number;
}

/** "Water-filling": asignación proporcional-por-peso con recorte iterativo en
 *  [min,max] para recalibrar un conjunto de valores a una suma objetivo EXACTA. */
export function waterFillRecalibrate(
  entries: WaterFillEntry[],
  target: number,
  min: number = 0,
  max: number = Infinity,
  maxIterations: number = 25,
  epsilon: number = 1e-2
): Map<string, number> {
  const state = entries.map(e => ({
    key: e.key,
    weight: Math.max(e.weight, 1e-6), // evita división por cero con peso nulo
    value: e.rawValue,
    locked: false as boolean,
  }));

  for (let iter = 0; iter < maxIterations; iter++) {
    const currentSum = state.reduce((a, s) => a + s.value, 0);
    const delta = target - currentSum;
    if (Math.abs(delta) < epsilon) break;

    const unlocked = state.filter(s => !s.locked);
    const totalUnlockedWeight = unlocked.reduce((a, s) => a + s.weight, 0);
    if (unlocked.length === 0 || totalUnlockedWeight <= 0) break; // objetivo inalcanzable — mejor esfuerzo

    for (const s of unlocked) {
      const share = s.weight / totalUnlockedWeight;
      const proposed = s.value + delta * share;
      if (proposed < min) {
        s.value = min;
        s.locked = true;
      } else if (proposed > max) {
        s.value = max;
        s.locked = true;
      } else {
        s.value = proposed;
      }
    }
  }

  return new Map(state.map(s => [s.key, s.value]));
}

export function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const c of candidates) {
    const idx = headers.indexOf(c);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function findRowByColumnValue(
  headers: string[],
  rowSet: (string | number | null)[][],
  idColumnCandidates: string[],
  idValue: string
): (string | number | null)[] | undefined {
  const idIdx = findColumnIndex(headers, idColumnCandidates);
  if (idIdx === -1) return undefined;
  return rowSet.find(row => String(row[idIdx]) === String(idValue));
}

export function findAllRowsByColumnValue(
  headers: string[],
  rowSet: (string | number | null)[][],
  idColumnCandidates: string[],
  idValue: string
): (string | number | null)[][] {
  const idIdx = findColumnIndex(headers, idColumnCandidates);
  if (idIdx === -1) return [];
  return rowSet.filter(row => String(row[idIdx]) === String(idValue));
}