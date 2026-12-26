/**
 * Datos de la NBA para toda la web.
 *
 * - Estadísticas, percentiles, notas, quintetos y mapas de tiro: archivos que publica el robot de datos tras cada jornada.
 * - Marcadores, clasificación y actas: ESPN en directo.
 *
 * Si un dato no existe se devuelve `null` (o una lista vacía) y la página lo dice. Aquí no hay datos de relleno.
 */
import * as data from "./nba/data";
import * as live from "./nba/live";
import { byAbbr, byId, DEFUNCT, playerPhoto, teamLogo } from "./nba/teams";
import { toCourt } from "@/lib/shotZones";
import type { Career, Franchise, Game, LeagueAverages, NBAPlayer, NBATeam, Num, PlayerRating, Shot } from "./nba/types";

export type { AwardKey, AwardCandidate, AwardFacet, AwardRace, Career, CareerSeason, Franchise, FranchiseSeason, Game, InjuryReport, NBAPlayer, NBATeam, Num, Records, Shot, ZoneTotals } from "./nba/types";
export { availableSeasons, currentSeason, getSeasonStatus, hasLineups, hasPossessionData, isCurrentSeason, previousSeason } from "./nba/data";
export { nbaDay } from "./nba/live";
export * from "./nba/forecast";
export * from "./nba/projections";
export * from "./nba/development";
export * from "./nba/office";
export * from "./nba/metrics";
export { playerProfile, teamProfile, type Profile } from "./nba/profiles";
export { teamColor } from "./nba/teams";

const seasonEnd = (season: string) => Number(season.slice(0, 4)) + 1;
const pct = (a: number, b: number): Num => (b ? Math.round((1000 * a) / b) / 10 : null);
const num = (x: unknown): Num => { const n = Number(x); return x === null || x === undefined || x === "" || !Number.isFinite(n) ? null : n; };
/** ESPN añade la ciudad entre paréntesis cuando hay dos pabellones con el mismo nombre. */
const venue = (name?: string | null) => name?.replace(/ \(.+\)$/, "") ?? null;
const pair = (t: unknown) => String(t ?? "0-0").split("-").map((x) => Number(x) || 0);
/** Número con decimales para mostrar, o una raya si no hay dato. */
export const fmt = (x: Num | undefined, decimals = 1, plus = false) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `${plus && x > 0 ? "+" : ""}${x.toFixed(decimals)}`);

// ── Presentación de las notas ──────────────────────────────────────────────────
const TIERS: [number, string, string][] = [[95, "Diamond", "#b9f2ff"], [90, "Amethyst", "#9966cc"], [85, "Gold", "#ffd700"], [78, "Silver", "#c0c0c0"], [0, "Bronze", "#cd7f32"]];
const TEAM_TIERS: [number, string, string][] = [[92, "S", "#8b5cf6"], [85, "A", "#10b981"], [78, "B", "#f59e0b"], [0, "C", "#ef4444"]];
export const gradeOf = (p: Num) => (p === null || p === undefined ? "—" : p >= 95 ? "S" : p >= 85 ? "A+" : p >= 75 ? "A" : p >= 60 ? "B" : p >= 40 ? "C" : p >= 20 ? "D" : "F");

function toRating(p: any): PlayerRating {
  const r = p.rating, s = p.stats, [, tier, color] = TIERS.find(([min]) => r.ovr >= min)!;
  const pillar = (v: Num, raw: string, label: string) => ({ grade: gradeOf(v), pct: v, raw, label });
  return {
    ovr: r.ovr, tier, color, provisional: !!r.provisional,
    pillars: {
      sco: pillar(r.sco, `${fmt(s.ppg)} PTS (${fmt(p.adv.ts)}% TS)`, "SCORE"),
      reb: pillar(r.reb, `${fmt(s.oreb)} ORB / ${fmt(s.dreb)} DRB`, "REB"),
      ply: pillar(r.ply, `${fmt(s.apg)} AST (${fmt(p.adv.astTo)} A/T)`, "PLAY"),
      def: pillar(r.def, `${fmt(p.adv.dbpm, 1, true)} DBPM / ${fmt(s.spg)}s ${fmt(s.bpg)}b`, "DEFENSE"),
    },
  };
}

/** Un grupo de jugadores que ha compartido pista y lo que hizo el equipo en esos minutos. */
export interface Lineup { id: string; team: string; players: { id: string; name: string }[]; min: number; /** Solo se conoce en los quintetos. */ gp: Num; possessions: number; offRtg: Num; defRtg: Num; netRtg: Num; plusMinus: Num; tsPct: Num; astPct: Num; rebPct: Num; tovPct: Num; pace: Num }

class NBAService {
  sport = "nba" as const;
  private players = new Map<string, Promise<NBAPlayer[]>>();
  private teams = new Map<string, Promise<NBATeam[]>>();
  private leagues = new Map<string, LeagueAverages>();

  getImageUrl = playerPhoto;
  getTeamLogoUrl = teamLogo;
  /** Franquicia actual a partir de su identificador o de unas siglas de cualquier época. */
  currentTeam = (abbrOrId: string) => byAbbr.get(DEFUNCT[abbrOrId] ?? abbrOrId) ?? byId.get(abbrOrId) ?? null;

  /** Mira si hay datos nuevos y, si los hay, olvida lo cargado para volver a leerlo. */
  async refresh(): Promise<boolean> {
    if (!(await data.checkForNewData())) return false;
    this.players.clear(); this.teams.clear(); this.leagues.clear();
    return true;
  }

  // ── Jugadores ────────────────────────────────────────────────────────────────
  async fetchAllOfficialPlayers(season = data.currentSeason()): Promise<NBAPlayer[]> {
    let p = this.players.get(season);
    if (!p) {
      p = this.buildPlayers(season);
      p.catch((e) => { console.error(`[NBA] Jugadores ${season}:`, e.message); this.players.delete(season); });
      this.players.set(season, p);
    }
    try { return [...(await p)]; } catch { return []; }
  }

  private async buildPlayers(season: string): Promise<NBAPlayer[]> {
    const [{ league, rows }, { rows: teams }] = await Promise.all([data.loadPlayers(season), data.loadTeams(season)]), games = new Map(teams.map((t) => [t.abbreviation, t.gp])), longest = Math.max(...games.values());
    this.leagues.set(season, league);
    const teamGames = (abbr: string) => games.get(abbr) ?? longest;
    const players = rows.map((p) => ({ ...p, teamGames: teamGames(p.teamId), imageUrl: playerPhoto(p.id), playmaking: { astTo: p.adv.astTo, astPct: p.adv.astPct }, rating: toRating(p) }) as NBAPlayer);
    if (!data.isCurrentSeason(season)) return players;
    // En plantilla pero sin jugar (lesiones largas, novatos): aparecen con su ficha y sin estadísticas.
    const rosters: data.Rosters["equipos"] = (await data.loadRosters().catch(() => null))?.equipos ?? {}, have = new Set(players.map((p) => p.id));
    for (const [abbr, r] of Object.entries(rosters)) for (const j of r.jugadores) {
      if (have.has(j.id)) continue;
      players.push({
        id: j.id, espnId: j.espnId, name: j.nombre, position: j.posicion, teamId: abbr, teams: [abbr], teamGames: teamGames(abbr), age: j.edad, imageUrl: playerPhoto(j.id), rookie: j.experiencia === 0, awards: null, active: true, ghostPlayer: true,
        bio: { jersey: j.dorsal, height: j.altura, weight: j.peso, birthDate: j.nacimiento, experience: j.experiencia, college: j.universidad, country: j.pais },
        stats: { gp: 0 }, totals: {}, per36Stats: {}, adv: {}, scoring: {}, playmaking: { astTo: null, astPct: null }, shotZones: null, percentiles: {}, clutch: null, rating: null,
      });
    }
    return players;
  }

  /** Medias de la liga de una temporada (hay que haber pedido antes sus jugadores o equipos). */
  getLeagueAverages = (season = data.currentSeason()) => this.leagues.get(season) ?? null;

  /** Partido a partido: de los archivos del robot en la temporada en curso; de ESPN en las anteriores. Lanza un error si no se puede leer. */
  async getPlayerGameLog(playerId: string, season = data.currentSeason()): Promise<any[]> {
    if (!data.isCurrentSeason(season)) return this.pastGameLog(playerId, season);
    const p = (await this.fetchAllOfficialPlayers(season)).find((x) => x.id === playerId);
    if (!p || p.ghostPlayer) return [];
    const rows = await Promise.all([...new Set([...p.teams, p.teamId])].map(async (team) => {
      const f = await data.loadGameLogs(team), i = Object.fromEntries(f.columnas.map((c, k) => [c, k]));
      return (f.jugadores[playerId] ?? []).map((r) => {
        const [gameId, date, opponent, isHome, pf, pa] = f.partidos[r[i.partido]], v = (k: string) => r[i[k]] as number;
        return this.logRow({ gameId, date, team, opponent, isHome: !!isHome, wl: pf > pa ? "W" : "L", score: `${pf}-${pa}`, starter: !!v("titular"), min: v("mp"), pts: v("pts"), reb: v("orb") + v("drb"), oreb: v("orb"), dreb: v("drb"), ast: v("ast"), stl: v("stl"), blk: v("blk"), tov: v("tov"), pf: v("pf"),
          fgm: v("fgm"), fga: v("fga"), fg3m: v("tpm"), fg3a: v("tpa"), ftm: v("ftm"), fta: v("fta"), plusMinus: v("pm") });
      });
    }));
    return rows.flat().sort((a, b) => b.date.localeCompare(a.date));
  }

  private logRow = (r: any) => ({ ...r, matchup: `${r.team} ${r.isHome ? "vs." : "@"} ${r.opponent}`, ts: pct(r.pts, 2 * (r.fga + 0.44 * r.fta)) });

  private async pastGameLog(playerId: string, season: string) {
    const espnId = await this.espnIdOf(playerId);
    if (!espnId) return [];
    const d = await live.fetchPlayerGameLog(espnId, seasonEnd(season)), names: string[] = d.names ?? [], rows: any[] = [];
    for (const block of d.seasonTypes ?? []) {
      if (!/Regular/.test(block.displayName ?? "")) continue;
      for (const cat of block.categories ?? []) for (const e of cat.events ?? []) {
        const ev = d.events?.[e.eventId], v = (k: string) => e.stats[names.indexOf(k)];
        if (!ev || cat.type !== "event") continue;
        const [fgm, fga] = pair(v("fieldGoalsMade-fieldGoalsAttempted")), [fg3m, fg3a] = pair(v("threePointFieldGoalsMade-threePointFieldGoalsAttempted")), [ftm, fta] = pair(v("freeThrowsMade-freeThrowsAttempted"));
        rows.push(this.logRow({ gameId: e.eventId, date: live.nbaDay(ev.gameDate), team: live.nbaAbbr(ev.team?.abbreviation ?? ""), opponent: live.nbaAbbr(ev.opponent?.abbreviation ?? ""), isHome: ev.atVs !== "@", wl: ev.gameResult, score: ev.score, starter: null,
          min: num(v("minutes")), pts: num(v("points")) ?? 0, reb: num(v("totalRebounds")), ast: num(v("assists")), stl: num(v("steals")), blk: num(v("blocks")), tov: num(v("turnovers")), pf: num(v("fouls")), fgm, fga, fg3m, fg3a, ftm, fta, plusMinus: null }));
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }

  /** Solo se conoce el identificador de ESPN de quien está en la liga esta temporada. */
  private espnIdOf = async (playerId: string) => (await this.fetchAllOfficialPlayers()).find((p) => p.id === playerId)?.espnId ?? null;

  /** Temporada a temporada y sumas de toda la carrera, incluida la temporada en curso. Hay datos desde 1996-97. */
  async getPlayerCareer(playerId: string): Promise<Career> {
    const past = await data.loadCareer(playerId), season = data.currentSeason(), p = (await this.fetchAllOfficialPlayers()).find((x) => x.id === playerId);
    if (!p || p.ghostPlayer) return { ...past, name: p?.name ?? past.name, active: !!p };
    const s = p.stats, a = p.adv, t = p.totals, now: Record<string, number> = { ...t, gp: s.gp, min: s.min, reb: t.orb + t.drb }, seasons = past.seasons.filter((c) => c.temporada !== season);
    const keys = ["gp", "min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta"] as const;
    return {
      name: p.name, active: true, totals: Object.fromEntries(keys.map((k) => [k, (past.totals?.[k] ?? 0) + now[k]])) as Career["totals"],
      seasons: [...seasons, { temporada: season, equipo: p.teams.join("/"), edad: p.age, gp: s.gp, gs: s.gs, mpg: s.mpg, ppg: s.ppg, rpg: s.rpg, apg: s.apg, spg: s.spg, bpg: s.bpg, topg: s.topg, fgPct: s.fgPct, threePct: s.threePct, ftPct: s.ftPct,
        ts: a.ts, usg: a.usg, per: a.per, bpm: a.bpm, obpm: a.obpm, dbpm: a.dbpm, ws: a.ws, vorp: a.vorp, ovr: p.rating!.ovr, premios: null }],
    };
  }

  /** Premios oficiales, según ESPN: [{ name, count, seasons: ["2024-25", ...] }]. */
  async getPlayerAwards(playerId: string): Promise<{ name: string; count: string; seasons: string[] }[] | null> {
    const espnId = await this.espnIdOf(playerId);
    if (!espnId) return null;
    try {
      const d = await live.fetchPlayerBio(espnId);
      return (d.awards ?? []).map((a: any) => ({ name: a.name, count: a.displayCount, seasons: (a.seasons ?? []).map((y: string) => `${Number(y) - 1}-${y.slice(2)}`) }));
    } catch { return null; }
  }

  // ── Mapas de tiro ────────────────────────────────────────────────────────────
  private toShot = ([ex, ey, made, value]: number[]): Shot => { const [x, y] = toCourt(ex, ey); return { x, y, made: !!made, value }; };

  /** Hay mapa de tiro desde la temporada en curso; de las anteriores no se conservan las coordenadas. */
  hasShotCharts = (season: string) => data.isCurrentSeason(season);

  /** Tiros de campo de un jugador esta temporada. Lanza un error si no se pueden leer. */
  async getPlayerShotChart(playerId: string): Promise<Shot[]> {
    const p = (await this.fetchAllOfficialPlayers()).find((x) => x.id === playerId);
    if (!p?.espnId || p.ghostPlayer) return [];
    const files = await Promise.all([...new Set([...p.teams, p.teamId])].map(data.loadShots));
    return files.flatMap((f) => f.jugadores[p.espnId!] ?? []).map(this.toShot);
  }

  /** Tiros de un equipo esta temporada, o los de sus rivales. */
  async getTeamShotChart(abbr: string, isOpponent = false): Promise<Shot[]> {
    const f = await data.loadShots(abbr);
    return (isOpponent ? f.rival : Object.values(f.jugadores).flat()).map(this.toShot);
  }

  /** Acierto de toda la liga en cada zona, esta temporada. */
  getLeagueZones = () => data.loadLeagueZones();

  // ── Equipos ──────────────────────────────────────────────────────────────────
  async fetchAllOfficialTeams(season = data.currentSeason()): Promise<NBATeam[]> {
    let p = this.teams.get(season);
    if (!p) {
      p = data.loadTeams(season).then(({ league, rows }) => {
        this.leagues.set(season, league);
        return rows.map((t) => { const [, tier, color] = TEAM_TIERS.find(([min]) => t.rating.ovr >= min)!; return { ...t, imageUrl: teamLogo(t.abbreviation), rating: { ...t.rating, tier, color } }; });
      });
      p.catch((e) => { console.error(`[NBA] Equipos ${season}:`, e.message); this.teams.delete(season); });
      this.teams.set(season, p);
    }
    try { return [...(await p)]; } catch { return []; }
  }

  async getTeamDetails(teamId: string, season = data.currentSeason()): Promise<NBATeam | null> {
    return (await this.fetchAllOfficialTeams(season)).find((t) => t.id === String(teamId) || t.abbreviation === teamId) ?? null;
  }

  async getTeamRosterAndCoaches(teamId: string, season = data.currentSeason()): Promise<{ players: any[]; coaches: { name: string; type: string }[] }> {
    const team = await this.getTeamDetails(teamId, season), abbr = team?.abbreviation;
    if (!abbr) return { players: [], coaches: [] };
    if (data.isCurrentSeason(season)) {
      const r = (await data.loadRosters().catch(() => null))?.equipos[abbr];
      if (r) return {
        players: r.jugadores.map((j) => ({ id: j.id, name: j.nombre, number: j.dorsal, position: j.posicion, height: j.altura, weight: j.peso, age: j.edad, exp: j.experiencia === 0 ? "R" : j.experiencia, school: j.universidad ?? j.pais, imageUrl: playerPhoto(j.id) })),
        coaches: r.entrenador ? [{ name: r.entrenador, type: "Head Coach" }] : [],
      };
    }
    // Temporadas pasadas: quienes jugaron allí. Dorsal, altura y peso no están en el archivo.
    const players = (await this.fetchAllOfficialPlayers(season)).filter((p) => p.teams.includes(abbr));
    return { players: players.map((p) => ({ id: p.id, name: p.name, number: null, position: p.position, height: null, weight: null, age: p.age, exp: null, school: null, imageUrl: p.imageUrl })), coaches: [] };
  }

  /** Partidos terminados de un equipo, del más reciente al más antiguo. Lanza un error si no se pueden leer. */
  async getTeamSchedule(teamId: string, season = data.currentSeason()): Promise<any[]> {
    const row = (g: { id: string; date: string; opponent: string; isHome: boolean; pts: number; opp: number }) => {
      const wl = g.pts > g.opp ? "W" : "L";
      return { id: g.id, gameId: g.id, date: g.date, matchup: `${g.isHome ? "vs." : "@"} ${g.opponent}`, opponent: g.opponent, isHome: g.isHome, wl, result: wl, pts: g.pts, teamScore: g.pts, opponentScore: g.opp, score: `${g.pts}-${g.opp}` };
    };
    const club = this.currentTeam(teamId), abbr = club?.abbr ?? teamId;
    if (data.isCurrentSeason(season)) {
      const games = (await data.loadSchedule()).filter((g) => g.estado === "final" && g.cuenta && (g.local === abbr || g.visitante === abbr));
      return games.map((g) => { const h = g.local === abbr; return row({ id: g.id, date: live.nbaDay(g.inicio), opponent: h ? g.visitante : g.local, isHome: h, pts: (h ? g.ptsL : g.ptsV)!, opp: (h ? g.ptsV : g.ptsL)! }); }).reverse();
    }
    const d = await live.fetchTeamSchedule(live.espnAbbr(abbr), seasonEnd(season)), own = String(d.team?.id ?? "");
    return (d.events ?? []).filter((e: any) => e.competitions[0].status?.type?.completed).map((e: any) => {
      const c = e.competitions[0].competitors, me = c.find((x: any) => String(x.team.id) === own) ?? c.find((x: any) => live.nbaAbbr(x.team.abbreviation) === abbr), other = c.find((x: any) => x !== me);
      return row({ id: e.id, date: live.nbaDay(e.date), opponent: live.nbaAbbr(other.team.abbreviation), isHome: me.homeAway === "home", pts: Number(me.score?.value ?? me.score), opp: Number(other.score?.value ?? other.score) });
    }).filter((g: any) => Number.isFinite(g.pts) && Number.isFinite(g.opponentScore)).reverse();
  }

  /** Pabellón de un equipo: donde más veces juega en casa esta temporada. */
  async getArena(abbr: string): Promise<{ name: string; city: string | null } | null> {
    const times = new Map<string, { n: number; city: string | null }>();
    for (const g of await data.loadSchedule()) if (g.local === abbr && g.pabellon) times.set(g.pabellon, { n: (times.get(g.pabellon)?.n ?? 0) + 1, city: g.ciudad });
    const [first] = [...times].sort((a, b) => b[1].n - a[1].n);
    return first ? { name: venue(first[0])!, city: first[1].city } : null;
  }

  /** Temporadas de una franquicia desde 1996-97, sus Finales y las mejores temporadas de sus jugadores. */
  getFranchise = (abbr: string): Promise<Franchise | null> => data.loadFranchise(abbr);

  /** Todos los partidos de la temporada en curso, jugados y por jugar, en orden. */
  getCalendar = (): Promise<Game[]> => data.loadSchedule();

  /** Próximos partidos de un equipo en la temporada en curso. */
  async getUpcomingGames(abbr: string, count = 5): Promise<Game[]> {
    const games = await data.loadSchedule();
    return games.filter((g) => g.estado === "pendiente" && (g.local === abbr || g.visitante === abbr) && Date.parse(g.inicio) > Date.now() - 3 * 3600_000).slice(0, count);
  }

  // ── Quintetos ────────────────────────────────────────────────────────────────
  /** Combinaciones de 2 a 5 jugadores que más han compartido pista. `teamId`: identificador, siglas o «all». Lanza un error si no se pueden leer. */
  async getLineups(teamId: string, size = 2, season = data.currentSeason()): Promise<Lineup[]> {
    const f = await data.loadLineups(season, size), abbr = !teamId || teamId === "all" ? null : byId.get(String(teamId))?.abbr ?? teamId;
    return data.fromColumns<any>(f).filter((l) => !abbr || l.equipo === abbr).map((l) => {
      const ids = String(l.ids).split("-");
      return { id: `${l.equipo}-${l.ids}`, team: l.equipo, players: ids.map((id) => ({ id, name: f.nombres[id] ?? "?" })), min: l.min, gp: l.partidos, possessions: l.posesiones, offRtg: l.offRtg, defRtg: l.defRtg, netRtg: l.netRtg, plusMinus: l.masMenos, tsPct: l.tsPct, astPct: l.astPct, rebPct: l.rebPct, tovPct: l.tovPct, pace: l.pace };
    });
  }

  // ── Premios ──────────────────────────────────────────────────────────────────
  /** Carrera por los premios de esta temporada. La calcula el robot con los pesos aprendidos de las votaciones reales. */
  getAwards = () => data.loadAwards();
  /** Mejores temporadas y carreras desde 1996-97, calculadas con nuestros propios datos. */
  getRecords = () => data.loadRecords();
  getCurves = () => data.loadCurves();
  getFuture = () => data.loadFuture();
  getSalaries = () => data.loadSalaries();
  getTrades = () => data.loadTrades();
  /** Equipos y logros de cada jugador desde 1996-97, para los juegos. */
  getGameIndex = () => data.loadGameIndex();

  /** Pronósticos de los próximos partidos y marcador de aciertos de esta temporada. */
  getForecasts = () => data.loadForecasts();
  /** Lo que se dijo de cada jugador antes de un partido ya jugado y lo que hizo. */
  getPlayedLines = (gameId: string, day: string) => data.loadPlayedLines(gameId, day);
  getPlayedMonth = (month: string) => data.loadPlayedMonth(month);
  getSeasonStats = () => data.loadSeasonStats();
  /** Proyección de la temporada: victorias, puestos, eliminatorias y sorteo, tras simular lo que queda. */
  getProjection = () => data.loadProjection();
  /** Cómo ha ido cambiando esa proyección desde el primer día. */
  getProjectionHistory = () => data.loadProjectionHistory();

  // ── En directo ───────────────────────────────────────────────────────────────
  /** Partidos de un día (AAAA-MM-DD, hora de la costa este). Lanza un error si ESPN no responde. */
  async fetchLiveGames(day = live.nbaDay()): Promise<any[]> {
    const d = await live.fetchScoreboard(day), zone = this.timeZone();
    return (d.events ?? []).map((e: any) => {
      const c = e.competitions[0], s = e.status.type, side = (k: string) => c.competitors.find((x: any) => x.homeAway === k), H = side("home"), A = side("away");
      const home = live.nbaAbbr(H.team.abbreviation), away = live.nbaAbbr(A.team.abbreviation), record = (x: any) => x.records?.find((r: any) => r.type === "total" || r.name === "overall")?.summary ?? null;
      const best = (x: any) => { const l = s.state === "pre" ? null : x.leaders?.find((y: any) => y.name === "rating")?.leaders?.[0]; return l?.athlete ? { name: l.athlete.displayName, line: l.displayValue } : null; };
      const status = s.name === "STATUS_POSTPONED" ? "postponed" : s.completed ? "final" : s.state === "in" ? "live" : "upcoming", odds = c.odds?.[0];
      return {
        gameId: e.id, startTime: e.date, status, home, homeId: byAbbr.get(home)?.id ?? null, homeName: H.team.displayName, homeRecord: record(H), away, awayId: byAbbr.get(away)?.id ?? null, awayName: A.team.displayName, awayRecord: record(A),
        homeScore: s.state === "pre" ? null : num(H.score), awayScore: s.state === "pre" ? null : num(A.score), homeBest: best(H), awayBest: best(A), tv: c.broadcast || null,
        quarter: status === "upcoming" ? new Date(e.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: zone }) : status === "final" ? (e.status.period > 4 ? `FINAL/${e.status.period > 5 ? e.status.period - 4 : ""}OT` : "FINAL") : status === "postponed" ? "POSTPONED" : s.shortDetail,
        arena: venue(c.venue?.fullName), city: c.venue?.address?.city ?? null, note: c.notes?.[0]?.headline || null, neutral: !!c.neutralSite,
        odds: odds ? { provider: odds.provider?.name ?? null, spread: num(odds.spread), total: num(odds.overUnder), detail: odds.details ?? null } : null,
      };
    });
  }

  /** Zona horaria elegida en los ajustes; sin elegir, la del navegador. */
  timeZone(): string | undefined {
    try { const z = JSON.parse(localStorage.getItem("sports-intel-settings") ?? "{}").timeZone; return z && z !== "local" ? z : undefined; } catch { return undefined; }
  }

  /** Clasificación en directo. Si ESPN no responde, la última que guardó el robot, con su fecha. */
  async fetchStandings(): Promise<{ updated: string; live: boolean; rows: any[] }> {
    try {
      const d = await live.fetchStandingsRaw(), rows: any[] = [];
      for (const conf of d.children ?? []) for (const e of conf.standings.entries) {
        const s = Object.fromEntries(e.stats.map((x: any) => [x.name ?? x.type, x])), v = (k: string) => num(s[k]?.value), t = (k: string) => s[k]?.displayValue ?? s[k]?.summary ?? null, abbr = live.nbaAbbr(e.team.abbreviation);
        rows.push(this.standingRow({ equipo: abbr, id: byAbbr.get(abbr)!.id, nombre: e.team.displayName, conferencia: /East/.test(conf.name) ? "East" : "West", v: v("wins"), d: v("losses"), pct: v("winPercent"), dif: v("gamesBehind"), puesto: v("playoffSeed"), racha: t("streak"), ult10: t("Last Ten Games"), casa: t("Home"), fuera: t("Road"), conf: t("vs. Conf."), div: t("vs. Div."), ptsF: v("avgPointsFor"), ptsC: v("avgPointsAgainst"), marca: t("clincher") }));
      }
      if (rows.length === 30) return { updated: new Date().toISOString(), live: true, rows };
      throw new Error(`${rows.length} equipos`);
    } catch (e) {
      console.warn("[NBA] Clasificación en directo no disponible:", (e as Error).message);
      const f = await data.loadStandings().catch(() => null);
      return { updated: f?.actualizado ?? "", live: false, rows: (f?.filas ?? []).map(this.standingRow) };
    }
  }

  private standingRow = (f: any) => ({
    id: f.id, teamId: f.id, name: f.nombre, abbreviation: f.equipo, conference: f.conferencia, division: byId.get(f.id)?.division ?? null, imageUrl: teamLogo(f.equipo), wins: f.v, losses: f.d, pct: f.pct, winPct: f.pct, gb: f.dif, rank: f.puesto,
    streak: f.racha, l10: f.ult10, home: f.casa, road: f.fuera, confRecord: f.conf, divRecord: f.div, ppg: f.ptsF, oppPpg: f.ptsC, clincher: f.marca,
  });

  getInjuries = () => data.loadInjuries().catch(() => null);

  /** Acta de un partido (jugado, en juego o por jugar), con equipos, jugadores, cuartos, cuotas y bajas. */
  async fetchBoxScore(gameId: string): Promise<any | null> {
    const d = await live.fetchSummary(gameId), c = d.header?.competitions?.[0];
    if (!c) return null;
    const players = await this.fetchAllOfficialPlayers(), byEspn = new Map(players.filter((p) => p.espnId).map((p) => [p.espnId, p]));
    const state = c.status.type, side = (k: "home" | "away") => {
      const T = c.competitors.find((x: any) => x.homeAway === k), abbr = live.nbaAbbr(T.team.abbreviation), box = d.boxscore?.players?.find((p: any) => p.team.id === T.team.id)?.statistics?.[0], team = d.boxscore?.teams?.find((t: any) => t.team.id === T.team.id);
      const s: Record<string, string> = Object.fromEntries((team?.statistics ?? []).map((x: any) => [x.name, x.displayValue])), [fgm, fga] = pair(s["fieldGoalsMade-fieldGoalsAttempted"]), [fg3m, fg3a] = pair(s["threePointFieldGoalsMade-threePointFieldGoalsAttempted"]), [ftm, fta] = pair(s["freeThrowsMade-freeThrowsAttempted"]);
      return {
        abbreviation: abbr, id: byAbbr.get(abbr)?.id ?? null, name: T.team.displayName, imageUrl: teamLogo(abbr), score: state.state === "pre" ? null : num(T.score), record: T.record?.find((r: any) => r.type === "total")?.summary ?? null, winner: !!T.winner,
        quarters: (T.linescores ?? []).map((l: any) => num(l.displayValue)),
        stats: fga ? { fgm, fga, fgPct: pct(fgm, fga), fg3m, fg3a, fg3Pct: pct(fg3m, fg3a), ftm, fta, ftPct: pct(ftm, fta), reb: num(s.totalRebounds), oreb: num(s.offensiveRebounds), dreb: num(s.defensiveRebounds), ast: num(s.assists), stl: num(s.steals), blk: num(s.blocks), tov: num(s.totalTurnovers), pf: num(s.fouls), paint: num(s.pointsInPaint), fastBreak: num(s.fastBreakPoints), largestLead: num(s.largestLead) } : null,
        players: (box?.athletes ?? []).map((a: any) => {
          const v = (key: string) => a.stats?.[box.keys.indexOf(key)], known = byEspn.get(a.athlete.id), [m, at] = pair(v("fieldGoalsMade-fieldGoalsAttempted")), [m3, a3] = pair(v("threePointFieldGoalsMade-threePointFieldGoalsAttempted")), [mf, af] = pair(v("freeThrowsMade-freeThrowsAttempted")), played = !a.didNotPlay && !!a.stats?.length;
          return { id: known?.id ?? `e${a.athlete.id}`, espnId: String(a.athlete.id), /** Tiene ficha en la web. */ known: !!known, name: known?.name ?? a.athlete.displayName, position: a.athlete.position?.abbreviation ?? null, jersey: a.athlete.jersey ?? null, starter: !!a.starter, played, reason: a.reason ?? null, onCourt: !!a.active && state.state === "in",
            stats: played ? { min: num(v("minutes")), pts: num(v("points")), fgm: m, fga: at, fg3m: m3, fg3a: a3, ftm: mf, fta: af, reb: num(v("rebounds")), oreb: num(v("offensiveRebounds")), dreb: num(v("defensiveRebounds")), ast: num(v("assists")), stl: num(v("steals")), blk: num(v("blocks")), tov: num(v("turnovers")), pf: num(v("fouls")), plusMinus: num(v("plusMinus")) } : null };
        }),
        injuries: (d.injuries?.find((i: any) => i.team.id === T.team.id)?.injuries ?? []).map((i: any) => { const known = byEspn.get(i.athlete?.id); return { id: known?.id ?? null, name: known?.name ?? i.athlete?.displayName, position: i.athlete?.position?.abbreviation ?? null, status: i.status, type: i.details?.type ?? null, returnDate: i.details?.returnDate ?? null }; }),
      };
    };
    const line = (d.pickcenter ?? []).find((p: any) => p.provider?.id === "100") ?? d.pickcenter?.[0];
    return {
      gameId, startTime: c.date, status: state.name === "STATUS_POSTPONED" ? "postponed" : state.completed ? "final" : state.state === "in" ? "live" : "upcoming", detail: state.shortDetail ?? state.detail, arena: venue(d.gameInfo?.venue?.fullName), city: d.gameInfo?.venue?.address?.city ?? null, attendance: num(d.gameInfo?.attendance) || null,
      officials: (d.gameInfo?.officials ?? []).map((o: any) => o.displayName), note: d.header?.gameNote || null, season: d.header?.season?.year ? `${d.header.season.year - 1}-${String(d.header.season.year).slice(2)}` : null, home: side("home"), away: side("away"),
      odds: line ? { provider: line.provider?.name ?? null, spread: num(line.spread), total: num(line.overUnder), homeMoneyline: num(line.homeTeamOdds?.moneyLine), awayMoneyline: num(line.awayTeamOdds?.moneyLine), detail: line.details ?? null } : null,
      tv: [...new Set<string>((d.broadcasts ?? []).filter((b: any) => b.isNational && b.type?.shortName !== "Radio").map((b: any) => b.media?.shortName).filter(Boolean))],
      series: (d.seasonseries?.find((x: any) => x.type === "season")?.events ?? []).map((e: any) => { const T = (k: string) => e.competitors.find((x: any) => x.homeAway === k); return { gameId: String(e.id), date: e.date, final: !!e.statusType?.completed, home: live.nbaAbbr(T("home").team.abbreviation), away: live.nbaAbbr(T("away").team.abbreviation), homeScore: num(T("home").score), awayScore: num(T("away").score) }; }),
      plays: this.plays(d, c, byEspn),
    };
  }

  /** Jugada a jugada, con el marcador, quién la hizo, el tiro (si lo hubo) y la probabilidad de ganar del equipo local según ESPN. */
  private plays(d: any, c: any, byEspn: Map<string | null, NBAPlayer>): any[] {
    const chance = new Map<string, Num>((d.winprobability ?? []).map((w: any) => [String(w.playId), num(w.homeWinPercentage)])), homeId = String(c.competitors.find((x: any) => x.homeAway === "home").team.id);
    return (d.plays ?? []).map((p: any) => {
      const { x, y } = p.coordinate ?? {}, value = Number(p.pointsAttempted) || Number(p.scoreValue), isShot = !!p.shootingPlay && !/free throw/i.test(p.type?.text ?? "") && Math.abs(x) < 100 && Math.abs(y) < 100, espnId = p.participants?.[0]?.athlete?.id ? String(p.participants[0].athlete.id) : null;
      return { id: String(p.id), period: p.period?.number ?? 1, clock: p.clock?.displayValue ?? "", home: p.homeScore, away: p.awayScore, text: p.text, scoring: !!p.scoringPlay, team: p.team?.id ? (String(p.team.id) === homeId ? "home" : "away") : null, espnId, playerId: byEspn.get(espnId)?.id ?? null, shot: isShot ? this.toShot([x, y, Number(!!p.scoringPlay), value]) : null, chance: chance.get(String(p.id)) ?? null };
    });
  }
}

export const nbaService = new NBAService();
