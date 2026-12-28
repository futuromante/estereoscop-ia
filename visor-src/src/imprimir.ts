// «Imprimir»: renderiza la vista actual fuera de pantalla, por mosaicos, y arma la hoja con la ficha en estéreo.
import { mosaicos } from './camara';
import { desplazamientoOjoFoto, type AjustesFoto } from './ajustes';
import { DUBOIS_ROJO_CIAN, DUBOIS_VERDE_MAGENTA, mezclarAnaglifo } from './anaglifo';
import { corrimiento, COLOR, FUENTE, PROFUNDIDAD, type Nivel, type Ojo, type FilaFicha } from './hud';
import { tieneAtribucion, type Objeto } from './catalogo';
import type { Visor3D, Ojos } from './escena';
import type { ModoVisor } from './modo';

/** Vocabulario de modos del visor: es el vocabulario unificado de modo.ts. */
export type Modo = ModoVisor;
export const TAMANOS = {
  pantalla: { w: 1920, h: 1200, nombre: 'Pantalla (1920 × 1200)' },
  a4: { w: 3508, h: 2480, nombre: 'A4 300 dpi (3508 × 2480)' },
} as const;
export type Tamano = keyof typeof TAMANOS;

/** Desplazamiento de los planos de la foto montada durante la impresión, por ojo. En estéreo es
 *  exactamente el corrimiento de pantalla (desplazamientoOjoFoto: cada ojo la mitad, hacia afuera,
 *  diferencia derecha − izquierda = corrimiento·ancho). En mono la única vista es el ojo 0, que ve
 *  la capa 1 (ojo izquierdo): los planos quedan centrados (0, 0) para que la hoja no salga corrida;
 *  con ajustes (0, 0) los dos caminos dan (0, 0) y el resultado es idéntico al de antes. Puro y sin
 *  DOM: testeable en Node. */
export function desplazamientoImpresionFoto(ojo: -1 | 0 | 1, ajustes: AjustesFoto, ancho: number, mono: boolean): { dx: number; dy: number } {
  if (mono) return { dx: 0, dy: 0 };
  return desplazamientoOjoFoto(ojo, ajustes, ancho);
}

export interface ResultadoImpresion {
  canvas: HTMLCanvasElement;
  disposicion: {
    modo: Modo; hoja: [number, number];
    vistas: { ojo: Ojo; x: number; y: number; w: number; h: number }[];
    /** filas: y en coordenadas de la hoja; x0 y x1 relativos al borde izquierdo de cada vista */
    placa: { x: number; y: number; w: number; h: number; filas: { nivel: Nivel; y: number; h: number; x0: number; x1: number }[] };
    disparidad_max: number; niveles: Record<Nivel, number>;
  };
}

interface Placa { titulo: string; filas: FilaFicha[]; pie: string }

function envolver(ctx: CanvasRenderingContext2D, t: string, max: number, font: string): string[] {
  ctx.font = font;
  const ancho = (s: string) => ctx.measureText(s).width;
  const trozos = (p: string): string[] => {
    if (ancho(p) <= max) return [p];
    const out: string[] = []; let cur = '';
    for (const ch of p) { if (ancho(cur + ch) <= max || !cur) cur += ch; else { out.push(cur); cur = ch; } }
    if (cur) out.push(cur); return out;
  };
  const palabras = t.split(/\s+/); const out: string[] = []; let cur = '';
  for (const p of palabras) {
    for (const parte of trozos(p)) {
      const prueba = cur ? cur + ' ' + parte : parte;
      if (ancho(prueba) <= max || !cur) cur = prueba; else { out.push(cur); cur = parte; }
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

function medidas(vw: number, nFilas: number, nPie = 1): { fs: number; pad: number; h: number } {
  const fs = Math.round(vw * 0.021), pad = Math.round(fs * 0.9);
  return { fs, pad, h: Math.round(pad * 2 + fs * 1.7 + nFilas * fs * 1.5 + fs * 0.7 + nPie * fs * 1.25 + pad) };
}

/** Dibuja la placa de un ojo: título −0,71 %, valores −0,36 %, etiquetas y pie (crédito) en 0. */
function dibujarPlaca(ctx: CanvasRenderingContext2D, p: Placa, x: number, y: number, vw: number, ojo: Ojo, filasOut?: ResultadoImpresion['disposicion']['placa']['filas']): void {
  const fs0 = Math.round(vw * 0.021), pad0 = Math.round(fs0 * 0.9);
  const pieLineas = envolver(ctx, p.pie, vw - 2 * pad0, `${Math.max(13, fs0)}px ${FUENTE}`);
  const { fs, pad } = medidas(vw, p.filas.length, pieLineas.length);
  const lw = fs * 6.5;
  ctx.textBaseline = 'middle';
  const texto = (t: string, xx: number, yy: number, nivel: Nivel, tam: number, color: string, negrita = false, maxW = vw - 2 * pad): void => {
    ctx.font = `${negrita ? '600 ' : ''}${tam}px ${FUENTE}`; ctx.fillStyle = color; ctx.textAlign = 'left';
    let s = t; while (ctx.measureText(s).width > maxW && s.length > 4) s = s.slice(0, -2).trimEnd() + '…';
    ctx.fillText(s, xx + corrimiento(nivel, ojo, vw), yy);
    if (filasOut) filasOut.push({ nivel, y: Math.round(yy - tam * 0.7), h: Math.round(tam * 1.4), x0: Math.round(xx), x1: Math.round(xx + Math.min(maxW, ctx.measureText(s).width)) });
  };
  ctx.strokeStyle = COLOR.borde; ctx.lineWidth = Math.max(1, fs * 0.06);
  ctx.beginPath(); ctx.moveTo(x, y + 0.5); ctx.lineTo(x + vw, y + 0.5); ctx.stroke();
  let yy = y + pad + fs * 0.8;
  texto(p.titulo, x + pad, yy, 'titulo', fs * 1.25, COLOR.texto, true); yy += fs * 1.7;
  for (const f of p.filas) {
    texto(f.etiqueta, x + pad, yy, 'etiqueta', fs * 0.72, COLOR.tenue, false, lw - fs);
    texto(f.valor, x + pad + lw, yy, 'valor', fs, COLOR.texto, false, vw - 2 * pad - lw);
    yy += fs * 1.5;
  }
  yy += fs * 0.4;
  for (const l of pieLineas) { texto(l, x + pad, yy, 'etiqueta', Math.max(13, fs), COLOR.tenue); yy += fs * 1.25; }
}

export async function imprimir(v: Visor3D, obj: Objeto, modo: Modo, tamano: Tamano, o: Ojos, placa: Placa, disparidadMax: number): Promise<ResultadoImpresion> {
  if (!tieneAtribucion(obj)) throw new Error('No se imprime sin autor y licencia.');
  const { w: W, h: H } = TAMANOS[tamano];
  const doble = modo === 'cruzado' || modo === 'paralelo';
  const M = Math.round(W * 0.035), gap = Math.round(W * 0.025);
  const ctxM = document.createElement('canvas').getContext('2d')!;
  const nPie = (w: number): number => { const fs = Math.round(w * 0.021), pad = Math.round(fs * 0.9); return envolver(ctxM, placa.pie, w - 2 * pad, `${Math.max(13, fs)}px ${FUENTE}`).length; };
  let vw = doble ? Math.floor((W - 2 * M - gap) / 2) : W - 2 * M;
  let vh = Math.round(vw / o.aspecto), ph = medidas(vw, placa.filas.length, nPie(vw)).h;
  const libre = H - 2 * M;
  if (vh + ph > libre) { const s = libre / (vh + ph); vw = Math.floor(vw * s); vh = Math.round(vw / o.aspecto); ph = medidas(vw, placa.filas.length, nPie(vw)).h; }
  const anchoUso = doble ? vw * 2 + gap : vw;
  const x0 = Math.round((W - anchoUso) / 2), y0 = Math.round((H - (vh + ph)) / 2);

  // Render por mosaicos de cada ojo (mismo frustum que la pantalla: mismo fov, mismo aspecto).
  const maxLado = Math.min(1024, v.renderer.capabilities.maxTextureSize);
  const ojosNecesarios: Ojo[] = modo === 'mono' ? [0] : [-1, 1];
  const imagenes = new Map<Ojo, HTMLCanvasElement>();
  for (const ojo of ojosNecesarios) {
    const c = document.createElement('canvas'); c.width = vw; c.height = vh + ph;
    const ctx = c.getContext('2d')!; ctx.fillStyle = COLOR.fondo; ctx.fillRect(0, 0, c.width, c.height);
    for (const t of mosaicos(vw, vh, maxLado)) {
      const cam = v.camaraOjo(ojo, o, { W: vw, H: vh, x: t.x, y: t.y, w: t.ancho, h: t.alto });
      const dest = v.rt('mosaico', t.ancho, t.alto, false);
      v.renderOjo(cam, dest, t.ancho, t.alto, null);
      ctx.putImageData(new ImageData(v.leer(dest) as Uint8ClampedArray<ArrayBuffer>, t.ancho, t.alto), t.x, t.y);
      await new Promise((r) => setTimeout(r, 0));
    }
    imagenes.set(ojo, c);
  }
  const filas: ResultadoImpresion['disposicion']['placa']['filas'] = [];
  for (const [ojo, c] of imagenes) dibujarPlaca(c.getContext('2d')!, placa, 0, vh, vw, ojo, ojo === ojosNecesarios[0] ? filas : undefined);

  const hoja = document.createElement('canvas'); hoja.width = W; hoja.height = H;
  const hc = hoja.getContext('2d')!; hc.fillStyle = COLOR.fondo; hc.fillRect(0, 0, W, H);
  const vistas: ResultadoImpresion['disposicion']['vistas'] = [];
  if (modo === 'mono') { hc.drawImage(imagenes.get(0)!, x0, y0); vistas.push({ ojo: 0, x: x0, y: y0, w: vw, h: vh }); }
  else if (doble) {
    const orden: Ojo[] = modo === 'cruzado' ? [1, -1] : [-1, 1];
    orden.forEach((ojo, i) => { const x = x0 + i * (vw + gap); hc.drawImage(imagenes.get(ojo)!, x, y0); vistas.push({ ojo, x, y: y0, w: vw, h: vh }); });
  } else {
    const m = modo === 'rojo-cian' ? DUBOIS_ROJO_CIAN : DUBOIS_VERDE_MAGENTA;
    const a = imagenes.get(-1)!.getContext('2d')!.getImageData(0, 0, vw, vh + ph);
    const b = imagenes.get(1)!.getContext('2d')!.getImageData(0, 0, vw, vh + ph);
    const out = new ImageData(vw, vh + ph); mezclarAnaglifo(a.data, b.data, out.data, m);
    // el marfil también pasa por las matrices: se usa ese mismo tono para toda la hoja y no queda un recuadro
    hc.fillStyle = `rgb(${out.data[0]}, ${out.data[1]}, ${out.data[2]})`; hc.fillRect(0, 0, W, H);
    hc.putImageData(out, x0, y0); vistas.push({ ojo: 0, x: x0, y: y0, w: vw, h: vh });
  }
  for (const f of filas) f.y += y0; // a coordenadas de la hoja
  return {
    canvas: hoja,
    disposicion: { modo, hoja: [W, H], vistas, placa: { x: x0, y: y0 + vh, w: vw, h: ph, filas }, disparidad_max: disparidadMax, niveles: { ...PROFUNDIDAD } },
  };
}
