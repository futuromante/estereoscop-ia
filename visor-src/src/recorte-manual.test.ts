import { describe, it, expect } from 'vitest';
import {
  normalizarPar, recorteInicial, moverRect, redimensionarRect, intercambiarLados, paresIguales, minLado,
  type ParRecorte, type AsaRecorte,
} from './recorte-manual';

function verificarPar(par: ParRecorte, W: number, H: number): void {
  const m = minLado(W, H);
  expect(par.izq.w).toBe(par.der.w);
  expect(par.izq.h).toBe(par.der.h);
  for (const r of [par.izq, par.der]) {
    expect(Number.isInteger(r.x)).toBe(true);
    expect(Number.isInteger(r.y)).toBe(true);
    expect(Number.isInteger(r.w)).toBe(true);
    expect(Number.isInteger(r.h)).toBe(true);
    expect(r.w).toBeGreaterThanOrEqual(m);
    expect(r.h).toBeGreaterThanOrEqual(m);
    expect(r.w).toBeLessThanOrEqual(W);
    expect(r.h).toBeLessThanOrEqual(H);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(W);
    expect(r.y + r.h).toBeLessThanOrEqual(H);
  }
}

describe('recorte manual: lógica pura', () => {
  it('recorteInicial sin corte automático arma dos rectángulos centrados e iguales', () => {
    const W = 1000, H = 600;
    const par = recorteInicial(W, H);
    verificarPar(par, W, H);
    expect(par.izq.w).toBe(par.der.w);
    expect(par.izq.h).toBe(par.der.h);
    expect(par.izq.w).toBeGreaterThan(W * 0.35);
    expect(par.izq.h).toBeGreaterThan(H * 0.75);
    expect(par.izq.y).toBe(par.der.y);
    expect(par.der.x).toBeGreaterThan(par.izq.x + par.izq.w); // lado a lado, con separación
    expect(par.izq.x).toBeGreaterThan(0);
    expect(W - (par.der.x + par.der.w)).toBeGreaterThan(0);
  });

  it('recorteInicial con corte automático lo normaliza', () => {
    const W = 800, H = 500;
    const auto: ParRecorte = {
      izq: { x: 20, y: 30, w: 300, h: 420 },
      der: { x: 360, y: 30, w: 300, h: 420 },
    };
    const par = recorteInicial(W, H, auto);
    verificarPar(par, W, H);
    expect(par).toEqual({
      izq: { x: 20, y: 30, w: 300, h: 420 },
      der: { x: 360, y: 30, w: 300, h: 420 },
    });
  });

  it('normalizarPar iguala tamaños, redondea, acota al mínimo y mete las posiciones en la imagen', () => {
    const W = 640, H = 480;
    const par = normalizarPar({
      izq: { x: -50, y: 900, w: 300.4, h: 200.6 },
      der: { x: 1000, y: -20, w: 180.2, h: 250.1 },
    }, W, H);
    verificarPar(par, W, H);
    expect(par.izq.w).toBe(180);
    expect(par.izq.h).toBe(201);
    expect(par.der.w).toBe(180);
    expect(par.der.h).toBe(201);
    expect(par.izq.x).toBe(0);
    expect(par.izq.y).toBe(H - 201);
    expect(par.der.x).toBe(W - 180);
    expect(par.der.y).toBe(0);

    // Por debajo de minLado: sube al mínimo; por encima del ancho: baja al máximo.
    const chico = normalizarPar({ izq: { x: 0, y: 0, w: 2, h: 3 }, der: { x: 10, y: 10, w: 4, h: 5 } }, W, H);
    verificarPar(chico, W, H);
    expect(chico.izq.w).toBe(minLado(W, H));
    expect(chico.izq.h).toBe(minLado(W, H));

    const grande = normalizarPar({ izq: { x: 0, y: 0, w: 2000, h: 2000 }, der: { x: 0, y: 0, w: 2000, h: 2000 } }, W, H);
    verificarPar(grande, W, H);
    expect(grande.izq.w).toBe(W);
    expect(grande.izq.h).toBe(H);
    expect(grande.izq.x).toBe(0);
    expect(grande.der.x).toBe(0);
  });

  it('moverRect mueve solo el rectángulo elegido y acota a los bordes sin cambiar tamaños', () => {
    const W = 500, H = 400;
    const par: ParRecorte = {
      izq: { x: 40, y: 50, w: 160, h: 120 },
      der: { x: 260, y: 70, w: 160, h: 120 },
    };
    const movido = moverRect(par, 'izq', 30, -20, W, H);
    expect(movido.izq).toEqual({ x: 70, y: 30, w: 160, h: 120 });
    expect(movido.der).toEqual(par.der);
    expect(par.izq).toEqual({ x: 40, y: 50, w: 160, h: 120 }); // no muta el original

    const topeIzq = moverRect(par, 'izq', -9999, -9999, W, H);
    expect(topeIzq.izq).toEqual({ x: 0, y: 0, w: 160, h: 120 });
    const topeDer = moverRect(par, 'der', 9999, 9999, W, H);
    expect(topeDer.der).toEqual({ x: W - 160, y: H - 120, w: 160, h: 120 });
    expect(topeDer.izq).toEqual(par.izq);
  });

  it('redimensionarRect desde las 4 esquinas mantiene tamaños iguales y dentro de la imagen', () => {
    const W = 900, H = 600;
    const base: ParRecorte = {
      izq: { x: 100, y: 80, w: 200, h: 150 },
      der: { x: 500, y: 100, w: 200, h: 150 },
    };
    const casos: { asa: AsaRecorte; dx: number; dy: number }[] = [
      { asa: 'nw', dx: -30, dy: -20 },
      { asa: 'ne', dx: 40, dy: 25 },
      { asa: 'sw', dx: -25, dy: 30 },
      { asa: 'se', dx: 50, dy: -15 },
    ];
    for (const { asa, dx, dy } of casos) {
      for (const lado of ['izq', 'der'] as const) {
        const res = redimensionarRect(base, lado, asa, dx, dy, W, H);
        verificarPar(res, W, H);
        expect(res.izq.w).toBe(res.der.w);
        expect(res.izq.h).toBe(res.der.h);
      }
    }
  });

  it('redimensionarRect acota extremos, respeta minLado y reacomoda el otro rectángulo si hace falta', () => {
    const W = 900, H = 600;
    const base: ParRecorte = {
      izq: { x: 100, y: 80, w: 200, h: 150 },
      der: { x: 500, y: 100, w: 200, h: 150 },
    };
    // Agrandar izq desde se hasta el máximo: el otro no puede quedar fuera.
    const grande = redimensionarRect(base, 'izq', 'se', 9999, 9999, W, H);
    verificarPar(grande, W, H);
    expect(grande.izq).toEqual({ x: 100, y: 80, w: 800, h: 520 });
    expect(grande.der.w).toBe(800);
    expect(grande.der.h).toBe(520);
    expect(grande.der.x).toBe(W - 800);
    expect(grande.der.y).toBe(H - 520);

    // Achicar izq desde nw hasta el mínimo: no baja de minLado ni sale de la imagen.
    const chico = redimensionarRect(base, 'izq', 'nw', 9999, 9999, W, H);
    verificarPar(chico, W, H);
    expect(chico.izq.w).toBe(minLado(W, H));
    expect(chico.izq.h).toBe(minLado(W, H));
    expect(chico.izq.x).toBe(100 + 200 - minLado(W, H));
    expect(chico.izq.y).toBe(80 + 150 - minLado(W, H));

    // Redimensionar der desde nw hacia afuera del borde superior/izquierdo.
    const derGrande = redimensionarRect(base, 'der', 'nw', -9999, -9999, W, H);
    verificarPar(derGrande, W, H);
    expect(derGrande.der.x).toBe(0);
    expect(derGrande.der.y).toBe(0);
    expect(derGrande.der.w).toBe(700);
    expect(derGrande.der.h).toBe(250);
    expect(derGrande.izq.w).toBe(700);
    expect(derGrande.izq.h).toBe(250);
  });

  it('intercambiarLados devuelve un par nuevo con izquierda y derecha invertidas', () => {
    const par: ParRecorte = {
      izq: { x: 10, y: 20, w: 100, h: 80 },
      der: { x: 200, y: 30, w: 100, h: 80 },
    };
    const cambiado = intercambiarLados(par);
    expect(cambiado).toEqual({ izq: par.der, der: par.izq });
    expect(cambiado).not.toBe(par);
    expect(cambiado.izq).not.toBe(par.der);
    expect(cambiado.der).not.toBe(par.izq);
    expect(intercambiarLados(cambiado)).toEqual(par);
  });

  it('paresIguales compara x, y, w y h de ambos lados', () => {
    const base: ParRecorte = {
      izq: { x: 10, y: 20, w: 100, h: 80 },
      der: { x: 200, y: 30, w: 100, h: 80 },
    };
    expect(paresIguales(base, { izq: { ...base.izq }, der: { ...base.der } })).toBe(true);
    expect(paresIguales(base, { izq: { ...base.izq, x: 11 }, der: { ...base.der } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq, y: 21 }, der: { ...base.der } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq, w: 101 }, der: { ...base.der } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq, h: 81 }, der: { ...base.der } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq }, der: { ...base.der, x: 201 } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq }, der: { ...base.der, y: 31 } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq }, der: { ...base.der, w: 101 } })).toBe(false);
    expect(paresIguales(base, { izq: { ...base.izq }, der: { ...base.der, h: 81 } })).toBe(false);
    expect(paresIguales(base, intercambiarLados(base))).toBe(false);
  });
});
