# Predicción

Aquí se **aprende**; en `scripts/nba/lib/` se **usa**. El robot solo necesita los pesos ya aprendidos, así que esta
carpeta no hace falta para que la web funcione: sirve para repetir el aprendizaje cada verano y para comprobar las cifras.

| Carpeta | Qué hace |
|---|---|
| `partidos/` | Ganador, margen y total de puntos de cada partido |
| `jugadores/` | Puntos, rebotes, asistencias, triples, robos, tapones y pérdidas de cada jugador en cada partido |
| `temporada/` | Simulación de la temporada entera: puestos, eliminatorias, título y sorteo del draft |
| `curvas/` | Curvas de desarrollo: qué cabe esperar de cada jugador en las cinco temporadas siguientes |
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
| Ganador acertado | 67,86 % | 68,26 % |
| Brier (menos es mejor) | 0,2073 | 0,2058 |
| Error medio del margen | 10,26 puntos | 10,16 puntos |
| Error medio del total | 14,48 puntos | 14,26 puntos |

Está cerca del mercado y un poco por detrás. Apostando contra el hándicap habría acertado el 51,3 %, y para no perder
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

## Jugadores

**La idea.** Estadística = minutos esperados × lo que el jugador hace por minuto × lo que cambia ese partido.

1. **Por minuto.** Esta temporada, con más peso para lo reciente, mezclada con lo que traía de años anteriores. En el tiro se
   separan el volumen, que cambia deprisa, y el acierto, que necesita cientos de tiros para significar algo.
2. **Minutos.** Los 240 del equipo se reparten entre los que se espera que jueguen. El hueco de una baja lo llenan sobre
   todo los suplentes (`scripts/nba/lib/minutos.mjs`; lo comparten el robot y la web).
3. **El partido.** Lo que suele conceder el rival, el ritmo y el relevo: de lo que haría un ausente, sus compañeros recogen
   alrededor del 88 % de las asistencias, el 69 % de los rebotes y el 32 % de los triples. Está medido, no puesto a ojo.
4. **Los puntos** son los que se esperan del equipo, repartidos. Por eso un acta prevista suma siempre el marcador previsto.

Alrededor de cada cifra se da un rango, porque una noche suelta es muy ruidosa. La forma sale de cientos de miles de
actuaciones (`scripts/nba/lib/reparto.mjs`), y los porcentajes se cumplen: lo que decimos que pasa el 25 % de las veces
pasa el 25 %, y lo que decimos que pasa el 75 %, el 76 %.

**Examen** (jugadores de 20 minutos o más; error medio por partido):

| | 2016-17 a 2025-26: modelo | Media de la temporada | Diez últimos | 2026-27: modelo | Línea de DraftKings |
|---|---|---|---|---|---|
| Puntos | 5,04 | 5,21 | 5,26 | 4,95 | 4,89 |
| Rebotes | 2,01 | 2,05 | 2,08 | 2,01 | 2,00 |
| Asistencias | 1,49 | 1,53 | 1,55 | 1,59 | 1,60 |
| Triples | 0,99 | 1,00 | 1,02 | 1,09 | 1,13 |
| Robos | 0,77 | 0,79 | 0,81 | 0,83 | 0,90 |
| Tapones | 0,57 | 0,57 | 0,58 | 0,81 | 0,89 |

Las dos últimas columnas miran solo los jugadores con línea (310 partidos, hasta el 25 de diciembre de 2026) y solo las
líneas que ya no cambiaron tras empezar el partido. En porcentajes (Brier) hay empate en triples, robos y tapones, y
DraftKings es algo mejor en puntos, rebotes y asistencias. Cuando no estamos de acuerdo, la verdad queda más cerca de ellos.

```sh
node prediccion/jugadores/lineas.mjs 2026-10-01     # líneas de DraftKings, solo para comparar
node prediccion/jugadores/aprender.mjs --guardar    # examen y pesos (después de repetir los de partidos)
```

El robot apunta en `datos/<temporada>/pronosticos-jugadores.json` lo último que se dijo de cada jugador antes de empezar, y
publica los partidos ya jugados en `public/data/temporadas/<temporada>/pronosticos-jugadores/<mes>.json`, junto a lo que hizo.

## Temporada

El robot juega 20.000 veces todo lo que queda, con los pronósticos de cada partido, los desempates de la NBA, el play-in,
las eliminatorias y el sorteo. El simulador es `scripts/nba/lib/simulacion.mjs` y lo comparten el robot y la web.

**La clave es admitir lo que no se sabe.** Un pronóstico para abril no vale lo mismo que uno para mañana: hay lesiones,
traspasos y equipos que cambian. En cada simulación cada equipo recibe un desvío propio que crece con los días. Su tamaño
no está puesto a ojo: sale de congelar los pronósticos en siete momentos de 14 temporadas pasadas y medir cuánto fallaron.

**Examen** (2011-12 a 2025-26, sin 2019-20, que se paró en marzo):

| Partidos jugados | Error medio, en victorias | Si cada equipo siguiera igual | Balances dentro del rango del 80 % | Probabilidad que se daba al campeón |
|---|---|---|---|---|
| 0 | 6,7 | 9,9 | 81 % | 23 % |
| 10 | 5,4 | 8,8 | 84 % | 27 % |
| 31 | 4,2 | 5,0 | 84 % | 25 % |
| 55 | 2,3 | 2,5 | 85 % | 32 % |

Los ajustes del simulador (`DERIVA`, `RECORTE` y `PLAYOFFS`) se midieron con estas mismas temporadas, así que en una nueva
cabe esperar un fallo algo mayor. Con 14 campeones, la probabilidad de título es la parte menos segura.

```sh
node prediccion/temporada/examinar.mjs --guardar   # mide los ajustes y repite el examen
node prediccion/temporada/rellenar.mjs             # evolución de la temporada en curso, semana a semana, desde el primer día
```

**Cada verano** hay que añadir una línea en `scripts/nba/lib/sorteo-limites.json`: las franquicias que no pueden elegir
primeras (eligieron primeras el año anterior) o entre las cinco primeras (lo hicieron los dos años anteriores).

El robot escribe `public/data/temporadas/<temporada>/proyecciones.json` y añade un punto al día en `proyecciones-historia.json`.
Los puntos marcados con un 1 se calcularon después, con lo que se sabía cada día.

## Curvas de desarrollo

**La idea.** Se buscan, entre las 11.381 temporadas de jugador desde 1996-97, las 60 que más se parecían a la de hoy: nivel (BPM),
minutos, edad, tiro, pase, rebote, defensa, experiencia y si iba hacia arriba o hacia abajo. Cada una es una **carrera posible**: a
nuestro jugador se le suman los cambios que tuvo el otro después. La media es la curva; lo que se separan, el rango; y cuántos
perdieron su sitio, el riesgo. La cuenta está en `scripts/nba/lib/curvas.mjs` y la comparten el robot, la web y el examen.

Se probaron también una regresión y un modelo de árboles con los mismos datos: aciertan igual (diferencias de menos del 1 %) y no
se pueden explicar señalando a nadie. Por eso se eligieron los parecidos.

**El nivel de hoy no es la cifra de hoy.** Cuentan las tres últimas temporadas y se tira un poco hacia el jugador corriente cuando hay
pocos minutos. Las cifras se comparan con la media de la liga de cada año, porque hoy se anota y se tira de tres mucho más.

**Examen** (4.071 proyecciones desde el final de las temporadas 2015-16 a 2024-25, cada una solo con lo que se sabía ese día):

| Error medio | +1 temporada | Si nada cambiara | +3 | Si nada cambiara | +5 | Si nada cambiara |
|---|---|---|---|---|---|---|
| Impacto (BPM) | 1,27 | 1,47 | 1,52 | 1,91 | 1,70 | 2,23 |
| Victorias que añade | 1,43 | 1,70 | 1,49 | 2,06 | 1,29 | 2,29 |
| Minutos por partido | 3,2 | 3,6 | 4,1 | 5,0 | 4,7 | 5,7 |
| Puntos por partido | 2,25 | 2,48 | 3,25 | 3,78 | 3,97 | 4,62 |
| Rebotes por partido | 0,78 | 0,85 | 1,03 | 1,21 | 1,15 | 1,42 |
| Asistencias por partido | 0,62 | 0,67 | 0,86 | 1,00 | 1,00 | 1,17 |

El rango contiene entre el 78 % y el 88 % de los casos (se busca el 80 %). «Seguirá en una rotación»: cuando decimos 25 %, pasa el
22 %; cuando decimos 75 %, el 75 %. Las dos correcciones de esas probabilidades se aprendieron con temporadas anteriores a 2015-16. La
anchura de los rangos sí se ajustó mirando estas mismas temporadas.

**Lo que no ve:** lesiones, contratos, el puesto en el draft o un cambio de equipo. Sus mayores fallos son los que cabría esperar:
Gilgeous-Alexander tras 2021-22, Jokić tras 2017-18 o Brunson tras 2020-21 por abajo; Simmons, Isaiah Thomas o Curry y Durant antes
de sus lesiones por arriba.

```sh
node prediccion/curvas/examinar.mjs --guardar   # examen (scripts/nba/lib/examen-curvas.json, que enseña la web)
node prediccion/curvas/examinar.mjs --ajustar   # además vuelve a aprender las dos correcciones
```

La historia sale de `scripts/nba/historico/indices.mjs` (`public/data/temporadas/curvas.json`); el robot la rehace al empezar cada
temporada y calcula a diario `desarrollo.json` con la proyección de toda la liga.

## Premios

`instantaneas.mjs` reconstruye cómo iba cada temporada en varios momentos y `aprender.py --guardar` aprende de las
votaciones reales de 1996-97 a 2025-26. Los pesos van a `scripts/nba/lib/pesos-premios.json`.

Cada premio se mira por **facetas** (producción, impacto avanzado, el equipo con y sin él, defensa, victorias, disponibilidad...). Dentro
de una faceta todas las estadísticas pesan igual y los votos deciden cuánto pesa cada faceta, siempre a favor. Con 30 votaciones, dejar
suelta cada estadística acierta menos en temporadas no vistas. Las calcula `scripts/nba/lib/impacto.mjs`, el mismo código para el
entrenamiento y para el robot: el on/off y el balance con y sin cada jugador salen del más/menos de las actas, que está desde 1996-97.

Pérdida media dejando fuera cada temporada (menos es mejor), y veces que ganó el favorito sumando nueve momentos de cada temporada:

| Premio | Fórmula anterior | Con facetas |
|---|---|---|
| MVP | 1,361 · 147 de 270 | 1,302 · 148 de 270 |
| Mejor defensor | 2,316 · 108 de 268 | 2,250 · 128 de 268 |
| Sexto hombre | 1,384 · 143 de 270 | 1,361 · 149 de 270 |
| Novato | 0,819 · 177 de 231 | 0,810 · 173 de 231 |
| Mayor mejora | 2,581 · 82 de 261 | 2,442 · 86 de 261 |

Las facetas se eligieron mirando estas mismas pruebas, así que la mejora real será algo menor. Probado y descartado: el premio del año
anterior en el MVP, la mejora del equipo, y los puntos encajados con y sin él para el defensor (no acierta más).

**Tiros punteados, balones divididos, desvíos y faltas en ataque provocadas** (`leaguehustlestatsplayer`): probados el 2026-12-26 con los
datos finales de 2021-22 a 2025-26 que hay en `SIMULATOR_BACKEND/omni_core/data/gold`, añadidos a la fórmula y juzgando cada temporada con
pesos que no la habían visto. No entran, porque todos empeoran la pérdida del ganador (2,352 sin ellos):

| Se añade | Pérdida | | Se añade | Pérdida |
|---|---|---|---|---|
| Balones divididos | 2,390 | | Punteados y divididos | 2,546 |
| Desvíos | 2,401 | | Los cuatro | 2,719 |
| Faltas en ataque | 2,476 | | Punteados sobre lo esperado | 2,400 |
| Tiros punteados | 2,502 | | | |

Son solo cinco votaciones, y de 2025-26 se conoce solo el ganador: basta para no añadirlos, no para decir que no importan. El acierto permitido
(`leaguedashptdefend`) no se ha probado por falta de datos. El servidor de la NBA no respondió a nuestras peticiones automáticas ese día.

## Medias finales de cada jugador

`node prediccion/jugadores/final.mjs --guardar` aprende y examina con qué medias acabará cada jugador (`scripts/nba/lib/final.mjs`,
pesos en `pesos-final.json`), partiendo de lo que lleva y de lo que se espera de los partidos que le quedan.

## Contratos y traspasos

`scripts/nba/lib/gerencia.mjs` no aprende nada nuevo: junta lo anterior. `traspaso.mjs` son las reglas salariales y `despacho.mjs` publica
`contratos.json` y `traspasos.json`. La web usa los mismos archivos para comprobar los traspasos que invente el usuario.

- **Lo que vale un jugador** es el salario mínimo más sus victorias (`desarrollo.mjs`) a precio de mercado: todo lo que paga la liga por
  encima del mínimo, entre todas las victorias que aportan sus jugadores.
- **Lo que mejora un equipo** es la media de dos medidas: el modelo de partidos con los minutos repartidos de nuevo y las victorias que
  aporta cada jugador. En jugadores de rol no siempre coinciden, y con una sola salían traspasos exagerados.
- **Una idea** tiene que ser legal, compensar a los dos equipos según su momento y tener una razón que se pueda explicar.

Lo que es criterio nuestro, y no está medido con datos, está arriba del archivo: cuánto pesa ganar hoy según el momento del equipo, el
valor de las rondas del draft y quién es intocable. **No hay examen:** a diferencia del resto, no se ha comprobado contra traspasos reales.

**Mantenimiento.** ESPN da a diario casi todos los salarios. Lo que no trae (fichajes recientes, vetos, fechas, límites) está en
`scripts/nba/lib/contratos.json`, leído a mano en Hoops Rumors, con la fecha en `revisado`. Hay que repasarlo tras el cierre del mercado y
rehacerlo cada verano: si es de otra temporada, el robot deja de publicar contratos en lugar de enseñar datos viejos.
