# Prototipo de predicción (25-dic-2026)

Los scripts con los que se midió si era posible predecir partidos de la NBA con
un nivel parecido al de Las Vegas. Se guardan tal cual se usaron, como registro
del experimento. La versión que alimenta la web vive un nivel más arriba.

## Resultado medido

10.655 partidos de temporada regular, de 2016-17 a 2025-26. Cada temporada se
predice entrenando solo con las anteriores.

| Método | Ganadores acertados | Brier | Error del margen |
|---|---|---|---|
| Siempre gana el local | 56,48 % | | |
| Solo fuerza de equipo | 65,97 % | | |
| Red neuronal (MLP) | 65,79 % | | |
| XGBoost | 66,70 % | | |
| Modelo lineal con jugadores disponibles | 67,29 % | 0,2094 | 10,30 |
| Línea de cierre de Las Vegas | 68,27 % | 0,2053 | 10,10 |

Sin saber las bajas del día, el modelo lineal acierta el 67,00 %. Apostando
contra el hándicap habría acertado el 50,2 %; hace falta el 52,4 % para no perder.

## Orden de ejecución

1. `00_cargar.py`, `04_partidos.py`, `04b_2022.py`: actas de Kaggle y omni_core a tablas.
2. `06_features.py`: fuerza de cada equipo antes de cada partido.
3. `08_jugadores.py`: estado de cada jugador antes de cada partido.
4. `09_modelo.py`: modelo lineal. `10_ml.py`: XGBoost y red neuronal.
5. `07_cuotas.py`, `07b_signo.py`, `11_vegas.py`: comparación con la línea de cierre.
6. `12_props.py`: estadísticas individuales. `13_victorias.py`: victorias de temporada.
7. `fuga/`: pruebas de que el modelo no usa información del futuro.
8. `01_wpr*.mjs`, `02_eval_wpr.py`, `03_*.mjs`: examen del motor de proyecciones de la web.
   Necesitan `wpr_src.mjs`, una copia de `scripts/buildProjections.mjs` que exporta
   `projectMetric` y no ejecuta `main()`.

Los datos no se incluyen. Las actas son las de `data/` (fuera de git). Las cuotas
salen de estos dos repositorios públicos:

- https://github.com/flancast90/sportsbookreview-scraper (hasta 2021-22)
- https://github.com/kyleskom/NBA-Machine-Learning-Sports-Betting (desde 2022-23)
