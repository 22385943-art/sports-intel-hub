// src/pages/GamePreview.tsx

import { useState, useEffect, useRef } from "react";
import { useParams, useLocation, Link, Navigate } from "react-router-dom";
import { nbaService } from "@/services/sports/nbaService";
import { Loader2, ChevronLeft, Target, Shield, Activity, TrendingUp, Zap, MapPin, Stethoscope, Calculator, Dice5, EyeOff, Waves } from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import type { NBAPlayer, NBATeam } from "@/data/nba/mockData";
import { gamePaceAndContextIngestor, MissingPlayerAdjustment } from "@/Projection Engine/Breakdown Ingestors/gamePaceAndContextIngestor";

// 🔥 NUEVAS IMPORTACIONES DEL MOTOR DE CLAUDE 🔥
import { projectRotation } from "@/Projection Engine/Projection Calculations/RotationOrchestrator";
import { projectPoints } from "@/Projection Engine/Projection Calculations/PointsProjectionCalculator";

// ============================================================================
// PIPELINE DE CÁLCULO PRINCIPAL
// ============================================================================

function runQuantScoringCalculation(
  homeTeam: any, awayTeam: any, homeRosterFull: NBAPlayer[], awayRosterFull: NBAPlayer[],
  inactiveIds: string[], baseGameContext: any, 
  rawJsonData: any // Recibimos el Data Lake crudo para inyectarlo a Claude
) {
  let gameContext = JSON.parse(JSON.stringify(baseGameContext));

  const formatMissing = (roster: NBAPlayer[]): MissingPlayerAdjustment[] => {
    return roster.filter(p => inactiveIds.includes(String(p.id))).map(p => ({
      playerId: String(p.id),
      playerName: p.name,
      seasonMinutes: p.stats?.mpg || 25,
      onOffNetRtgDelta: (p.adv?.obpm || 0) + (p.adv?.dbpm || 0),
      onOffOffRtgDelta: p.adv?.obpm || 0, 
      onOffDefRtgDelta: p.adv?.dbpm || 0, 
      onOffPaceDelta: 0.5
    }));
  };

  const homeMissing = formatMissing(homeRosterFull);
  const awayMissing = formatMissing(awayRosterFull);
  const homeMissingIds = homeMissing.map(m => m.playerId);
  const awayMissingIds = awayMissing.map(m => m.playerId);

  if (gameContext) {
    gameContext = gamePaceAndContextIngestor.applyRosterAdjustments(gameContext, homeMissing, awayMissing);
  }

  const {
      leaguePlayers,
      leagueSynergy,
      dailyMatchups,
      wowyMaster,
      dailyBoxscores,
      rotationStatus
  } = rawJsonData;

  const processRoster = (rosterFull: NBAPlayer[], isHome: boolean) => {
    // 🔥 CORRECCIÓN NUCLEAR: Búsqueda robusta del ID del equipo en el Data Lake 🔥
    const rawTeamId = isHome ? String(homeTeam.id) : String(awayTeam.id);
    const rawOpponentTeamId = isHome ? String(awayTeam.id) : String(homeTeam.id);
    const missingIds = isHome ? homeMissingIds : awayMissingIds;
    
    // Buscamos la clave exacta en el objeto dailyBoxscores (evita fallos de tipado o ceros invisibles)
    let teamBoxscores = [];
    if (dailyBoxscores) {
        const exactKey = Object.keys(dailyBoxscores).find(k => String(k) === rawTeamId);
        if (exactKey) teamBoxscores = dailyBoxscores[exactKey];
    }

    // Buscamos la clave exacta en h2h_defense
    let h2hDef = null;
    if (dailyMatchups && dailyMatchups.h2h_defense) {
        const exactOppKey = Object.keys(dailyMatchups.h2h_defense).find(k => String(k) === rawOpponentTeamId);
        if (exactOppKey) h2hDef = dailyMatchups.h2h_defense[exactOppKey];
    }
    
    // 🔥 1. EL ORQUESTADOR CALCULA LOS MINUTOS EXACTOS 🔥
    const orchestratedMinutes = projectRotation(
        teamBoxscores,
        rotationStatus || {},
        { teamId: rawTeamId, opponentTeamId: rawOpponentTeamId, missingPlayerIds: missingIds, regulationMinutes: 240 }
    );

    // 🔥 2. EL CALCULADOR DE PUNTOS INYECTA WOWY, MATCHUP Y TS% ELASTICO 🔥
    const projectedStats = projectPoints(
        orchestratedMinutes,
        teamBoxscores,
        { teamId: rawTeamId, opponentTeamId: rawOpponentTeamId, missingPlayerIds: missingIds, regulationMinutes: 240 },
        {
            advancedStats: leaguePlayers?.advanced || null,
            baseStats: leaguePlayers?.base || null,
            paintTouches: leaguePlayers?.paintTouches || null,
            synergy: leagueSynergy || {},
            defRim: leaguePlayers?.defRim || null,
            defMid: leaguePlayers?.defMid || null,
            h2hDefense: h2hDef,
            wowyMaster: wowyMaster || [],
            leagueAvgFgPct: 46.5, 
            projectedTeamPlays: (gameContext?.adjustedDynamics?.projectedGamePace || 100) * 1.05 
        }
    );

    // Creamos mapas para cruzarlo fácil con el Front-End
    const projMap = new Map<string, any>();
    projectedStats.forEach(p => projMap.set(String(p.personId), p));

    let totalTeamPts = 0;

    let processedPlayers = rosterFull
        .filter(p => !inactiveIds.includes(String(p.id)))
        .map(p => {
            const pid = String(p.id);
            const proj = projMap.get(pid);
            
            const finalProjectedMinutes = proj?.minutes || 0;
            let baseUsg = proj?.projectedUsgPct ? proj.projectedUsgPct / 100 : 0; // Front end espera 0.x
            let finalPts = proj?.projectedPoints || 0;

            totalTeamPts += finalPts;

            return {
                playerId: pid,
                name: p.name,
                position: p.position || "N/A",
                min: { mean: finalProjectedMinutes },
                pts: { mean: finalPts, p10: finalPts * 0.8, p90: finalPts * 1.2 },
                reb: { mean: 0 }, ast: { mean: 0 }, stl: { mean: 0 }, blk: { mean: 0 }, tov: { mean: proj?.projectedTurnovers || 0 }, fg3m: { mean: 0 },
                usgPct: finalProjectedMinutes > 0 ? baseUsg : 0, 
                tsPct: finalProjectedMinutes > 0 ? (proj?.projectedTsPct ? proj.projectedTsPct / 100 : 0) : 0, // Front end espera 0.x
                wir: (p.adv?.obpm || 0) + (p.adv?.dbpm || 0)
            };
        })
        .filter(p => p.min.mean > 0) 
        .sort((a, b) => b.pts.mean - a.pts.mean);

    return { players: processedPlayers, totalPts: totalTeamPts };
  };

  const homeData = processRoster(homeRosterFull, true);
  const awayData = processRoster(awayRosterFull, false);

  const spread = awayData.totalPts - homeData.totalPts;
  const total = homeData.totalPts + awayData.totalPts;
  const winProbHome = spread < 0 ? 50 + (Math.abs(spread) * 2.5) : 50 - (spread * 2.5);

  return {
    winProbHome: Math.min(95, Math.max(5, winProbHome)),
    winProbAway: Math.min(95, Math.max(5, 100 - winProbHome)),
    homeScore: { mean: homeData.totalPts, p10: homeData.totalPts * 0.9, p90: homeData.totalPts * 1.1 },
    awayScore: { mean: awayData.totalPts, p10: awayData.totalPts * 0.9, p90: awayData.totalPts * 1.1 },
    total: { mean: total },
    possessionsEstimate: gameContext?.adjustedDynamics?.projectedGamePace || 100,
    simulations: 1,
    homePlayers: homeData.players,
    awayPlayers: awayData.players,
    spread: spread > 0 ? `+${spread.toFixed(1)}` : spread.toFixed(1),
  };
}

const CompareBar = ({ label, v1, v2, icon: Icon, inverse = false }: any) => {
  const total = v1 + v2 || 1;
  const p1Pct = (v1 / total) * 100;
  const p2Pct = (v2 / total) * 100;
  let p1Wins = v1 > v2;
  if (inverse) p1Wins = v1 < v2;
  return (
    <div className="flex flex-col gap-2 mb-5">
      <div className="flex justify-between items-end px-1">
        <motion.span initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }} className={`text-xl font-mono font-black tracking-tighter ${p1Wins ? 'text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.5)]' : 'text-muted-foreground/30'}`}>
          {v1?.toFixed(1) || "0.0"}
        </motion.span>
        <span className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-500 flex items-center gap-1.5 bg-white/5 px-3 py-1 rounded-full border border-white/5">
          <Icon className="w-3 h-3" /> {label}
        </span>
        <motion.span initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }} className={`text-xl font-mono font-black tracking-tighter ${!p1Wins && v1 !== v2 ? 'text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.5)]' : 'text-muted-foreground/30'}`}>
          {v2?.toFixed(1) || "0.0"}
        </motion.span>
      </div>
      <div className="h-2 w-full bg-black/40 rounded-full flex border border-white/5 overflow-hidden">
        <motion.div initial={{ width: 0 }} animate={{ width: `${p1Pct}%` }} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.2 }} className="h-full rounded-l-full" style={{ background: p1Wins ? 'linear-gradient(90deg, rgba(34,211,238,0.08), rgba(34,211,238,0.7))' : 'linear-gradient(90deg, rgba(100,116,139,0.05), rgba(100,116,139,0.15))', boxShadow: p1Wins ? '0 0 25px rgba(34,211,238,0.3), inset 0 1px 1px rgba(255,255,255,0.15)' : 'none' }} />
        <motion.div initial={{ width: 0 }} animate={{ width: `${p2Pct}%` }} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.2 }} className="h-full rounded-r-full" style={{ background: !p1Wins && v1 !== v2 ? 'linear-gradient(-90deg, rgba(244,63,94,0.08), rgba(244,63,94,0.7))' : 'linear-gradient(-90deg, rgba(100,116,139,0.05), rgba(100,116,139,0.15))', boxShadow: !p1Wins && v1 !== v2 ? '0 0 25px rgba(244,63,94,0.3), inset 0 1px 1px rgba(255,255,255,0.15)' : 'none' }} />
      </div>
    </div>
  );
};

export default function GamePreview() {
  const { id } = useParams();
  const location = useLocation();

  const fallbackGame = {
    gameId: "offseason_test_okc_sas", home: "OKC", homeId: "1610612760", away: "SAS", awayId: "1610612759", 
    quarter: "QUANTUM ARENA SIMULATION", arena: "Paycom Center", city: "Oklahoma City", status: "upcoming",
  };
  const game = location.state?.game || fallbackGame;
  const season = "2026-27";

  const [awayTeam, setAwayTeam] = useState(null);
  const [homeTeam, setHomeTeam] = useState(null);
  const [leaders, setLeaders] = useState(null);
  const [awayRoster, setAwayRoster] = useState<NBAPlayer[]>([]);
  const [homeRoster, setHomeRoster] = useState<NBAPlayer[]>([]);
  const [inactiveIds, setInactiveIds] = useState<string[]>([]);
  const [engineOutput, setEngineOutput] = useState(null);
  const [activeTab, setActiveTab] = useState<"away" | "home">("away");
  
  const [isIngestingData, setIsIngestingData] = useState(true);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isCacheReady, setIsCacheReady] = useState(false); 

  const quantCache = useRef<{ gameContext: any, rawJsonData: any } | null>(null);

  useEffect(() => {
    if (!game) return;
    window.scrollTo(0, 0);

    const loadAndIngest = async () => {
      try {
        setIsIngestingData(true);
        setIsCacheReady(false);
        
        const [teams, players] = await Promise.all([
          nbaService.fetchAllOfficialTeams(season),
          nbaService.fetchAllOfficialPlayers(season),
        ]);

        const away = teams.find((t) => String(t.id) === String(game.awayId) || t.abbreviation === game.away) || null;
        const home = teams.find((t) => String(t.id) === String(game.homeId) || t.abbreviation === game.home) || null;

        const aRoster = players.filter((p) => p.teamId === away?.abbreviation || String(p.teamId) === String(away?.id)).sort((a, b) => (b.stats?.mpg || 0) - (a.stats?.mpg || 0));
        const hRoster = players.filter((p) => p.teamId === home?.abbreviation || String(p.teamId) === String(home?.id)).sort((a, b) => (b.stats?.mpg || 0) - (a.stats?.mpg || 0));

        const getLeader = (roster: NBAPlayer[], stat: string) => [...roster].sort((a, b) => ((b.stats as any)?.[stat] || 0) - ((a.stats as any)?.[stat] || 0))[0] || null;

        setLeaders({
          away: { pts: getLeader(aRoster, "ppg"), reb: getLeader(aRoster, "rpg"), ast: getLeader(aRoster, "apg"), stl: getLeader(aRoster, "spg"), blk: getLeader(aRoster, "bpg") },
          home: { pts: getLeader(hRoster, "ppg"), reb: getLeader(hRoster, "rpg"), ast: getLeader(hRoster, "apg"), stl: getLeader(hRoster, "spg"), blk: getLeader(hRoster, "bpg") },
        });

        setAwayTeam(away); 
        setHomeTeam(home);
        setAwayRoster(aRoster); 
        setHomeRoster(hRoster);
        
        if (away && home) {
            // 🔥 CARGA DEL DATA LAKE COMPLETO 🔥
            const loadJson = async (filename: string) => {
                const res = await fetch(`/quant_data/${filename}`);
                if (!res.ok) return null;
                return res.json();
            };

            const [
                leaguePlayers, leagueSynergy, dailyMatchups, 
                wowyMaster, dailyBoxscores, rotationStatus
            ] = await Promise.all([
                loadJson('league_players.json'),
                loadJson('league_synergy.json'),
                loadJson('daily_matchups.json'),
                loadJson(`wowy_master_${season}.json`),
                loadJson('daily_boxscores.json'),
                loadJson('rotation_status.json')
            ]);

            const context = await gamePaceAndContextIngestor.buildBaseGameContext(String(home.id), String(away.id), season, true);
            
            quantCache.current = { 
                gameContext: context, 
                rawJsonData: { leaguePlayers, leagueSynergy, dailyMatchups, wowyMaster, dailyBoxscores, rotationStatus }
            };
            setIsCacheReady(true); 
        }

        setIsIngestingData(false);
      } catch (err) {
        console.error("Error en LoadAndIngest:", err);
        setIsIngestingData(false);
      }
    };

    loadAndIngest();
  }, [game?.gameId, season]);

  useEffect(() => {
    if (!isCacheReady || !homeTeam || !awayTeam || homeRoster.length === 0 || awayRoster.length === 0 || !quantCache.current) return;
    
    setIsCalculating(true);

    try {
        const output = runQuantScoringCalculation(
            homeTeam, awayTeam, homeRoster, awayRoster, inactiveIds, 
            quantCache.current.gameContext, 
            quantCache.current.rawJsonData
        );
        setEngineOutput(output);
    } catch (e) {
        console.error("🔥 Error Matemático en runQuantScoringCalculation:", e);
    } finally {
        setIsCalculating(false);
    }

  }, [homeTeam, awayTeam, homeRoster, awayRoster, inactiveIds, isCacheReady]);

  const togglePlayerStatus = (playerId: string) => {
    setInactiveIds((prev) => (prev.includes(playerId) ? prev.filter((pid) => pid !== playerId) : [...prev, playerId]));
  };

  if (isIngestingData) return (
    <div className="min-h-screen bg-[#0a0f18] flex flex-col items-center justify-center">
      <Loader2 className="w-12 h-12 text-cyan-500 animate-spin mb-4" />
      <p className="text-cyan-500 font-mono text-sm tracking-widest uppercase">Building Quant Scoring Pipeline (~1s)...</p>
    </div>
  );

  if (!game) return <Navigate to="/nba/games" />;

  const arenaDisplay = game.arena !== "TBD" ? game.arena : `${homeTeam?.name || "Home"} Arena`;
  const homeWinProb = engineOutput?.winProbHome ?? 50;
  const awayWinProb = engineOutput?.winProbAway ?? 50;

  const renderLeaderRow = (title: string, statKey: string, awayL: any, homeL: any) => (
    <div className="flex items-center justify-between py-3 border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition-colors rounded-lg px-2">
      <Link to={`/nba/players/${awayL?.id}`} className="flex items-center gap-3 w-[40%] group/link">
        <Avatar className="w-8 h-8 border border-white/10 group-hover/link:border-cyan-500/50 transition-colors">
          <AvatarImage src={awayL?.imageUrl} />
          <AvatarFallback className="bg-slate-800 text-[10px]">{awayL?.name?.substring(0, 2)}</AvatarFallback>
        </Avatar>
        <div>
          <p className="text-xs font-bold text-white truncate max-w-[100px]">{awayL?.name || "Unknown"}</p>
          <p className="text-[10px] text-cyan-400 font-mono">{awayL?.stats?.[statKey]?.toFixed(1) || "0.0"} AVG</p>
        </div>
      </Link>
      <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-500 w-[20%] text-center">{title}</span>
      <Link to={`/nba/players/${homeL?.id}`} className="flex items-center justify-end gap-3 w-[40%] text-right group/link">
        <div>
          <p className="text-xs font-bold text-white truncate max-w-[100px]">{homeL?.name || "Unknown"}</p>
          <p className="text-[10px] text-rose-400 font-mono">{homeL?.stats?.[statKey]?.toFixed(1) || "0.0"} AVG</p>
        </div>
        <Avatar className="w-8 h-8 border border-white/10 group-hover/link:border-rose-500/50 transition-colors">
          <AvatarImage src={homeL?.imageUrl} />
          <AvatarFallback className="bg-slate-800 text-[10px]">{homeL?.name?.substring(0, 2)}</AvatarFallback>
        </Avatar>
      </Link>
    </div>
  );

  const renderRosterToggle = (roster: NBAPlayer[], accent: "cyan" | "rose") => (
    <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
      {roster.slice(0, 12).map((p) => {
        const pid = String(p.id);
        const isOut = inactiveIds.includes(pid);
        const pii = p.adv?.obpm ? p.adv.obpm + (p.adv?.dbpm || 0) : (p.adv?.bpm || 0);
        const ring = accent === "cyan" ? "hover:border-cyan-500/50 hover:bg-cyan-500/10" : "hover:border-rose-500/50 hover:bg-rose-500/10";
        return (
          <button
            key={pid}
            onClick={() => togglePlayerStatus(pid)}
            className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all duration-300 relative overflow-hidden
              ${isOut ? 'bg-rose-950/20 border-rose-500/30 opacity-60 grayscale' : `bg-white/5 border-white/10 ${ring}`}`}
          >
            {isOut && <div className="absolute inset-0 bg-rose-500/10 backdrop-blur-[1px] z-20 flex items-center justify-center"><EyeOff className="w-6 h-6 text-rose-500/50" /></div>}
            <Avatar className="w-10 h-10 mb-2 border border-white/10 shadow-lg relative z-10">
              <AvatarImage src={p.imageUrl} />
              <AvatarFallback className="bg-slate-800 text-xs">{p.name.substring(0, 2)}</AvatarFallback>
            </Avatar>
            <span className={`text-[9px] font-black uppercase text-center leading-tight truncate w-full relative z-10 ${isOut ? 'text-rose-400' : 'text-slate-300'}`}>
              {p.name.split(" ").pop()}
            </span>
            <span className={`text-[8px] font-mono font-black mt-1 ${pii > 4 ? 'text-amber-400' : (pii > 1 ? (accent === 'cyan' ? 'text-cyan-400' : 'text-rose-400') : 'text-slate-500')}`}>
              {pii > 0 ? `+${pii.toFixed(1)}` : pii.toFixed(1)}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="space-y-8 pb-16 max-w-6xl mx-auto px-4">
      
      <Link to="/nba/games" className="inline-flex items-center text-xs font-bold text-slate-400 hover:text-white transition-colors mt-8">
        <ChevronLeft className="w-4 h-4 mr-1" /> Back to Schedule
      </Link>

      <div className="relative bg-white/[0.02] backdrop-blur-2xl rounded-[2.5rem] border border-white/[0.05] p-8 md:p-12 shadow-2xl overflow-hidden flex flex-col items-center mt-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.04)]">
        <div className="absolute -left-32 -top-32 w-[400px] h-[400px] bg-cyan-500/[0.05] rounded-full blur-[180px] pointer-events-none" />
        <div className="absolute -right-32 -top-32 w-[400px] h-[400px] bg-rose-500/[0.05] rounded-full blur-[180px] pointer-events-none" />
        <div className="absolute inset-0 flex items-center justify-center opacity-[0.015] pointer-events-none">
          <Dice5 className="w-[800px] h-[800px]" />
        </div>

        <div className="flex items-center gap-2 px-6 py-2 rounded-full text-[9px] font-extrabold uppercase tracking-[0.3em] mb-10 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 relative z-10 backdrop-blur-sm font-mono shadow-[inset_0_1px_1px_rgba(255,255,255,0.04)]">
          <Calculator className="w-3.5 h-3.5" /> Deterministic Quant Pipeline Active
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between w-full max-w-5xl relative z-10 gap-8 md:gap-0">
          <div className="flex flex-col items-center text-center gap-4 flex-1">
            <img src={`https://cdn.nba.com/logos/nba/${game.awayId}/global/L/logo.svg`} alt={game.away} className="w-24 h-24 object-contain drop-shadow-[0_0_40px_rgba(34,211,238,0.15)]" />
            <div>
              <h2 className="text-2xl md:text-3xl font-black tracking-tighter text-foreground">{game.away}</h2>
              <div className="flex items-center gap-3 mt-1">
                <p className="text-xs font-mono font-bold text-slate-500">{awayTeam?.wins}W — {awayTeam?.losses}L</p>
                <Badge className="bg-cyan-500/10 text-cyan-400 border-none font-mono text-[10px] uppercase">{awayWinProb.toFixed(1)}% Win</Badge>
              </div>
            </div>
            {isCalculating || !engineOutput ? (
              <Loader2 className="w-12 h-12 animate-spin text-cyan-500/30 mt-2" />
            ) : (
              <div className="flex flex-col items-center">
                <span className="text-6xl md:text-7xl font-mono font-black tracking-tighter text-cyan-400 drop-shadow-[0_0_30px_rgba(34,211,238,0.5)]">
                  {Math.round(engineOutput.awayScore.mean)}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-500 mt-1">Quant Range {Math.round(engineOutput.awayScore.p10)}–{Math.round(engineOutput.awayScore.p90)}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center justify-center shrink-0 px-4 md:px-8 border-y md:border-y-0 md:border-x border-white/5 py-6 md:py-0 w-full md:w-auto">
            <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.25em] mb-4">Model Confidence</p>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-center">
              <div>
                <span className="block text-[9px] uppercase tracking-widest text-slate-600 mb-1">Spread Proj</span>
                <span className="font-mono font-black text-white text-xl">{engineOutput ? engineOutput.spread : "—"}</span>
              </div>
              <div>
                <span className="block text-[9px] uppercase tracking-widest text-slate-600 mb-1">Total Proj</span>
                <span className="font-mono font-black text-amber-400 text-xl">{engineOutput ? Math.round(engineOutput.total.mean) : "—"}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center text-center gap-4 flex-1">
            <img src={`https://cdn.nba.com/logos/nba/${game.homeId}/global/L/logo.svg`} alt={game.home} className="w-24 h-24 object-contain drop-shadow-[0_0_40px_rgba(244,63,94,0.15)]" />
            <div>
              <h2 className="text-2xl md:text-3xl font-black tracking-tighter text-foreground">{game.home}</h2>
              <div className="flex items-center gap-3 mt-1">
                <Badge className="bg-rose-500/10 text-rose-400 border-none font-mono text-[10px] uppercase">{homeWinProb.toFixed(1)}% Win</Badge>
                <p className="text-xs font-mono font-bold text-slate-500">{homeTeam?.wins}W — {homeTeam?.losses}L</p>
              </div>
            </div>
            {isCalculating || !engineOutput ? (
              <Loader2 className="w-12 h-12 animate-spin text-rose-500/30 mt-2" />
            ) : (
              <div className="flex flex-col items-center">
                <span className="text-6xl md:text-7xl font-mono font-black tracking-tighter text-rose-400 drop-shadow-[0_0_30px_rgba(244,63,94,0.5)]">
                  {Math.round(engineOutput.homeScore.mean)}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-500 mt-1">Quant Range {Math.round(engineOutput.homeScore.p10)}–{Math.round(engineOutput.homeScore.p90)}</span>
              </div>
            )}
          </div>
        </div>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-10 text-center relative z-10 w-full pt-6 border-t border-white/5 flex flex-wrap items-center justify-center gap-6">
          <p className="text-xs font-bold text-foreground/70 flex items-center justify-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" /> {arenaDisplay}
          </p>
          <p className="text-xs font-bold text-foreground/70 flex items-center justify-center gap-2">
            <Zap className="w-3.5 h-3.5 text-amber-400" /> Proj. Pace: <span className="font-mono text-white">{engineOutput?.possessionsEstimate ?? "—"}</span>
          </p>
          <p className="text-xs font-bold text-foreground/70 flex items-center justify-center gap-2">
            <Waves className="w-3.5 h-3.5 text-indigo-400" /> Model Pipeline: <span className="font-mono text-white">EWMA + USG% Curve + Matchup + Pace</span>
          </p>
        </motion.div>
      </div>

      {/* 2. INJURY & ROSTER LIVE LAB */}
      <div className="bg-[#0a0f18] border border-indigo-500/20 rounded-[2.5rem] p-8 shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 to-rose-500 opacity-50" />
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
          <div>
            <h3 className="text-xl font-black uppercase tracking-widest text-white flex items-center gap-3">
              <Stethoscope className="w-6 h-6 text-indigo-400" /> Roster Live Lab
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-2">
              Haz click en un jugador para forzar su baja (OUT). El cálculo matemático es ahora instantáneo en caché.
            </p>
          </div>
          <Badge className="bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 px-4 py-2 font-mono">{inactiveIds.length} Forced Out</Badge>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-cyan-400 mb-4 border-b border-cyan-500/20 pb-2 flex justify-between">
              <span>{awayTeam?.name} Rotation</span><span>Impact</span>
            </div>
            {renderRosterToggle(awayRoster, "cyan")}
          </div>
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-rose-400 mb-4 border-b border-rose-500/20 pb-2 flex justify-between">
              <span>{homeTeam?.name} Rotation</span><span>Impact</span>
            </div>
            {renderRosterToggle(homeRoster, "rose")}
          </div>
        </div>
      </div>

      {/* 3. PROJECTED BOX SCORE TABLE */}
      <div className="bg-[#111] border border-white/5 rounded-[2rem] shadow-2xl overflow-hidden relative">
        {(isCalculating || !engineOutput) && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
            <Loader2 className="w-12 h-12 text-cyan-500 animate-spin" />
          </div>
        )}
        <div className="flex bg-black/50 border-b border-white/5 p-2 gap-2">
          <button onClick={() => setActiveTab("away")} className={`flex-1 py-4 rounded-xl text-xs font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-3 ${activeTab === 'away' ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20' : 'text-slate-500 hover:bg-white/5 border border-transparent'}`}>
            <img src={`https://cdn.nba.com/logos/nba/${game.awayId}/global/L/logo.svg`} className="w-6 h-6 object-contain" /> {game.away} Projected Box
          </button>
          <button onClick={() => setActiveTab("home")} className={`flex-1 py-4 rounded-xl text-xs font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-3 ${activeTab === 'home' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'text-slate-500 hover:bg-white/5 border border-transparent'}`}>
            <img src={`https://cdn.nba.com/logos/nba/${game.homeId}/global/L/logo.svg`} className="w-6 h-6 object-contain" /> {game.home} Projected Box
          </button>
        </div>
        <div className="overflow-x-auto scrollbar-none">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-[#0a0f18] text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-white/10">
                <th className="p-4 w-48 sticky left-0 bg-[#0a0f18] z-10 border-r border-white/5">Player</th>
                <th className="p-4 text-center">Proj MIN</th>
                <th className="p-4 text-center text-white bg-white/[0.02]">PROJ PTS</th>
                <th className="p-4 text-center text-white">REB</th>
                <th className="p-4 text-center text-white">AST</th>
                <th className="p-4 text-center text-emerald-400">3PM</th>
                <th className="p-4 text-center">STL</th>
                <th className="p-4 text-center">BLK</th>
                <th className="p-4 text-center text-rose-400">TOV</th>
                <th className="p-4 text-center text-amber-400">Proj USG%</th>
                <th className="p-4 text-center text-purple-400">Proj TS%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {(activeTab === "away" ? engineOutput?.awayPlayers : engineOutput?.homePlayers)?.map((p: any) => (
                <tr key={p.playerId} className="hover:bg-white/[0.02] transition-colors font-mono font-bold text-xs group">
                  <td className="p-4 font-sans flex items-center gap-3 sticky left-0 bg-[#111] group-hover:bg-[#161a22] border-r border-white/5 z-10">
                    <span className="truncate w-32 font-black text-white/90 text-sm">{p.name}</span>
                    <span className="text-[9px] font-black text-slate-600 bg-white/5 px-2 py-0.5 rounded-full">{p.position}</span>
                  </td>
                  <td className="p-4 text-center text-slate-400">{p.min?.mean?.toFixed(1) || "0.0"}</td>
                  <td className="p-4 text-center bg-white/[0.01]">
                    <div className="text-white text-base font-black">{p.pts?.mean?.toFixed(1) || "0.0"}</div>
                  </td>
                  <td className="p-4 text-center text-slate-600">—</td>
                  <td className="p-4 text-center text-slate-600">—</td>
                  <td className="p-4 text-center text-slate-600">—</td>
                  <td className="p-4 text-center text-slate-600">—</td>
                  <td className="p-4 text-center text-slate-600">—</td>
                  <td className="p-4 text-center text-slate-600">{p.tov?.mean > 0 ? p.tov.mean.toFixed(1) : "—"}</td>
                  <td className="p-4 text-center text-amber-400/80">{p.usgPct > 0 ? `${(p.usgPct * 100).toFixed(1)}%` : "—"}</td>
                  <td className="p-4 text-center text-purple-400/80">{p.tsPct > 0 ? `${(p.tsPct * 100).toFixed(1)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-8">
        <div className="bg-white/[0.02] backdrop-blur-2xl rounded-[2rem] border border-white/[0.05] p-8 shadow-2xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.04)]">
          <h3 className="text-[10px] font-extrabold uppercase tracking-[0.3em] text-muted-foreground mb-6 text-center">Real Season Leaders</h3>
          <div className="flex justify-between items-center mb-4 px-3">
            <img src={`https://cdn.nba.com/logos/nba/${game.awayId}/global/L/logo.svg`} className="h-5 w-5 opacity-20" />
            <img src={`https://cdn.nba.com/logos/nba/${game.homeId}/global/L/logo.svg`} className="h-5 w-5 opacity-20" />
          </div>
          <div className="flex flex-col">
            {renderLeaderRow("Points", "ppg", leaders?.away?.pts, leaders?.home?.pts)}
            {renderLeaderRow("Rebounds", "rpg", leaders?.away?.reb, leaders?.home?.reb)}
            {renderLeaderRow("Assists", "apg", leaders?.away?.ast, leaders?.home?.ast)}
            {renderLeaderRow("Steals", "spg", leaders?.away?.stl, leaders?.home?.stl)}
            {renderLeaderRow("Blocks", "bpg", leaders?.away?.blk, leaders?.home?.blk)}
          </div>
        </div>

        {awayTeam && homeTeam && (
          <div className="bg-white/[0.02] backdrop-blur-2xl rounded-[2rem] border border-white/[0.05] p-8 shadow-2xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.04)]">
            <h3 className="text-[10px] font-extrabold uppercase tracking-[0.3em] text-muted-foreground mb-6 text-center">Tale of the Tape</h3>
            <div className="flex flex-col">
              <CompareBar label="Offensive Rating" v1={awayTeam.offRtg} v2={homeTeam.offRtg} icon={Target} />
              <CompareBar label="Defensive Rating" v1={awayTeam.defRtg} v2={homeTeam.defRtg} icon={Shield} inverse={true} />
              <CompareBar label="Net Rating" v1={awayTeam.netRtg} v2={homeTeam.netRtg} icon={TrendingUp} />
              <CompareBar label="True Shooting %" v1={awayTeam.tsPct} v2={homeTeam.tsPct} icon={Target} />
              <CompareBar label="Pace" v1={awayTeam.pace} v2={homeTeam.pace} icon={Activity} />
              <CompareBar label="Rebound Pct %" v1={awayTeam.rebPct} v2={homeTeam.rebPct} icon={Shield} />
              <CompareBar label="AST to TO Ratio" v1={awayTeam.astTo} v2={homeTeam.astTo} icon={Zap} />
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}