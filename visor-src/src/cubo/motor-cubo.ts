// motor-cubo.ts — Motor puro de giros del educubo apl-educubo (Paso 3 de 3). Sin Three.js ni DOM:
// entra un string de estado (6·N·N facelets, caras U D F B L R, fila por fila desde la esquina
// superior izquierda de cada cara, con la convención de estado-cubo.ts) y sale el string permutado.
// Trabaja con cualquier símbolo por facelet: tanto con la notación castellana de colores
// (B A R N V Z) como con estados de símbolos únicos (54 en 3×3, 24 en 2×2), como el u54Init
// verificado con GNU APL 2.0 en __fixtures__/gnu-apl-fixtures.json.
//
// CONVENCIÓN DE GIROS (verificada carácter a carácter contra GNU APL 2.0): cada giro es una
// rotación de 90° de una capa sobre un eje, con la regla de la mano derecha respecto del signo:
//   R = capa +X girada −90° (horaria mirando desde la cara R), r = +90° (R′); L = capa −X +90°, l = −90°;
//   U = capa +Y −90°, u = +90°; D = capa −Y +90°, d = −90°; F = capa +Z −90°, f = +90°;
//   B = capa −Z +90°, b = −90°; X = FlipX2: todo el cubo 180° sobre el eje X (U↔D, F↔B).
// parametrosAnimacionGiro devuelve exactamente ese (eje, capa, anguloRad): la rotación 3D visual
// lleva cada cubito y pegatina a su posición final lógica sin salto al terminar la animación.
//
// Mapeo de teclas del modo interactivo de apl-educubo: R r L l U u D e F f B b, donde la tecla
// «e» ejecuta D′ (giro 'd') porque «d» gira la cámara en la TUI; la tecla «d» no dispara giros.
// No hay capas medias M/E/S en educubo.apl.

import { LETRAS_ES, estadoResuelto, validarEstado } from './estado-cubo';

/** Los 12 giros básicos del educubo (FlipX2 'X' va aparte). */
export const GIROS = ['R', 'r', 'L', 'l', 'U', 'u', 'D', 'd', 'F', 'f', 'B', 'b'] as const;

/** Un giro del educubo: los 12 básicos, o 'X' (FlipX2). */
export type Giro = (typeof GIROS)[number] | 'X';

/** Es 'Giro' si el valor es uno de los 12 giros básicos o 'X'. */
export function esGiro(valor: unknown): valor is Giro {
  return valor === 'X' || ((GIROS as readonly string[]).includes(String(valor)) && typeof valor === 'string');
}

const INVERSOS: Record<Giro, Giro> = {
  R: 'r', r: 'R', L: 'l', l: 'L', U: 'u', u: 'U', D: 'd', d: 'D', F: 'f', f: 'F', B: 'b', b: 'B', X: 'X',
};

/** El giro inverso: R↔r, L↔l, U↔u, D↔d, F↔f, B↔b; FlipX2 es su propio inverso. */
export function inversoDeGiro(giro: Giro): Giro {
  return INVERSOS[giro];
}

/** Parámetros de la rotación 3D del giro (convención: U=+Y, D=−Y, F=+Z, B=−Z, L=−X, R=+X).
 *  capa 0 significa «todo el cubo» (solo FlipX2). */
export interface ParametrosGiro {
  eje: 'x' | 'y' | 'z';
  capa: -1 | 0 | 1;
  anguloRad: number;
}

interface DefGiro {
  eje: 0 | 1 | 2; // 0=x, 1=y, 2=z
  capa: -1 | 0 | 1;
  /** 1 = +90°, −1 = −90°, 2 = 180° (regla de la mano derecha sobre el eje). */
  sentido: 1 | -1 | 2;
}

const DEFS: Record<Giro, DefGiro> = {
  R: { eje: 0, capa: 1, sentido: -1 },
  r: { eje: 0, capa: 1, sentido: 1 },
  L: { eje: 0, capa: -1, sentido: 1 },
  l: { eje: 0, capa: -1, sentido: -1 },
  U: { eje: 1, capa: 1, sentido: -1 },
  u: { eje: 1, capa: 1, sentido: 1 },
  D: { eje: 1, capa: -1, sentido: 1 },
  d: { eje: 1, capa: -1, sentido: -1 },
  F: { eje: 2, capa: 1, sentido: -1 },
  f: { eje: 2, capa: 1, sentido: 1 },
  B: { eje: 2, capa: -1, sentido: 1 },
  b: { eje: 2, capa: -1, sentido: -1 },
  X: { eje: 0, capa: 0, sentido: 2 },
};

/** Eje, capa y ángulo de la rotación visual del giro, en radianes con la regla de la mano derecha.
 *  La capa es la coordenada del cubito sobre el eje con signo (−1 | 1; 0 = todo el cubo en X).
 *  Rotar las posiciones y normales de las pegatinas de esa capa por anguloRad produce exactamente
 *  el mismo estado que aplicarGiro (comprobado en motor-cubo.test.ts contra los fixtures APL). */
export function parametrosAnimacionGiro(giro: Giro): ParametrosGiro {
  const def = DEFS[giro];
  return {
    eje: def.eje === 0 ? 'x' : def.eje === 1 ? 'y' : 'z',
    capa: def.capa,
    anguloRad: def.sentido === 2 ? Math.PI : (def.sentido * Math.PI) / 2,
  };
}

/** Tecla del modo interactivo de apl-educubo → giro; null si la tecla no dispara giros.
 *  La tecla «e» ejecuta D′ (giro 'd'); «d» gira la cámara en la TUI y acá no asigna giro. */
export function giroDesdeTecla(tecla: string): Giro | null {
  const porTecla: Record<string, Giro> = {
    R: 'R', r: 'r', L: 'L', l: 'l', U: 'U', u: 'u', D: 'D', e: 'd', F: 'F', f: 'f', B: 'B', b: 'b',
  };
  return Object.prototype.hasOwnProperty.call(porTecla, tecla) ? porTecla[tecla] : null;
}

// ── Geometría de facelets (espejo de las DEFINICION_CARAS de estado-cubo.ts, sin letras) ──

type V3 = [number, number, number]; // coordenadas duplicadas (×2): enteras para 3×3 y 2×2

interface DefCara {
  normal: V3;
  /** Eje y sentido de la fila creciente. */
  fila: { eje: 0 | 1 | 2; signo: 1 | -1 };
  /** Eje y sentido de la columna creciente. */
  col: { eje: 0 | 1 | 2; signo: 1 | -1 };
}

const CARAS: DefCara[] = [
  { normal: [0, 1, 0], fila: { eje: 2, signo: 1 }, col: { eje: 0, signo: 1 } }, //  U (+Y)
  { normal: [0, -1, 0], fila: { eje: 2, signo: -1 }, col: { eje: 0, signo: 1 } }, // D (−Y)
  { normal: [0, 0, 1], fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: 1 } }, //  F (+Z)
  { normal: [0, 0, -1], fila: { eje: 1, signo: -1 }, col: { eje: 0, signo: -1 } }, // B (−Z)
  { normal: [-1, 0, 0], fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: 1 } }, // L (−X)
  { normal: [1, 0, 0], fila: { eje: 1, signo: -1 }, col: { eje: 2, signo: -1 } }, // R (+X)
];

function caraDeNormal(nrm: V3): number {
  for (let cara = 0; cara < 6; cara++) {
    const n = CARAS[cara].normal;
    if (n[0] === nrm[0] && n[1] === nrm[1] && n[2] === nrm[2]) return cara;
  }
  throw new Error('caraDeNormal: normal no unitaria de eje ' + String(nrm));
}

interface Ubicacion {
  cara: number;
  fila: number;
  col: number;
}

function ubicacionDeIndice(indice: number, n: number): Ubicacion {
  const cara = Math.floor(indice / (n * n));
  const resto = indice - cara * n * n;
  return { cara, fila: Math.floor(resto / n), col: resto % n };
}

function indiceDeUbicacion(u: Ubicacion, n: number): number {
  return (u.cara * n + u.fila) * n + u.col;
}

/** Cubito (coordenadas duplicadas ×2) de una ubicación, con la convención de estado-cubo.ts. */
function cubitoDobleDeUbicacion(u: Ubicacion, n: number): V3 {
  const def = CARAS[u.cara];
  const medio = (n - 1) / 2;
  const cub: V3 = [0, 0, 0];
  cub[def.fila.eje] = def.fila.signo * (u.fila - medio) * 2;
  cub[def.col.eje] = def.col.signo * (u.col - medio) * 2;
  const fijo = [0, 1, 2].find((eje) => eje !== def.fila.eje && eje !== def.col.eje) as 0 | 1 | 2;
  cub[fijo] = CARAS[u.cara].normal[fijo] * 2 * medio;
  return cub;
}

/** Ubicación (cara, fila, col) del facelet que lleva el cubito `cub` (duplicado) con normal `nrm`. */
function ubicacionDeCubito(cub: V3, nrm: V3, n: number): Ubicacion {
  const cara = caraDeNormal(nrm);
  const def = CARAS[cara];
  const medio = (n - 1) / 2;
  const fila = (def.fila.signo * cub[def.fila.eje]) / 2 + medio;
  const col = (def.col.signo * cub[def.col.eje]) / 2 + medio;
  const f = Math.round(fila);
  const c = Math.round(col);
  if (Math.abs(fila - f) > 1e-9 || Math.abs(col - c) > 1e-9) {
    throw new Error('ubicacionDeCubito: el cubito no cae en la retícula');
  }
  return { cara, fila: f, col: c };
}

/** Rotación exacta de 90°/180° (sin trigonometría: sentidos ±1 = ±90°, 2 = 180°). */
function rotar(v: V3, eje: 0 | 1 | 2, sentido: 1 | -1 | 2): V3 {
  const [x, y, z] = v;
  if (sentido === 2) {
    return eje === 0 ? [x, -y, -z] : eje === 1 ? [-x, y, -z] : [-x, -y, z];
  }
  const s = sentido as 1 | -1;
  if (eje === 0) return [x, s === 1 ? -z : z, s === 1 ? y : -y];
  if (eje === 1) return [s === 1 ? z : -z, y, s === 1 ? -x : x];
  return [s === 1 ? -y : y, s === 1 ? x : -x, z];
}

/** Aplica la rotación del giro a las facelets de su capa (o a todas si capa 0). */
function aplicarRotacion(estado: string, def: DefGiro, n: number): string {
  const largo = 6 * n * n;
  if (estado.length !== largo) {
    throw new Error('aplicarGiro: el estado debe tener ' + largo + ' facelets (recibidos ' + estado.length + ')');
  }
  const medio = (n - 1) / 2;
  const capaDoble = def.capa * 2 * medio; // coordenada duplicada de la capa
  const salida = [...estado];
  for (let i = 0; i < largo; i++) {
    const origen = ubicacionDeIndice(i, n);
    const cub = cubitoDobleDeUbicacion(origen, n);
    if (def.capa !== 0 && cub[def.eje] !== capaDoble) continue;
    const destino = ubicacionDeCubito(rotar(cub, def.eje, def.sentido), rotar(CARAS[origen.cara].normal, def.eje, def.sentido), n);
    salida[indiceDeUbicacion(destino, n)] = estado[i];
  }
  return salida.join('');
}

/** Aplica un giro al estado y devuelve el nuevo estado (mismo largo, permutación exacta de facelets). */
export function aplicarGiro(estado: string, giro: Giro, n = 3): string {
  if (!esGiro(giro)) {
    throw new Error('aplicarGiro: giro desconocido ' + String(giro));
  }
  if (n !== 2 && n !== 3) {
    throw new Error('aplicarGiro: N debe ser 2 o 3 (recibido ' + String(n) + ')');
  }
  return aplicarRotacion(estado, DEFS[giro], n);
}

/** Aplica FlipX2 ('X'): todo el cubo 180° sobre el eje X (U↔D, F↔B; L y R giran en el plano). */
export function aplicarFlipX2(estado: string, n = 3): string {
  return aplicarGiro(estado, 'X', n);
}

/** Aplica una secuencia de giros ('RUru', 'RUFBLD', …) en orden; falla con un carácter desconocido. */
export function aplicarSecuencia(estado: string, secuencia: string, n = 3): string {
  let actual = estado;
  for (const letra of String(secuencia)) {
    if (!esGiro(letra)) {
      throw new Error('aplicarSecuencia: carácter ' + String(letra) + ' no es un giro (RUru, RUFBLD…)');
    }
    actual = aplicarGiro(actual, letra, n);
  }
  return actual;
}

// ── Comando APL equivalente (convención del TUI de apl-educubo) ──

const DESCRIPCIONES: Record<Giro, string> = {
  R: 'giro horario de la capa derecha, mirando desde la cara R',
  r: 'giro antihorario de la capa derecha, mirando desde la cara R (R′)',
  L: 'giro horario de la capa izquierda, mirando desde la cara L',
  l: 'giro antihorario de la capa izquierda, mirando desde la cara L (L′)',
  U: 'giro horario de la capa superior, mirando desde la cara U',
  u: 'giro antihorario de la capa superior, mirando desde la cara U (U′)',
  D: 'giro horario de la capa inferior, mirando desde la cara D',
  d: 'giro antihorario de la capa inferior, mirando desde la cara D (D′)',
  F: 'giro horario de la capa frontal, mirando desde la cara F',
  f: 'giro antihorario de la capa frontal, mirando desde la cara F (F′)',
  B: 'giro horario de la capa trasera, mirando desde la cara B',
  b: 'giro antihorario de la capa trasera, mirando desde la cara B (B′)',
  X: 'FlipX2, giro de 180° de todo el cubo sobre el eje X (U↔D, F↔B)',
};

/** Nombres reales de las funciones de giro de educubo.apl (aplCommands del fixture verificado con
 *  GNU APL 2.0): los inversos son MoverRp, MoverLp, MoverUp, MoverDp, MoverFp y MoverBp. FlipX2
 *  ('X') existe en educubo.apl, pero su comando textual mostrado por esta pestaña (c←'X' Aplicar c,
 *  MoverX) no figura entre los 12 comandos de aplCommands del fixture. */
const NOMBRES_APL: Record<Giro, string> = {
  R: 'MoverR', r: 'MoverRp',
  L: 'MoverL', l: 'MoverLp',
  U: 'MoverU', u: 'MoverUp',
  D: 'MoverD', d: 'MoverDp',
  F: 'MoverF', f: 'MoverFp',
  B: 'MoverB', b: 'MoverBp',
  X: 'MoverX',
};

/** Comando APL equivalente del giro, en el formato del educubo.apl verificado con GNU APL 2.0
 *  (aplCommands del fixture): la letra del giro es el argumento de la función Aplicar sobre el
 *  estado c (c←'R' Aplicar c) y el detalle usa el nombre real de la función de ese giro. */
export function comandoAplDeGiro(giro: Giro): { corto: string; detalle: string } {
  if (!esGiro(giro)) {
    throw new Error('comandoAplDeGiro: giro desconocido ' + String(giro));
  }
  return { corto: "c←'" + giro + "' Aplicar c", detalle: NOMBRES_APL[giro] + ': ' + DESCRIPCIONES[giro] };
}

// ── Colores y piezas rígidas ──

/** Conteo de facelets por letra de color (notación castellana); el estado debe ser válido. */
export function contarColores(estado: string): Record<string, number> {
  const validacion = validarEstado(estado);
  if (!validacion.ok) {
    throw new Error('contarColores: estado inválido (' + validacion.motivo + ')');
  }
  const conteo: Record<string, number> = {};
  for (const letra of LETRAS_ES) conteo[letra] = 0;
  for (const c of estado) conteo[c]++;
  return conteo;
}

export interface Piezas {
  /** 6 centros de cara, cada uno con su letra (2×2: ninguno). */
  centros: string[][];
  /** 12 aristas, cada una con sus 2 letras (2×2: ninguna). */
  aristas: string[][];
  /** 8 vértices, cada uno con sus 3 letras (2×2: los 8 vértices). */
  vertices: string[][];
}

/** Extrae las piezas rígidas del estado: agrupa los facelets por cubito y ordena las letras de
 *  cada pieza (las letras de una pieza viajan juntas; el multiconjunto de piezas compara igual
 *  aunque la pieza haya rotado de lugar). 3×3: 6 centros, 12 aristas y 8 vértices. */
export function extraerPiezas(estado: string): Piezas {
  const validacion = validarEstado(estado);
  if (!validacion.ok) {
    throw new Error('extraerPiezas: estado inválido (' + validacion.motivo + ')');
  }
  const n = validacion.n;
  const medio = (n - 1) / 2;
  const porCubito = new Map<string, string[]>();
  const f = (v: number) => (Object.is(v, -0) ? 0 : v);
  for (let cara = 0; cara < 6; cara++) {
    for (let fila = 0; fila < n; fila++) {
      for (let col = 0; col < n; col++) {
        const letra = estado[indiceDeUbicacion({ cara, fila, col }, n)];
        const def = CARAS[cara];
        const cub: V3 = [0, 0, 0];
        cub[def.fila.eje] = f(def.fila.signo * (fila - medio));
        cub[def.col.eje] = f(def.col.signo * (col - medio));
        cub[(def.normal[0] !== 0 ? 0 : def.normal[1] !== 0 ? 1 : 2) as 0 | 1 | 2] = def.normal[
          (def.normal[0] !== 0 ? 0 : def.normal[1] !== 0 ? 1 : 2) as 0 | 1 | 2
        ] * medio;
        const clave = cub.join(',');
        if (!porCubito.has(clave)) porCubito.set(clave, []);
        porCubito.get(clave)!.push(letra);
      }
    }
  }
  const piezas: Piezas = { centros: [], aristas: [], vertices: [] };
  for (const letras of porCubito.values()) {
    const ordenadas = [...letras].sort();
    if (letras.length === 1) piezas.centros.push(ordenadas);
    else if (letras.length === 2) piezas.aristas.push(ordenadas);
    else piezas.vertices.push(ordenadas);
  }
  return piezas;
}

function piezasOrdenadas(piezas: Piezas): string {
  const lista = [...piezas.centros, ...piezas.aristas, ...piezas.vertices].map((p) => p.join(''));
  lista.sort();
  return lista.join(' ');
}

/** ¿El estado conserva exactamente las mismas piezas rígidas que el cubo resuelto? Los 6 centros,
 *  12 aristas y 8 vértices (3×3) siguen siendo el mismo multiconjunto: ninguna pieza separada. */
export function conservarPiezas(estado: string): boolean {
  const validacion = validarEstado(estado);
  if (!validacion.ok) return false;
  const n = validacion.n;
  const piezas = extraerPiezas(estado);
  const esperadas = extraerPiezas(estadoResuelto(n));
  if (piezas.centros.length !== esperadas.centros.length) return false;
  if (piezas.aristas.length !== esperadas.aristas.length) return false;
  if (piezas.vertices.length !== esperadas.vertices.length) return false;
  return piezasOrdenadas(piezas) === piezasOrdenadas(esperadas);
}
