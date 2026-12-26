/** Las 30 franquicias: identificador de la NBA, siglas, nombre, conferencia y división. */
export interface Franchise { id: string; abbr: string; name: string; conference: "East" | "West"; division: string }
const T = (id: number, abbr: string, name: string, conference: "East" | "West", division: string): Franchise => ({ id: String(id), abbr, name, conference, division });

export const FRANCHISES: Franchise[] = [
  T(1610612737, "ATL", "Atlanta Hawks", "East", "Southeast"), T(1610612738, "BOS", "Boston Celtics", "East", "Atlantic"), T(1610612751, "BKN", "Brooklyn Nets", "East", "Atlantic"),
  T(1610612766, "CHA", "Charlotte Hornets", "East", "Southeast"), T(1610612741, "CHI", "Chicago Bulls", "East", "Central"), T(1610612739, "CLE", "Cleveland Cavaliers", "East", "Central"),
  T(1610612742, "DAL", "Dallas Mavericks", "West", "Southwest"), T(1610612743, "DEN", "Denver Nuggets", "West", "Northwest"), T(1610612765, "DET", "Detroit Pistons", "East", "Central"),
  T(1610612744, "GSW", "Golden State Warriors", "West", "Pacific"), T(1610612745, "HOU", "Houston Rockets", "West", "Southwest"), T(1610612754, "IND", "Indiana Pacers", "East", "Central"),
  T(1610612746, "LAC", "LA Clippers", "West", "Pacific"), T(1610612747, "LAL", "Los Angeles Lakers", "West", "Pacific"), T(1610612763, "MEM", "Memphis Grizzlies", "West", "Southwest"),
  T(1610612748, "MIA", "Miami Heat", "East", "Southeast"), T(1610612749, "MIL", "Milwaukee Bucks", "East", "Central"), T(1610612750, "MIN", "Minnesota Timberwolves", "West", "Northwest"),
  T(1610612740, "NOP", "New Orleans Pelicans", "West", "Southwest"), T(1610612752, "NYK", "New York Knicks", "East", "Atlantic"), T(1610612760, "OKC", "Oklahoma City Thunder", "West", "Northwest"),
  T(1610612753, "ORL", "Orlando Magic", "East", "Southeast"), T(1610612755, "PHI", "Philadelphia 76ers", "East", "Atlantic"), T(1610612756, "PHX", "Phoenix Suns", "West", "Pacific"),
  T(1610612757, "POR", "Portland Trail Blazers", "West", "Northwest"), T(1610612758, "SAC", "Sacramento Kings", "West", "Pacific"), T(1610612759, "SAS", "San Antonio Spurs", "West", "Southwest"),
  T(1610612761, "TOR", "Toronto Raptors", "East", "Atlantic"), T(1610612762, "UTA", "Utah Jazz", "West", "Northwest"), T(1610612764, "WAS", "Washington Wizards", "East", "Southeast"),
];

export const byAbbr = new Map(FRANCHISES.map((t) => [t.abbr, t]));
export const byId = new Map(FRANCHISES.map((t) => [t.id, t]));
/** Siglas que ya no existen. Llevan a la franquicia actual para enlazar, pero nunca muestran el escudo de otra época. */
export const DEFUNCT: Record<string, string> = { SEA: "OKC", NJN: "BKN", VAN: "MEM", NOH: "NOP", NOK: "NOP", CHH: "CHA" };

/** Un color por equipo que se vea bien sobre fondo oscuro. Solo adorna: nunca es la única forma de distinguir dos cosas. */
const COLORS: Record<string, string> = {
  ATL: "#E03A3E", BOS: "#1FA35B", BKN: "#C9CED6", CHA: "#1CA3B8", CHI: "#E0344F", CLE: "#C0395F", DAL: "#2F9BE0", DEN: "#FEC524", DET: "#E23B4E", GSW: "#4C82E8",
  HOU: "#E0344F", IND: "#FDBB30", LAC: "#E23B4E", LAL: "#FDB927", MEM: "#7399C6", MIA: "#E0385C", MIL: "#2E9E5B", MIN: "#78BE20", NOP: "#B8A06F", NYK: "#F58426",
  OKC: "#2E9BE6", ORL: "#2E93E0", PHI: "#3C8DE0", PHX: "#E56020", POR: "#E03A3E", SAC: "#9A6BD0", SAS: "#C4CED4", TOR: "#E0344F", UTA: "#F9A01B", WAS: "#E8485A",
};
export const teamColor = (abbr?: string | null) => COLORS[DEFUNCT[abbr ?? ""] ?? abbr ?? ""] ?? "#94a3b8";

const ESPN_LOGO: Record<string, string> = { NOP: "no", GSW: "gs", SAS: "sa", NYK: "ny", WAS: "wsh", UTA: "utah" };
/** Escudo del equipo. Para los que ya no existen, una chapa con sus siglas. */
export function teamLogo(abbr?: string | null): string {
  const a = (abbr ?? "").toUpperCase();
  if (byAbbr.has(a)) return `https://a.espncdn.com/i/teamlogos/nba/500/${ESPN_LOGO[a] ?? a.toLowerCase()}.png`;
  const text = /^[A-Z]{2,4}$/.test(a) ? a : "NBA";
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#1e293b" stroke="#475569" stroke-width="3"/><text x="50" y="60" font-family="Arial,sans-serif" font-size="28" font-weight="800" fill="#e2e8f0" text-anchor="middle">${text}</text></svg>`)}`;
}

const SILHOUETTE = "https://cdn.nba.com/headshots/nba/latest/260x190/fallback.png";
/** Foto del jugador. Los identificadores que empiezan por «e» son de ESPN: aún no se conoce el de la NBA. */
export function playerPhoto(id?: string | number | null, large = false): string {
  const s = String(id ?? "").trim();
  if (/^e\d+$/.test(s)) return `https://a.espncdn.com/i/headshots/nba/players/full/${s.slice(1)}.png`;
  return /^\d+$/.test(s) && s !== "0" ? `https://cdn.nba.com/headshots/nba/latest/${large ? "1040x760" : "260x190"}/${s}.png` : SILHOUETTE;
}
