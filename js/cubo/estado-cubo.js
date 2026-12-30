// Transpilado sin cambios de lógica desde visor-src/src/cubo/estado-cubo.ts (estado del educubo).
// Estado puro del educubo apl-educubo (sin DOM ni Three.js): el string de estado lista los facelets
// cara por cara en el orden U, D, F, B, L, R, fila por fila desde la esquina superior izquierda de
// cada cara vista de frente. Notación castellana: B blanco, A amarillo, R rojo, N naranja, V verde,
// Z azul (visualización en inglés: W, Y, R, O, G, B). Convención de coordenadas verificada con
// GNU APL 2.0: X a la derecha, Y arriba, Z hacia el observador; el cubo va de −N/2 a N/2 en celdas.

/** Letras de la notación castellana del apl-educubo, en el orden de caras U, D, F, B, L, R. */
export const LETRAS_ES = ['B', 'A', 'R', 'N', 'V', 'Z'];

/** Letras de visualización en inglés (W blanco, Y amarillo, R rojo, O naranja, G verde, B azul). */
export const LETRAS_EN = ['W', 'Y', 'R', 'O', 'G', 'B'];

/** Colores hex de cada cara (U, D, F, B, L, R): marfil, oro, rojo, naranja, verde y azul. */
export const COLORES_CARAS = ['#f5f2ea', '#e0a10c', '#c23a2f', '#e2711d', '#2f8f4e', '#2f6bbf'];

/** Estado resuelto 3×3 en notación castellana (54 facelets, 9 por color). */
export const ESTADO_RESUELTO_3 = 'BBBBBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVVZZZZZZZZZ';

/** Estado resuelto 2×2 en notación castellana (24 facelets, 4 por color). */
export const ESTADO_RESUELTO_2 = 'BBBBAAAARRRRNNNNVVVVZZZZ';

/** Estado resuelto del lado N (2 o 3). */
export function estadoResuelto(n) {
  if (n === 3) return ESTADO_RESUELTO_3;
  if (n === 2) return ESTADO_RESUELTO_2;
  throw new Error('estadoResuelto: N debe ser 2 o 3 (recibido ' + String(n) + ')');
}

const LARGOS_VALIDOS = new Map([
  [24, 2],
  [54, 3],
]);

/** Valida un string de estado: largo 6·N·N (N=2 o 3), solo letras castellanas y N·N por color. */
export function validarEstado(estado) {
  const s = String(estado == null ? '' : estado);
  const n = LARGOS_VALIDOS.get(s.length);
  if (!n) {
    return { ok: false, motivo: 'el largo debe ser 24 (2×2) o 54 (3×3); recibido ' + s.length };
  }
  for (const letra of s) {
    if (!LETRAS_ES.includes(letra)) {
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
export function letraEnIdioma(letra, idioma = 'es') {
  const i = LETRAS_ES.indexOf(letra);
  if (i < 0) {
    throw new Error('letraEnIdioma: letra desconocida ' + String(letra));
  }
  return idioma === 'en' ? LETRAS_EN[i] : LETRAS_ES[i];
}

const DEFINICION_CARAS = [
  { nombre: 'U', normal: { x: 0, y: 1, z: 0 }, fijo: { eje: 1, signo: 1 }, fila: { eje: 2, signo: 1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'D', normal: { x: 0, y: -1, z: 0 }, fijo: { eje: 1, signo: -1 }, fila: { eje: 2, signo: -1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'F', normal: { x: 0, y: 0, z: 1 }, fijo: { eje: 2, signo: 1 }, fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: 1 } },
  { nombre: 'B', normal: { x: 0, y: 0, z: -1 }, fijo: { eje: 2, signo: -1 }, fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: -1 } },
  { nombre: 'L', normal: { x: -1, y: 0, z: 0 }, fijo: { eje: 0, signo: -1 }, fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: 1 } },
  { nombre: 'R', normal: { x: 1, y: 0, z: 0 }, fijo: { eje: 0, signo: 1 }, fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: -1 } },
];

/** Vector unitario sobre el eje pedido, con el sentido indicado. */
function unitario(eje, signo) {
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
export function pegatinasDeEstado(estado, opciones = {}) {
  const validacion = validarEstado(estado);
  if (!validacion.ok) {
    throw new Error('pegatinasDeEstado: estado inválido (' + validacion.motivo + ')');
  }
  const n = validacion.n;
  const medio = (n - 1) / 2;
  const idioma = opciones && opciones.idioma === 'en' ? 'en' : 'es';
  const pegatinas = [];
  for (let cara = 0; cara < 6; cara++) {
    const def = DEFINICION_CARAS[cara];
    for (let fila = 0; fila < n; fila++) {
      for (let col = 0; col < n; col++) {
        const letraEstado = estado[cara * n * n + fila * n + col];
        const letra = letraEnIdioma(letraEstado, idioma);
        const color = COLORES_CARAS[LETRAS_ES.indexOf(letraEstado)];
        const c = [0, 0, 0];
        c[def.fijo.eje] = def.fijo.signo * medio;
        c[def.fila.eje] = def.fila.signo * (fila - medio);
        c[def.col.eje] = def.col.signo * (col - medio);
        const cubito = { x: c[0], y: c[1], z: c[2] };
        const normal = { x: def.normal.x, y: def.normal.y, z: def.normal.z };
        const posicion = {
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
