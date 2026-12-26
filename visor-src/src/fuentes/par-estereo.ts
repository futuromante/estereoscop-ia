// par-estereo.ts — de una imagen a dos vistas (izquierda y derecha), sin dependencias (sirve en el navegador y en Node).
// Anaglifo rojo/cian: el rojo es el ojo izquierdo y el verde+azul el derecho (quedan en gris).
// Tarjeta estereoscópica: dos fotos lado a lado; se busca la separación central, se recortan los bordes y se
// alinean las dos mitades; la correlación entre ellas mide la confianza del corte.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Corte { izq: Rect; der: Rect; confianza: number; separacion: number; contraste?: number }

/** Gris (0–255) de una imagen RGBA. */
export function aGris(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return g;
}

/** Separa un anaglifo rojo/cian en dos imágenes RGBA grises (izquierda = rojo, derecha = (verde+azul)/2). */
export function separarAnaglifo(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): { izq: Uint8ClampedArray; der: Uint8ClampedArray } {
  const izq = new Uint8ClampedArray(w * h * 4), der = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4], c = (rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 2;
    izq[i * 4] = izq[i * 4 + 1] = izq[i * 4 + 2] = r; izq[i * 4 + 3] = 255;
    der[i * 4] = der[i * 4 + 1] = der[i * 4 + 2] = c; der[i * 4 + 3] = 255;
  }
  return { izq, der };
}

/** ¿Parece un anaglifo? Rojo y cian poco correlacionados y con diferencia sistemática (las fotos comunes o sepia correlacionan casi 1). */
export function pareceAnaglifo(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, umbral = 0.9): boolean {
  let n = 0, sr = 0, sc = 0, srr = 0, scc = 0, src = 0;
  const paso = Math.max(1, Math.floor((w * h) / 40000));
  for (let i = 0; i < w * h; i += paso) {
    const r = rgba[i * 4], c = (rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 2;
    n++; sr += r; sc += c; srr += r * r; scc += c * c; src += r * c;
  }
  const cov = src / n - (sr / n) * (sc / n);
  const vr = srr / n - (sr / n) ** 2, vc = scc / n - (sc / n) ** 2;
  const corr = vr > 0 && vc > 0 ? cov / Math.sqrt(vr * vc) : 1;
  return corr < umbral;
}

/** Desvío de gris por debajo del cual el recorte se considera papel y no foto. */
export const UMBRAL_CONTRASTE = 22;

function desvioRect(g: Float32Array, w: number, r: Rect): number {
  let n = 0, s = 0, s2 = 0;
  const paso = Math.max(1, Math.floor(Math.sqrt((r.w * r.h) / 40000)));
  for (let y = r.y; y < r.y + r.h; y += paso) for (let x = r.x; x < r.x + r.w; x += paso) { const v = g[y * w + x]; n++; s += v; s2 += v * v; }
  return n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 0;
}

function desvioColumnas(g: Float32Array, w: number, h: number, y0: number, y1: number): Float32Array {
  const d = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let s = 0, s2 = 0; const n = y1 - y0;
    for (let y = y0; y < y1; y++) { const v = g[y * w + x]; s += v; s2 += v * v; }
    d[x] = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
  }
  return d;
}

function desvioFilas(g: Float32Array, w: number, h: number, x0: number, x1: number): Float32Array {
  const d = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0, s2 = 0; const n = x1 - x0;
    for (let x = x0; x < x1; x++) { const v = g[y * w + x]; s += v; s2 += v * v; }
    d[y] = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
  }
  return d;
}

/** Correlación normalizada entre dos rectángulos del mismo tamaño (muestreada). */
function ncc(g: Float32Array, w: number, a: Rect, b: Rect): number {
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  const px = Math.max(1, Math.floor(a.w / 80)), py = Math.max(1, Math.floor(a.h / 80));
  for (let y = 0; y < a.h; y += py) for (let x = 0; x < a.w; x += px) {
    const va = g[(a.y + y) * w + a.x + x], vb = g[(b.y + y) * w + b.x + x];
    n++; sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb;
  }
  const cov = sab / n - (sa / n) * (sb / n);
  const v1 = saa / n - (sa / n) ** 2, v2 = sbb / n - (sb / n) ** 2;
  return v1 > 1e-6 && v2 > 1e-6 ? cov / Math.sqrt(v1 * v2) : 0;
}

/** Tramo más largo de columnas x en que la columna x y la x + P se parecen (correlación suavizada ≥ 0,5). */
function tramoCoincidente(g: Float32Array, w: number, P: number, y0: number, y1: number): { desde: number; largo: number } | null {
  const n = w - P; if (n <= 0 || y1 - y0 < 4) return null;
  const pasoY = Math.max(1, Math.floor((y1 - y0) / 300));
  const c = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    let k = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = y0; y < y1; y += pasoY) { const a = g[y * w + x], b = g[y * w + x + P]; k++; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; }
    const va = saa / k - (sa / k) ** 2, vb = sbb / k - (sb / k) ** 2;
    c[x] = va > 4 && vb > 4 ? (sab / k - (sa / k) * (sb / k)) / Math.sqrt(va * vb) : 0;
  }
  const r = Math.max(1, Math.floor(w * 0.005));
  let desde = -1, mejor = { desde: 0, largo: 0 };
  for (let x = 0; x <= n; x++) {
    let s = 0, m = 0;
    if (x < n) for (let i = Math.max(0, x - r); i <= Math.min(n - 1, x + r); i++) { s += c[i]; m++; }
    const ok = x < n && s / m >= 0.5;
    if (ok && desde < 0) desde = x;
    if (!ok && desde >= 0) { if (x - desde > mejor.largo) mejor = { desde, largo: x - desde }; desde = -1; }
  }
  return mejor.largo > 0 ? mejor : null;
}

/** Corta una tarjeta estereoscópica (gris, ancho w, alto h) en dos vistas del mismo tamaño.
 *  1) bordes lisos de arriba y abajo; 2) período horizontal P (las dos fotos son casi la misma imagen corrida P):
 *  el que maximiza la autocorrelación entre el 35 % y el 65 % del ancho; 3) bordes laterales lisos;
 *  4) las vistas son [l0, l0+Wp) y [l0+P, l0+P+Wp) con Wp = r1 − P − l0, recortadas un 3 % por lado y alineadas
 *  en vertical (±3 %). Una imagen apaisada de menos de 1,25:1 no se trata como tarjeta (confianza 0). */
export function cortarTarjeta(g: Float32Array, w: number, h: number): Corte {
  const mitad: Corte = { izq: { x: 0, y: 0, w: Math.floor(w / 2), h }, der: { x: Math.floor(w / 2), y: 0, w: Math.floor(w / 2), h }, confianza: 0, separacion: w / 2 };
  if (w / h < 1.25 || w < 40 || h < 20) return mitad;
  const umbral = (d: Float32Array, a: number, b: number): number => {
    let m = 0; for (let i = a; i < b; i++) m = Math.max(m, d[i]); return m * 0.12 + 1;
  };
  const df = desvioFilas(g, w, h, Math.floor(w * 0.05), Math.floor(w * 0.95));
  const uf = umbral(df, 0, h);
  let y0 = 0, y1 = h;
  while (y0 < h * 0.3 && df[y0] < uf) y0++;
  while (y1 > h * 0.7 && df[y1 - 1] < uf) y1--;
  const yy0 = y0 + Math.floor((y1 - y0) * 0.08), yy1 = y1 - Math.floor((y1 - y0) * 0.08);
  // Período por autocorrelación sobre la franja central de filas.
  let mejorP = Math.floor(w / 2), mejorC = -2;
  const paso = Math.max(1, Math.floor(w / 400));
  for (let P = Math.floor(w * 0.35); P <= Math.ceil(w * 0.65); P += paso) {
    const a: Rect = { x: 0, y: yy0, w: w - P, h: yy1 - yy0 };
    const c = ncc(g, w, a, { ...a, x: P });
    if (c > mejorC) { mejorC = c; mejorP = P; }
  }
  const P = mejorP;
  const dc = desvioColumnas(g, w, h, y0, y1);
  const uc = umbral(dc, 0, w);
  let l0 = 0, r1 = w;
  while (l0 < w * 0.2 && dc[l0] < uc) l0++;
  while (r1 > w * 0.8 && dc[r1 - 1] < uc) r1--;
  let Wp = r1 - P - l0;
  if (Wp < w * 0.25 || Wp > P) Wp = Math.min(P, w - P) - l0;
  // Mejor: columnas donde la foto izquierda coincide con la derecha (x contra x + P). Así se descartan
  // los bordes impresos o decorados de la tarjeta, que no se repiten a un período de distancia.
  const tramo = tramoCoincidente(g, w, P, yy0, yy1);
  if (tramo && tramo.largo >= w * 0.25) { l0 = tramo.desde; Wp = Math.min(tramo.largo, P); }
  const recorte = Math.floor(Wp * 0.03);
  const ancho = Math.max(8, Wp - 2 * recorte);
  const alto = Math.max(8, y1 - y0 - 2 * Math.floor((y1 - y0) * 0.02));
  const izq: Rect = { x: Math.max(0, l0 + recorte), y: y0 + Math.floor((y1 - y0) * 0.02), w: ancho, h: alto };
  let mejorDer: Rect = { ...izq, x: Math.min(w - ancho, izq.x + P) }, conf = -2;
  const rv = Math.floor(h * 0.03), rh = Math.max(1, Math.floor(w * 0.01));
  for (let dy = -rv; dy <= rv; dy += Math.max(1, Math.floor(rv / 6) || 1)) for (let dx = -rh; dx <= rh; dx += Math.max(1, Math.floor(rh / 4) || 1)) {
    const d: Rect = { x: izq.x + P + dx, y: izq.y + dy, w: ancho, h: alto };
    if (d.x < 0 || d.x + ancho > w || d.y < 0 || d.y + alto > h) continue;
    const c = ncc(g, w, izq, d);
    if (c > conf) { conf = c; mejorDer = d; }
  }
  if (conf < -1) return mitad;
  // Dorsos de tarjeta (papel liso con texto) dan coincidencias altas sin foto: se exige contraste de foto.
  const contraste = desvioRect(g, w, izq);
  const confianza = contraste < UMBRAL_CONTRASTE ? Math.min(conf, 0.2) : conf;
  return { izq, der: mejorDer, confianza: Math.max(-1, Math.min(1, confianza)), separacion: izq.x + ancho + (mejorDer.x - izq.x - ancho) / 2, contraste };
}
