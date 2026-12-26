import { describe, it, expect } from 'vitest';
import { recortarBase } from './base-terreno';

/** Terreno de prueba: grilla con relieve (z entre 5 y 6) apoyada en un bloque de 0 a 5, con fondo y paredes. */
function bloqueConRelieve(n = 8): Float32Array {
  const t: number[] = [];
  const h = (i: number, j: number): number => 5 + 0.5 + 0.5 * Math.sin(i) * Math.cos(j);
  const tri = (a: number[], b: number[], c: number[]): void => { t.push(...a, ...b, ...c); };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = (x: number, y: number): number[] => [x * 10, y * 10, h(x, y)];
    tri(p(i, j), p(i + 1, j), p(i + 1, j + 1)); tri(p(i, j), p(i + 1, j + 1), p(i, j + 1));
  }
  const L = n * 10;
  tri([0, 0, 0], [L, L, 0], [L, 0, 0]); tri([0, 0, 0], [0, L, 0], [L, L, 0]); // fondo (normal −z)
  for (let i = 0; i < n; i++) { // paredes y = 0 (bajo el borde), en dos triángulos verticales por tramo
    tri([i * 10, 0, 0], [(i + 1) * 10, 0, 0], [(i + 1) * 10, 0, 5]); tri([i * 10, 0, 0], [(i + 1) * 10, 0, 5], [i * 10, 0, 5]);
    tri([i * 10, L, 0], [(i + 1) * 10, L, 5], [(i + 1) * 10, L, 0]); tri([0, i * 10, 0], [0, (i + 1) * 10, 5], [0, (i + 1) * 10, 0]);
    tri([L, i * 10, 0], [L, (i + 1) * 10, 0], [L, (i + 1) * 10, 5]);
  }
  return new Float32Array(t);
}

describe('recorte de la base maciza de terrenos para imprimir', () => {
  it('saca el fondo y las paredes y deja la superficie', () => {
    const r = recortarBase(bloqueConRelieve())!;
    expect(r).not.toBeNull();
    expect(r.eje).toBe(2);
    expect(r.total - r.quitados).toBe(8 * 8 * 2);
    expect(r.espesorAntes).toBeCloseTo(6, 0);
    expect(r.espesorDespues).toBeLessThan(1.01);
  });
  it('sin fondo plano no toca nada', () => {
    const solo = bloqueConRelieve().slice(0, 8 * 8 * 2 * 9);
    expect(recortarBase(solo)).toBeNull();
  });
});

describe('nivelado de mosaicos con pendiente regional', () => {
  it('quita un plano inclinado dominante y deja el relieve local', async () => {
    const { nivelar } = await import('./base-terreno');
    const p: number[] = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) p.push(i, j, 0.5 * i + 0.1 * Math.sin(i * j));
    const pos = new Float32Array(p);
    const r = nivelar(pos, 2)!;
    expect(r.r2).toBeGreaterThan(0.9);
    let mn = Infinity, mx = -Infinity; for (let k = 2; k < pos.length; k += 3) { mn = Math.min(mn, pos[k]); mx = Math.max(mx, pos[k]); }
    expect(mx - mn).toBeLessThan(0.5);
  });
  it('un relieve sin pendiente no se toca', async () => {
    const { nivelar } = await import('./base-terreno');
    const p: number[] = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) p.push(i, j, Math.sin(i) * Math.cos(j));
    expect(nivelar(new Float32Array(p), 2)).toBeNull();
  });
});
