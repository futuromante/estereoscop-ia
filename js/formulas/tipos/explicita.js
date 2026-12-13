// Superficie explícita z = f(x, y) muestreada en una rejilla regular.

import { mallaDesdeGrilla } from '../../relieve/heightfield.js';
import { compilarExpresiones, crearScope, evaluarNumero } from '../expr.js';

/** Elige la exageración para que el relieve ocupe 0,6 del lado horizontal mayor. */
function exageracionRelativa(grilla) {
  const rango = grilla.max - grilla.min;
  if (!(rango > 0)) return 1;
  const mayor = Math.max(grilla.ancho * grilla.celdaX, grilla.alto * grilla.celdaY, 1e-9);
  return 0.6 * mayor / rango;
}

export function construir(THREE, ficha, valores, { resolucionFactor = 1 } = {}) {
  const ancho = Math.max(2, Math.round(ficha.resolucion[0] * resolucionFactor));
  const alto = Math.max(2, Math.round(ficha.resolucion[1] * resolucionFactor));
  const [x0, x1] = ficha.dominio.x;
  const [y0, y1] = ficha.dominio.y;
  const celdaX = (x1 - x0) / (ancho - 1);
  const celdaY = (y1 - y0) / (alto - 1);

  const compiladas = compilarExpresiones({ z: ficha.expr.z });
  const scope = crearScope();
  Object.assign(scope, valores);

  const alturas = new Float32Array(ancho * alto);
  let min = Infinity;
  let max = -Infinity;
  for (let fila = 0; fila < alto; fila++) {
    const y = y0 + fila * celdaY;
    scope.y = y;
    for (let col = 0; col < ancho; col++) {
      scope.x = x0 + col * celdaX;
      const bruto = evaluarNumero(compiladas.z, scope);
      const h = Number.isFinite(bruto) ? bruto : 0;
      alturas[fila * ancho + col] = h;
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) min = max = 0;

  const grilla = { alturas, ancho, alto, celdaX, celdaY, min, max };
  if (ficha.aspecto === 'cuadrado') {
    // La huella horizontal es cuadrada; el muestreo ya usó las celdas reales del dominio.
    const celda = 1 / (Math.max(ancho, alto) - 1);
    grilla.celdaX = celda;
    grilla.celdaY = celda;
  }
  const malla = mallaDesdeGrilla(THREE, grilla, {
    rampa: 'viridis',
    exageracion: exageracionRelativa(grilla)
  });
  malla.userData = { min, max, rango: { x: [x0, x1], y: [y0, y1], z: [min, max] } };
  return malla;
}
