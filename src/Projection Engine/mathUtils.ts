// src/Projection Engine/mathUtils.ts

export function mean(xs: number[]): number {
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function clamp(x: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, x));
}

export function sortedPercentile(sortedAsc: number[], p: number): number {
    if (sortedAsc.length === 0) return 0;
    const idx = (sortedAsc.length - 1) * p;
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    return lo === hi ? sortedAsc[lo] : sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

export function shrinkToPrior(observed: number, n: number, prior: number, k: number): number {
    if (!isFinite(observed) || n <= 0) return prior;
    const w = n / (n + k);
    return w * observed + (1 - w) * prior;
}

/** 
 * Decaimiento Exponencial Ponderado (EWMA)
 * Da mayor peso a los datos recientes. Crucial para aprender tendencias de rotación y rachas.
 */
export function calculateEWMA(series: number[], alpha: number = 0.25): number {
    if (!series || series.length === 0) return 0;
    let ewma = series[0];
    for (let i = 1; i < series.length; i++) {
        ewma = alpha * series[i] + (1 - alpha) * ewma;
    }
    return ewma;
}

export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function randUniform(rng: () => number, lo: number, hi: number): number { 
    return lo + rng() * (hi - lo); 
}

export function randBool(rng: () => number, p: number): boolean { 
    return rng() < p; 
}

export function weightedChoice(rng: () => number, weights: number[]): number {
    const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
    if (total <= 0) return Math.floor(rng() * weights.length);
    let r = rng() * total;
    for (let i = 0; i < weights.length; i++) {
        r -= Math.max(0, weights[i]);
        if (r <= 0) return i;
    }
    return weights.length - 1;
}