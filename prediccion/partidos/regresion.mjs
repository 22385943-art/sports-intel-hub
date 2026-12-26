/** Regresión lineal con penalización (ridge) sobre columnas normalizadas. X: filas; w: peso de cada fila. Devuelve los pesos por unidad de cada columna. */
export function ridge(X, y, lam, w) {
  const n = X.length, p = X[0].length, m = new Float64Array(p), s = new Float64Array(p); let sw = 0, my = 0;
  for (let i = 0; i < n; i++) { const wi = w ? w[i] : 1; sw += wi; my += wi * y[i]; for (let j = 0; j < p; j++) m[j] += wi * X[i][j]; }
  my /= sw; for (let j = 0; j < p; j++) m[j] /= sw;
  for (let i = 0; i < n; i++) { const wi = w ? w[i] : 1; for (let j = 0; j < p; j++) s[j] += wi * (X[i][j] - m[j]) ** 2; }
  for (let j = 0; j < p; j++) s[j] = Math.sqrt(s[j] / sw) + 1e-9;
  const A = Array.from({ length: p }, () => new Float64Array(p)), b = new Float64Array(p), z = new Float64Array(p);
  for (let i = 0; i < n; i++) {
    const wi = w ? w[i] : 1, e = wi * (y[i] - my);
    for (let j = 0; j < p; j++) z[j] = (X[i][j] - m[j]) / s[j];
    for (let j = 0; j < p; j++) { b[j] += z[j] * e; const Aj = A[j], zj = wi * z[j]; for (let k = j; k < p; k++) Aj[k] += zj * z[k]; }
  }
  for (let j = 0; j < p; j++) { for (let k = 0; k < j; k++) A[j][k] = A[k][j]; A[j][j] += lam; }
  for (let j = 0; j < p; j++) for (let k = 0; k <= j; k++) { let v = A[j][k]; for (let l = 0; l < k; l++) v -= A[j][l] * A[k][l]; A[j][k] = j === k ? Math.sqrt(v) : v / A[k][k]; } // Cholesky
  const u = new Float64Array(p);
  for (let j = 0; j < p; j++) { let v = b[j]; for (let k = 0; k < j; k++) v -= A[j][k] * u[k]; u[j] = v / A[j][j]; }
  for (let j = p - 1; j >= 0; j--) { let v = u[j]; for (let k = j + 1; k < p; k++) v -= A[k][j] * u[k]; u[j] = v / A[j][j]; }
  const c = Array.from(u, (v, j) => v / s[j]), c0 = my - c.reduce((t, v, j) => t + v * m[j], 0);
  return { c, c0, f: (x) => { let t = c0; for (let j = 0; j < p; j++) t += c[j] * x[j]; return t; } };
}

/** Regresión logística por el método de Newton. X: filas con todas sus columnas, también la constante; y: 0 o 1. Devuelve los pesos. */
export function logistica(X, y, vueltas = 15) {
  const N = X[0].length; let w = Array(N).fill(0);
  for (let v = 0; v < vueltas; v++) {
    const A = w.map(() => Array(N + 1).fill(0));
    X.forEach((x, i) => { const q = 1 / (1 + Math.exp(-x.reduce((t, c, k) => t + c * w[k], 0))), c = q * (1 - q) + 1e-6; for (let r = 0; r < N; r++) { A[r][N] += x[r] * (y[i] - q); for (let k = 0; k < N; k++) A[r][k] += c * x[r] * x[k]; } });
    for (let r = 0; r < N; r++) { const f = A[r][r]; for (let k = r; k <= N; k++) A[r][k] /= f; for (let q = 0; q < N; q++) if (q !== r) { const m = A[q][r]; for (let k = r; k <= N; k++) A[q][k] -= m * A[r][k]; } }
    w = w.map((x, r) => x + A[r][N]);
  }
  return w;
}
