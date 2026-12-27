// Pruebas unitarias para paneo.ts (Vitest)
import { describe, it, expect } from 'vitest';
import {
  configurarInteraccion,
  acotarObjetivoPaneo,
  pasoPaneo,
  esTeclaPaneo,
  FRACCION_PASO_PANEO,
  PASO_MINIMO_PANEO,
  type Vec3,
} from './paneo';

const DERECHA: Vec3 = [1, 0, 0];
const ARRIBA: Vec3 = [0, 1, 0];
const ADELANTE: Vec3 = [0, 0, 1];

describe('configurarInteraccion', () => {
  it('foto estéreo: pan siempre, sin rotación', () => {
    expect(configurarInteraccion(true, false)).toEqual({
      enableRotate: false,
      enablePan: true,
      mouseLeft: 'pan',
      mouseRight: 'pan',
      touchOne: 'pan',
      touchTwo: 'dolly-pan',
    });
  });

  it('foto estéreo con modoMover: igual configuración de pan', () => {
    expect(configurarInteraccion(true, true)).toEqual(configurarInteraccion(true, false));
  });

  it('3D en modo mover: pan sin rotación', () => {
    expect(configurarInteraccion(false, true)).toEqual({
      enableRotate: false,
      enablePan: true,
      mouseLeft: 'pan',
      mouseRight: 'pan',
      touchOne: 'pan',
      touchTwo: 'dolly-pan',
    });
  });

  it('3D por defecto: rotar con izquierdo y un dedo', () => {
    expect(configurarInteraccion(false, false)).toEqual({
      enableRotate: true,
      enablePan: true,
      mouseLeft: 'rotate',
      mouseRight: 'pan',
      touchOne: 'rotate',
      touchTwo: 'dolly-pan',
    });
  });
});

describe('acotarObjetivoPaneo', () => {
  const BASE: Vec3 = [0, 0, 0];
  const CAJA: Vec3 = [2, 2, 2];

  it('dentro del límite no cambia el objetivo y devuelve delta nulo', () => {
    const actual: Vec3 = [3, 2, 0];
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, DERECHA, ARRIBA, ADELANTE, 10, 5, 3);
    expect(r.maxX).toBeCloseTo(6, 10);
    expect(r.maxY).toBeCloseTo(4, 10);
    expect(r.objetivo).toEqual(actual);
    expect(r.delta).toEqual([0, 0, 0]);
  });

  it('fuera del límite acota por eje y conserva ~25 % de la caja en vista normal', () => {
    const actual: Vec3 = [10, 5, 0];
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, DERECHA, ARRIBA, ADELANTE, 10, 5, 3);
    expect(r.objetivo[0]).toBeCloseTo(6, 10);
    expect(r.objetivo[1]).toBeCloseTo(4, 10);
    expect(r.objetivo[2]).toBeCloseTo(0, 10);

    // Caja proyectada [-2,2], área visible [-5,5] desplazada a 6: solape [1,2] = 1/4 de la caja.
    const boxX = 2, visX = 5, maxX = r.maxX;
    const solapeX = Math.min(boxX, maxX + visX) - Math.max(-boxX, maxX - visX);
    expect(solapeX / (2 * Math.min(boxX, visX))).toBeCloseTo(0.25, 6);
  });

  it('en zoom cercano conserva ~25 % del área visible', () => {
    const actual: Vec3 = [10, 0, 0];
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, DERECHA, ARRIBA, ADELANTE, 2, 1, 0.6);
    const boxX = 2, visX = 1, maxX = r.maxX;
    expect(maxX).toBeCloseTo(2.5, 10);
    const solapeX = Math.min(boxX, maxX + visX) - Math.max(-boxX, maxX - visX);
    expect(solapeX / (2 * Math.min(boxX, visX))).toBeCloseTo(0.25, 6);
  });

  it('el delta es consistente con objetivoAcotado - objetivoActual', () => {
    const actual: Vec3 = [-12, 9, 0];
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, DERECHA, ARRIBA, ADELANTE, 10, 5, 3);
    for (let i = 0; i < 3; i++) {
      expect(r.delta[i]).toBeCloseTo(r.objetivo[i] - actual[i], 12);
    }
    expect(r.delta[0]).toBeGreaterThan(0);
    expect(r.delta[1]).toBeLessThan(0);
  });

  it('acota también la componente sobre adelante (screenSpacePanning)', () => {
    const actual: Vec3 = [0, 0, 100];
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, DERECHA, ARRIBA, ADELANTE, 10, 5, 3);
    expect(r.objetivo[2]).toBeCloseTo(1, 10); // max(boxX, boxY) * 0.5 = 1
    expect(r.delta[2]).toBeCloseTo(-99, 10);
  });

  it('funciona con ejes de cámara rotados y mantiene la proyección acotada', () => {
    const s = Math.SQRT1_2;
    const der: Vec3 = [s, 0, s];
    const arr: Vec3 = [0, 1, 0];
    const ade: Vec3 = [-s, 0, s];
    const actual: Vec3 = [100 * s, 0, 100 * s]; // 100 unidades sobre derecha
    const r = acotarObjetivoPaneo(BASE, actual, CAJA, der, arr, ade, 10, 5, 3);
    const proyDer = r.objetivo[0] * der[0] + r.objetivo[1] * der[1] + r.objetivo[2] * der[2];
    const proyAde = r.objetivo[0] * ade[0] + r.objetivo[1] * ade[1] + r.objetivo[2] * ade[2];
    expect(proyDer).toBeCloseTo(r.maxX, 8);
    expect(Math.abs(proyAde)).toBeLessThanOrEqual(Math.max(1, 0) + 1e-9);
  });
});

describe('pasoPaneo para Shift + flechas', () => {
  const visX = 4, visY = 2; // paso = 0.12 * 2 * 2 = 0.48
  const pasoEsperado = FRACCION_PASO_PANEO * Math.min(visX, visY) * 2;

  it('ArrowRight mueve sobre derecha positivo', () => {
    const p = pasoPaneo('ArrowRight', DERECHA, ARRIBA, visX, visY);
    expect(p[0]).toBeCloseTo(pasoEsperado, 12);
    expect(p[1]).toBeCloseTo(0, 12);
    expect(p[2]).toBeCloseTo(0, 12);
  });

  it('ArrowLeft mueve sobre derecha negativo', () => {
    const p = pasoPaneo('ArrowLeft', DERECHA, ARRIBA, visX, visY);
    expect(p[0]).toBeCloseTo(-pasoEsperado, 12);
    expect(p[1]).toBeCloseTo(0, 12);
    expect(p[2]).toBeCloseTo(0, 12);
  });

  it('ArrowUp mueve sobre arriba positivo', () => {
    const p = pasoPaneo('ArrowUp', DERECHA, ARRIBA, visX, visY);
    expect(p[0]).toBeCloseTo(0, 12);
    expect(p[1]).toBeCloseTo(pasoEsperado, 12);
    expect(p[2]).toBeCloseTo(0, 12);
  });

  it('ArrowDown mueve sobre arriba negativo', () => {
    const p = pasoPaneo('ArrowDown', DERECHA, ARRIBA, visX, visY);
    expect(p[0]).toBeCloseTo(0, 12);
    expect(p[1]).toBeCloseTo(-pasoEsperado, 12);
    expect(p[2]).toBeCloseTo(0, 12);
  });

  it('usa los ejes provistos y un mínimo positivo si no hay área visible', () => {
    const der: Vec3 = [0, 0, -1];
    const arr: Vec3 = [0, 1, 0];
    const p = pasoPaneo('ArrowRight', der, arr, 4, 2);
    expect(p[0]).toBeCloseTo(0, 12);
    expect(p[1]).toBeCloseTo(0, 12);
    expect(p[2]).toBeCloseTo(-pasoEsperado, 12);

    const nulo = pasoPaneo('ArrowUp', der, arr, 0, 0);
    expect(Math.hypot(...nulo)).toBeCloseTo(PASO_MINIMO_PANEO, 12);
    expect(Math.hypot(...nulo)).toBeGreaterThan(0);
  });

  it('reconoce solo las cuatro flechas de paneo', () => {
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(esTeclaPaneo(k)).toBe(true);
    expect(esTeclaPaneo('e')).toBe(false);
    expect(esTeclaPaneo('Enter')).toBe(false);
  });
});
