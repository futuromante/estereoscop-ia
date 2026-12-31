// salida.test.ts — Pruebas Vitest del control «Salir de la pantalla»:
// estimación física en milímetros, cálculo conjunto de base y convergencia, presets, topes de
// confort, continuidad, monotonía del frente y protección de bordes (ventana flotante).
import { describe, expect, it } from 'vitest';
import {
  DISTANCIA_INTEROCULAR_MM,
  SALIDA_DETRAS,
  SALIDA_VIDRIO,
  SALIDA_SALE,
  D_FRENTE_MAX_FRAC,
  FACTOR_ENCUADRE_MAX,
  FRANJA_VENTANA_MAX,
  REGLAS_BLENDER,
  paralajeParaSalidaMm,
  profundidadDesdeParalajeMm,
  estimarVistaFisica,
  parametrosSalida,
  parametrosEstereo,
  disparidad,
  medianaProfundidadVisible,
  bordeConParalaje,
  factorEncuadreBorde,
  limitarSalida,
  topeFrenteMm,
  type VistaFisica,
} from './camara';

const TAN_H = 18 / 85;
// Rango del render de Blender del catálogo (Chandra), representativo de un objeto 3D.
const Z_C = 76.7763467362436;
const Z_L = 97.54154532199384;
const Z_MED = 2 / (1 / Z_C + 1 / Z_L); // media armónica: punto medio exacto en 1/z

const vista = (anchoCss: number, altoCss: number, dpr: number, modo: string): VistaFisica =>
  estimarVistaFisica({ anchoCss, altoCss, dpr, modo });

const modos = ['anaglifo', 'paralelo', 'cruzado'] as const;

describe('estimación física en milímetros', () => {
  it('DISTANCIA_INTEROCULAR_MM = 63 y los presets tienen los valores acordados', () => {
    expect(DISTANCIA_INTEROCULAR_MM).toBe(63);
    expect(SALIDA_DETRAS).toBe(0);
    expect(SALIDA_VIDRIO).toBe(0.25);
    expect(SALIDA_SALE).toBe(0.75);
    expect(limitarSalida(-3)).toBe(0);
    expect(limitarSalida(4)).toBe(1);
    expect(limitarSalida(Number.NaN)).toBe(0);
  });

  it('paralajeParaSalidaMm: signo negativo = delante, precisión y protección ante Δ ≥ 0,8·V', () => {
    expect(paralajeParaSalidaMm(30, 600)).toBeCloseTo((-63 * 30) / (600 - 30), 12);
    expect(paralajeParaSalidaMm(50, 300)).toBeCloseTo((-63 * 50) / (300 - 50), 12);
    expect(paralajeParaSalidaMm(30, 600)).toBeLessThan(0);
    expect(paralajeParaSalidaMm(0, 600)).toBe(0);
    // protección: sin ella Δ = V daría división por cero
    const protegido = paralajeParaSalidaMm(600, 600);
    expect(Number.isFinite(protegido)).toBe(true);
    expect(protegido).toBeCloseTo((-63 * 480) / (600 - 480), 12);
    expect(paralajeParaSalidaMm(1000, 300)).toBeCloseTo(paralajeParaSalidaMm(240, 300), 12);
  });

  it('profundidadDesdeParalajeMm: invierte paralajeParaSalidaMm con precisión', () => {
    for (const V of [300, 450, 600]) {
      for (const delta of [5, 12, 30, 52.5]) {
        const p = paralajeParaSalidaMm(delta, V);
        const { zMm, delanteMm } = profundidadDesdeParalajeMm(p, V);
        expect(p).toBeLessThan(0);
        expect(delanteMm).toBeGreaterThan(0);
        expect(delanteMm).toBeCloseTo(delta, 9);
        expect(zMm).toBeCloseTo(V - delta, 9);
        expect(zMm).toBeCloseTo((V * DISTANCIA_INTEROCULAR_MM) / (DISTANCIA_INTEROCULAR_MM - p), 9);
      }
      // paralaje positiva = detrás del vidrio
      const atras = profundidadDesdeParalajeMm(2, V);
      expect(atras.zMm).toBeGreaterThan(V);
      expect(atras.delanteMm).toBeLessThan(0);
    }
  });

  it('estimarVistaFisica distingue monitor, tableta y celular, y divide el ancho en paralelo/cruzado', () => {
    const mon = vista(1440, 900, 1, 'anaglifo');
    expect(mon.perfil).toBe('monitor');
    expect(mon.mmPorPxCss).toBeCloseTo(25.4 / 96, 12);
    expect(mon.distanciaVisionMm).toBe(600);
    expect(mon.anchoVistaMm).toBeCloseTo(1440 * (25.4 / 96), 10); // ≈ 381 mm

    const monPar = vista(1440, 900, 1, 'paralelo');
    const monCruz = vista(1440, 900, 1, 'cruzado');
    expect(monPar.anchoVistaMm).toBeCloseTo(mon.anchoVistaMm / 2, 10); // ≈ 190,5 mm
    expect(monCruz.anchoVistaMm).toBeCloseTo(mon.anchoVistaMm / 2, 10);

    const cel = vista(390, 844, 3, 'anaglifo');
    expect(cel.perfil).toBe('celular');
    expect(cel.mmPorPxCss).toBe(0.175);
    expect(cel.distanciaVisionMm).toBe(300);
    expect(cel.anchoVistaMm).toBeCloseTo(68.25, 10);
    expect(vista(390, 844, 3, 'paralelo').anchoVistaMm).toBeCloseTo(34.125, 10);
    expect(vista(390, 844, 3, 'cruzado').anchoVistaMm).toBeCloseTo(34.125, 10);

    const tab = vista(820, 1180, 2, 'anaglifo');
    expect(tab.perfil).toBe('tableta');
    expect(tab.mmPorPxCss).toBe(0.21);
    expect(tab.distanciaVisionMm).toBe(450);
    expect(tab.anchoVistaMm).toBeCloseTo(820 * 0.21, 10);
    // celular también por el lado menor (pantalla horizontal angosta)
    expect(vista(900, 480, 1, 'anaglifo').perfil).toBe('celular');
    // tope mínimo de 15 mm
    expect(vista(10, 10, 1, 'paralelo').anchoVistaMm).toBe(15);
  });
});

describe('parametrosSalida: coexistencia, presets y topes de confort', () => {
  it('salida === 0 devuelve bit a bit el resultado de parametrosEstereo (cero cambio por defecto)', () => {
    for (const [zc, zl] of [[Z_C, Z_L], [100, 100.5], [10, 10], [10, 5]] as const) {
      const esperado = parametrosEstereo(zc, zl, TAN_H, REGLAS_BLENDER);
      const obtenido = parametrosSalida(zc, zl, TAN_H, SALIDA_DETRAS, vista(1440, 900, 1, 'anaglifo'), REGLAS_BLENDER);
      expect(obtenido).toStrictEqual(esperado);
      expect(Object.keys(obtenido)).toEqual(Object.keys(esperado));
      expect(Object.is(obtenido.base, esperado.base)).toBe(true);
      expect(Object.is(obtenido.convergencia, esperado.convergencia)).toBe(true);
      expect(Object.is(obtenido.k, esperado.k)).toBe(true);
    }
  });

  it('SALIDA_VIDRIO da d(zCercano) ≈ 0 y d(zLejano) = disparidadMax', () => {
    for (const modo of modos) {
      const vf = vista(1440, 900, 1, modo);
      const p = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_VIDRIO, vf, REGLAS_BLENDER);
      expect(disparidad(Z_C, p.base, p.convergencia, TAN_H)).toBeCloseTo(0, 10);
      expect(disparidad(Z_L, p.base, p.convergencia, TAN_H)).toBeCloseTo(REGLAS_BLENDER.disparidadMax, 10);
      expect(p.convergencia).toBeCloseTo(Z_C, 10);
      expect(p.dFrente).toBeCloseTo(0, 10);
    }
  });

  it('SALIDA_SALE: la MEDIANA y el frente quedan estrictamente delante en monitor y celular, en los tres modos', () => {
    for (const [W, H, dpr, perfil] of [[1440, 900, 1, 'monitor'], [390, 844, 3, 'celular'], [820, 1180, 2, 'tableta']] as const) {
      for (const modo of modos) {
        const vf = vista(W, H, dpr, modo);
        const p = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, Z_MED);
        expect(vf.perfil).toBe(perfil);
        expect(p.dMediana!).toBeLessThan(0);
        expect(p.dFrente!).toBeLessThan(0);
        expect(disparidad(Z_MED, p.base, p.convergencia, TAN_H)).toBeCloseTo(p.dMediana!, 10);
        expect(disparidad(Z_C, p.base, p.convergencia, TAN_H)).toBeCloseTo(p.dFrente!, 10);
        // frenado positivo y finito, convergencia detrás del frente (no se pone delante del objeto)
        expect(Number.isFinite(p.base) && p.base > 0).toBe(true);
        expect(Number.isFinite(p.convergencia) && p.convergencia > Z_C).toBe(true);
        // la mayor parte de la silueta (en profundidad inversa) queda delante del vidrio
        const fraccionDelante = (1 / Z_C - 1 / p.convergencia) / (1 / Z_C - 1 / Z_L);
        expect(fraccionDelante).toBeGreaterThan(0.6);
      }
    }
  });

  it('respeta los topes de confort (pFrenteMaxMm, dFrenteMaxFrac y dFondoCap) en todo el rango', () => {
    const topeMm = { monitor: 14, tableta: 9, celular: 6.5 };
    for (const [W, H, dpr] of [[1440, 900, 1], [1440, 900, 1], [390, 844, 3], [820, 1180, 2]] as const) {
      for (const modo of modos) {
        const vf = vista(W, H, dpr, modo);
        const dFondoCap = Math.min(REGLAS_BLENDER.disparidadMax, DISTANCIA_INTEROCULAR_MM / vf.anchoVistaMm);
        for (let s = 0; s <= 1.0001; s += 0.02) {
          const p = parametrosSalida(Z_C, Z_L, TAN_H, s, vf, REGLAS_BLENDER);
          const dF = disparidad(Z_C, p.base, p.convergencia, TAN_H);
          const dL = disparidad(Z_L, p.base, p.convergencia, TAN_H);
          expect(-dF * vf.anchoVistaMm).toBeLessThanOrEqual(topeMm[vf.perfil] + 1e-9);
          expect(-dF).toBeLessThanOrEqual(D_FRENTE_MAX_FRAC + 1e-9);
          expect(dL).toBeLessThanOrEqual(dFondoCap + 1e-9);
          expect(p.base).toBeGreaterThan(0);
          expect(p.convergencia).toBeGreaterThan(0);
          expect(Number.isFinite(p.base) && Number.isFinite(p.convergencia)).toBe(true);
        }
      }
    }
  });

  it('monotonía del frente y continuidad sin saltos en todo [0, 1], incluido el cambio de tramo', () => {
    for (const [W, H, dpr] of [[1440, 900, 1], [390, 844, 3], [820, 1180, 2]] as const) {
      for (const modo of modos) {
        const vf = vista(W, H, dpr, modo);
        let dFrenteAnt = Infinity;
        let baseAnt = Infinity;
        let invCAnt = -Infinity;
        for (let s = 0; s <= 1.0001; s += 0.0005) {
          const p = parametrosSalida(Z_C, Z_L, TAN_H, s, vf, REGLAS_BLENDER, Z_MED);
          const dF = disparidad(Z_C, p.base, p.convergencia, TAN_H);
          expect(dF).toBeLessThanOrEqual(dFrenteAnt + 1e-9); // el frente solo avanza (o satura en el tope)
          // sin saltos en los parámetros de cámara entre pasos de 0,05 %
          if (Number.isFinite(baseAnt)) {
            expect(Math.abs(p.base - baseAnt) / Math.max(1, baseAnt)).toBeLessThan(0.015);
            expect(Math.abs(1 / p.convergencia - invCAnt) * Z_C).toBeLessThan(0.015);
          }
          dFrenteAnt = dF; baseAnt = p.base; invCAnt = 1 / p.convergencia;
        }
        // continuidad exacta en la frontera SALIDA_VIDRIO
        const antes = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_VIDRIO - 1e-6, vf, REGLAS_BLENDER, Z_MED);
        const despues = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_VIDRIO + 1e-6, vf, REGLAS_BLENDER, Z_MED);
        expect(Math.abs(antes.base - despues.base) / antes.base).toBeLessThan(1e-4);
        expect(Math.abs(1 / antes.convergencia - 1 / despues.convergencia) * Z_C).toBeLessThan(1e-4);
      }
    }
  });

  it('acepta zMediana dentro del rango y descarta una fuera de rango (cae a la media armónica)', () => {
    const vf = vista(1440, 900, 1, 'anaglifo');
    const conMed = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, 90);
    const sinMed = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, null);
    expect(conMed.dMediana).not.toBeCloseTo(sinMed.dMediana!, 6);
    expect(disparidad(90, conMed.base, conMed.convergencia, TAN_H)).toBeCloseTo(conMed.dMediana!, 10);
    const fuera = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, 500);
    expect(fuera.dMediana).toBeCloseTo(sinMed.dMediana!, 10);
  });

  it('medianaProfundidadVisible mide la mediana real de la silueta visible, no el vértice más cercano', () => {
    const pts = new Float32Array([
      0, 0, -5,   // muy cercano, fuera del objeto principal
      0, 0, -80, 0, 0, -82, 0, 0, -84, 0, 0, -86, 0, 0, -88, 0, 0, -95,
    ]);
    const med = medianaProfundidadVisible(pts, [0, 0, 0], [0, 0, -1], [1, 0, 0], [0, 1, 0], TAN_H, TAN_H / 1.4, 0.1);
    expect(med).not.toBeNull();
    expect(med!).toBeCloseTo(84, 9);
  });
});

describe('contraejemplos de la revisión cruzada: solver del tope frontal (mediana siempre delante y continuidad)', () => {
  /** dFrenteCap de un perfil/modo: el tope físico de paralaje negativa del frente en fracción. */
  const capDe = (vf: VistaFisica): number => Math.min(topeFrenteMm(vf) / vf.anchoVistaMm, D_FRENTE_MAX_FRAC);

  it('contraejemplo (a): celular cruzado, zCercano=1, zLejano=10, zMediana=5, «Sale»: la mediana queda DELANTE del vidrio y el frente no supera el tope', () => {
    // Antes del solver exacto, al alcanzar el tope frontal se recalculaba (bk, 1/C) sin la
    // restricción de la mediana y con zMediana=5 quedaba dMediana > 0 (mediana detrás del vidrio).
    const vf = vista(390, 844, 3, 'cruzado');
    expect(vf.perfil).toBe('celular');
    expect(vf.anchoVistaMm).toBeCloseTo(34.125, 10);
    const p = parametrosSalida(1, 10, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, 5);
    expect(p.dMediana!).toBeLessThan(0); // la mediana queda delante del vidrio
    expect(disparidad(5, p.base, p.convergencia, TAN_H)).toBeCloseTo(p.dMediana!, 10);
    // el frente está exactamente en el tope (que en celular cruzado es D_FRENTE_MAX_FRAC)
    expect(-p.dFrente!).toBeCloseTo(capDe(vf), 9);
    expect(-p.dFrente!).toBeLessThanOrEqual(capDe(vf) + 1e-9);
    // fondo acotado y convergencia detrás del frente (nunca delante del objeto)
    expect(p.dFondo!).toBeLessThanOrEqual(Math.min(REGLAS_BLENDER.disparidadMax, DISTANCIA_INTEROCULAR_MM / vf.anchoVistaMm) + 1e-9);
    expect(p.convergencia).toBeGreaterThan(5);
    expect(Number.isFinite(p.base) && p.base > 0).toBe(true);
  });

  it('con el tope frontal activo, la mediana queda delante del vidrio para CUALQUIER zMediana del rango (y el fondo respeta su tope)', () => {
    const vf = vista(390, 844, 3, 'cruzado');
    const cap = capDe(vf);
    for (const s of [SALIDA_SALE, 1]) {
      for (const zMed of [1.2, 2, 5, 9]) {
        const p = parametrosSalida(1, 10, TAN_H, s, vf, REGLAS_BLENDER, zMed);
        expect(p.dMediana!).toBeLessThan(0);
        expect(disparidad(zMed, p.base, p.convergencia, TAN_H)).toBeCloseTo(p.dMediana!, 10);
        expect(-p.dFrente!).toBeCloseTo(cap, 9);
        expect(p.dFondo!).toBeLessThanOrEqual(REGLAS_BLENDER.disparidadMax + 1e-9);
        // zMed < C < zLejano (invC queda en (invLej, invMed)): sin saltos de la convergencia
        expect(p.convergencia).toBeGreaterThan(zMed);
        expect(p.convergencia).toBeLessThan(10);
      }
    }
  });

  it('contraejemplo (b): monitor anaglifo, zCercano=1, zLejano=10, zMediana=2: sin salto de C ni de base entre salida 0,6116 y 0,6117', () => {
    // Antes, al cruzar el umbral del tope frontal C saltaba de 2,657 a 3,368 y la base caía 11 %.
    const vf = vista(1440, 900, 1, 'anaglifo');
    const antes = parametrosSalida(1, 10, TAN_H, 0.6116, vf, REGLAS_BLENDER, 2);
    const despues = parametrosSalida(1, 10, TAN_H, 0.6117, vf, REGLAS_BLENDER, 2);
    expect(Math.abs(despues.base - antes.base) / antes.base).toBeLessThan(0.01);
    expect(Math.abs(1 / despues.convergencia - 1 / antes.convergencia)).toBeLessThan(0.01);
    // el tope frontal está activo a los dos lados y se respeta exacto
    expect(-antes.dFrente!).toBeCloseTo(capDe(vf), 9);
    expect(-despues.dFrente!).toBeCloseTo(capDe(vf), 9);
    // y la mediana sigue delante del vidrio a los dos lados
    expect(antes.dMediana!).toBeLessThan(0);
    expect(despues.dMediana!).toBeLessThan(0);
  });

  it('sin saltos en (base, 1/C) en todo el tramo 2 con la mediana cerca del frente (zMediana = 2, monitor anaglifo)', () => {
    const vf = vista(1440, 900, 1, 'anaglifo');
    const span = 1 - 1 / 10; // invCerc − invLej del rango de este contraejemplo
    let baseAnt = Infinity;
    let invCAnt = -Infinity;
    for (let s = 0.25; s <= 1.0001; s += 0.001) {
      const p = parametrosSalida(1, 10, TAN_H, s, vf, REGLAS_BLENDER, 2);
      if (Number.isFinite(baseAnt)) {
        expect(Math.abs(p.base - baseAnt) / Math.max(1, baseAnt)).toBeLessThan(0.01);
        // movimiento relativo al span del rango (el puente recorre C del frente a la mediana,
        // de forma continua pero rápida en los primeros instantes del tramo 2)
        expect(Math.abs(1 / p.convergencia - invCAnt) / span).toBeLessThan(0.02);
      }
      baseAnt = p.base; invCAnt = 1 / p.convergencia;
    }
  });
});

describe('protección de bordes y ventana flotante', () => {
  it('bordeConParalaje es 0 sin violación (d ≥ 0) y crece con la extensión lateral y la paralaje negativa', () => {
    expect(bordeConParalaje(0.2, 10, 0, TAN_H)).toBe(0);
    expect(bordeConParalaje(0.2, 10, 0.01, TAN_H)).toBe(0);
    expect(bordeConParalaje(0, 10, -0.02, TAN_H)).toBeCloseTo(0.01, 12);
    const b = bordeConParalaje(3, 10, -0.04, TAN_H);
    expect(b).toBeGreaterThan(0.5);
  });

  it('factorEncuadreBorde = 1 sin violación, tope 1,45 y franja de ventana flotante cuando persiste', () => {
    expect(factorEncuadreBorde(0)).toEqual({ factor: 1, ventanaFlotante: 0 });
    expect(factorEncuadreBorde(0.5)).toEqual({ factor: 1, ventanaFlotante: 0 });
    const leve = factorEncuadreBorde(0.6);
    expect(leve.factor).toBeCloseTo(1.2, 10);
    expect(leve.ventanaFlotante).toBe(0);
    const tope = factorEncuadreBorde(0.73);
    expect(tope.factor).toBe(FACTOR_ENCUADRE_MAX);
    const exceso = factorEncuadreBorde(1.1);
    expect(exceso.factor).toBe(FACTOR_ENCUADRE_MAX);
    expect(exceso.ventanaFlotante).toBeGreaterThan(0);
    expect(exceso.ventanaFlotante).toBeLessThanOrEqual(FRANJA_VENTANA_MAX);
  });

  it('es puro y no acumula el factor entre cuadros (misma entrada → mismo resultado siempre)', () => {
    const vf = vista(390, 844, 3, 'cruzado');
    const p = parametrosSalida(Z_C, Z_L, TAN_H, SALIDA_SALE, vf, REGLAS_BLENDER, Z_MED);
    const b = bordeConParalaje(0.3, Z_C, p.dFrente!, TAN_H);
    const primero = factorEncuadreBorde(b);
    for (let i = 0; i < 20; i++) expect(factorEncuadreBorde(b)).toEqual(primero);
    // con salida === 0 el factor de encuadre es exactamente 1 (se restaura al volver a detrás)
    expect(factorEncuadreBorde(0)).toEqual({ factor: 1, ventanaFlotante: 0 });
  });
});
