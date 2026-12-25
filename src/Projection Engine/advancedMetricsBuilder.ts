// src/Projection Engine/advancedMetricsBuilder.ts
import type { NBAPlayer, NBATeam } from "@/data/nba/mockData";
import { calculateEWMA, clamp, mean } from "./mathUtils";
import { advancedMetricsIngestor, type IndependentMetrics, type LineupSynergyData } from "./advancedMetricsIngestor";

export interface IntegratedPlayerProfile {
  playerId: string;
  name: string;
  position: string;
  imageUrl?: string;
  
  // Métricas de Impacto Cuantitativo
  wir: number;            // Weighted Impact Rating (DARKO + LEBRON + EPM + RAPM + BPM)
  wirOffense: number;
  wirDefense: number;
  
  // Tendencias Aprendidas (EWMA)
  projectedMinutes: number;
  projectedUsg: number;
  
  // Distribución Estadística
  astShare: number;
  rebRate: number;
  orebShare: number;
  stlRate: number;
  blkRate: number;
  ftPct: number;
  
  // Perfil Geométrico de Tiro
  zoneShareBoost: {
    rim: number;
    paint: number;
    midrange: number;
    corner3: number;
    atb3: number;
  };
}

/**
 * Calcula el Weighted Impact Rating (WIR).
 * Pondera de forma óptima los mejores modelos analíticos del mundo.
 */
export function computeWIR(p: NBAPlayer, ind?: IndependentMetrics): { wir: number; wirOff: number; wirDef: number } {
  const bpm = p.adv?.bpm || 0;
  const obpm = p.adv?.obpm ?? (bpm * 0.65);
  const dbpm = p.adv?.dbpm ?? (bpm * 0.35);

  // DARKO (DPM) tiene el mayor poder predictivo del mercado, seguido por EPM y LEBRON
  const darko = ind?.darkoDpm;
  const lebron = ind?.lebronOverall;
  const epm = ind?.epmOverall;
  const rapm = ind?.rapmOnCourt;

  let offSum = obpm;
  let defSum = dbpm;
  let weightsOff = 1.0;
  let weightsDef = 1.0;

  if (darko !== undefined) {
    offSum += darko * 0.65 * 2.5; // Peso DARKO
    defSum += darko * 0.35 * 2.5;
    weightsOff += 2.5;
    weightsDef += 2.5;
  }

  if (epm !== undefined) {
    offSum += epm * 0.6 * 2.0; // Peso EPM
    defSum += epm * 0.4 * 2.0;
    weightsOff += 2.0;
    weightsDef += 2.0;
  }

  if (lebron !== undefined) {
    offSum += lebron * 0.6 * 1.8; // Peso LEBRON
    defSum += lebron * 0.4 * 1.8;
    weightsOff += 1.8;
    weightsDef += 1.8;
  }

  if (rapm !== undefined) {
    offSum += rapm * 0.5 * 1.5; // Peso RAPM
    defSum += rapm * 0.5 * 1.5;
    weightsOff += 1.5;
    weightsDef += 1.5;
  }

  const wirOff = offSum / weightsOff;
  const wirDef = defSum / weightsDef;
  const wir = wirOff + wirDef;

  return { wir, wirOff, wirDef };
}

/**
 * Construye los perfiles integrados aprendiendo de los logs (EWMA) y aplicando jerarquías.
 */
export async function buildIntegratedProfiles(
  roster: NBAPlayer[],
  activeIds: string[],
  gameLogsMap: Map<string, PlayerGameLogRow[]>,
  season: string
): Promise<IntegratedPlayerProfile[]> {
  const activeRoster = roster.filter((p) => activeIds.includes(String(p.id)));
  const missingRoster = roster.filter((p) => !activeIds.includes(String(p.id)));

  // Cargar métricas independientes desde Supabase
  const indMap = await advancedMetricsIngestor.fetchIndependentMetrics(roster.map((p) => String(p.id)));

  // Extraer uso y minutos de las bajas
  let vacatedUsg = 0;
  let vacatedMin = 0;
  missingRoster.forEach((m) => {
    vacatedUsg += m.adv?.usg || 15;
    vacatedMin += m.stats?.mpg || 15;
  });

  // Exponente de Jerarquía (1.6): Las estrellas absorben la mayoría del volumen de la baja
  const activeWeights = activeRoster.map((p) => Math.pow(p.adv?.usg || 15, 1.6));
  const totalWeight = activeWeights.reduce((a, b) => a + b, 0) || 1;

  return activeRoster.map((p, idx) => {
    const pid = String(p.id);
    const logs = gameLogsMap.get(pid) || [];
    const ind = indMap.get(pid);

    // Aprendizaje por EWMA sobre logs recientes
    const recentMins = logs.map((l) => l.min);
    const recentUsg = logs.map((l) => {
      const poss = l.min * 2.1;
      return poss > 0 ? clamp(((l.fga + 0.44 * l.fta + l.tov) / poss) * 100, 5, 45) : p.adv?.usg || 15;
    });

    const learnedMin = recentMins.length > 0 ? calculateEWMA([...recentMins].reverse(), 0.25) : p.stats?.mpg || 15;
    const learnedUsg = recentUsg.length > 0 ? calculateEWMA([...recentUsg].reverse(), 0.20) : p.adv?.usg || 15;

    // Absorción de la baja
    const share = activeWeights[idx] / totalWeight;
    const projectedMinutes = clamp(learnedMin + vacatedMin * share, 5, 40);
    const projectedUsg = clamp(learnedUsg + vacatedUsg * share, 8, 42);

    const { wir, wirOff, wirDef } = computeWIR(p, ind);

    const stlRate = p.per36Stats?.spg ? (p.per36Stats.spg / 36) * 48 : 1.0;
    const blkRate = p.per36Stats?.bpg ? (p.per36Stats.bpg / 36) * 48 : 0.5;

    return {
      playerId: pid,
      name: p.name,
      position: p.position,
      imageUrl: p.imageUrl,
      wir,
      wirOffense: wirOff,
      wirDefense: wirDef,
      projectedMinutes,
      projectedUsg,
      astShare: clamp((p.adv?.astPct || 15) / 100, 0.05, 0.50),
      rebRate: p.per36Stats?.rpg || 4.0,
      orebShare: clamp((p.stats?.oreb || 1) / (p.stats?.rpg || 4), 0.1, 0.5),
      stlRate,
      blkRate,
      ftPct: clamp((p.stats?.ftPct || 75) / 100, 0.40, 0.95),
      zoneShareBoost: {
        rim: clamp(((p.percentiles?.Finishing || 50) - 50) / 120, -0.2, 0.3),
        paint: clamp(((p.percentiles?.MidRange || 50) - 50) / 150, -0.15, 0.2),
        midrange: clamp(((p.percentiles?.MidRange || 50) - 50) / 130, -0.15, 0.25),
        corner3: clamp(((p.percentiles?.ThreePA || 50) - 50) / 110, -0.2, 0.35),
        atb3: clamp(((p.percentiles?.ThreePA || 50) - 50) / 100, -0.3, 0.4),
      },
    };
  });
}