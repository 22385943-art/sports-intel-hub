/**
 * Sorteo del draft «3-2-1». Lo aprobaron los propietarios el 28 de mayo de 2026 para los drafts de 2027, 2028 y 2029:
 *  - 16 equipos y 37 bolas. Los 16 primeros puestos se deciden por sorteo.
 *  - Fuera del play-in: 3 bolas. Los tres peores de la liga, solo 2, aunque no pueden elegir más tarde del puesto 12.
 *  - Puestos 9 y 10 de cada conferencia: 2 bolas. Quien pierde el partido entre el 7 y el 8: 1 bola.
 *  - Una franquicia no puede elegir primera dos años seguidos, ni entre las cinco primeras tres años seguidos. Cuenta la dueña original
 *    de la elección: si sale una bola suya, baja al primer puesto permitido.
 * Fuente: https://www.hoopsrumors.com/2026/05/nbas-board-of-governors-approves-3-2-1-lottery-reform-plan.html
 */
export const LOTTERY_DRAFTS = { first: 2027, last: 2029 };

interface Limits { noFirst: string[]; noTopFive: string[] }
/** Franquicias con límites en cada sorteo, por lo que eligieron en los dos drafts anteriores. Hay que añadir una línea cada verano. */
const LIMITS: Record<number, Limits> = {
  2027: { noFirst: ["WAS"], noTopFive: ["UTA"] }, // Washington eligió 1.º en 2026; Utah, 5.º en 2025 y 2.º en 2026
};
export const lotteryLimits = (draft: number): Limits | null => LIMITS[draft] ?? null;

export interface LotteryRow { abbreviation: string; conference: string; rank: number; wins: number; losses: number; winPct: number; ppg: number; oppPpg: number }
export type LotteryKind = "relegated" | "out" | "play-in" | "loser";
/** Un participante. El que pierda el partido entre el 7 y el 8 aún no se conoce: lleva los dos equipos. */
export interface LotteryEntry<T extends LotteryRow = LotteryRow> { teams: T[]; kind: LotteryKind; balls: number; /** Probabilidad (0-1) de elegir primero y entre los cinco primeros. */ first: number; topFive: number; best: number; worst: number }

const BALLS: Record<LotteryKind, number> = { relegated: 2, out: 3, "play-in": 2, loser: 1 };

/** Probabilidad exacta de estar entre los `k` primeros en salir, para un equipo con cada número de bolas. Las bolas de quien ya ha salido no cuentan. */
function drawnWithin(balls: number[], k: number): (own: number) => number {
  const kinds = [...new Set(balls)], teams = kinds.map((w) => balls.filter((b) => b === w).length);
  let states = new Map<string, number>([[kinds.map(() => 0).join(), 1]]); // cuántos han salido de cada tipo → probabilidad
  for (let i = 0; i < Math.min(k, balls.length); i++) {
    const next = new Map<string, number>();
    for (const [key, p] of states) {
      const out = key.split(",").map(Number), left = kinds.reduce((sum, w, j) => sum + w * (teams[j] - out[j]), 0);
      kinds.forEach((w, j) => {
        const chance = (w * (teams[j] - out[j])) / left;
        if (!chance) return;
        const to = out.map((n, m) => n + Number(m === j)).join();
        next.set(to, (next.get(to) ?? 0) + p * chance);
      });
    }
    states = next;
  }
  return (own) => { const j = kinds.indexOf(own); let sum = 0; for (const [key, p] of states) sum += p * Number(key.split(",")[j]); return sum / teams[j]; };
}

/** Los 16 participantes si la temporada acabara hoy, de peor a mejor balance dentro de cada grupo, con sus probabilidades. */
export function lotteryField<T extends LotteryRow>(rows: T[], draft: number): LotteryEntry<T>[] {
  const worstFirst = (a: T, b: T) => a.winPct - b.winPct || a.ppg - a.oppPpg - (b.ppg - b.oppPpg), out = rows.filter((r) => r.rank > 10).sort(worstFirst), seed = (conference: string, n: number) => rows.find((r) => r.conference === conference && r.rank === n)!;
  const field: { teams: T[]; kind: LotteryKind }[] = [
    ...out.map((t, i) => ({ teams: [t], kind: (i < 3 ? "relegated" : "out") as LotteryKind })),
    ...rows.filter((r) => r.rank === 9 || r.rank === 10).sort(worstFirst).map((t) => ({ teams: [t], kind: "play-in" as LotteryKind })),
    ...["East", "West"].map((c) => ({ teams: [seed(c, 7), seed(c, 8)], kind: "loser" as LotteryKind })),
  ];
  const limits = LIMITS[draft] ?? { noFirst: [], noTopFive: [] }, single = (e: { teams: T[] }, list: string[]) => e.teams.length === 1 && list.includes(e.teams[0].abbreviation);
  const noTopFive = (e: { teams: T[] }) => single(e, limits.noTopFive), noFirst = (e: { teams: T[] }) => noTopFive(e) || single(e, limits.noFirst);
  // Quien no puede elegir tan arriba baja hasta su primer puesto permitido: para los demás, es como si su bola no hubiera salido.
  const ballsForFirst = field.filter((e) => !noFirst(e)).reduce((sum, e) => sum + BALLS[e.kind], 0), topFive = drawnWithin(field.filter((e) => !noTopFive(e)).map((e) => BALLS[e.kind]), 5);
  return field.map((e) => ({ ...e, balls: BALLS[e.kind], first: noFirst(e) ? 0 : BALLS[e.kind] / ballsForFirst, topFive: noTopFive(e) ? 0 : topFive(BALLS[e.kind]), best: noTopFive(e) ? 6 : noFirst(e) ? 2 : 1, worst: e.kind === "relegated" ? 12 : 16 }));
}
