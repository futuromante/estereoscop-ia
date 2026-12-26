import { describe, it, expect } from 'vitest';
import { puedeAcoplarCostado, esHojaInferior, acotarAlto, acotarAncho, ALTO_LINEA, ANCHO_MIN } from './ficha';

describe('ficha acoplada', () => {
  it('puedeAcoplarCostado pide ancho ≥ 1100 y relación > 1,6', () => {
    expect(puedeAcoplarCostado(1938, 1038)).toBe(true);
    expect(puedeAcoplarCostado(1024, 540)).toBe(false);
    expect(puedeAcoplarCostado(1100, 800)).toBe(false); // 1,375
    expect(puedeAcoplarCostado(1099, 600)).toBe(false);
  });

  it('esHojaInferior solo en celular vertical', () => {
    expect(esHojaInferior(390, 844)).toBe(true);
    expect(esHojaInferior(1024, 540)).toBe(false);
    expect(esHojaInferior(844, 390)).toBe(false);
  });

  it('acotarAlto respeta el mínimo de una línea y el 70 % de la ventana', () => {
    expect(acotarAlto(20, 540)).toBe(ALTO_LINEA);
    expect(acotarAlto(10000, 540)).toBe(Math.floor(540 * 0.7));
    expect(acotarAlto(200, 540)).toBe(200);
  });

  it('acotarAncho respeta el mínimo y el 45 % de la ventana', () => {
    expect(acotarAncho(10, 1938)).toBe(ANCHO_MIN);
    expect(acotarAncho(2000, 1938)).toBe(Math.floor(1938 * 0.45));
  });
});

import { PROFUNDIDAD } from './hud';
import { ojoDeCopia, desplazamientoTexteo, nivelesDentroDelMaximo } from './ficha';

describe('texteo 3D de la ficha', () => {
  it('usa los niveles ya acordados: título −0,71 %, datos −0,36 %, etiquetas 0', () => {
    expect(PROFUNDIDAD.titulo).toBeCloseTo(-0.0071, 6);
    expect(PROFUNDIDAD.valor).toBeCloseTo(-0.0036, 6);
    expect(PROFUNDIDAD.etiqueta).toBe(0);
  });

  it('los tres niveles caben en la disparidad máxima del 2,4 %', () => {
    expect(nivelesDentroDelMaximo(0.024)).toBe(true);
    expect(Math.abs(PROFUNDIDAD.titulo)).toBeLessThanOrEqual(0.024);
  });

  it('en cruzado la copia izquierda es el ojo derecho', () => {
    expect(ojoDeCopia('cruzado', 'a')).toBe(1);
    expect(ojoDeCopia('cruzado', 'b')).toBe(-1);
    expect(ojoDeCopia('paralelo', 'a')).toBe(-1);
    expect(ojoDeCopia('paralelo', 'b')).toBe(1);
    expect(ojoDeCopia('mono', 'a')).toBe(0);
    expect(ojoDeCopia('rojo-cian', 'a')).toBe(0);
  });

  it('el título (más adelante) se corre más que los datos; el izquierdo se corre a la derecha', () => {
    const ew = 1000;
    const titIzq = desplazamientoTexteo('titulo', -1, ew);
    const valIzq = desplazamientoTexteo('valor', -1, ew);
    const etq = desplazamientoTexteo('etiqueta', -1, ew);
    // d negativo (delante de la ventana): x_izq = x0 − d·W/2 queda a la derecha.
    expect(titIzq).toBeCloseTo(-(-0.0071) * ew / 2, 6);
    expect(titIzq).toBeGreaterThan(0);
    expect(Math.abs(titIzq)).toBeGreaterThan(Math.abs(valIzq));
    expect(etq).toBeCloseTo(0, 10);
    expect(desplazamientoTexteo('titulo', 1, ew)).toBeCloseTo(-titIzq, 6);
  });
});
