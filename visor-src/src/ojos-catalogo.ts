import type { Ojos } from './escena';
import type { ParametrosSalida } from './camara';

/** Factores de exhibición de un objeto 3D para la fase C: los devuelve factoresAjusteEstereo
 *  (camara.ts) a partir de los ajustes de ventana y relieve. Estructuralmente compatible. */
export interface FactoresObjeto {
  separacion: number;
  convergencia: number;
}

/** Aplica el cálculo conjunto de «Salir de la pantalla» a los ojos de catálogo (impresión y
 *  exportación). Con salida === 0 devuelve `ojos` tal cual: 100 % idéntico a hoy; con salida > 0
 *  manda `parametros` (base y convergencia ya calculadas sobre el rango completo). */
export function aplicarSalidaOjosCatalogo(ojos: Ojos, salida: number, parametros: ParametrosSalida): Ojos {
  if (!(salida > 0)) return ojos;
  return { ...ojos, base: parametros.base, convergencia: parametros.convergencia };
}

/** Ajusta los ojos de catálogo con los mismos ajustes de la fase C que la pantalla:
 *  - fotos estéreo reales: sin separación de cámaras (base 0 siempre, aunque se pasen factores)
 *    y con la convergencia en la distancia al objetivo.
 *  - objetos 3D: si se pasan factores de exhibición, aplica base·separación y
 *    convergencia·convergencia (la ventana y el relieve del objeto, exactamente como en pantalla).
 *    Sin factores, o con los neutros (1, 1), devuelve los ojos tal cual: idéntico al comportamiento
 *    anterior, hasta en la referencia. */
export function ajustarOjosCatalogo(ojos: Ojos, esFoto: boolean, distanciaObjetivo: number, factoresObjeto?: FactoresObjeto): Ojos {
  if (esFoto) {
    const convergencia = Number.isFinite(distanciaObjetivo) && distanciaObjetivo > 0 ? distanciaObjetivo : ojos.convergencia;
    return { ...ojos, base: 0, convergencia };
  }
  if (!factoresObjeto || (factoresObjeto.separacion === 1 && factoresObjeto.convergencia === 1)) return ojos;
  return { ...ojos, base: ojos.base * factoresObjeto.separacion, convergencia: ojos.convergencia * factoresObjeto.convergencia };
}
