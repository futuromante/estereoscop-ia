// geometria-alambre.test.ts — Pruebas Vitest (entorno node) para geometria-alambre.ts: los 26 cubitos
// del cubo 3×3 sin núcleo (6 centros de cara, 12 de arista y 8 vértices), los 8 vértices del 2×2,
// simetría de la retícula, aristas (12 por cubito, alineadas a un eje y de largo ladoCubito) y la
// validación de N y del hueco (gap).
import { describe, expect, it } from 'vitest';
import {
  GAP_POR_OMISION,
  construirGeometria,
  contarClases,
  type GeometriaAlambre,
} from './geometria-alambre';

const esFinito = (v: number) => Number.isFinite(v);
const todosFinitos = (geo: GeometriaAlambre) => {
  for (const c of geo.cubitos) {
    if (![c.centro.x, c.centro.y, c.centro.z].every(esFinito)) return false;
    for (const a of c.aristas) {
      if (![a.a.x, a.a.y, a.a.z, a.b.x, a.b.y, a.b.z].every(esFinito)) return false;
    }
  }
  return true;
};

describe('cubo 3×3 (26 cubitos)', () => {
  const geo = construirGeometria(3);

  it('tiene 26 cubitos y no incluye el núcleo (0,0,0)', () => {
    expect(geo.cantidad).toBe(26);
    expect(geo.cubitos).toHaveLength(26);
    for (const c of geo.cubitos) {
      const esNucleo =
        Math.abs(c.centro.x) < 1e-9 &&
        Math.abs(c.centro.y) < 1e-9 &&
        Math.abs(c.centro.z) < 1e-9;
      expect(esNucleo).toBe(false);
    }
  });

  it('clasifica 6 centros de cara, 12 de arista y 8 vértices', () => {
    expect(contarClases(geo.cubitos)).toEqual({ centro: 6, arista: 12, vertice: 8 });
  });

  it('los centros ocupan la retícula {−1, 0, 1}³ sin repetir y el cubo mide 3', () => {
    expect(geo.n).toBe(3);
    expect(geo.lado).toBe(3);
    expect(geo.ladoCubito).toBe(1 - GAP_POR_OMISION);
    const claves = new Set(geo.cubitos.map((c) => `${c.centro.x},${c.centro.y},${c.centro.z}`));
    expect(claves.size).toBe(26);
    for (const c of geo.cubitos) {
      for (const v of [c.centro.x, c.centro.y, c.centro.z]) {
        expect([-1, 0, 1]).toContain(v);
      }
    }
  });

  it('es simétrico: reflejar el conjunto de centros en cualquier eje lo deja igual', () => {
    const clave = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const original = new Set(geo.cubitos.map((c) => clave(c.centro.x, c.centro.y, c.centro.z)));
    for (const eje of [0, 1, 2]) {
      const reflejado = new Set(
        geo.cubitos.map((c) => {
          const v = [c.centro.x, c.centro.y, c.centro.z];
          v[eje] = -v[eje];
          return clave(v[0], v[1], v[2]);
        }),
      );
      expect(reflejado).toEqual(original);
    }
  });

  it('cada cubito tiene 12 aristas, alineadas a un eje y de largo ladoCubito', () => {
    for (const c of geo.cubitos) {
      expect(c.aristas).toHaveLength(12);
      for (const a of c.aristas) {
        const dx = Math.abs(a.a.x - a.b.x);
        const dy = Math.abs(a.a.y - a.b.y);
        const dz = Math.abs(a.a.z - a.b.z);
        const nulos = [dx, dy, dz].filter((d) => d === 0).length;
        expect(nulos).toBe(2); // solo una coordenada varía: arista alineada a un eje
        expect(Math.max(dx, dy, dz)).toBeCloseTo(geo.ladoCubito, 12);
      }
    }
    // y en total: 26 cubitos × 12 aristas
    expect(geo.cubitos.reduce((s, c) => s + c.aristas.length, 0)).toBe(312);
  });

  it('las aristas de un cubito quedan dentro de su caja (centro ± ladoCubito/2)', () => {
    for (const c of geo.cubitos) {
      const h = geo.ladoCubito / 2;
      for (const a of c.aristas) {
        for (const p of [a.a, a.b]) {
          expect(Math.abs(p.x - c.centro.x)).toBeLessThanOrEqual(h + 1e-9);
          expect(Math.abs(p.y - c.centro.y)).toBeLessThanOrEqual(h + 1e-9);
          expect(Math.abs(p.z - c.centro.z)).toBeLessThanOrEqual(h + 1e-9);
        }
      }
    }
  });

  it('no produce NaN ni Infinity en centros ni aristas', () => {
    expect(todosFinitos(geo)).toBe(true);
  });
});

describe('cubo 2×2 (8 cubitos)', () => {
  const geo = construirGeometria(2, { gap: 0.1 });

  it('tiene 8 cubitos y todos son vértices (no hay centro ni arista en N par)', () => {
    expect(geo.cantidad).toBe(8);
    expect(contarClases(geo.cubitos)).toEqual({ centro: 0, arista: 0, vertice: 8 });
  });

  it('los centros están en {±0,5}³ y el hueco pedido rige el lado del cubito', () => {
    expect(geo.lado).toBe(2);
    expect(geo.ladoCubito).toBe(0.9);
    for (const c of geo.cubitos) {
      for (const v of [c.centro.x, c.centro.y, c.centro.z]) {
        expect([-0.5, 0.5]).toContain(v);
      }
    }
    expect(todosFinitos(geo)).toBe(true);
  });
});

describe('validación', () => {
  it('rechaza N distinto de 2 o 3', () => {
    expect(() => construirGeometria(1)).toThrow(/N debe ser 2 o 3/);
    expect(() => construirGeometria(4)).toThrow(/N debe ser 2 o 3/);
    expect(() => construirGeometria(2.5)).toThrow(/N debe ser 2 o 3/);
    expect(() => construirGeometria(Number.NaN)).toThrow(/N debe ser 2 o 3/);
  });

  it('rechaza un gap fuera de [0, 1) y acepta los bordes válidos', () => {
    expect(() => construirGeometria(3, { gap: 1 })).toThrow(/gap/);
    expect(() => construirGeometria(3, { gap: -0.1 })).toThrow(/gap/);
    expect(() => construirGeometria(3, { gap: Number.NaN })).toThrow(/gap/);
    // gap 0 (cubitos pegados) y un gap chico son válidos
    expect(construirGeometria(3, { gap: 0 }).ladoCubito).toBe(1);
    expect(construirGeometria(3, { gap: 0.05 }).ladoCubito).toBeCloseTo(0.95, 12);
  });
});
