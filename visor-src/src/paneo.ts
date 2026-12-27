// Paneo accesible: configuración de controles, límites del objetivo y pasos de teclado.
// Módulo puro (sin Three.js ni DOM) para poder probarlo con Vitest.

export type Vec3 = [number, number, number];
export type TeclaPaneo = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export interface ConfigInteraccion {
  enableRotate: boolean;
  enablePan: boolean;
  mouseLeft: 'rotate' | 'pan';
  mouseRight: 'pan';
  touchOne: 'rotate' | 'pan';
  touchTwo: 'dolly-pan';
}

/** Modo de interacción de OrbitControls según la pieza y el modo «Mover».
 *  - Fotos estéreo: pan siempre (arrastre izquierdo y un dedo), sin rotación.
 *  - 3D con «Mover» activo: pan con arrastre izquierdo y un dedo, sin rotación.
 *  - 3D normal: rotar con arrastre izquierdo y un dedo; pan con botón derecho. */
export function configurarInteraccion(esFoto: boolean, modoMover: boolean): ConfigInteraccion {
  if (esFoto || modoMover) {
    return {
      enableRotate: false,
      enablePan: true,
      mouseLeft: 'pan',
      mouseRight: 'pan',
      touchOne: 'pan',
      touchTwo: 'dolly-pan',
    };
  }
  return {
    enableRotate: true,
    enablePan: true,
    mouseLeft: 'rotate',
    mouseRight: 'pan',
    touchOne: 'rotate',
    touchTwo: 'dolly-pan',
  };
}

export interface ResultadoAcotarPaneo {
  /** Objetivo ya acotado dentro de los límites de paneo. */
  objetivo: Vec3;
  /** Corrección [dx, dy, dz] a sumar a objetivoActual, camara.position y controls.target. */
  delta: Vec3;
  maxX: number;
  maxY: number;
}

const punto = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const acotar = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

/**
 * Acota el desplazamiento del objetivo respecto de `objetivoBase` proyectándolo
 * sobre los ejes de la cámara. Mantiene al menos ~25 % de la caja (o del área visible
 * si la cámara está muy cerca) dentro del encuadre.
 */
export function acotarObjetivoPaneo(
  objetivoBase: Vec3,
  objetivoActual: Vec3,
  halfExtentsCaja: Vec3,
  derecha: Vec3,
  arriba: Vec3,
  adelante: Vec3,
  _distancia: number,
  visX: number,
  visY: number,
): ResultadoAcotarPaneo {
  const hx = Math.abs(halfExtentsCaja[0]);
  const hy = Math.abs(halfExtentsCaja[1]);
  const hz = Math.abs(halfExtentsCaja[2]);

  const boxX = Math.abs(derecha[0]) * hx + Math.abs(derecha[1]) * hy + Math.abs(derecha[2]) * hz;
  const boxY = Math.abs(arriba[0]) * hx + Math.abs(arriba[1]) * hy + Math.abs(arriba[2]) * hz;

  const vx = Math.max(0, visX);
  const vy = Math.max(0, visY);
  const maxX = Math.max(0, boxX + vx - 0.5 * Math.min(boxX, vx));
  const maxY = Math.max(0, boxY + vy - 0.5 * Math.min(boxY, vy));
  const maxF = Math.max(boxX, boxY) * 0.5;

  const desplazamiento: Vec3 = [
    objetivoActual[0] - objetivoBase[0],
    objetivoActual[1] - objetivoBase[1],
    objetivoActual[2] - objetivoBase[2],
  ];
  const compR = punto(desplazamiento, derecha);
  const compU = punto(desplazamiento, arriba);
  const compF = punto(desplazamiento, adelante);

  const rAcot = acotar(compR, -maxX, maxX);
  const uAcot = acotar(compU, -maxY, maxY);
  const fAcot = acotar(compF, -maxF, maxF);

  if (rAcot === compR && uAcot === compU && fAcot === compF) {
    return { objetivo: [objetivoActual[0], objetivoActual[1], objetivoActual[2]], delta: [0, 0, 0], maxX, maxY };
  }

  const objetivo: Vec3 = [
    objetivoBase[0] + rAcot * derecha[0] + uAcot * arriba[0] + fAcot * adelante[0],
    objetivoBase[1] + rAcot * derecha[1] + uAcot * arriba[1] + fAcot * adelante[1],
    objetivoBase[2] + rAcot * derecha[2] + uAcot * arriba[2] + fAcot * adelante[2],
  ];
  const delta: Vec3 = [
    objetivo[0] - objetivoActual[0],
    objetivo[1] - objetivoActual[1],
    objetivo[2] - objetivoActual[2],
  ];
  return { objetivo, delta, maxX, maxY };
}

export const FRACCION_PASO_PANEO = 0.12;
/** Paso mínimo positivo para que el teclado siga moviendo aunque el área visible sea nula. */
export const PASO_MINIMO_PANEO = 1e-6;

export function esTeclaPaneo(tecla: string): tecla is TeclaPaneo {
  return tecla === 'ArrowLeft' || tecla === 'ArrowRight' || tecla === 'ArrowUp' || tecla === 'ArrowDown';
}

/** Vector de desplazamiento para una flecha con Shift: fracción del área visible sobre los ejes de cámara. */
export function pasoPaneo(
  tecla: TeclaPaneo,
  derecha: Vec3,
  arriba: Vec3,
  visX: number,
  visY: number,
): Vec3 {
  const visible = Math.min(Math.abs(visX), Math.abs(visY));
  const paso = Math.max(FRACCION_PASO_PANEO * visible * 2, PASO_MINIMO_PANEO);
  let signoR = 0;
  let signoU = 0;
  if (tecla === 'ArrowRight') signoR = 1;
  else if (tecla === 'ArrowLeft') signoR = -1;
  else if (tecla === 'ArrowUp') signoU = 1;
  else signoU = -1;
  return [
    paso * (signoR * derecha[0] + signoU * arriba[0]),
    paso * (signoR * derecha[1] + signoU * arriba[1]),
    paso * (signoR * derecha[2] + signoU * arriba[2]),
  ];
}
