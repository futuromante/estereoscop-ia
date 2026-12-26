// base-terreno.ts — quita la base maciza de los terrenos pensados para imprimir (STL de NASA).
// Esos archivos traen la superficie apoyada sobre un bloque: un fondo plano y cuatro paredes verticales en el borde.
// Se sacan los triángulos del fondo (normal hacia abajo, pegados al mínimo del eje vertical) y los de las paredes
// (normal horizontal, con los tres vértices sobre un mismo lado de la caja). Queda la superficie sola.

export interface Recorte {
  posiciones: Float32Array;
  /** Eje vertical supuesto (0 x, 1 y, 2 z): el de menor extensión. */
  eje: number;
  quitados: number;
  total: number;
  /** Espesor del eje vertical antes y después de quitar la base. */
  espesorAntes: number;
  espesorDespues: number;
}

/** Posiciones sin índice (9 números por triángulo). Si no hay base reconocible, devuelve null. */
export function recortarBase(pos: Float32Array): Recorte | null {
  const total = Math.floor(pos.length / 9);
  if (total < 12) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < total * 9; i += 3) for (let a = 0; a < 3; a++) { const c = pos[i + a]; if (c < mn[a]) mn[a] = c; if (c > mx[a]) mx[a] = c; }
  const ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  const u = ext[0] <= ext[1] && ext[0] <= ext[2] ? 0 : ext[1] <= ext[2] ? 1 : 2;
  const eps = 0.002 * Math.hypot(ext[0], ext[1], ext[2]);
  const otros = [0, 1, 2].filter((a) => a !== u);
  const quitar = new Uint8Array(total);
  let quitados = 0, fondo = 0;
  for (let t = 0; t < total; t++) {
    const o = t * 9;
    const e1 = [pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]];
    const e2 = [pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const nu = n[u] / l;
    const cerca = (a: number, lim: number): boolean => Math.abs(pos[o + a] - lim) < eps && Math.abs(pos[o + 3 + a] - lim) < eps && Math.abs(pos[o + 6 + a] - lim) < eps;
    let q = false;
    if (nu < -0.9 && cerca(u, mn[u])) { q = true; fondo++; }
    else if (Math.abs(nu) < 0.05) for (const a of otros) if (cerca(a, mn[a]) || cerca(a, mx[a])) { q = true; break; }
    if (q) { quitar[t] = 1; quitados++; }
  }
  // Sin fondo plano no es una base de impresión: no se toca.
  if (fondo === 0 || quitados === total) return null;
  const salida = new Float32Array((total - quitados) * 9);
  let k = 0, umin = Infinity, umax = -Infinity;
  for (let t = 0; t < total; t++) {
    if (quitar[t]) continue;
    for (let j = 0; j < 9; j++) salida[k + j] = pos[t * 9 + j];
    for (let j = 0; j < 3; j++) { const c = pos[t * 9 + j * 3 + u]; if (c < umin) umin = c; if (c > umax) umax = c; }
    k += 9;
  }
  return { posiciones: salida, eje: u, quitados, total, espesorAntes: ext[u], espesorDespues: umax - umin };
}

export interface Nivelado {
  /** Pendiente quitada, en grados (la mayor de las dos direcciones). */
  pendienteGrados: number;
  /** Fracción de la variación de altura que explicaba el plano (0–1). */
  r2: number;
}

/**
 * Algunos mosaicos (Mars - Gale Crater) son sobre todo una pendiente regional: el relieve local se pierde
 * y el modelo se ve como una chapa inclinada. Si un plano explica más de la mitad de la variación de altura,
 * se lo resta (en el lugar) para que la exageración trabaje sobre el relieve local. Devuelve null si no hizo nada.
 */
export function nivelar(pos: Float32Array, eje: number): Nivelado | null {
  const [a, b] = [0, 1, 2].filter((x) => x !== eje);
  const n = Math.floor(pos.length / 3);
  if (n < 30) return null;
  let sa = 0, sb = 0, su = 0, saa = 0, sbb = 0, sab = 0, sau = 0, sbu = 0;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3 + a], y = pos[i * 3 + b], z = pos[i * 3 + eje];
    sa += x; sb += y; su += z; saa += x * x; sbb += y * y; sab += x * y; sau += x * z; sbu += y * z;
  }
  const ma = sa / n, mb = sb / n, mu = su / n;
  const caa = saa / n - ma * ma, cbb = sbb / n - mb * mb, cab = sab / n - ma * mb;
  const cau = sau / n - ma * mu, cbu = sbu / n - mb * mu;
  const det = caa * cbb - cab * cab;
  if (!(Math.abs(det) > 1e-9 * caa * cbb) || !(caa > 0) || !(cbb > 0)) return null;
  const pa = (cau * cbb - cbu * cab) / det, pb = (cbu * caa - cau * cab) / det;
  if (!Number.isFinite(pa) || !Number.isFinite(pb) || Math.abs(pa) > 1 || Math.abs(pb) > 1) return null; // más de 45°: no es una pendiente regional
  let total = 0, resto = 0;
  for (let i = 0; i < n; i++) {
    const d = pos[i * 3 + eje] - mu;
    const r = d - pa * (pos[i * 3 + a] - ma) - pb * (pos[i * 3 + b] - mb);
    total += d * d; resto += r * r;
  }
  const r2 = total > 0 ? 1 - resto / total : 0;
  if (r2 < 0.5) return null;
  for (let i = 0; i < n; i++) pos[i * 3 + eje] -= pa * (pos[i * 3 + a] - ma) + pb * (pos[i * 3 + b] - mb);
  return { pendienteGrados: Math.max(Math.abs(Math.atan(pa)), Math.abs(Math.atan(pb))) * 180 / Math.PI, r2 };
}
