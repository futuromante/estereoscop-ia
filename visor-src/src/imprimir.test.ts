// imprimir.test.ts — Pruebas Vitest (entorno node) para la parte pura de la impresión con los
// ajustes de la fase C:
// - los ojos que generar() le pasa a imprimir() traen la base y la convergencia ajustadas
//   (ajustarOjosCatalogo con los factores de factoresAjusteEstereo), y el frustum por ojo que
//   imprimir renderiza (camaraOjo → frustumOjo) refleja esos factores;
// - el corrimiento de las fotos se aplica exacto en estéreo (cada ojo su mitad) y centrado (0, 0)
//   en mono, donde la única vista es el ojo 0, que ve la capa 1 (ojo izquierdo); con ajustes
//   (0, 0) ambos caminos dan lo mismo y restaurar es reaplicar el desplazamiento de pantalla.
// La impresión misma necesita DOM (canvas, WebGL): la cubre el visor en el navegador.
import { describe, expect, it } from 'vitest';
import { desplazamientoImpresionFoto, TAMANOS } from './imprimir';
import { AJUSTES_FOTO_INICIAL, desplazamientoOjoFoto } from './ajustes';
import { ajustarOjosCatalogo } from './ojos-catalogo';
import { factoresAjusteEstereo, frustumOjo } from './camara';
import type { Ojos } from './escena';

const ojos: Ojos = { base: 0.064, convergencia: 2.5, tanH: 18 / 85, aspecto: 1.4, cerca: 0.1, lejos: 100 };

describe('ojos de impresión en objetos 3D (los que generar() pasa a imprimir())', () => {
  it('traen la base y la convergencia con los factores de ventana y relieve aplicados', () => {
    const fact = factoresAjusteEstereo(1, 4, 2.2, { ventana: 0.4, relieve: 1.3, salida: 0 });
    const o = ajustarOjosCatalogo(ojos, false, 3.75, fact);
    expect(o.base).toBe(ojos.base * fact.separacion);
    expect(o.convergencia).toBe(ojos.convergencia * fact.convergencia);
  });

  it('el frustum por ojo que imprimir renderiza (camaraOjo → frustumOjo) refleja esos factores', () => {
    const fact = factoresAjusteEstereo(1, 4, 2.2, { ventana: 0.4, relieve: 1.3, salida: 0 });
    const o = ajustarOjosCatalogo(ojos, false, 3.75, fact);
    const f = frustumOjo(1, o.base, o.convergencia, o.tanH, o.aspecto, o.cerca, o.lejos);
    const f0 = frustumOjo(1, ojos.base, ojos.convergencia, o.tanH, o.aspecto, o.cerca, o.lejos);
    // el corrimiento de ventana off-axis escala exactamente por separación / convergencia:
    // offsetX = −ojo·(base/2)·(cerca/C) con base·separación y C·factor
    expect((f.derecha - o.cerca * o.tanH) / (f0.derecha - o.cerca * o.tanH)).toBeCloseTo(fact.separacion / fact.convergencia, 12);
    // y el ancho del frustum no depende de base ni convergencia (cámaras paralelas off-axis)
    expect(f.derecha - f.izquierda).toBeCloseTo(f0.derecha - f0.izquierda, 12);
  });

  it('con los ajustes neutros los ojos y el frustum son idénticos a los de antes de la fase C', () => {
    const neutros = factoresAjusteEstereo(1, 4, 2.2, { ventana: 0, relieve: 1, salida: 0 });
    expect(neutros).toEqual({ separacion: 1, convergencia: 1 });
    expect(ajustarOjosCatalogo(ojos, false, 3.75, neutros)).toBe(ojos);
    const f = frustumOjo(0, ojos.base, ojos.convergencia, ojos.tanH, ojos.aspecto, ojos.cerca, ojos.lejos);
    expect(f.izquierda).toBe(-ojos.cerca * ojos.tanH);
    expect(f.derecha).toBe(ojos.cerca * ojos.tanH); // mono (ojo 0): sin corrimiento de ventana
  });
});

describe('desplazamientoImpresionFoto (corrimiento de las fotos al imprimir)', () => {
  it('en estéreo aplica exactamente el corrimiento de pantalla: cada ojo su mitad', () => {
    for (const ancho of [1000, 1920, 844]) {
      for (const ajustes of [
        { corrimientoH: 0.08, corrimientoV: 0.05 },
        { corrimientoH: -0.03, corrimientoV: 0.02 },
        AJUSTES_FOTO_INICIAL,
      ]) {
        expect(desplazamientoImpresionFoto(-1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(-1, ajustes, ancho));
        expect(desplazamientoImpresionFoto(1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(1, ajustes, ancho));
      }
    }
  });

  it('la diferencia derecha − izquierda sigue siendo el corrimiento·ancho exacto', () => {
    const ajustes = { corrimientoH: 0.05, corrimientoV: -0.02 };
    const ancho = 1600;
    const izq = desplazamientoImpresionFoto(-1, ajustes, ancho, false);
    const der = desplazamientoImpresionFoto(1, ajustes, ancho, false);
    expect(der.dx - izq.dx).toBe(ajustes.corrimientoH * ancho);
    expect(der.dy - izq.dy).toBe(ajustes.corrimientoV * ancho);
  });

  it('en mono no desplaza: los planos quedan centrados (0, 0) aunque el corrimiento sea el máximo', () => {
    const ajustes = { corrimientoH: 0.08, corrimientoV: 0.05 };
    for (const ojo of [-1, 0, 1] as const) {
      expect(desplazamientoImpresionFoto(ojo, ajustes, 1000, true)).toEqual({ dx: 0, dy: 0 });
    }
  });

  it('con ajustes (0, 0) mono y estéreo dan lo mismo: { dx: 0, dy: 0 }, idéntico al resultado anterior', () => {
    for (const ojo of [-1, 0, 1] as const) {
      expect(desplazamientoImpresionFoto(ojo, AJUSTES_FOTO_INICIAL, 1000, true)).toEqual({ dx: 0, dy: 0 });
      expect(desplazamientoImpresionFoto(ojo, AJUSTES_FOTO_INICIAL, 1000, false)).toEqual({ dx: 0, dy: 0 });
    }
  });

  it('restaurar al terminar es reaplicar el corrimiento de pantalla: vuelve a la mitad exacta de cada ojo', () => {
    const ajustes = { corrimientoH: 0.05, corrimientoV: -0.02 };
    const ancho = 1600;
    // imprimir en mono centra los planos…
    expect(desplazamientoImpresionFoto(-1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
    expect(desplazamientoImpresionFoto(1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
    // …y al terminar, reaplicar el desplazamiento estéreo deja cada plano exactamente donde estaba
    expect(desplazamientoImpresionFoto(-1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(-1, ajustes, ancho));
    expect(desplazamientoImpresionFoto(1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(1, ajustes, ancho));
  });

  it('en pantalla el modo manda: en mono la foto queda centrada (0, 0) y al salir de mono vuelve el corrimiento guardado', () => {
    const ajustes = { corrimientoH: 0.05, corrimientoV: -0.02 };
    const ancho = 1600;
    // modo mono en pantalla (aplicarCorrimientoFoto centra cuando modoCtl.modo === 'mono'):
    // los dos planos quedan en (0, 0) aunque el corrimiento guardado sea el máximo
    expect(desplazamientoImpresionFoto(-1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
    expect(desplazamientoImpresionFoto(1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
    // al pasar a cualquier modo estéreo (cruzado, paralelo o anaglifo) reaplicar con mono = false
    // devuelve cada plano exactamente a su mitad del corrimiento guardado
    expect(desplazamientoImpresionFoto(-1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(-1, ajustes, ancho));
    expect(desplazamientoImpresionFoto(1, ajustes, ancho, false)).toEqual(desplazamientoOjoFoto(1, ajustes, ancho));
    // y al volver a mono se vuelve a centrar: idempotente, sin corrimiento remanente
    expect(desplazamientoImpresionFoto(-1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
    expect(desplazamientoImpresionFoto(1, ajustes, ancho, true)).toEqual({ dx: 0, dy: 0 });
  });

  it('los tamaños de hoja no cambian con los ajustes (la fase C no toca la disposición)', () => {
    expect(TAMANOS.pantalla).toEqual({ w: 1920, h: 1200, nombre: 'Pantalla (1920 × 1200)' });
    expect(TAMANOS.a4).toEqual({ w: 3508, h: 2480, nombre: 'A4 300 dpi (3508 × 2480)' });
  });
});
