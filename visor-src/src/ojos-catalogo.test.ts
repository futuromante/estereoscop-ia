import { describe, it, expect } from 'vitest';
import { ajustarOjosCatalogo } from './ojos-catalogo';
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
