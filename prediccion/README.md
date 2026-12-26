# Predicción

Aquí se **aprende**; en `scripts/nba/lib/` se **usa**. El robot solo necesita los pesos ya aprendidos, así que esta
carpeta no hace falta para que la web funcione: sirve para repetir el aprendizaje cada verano y para comprobar las cifras.

| Carpeta | Qué hace |
|---|---|
| `partidos/` | Ganador, margen y total de puntos de cada partido |
| `premios/` | Carrera por los premios individuales |
| `prototipo/` | Primeras pruebas de viabilidad (diciembre de 2026). Se conservan como referencia; nada las usa |
| `datos/` | Material pesado o de terceros. No se sube a GitHub |

## Partidos

**La idea en tres pasos.** (1) Cada equipo tiene una fuerza en ataque, en defensa y un ritmo que se corrigen tras cada
partido. (2) Cada jugador tiene lo que hace por minuto, los minutos que se le esperan y un valor propio sacado de su
más/menos. (3) Una fórmula lineal, aprendida con partidos reales, pesa todo eso junto con la cancha, el descanso, los
viajes y las bajas. El motor está en `scripts/nba/lib/prediccion.mjs`: el mismo código recorre el pasado, se examina y
pronostica en directo, y por eso un pronóstico no puede usar nada posterior al partido.

**No aprende de las casas de apuestas.** Sus líneas de cierre solo sirven para comparar.

**Examen** (cada temporada de 2016-17 a 2025-26, pronosticada solo con las anteriores; 11.275 partidos con línea):

| | Este modelo | Línea de cierre |
|---|---|---|
| Ganador acertado | 67,87 % | 68,26 % |
| Brier (menos es mejor) | 0,2076 | 0,2058 |
| Error medio del margen | 10,27 puntos | 10,16 puntos |
| Error medio del total | 14,49 puntos | 14,26 puntos |

Está cerca del mercado y un poco por detrás. Apostando contra el hándicap habría acertado el 51,5 %, y para no perder
hace falta el 52,4 %: **no es una herramienta para apostar**, y la web lo dice.

### Repetir el aprendizaje (una vez al año, en verano)

```sh
python scripts/nba/historico/exportar_partidos.py    # datos/historico: partidos y eliminatorias desde 1996-97
python prediccion/partidos/cuotas.py <nba_archive_10Y.json> <OddsData.sqlite>   # líneas de cierre, solo para comparar
node prediccion/partidos/partes.mjs 2025-12-22 2027-06-30   # partes oficiales de lesiones (uno por día, sin prisa)
node prediccion/partidos/disponibilidad.mjs --guardar       # cuántas veces juega un «questionable», un «probable»...
node prediccion/partidos/aprender.mjs --guardar             # examen, pesos y estado de partida
npm run test:datos
```

Para incluir una temporada nueva hay que subir `ULTIMA` en `aprender.mjs`. Si nadie lo hace, el robot sigue
funcionando: al empezar cada temporada arrastra él solo la fuerza de equipos y jugadores, con los pesos anteriores.

### Archivos que salen de aquí

- `scripts/nba/lib/pesos-partidos.json`: la fórmula y el resultado del examen.
- `scripts/nba/lib/disponibilidad.json`: cuántas veces jugó cada categoría del parte oficial.
- `datos/prediccion/estado-<temporada>.json`: fuerza de equipos y jugadores al acabar una temporada.

El robot escribe `datos/<temporada>/pronosticos.json` (lo último que se dijo de cada partido antes de empezar; no se toca
después) y `public/data/temporadas/<temporada>/pronosticos.json` (lo que lee la web).

## Premios

`instantaneas.mjs` reconstruye cómo iba cada temporada en varios momentos y `aprender.py --guardar` aprende de las
votaciones reales de 1996-97 a 2025-26. Los pesos van a `scripts/nba/lib/pesos-premios.json`.
