// encuadre.ts — Cálculo puro de la cámara inicial a partir del tamaño normalizado del modelo.
// Sin three.js: todo son números y vectores simples, susceptible de tests en Node.
import { parametrosEstereo, REGLAS_BLENDER } from '../camara';
import type { Objeto } from '../catalogo';

export type Tamano = [number, number, number];

const PALABRAS_TERRENO = [
  'terrain', 'terreno', 'landing site', 'crater', 'valles', 'valley', 'canyon',
  'mons', 'mount', 'monte', 'relieve', 'topograph', 'dem', 'surface',
  'superficie', 'basin', 'cuenca',
];

/** Un modelo es plano cuando su lado menor mide menos del 8 % del mayor. */
export function esPlano(tamano: Tamano): boolean {
  if (!Array.isArray(tamano) || tamano.length !== 3 || !tamano.every((x) => Number.isFinite(x) && x >= 0)) {
    return false;
  }
  const mayor = Math.max(...tamano);
  const menor = Math.min(...tamano);
  return mayor > 0 && menor < 0.08 * mayor;
}

/** Título que sugiere un terreno: sirve para exagerar el relieve antes de normalizar. */
export function esTerreno(titulo: string): boolean {
  const t = String(titulo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return PALABRAS_TERRENO.some((palabra) => t.includes(palabra));
}
export type Vec3 = [number, number, number];

export interface OpcionesEncuadre {
  azimutGrados?: number;
  elevacionGrados?: number;
  lente_mm?: number;
  sensor_mm?: number;
  resolucion?: [number, number];
  margen?: number;
}

/** Misma forma que camara_blender del catálogo, para poder usar la cámara como una pieza más. */
export type CamaraAutomatica = Objeto['camara_blender'];

const GRADOS_A_RADIANES = Math.PI / 180;

/** Longitud de un vector cualquiera (se usa para el radio de la esfera que envuelve la caja). */
function longitud(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function normalizarV(v: Vec3): Vec3 {
  const n = longitud(v);
  return [v[0] / n, v[1] / n, v[2] / n];
}

/**
 * Cámara que encuadra el objeto centrado en el origen con los valores por defecto de Blender
 * (85 mm, sensor 36, 1600×1200, azimut 35°, elevación 20°, margen 1.1).
 */
export function camaraAutomatica(tamano: Tamano, op: OpcionesEncuadre = {}): CamaraAutomatica {
  if (tamano.length !== 3 || !tamano.every((x) => Number.isFinite(x) && x >= 0)) {
    throw new Error('Tamaño inválido: se esperan tres medidas finitas y no negativas');
  }
  const lente_mm = op.lente_mm ?? 85;
  const sensor_mm = op.sensor_mm ?? 36;
  const resolucion = op.resolucion ?? [1600, 1200];
  const margen = op.margen ?? 1.1;
  const azimutGrados = op.azimutGrados ?? 35;
  const elevacionGrados = op.elevacionGrados ?? 20;
  const [ancho, alto] = resolucion;

  if (!(lente_mm > 0) || !(sensor_mm > 0) || !(ancho > 0) || !(alto > 0) || !(margen > 0)) {
    throw new Error('Opciones de cámara inválidas');
  }

  const r = longitud(tamano) / 2;
  if (!(r > 0)) throw new Error('Tamaño inválido: el objeto no tiene volumen');

  const tanH = sensor_mm / 2 / lente_mm;
  const tanV = (tanH * alto) / ancho;
  const distancia = (r * margen) / Math.sin(Math.atan(Math.min(tanH, tanV)));

  const az = azimutGrados * GRADOS_A_RADIANES;
  const el = elevacionGrados * GRADOS_A_RADIANES;
  // Del ojo hacia el objeto (el objeto está en el origen).
  const adelante: Vec3 = [-Math.cos(el) * Math.sin(az), -Math.sin(el), -Math.cos(el) * Math.cos(az)];
  const posicion: Vec3 = [-adelante[0] * distancia, -adelante[1] * distancia, -adelante[2] * distancia];
  // Perpendicular a 'adelante' con componente y positiva: proyección del eje y del mundo.
  const arriba = normalizarV([-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)]);

  const clip_start = Math.max(distancia - 2 * r, distancia * 0.01);
  const clip_end = distancia + 4 * r;
  const { base, convergencia } = parametrosEstereo(distancia - r, distancia + r, tanH, REGLAS_BLENDER);

  return {
    lente_mm,
    sensor_mm,
    ajuste_sensor: 'HORIZONTAL',
    resolucion_por_vista_px: [ancho, alto],
    disparidad_max_fraccion_ancho: REGLAS_BLENDER.disparidadMax,
    margen_ventana: REGLAS_BLENDER.margenVentana,
    base,
    convergencia,
    distancia,
    clip_start,
    clip_end,
    centro: { posicion, adelante, arriba },
  };
}
