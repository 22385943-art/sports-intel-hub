/** Los 30 equipos: identificador de la NBA, siglas de la NBA, siglas e id de ESPN, y encuadre. */
const T = (nba, abbr, espnId, espn, nombre, conferencia, division) => ({ id: String(nba), abbr, espnId: String(espnId), espn, nombre, conferencia, division });

export const EQUIPOS = [
  T(1610612737, 'ATL', 1, 'ATL', 'Atlanta Hawks', 'East', 'Southeast'),
  T(1610612738, 'BOS', 2, 'BOS', 'Boston Celtics', 'East', 'Atlantic'),
  T(1610612751, 'BKN', 17, 'BKN', 'Brooklyn Nets', 'East', 'Atlantic'),
  T(1610612766, 'CHA', 30, 'CHA', 'Charlotte Hornets', 'East', 'Southeast'),
  T(1610612741, 'CHI', 4, 'CHI', 'Chicago Bulls', 'East', 'Central'),
  T(1610612739, 'CLE', 5, 'CLE', 'Cleveland Cavaliers', 'East', 'Central'),
  T(1610612742, 'DAL', 6, 'DAL', 'Dallas Mavericks', 'West', 'Southwest'),
  T(1610612743, 'DEN', 7, 'DEN', 'Denver Nuggets', 'West', 'Northwest'),
  T(1610612765, 'DET', 8, 'DET', 'Detroit Pistons', 'East', 'Central'),
  T(1610612744, 'GSW', 9, 'GS', 'Golden State Warriors', 'West', 'Pacific'),
  T(1610612745, 'HOU', 10, 'HOU', 'Houston Rockets', 'West', 'Southwest'),
  T(1610612754, 'IND', 11, 'IND', 'Indiana Pacers', 'East', 'Central'),
  T(1610612746, 'LAC', 12, 'LAC', 'LA Clippers', 'West', 'Pacific'),
  T(1610612747, 'LAL', 13, 'LAL', 'Los Angeles Lakers', 'West', 'Pacific'),
  T(1610612763, 'MEM', 29, 'MEM', 'Memphis Grizzlies', 'West', 'Southwest'),
  T(1610612748, 'MIA', 14, 'MIA', 'Miami Heat', 'East', 'Southeast'),
  T(1610612749, 'MIL', 15, 'MIL', 'Milwaukee Bucks', 'East', 'Central'),
  T(1610612750, 'MIN', 16, 'MIN', 'Minnesota Timberwolves', 'West', 'Northwest'),
  T(1610612740, 'NOP', 3, 'NO', 'New Orleans Pelicans', 'West', 'Southwest'),
  T(1610612752, 'NYK', 18, 'NY', 'New York Knicks', 'East', 'Atlantic'),
  T(1610612760, 'OKC', 25, 'OKC', 'Oklahoma City Thunder', 'West', 'Northwest'),
  T(1610612753, 'ORL', 19, 'ORL', 'Orlando Magic', 'East', 'Southeast'),
  T(1610612755, 'PHI', 20, 'PHI', 'Philadelphia 76ers', 'East', 'Atlantic'),
  T(1610612756, 'PHX', 21, 'PHX', 'Phoenix Suns', 'West', 'Pacific'),
  T(1610612757, 'POR', 22, 'POR', 'Portland Trail Blazers', 'West', 'Northwest'),
  T(1610612758, 'SAC', 23, 'SAC', 'Sacramento Kings', 'West', 'Pacific'),
  T(1610612759, 'SAS', 24, 'SA', 'San Antonio Spurs', 'West', 'Southwest'),
  T(1610612761, 'TOR', 28, 'TOR', 'Toronto Raptors', 'East', 'Atlantic'),
  T(1610612762, 'UTA', 26, 'UTAH', 'Utah Jazz', 'West', 'Northwest'),
  T(1610612764, 'WAS', 27, 'WSH', 'Washington Wizards', 'East', 'Southeast'),
];

export const porIdNba = new Map(EQUIPOS.map((e) => [e.id, e]));
export const porAbbr = new Map(EQUIPOS.map((e) => [e.abbr, e]));
export const porIdEspn = new Map(EQUIPOS.map((e) => [e.espnId, e]));
