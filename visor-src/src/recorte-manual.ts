// Recorte manual de fotos estéreo: dos rectángulos del mismo tamaño, movibles y redimensionables.
// Módulo puro (sin DOM), reutilizado por la interfaz modal y por las pruebas unitarias.
import type { Rect } from './fuentes/par-estereo';

export interface ParRecorte { izq: Rect; der: Rect }
export type LadoRecorte = 'izq' | 'der';
export type AsaRecorte = 'nw' | 'ne' | 'sw' | 'se';

function aEntero(n: number, porDefecto = 0): number {
  return Number.isFinite(n) ? Math.round(n) : porDefecto;
}

function acotar(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Lado mínimo de un recorte en píxeles de la imagen original (32 px, sin superar la imagen). */
export function minLado(W: number, H: number): number {
  const w = Math.max(1, Math.round(W));
  const h = Math.max(1, Math.round(H));
  return Math.max(1, Math.min(w, h, 32));
}

/** Normaliza un par: ambos rectángulos comparten ancho y alto (mínimo de ambos), enteros,
 *  con lados al menos minLado(W, H) y como máximo W y H, y posiciones dentro de la imagen. */
export function normalizarPar(par: ParRecorte, W: number, H: number): ParRecorte {
  const wMax = Math.max(1, Math.round(W));
  const hMax = Math.max(1, Math.round(H));
  const mLado = minLado(W, H);
  const wMin = Math.min(mLado, wMax);
  const hMin = Math.min(mLado, hMax);
  const wBruto = Math.min(aEntero(par.izq.w, wMin), aEntero(par.der.w, wMin));
  const hBruto = Math.min(aEntero(par.izq.h, hMin), aEntero(par.der.h, hMin));
  const w = acotar(wBruto, wMin, wMax);
  const h = acotar(hBruto, hMin, hMax);
  const normalizarRect = (r: Rect): Rect => ({
    x: acotar(aEntero(r.x), 0, wMax - w),
    y: acotar(aEntero(r.y), 0, hMax - h),
    w,
    h,
  });
  return { izq: normalizarRect(par.izq), der: normalizarRect(par.der) };
}

/** Recorte inicial: si hay corte automático lo normaliza; si no, dos rectángulos lado a lado
 *  centrados con márgenes razonables (5 % a los costados, 8 % arriba y abajo). */
export function recorteInicial(W: number, H: number, corteAuto?: ParRecorte | null): ParRecorte {
  if (corteAuto) return normalizarPar(corteAuto, W, H);
  const wMax = Math.max(1, Math.round(W));
  const hMax = Math.max(1, Math.round(H));
  const mLado = minLado(W, H);
  const margenX = Math.round(wMax * 0.05);
  const margenY = Math.round(hMax * 0.08);
  const w = acotar(Math.round(wMax * 0.42), Math.min(mLado, wMax), wMax);
  const h = acotar(Math.round(hMax * 0.84), Math.min(mLado, hMax), hMax);
  const izq: Rect = { x: margenX, y: margenY, w, h };
  const der: Rect = { x: wMax - margenX - w, y: margenY, w, h };
  return normalizarPar({ izq, der }, W, H);
}

/** Mueve solo el rectángulo indicado, acotado dentro de la imagen, sin cambiar tamaños ni el otro. */
export function moverRect(par: ParRecorte, lado: LadoRecorte, dx: number, dy: number, W: number, H: number): ParRecorte {
  const wMax = Math.max(1, Math.round(W));
  const hMax = Math.max(1, Math.round(H));
  const r = par[lado];
  const w = aEntero(r.w);
  const h = aEntero(r.h);
  const x = acotar(aEntero(r.x) + aEntero(dx), 0, Math.max(0, wMax - w));
  const y = acotar(aEntero(r.y) + aEntero(dy), 0, Math.max(0, hMax - h));
  const movido: Rect = { x, y, w, h };
  return {
    izq: lado === 'izq' ? movido : { ...par.izq },
    der: lado === 'der' ? movido : { ...par.der },
  };
}

/** Redimensiona el rectángulo elegido desde la esquina indicada, respetando minLado y los bordes.
 *  El otro rectángulo queda bloqueado al mismo ancho y alto, con su posición acotada a la imagen. */
export function redimensionarRect(par: ParRecorte, lado: LadoRecorte, asa: AsaRecorte, dx: number, dy: number, W: number, H: number): ParRecorte {
  const wMax = Math.max(1, Math.round(W));
  const hMax = Math.max(1, Math.round(H));
  const mLado = Math.min(minLado(W, H), wMax, hMax);
  const r = par[lado];
  const otro = lado === 'izq' ? par.der : par.izq;
  let x0 = aEntero(r.x);
  let y0 = aEntero(r.y);
  let x1 = x0 + aEntero(r.w);
  let y1 = y0 + aEntero(r.h);
  const ddx = aEntero(dx);
  const ddy = aEntero(dy);
  const oeste = asa === 'nw' || asa === 'sw';
  const norte = asa === 'nw' || asa === 'ne';

  if (oeste) x0 = acotar(x0 + ddx, 0, Math.max(0, x1 - mLado));
  else x1 = acotar(x1 + ddx, Math.min(wMax, x0 + mLado), wMax);
  if (norte) y0 = acotar(y0 + ddy, 0, Math.max(0, y1 - mLado));
  else y1 = acotar(y1 + ddy, Math.min(hMax, y0 + mLado), hMax);

  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const redimensionado: Rect = { x: x0, y: y0, w, h };
  const acotada: Rect = {
    x: acotar(aEntero(otro.x), 0, Math.max(0, wMax - w)),
    y: acotar(aEntero(otro.y), 0, Math.max(0, hMax - h)),
    w,
    h,
  };
  return lado === 'izq'
    ? { izq: redimensionado, der: acotada }
    : { izq: acotada, der: redimensionado };
}

/** Indica si dos pares tienen exactamente los mismos rectángulos (x, y, w, h en ambos lados). */
export function paresIguales(a: ParRecorte, b: ParRecorte): boolean {
  return a.izq.x === b.izq.x && a.izq.y === b.izq.y && a.izq.w === b.izq.w && a.izq.h === b.izq.h &&
    a.der.x === b.der.x && a.der.y === b.der.y && a.der.w === b.der.w && a.der.h === b.der.h;
}

/** Intercambia los rectángulos izquierdo y derecho. */
export function intercambiarLados(par: ParRecorte): ParRecorte {
  return { izq: { ...par.der }, der: { ...par.izq } };
}
