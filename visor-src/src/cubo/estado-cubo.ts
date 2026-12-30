// estado-cubo.ts — Estado puro del educubo apl-educubo (sin DOM ni Three.js, testeable en Node).
// El string de estado del apl-educubo lista los facelets cara por cara en el orden U, D, F, B, L, R,
// fila por fila desde la esquina superior izquierda de cada cara vista de frente. En notación
// castellana los colores son B (blanco), A (amarillo), R (rojo), N (naranja), V (verde) y Z (azul);
// para mostrar en inglés se traducen a W, Y, R, O, G y B.
//
// CONVENCIÓN DE COORDENADAS 3D (verificada con GNU APL 2.0): X a la derecha, Y hacia arriba y Z hacia
// el observador; el cubo completo va de −N/2 a N/2 en celdas y cada cubito ocupa una celda.
//   Cara 0 = U (+Y): fila 0 = atrás (z=−1), fila 2 = frente (z=+1); col 0 = izq (x=−1), col 2 = der (x=+1).
//   Cara 1 = D (−Y): fila 0 = frente (z=+1), fila 2 = atrás (z=−1); col 0 = izq (x=−1), col 2 = der (x=+1).
//   Cara 2 = F (+Z): fila 0 = arriba (y=+1), fila 2 = abajo (y=−1); col 0 = izq (x=−1), col 2 = der (x=+1).
//   Cara 3 = B (−Z): fila 0 = arriba (y=+1), fila 2 = abajo (y=−1); col 0 = der (x=+1), col 2 = izq (x=−1).
//   Cara 4 = L (−X): fila 0 = arriba (y=+1), fila 2 = abajo (y=−1); col 0 = atrás (z=−1), col 2 = frente (z=+1).
//   Cara 5 = R (+X): fila 0 = arriba (y=+1), fila 2 = abajo (y=−1); col 0 = frente (z=+1), col 2 = atrás (z=−1).
// Para 2×2 se usan las mismas direcciones con los índices 0..1 mapeados a {−0,5, +0,5}.

export interface Punto {
  x: number;
  y: number;
  z: number;
}

export interface OrientacionPegatina {
  /** Dirección de la columna creciente, sobre el plano de la pegatina. */
  derecha: Punto;
  /** Dirección de la fila creciente, sobre el plano de la pegatina. */
  arriba: Punto;
}

export interface Pegatina {
  /** 0=U, 1=D, 2=F, 3=B, 4=L, 5=R. */
  cara: number;
  caraNombre: 'U' | 'D' | 'F' | 'B' | 'L' | 'R';
  fila: number;
  col: number;
  /** Letra del color de ESTE facelet en el estado, según el idioma de visualización. */
  letra: string;
  /** Color hex de ESTE facelet según el carácter del estado (el mismo del reborde y de la letra). */
  color: string;
  /** Centro del cubito, en celdas: N=3 → coordenadas en {−1, 0, 1}; N=2 → en {−0,5, +0,5}. */
  cubito: Punto;
  /** Normal saliente del cubito, unitaria. */
  normal: Punto;
  /** Centro de la pegatina: cubito + normal × ½ celda (el plano de la cara del cubito). */
  posicion: Punto;
  orientacion: OrientacionPegatina;
}

export type Idioma = 'es' | 'en';

/** Letras de la notación castellana del apl-educubo, en el orden de caras U, D, F, B, L, R. */
export const LETRAS_ES = ['B', 'A', 'R', 'N', 'V', 'Z'] as const;

/** Letras de visualización en inglés (W blanco, Y amarillo, R rojo, O naranja, G verde, B azul). */
export const LETRAS_EN = ['W', 'Y', 'R', 'O', 'G', 'B'] as const;

/** Colores hex de cada cara (U, D, F, B, L, R): marfil, oro, rojo, naranja, verde y azul. */
export const COLORES_CARAS = ['#f5f2ea', '#e0a10c', '#c23a2f', '#e2711d', '#2f8f4e', '#2f6bbf'] as const;

/** Estado resuelto 3×3 en notación castellana (54 facelets, 9 por color). */
export const ESTADO_RESUELTO_3 = 'BBBBBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVVZZZZZZZZZ';

/** Estado resuelto 2×2 en notación castellana (24 facelets, 4 por color). */
export const ESTADO_RESUELTO_2 = 'BBBBAAAARRRRNNNNVVVVZZZZ';

/** Estado resuelto del lado N (2 o 3). */
export function estadoResuelto(n: number): string {
  if (n === 3) return ESTADO_RESUELTO_3;
  if (n === 2) return ESTADO_RESUELTO_2;
  throw new Error('estadoResuelto: N debe ser 2 o 3 (recibido ' + String(n) + ')');
}

export type ValidacionEstado = { ok: true; n: 2 | 3 } | { ok: false; motivo: string };

const LARGOS_VALIDOS = new Map<number, 2 | 3>([
  [24, 2],
  [54, 3],
]);

/** Valida un string de estado: largo 6·N·N (N=2 o 3), solo letras castellanas y N·N por color. */
export function validarEstado(estado: string): ValidacionEstado {
  const s = String(estado == null ? '' : estado);
  const n = LARGOS_VALIDOS.get(s.length);
  if (!n) {
    return { ok: false, motivo: 'el largo debe ser 24 (2×2) o 54 (3×3); recibido ' + s.length };
  }
  for (const letra of s) {
    if (!(LETRAS_ES as readonly string[]).includes(letra)) {
      return { ok: false, motivo: 'letra fuera de la notación castellana: ' + letra };
    }
  }
  const esperado = n * n;
  for (const letra of LETRAS_ES) {
    let cuenta = 0;
    for (const c of s) if (c === letra) cuenta++;
    if (cuenta !== esperado) {
      return {
        ok: false,
        motivo: 'la letra ' + letra + ' aparece ' + cuenta + ' veces; debe aparecer ' + esperado,
      };
    }
  }
  return { ok: true, n };
}

/** Traduce una letra de la notación castellana al idioma de visualización pedido. */
export function letraEnIdioma(letra: string, idioma: Idioma = 'es'): string {
  const i = (LETRAS_ES as readonly string[]).indexOf(letra);
  if (i < 0) {
    throw new Error('letraEnIdioma: letra desconocida ' + String(letra));
  }
  return idioma === 'en' ? LETRAS_EN[i] : LETRAS_ES[i];
}

interface DefinicionCara {
  nombre: 'U' | 'D' | 'F' | 'B' | 'L' | 'R';
  normal: Punto;
  /** Eje fijo de la cara (0=x, 1=y, 2=z) y hacia qué lado apunta la normal. */
  fijo: { eje: 0 | 1 | 2; signo: 1 | -1 };
  /** Eje y sentido de la fila creciente. */
  fila: { eje: 0 | 1 | 2; signo: 1 | -1 };
  /** Eje y sentido de la columna creciente. */
  col: { eje: 0 | 1 | 2; signo: 1 | -1 };
}

const DEFINICION_CARAS: DefinicionCara[] = [
  { nombre: 'U', normal: { x: 0, y: 1, z: 0 }, fijo: { eje: 1, signo: 1 }, fila: { eje: 2, signo: 1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'D', normal: { x: 0, y: -1, z: 0 }, fijo: { eje: 1, signo: -1 }, fila: { eje: 2, signo: -1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'F', normal: { x: 0, y: 0, z: 1 }, fijo: { eje: 2, signo: 1 }, fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'B', normal: { x: 0, y: 0, z: -1 }, fijo: { eje: 2, signo: -1 }, fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: -1 } },
  { nombre: 'L', normal: { x: -1, y: 0, z: 0 }, fijo: { eje: 0, signo: -1 }, fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: 1 } },
  { nombre: 'R', normal: { x: 1, y: 0, z: 0 }, fijo: { eje: 0, signo: 1 }, fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: -1 } },
];

/** Vector unitario sobre el eje pedido, con el sentido indicado. */
function unitario(eje: 0 | 1 | 2, signo: 1 | -1): Punto {
  return {
    x: eje === 0 ? signo : 0,
    y: eje === 1 ? signo : 0,
    z: eje === 2 ? signo : 0,
  };
}

/**
 * Facelets (pegatinas) de un string de estado: una por (cara, fila, col), con el cubito que la
 * lleva, su normal saliente, la posición 3D del centro de la pegatina (el plano de la cara del
 * cubito, en celdas) y la orientación del plano. La letra y el color de cada pegatina salen del
 * carácter correspondiente del string de estado (no de la cara fija): el índice del facelet en el
 * estado es cara·N² + fila·N + col, y la letra se traduce según el idioma de visualización.
 */
export function pegatinasDeEstado(estado: string, opciones?: { idioma?: Idioma }): Pegatina[] {
  const validacion = validarEstado(estado);
  if (!validacion.ok) {
    throw new Error('pegatinasDeEstado: estado inválido (' + validacion.motivo + ')');
  }
  const n = validacion.n;
  const medio = (n - 1) / 2;
  const idioma = opciones && opciones.idioma === 'en' ? 'en' : 'es';
  const pegatinas: Pegatina[] = [];
  for (let cara = 0; cara < 6; cara++) {
    const def = DEFINICION_CARAS[cara];
    for (let fila = 0; fila < n; fila++) {
      for (let col = 0; col < n; col++) {
        const letraEstado = estado[cara * n * n + fila * n + col];
        const letra = letraEnIdioma(letraEstado, idioma);
        const color = COLORES_CARAS[(LETRAS_ES as readonly string[]).indexOf(letraEstado)];
        const c = [0, 0, 0];
        c[def.fijo.eje] = def.fijo.signo * medio;
        c[def.fila.eje] = def.fila.signo * (fila - medio);
        c[def.col.eje] = def.col.signo * (col - medio);
        const cubito: Punto = { x: c[0], y: c[1], z: c[2] };
        const normal: Punto = { x: def.normal.x, y: def.normal.y, z: def.normal.z };
        const posicion: Punto = {
          x: cubito.x + normal.x * 0.5,
          y: cubito.y + normal.y * 0.5,
          z: cubito.z + normal.z * 0.5,
        };
        pegatinas.push({
          cara,
          caraNombre: def.nombre,
          fila,
          col,
          letra,
          color,
          cubito,
          normal,
          posicion,
          orientacion: {
            derecha: unitario(def.col.eje, def.col.signo),
            arriba: unitario(def.fila.eje, def.fila.signo),
          },
        });
      }
    }
  }
  return pegatinas;
}
