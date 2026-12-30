// geometria-alambre.ts — Geometría pura del educubo de alambre (sin DOM ni Three.js, testeable en Node).
// Calcula los cubitos de un cubo N×N×N sin el núcleo central (N=3 → 26 cubitos; N=2 → 8, porque no
// hay cubito en el origen): centros en unidades de celda, lado de cada cubito con el hueco de la
// retícula ya aplicado, las 12 aristas de alambre de cada cubito en coordenadas de mundo y la
// clasificación de cada cubito (centro de cara, arista o vértice), según cuántas de sus
// coordenadas caen en el extremo del cubo.

export type ClaseCubito = 'centro' | 'arista' | 'vertice';

export interface Punto {
  x: number;
  y: number;
  z: number;
}

export interface Arista {
  a: Punto;
  b: Punto;
}

export interface Cubito {
  /** Centro en unidades de celda: el cubo completo va de −N/2 a N/2. */
  centro: Punto;
  /** 'vertice' (3 coordenadas extremas), 'arista' (2) o 'centro' (1: cara). */
  clase: ClaseCubito;
  /** Las 12 aristas del cubito, ya ubicadas en el mundo con el hueco aplicado. */
  aristas: Arista[];
}

export interface GeometriaAlambre {
  /** Lado del cubo en cubitos (2 o 3). */
  n: number;
  /** Hueco entre cubitos, como fracción de la celda. */
  gap: number;
  /** Lado del cubo completo, en unidades de celda (N). */
  lado: number;
  /** Lado de cada cubito, en unidades de celda (1 − gap). */
  ladoCubito: number;
  /** Cantidad de cubitos: N³ menos el núcleo central (que solo existe en N impar). */
  cantidad: number;
  cubitos: Cubito[];
}

/** Tamaños soportados en esta fase: 2×2×2 (8 cubitos) y 3×3×3 (26 cubitos). */
const N_ADMITIDOS = [2, 3];

/** Hueco entre cubitos por omisión: fracción de la celda que deja ver la retícula en estéreo. */
export const GAP_POR_OMISION = 0.08;

const TOL = 1e-9;

/** Construye la geometría del educubo de alambre de lado N (2 o 3), con hueco opcional. */
export function construirGeometria(n: number, opciones?: { gap?: number }): GeometriaAlambre {
  const lado = Number(n);
  if (!N_ADMITIDOS.includes(lado)) {
    throw new Error('construirGeometria: N debe ser 2 o 3 (recibido ' + String(n) + ')');
  }
  const crudo = opciones?.gap;
  const gap = crudo === undefined || crudo === null ? GAP_POR_OMISION : Number(crudo);
  if (!Number.isFinite(gap) || gap < 0 || gap >= 1) {
    throw new Error('construirGeometria: el gap debe estar en [0, 1) (recibido ' + String(gap) + ')');
  }
  const ladoCubito = 1 - gap;
  const medio = (lado - 1) / 2; // coordenada del extremo del cubo (±medio), en celdas
  const mitad = ladoCubito / 2;

  const cubitos: Cubito[] = [];
  for (let i = 0; i < lado; i++) {
    for (let j = 0; j < lado; j++) {
      for (let k = 0; k < lado; k++) {
        const centro = { x: i - medio, y: j - medio, z: k - medio };
        if (Math.abs(centro.x) < TOL && Math.abs(centro.y) < TOL && Math.abs(centro.z) < TOL) {
          continue; // el núcleo central no se dibuja
        }
        cubitos.push({ centro, clase: clasificar(centro, medio), aristas: aristasDe(centro, mitad) });
      }
    }
  }

  return { n: lado, gap, lado, ladoCubito, cantidad: cubitos.length, cubitos };
}

/** Cuántas coordenadas del centro caen en el extremo del cubo: 3 → vértice, 2 → arista, 1 → centro de cara. */
function clasificar(centro: Punto, medio: number): ClaseCubito {
  const extremas = [centro.x, centro.y, centro.z]
    .filter((v) => Math.abs(Math.abs(v) - Math.abs(medio)) < TOL)
    .length;
  if (extremas === 3) return 'vertice';
  if (extremas === 2) return 'arista';
  return 'centro';
}

/** Las 12 aristas del cubito centrado en `centro` con semilado `mitad`, en coordenadas de mundo. */
function aristasDe(centro: Punto, mitad: number): Arista[] {
  const esquinas: Punto[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        esquinas.push({ x: centro.x + sx * mitad, y: centro.y + sy * mitad, z: centro.z + sz * mitad });
      }
    }
  }
  // Pares de esquinas que difieren en una sola coordenada: son las aristas del cubo.
  const aristas: Arista[] = [];
  for (let i = 0; i < esquinas.length; i++) {
    for (let j = i + 1; j < esquinas.length; j++) {
      const a = esquinas[i];
      const b = esquinas[j];
      const diferencias = (a.x !== b.x ? 1 : 0) + (a.y !== b.y ? 1 : 0) + (a.z !== b.z ? 1 : 0);
      if (diferencias === 1) aristas.push({ a, b });
    }
  }
  return aristas;
}

/** Cantidades por clase de un conjunto de cubitos (para fichas y pruebas). */
export function contarClases(cubitos: Cubito[]): Record<ClaseCubito, number> {
  const cuenta: Record<ClaseCubito, number> = { centro: 0, arista: 0, vertice: 0 };
  for (const c of cubitos) cuenta[c.clase]++;
  return cuenta;
}
