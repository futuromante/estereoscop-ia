import { describe, it, expect } from 'vitest';
import { cortarTarjeta, separarAnaglifo, pareceAnaglifo } from './par-estereo';

function tarjeta(w = 400, h = 200, borde = 10, sep = 16, corrimiento = 3): Float32Array {
  const g = new Float32Array(w * h).fill(200);
  const ancho = (w - 2 * borde - sep) / 2;
  const escena = (x: number, y: number): number => 80 + 60 * Math.sin(x / 7) * Math.cos(y / 9) + (x * 13 % 17);
  for (let y = borde; y < h - borde; y++) for (let x = 0; x < ancho; x++) {
    g[y * w + borde + x] = escena(x, y);
    g[y * w + borde + ancho + sep + x] = escena(x + corrimiento, y);
  }
  return g;
}

describe('fotos estéreo: corte de tarjetas y anaglifos', () => {
  it('encuentra la separación central de una tarjeta y da confianza alta', () => {
    const c = cortarTarjeta(tarjeta(), 400, 200);
    expect(Math.abs(c.separacion - 200)).toBeLessThan(12);
    expect(c.izq.w).toBe(c.der.w);
    expect(c.confianza).toBeGreaterThan(0.8);
    expect(c.izq.x + c.izq.w).toBeLessThanOrEqual(c.der.x);
  });
  it('una imagen sin par da confianza baja', () => {
    const w = 400, h = 200, g = new Float32Array(w * h);
    let s = 12345; for (let i = 0; i < g.length; i++) { s = (s * 1103515245 + 12345) >>> 0; g[i] = (s >>> 16) % 256; }
    expect(cortarTarjeta(g, w, h).confianza).toBeLessThan(0.5);
  });
  it('separa un anaglifo en rojo (izquierda) y cian (derecha)', () => {
    const rgba = new Uint8ClampedArray([200, 10, 30, 255, 0, 100, 120, 255]);
    const { izq, der } = separarAnaglifo(rgba, 2, 1);
    expect([...izq.slice(0, 4)]).toEqual([200, 200, 200, 255]);
    expect([...der.slice(4, 8)]).toEqual([110, 110, 110, 255]);
  });
  it('reconoce un anaglifo y no confunde una foto sepia', () => {
    const n = 200 * 100, a = new Uint8ClampedArray(n * 4), s = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i % 200, v = 128 + 100 * Math.sin(x / 5), u = 128 + 100 * Math.sin((x + 4) / 5 + 1.3);
      a.set([v, u, u, 255], i * 4); s.set([v, v * 0.8, v * 0.6, 255], i * 4);
    }
    expect(pareceAnaglifo(a, 200, 100)).toBe(true);
    expect(pareceAnaglifo(s, 200, 100)).toBe(false);
  });
});
