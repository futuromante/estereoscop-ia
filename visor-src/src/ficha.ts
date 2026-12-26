// Estado y límites de la ficha acoplada (debajo, al costado o como hoja inferior).
import { corrimiento, PROFUNDIDAD, type Nivel, type Ojo } from './hud';

export const CLAVE_FICHA = 'estereoscop-ia/ficha@1';
export const ALTO_LINEA = 48;
export const ANCHO_MIN = 280;

export type LugarFicha = 'abajo' | 'costado';
export interface EstadoFicha {
  expandida: boolean;
  lugar: LugarFicha;
  alto: number;
  ancho: number;
}

export function puedeAcoplarCostado(ancho: number, alto: number): boolean {
  return ancho >= 1100 && alto > 0 && ancho / alto > 1.6;
}

export function esHojaInferior(ancho: number, alto: number): boolean {
  return ancho < 600 && alto > ancho;
}

export function acotarAlto(px: number, altoVentana: number, minimo = ALTO_LINEA): number {
  const max = Math.max(minimo, Math.floor(altoVentana * 0.7));
  return Math.max(minimo, Math.min(Math.round(px), max));
}

export function acotarAncho(px: number, anchoVentana: number, minimo = ANCHO_MIN): number {
  const max = Math.max(minimo, Math.floor(anchoVentana * 0.45));
  return Math.max(minimo, Math.min(Math.round(px), max));
}

export function leerFicha(altoVentana: number, anchoVentana: number): EstadoFicha {
  const def: EstadoFicha = {
    expandida: false,
    lugar: 'abajo',
    alto: acotarAlto(Math.round(altoVentana * 0.36), altoVentana),
    ancho: acotarAncho(360, anchoVentana),
  };
  try {
    const raw = localStorage.getItem(CLAVE_FICHA);
    if (!raw) return def;
    const j = JSON.parse(raw) as Partial<EstadoFicha>;
    const lugar: LugarFicha = j.lugar === 'costado' && puedeAcoplarCostado(anchoVentana, altoVentana) ? 'costado' : 'abajo';
    return {
      expandida: false, // siempre arranca colapsada
      lugar,
      alto: acotarAlto(typeof j.alto === 'number' ? j.alto : def.alto, altoVentana),
      ancho: acotarAncho(typeof j.ancho === 'number' ? j.ancho : def.ancho, anchoVentana),
    };
  } catch {
    return def;
  }
}

export function guardarFicha(e: EstadoFicha): void {
  try { localStorage.setItem(CLAVE_FICHA, JSON.stringify({ lugar: e.lugar, alto: e.alto, ancho: e.ancho })); } catch { /* modo privado o sin almacenamiento */ }
}

/** En el par lateral, la copia A es la mitad izquierda de la pantalla y la B la derecha. */
export function ojoDeCopia(modo: string, copia: 'a' | 'b'): Ojo {
  if (modo === 'cruzado') return copia === 'a' ? 1 : -1;
  if (modo === 'paralelo') return copia === 'a' ? -1 : 1;
  return 0;
}

/** Desplazamiento horizontal en px de un nivel, con el ancho de UNA vista (ew). */
export function desplazamientoTexteo(nivel: Nivel, ojo: Ojo, anchoVista: number): number {
  return corrimiento(nivel, ojo, anchoVista);
}

/** Los tres niveles de la ficha caben en la disparidad máxima (2,4 % del ancho de la vista). */
export function nivelesDentroDelMaximo(max = 0.024): boolean {
  return (Object.values(PROFUNDIDAD) as number[]).every((d) => Math.abs(d) <= max);
}
