/**
 * Comprueba qué fuentes de datos responden para la temporada en curso.
 * Uso: npm run datos:fuentes
 * No guarda nada: solo informa. En GitHub Actions deja una anotación por fuente.
 */
const hoy = new Date();
const finTemporada = hoy.getUTCMonth() >= 8 ? hoy.getUTCFullYear() + 1 : hoy.getUTCFullYear();
const TEMPORADA = `${finTemporada - 1}-${String(finTemporada % 100).padStart(2, '0')}`;
const EN_ACTIONS = !!process.env.GITHUB_ACTIONS;

const NBA = {
  Accept: 'application/json, text/plain, */*',
  Origin: 'https://www.nba.com',
  Referer: 'https://www.nba.com/',
  'x-nba-stats-origin': 'stats',
  'x-nba-stats-token': 'true',
};
const comun = `LastNGames=0&LeagueID=00&Month=0&OpponentTeamID=0&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlusMinus=N&Rank=N&Season=${TEMPORADA}&SeasonType=Regular%20Season&TeamID=0`;
const S = 'https://stats.nba.com/stats';

const FUENTES = [
  ['espn-clasificacion', `https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=${finTemporada}`],
  ['espn-jugadores', `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?season=${finTemporada}&seasontype=2&limit=50`],
  ['pbpstats-jugadores', `https://api.pbpstats.com/get-totals/nba?Season=${TEMPORADA}&SeasonType=Regular%2BSeason&Type=Player`],
  ['nba-clasificacion', `${S}/leaguestandingsv3?LeagueID=00&Season=${TEMPORADA}&SeasonType=Regular%20Season`, NBA],
  ['nba-esfuerzo', `${S}/leaguehustlestatsplayer?${comun}`, NBA],
  ['nba-defensa-tiro', `${S}/leaguedashptdefend?DefenseCategory=Overall&PlayerPosition=&${comun}`, NBA],
  ['nba-sinergias', `${S}/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=Isolation&PlayerOrTeam=P&SeasonType=Regular%20Season&SeasonYear=${TEMPORADA}&TypeGrouping=offensive`, NBA],
  ['nba-cdn-calendario', 'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json', { Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com' }],
];

const probar = async ([nombre, url, cabeceras = {}]) => {
  const t = Date.now();
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', ...cabeceras },
      signal: AbortSignal.timeout(25_000),
    });
    const texto = await r.text();
    const filas = r.ok && texto.startsWith('{') ? (JSON.parse(texto).resultSets?.[0]?.rowSet?.length ?? '') : '';
    return { nombre, ok: r.ok, detalle: `HTTP ${r.status}, ${Math.round(texto.length / 1024)} KB${filas === '' ? '' : `, ${filas} filas`}, ${Date.now() - t} ms` };
  } catch (e) {
    return { nombre, ok: false, detalle: `${e.name}: ${e.message} (${Date.now() - t} ms)` };
  }
};

console.log(`Temporada ${TEMPORADA}`);
const resultados = await Promise.all(FUENTES.map(probar));
for (const r of resultados) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.nombre.padEnd(22)} ${r.detalle}`);
  if (EN_ACTIONS) console.log(`::notice title=${r.nombre}::${r.ok ? 'OK' : 'FALLA'} · ${r.detalle}`);
}
