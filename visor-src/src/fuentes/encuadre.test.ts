// encuadre.test.ts — prueba del encuadre puro: entra en cuadro, disparidad, vectores y vista inicial.
import { describe, it, expect } from 'vitest';
import {
  disparidad,
  distanciaVistaInicial,
  parametrosEstereo,
  REGLAS_BLENDER,
} from '../camara';
import type { Objeto } from '../catalogo';
import { camaraAutomatica, esPlano, esTerreno } from './encuadre';

const TAMANO: [number, number, number] = [0.8, 0.4, 0.2];

/** Radio de la esfera que envuelve la caja y tangentes del frustum de Blender. */
function geometria(tamano: [number, number, number] = TAMANO, ancho = 1600, alto = 1200, lente = 85, sensor = 36) {
  const r = Math.hypot(tamano[0], tamano[1], tamano[2]) / 2;
  const tanH = sensor / 2 / lente;
  const tanV = (tanH * alto) / ancho;
  return { r, tanH, tanV, tanMin: Math.min(tanH, tanV) };
}

function longitud(v: [number, number, number]): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function producto(v: [number, number, number], w: [number, number, number]): number {
  return v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
}

describe('camaraAutomatica', () => {
  it('usa los valores por defecto y tiene la forma de camara_blender del catálogo', () => {
    const cam = camaraAutomatica(TAMANO);
    const comoObjeto: Objeto['camara_blender'] = cam;
    expect(comoObjeto.lente_mm).toBe(85);
    expect(cam.sensor_mm).toBe(36);
    expect(cam.ajuste_sensor).toBe('HORIZONTAL');
    expect(cam.resolucion_por_vista_px).toEqual([1600, 1200]);
    expect(cam.disparidad_max_fraccion_ancho).toBe(0.024);
    expect(cam.margen_ventana).toBe(0.004);
    expect(cam.centro.adelante[0]).toBeLessThan(0); // mira desde +x, +y, +z hacia el origen
    expect(cam.centro.adelante[1]).toBeLessThan(0);
    expect(cam.centro.adelante[2]).toBeLessThan(0);
  });

  it('el objeto entra en el encuadre: r/distancia < sin(atan(min(tanH, tanV)))', () => {
    const { r, tanMin } = geometria();
    const cam = camaraAutomatica(TAMANO);
    expect(cam.distancia).toBeCloseTo((r * 1.1) / Math.sin(Math.atan(tanMin)), 10);
    expect(r / cam.distancia).toBeLessThan(Math.sin(Math.atan(tanMin)));
    expect(r / distanciaVistaInicial(cam.distancia)).toBeLessThan(Math.sin(Math.atan(tanMin)));
  });

  it('la disparidad máxima con esa base no supera 0.024', () => {
    const { r, tanH } = geometria();
    const cam = camaraAutomatica(TAMANO);
    const zCercano = cam.distancia - r;
    const zLejano = cam.distancia + r;
    const esperado = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);
    expect(cam.base).toBeCloseTo(esperado.base, 10);
    expect(cam.convergencia).toBeCloseTo(esperado.convergencia, 10);
    expect(disparidad(cam.convergencia, cam.base, cam.convergencia, tanH)).toBeCloseTo(0, 10);
    for (const z of [zCercano, cam.convergencia, zLejano]) {
      expect(disparidad(z, cam.base, cam.convergencia, tanH)).toBeLessThanOrEqual(0.024 + 1e-9);
    }
    expect(disparidad(zLejano, cam.base, cam.convergencia, tanH)).toBeCloseTo(0.024, 6);
  });

  it('adelante y arriba son unitarios y ortogonales; arriba tiene y positiva', () => {
    const cam = camaraAutomatica(TAMANO);
    const { adelante, arriba, posicion } = cam.centro;
    expect(longitud(adelante)).toBeCloseTo(1, 10);
    expect(longitud(arriba)).toBeCloseTo(1, 10);
    expect(producto(adelante, arriba)).toBeCloseTo(0, 10);
    expect(arriba[1]).toBeGreaterThan(0);
    expect(posicion[0]).toBeCloseTo(-adelante[0] * cam.distancia, 10);
    expect(posicion[1]).toBeCloseTo(-adelante[1] * cam.distancia, 10);
    expect(posicion[2]).toBeCloseTo(-adelante[2] * cam.distancia, 10);
    // La cámara queda a la distancia correcta del origen.
    expect(longitud(posicion)).toBeCloseTo(cam.distancia, 10);
  });

  it('los planos de recorte dejan margen alrededor del objeto', () => {
    const { r } = geometria();
    const cam = camaraAutomatica(TAMANO);
    expect(cam.clip_start).toBeCloseTo(Math.max(cam.distancia - 2 * r, cam.distancia * 0.01), 10);
    expect(cam.clip_end).toBeCloseTo(cam.distancia + 4 * r, 10);
    expect(cam.clip_start).toBeLessThan(cam.distancia - r);
    expect(cam.clip_end).toBeGreaterThan(cam.distancia + r);
  });

  it('la vista inicial muestra el objeto a 1/3: triplica la distancia', () => {
    const cam = camaraAutomatica(TAMANO);
    expect(distanciaVistaInicial(cam.distancia)).toBeCloseTo(3 * cam.distancia, 10);
  });

  it('respeta opciones de azimut, elevación, lente, sensor, resolución y margen', () => {
    const op = {
      azimutGrados: 0,
      elevacionGrados: 0,
      lente_mm: 50,
      sensor_mm: 40,
      resolucion: [1000, 1000] as [number, number],
      margen: 1.25,
    };
    const cam = camaraAutomatica(TAMANO, op);
    const { r, tanH, tanMin } = geometria(TAMANO, 1000, 1000, 50, 40);
    expect(cam.lente_mm).toBe(50);
    expect(cam.sensor_mm).toBe(40);
    expect(cam.resolucion_por_vista_px).toEqual([1000, 1000]);
    expect(cam.distancia).toBeCloseTo((r * 1.25) / Math.sin(Math.atan(tanMin)), 10);
    cam.centro.adelante.forEach((x, i) => expect(x).toBeCloseTo([0, 0, -1][i], 10));
    cam.centro.arriba.forEach((x, i) => expect(x).toBeCloseTo([0, 1, 0][i], 10));
    expect(cam.centro.posicion[0]).toBeCloseTo(0, 10);
    expect(cam.centro.posicion[2]).toBeCloseTo(cam.distancia, 10);
    expect(disparidad(cam.distancia + r, cam.base, cam.convergencia, tanH)).toBeLessThanOrEqual(0.024 + 1e-9);
  });

  it('rechaza tamaños y opciones sin sentido', () => {
    expect(() => camaraAutomatica([0, 0, 0])).toThrow(/Tamaño inválido/);
    expect(() => camaraAutomatica([1, Number.NaN, 1])).toThrow(/Tamaño inválido/);
    expect(() => camaraAutomatica(TAMANO, { lente_mm: 0 })).toThrow(/Opciones de cámara inválidas/);
  });
});

describe('esPlano y esTerreno', () => {
  it('esPlano: el lado menor mide menos del 8 % del mayor', () => {
    expect(esPlano([1, 0.079, 0.5])).toBe(true);
    expect(esPlano([0.5, 1, 0.08])).toBe(false);
    expect(esPlano(TAMANO)).toBe(false);
    expect(esPlano([0, 0, 0])).toBe(false);
    expect(esPlano([1, Number.NaN, 0.5])).toBe(false);
    expect(esPlano([1, 0.01] as unknown as [number, number, number])).toBe(false);
  });

  it('esTerreno: reconoce títulos de relieve sin acentos y distingue otros objetos', () => {
    expect(esTerreno('Cráter lunar')).toBe(true);
    expect(esTerreno('Mons Olympus')).toBe(true);
    expect(esTerreno('Landing site de Marte')).toBe(true);
    expect(esTerreno('Topography of Mars')).toBe(true);
    expect(esTerreno('cuenca Valles Marineris')).toBe(true);
    expect(esTerreno('Nave espacial Apolo')).toBe(false);
    expect(esTerreno('')).toBe(false);
    expect(esTerreno(null as unknown as string)).toBe(false);
  });
});
