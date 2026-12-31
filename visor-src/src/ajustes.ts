// ajustes.ts — Ajustes de exhibición estéreo como estado puro (sin DOM, testeable en Node).
// Reúne las dos familias de ajustes de la fase C:
// - Objetos 3D: ventana, relieve y salida (AjustesObjeto3D; su matemática sobre la cámara vive en camara.ts).
// - Fotos estéreo: corrimiento horizontal y vertical del par (AjustesFoto).
// Los valores iniciales son los neutros: reproducen exactamente el comportamiento anterior
// (sin ventana, relieve base, sin corrimiento). El corrimiento de las fotos es simétrico: cada ojo
// se corre la mitad, hacia afuera, así la diferencia relativa entre ojo derecho e izquierdo es
// exactamente el corrimiento pedido y el mono queda sin moverse.

import { limitarAjustesObjeto, type AjustesObjeto3D } from './camara';

/** Corrimiento horizontal máximo de las fotos estéreo: fracción del ancho (±8 %). */
export const TOPE_CORRIMIENTO_H = 0.08;
/** Corrimiento vertical máximo de las fotos estéreo: fracción del ancho (±5 %). */
export const TOPE_CORRIMIENTO_V = 0.05;

/** Ajustes de una foto estéreo: corrimiento del par como fracción del ancho. */
export interface AjustesFoto {
  corrimientoH: number;
  corrimientoV: number;
}

/** Ajustes iniciales de los objetos 3D: sin ventana (comportamiento actual exacto), relieve base
 *  y salida 0 («Detrás»: 100 % idéntico a hoy). */
export const AJUSTES_OBJETO_INICIAL: AjustesObjeto3D = { ventana: 0, relieve: 1, salida: 0 };
/** Ajustes iniciales de las fotos: sin corrimiento. */
export const AJUSTES_FOTO_INICIAL: AjustesFoto = { corrimientoH: 0, corrimientoV: 0 };

/** Acota los ajustes de foto al rango válido: corrimientoH en [−0,08, 0,08] y corrimientoV en
 *  [−0,05, 0,05]; 0 si falta un valor, si no es finito o si no hay objeto. Los valores dentro del
 *  rango vuelven idénticos. */
export function limitarAjustesFoto(a: Partial<AjustesFoto>): AjustesFoto {
  const h = a && typeof a.corrimientoH === 'number' && Number.isFinite(a.corrimientoH) ? a.corrimientoH : 0;
  const v = a && typeof a.corrimientoV === 'number' && Number.isFinite(a.corrimientoV) ? a.corrimientoV : 0;
  return {
    corrimientoH: Math.max(-TOPE_CORRIMIENTO_H, Math.min(TOPE_CORRIMIENTO_H, h)),
    corrimientoV: Math.max(-TOPE_CORRIMIENTO_V, Math.min(TOPE_CORRIMIENTO_V, v)),
  };
}

/** Desplazamiento de un ojo para una foto estéreo, en unidades de escena (o píxeles si `ancho` está
 *  en píxeles). Simétrico: el ojo izquierdo (−1) se corre (−corrimientoH·ancho/2, −corrimientoV·ancho/2),
 *  el derecho (+1) se corre (+corrimientoH·ancho/2, +corrimientoV·ancho/2) y el mono (0) no se corre;
 *  la diferencia derecha − izquierda es exactamente (corrimientoH·ancho, corrimientoV·ancho). Con
 *  ajustes fuera de rango usa los valores acotados (limitarAjustesFoto); un `ancho` no finito vale 0. */
export function desplazamientoOjoFoto(
  ojo: -1 | 0 | 1,
  ajustes: AjustesFoto,
  ancho: number,
): { dx: number; dy: number } {
  if (ojo === 0) return { dx: 0, dy: 0 };
  const a = limitarAjustesFoto(ajustes);
  const w = Number.isFinite(ancho) ? ancho : 0;
  const s = ojo < 0 ? -1 : 1;
  // El «+ 0» normaliza el −0 que puede producir el signo con corrimiento cero: siempre 0 positivo.
  return { dx: (s * a.corrimientoH * w) / 2 + 0, dy: (s * a.corrimientoV * w) / 2 + 0 };
}

/** Rectángulo dentro de un lienzo: origen arriba-izquierda, tamaños en píxeles. */
export interface Rectangulo {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Subobjeto `ajustes` del campo nuevo de la exportación estereoscop-ia/vista@1: los ajustes de la
 *  fase C que la vista tiene aplicados, en el mismo snake_case que el resto del JSON. Para objetos
 *  3D la ventana, el relieve y —solo si es distinta de 0 («Detrás», el valor por defecto)— la
 *  salida; para fotos el corrimiento del par. Usa los valores acotados por sus limitadores: son
 *  exactamente los que el visor aplica en pantalla, impresión y exportación. */
export type AjustesVista =
  | { tipo: 'objeto'; ventana: number; relieve: number; salida?: number }
  | { tipo: 'foto'; corrimiento_h: number; corrimiento_v: number };

/** Campos `ajustes` de la vista exportada, según el tipo de pieza. Puro y testeable en Node.
 *  Con salida === 0 la clave `salida` se OMITE: así una vista@1 con el valor por defecto
 *  (ausente = 0 = «Detrás») es 100 % idéntica, byte a byte en ese campo, a lo que se exportaba
 *  antes de que existiera el control. Con salida > 0 la clave se incluye. */
export function camposAjustesVista(esFoto: boolean, ajustesObjeto: AjustesObjeto3D, ajustesFoto: AjustesFoto): AjustesVista {
  if (esFoto) {
    const f = limitarAjustesFoto(ajustesFoto);
    return { tipo: 'foto', corrimiento_h: f.corrimientoH, corrimiento_v: f.corrimientoV };
  }
  const o = limitarAjustesObjeto(ajustesObjeto);
  return o.salida > 0
    ? { tipo: 'objeto', ventana: o.ventana, relieve: o.relieve, salida: o.salida }
    : { tipo: 'objeto', ventana: o.ventana, relieve: o.relieve };
}

/** Región de una imagen de ancho×alto que sigue visible dentro del lienzo cuando la imagen se
 *  desplaza (dxPx, dyPx): la intersección del rectángulo desplazado [dx, dx+ancho) × [dy, dy+alto)
 *  con el lienzo [0, ancho) × [0, alto). Pura y testeable en Node sin DOM: con un desplazamiento
 *  que deja la imagen afuera por completo, el rectángulo queda de lado cero. Los valores no finitos
 *  se tratan como 0 (offset) o como lienzo vacío (tamaño). */
export function rectanguloDesplazado(ancho: number, alto: number, dxPx: number, dyPx: number): Rectangulo {
  const w = Number.isFinite(ancho) ? Math.max(0, ancho) : 0;
  const h = Number.isFinite(alto) ? Math.max(0, alto) : 0;
  const dx = Number.isFinite(dxPx) ? dxPx : 0;
  const dy = Number.isFinite(dyPx) ? dyPx : 0;
  const x0 = Math.max(0, dx);
  const x1 = Math.min(w, dx + w);
  const y0 = Math.max(0, dy);
  const y1 = Math.min(h, dy + h);
  return { x: x0, y: y0, ancho: Math.max(0, x1 - x0), alto: Math.max(0, y1 - y0) };
}

/** Cierra el panel «Ajustes» del HUD cuando la ficha se abre, expande o acopla (fase C): muta el
 *  estado de paneles dado (paneles.ajustes = false) y devuelve true si estaba abierto (hubo cierre
 *  real). Pura y testeable en Node: no toca el DOM ni el HUD; el llamador refresca después la clase
 *  «panel-ajustes-abierto» del body (vía actualizarInterfaz() o toggle explícito) para que la
 *  pestaña «Fuentes ajenas» vuelva a verse de inmediato. No toca ningún otro panel. */
export function cerrarAjustesPorFicha(paneles: { ajustes?: boolean }): boolean {
  const estaba = Boolean(paneles.ajustes);
  paneles.ajustes = false;
  return estaba;
}

/** Copia `origen` (imagen, canvas, video…) en un lienzo nuevo de ancho×alto desplazado (dxPx, dyPx)
 *  píxeles, con `fondo` (color CSS) opcional detrás; solo se dibuja la parte que queda dentro del
 *  lienzo (rectanguloDesplazado). Helper para la vista 2D y la impresión, que necesitan DOM: sin
 *  document.createElement lanza un error claro. */
export function desplazarImagenCanvas(
  origen: CanvasImageSource,
  ancho: number,
  alto: number,
  dxPx: number,
  dyPx: number,
  fondo?: string,
): HTMLCanvasElement {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    throw new Error('desplazarImagenCanvas: requiere DOM (document.createElement)');
  }
  const w = Number.isFinite(ancho) ? Math.max(1, Math.round(ancho)) : 1;
  const h = Number.isFinite(alto) ? Math.max(1, Math.round(alto)) : 1;
  const lienzo = document.createElement('canvas');
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('desplazarImagenCanvas: el lienzo no dio contexto 2D');
  if (fondo !== undefined) {
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, w, h);
  }
  const r = rectanguloDesplazado(w, h, dxPx, dyPx);
  if (r.ancho > 0 && r.alto > 0) {
    ctx.drawImage(origen, r.x - dxPx, r.y - dyPx, r.ancho, r.alto, r.x, r.y, r.ancho, r.alto);
  }
  return lienzo;
}
