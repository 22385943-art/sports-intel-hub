/**
 * Estadística por posesiones de pbpstats.com: eficiencia con el jugador en pista, zonas de tiro, canastas asistidas...
 * Es un servicio gratuito de una sola persona: se hacen pocas peticiones, de una en una y con pausa.
 */
import { pedirJSON, esperar } from './red.mjs';

const BASE = 'https://api.pbpstats.com/get-totals/nba';
const PAUSA = 2500;

const pedir = async (temporada, tipo, extra = '') => {
  const d = await pedirJSON(`${BASE}?Season=${temporada}&SeasonType=Regular%2BSeason&Type=${tipo}${extra}`, { limite: 60_000 });
  const filas = d.multi_row_table_data;
  if (!Array.isArray(filas) || !filas.length) throw new Error(`pbpstats no devuelve filas de ${tipo} en ${temporada}`);
  return filas;
};

const ZONAS = { aro: 'AtRim', corta: 'ShortMidRange', larga: 'LongMidRange', esquina: 'Corner3', arco: 'Arc3' };
const pct = (x) => (x === undefined || x === null ? null : Math.round(1000 * x) / 10);

/** Se queda solo con las columnas que usa la web. */
const resumir = (f) => ({
  id: String(f.EntityId), nombre: f.Name, equipo: f.TeamAbbreviation, seg: f.SecondsPlayed, pj: f.GamesPlayed, pts: f.Points ?? 0,
  posOf: f.OffPoss, posDef: f.DefPoss, onOf: f.OnOffRtg ?? null, onDef: f.OnDefRtg ?? null, mm: f.PlusMinus ?? 0,
  zonas: Object.fromEntries(Object.entries(ZONAS).map(([k, z]) => [k, [f[`${z}FGM`] ?? 0, f[`${z}FGA`] ?? 0]])),
  asistidas2: pct(f.Assisted2sPct), asistidas3: pct(f.Assisted3sPct), calidadTiro: pct(f.ShotQualityAvg),
  ptsAsist: f.AssistPoints ?? 0, segunda: f.SecondChancePoints ?? 0, faltasRecibidas: f.FoulsDrawn ?? 0,
  cargas: (f['Charge Fouls Drawn'] ?? 0) + (f['Offensive Fouls Drawn'] ?? 0), perdidasVivas: f.LiveBallTurnovers ?? 0, robosPase: f.BadPassSteals ?? 0,
  asistAro: f.AtRimAssists ?? 0, asistTriple: (f.Corner3Assists ?? 0) + (f.Arc3Assists ?? 0),
});

/** Jugadores (máximo 500 filas: el servicio corta ahí), equipos y rivales de una temporada. */
export async function descargar(temporada) {
  const jugadores = await pedir(temporada, 'Player'); await esperar(PAUSA);
  const equipos = await pedir(temporada, 'Team'); await esperar(PAUSA);
  const rivales = await pedir(temporada, 'Opponent');
  return { fecha: new Date().toISOString(), temporada, jugadores: jugadores.map(resumir), equipos: equipos.map(resumir), rivales: rivales.map(resumir) };
}

/** Quintetos de un equipo con sus totales. */
export const quintetos = (temporada, idNba) => pedir(temporada, 'Lineup', `&TeamId=${idNba}`);
