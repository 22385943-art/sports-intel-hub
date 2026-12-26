/** Lee los archivos que publica el robot de datos (public/data/temporadas). */
import { readCurves, readFuture, type Curves, type FutureFile } from "./development";
import { readForecasts, readPlayedLines, readPlayedMonth, type ForecastFile, type PlayedGame } from "./forecast";
import { readHistory, readProjection, type Projection, type ProjectionHistory, readSeasonStats, type SeasonStatsFile } from "./projections";
import { readSalaries, readTrades, type SalaryFile, type TradeFile } from "./office";
import type { GameIndex } from "./games";
import type { AwardRace, Career, CareerSeason, Franchise, FranchiseSeason, Game, InjuryReport, LeagueAverages, NBAPlayer, NBATeam, Records, SeasonStatus, ZoneTotals } from "./types";

const BASE = `${import.meta.env.BASE_URL}data/temporadas`;

let status: SeasonStatus | null = null;
let statusError: string | null = null;

/** Se llama una vez al arrancar: a partir de ahí toda la web sabe cuál es la temporada en curso. */
export async function loadSeasonStatus(): Promise<void> {
  try {
    const r = await fetch(`${BASE}/estado.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    status = await r.json();
    statusError = null;
  } catch (e) {
    statusError = (e as Error).message;
    console.error("[NBA] No se ha podido leer el estado de la temporada:", statusError);
  }
}

/** Vuelve a leer el estado y dice si el robot ha publicado datos nuevos. En ese caso olvida los archivos ya descargados. */
export async function checkForNewData(): Promise<boolean> {
  const before = status?.actualizado;
  await loadSeasonStatus();
  if (!status || status.actualizado === before) return false;
  cache.clear();
  return true;
}

export const getSeasonStatus = () => status;
export const getSeasonStatusError = () => statusError;
/** Temporada en curso: la última con partidos jugados. La decide el robot de datos, nunca está escrita en el código. */
export const currentSeason = () => status?.temporada ?? "";
export const availableSeasons = () => status?.temporadas ?? [];
export const previousSeason = (season: string) => { const y = Number(season.slice(0, 4)); return y ? `${y - 1}-${String(y % 100).padStart(2, "0")}` : ""; };
export const isCurrentSeason = (season: string) => season === currentSeason();
/** Primera temporada con datos por posesiones (eficiencia en pista, zonas de tiro, canastas asistidas). */
export const hasPossessionData = (season: string) => Number(season.slice(0, 4)) >= 2000;
/** Primera temporada con quintetos. */
export const hasLineups = (season: string) => Number(season.slice(0, 4)) >= 2021;

const cache = new Map<string, Promise<any>>();
/** Descarga un archivo una sola vez. Los de la temporada en curso llevan la fecha para no leer una copia antigua del navegador. */
export function loadFile<T = any>(path: string): Promise<T> {
  let p = cache.get(path);
  if (!p) {
    const version = path.startsWith(currentSeason()) && status ? `?v=${Date.parse(status.actualizado)}` : "";
    p = fetch(`${BASE}/${path}${version}`).then(async (r) => {
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !type.includes("json")) throw new Error(`No hay datos en ${path} (HTTP ${r.status})`);
      return r.json();
    });
    p.catch(() => cache.delete(path)); // un fallo de red no se queda guardado
    cache.set(path, p);
  }
  return p;
}

interface ColumnFile { columnas: string[]; vacias?: string[]; filas: any[][] }
const OPTIONAL_GROUPS = ["clutch", "shotZones", "bio"];
const isEmpty = (o: any): boolean => Object.values(o).every((v) => v === null || (typeof v === "object" && !Array.isArray(v) && isEmpty(v)));

/** Los archivos guardan los datos por columnas (pesan cinco veces menos). Aquí vuelven a ser objetos. */
export function fromColumns<T = any>({ columnas, vacias = [], filas }: ColumnFile): T[] {
  const paths = [...columnas, ...vacias].map((c) => c.split("."));
  return filas.map((row) => {
    const out: any = {};
    paths.forEach((path, i) => {
      let o = out;
      for (let k = 0; k < path.length - 1; k++) o = o[path[k]] ??= {};
      o[path[path.length - 1]] = row[i] ?? null;
    });
    for (const g of OPTIONAL_GROUPS) if (out[g] && isEmpty(out[g])) out[g] = null;
    return out as T;
  });
}

export const loadPlayers = async (season: string) => { const f = await loadFile<ColumnFile & { liga: LeagueAverages }>(`${season}/jugadores.json`); return { league: f.liga, rows: fromColumns<NBAPlayer & { rating: any }>(f) }; };
export const loadTeams = async (season: string) => { const f = await loadFile<ColumnFile & { liga: LeagueAverages }>(`${season}/equipos.json`); return { league: f.liga, rows: fromColumns<NBATeam>(f) }; };
export const loadSchedule = async (season = currentSeason()) => fromColumns<Game>(await loadFile(`${season}/calendario.json`));
export const loadStandings = () => loadFile<{ actualizado: string; filas: any[] }>(`${currentSeason()}/clasificacion.json`);
export const loadInjuries = () => loadFile<{ actualizado: string; filas: InjuryReport[] }>(`${currentSeason()}/lesiones.json`);
export interface Rosters { actualizado: string; equipos: Record<string, { entrenador: string | null; jugadores: any[] }> }
export const loadRosters = () => loadFile<Rosters>(`${currentSeason()}/plantillas.json`);
export const loadAwards = () => loadFile<AwardRace>(`${currentSeason()}/premios.json`);
/** Los pronósticos cambian varias veces al día, aunque no haya partidos nuevos: no se guardan en la caché. */
async function loadFresh(file: string): Promise<any> {
  const r = await fetch(`${BASE}/${currentSeason()}/${file}.json`, { cache: "no-cache" });
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error(`No hay ${file} (HTTP ${r.status})`);
  return r.json();
}
export const loadForecasts = async (): Promise<ForecastFile> => readForecasts(await loadFresh("pronosticos"));
/** Lo que se dijo de cada jugador antes de un partido ya jugado (`day`: AAAA-MM-DD). `null` si no está. */
export const loadPlayedLines = async (gameId: string, day: string): Promise<PlayedGame | null> => { const f = await loadFile(`${currentSeason()}/pronosticos-jugadores/${day.slice(0, 7)}.json`).catch(() => null); return f && readPlayedLines(f, gameId); };
/** Lo mismo, para todos los partidos de un mes. */
export const loadPlayedMonth = async (month: string): Promise<Map<string, PlayedGame>> => { const f = await loadFile(`${currentSeason()}/pronosticos-jugadores/${month}.json`).catch(() => null); return f ? readPlayedMonth(f) : new Map(); };
/** Medias con las que acabará cada jugador. */
export const loadSeasonStats = async (): Promise<SeasonStatsFile> => readSeasonStats(await loadFresh("proyecciones-jugadores"));
export const loadProjection = async (): Promise<Projection> => readProjection(await loadFresh("proyecciones"));
export const loadProjectionHistory = async (): Promise<ProjectionHistory> => readHistory(await loadFresh("proyecciones-historia"));
/** Historia de toda la liga para buscar jugadores parecidos (0,35 MB): solo se descarga al abrir una curva de desarrollo. */
export const loadCurves = async (): Promise<Curves> => readCurves(await loadFile("curvas.json"));
/** Proyección a cinco años de todos los jugadores. */
export const loadFuture = async (): Promise<FutureFile> => readFuture(await loadFile(`${currentSeason()}/desarrollo.json`));
/** Salarios, límites y lo que vale en el mercado lo que rinde cada jugador. */
export const loadSalaries = async (): Promise<SalaryFile> => readSalaries(await loadFresh("contratos"));
/** Qué le falta a cada equipo y qué traspasos le mejorarían. */
export const loadTrades = async (): Promise<TradeFile> => { const [f, s] = await Promise.all([loadFresh("traspasos"), loadSalaries()]); return readTrades(f, s); };
export const loadGameIndex = () => loadFile<GameIndex>("juegos.json");
export const loadRecords = () => loadFile<Records>("records.json");
export const loadGameLogs = (team: string) => loadFile<{ columnas: string[]; partidos: any[][]; jugadores: Record<string, any[][]> }>(`${currentSeason()}/registro/${team}.json`);
export const loadShots = (team: string) => loadFile<{ partidos: string[]; jugadores: Record<string, number[][]>; rival: number[][] }>(`${currentSeason()}/tiros/${team}.json`);
export const loadLeagueZones = async () => (await loadFile<{ zonas: ZoneTotals }>(`${currentSeason()}/tiros/liga.json`)).zonas;
export const loadLineups = (season: string, size: number) => loadFile<ColumnFile & { actualizado: string; nombres: Record<string, string> }>(`${season}/quintetos-${size}.json`);

/** Historia de una franquicia hasta la última temporada terminada. */
export async function loadFranchise(abbr: string): Promise<Franchise | null> {
  const f = await loadFile<{ desde: string; columnas: string[]; columnasMejores: string[]; equipos: Record<string, { filas: any[][]; finales: [number, boolean, string, string, string][]; mejores: any[][] }> }>("franquicias.json"), e = f.equipos[abbr];
  return e ? { from: f.desde, seasons: fromColumns<FranchiseSeason>({ columnas: f.columnas, filas: e.filas }), finals: e.finales.map(([year, won, as, rival, result]) => ({ year, won, as, rival, result })), best: fromColumns<Franchise["best"][number]>({ columnas: f.columnasMejores, filas: e.mejores }) } : null;
}

/** Temporadas anteriores de un jugador, de la más antigua a la más reciente. */
export async function loadCareer(playerId: string): Promise<Career> {
  const f = await loadFile<{ columnas: string[]; totales: string[]; jugadores: Record<string, { nombre: string; filas: any[][]; total: number[] }> }>(`carreras/${playerId.slice(-1)}.json`), p = f.jugadores[playerId];
  if (!p) return { name: null, active: false, seasons: [], totals: null };
  return { name: p.nombre, active: false, seasons: fromColumns<CareerSeason>({ columnas: f.columnas, filas: p.filas }), totals: Object.fromEntries(f.totales.map((k, i) => [k, p.total[i]])) as Career["totals"] };
}
