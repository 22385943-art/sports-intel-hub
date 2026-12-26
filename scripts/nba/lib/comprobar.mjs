/** Comprobaciones antes de publicar. Devuelve la lista de lo que no cuadra (vacía si todo está bien). */
export function comprobar({ jugadores, equipos, liga }, { tabla, partidos, pos, equipos: cuantos = 30 }) {
  const fallos = [], exigir = (ok, texto) => { if (!ok) fallos.push(texto); };
  const mediaPJ = (2 * partidos) / 30, r = (x, n = 2) => Number(x).toFixed(n);

  exigir(equipos.length === cuantos, `hay ${equipos.length} equipos en vez de ${cuantos}`);
  exigir(jugadores.length >= Math.min(400, 200 + 20 * mediaPJ), `solo hay ${jugadores.length} jugadores`);
  exigir(new Set(jugadores.map((j) => j.id)).size === jugadores.length, 'hay jugadores repetidos');

  if (tabla) {
    const dif = tabla.map((f) => { const e = equipos.find((x) => x.abbreviation === f.equipo); return { ...f, nuestro: e ? `${e.wins}-${e.losses}` : 'falta', n: e ? Math.abs(e.wins - f.v) + Math.abs(e.losses - f.d) : 99 }; }).filter((x) => x.n);
    // Con un partido recién acabado las dos fuentes pueden ir desfasadas un momento.
    exigir(dif.length <= 4 && dif.every((x) => x.n <= 1), `el balance no coincide con la clasificación oficial: ${dif.map((x) => `${x.equipo} ${x.nuestro} frente a ${x.v}-${x.d}`).join(', ')}`);
  }

  const numeros = (o, ruta) => Object.entries(o).forEach(([k, v]) => { if (typeof v === 'number' && !Number.isFinite(v)) fallos.push(`valor imposible en ${ruta}.${k}`); else if (v && typeof v === 'object') numeros(v, `${ruta}.${k}`); });
  for (const j of jugadores) numeros(j, j.name);
  for (const e of equipos) numeros(e, e.abbreviation);
  exigir(jugadores.every((j) => j.name && j.teamId), 'hay jugadores sin nombre o sin equipo');

  // Coherencia interna: las victorias repartidas a los jugadores tienen que parecerse a las reales, y el BPM medio de la liga es 0.
  const ws = jugadores.reduce((s, j) => s + (j.adv.ws ?? 0), 0);
  exigir(Math.abs(ws / partidos - 1) < 0.12, `las Win Shares suman ${r(ws, 0)} y se han jugado ${partidos} partidos`);
  const min = jugadores.reduce((s, j) => s + j.stats.min, 0), bpm = jugadores.reduce((s, j) => s + j.adv.bpm * j.stats.min, 0) / min;
  exigir(Math.abs(bpm) < 0.3, `el BPM medio de la liga es ${r(bpm)} y debería ser 0`);
  exigir(liga.offRtg > 95 && liga.offRtg < 130 && liga.pace > 80 && liga.pace < 115, `eficiencia (${liga.offRtg}) o ritmo (${liga.pace}) de la liga fuera de lo posible`);
  exigir(jugadores.every((j) => j.stats.mpg <= 48 && (j.stats.fgPct === null || j.stats.fgPct <= 100) && j.rating.ovr >= 40 && j.rating.ovr <= 99), 'hay minutos, porcentajes o notas imposibles');

  if (pos) {
    // Las dos fuentes cuentan lo mismo: puntos por partido de cada equipo.
    const mal = pos.equipos.map((e) => { const n = equipos.find((x) => x.abbreviation === e.equipo); return { e: e.equipo, a: n?.ppg ?? 0, b: e.pts / e.pj, pj: e.pj, n: n?.gp ?? 0 }; }).filter((x) => x.pj === x.n && Math.abs(x.a - x.b) > 0.15);
    exigir(!mal.length, `ESPN y pbpstats no coinciden en puntos: ${mal.map((x) => `${x.e} ${r(x.a, 1)}/${r(x.b, 1)}`).join(', ')}`);
  }
  return fallos;
}
