/** Datos en directo: marcadores, clasificación y actas, pedidos a ESPN desde el navegador. */
const SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const STANDINGS = "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings";

/** Siglas de ESPN que no coinciden con las de la NBA. */
const TO_NBA: Record<string, string> = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
export const nbaAbbr = (espn: string) => TO_NBA[espn] ?? espn;

export async function getJSON<T = any>(url: string, timeoutMs = 12_000): Promise<T> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Día de la NBA (hora de la costa este) en formato AAAA-MM-DD. De madrugada en Europa sigue siendo el día anterior. */
export const nbaDay = (date: Date | string = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(date));

export const fetchScoreboard = (day: string) => getJSON(`${SITE}/scoreboard?dates=${day.replace(/-/g, "")}&limit=100`);
export const fetchSummary = (gameId: string) => getJSON(`${SITE}/summary?event=${gameId}`, 20_000);
export const fetchStandingsRaw = () => getJSON(STANDINGS);
export const fetchPlayerBio = (espnId: string) => getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${espnId}/bio`);
export const fetchPlayerGameLog = (espnId: string, seasonEnd: number) => getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${espnId}/gamelog?season=${seasonEnd}`);
export const fetchTeamSchedule = (espnAbbr: string, seasonEnd: number) => getJSON(`${SITE}/teams/${espnAbbr}/schedule?season=${seasonEnd}&seasontype=2`);
export const espnAbbr = (nba: string) => (Object.entries(TO_NBA).find(([, v]) => v === nba)?.[0] ?? nba).toLowerCase();
