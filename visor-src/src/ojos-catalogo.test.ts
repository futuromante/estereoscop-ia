import { describe, it, expect } from 'vitest';
import { ajustarOjosCatalogo } from './ojos-catalogo';
import { factoresAjusteEstereo } from './camara';
import type { Ojos } from './escena';

const ojos: Ojos = { base: 0.064, convergencia: 2.5, tanH: 18 / 85, aspecto: 1.4, cerca: 0.1, lejos: 100 };

describe('ajustarOjosCatalogo', () => {
  it('para fotos estéreo pone base 0 y convergencia en la distancia al objetivo, preservando el resto', () => {
    const r = ajustarOjosCatalogo(ojos, true, 3.75);
    expect(r.base).toBe(0);
    expect(r.convergencia).toBe(3.75);
    expect(r.tanH).toBe(ojos.tanH);
    expect(r.aspecto).toBe(ojos.aspecto);
    expect(r.cerca).toBe(ojos.cerca);
    expect(r.lejos).toBe(ojos.lejos);
    expect(r).not.toBe(ojos);
    expect(ojos.base).toBe(0.064);
  });

  it('para objetos 3D conserva base y convergencia originales', () => {
    const r = ajustarOjosCatalogo(ojos, false, 3.75);
    expect(r).toBe(ojos);
    expect(r.base).toBe(ojos.base);
    expect(r.convergencia).toBe(ojos.convergencia);
  });
});

describe('ajustarOjosCatalogo con factores de objeto (fase C: impresión y exportación)', () => {
  it('en objetos 3D aplica separación sobre la base y convergencia sobre la convergencia', () => {
    const r = ajustarOjosCatalogo(ojos, false, 3.75, { separacion: 1.5, convergencia: 0.8 });
    expect(r.base).toBe(ojos.base * 1.5);
    expect(r.convergencia).toBe(ojos.convergencia * 0.8);
    // el resto queda exactamente igual
    expect(r.tanH).toBe(ojos.tanH);
    expect(r.aspecto).toBe(ojos.aspecto);
    expect(r.cerca).toBe(ojos.cerca);
    expect(r.lejos).toBe(ojos.lejos);
    expect(r).not.toBe(ojos);
    expect(ojos.base).toBe(0.064); // sin mutar la entrada
  });

  it('con los factores neutros (1, 1) devuelve los ojos tal cual, igual que sin factores', () => {
    expect(ajustarOjosCatalogo(ojos, false, 3.75, { separacion: 1, convergencia: 1 })).toBe(ojos);
    expect(ajustarOjosCatalogo(ojos, false, 3.75)).toBe(ojos);
  });

  it('en fotos mantiene base 0 y la convergencia en el objetivo aunque se pasen factores', () => {
    const r = ajustarOjosCatalogo(ojos, true, 3.75, { separacion: 1.5, convergencia: 0.8 });
    expect(r.base).toBe(0);
    expect(r.convergencia).toBe(3.75);
    // y con los factores neutros, lo mismo: base 0 siempre en fotos
    const n = ajustarOjosCatalogo(ojos, true, 3.75, { separacion: 1, convergencia: 1 });
    expect(n.base).toBe(0);
    expect(n.convergencia).toBe(3.75);
    expect(n).not.toBe(ojos);
  });

  it('acepta los factores que devuelve factoresAjusteEstereo (los de la pantalla)', () => {
    const fact = factoresAjusteEstereo(1, 4, 2.2, { ventana: 0.5, relieve: 1.2, salida: 0 });
    const r = ajustarOjosCatalogo(ojos, false, 3.75, fact);
    expect(r.base).toBe(ojos.base * fact.separacion);
    expect(r.convergencia).toBe(ojos.convergencia * fact.convergencia);
    // con los ajustes neutros el resultado es idéntico al de sin factores
    const neutros = factoresAjusteEstereo(1, 4, 2.2, { ventana: 0, relieve: 1, salida: 0 });
    expect(neutros).toEqual({ separacion: 1, convergencia: 1 });
    expect(ajustarOjosCatalogo(ojos, false, 3.75, neutros)).toBe(ojos);
  });
});
