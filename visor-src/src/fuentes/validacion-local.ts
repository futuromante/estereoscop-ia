// validacion-local.ts — Compuerta de validación local de pares estéreo, sin dependencias externas
// (corre igual en el navegador y en Node). Dada una imagen en gris (la tarjeta completa), decide si
// realmente contiene dos fotos con traslación consistente: detector FAST-9, descriptor BRIEF-256,
// emparejamiento Hamming con prueba de ratio y votación RANSAC de traslación pura. Todo sobre una
// resolución de trabajo fija, para que la decisión no dependa de si el original tiene 560 o 2400 px.
// Se complementa con el filtro de metadatos de la rama 2 (decidirTarjetaEstereo): una postal que
// pasa la validación local cede, un dorso no cede nunca.

import { evaluarFiltroMetadatos, type MetadatosTarjeta, type ResultadoFiltroMetadatos } from './filtro-metadatos';

/** Ancho de trabajo por omisión: toda imagen más ancha se reduce a esto antes de decidir. */
export const ANCHO_TRABAJO_LOCAL = 560;
/** Inliers mínimos de traslación consistente para aceptar el par. */
export const UMBRAL_INLIERS_LOCAL = 8;
/** Con menos puntos clave que esto no vale la pena emparejar (imagen sin textura). */
const MINIMO_PUNTOS_LOCAL = 60;

/** Opciones de la validación local. */
export interface OpcionesValidacionLocal {
  /** Ancho de trabajo (por omisión ANCHO_TRABAJO_LOCAL). */
  anchoTrabajo?: number;
  /** Inliers mínimos (por omisión UMBRAL_INLIERS_LOCAL). */
  umbralInliers?: number;
}

/** Resultado de la validación local de un par. */
export interface ResultadoValidacionLocal {
  aceptar: boolean;
  /** null si acepta; 'no_apaisada' | 'pocos_puntos' | 'pocas_coincidencias' | 'sin_traslacion_consistente' si no. */
  motivo: string | null;
  /** Inliers del mejor grupo de traslación. */
  inliers: number;
  /** Pares supervivientes / puntos clave. */
  paresRatio: number;
  /** Puntos clave seleccionados (post grilla, tope 700). */
  puntosClave: number;
  /** inliers / pares. */
  fracInliers: number;
  /** Separación medida (mediana de dx / ancho de trabajo), null si no hay grupo. */
  separacion: number | null;
  /** Corrimiento vertical (mediana de dy / alto de trabajo), null si no hay grupo. */
  dyRel: number | null;
  /** Celdas ocupadas de una grilla 4x3 por los inliers (mide que la coincidencia se reparta). */
  celdas: number;
  /** Resolución de trabajo efectiva usada para decidir. */
  anchoTrabajo: number;
  altoTrabajo: number;
}

/** Decisión completa de una tarjeta: validación local + filtro de metadatos. */
export interface ResultadoDecisionTarjeta {
  aceptar: boolean;
  motivo: string | null;
  filtro: ResultadoFiltroMetadatos | null;
  validacion: ResultadoValidacionLocal;
}

// ── Reducción de resolución (promedio de área) ────────────────────────────────────────────────

/** Reduce a (ancho, alto) promediando por área (box downsampling): estable entre resoluciones. */
function reducirArea(g: Float32Array, w: number, h: number, ancho: number, alto: number): Float32Array {
  const out = new Float32Array(ancho * alto);
  for (let y = 0; y < alto; y++) {
    const y0 = Math.floor((y * h) / alto), y1 = Math.min(h, Math.max(y0 + 1, Math.floor(((y + 1) * h) / alto)));
    for (let x = 0; x < ancho; x++) {
      const x0 = Math.floor((x * w) / ancho), x1 = Math.min(w, Math.max(x0 + 1, Math.floor(((x + 1) * w) / ancho)));
      let s = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += g[yy * w + xx]; n++; }
      out[y * ancho + x] = n ? s / n : 0;
    }
  }
  return out;
}

/** Suavizado gaussiano 5x5 separable [1,4,6,4,1]/16 (bordes reflejados al borde). */
function suavizadoGaussiano(g: Float32Array, w: number, h: number): Float32Array {
  const K = [1, 4, 6, 4, 1], S = 16;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += g[y * w + Math.min(w - 1, Math.max(0, x + k))] * K[k + 2];
    tmp[y * w + x] = s / S;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x] * K[k + 2];
    out[y * w + x] = s / S;
  }
  return out;
}

// ── Detector FAST-9 ───────────────────────────────────────────────────────────────────────────

/** Círculo de radio 3 (16 píxeles), en sentido horario desde arriba; los índices 0, 4, 8 y 12 son los cardinales. */
const CIRCULO: ReadonlyArray<readonly [number, number]> = [
  [0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3],
  [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3],
];

interface PuntoFast { x: number; y: number; score: number }

/** Mayor corrida circular contigua de píxeles más claros (o más oscuros) que el centro en más de t. */
function corridaMaxima(v: readonly number[], p: number, t: number, esMayor: boolean): number {
  let mejor = 0, actual = 0;
  for (let k = 0; k < 32; k++) { // doble vuelta para corridas que cruzan el cierre del círculo
    const d = esMayor ? v[k % 16] - p : p - v[k % 16];
    if (d > t) { actual++; if (actual > mejor) mejor = actual; if (mejor >= 16) break; } else actual = 0;
  }
  return mejor;
}

/** FAST-9 con prueba rápida de 4 cardinales, score de esquina y NMS 3x3. */
function detectarFast(g: Float32Array, w: number, h: number, t: number): PuntoFast[] {
  const crudos: PuntoFast[] = [];
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const p = g[y * w + x];
      const v: number[] = new Array(16);
      for (let k = 0; k < 16; k++) v[k] = g[(y + CIRCULO[k][1]) * w + (x + CIRCULO[k][0])];
      let brillo = 0, oscuro = 0;
      for (const k of [0, 4, 8, 12]) { if (v[k] > p + t) brillo++; else if (v[k] < p - t) oscuro++; }
      if (brillo < 3 && oscuro < 3) continue; // prueba rápida: 3 de 4 cardinales
      const esquinaClara = brillo >= 3 && corridaMaxima(v, p, t, true) >= 9;
      const esquinaOscura = !esquinaClara && oscuro >= 3 && corridaMaxima(v, p, t, false) >= 9;
      if (!esquinaClara && !esquinaOscura) continue;
      let score = 0;
      for (let k = 0; k < 16; k++) { const d = Math.abs(v[k] - p) - t; if (d > 0) score += d; }
      crudos.push({ x, y, score });
    }
  }
  // NMS 3x3: queda el punto si ningún vecino candidato tiene score estrictamente mayor.
  const mapa = new Map<number, PuntoFast>();
  for (const q of crudos) mapa.set(q.y * w + q.x, q);
  const salida: PuntoFast[] = [];
  for (const q of crudos) {
    let gana = true;
    for (let dy = -1; dy <= 1 && gana; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const r = mapa.get((q.y + dy) * w + (q.x + dx));
      if (r && r.score > q.score) { gana = false; break; }
    }
    if (gana) salida.push(q);
  }
  return salida;
}

/** Selecciona hasta `maximo` puntos repartidos en una grilla de 8x6 celdas (los de mayor score por celda),
 *  con margen de borde >= 14 px para que BRIEF (radio 12) pueda muestrear. */
function seleccionarPorGrilla(puntos: PuntoFast[], w: number, h: number, maximo: number): PuntoFast[] {
  const margen = 14;
  const celdas: PuntoFast[][] = Array.from({ length: 48 }, () => []);
  for (const q of puntos) {
    if (q.x < margen || q.x > w - 1 - margen || q.y < margen || q.y > h - 1 - margen) continue;
    const cx = Math.min(7, Math.floor((q.x * 8) / w)), cy = Math.min(5, Math.floor((q.y * 6) / h));
    celdas[cy * 8 + cx].push(q);
  }
  const porCelda = Math.ceil(maximo / 48);
  const orden = (a: PuntoFast, b: PuntoFast): number => b.score - a.score || (a.y * w + a.x) - (b.y * w + b.x);
  const elegidos: PuntoFast[] = [];
  for (const celda of celdas) {
    celda.sort(orden);
    for (let i = 0; i < Math.min(porCelda, celda.length); i++) elegidos.push(celda[i]);
  }
  if (elegidos.length > maximo) {
    elegidos.sort(orden);
    elegidos.length = maximo;
  }
  return elegidos;
}

// ── Descriptor BRIEF-256 ──────────────────────────────────────────────────────────────────────

const RADIO_BRIEF = 12;

interface ParBrief { ax: number; ay: number; bx: number; by: number }

/** 256 pares determinísticos (xorshift32, semilla fija) en un disco de radio 12 px. */
function generarParesBrief(): ParBrief[] {
  let s = 20261227 >>> 0;
  const siguiente = (): number => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
  const rango = 2 * RADIO_BRIEF + 1;
  const lista: ParBrief[] = [];
  for (let intentos = 0; lista.length < 256 && intentos < 100000; intentos++) {
    const ax = ((siguiente() >>> 8) % rango) - RADIO_BRIEF, ay = ((siguiente() >>> 8) % rango) - RADIO_BRIEF;
    const bx = ((siguiente() >>> 8) % rango) - RADIO_BRIEF, by = ((siguiente() >>> 8) % rango) - RADIO_BRIEF;
    if (ax * ax + ay * ay > RADIO_BRIEF * RADIO_BRIEF || bx * bx + by * by > RADIO_BRIEF * RADIO_BRIEF) continue;
    if ((ax === bx && ay === by) || (ax === -bx && ay === -by)) continue;
    lista.push({ ax, ay, bx, by });
  }
  return lista;
}

const PARES_BRIEF: readonly ParBrief[] = generarParesBrief();

/** Descriptores BRIEF de todos los puntos, empaquetados en 8 palabras de 32 bits (256 bits). */
function descriptoresBrief(suav: Float32Array, w: number, puntos: PuntoFast[]): Uint32Array {
  const desc = new Uint32Array(puntos.length * 8);
  for (let i = 0; i < puntos.length; i++) {
    const px = puntos[i].x, py = puntos[i].y, base = i * 8;
    for (let k = 0; k < 256; k++) {
      const par = PARES_BRIEF[k];
      const va = suav[(py + par.ay) * w + (px + par.ax)];
      const vb = suav[(py + par.by) * w + (px + par.bx)];
      if (va < vb) desc[base + (k >> 5)] |= 1 << (k & 31);
    }
  }
  return desc;
}

// ── Emparejamiento Hamming ────────────────────────────────────────────────────────────────────

/** Popcount de 32 bits (sin tablas grandes). */
function popcount32(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  v = (v + (v >>> 4)) & 0x0f0f0f0f;
  return (Math.imul(v, 0x01010101) >>> 24) & 0x3f;
}

function distanciaHamming(a: Uint32Array, ai: number, b: Uint32Array, bi: number): number {
  let d = 0;
  for (let k = 0; k < 8; k++) d += popcount32(a[ai + k] ^ b[bi + k]);
  return d;
}

interface ParMatch { i: number; j: number; dx: number; dy: number }

/** Para cada punto, el más cercano (d1) contra el segundo (d2) a >= 12 px, con prueba de ratio
 *  (d1 <= 68 && d1 < 0,78·d2); solo quedan los pares izquierda→derecha dentro de la ventana estereoscópica. */
function emparejar(puntos: PuntoFast[], desc: Uint32Array, W: number, H: number): ParMatch[] {
  const n = puntos.length;
  const pares: ParMatch[] = [];
  for (let i = 0; i < n; i++) {
    let d1 = Infinity, d2 = Infinity, mejorJ = -1;
    const xi = puntos[i].x, yi = puntos[i].y, base = i * 8;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      if (Math.abs(puntos[j].x - xi) < 12 && Math.abs(puntos[j].y - yi) < 12) continue;
      const d = distanciaHamming(desc, base, desc, j * 8);
      if (d < d1) { d2 = d1; d1 = d; mejorJ = j; } else if (d < d2) d2 = d;
    }
    if (mejorJ < 0 || d1 > 68 || d1 >= 0.78 * d2) continue;
    const dx = puntos[mejorJ].x - xi, dy = puntos[mejorJ].y - yi;
    if (dx < 0.22 * W || dx > 0.75 * W || Math.abs(dy) > Math.max(3, 0.03 * H)) continue;
    pares.push({ i, j: mejorJ, dx, dy });
  }
  return pares;
}

// ── Votación / RANSAC de traslación ───────────────────────────────────────────────────────────

function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Decide si una imagen en gris es una tarjeta estereoscópica real: dos fotos lado a lado con
 * traslación consistente. La decisión se toma sobre una resolución de trabajo fija, así que da lo
 * mismo bajar el original a 560 px o usarlo a 2400 px.
 */
export function validarParLocal(gris: Float32Array, w: number, h: number, opciones?: OpcionesValidacionLocal): ResultadoValidacionLocal {
  const anchoPedido = opciones?.anchoTrabajo ?? ANCHO_TRABAJO_LOCAL;
  const umbralInliers = opciones?.umbralInliers ?? UMBRAL_INLIERS_LOCAL;
  const vacio = (ancho: number, alto: number, motivo: string): ResultadoValidacionLocal => ({
    aceptar: false, motivo, inliers: 0, paresRatio: 0, puntosClave: 0, fracInliers: 0,
    separacion: null, dyRel: null, celdas: 0, anchoTrabajo: ancho, altoTrabajo: alto,
  });
  if (w < 32 || h < 32 || w / h < 1.25) return vacio(w, h, 'no_apaisada');

  // Normalización de resolución: por encima del ancho de trabajo se reduce con promedio de área.
  let W: number, H: number, base: Float32Array;
  if (w > anchoPedido) {
    W = anchoPedido;
    H = Math.max(32, Math.round((h * W) / w));
    base = reducirArea(gris, w, h, W, H);
  } else {
    W = w; H = h; base = gris;
  }

  // Puntos clave: FAST-9 con umbral 12 (7 si hay poco contraste) y reparto en grilla 8x6.
  let candidatos = detectarFast(base, W, H, 12);
  if (candidatos.length < 120) candidatos = detectarFast(base, W, H, 7);
  const puntos = seleccionarPorGrilla(candidatos, W, H, 700);
  const puntosClave = puntos.length;

  if (puntosClave < MINIMO_PUNTOS_LOCAL) {
    return { ...vacio(W, H, 'pocos_puntos'), puntosClave };
  }

  // Descriptores sobre la imagen suavizada y emparejamiento Hamming.
  const suav = suavizadoGaussiano(base, W, H);
  const desc = descriptoresBrief(suav, W, puntos);
  const pares = emparejar(puntos, desc, W, H);

  const parcial = { puntosClave, paresRatio: pares.length / Math.max(1, puntosClave) };
  if (pares.length < umbralInliers) {
    return { ...vacio(W, H, 'pocas_coincidencias'), ...parcial };
  }

  // Votación de traslación pura: el grupo más grande de pares con (dx, dy) parecidos gana.
  const tolX = Math.max(3, 0.015 * W), tolY = Math.max(2, 0.015 * H);
  let mejorGrupo: number[] = [];
  for (let i = 0; i < pares.length; i++) {
    if (Math.abs(pares[i].dy) > Math.max(3, 0.03 * H)) continue;
    const grupo: number[] = [];
    for (let j = 0; j < pares.length; j++) {
      if (Math.abs(pares[j].dx - pares[i].dx) <= tolX && Math.abs(pares[j].dy - pares[i].dy) <= tolY) grupo.push(j);
    }
    if (grupo.length > mejorGrupo.length) mejorGrupo = grupo;
  }
  const inliers = mejorGrupo.length;
  if (inliers < umbralInliers) {
    return { ...vacio(W, H, 'sin_traslacion_consistente'), ...parcial, fracInliers: inliers / pares.length, inliers };
  }

  const medDx = mediana(mejorGrupo.map((k) => pares[k].dx));
  const medDy = mediana(mejorGrupo.map((k) => pares[k].dy));
  // Celdas ocupadas en una grilla 4x3 sobre [0, medDx) x [0, H): la coordenada x del punto izquierdo
  // se pliega con módulo (la coincidencia debe repartirse por toda la tarjeta, no amontonarse).
  const ocupadas = new Set<number>();
  for (const k of mejorGrupo) {
    const x = puntos[pares[k].i].x, y = puntos[pares[k].i].y;
    const cx = Math.min(3, Math.floor(4 * (((x % medDx) + medDx) % medDx) / Math.max(1, medDx)));
    const cy = Math.min(2, Math.floor((3 * y) / H));
    ocupadas.add(cy * 4 + cx);
  }
  const aceptar = inliers >= umbralInliers;
  return {
    aceptar,
    motivo: aceptar ? null : 'sin_traslacion_consistente',
    inliers,
    paresRatio: parcial.paresRatio,
    puntosClave,
    fracInliers: inliers / pares.length,
    separacion: medDx / W,
    dyRel: medDy / H,
    celdas: ocupadas.size,
    anchoTrabajo: W,
    altoTrabajo: H,
  };
}

/**
 * Decisión completa de una tarjeta: validación local + filtro de metadatos. Sin metadatos solo
 * cuenta la validación local; con metadatos, el filtro manda (una postal cede si la validación
 * local pasa; un dorso no cede nunca).
 */
export function decidirTarjetaEstereo(
  gris: Float32Array,
  w: number,
  h: number,
  metadatos?: MetadatosTarjeta | null,
  opciones?: OpcionesValidacionLocal,
): ResultadoDecisionTarjeta {
  const validacion = validarParLocal(gris, w, h, opciones);
  const filtro = metadatos != null ? evaluarFiltroMetadatos(metadatos, { pasaValidacionLocal: validacion.aceptar }) : null;
  const aceptar = (filtro ? filtro.aceptar : true) && validacion.aceptar;
  const motivo = !aceptar ? (filtro && !filtro.aceptar ? filtro.motivo : validacion.motivo) : null;
  return { aceptar, motivo, filtro, validacion };
}
