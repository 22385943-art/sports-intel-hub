// src/Projection Engine/vegasSimulator.ts
import { clamp, mean, randBool, randUniform, sortedPercentile, weightedChoice } from "./mathUtils";
import type { IntegratedPlayerProfile } from "./advancedMetricsBuilder";

export const LEAGUE_PRIORS = { pace: 99.5, liveTurnoverStealShare: 0.58, ortg: 114.5, drtg: 114.5 };
const ALTITUDE_METERS: Record<string, number> = { DEN: 1609, UTA: 1288, PHX: 331, ATL: 320, OKC: 366 };

export interface BoxLine {
  min: number; pts: number; reb: number; ast: number; stl: number; blk: number; 
  fg3m: number; tov: number; pf: number; fga: number; fta: number;
}

export function newBoxLine(): BoxLine { 
  return { min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fg3m: 0, tov: 0, pf: 0, fga: 0, fta: 0 }; 
}

export function buildShiftSchedule(players: IntegratedPlayerProfile[]): any[] {
  const GAME_SEC = 2880;
  const intervals: any[] = [];
  
  const totalTarget = players.reduce((sum, p) => sum + p.projectedMinutes, 0);
  const scale = totalTarget > 0 ? 240 / totalTarget : 1;
  
  let remainingMins = players.map((p) => ({ id: p.playerId, mins: p.projectedMinutes * scale * 60 }));
  
  for (let sec = 0; sec < GAME_SEC; sec += 60) {
    remainingMins.sort((a, b) => b.mins - a.mins);
    const onCourt = remainingMins.slice(0, 5);
    
    onCourt.forEach((p) => {
      if (p.mins > 0) {
        intervals.push({ startSec: sec, endSec: sec + 60, playerId: p.id });
        p.mins -= 60;
      }
    });
  }
  return intervals;
}

function lineupAtTime(intervals: any[], sec: number): string[] {
  const on = intervals.filter((iv) => sec >= iv.startSec && sec < iv.endSec).map((iv) => iv.playerId);
  return Array.from(new Set(on)).slice(0, 5);
}

function simulatePossession(
  rng: () => number,
  offense: any,
  defense: any,
  onCourtOffenseIds: string[],
  onCourtDefenseIds: string[],
  box: Map<string, BoxLine>
): number {
  const onCourt = offense.players.filter((p: IntegratedPlayerProfile) => onCourtOffenseIds.includes(p.playerId));
  if (onCourt.length === 0) return 0;
  
  const actorIdx = weightedChoice(rng, onCourt.map((p: IntegratedPlayerProfile) => p.projectedUsg));
  const actor: IntegratedPlayerProfile = onCourt[actorIdx];
  const oline = box.get(actor.playerId) || newBoxLine();

  // Turnovers
  const tovProb = clamp(0.12 + (20 - actor.projectedUsg) * 0.003, 0.06, 0.22);
  if (randBool(rng, tovProb)) {
    if (randBool(rng, LEAGUE_PRIORS.liveTurnoverStealShare)) {
      const defOnCourt = defense.players.filter((p: IntegratedPlayerProfile) => onCourtDefenseIds.includes(p.playerId));
      if (defOnCourt.length > 0) {
        const stealer = defOnCourt[weightedChoice(rng, defOnCourt.map((p: IntegratedPlayerProfile) => p.stlRate))];
        const dline = box.get(stealer.playerId) || newBoxLine();
        dline.stl += 1; box.set(stealer.playerId, dline);
      }
    }
    oline.tov += 1; box.set(actor.playerId, oline);
    return 0;
  }

  // Tiros Libres
  if (randBool(rng, 0.09)) {
    const isThreeTrip = randBool(rng, 0.12);
    const nShots = isThreeTrip ? 3 : 2;
    oline.fta += nShots;
    let pts = 0;
    for (let i = 0; i < nShots; i++) if (randBool(rng, actor.ftPct)) pts += 1;
    oline.pts += pts; box.set(actor.playerId, oline);
    return pts;
  }

  // Tiros de Campo
  oline.fga += 1;
  const isThree = randBool(rng, 0.38 + actor.zoneShareBoost.atb3);
  
  // Eficiencia ajustada por el Rating Ofensivo de la Alineación activa vs Defensa Rival
  const lineupOffFactor = (offense.lineupOffRtg - LEAGUE_PRIORS.ortg) / 100;
  const lineupDefFactor = (defense.lineupDefRtg - LEAGUE_PRIORS.drtg) / 100;
  
  const baseEfg = isThree ? 0.36 : 0.52;
  const adjustedMakeProb = clamp(baseEfg + lineupOffFactor - lineupDefFactor, 0.15, 0.85);

  // Tapones
  if (randBool(rng, isThree ? 0.01 : 0.08)) {
    const defOnCourt = defense.players.filter((p: IntegratedPlayerProfile) => onCourtDefenseIds.includes(p.playerId));
    if (defOnCourt.length > 0) {
      const blocker = defOnCourt[weightedChoice(rng, defOnCourt.map((p: IntegratedPlayerProfile) => p.blkRate))];
      const dline = box.get(blocker.playerId) || newBoxLine();
      dline.blk += 1; box.set(blocker.playerId, dline);
    }
    box.set(actor.playerId, oline);
    return handleMiss(rng, offense, defense, onCourtOffenseIds, onCourtDefenseIds, box);
  }

  if (randBool(rng, adjustedMakeProb)) {
    const pts = isThree ? 3 : 2;
    oline.pts += pts; if (isThree) oline.fg3m += 1;
    box.set(actor.playerId, oline);
    
    if (randBool(rng, 0.60)) {
      const passers = onCourt.filter((p: IntegratedPlayerProfile) => p.playerId !== actor.playerId);
      if (passers.length > 0) {
        const passer = passers[weightedChoice(rng, passers.map((p: IntegratedPlayerProfile) => p.astShare))];
        const aline = box.get(passer.playerId) || newBoxLine();
        aline.ast += 1; box.set(passer.playerId, aline);
      }
    }
    return pts;
  }

  box.set(actor.playerId, oline);
  return handleMiss(rng, offense, defense, onCourtOffenseIds, onCourtDefenseIds, box);
}

function handleMiss(rng: () => number, offense: any, defense: any, onCourtOffenseIds: string[], onCourtDefenseIds: string[], box: Map<string, BoxLine>): number {
  if (randBool(rng, offense.orebPct)) {
    const offOnCourt = offense.players.filter((p: IntegratedPlayerProfile) => onCourtOffenseIds.includes(p.playerId));
    if (offOnCourt.length > 0) {
      const rebounder = offOnCourt[weightedChoice(rng, offOnCourt.map((p: IntegratedPlayerProfile) => p.rebRate * p.orebShare))];
      const rline = box.get(rebounder.playerId) || newBoxLine();
      rline.reb += 1; box.set(rebounder.playerId, rline);
    }
    return simulatePossession(rng, offense, defense, onCourtOffenseIds, onCourtDefenseIds, box);
  }
  const defOnCourt = defense.players.filter((p: IntegratedPlayerProfile) => onCourtDefenseIds.includes(p.playerId));
  if (defOnCourt.length > 0) {
    const rebounder = defOnCourt[weightedChoice(rng, defOnCourt.map((p: IntegratedPlayerProfile) => p.rebRate * (1 - p.orebShare)))];
    const rline = box.get(rebounder.playerId) || newBoxLine();
    rline.reb += 1; box.set(rebounder.playerId, rline);
  }
  return 0;
}

export function simulateOneGame(rng: () => number, home: any, away: any, totalPossessions: number) {
  const homeBox = new Map<string, BoxLine>();
  const awayBox = new Map<string, BoxLine>();
  let homeScore = 0, awayScore = 0;
  const GAME_SEC = 2880;
  const secPerPoss = GAME_SEC / (totalPossessions * 2);

  let clock = 0;
  let possIndex = 0;
  const totalPoss = totalPossessions * 2;

  while (possIndex < totalPoss && clock < GAME_SEC) {
    const isHome = possIndex % 2 === 0;
    const off = isHome ? home : away;
    const def = isHome ? away : home;

    const onOff = lineupAtTime(off.shiftSchedule, clock);
    const onDef = lineupAtTime(def.shiftSchedule, clock);

    const pts = simulatePossession(rng, off, def, onOff, onDef, isHome ? homeBox : awayBox);

    if (isHome) homeScore += pts; else awayScore += pts;

    clock += Math.max(4, secPerPoss + randUniform(rng, -4, 4));
    possIndex += 1;
  }

  const processMins = (box: Map<string, BoxLine>, schedule: any[]) => {
    schedule.forEach((iv) => {
      const l = box.get(iv.playerId) || newBoxLine();
      l.min += (iv.endSec - iv.startSec) / 60;
      box.set(iv.playerId, l);
    });
  };
  processMins(homeBox, home.shiftSchedule);
  processMins(awayBox, away.shiftSchedule);

  return { homeScore, awayScore, homeBox, awayBox };
}

export function aggregateSimulations(results: any[], homeRoster: IntegratedPlayerProfile[], awayRoster: IntegratedPlayerProfile[], totalPossessions: number) {
  const homeScores = results.map((r) => r.homeScore).sort((a, b) => a - b);
  const awayScores = results.map((r) => r.awayScore).sort((a, b) => a - b);
  const totals = results.map((r) => r.homeScore + r.awayScore).sort((a, b) => a - b);
  const homeWins = results.filter((r) => r.homeScore > r.awayScore).length;

  const buildPlayerProjections = (roster: IntegratedPlayerProfile[], boxes: Map<string, BoxLine>[]) => {
    return roster.map((p) => {
      const series = (key: keyof BoxLine) => boxes.map((b) => b.get(p.playerId)?.[key] ?? 0).sort((a, b) => a - b);
      const withStats = (key: keyof BoxLine) => {
        const s = series(key);
        return { mean: Number(mean(s).toFixed(1)), p10: Number(sortedPercentile(s, 0.1).toFixed(1)), p90: Number(sortedPercentile(s, 0.9).toFixed(1)) };
      };
      
      const pts = withStats("pts");
      const fgaMean = mean(series("fga"));
      const ftaMean = mean(series("fta"));
      const tovMean = mean(series("tov"));
      const minMean = withStats("min").mean || 1;

      const usageEvents = fgaMean + 0.44 * ftaMean + tovMean;
      const estPlayerPoss = (minMean / 48) * totalPossessions;
      const realUsgPct = estPlayerPoss > 0 ? (usageEvents / estPlayerPoss) * 100 : 0;
      
      const tsDenominator = 2 * (fgaMean + 0.44 * ftaMean);
      const realTsPct = tsDenominator > 0 ? (pts.mean / tsDenominator) * 100 : 0;

      return {
        ...p,
        min: withStats("min"),
        pts,
        reb: withStats("reb"),
        ast: withStats("ast"),
        stl: withStats("stl"),
        blk: withStats("blk"),
        fg3m: withStats("fg3m"),
        tov: withStats("tov"),
        usgPct: Number(realUsgPct.toFixed(1)),
        tsPct: Number(realTsPct.toFixed(1)),
        impactScore: Number((pts.mean * 1.0 + withStats("reb").mean * 1.2 + withStats("ast").mean * 1.5 + withStats("stl").mean * 3 + withStats("blk").mean * 2.5 - withStats("tov").mean * 2).toFixed(1)),
      };
    }).sort((a, b) => b.pts.mean - a.pts.mean);
  };

  return {
    home: { meanScore: mean(homeScores), p10Score: sortedPercentile(homeScores, 0.1), p90Score: sortedPercentile(homeScores, 0.9), players: buildPlayerProjections(homeRoster, results.map((r) => r.homeBox)) },
    away: { meanScore: mean(awayScores), p10Score: sortedPercentile(awayScores, 0.1), p90Score: sortedPercentile(awayScores, 0.9), players: buildPlayerProjections(awayRoster, results.map((r) => r.awayBox)) },
    winProbHome: (homeWins / results.length) * 100,
    total: { mean: mean(totals), p5: sortedPercentile(totals, 0.05), p95: sortedPercentile(totals, 0.95) }
  };
}