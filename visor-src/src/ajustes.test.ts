// ajustes.test.ts — Pruebas Vitest (entorno node) para ajustes.ts: topes del corrimiento de las
// fotos estéreo (H ±8 %, V ±5 %), valores iniciales neutros, desplazamiento simétrico por ojo con
// diferencia exacta corrimiento·ancho, rectángulo desplazado (puro, sin DOM) y el error claro de
// desplazarImagenCanvas sin DOM.
import { describe, expect, it } from 'vitest';
import {
  TOPE_CORRIMIENTO_H,
  TOPE_CORRIMIENTO_V,
  AJUSTES_FOTO_INICIAL,
  AJUSTES_OBJETO_INICIAL,
  limitarAjustesFoto,
  desplazamientoOjoFoto,
  rectanguloDesplazado,
  desplazarImagenCanvas,
  camposAjustesVista,
  cerrarAjustesPorFicha,
  type AjustesFoto,
} from './ajustes';
import { limitarAjustesObjeto } from './camara';

describe('constantes y valores iniciales', () => {
  it('los topes de corrimiento de fotos son fracciones del ancho (±8 % y ±5 %)', () => {
    expect(TOPE_CORRIMIENTO_H).toBe(0.08);
    expect(TOPE_CORRIMIENTO_V).toBe(0.05);
  });

  it('los ajustes iniciales son los neutros: reproducen el comportamiento anterior exacto', () => {
    expect(AJUSTES_OBJETO_INICIAL).toEqual({ ventana: 0, relieve: 1, salida: 0 });
    expect(AJUSTES_FOTO_INICIAL).toEqual({ corrimientoH: 0, corrimientoV: 0 });
    // y son estables según sus propios limitadores
    expect(limitarAjustesObjeto(AJUSTES_OBJETO_INICIAL)).toEqual(AJUSTES_OBJETO_INICIAL);
    expect(limitarAjustesFoto(AJUSTES_FOTO_INICIAL)).toEqual(AJUSTES_FOTO_INICIAL);
  });
});

describe('limitarAjustesFoto', () => {
  it('acota corrimientoH a [−0,08, 0,08] y corrimientoV a [−0,05, 0,05]', () => {
    expect(limitarAjustesFoto({ corrimientoH: 1, corrimientoV: 1 })).toEqual({ corrimientoH: 0.08, corrimientoV: 0.05 });
    expect(limitarAjustesFoto({ corrimientoH: -1, corrimientoV: -1 })).toEqual({ corrimientoH: -0.08, corrimientoV: -0.05 });
    expect(limitarAjustesFoto({ corrimientoH: 0.02, corrimientoV: -0.04 })).toEqual({ corrimientoH: 0.02, corrimientoV: -0.04 });
    // bordes exactos: dentro del rango vuelven idénticos
    expect(limitarAjustesFoto({ corrimientoH: 0.08, corrimientoV: 0.05 })).toEqual({ corrimientoH: 0.08, corrimientoV: 0.05 });
    expect(limitarAjustesFoto({ corrimientoH: -0.08, corrimientoV: -0.05 }).corrimientoH).toBe(-0.08);
  });

  it('usa 0 si falta un valor, si no es finito o si no hay objeto', () => {
    expect(limitarAjustesFoto({})).toEqual({ corrimientoH: 0, corrimientoV: 0 });
    expect(limitarAjustesFoto(undefined as unknown as Partial<AjustesFoto>)).toEqual({ corrimientoH: 0, corrimientoV: 0 });
    expect(limitarAjustesFoto({ corrimientoH: Number.NaN, corrimientoV: Number.NaN })).toEqual({ corrimientoH: 0, corrimientoV: 0 });
    expect(limitarAjustesFoto({ corrimientoH: Number.POSITIVE_INFINITY, corrimientoV: Number.NEGATIVE_INFINITY })).toEqual({ corrimientoH: 0, corrimientoV: 0 });
  });
});

describe('desplazamientoOjoFoto', () => {
  it('mono no se corre: { dx: 0, dy: 0 } exacto, sin importar los ajustes ni el ancho', () => {
    expect(desplazamientoOjoFoto(0, { corrimientoH: 0.05, corrimientoV: 0.03 }, 1000)).toEqual({ dx: 0, dy: 0 });
    expect(desplazamientoOjoFoto(0, AJUSTES_FOTO_INICIAL, 1920)).toEqual({ dx: 0, dy: 0 });
    // y con ajustes (0, 0) los ojos estereoscópicos tampoco: exactamente { dx: 0, dy: 0 }
    expect(desplazamientoOjoFoto(-1, AJUSTES_FOTO_INICIAL, 1000)).toEqual({ dx: 0, dy: 0 });
    expect(desplazamientoOjoFoto(1, AJUSTES_FOTO_INICIAL, 1000)).toEqual({ dx: 0, dy: 0 });
  });

  it('simétrico: el desplazamiento del ojo izquierdo es el opuesto exacto del derecho', () => {
    for (const ancho of [1000, 1920, 844, 390, 0.5]) {
      for (const ajustes of [
        { corrimientoH: 0.08, corrimientoV: 0.05 },
        { corrimientoH: 0.02, corrimientoV: -0.03 },
        { corrimientoH: -0.05, corrimientoV: 0.01 },
        { corrimientoH: 0, corrimientoV: 0 },
      ]) {
        const izq = desplazamientoOjoFoto(-1, ajustes, ancho);
        const der = desplazamientoOjoFoto(1, ajustes, ancho);
        // simétricos: opuestos el uno del otro (la suma da exactamente 0, sin −0 que confunda)
        expect(der.dx + izq.dx).toBe(0);
        expect(der.dy + izq.dy).toBe(0);
      }
    }
  });

  it('la diferencia derecha − izquierda es exactamente (corrimientoH·ancho, corrimientoV·ancho)', () => {
    for (const ancho of [1000, 1920, 844, 390, 0.5]) {
      for (const ajustes of [
        { corrimientoH: 0.08, corrimientoV: 0.05 },
        { corrimientoH: 0.02, corrimientoV: -0.03 },
        { corrimientoH: -0.05, corrimientoV: 0.01 },
        { corrimientoH: 0, corrimientoV: 0 },
      ]) {
        const izq = desplazamientoOjoFoto(-1, ajustes, ancho);
        const der = desplazamientoOjoFoto(1, ajustes, ancho);
        expect(der.dx - izq.dx).toBe(ajustes.corrimientoH * ancho);
        expect(der.dy - izq.dy).toBe(ajustes.corrimientoV * ancho);
      }
    }
  });

  it('el signo del corrimiento decide hacia dónde se corre cada ojo (mitad para cada uno)', () => {
    const der = desplazamientoOjoFoto(1, { corrimientoH: 0.08, corrimientoV: 0.05 }, 1000);
    expect(der.dx).toBe(40); // 0,08 · 1000 / 2
    expect(der.dy).toBe(25); // 0,05 · 1000 / 2
    const izq = desplazamientoOjoFoto(-1, { corrimientoH: 0.08, corrimientoV: 0.05 }, 1000);
    expect(izq.dx).toBe(-40);
    expect(izq.dy).toBe(-25);
    // corrimiento negativo: se invierte el sentido
    const izqNeg = desplazamientoOjoFoto(-1, { corrimientoH: -0.08, corrimientoV: 0 }, 1000);
    expect(izqNeg.dx).toBe(40);
    expect(izqNeg.dy).toBe(0); // con corrimientoV 0 la componente vertical no se mueve
  });

  it('acota los ajustes fuera de rango antes de aplicarlos', () => {
    const der = desplazamientoOjoFoto(1, { corrimientoH: 5, corrimientoV: -9 }, 1000);
    expect(der.dx).toBe((0.08 * 1000) / 2); // acotado a 0,08
    expect(der.dy).toBe((-0.05 * 1000) / 2); // acotado a −0,05
    const izq = desplazamientoOjoFoto(-1, { corrimientoH: 5, corrimientoV: -9 }, 1000);
    expect(der.dx - izq.dx).toBe(0.08 * 1000);
    expect(der.dy - izq.dy).toBe(-0.05 * 1000);
  });

  it('un ancho no finito vale 0: ningún ojo se corre', () => {
    const der = desplazamientoOjoFoto(1, { corrimientoH: 0.08, corrimientoV: 0.05 }, Number.NaN);
    const izq = desplazamientoOjoFoto(-1, { corrimientoH: 0.08, corrimientoV: 0.05 }, Number.POSITIVE_INFINITY);
    expect(der.dx).toBe(0);
    expect(der.dy).toBe(0);
    expect(izq.dx).toBe(0);
    expect(izq.dy).toBe(0);
  });
});

describe('rectanguloDesplazado', () => {
  it('sin desplazamiento cubre el lienzo entero', () => {
    expect(rectanguloDesplazado(800, 600, 0, 0)).toEqual({ x: 0, y: 0, ancho: 800, alto: 600 });
  });

  it('recorta lo que queda fuera del lienzo en cada dirección', () => {
    expect(rectanguloDesplazado(800, 600, 200, 0)).toEqual({ x: 200, y: 0, ancho: 600, alto: 600 });
    expect(rectanguloDesplazado(800, 600, -300, 0)).toEqual({ x: 0, y: 0, ancho: 500, alto: 600 });
    expect(rectanguloDesplazado(800, 600, 0, 150)).toEqual({ x: 0, y: 150, ancho: 800, alto: 450 });
    expect(rectanguloDesplazado(800, 600, 0, -100)).toEqual({ x: 0, y: 0, ancho: 800, alto: 500 });
    expect(rectanguloDesplazado(800, 600, 100, -50)).toEqual({ x: 100, y: 0, ancho: 700, alto: 550 });
    expect(rectanguloDesplazado(800, 600, -40, 25)).toEqual({ x: 0, y: 25, ancho: 760, alto: 575 });
  });

  it('un desplazamiento mayor que el tamaño deja la imagen afuera: lado cero', () => {
    expect(rectanguloDesplazado(800, 600, 800, 0).ancho).toBe(0);
    expect(rectanguloDesplazado(800, 600, -800, 0).ancho).toBe(0);
    expect(rectanguloDesplazado(800, 600, 0, 600).alto).toBe(0);
    expect(rectanguloDesplazado(800, 600, 0, -600).alto).toBe(0);
  });

  it('los valores no finitos se tratan como 0 (offset) o como lienzo vacío (tamaño)', () => {
    expect(rectanguloDesplazado(800, 600, Number.NaN, 10)).toEqual({ x: 0, y: 10, ancho: 800, alto: 590 });
    expect(rectanguloDesplazado(800, 600, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)).toEqual({ x: 0, y: 0, ancho: 800, alto: 600 });
    expect(rectanguloDesplazado(Number.NaN, 600, 0, 0)).toEqual({ x: 0, y: 0, ancho: 0, alto: 600 });
    expect(rectanguloDesplazado(800, Number.NaN, 0, 0)).toEqual({ x: 0, y: 0, ancho: 800, alto: 0 });
  });

  it('describe la región que desplazarImagenCanvas debe copiar: el corrimiento de la foto en píxeles', () => {
    // ojo izquierdo con el corrimiento máximo: la imagen se corre −40 px (y −25 px vertical)
    const { dx, dy } = desplazamientoOjoFoto(-1, { corrimientoH: 0.08, corrimientoV: 0.05 }, 1000);
    expect(rectanguloDesplazado(1000, 700, dx, dy)).toEqual({ x: 0, y: 0, ancho: 960, alto: 675 });
    // y el ojo derecho, con el corrimiento opuesto, recorta los bordes contrarios
    const der = desplazamientoOjoFoto(1, { corrimientoH: 0.08, corrimientoV: 0.05 }, 1000);
    expect(rectanguloDesplazado(1000, 700, der.dx, der.dy)).toEqual({ x: 40, y: 25, ancho: 960, alto: 675 });
  });
});

describe('desplazarImagenCanvas (ayudante con DOM)', () => {
  it('sin DOM lanza un error claro: en Node no hay document.createElement', () => {
    expect(() => desplazarImagenCanvas({} as CanvasImageSource, 800, 600, 10, -5)).toThrow(/DOM/);
  });
});

describe('camposAjustesVista (campo nuevo «ajustes» de estereoscop-ia/vista@1)', () => {
  it('para objetos 3D devuelve { tipo: "objeto", ventana, relieve } con los valores aplicados', () => {
    expect(camposAjustesVista(false, { ventana: 0.3, relieve: 1.25, salida: 0 }, { corrimientoH: 0.02, corrimientoV: 0.01 }))
      .toEqual({ tipo: 'objeto', ventana: 0.3, relieve: 1.25 });
    // los ajustes de foto no influyen en el subobjeto de un objeto 3D
    expect(camposAjustesVista(false, { ventana: 0.3, relieve: 1.25, salida: 0 }, { corrimientoH: 0.08, corrimientoV: -0.05 }))
      .toEqual({ tipo: 'objeto', ventana: 0.3, relieve: 1.25 });
  });

  it('con salida === 0 OMITE la clave `salida` (vista@1 con el valor por defecto idéntica a hoy) y con salida > 0 la incluye', () => {
    const sinSalida = camposAjustesVista(false, { ventana: 0.3, relieve: 1.25, salida: 0 }, AJUSTES_FOTO_INICIAL);
    expect(Object.hasOwn(sinSalida, 'salida')).toBe(false);
    expect(JSON.stringify(sinSalida)).toBe('{"tipo":"objeto","ventana":0.3,"relieve":1.25}');
    expect(camposAjustesVista(false, { ventana: 0.3, relieve: 1.25, salida: 0.75 }, AJUSTES_FOTO_INICIAL))
      .toEqual({ tipo: 'objeto', ventana: 0.3, relieve: 1.25, salida: 0.75 });
    expect(Object.hasOwn(camposAjustesVista(false, { ventana: 0.3, relieve: 1.25, salida: 0.75 }, AJUSTES_FOTO_INICIAL), 'salida')).toBe(true);
  });

  it('para fotos devuelve { tipo: "foto", corrimiento_h, corrimiento_v } en snake_case, sin los de objeto', () => {
    expect(camposAjustesVista(true, { ventana: 0.9, relieve: 1.5, salida: 0 }, { corrimientoH: 0.02, corrimientoV: -0.01 }))
      .toEqual({ tipo: 'foto', corrimiento_h: 0.02, corrimiento_v: -0.01 });
  });

  it('acota los valores fuera de rango antes de publicarlos (los mismos topes que aplican en el visor)', () => {
    expect(camposAjustesVista(false, { ventana: 2, relieve: -1, salida: 0 }, AJUSTES_FOTO_INICIAL))
      .toEqual({ tipo: 'objeto', ventana: 1, relieve: 0 });
    expect(camposAjustesVista(true, AJUSTES_OBJETO_INICIAL, { corrimientoH: 9, corrimientoV: -9 }))
      .toEqual({ tipo: 'foto', corrimiento_h: 0.08, corrimiento_v: -0.05 });
  });

  it('con los ajustes neutros (iniciales) reproduce el comportamiento anterior exacto', () => {
    const neutros = camposAjustesVista(false, AJUSTES_OBJETO_INICIAL, AJUSTES_FOTO_INICIAL);
    expect(neutros).toEqual({ tipo: 'objeto', ventana: 0, relieve: 1 });
    expect(Object.hasOwn(neutros, 'salida')).toBe(false); // sin clave `salida`: igual a antes del control
    expect(camposAjustesVista(true, AJUSTES_OBJETO_INICIAL, AJUSTES_FOTO_INICIAL))
      .toEqual({ tipo: 'foto', corrimiento_h: 0, corrimiento_v: 0 });
  });

  it('los valores dentro del rango vuelven idénticos: lo publicado es lo que el visor aplica', () => {
    for (const ventana of [0, 0.5, 1]) {
      for (const relieve of [0, 1, 1.5]) {
        expect(camposAjustesVista(false, { ventana, relieve, salida: 0 }, AJUSTES_FOTO_INICIAL)).toEqual({ tipo: 'objeto', ventana, relieve });
      }
    }
    for (const [h, v] of [[0.08, 0.05], [-0.08, -0.05], [0.01, 0], [0, 0]] as const) {
      expect(camposAjustesVista(true, AJUSTES_OBJETO_INICIAL, { corrimientoH: h, corrimientoV: v }))
        .toEqual({ tipo: 'foto', corrimiento_h: h, corrimiento_v: v });
    }
  });
});

describe('cerrarAjustesPorFicha (cierre de Ajustes al abrir o expandir la ficha)', () => {
  /** Espejo del estado de paneles de main.ts (EstadoHud['paneles']). */
  const paneles = (): { objetos: boolean; ficha: boolean; imprimir: boolean; ajustes?: boolean } =>
    ({ objetos: false, ficha: false, imprimir: false, ajustes: true });

  it('cierra paneles.ajustes y devuelve true cuando estaba abierto (hubo cierre real)', () => {
    const p = paneles();
    expect(cerrarAjustesPorFicha(p)).toBe(true);
    expect(p.ajustes).toBe(false);
  });

  it('si Ajustes ya estaba cerrado deja el estado igual y devuelve false', () => {
    const p = { objetos: true, ficha: false, imprimir: false, ajustes: false };
    expect(cerrarAjustesPorFicha(p)).toBe(false);
    expect(p).toEqual({ objetos: true, ficha: false, imprimir: false, ajustes: false });
  });

  it('acepta paneles sin el campo ajustes (opcional) y devuelve false', () => {
    const p: { ajustes?: boolean } = {};
    expect(cerrarAjustesPorFicha(p)).toBe(false);
    expect(p.ajustes).toBe(false);
  });

  it('no toca los demás paneles: el llamador decide objetos/imprimir/ficha', () => {
    const p = { objetos: true, ficha: false, imprimir: true, ajustes: true };
    cerrarAjustesPorFicha(p);
    expect(p.objetos).toBe(true);
    expect(p.ficha).toBe(false);
    expect(p.imprimir).toBe(true);
    expect(p.ajustes).toBe(false);
  });
});
