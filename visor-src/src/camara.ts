// camara.ts — Funciones puras para cálculo de cámara estereoscópica (tipo Blender)
// Sin dependencias del DOM; corre en Node con Vitest.
// Convenciones: sensor horizontal sensor_mm (36), lente_mm (85).
// tanH = sensor_mm/2/lente_mm. Aspecto a = ancho/alto. tanV = tanH/a.
// Disparidad d = (x_der − x_izq) / ancho (fracción; positiva = detrás de la ventana).
// Cámaras paralelas off-axis: ojo izq en −derecha·b/2, ojo der +derecha·b/2, misma orientación.
// Con convergencia C y profundidad z: d(z) = b·k·(1/C − 1/z) con k = 1/(2·tanH).

export interface ReglasEstereo {
  disparidadMax: number; // 0.024
  margenVentana: number; // 0.004
}

export const REGLAS_BLENDER: ReglasEstereo = {
  disparidadMax: 0.024,
  margenVentana: 0.004,
};

// ── «Salir de la pantalla»: estimación física y cálculo conjunto de base y convergencia ──
// Convención: d = (x_der − x_izq) / ancho_vista (fracción del ancho de UNA vista);
// d < 0 = DELANTE del vidrio, d = 0 = en el vidrio, d > 0 = DETRÁS.
// Geometría (triángulos semejantes, ojos separados e, pantalla a V): la paralaje en mm
// p = x_der − x_izq da Z = V·e/(e − p) y distancia delante del vidrio V − Z = −V·p/(e − p).
// Lo que percibe el ojo depende de p en milímetros, no del porcentaje: el mismo porcentaje
// da Mucho más milímetros en un monitor que en un celular (APRENDIZAJE.md §3).

/** Distancia interocular de referencia (63 mm; Bourke y UC Berkeley usan 63–65 mm). */
export const DISTANCIA_INTEROCULAR_MM = 63;

/** Presets del control «Salir de la pantalla». */
export const SALIDA_DETRAS = 0; // por defecto: 100 % idéntico a hoy (ventana y relieve)
export const SALIDA_VIDRIO = 0.25; // «En el vidrio»: el frente (zCercano) en d = 0
export const SALIDA_SALE = 0.75; // «Sale»: la mediana y la mayor parte de la silueta delante
export const SALIDA_MIN = 0;
export const SALIDA_MAX = 1; // tope de confort

/** Perfil físico estimado de la vista. */
export type PerfilVista = 'celular' | 'tableta' | 'monitor';

export interface VistaFisica {
  /** Ancho físico de UNA vista en mm (en paralelo/cruzado es la mitad del lienzo). */
  anchoVistaMm: number;
  /** Distancia de lectura estimada en mm. */
  distanciaVisionMm: number;
  /** Milímetros por píxel CSS. */
  mmPorPxCss: number;
  perfil: PerfilVista;
  /** Modo de exhibición del lienzo (mono, cruzado, paralelo, anaglifo, …): en cruzado en celular
   *  aprieta el tope de paralaje del frente (Shibata 2011; ver FACTOR_FRENTE_CRUZADO_CELULAR). */
  modo: string;
}

/** Salida percibida objetivo de la MEDIANA en «tope» (salida = 1), en mm delante del vidrio.
 *  Shibata, Kim, Hoffman y Banks (2011) muestran que a distancias cortas (30 cm) las
 *  disparidades cruzadas generan mayor fatiga acomodación-convergencia: por eso el celular
 *  pide mucho menos avance que el monitor. */
const SALIDA_MEDIANA_TOPE_MM: Record<PerfilVista, number> = { monitor: 52.5, tableta: 33, celular: 18 };
/** Tope físico de paralaje negativa en el frente, en mm (conflicto < ~0,35 D a 30 cm en celular, Shibata 2011). */
const PARALAJE_FRENTE_MAX_MM: Record<PerfilVista, number> = { monitor: 14, tableta: 9, celular: 6.5 };
/** Factor de confort extra en CRUZADO en celular (Shibata, Kim, Hoffman y Banks, 2011): a corta
 *  distancia las disparidades cruzadas (el ojo derecho mira la mitad izquierda) fatigan más la
 *  relación acomodación-convergencia que las paralelas, así que el tope de paralaje negativa del
 *  frente se aprieta un 15 % (6,5 mm → ≈ 5,5 mm). En tableta y monitor la mayor distancia de
 *  lectura lo hace innecesario. El solver mantiene además dMediana < 0 en todo el tramo 2. */
export const FACTOR_FRENTE_CRUZADO_CELULAR = 0.85;

/** Tope físico de paralaje negativa del frente, en mm, para una vista física: el del perfil, con
 *  el factor extra de confort en cruzado en celular (FACTOR_FRENTE_CRUZADO_CELULAR). */
export function topeFrenteMm(vista: VistaFisica): number {
  return vista.modo === 'cruzado' && vista.perfil === 'celular'
    ? PARALAJE_FRENTE_MAX_MM.celular * FACTOR_FRENTE_CRUZADO_CELULAR
    : PARALAJE_FRENTE_MAX_MM[vista.perfil];
}
/** Tope de encuadre por vista: 8,5 % del ancho de una vista (probado en la lámina de calibración
 *  que funcionó en celular; evita choques con los bordes laterales en paralelo/cruzado). */
export const D_FRENTE_MAX_FRAC = 0.085;
/** Factor máximo de achique por violación de ventana (sin tocar la cámara del usuario). */
export const FACTOR_ENCUADRE_MAX = 1.45;
/** Ancho máximo de la franja de ventana flotante, como fracción del ancho de una vista. */
export const FRANJA_VENTANA_MAX = 0.2;
/** Duración del suavizado exponencial de (base, 1/convergencia, factor), en ms. */
export const SUAVIZADO_SALIDA_MS = 180;

/** Acota el control de salida a [0, 1]; 0 si falta o no es finito. */
export function limitarSalida(v: number): number {
  const s = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(SALIDA_MIN, Math.min(SALIDA_MAX, s));
}

/** Paralaje p (mm) necesaria para ver un punto a `deltaMm` delante del vidrio (negativa = delante).
 *  p = −e·Δ/(V − Δ). Se protege el denominador si Δ ≥ 0,8·V acotando Δ a ese límite. */
export function paralajeParaSalidaMm(deltaMm: number, distanciaVisionMm: number, e = DISTANCIA_INTEROCULAR_MM): number {
  const V = Number.isFinite(distanciaVisionMm) && distanciaVisionMm > 0 ? distanciaVisionMm : 600;
  const d = Number.isFinite(deltaMm) && deltaMm > 0 ? Math.min(deltaMm, V * 0.8) : 0;
  return (-e * d) / (V - d) + 0; // +0 normaliza el −0 cuando Δ = 0
}

/** Profundidad percibida a partir de una paralaje en mm: { zMm, delanteMm }.
 *  zMm = V·e/(e − p); delanteMm = −V·p/(e − p) (positiva si p < 0). */
export function profundidadDesdeParalajeMm(pMm: number, distanciaVisionMm: number, e = DISTANCIA_INTEROCULAR_MM): { zMm: number; delanteMm: number } {
  const V = Number.isFinite(distanciaVisionMm) && distanciaVisionMm > 0 ? distanciaVisionMm : 600;
  const denom = e - (Number.isFinite(pMm) ? pMm : 0);
  const d = Math.abs(denom) > 1e-9 ? denom : 1e-9;
  return { zMm: (V * e) / d, delanteMm: (-V * (Number.isFinite(pMm) ? pMm : 0)) / d };
}

/** Supuestos de pantalla y distancia de lectura (documentados, no medidos en el dispositivo):
 *  - celular (anchoCss ≤ 600 o lado menor ≤ 500): 0,175 mm/px CSS (390 px ≈ 68,25 mm), 30 cm;
 *  - tableta (600 < anchoCss ≤ 1024 y dpr ≥ 1,5): 0,21 mm/px CSS, 45 cm;
 *  - monitor (resto; pantalla completa / 96 CSS-DPI): 25,4/96 ≈ 0,2646 mm/px CSS
 *    (1440 px ≈ 381 mm, 1920 px ≈ 508 mm), 60 cm.
 *  En paralelo y cruzado cada vista mide la MITAD del ancho CSS del lienzo. */
export function estimarVistaFisica({ anchoCss, altoCss, dpr, modo }: {
  anchoCss: number; altoCss: number; dpr: number; modo: string;
}): VistaFisica {
  const W = Number.isFinite(anchoCss) && anchoCss > 0 ? anchoCss : 1440;
  const H = Number.isFinite(altoCss) && altoCss > 0 ? altoCss : 900;
  const D = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const doble = modo === 'paralelo' || modo === 'cruzado';
  const anchoVistaCss = doble ? W / 2 : W;
  let perfil: PerfilVista;
  if (W <= 600 || Math.min(W, H) <= 500) perfil = 'celular';
  else if (W <= 1024 && D >= 1.5) perfil = 'tableta';
  else perfil = 'monitor';
  const mmPorPxCss = perfil === 'celular' ? 0.175 : perfil === 'tableta' ? 0.21 : 25.4 / 96;
  const distanciaVisionMm = perfil === 'celular' ? 300 : perfil === 'tableta' ? 450 : 600;
  return {
    anchoVistaMm: Math.max(15, anchoVistaCss * mmPorPxCss),
    distanciaVisionMm,
    mmPorPxCss,
    perfil,
    modo,
  };
}

export interface ParametrosSalida {
  base: number;
  convergencia: number;
  k: number;
  /** Disparidad del frente (zCercano); negativa = delante del vidrio. */
  dFrente?: number;
  /** Disparidad de la mediana; en «Sale» < 0 (delante). */
  dMediana?: number;
  /** Disparidad del fondo (zLejano efectivo). */
  dFondo?: number;
}

/** Mediana de las profundidades visibles (profundidad media de la silueta, no el vértice más cercano,
 *  que en la tetera cae en la panza y casi no se ve). Devuelve null si no hay puntos visibles.
 *  Se limita la muestra a ≤ 4000 puntos para no encarecer el recálculo mientras se gira. */
export function medianaProfundidadVisible(
  posiciones: Float32Array, camPos: [number, number, number], adelante: [number, number, number],
  derecha: [number, number, number], arriba: [number, number, number], tanH: number, tanV: number,
  zMinimo: number, margen = 1.15,
): number | null {
  const zs: number[] = [];
  const th = tanH * margen, tv = tanV * margen;
  const paso = Math.max(1, Math.ceil(posiciones.length / 3 / 4000));
  for (let i = 0; i + 2 < posiciones.length; i += 3 * paso) {
    const x = posiciones[i] - camPos[0], y = posiciones[i + 1] - camPos[1], z = posiciones[i + 2] - camPos[2];
    const prof = x * adelante[0] + y * adelante[1] + z * adelante[2];
    if (prof <= 0) continue;
    const lx = x * derecha[0] + y * derecha[1] + z * derecha[2];
    const ly = x * arriba[0] + y * arriba[1] + z * arriba[2];
    if (Math.abs(lx) > prof * th || Math.abs(ly) > prof * tv) continue;
    zs.push(Math.max(prof, zMinimo));
  }
  if (!zs.length) return null;
  zs.sort((a, b) => a - b);
  return zs[(zs.length - 1) >> 1];
}

/** Cálculo conjunto de base y convergencia para «Salir de la pantalla».
 *  Regla de coexistencia: con `salida === 0` devuelve EXACTAMENTE `parametrosEstereo`
 *  (mismos factores de ventana y relieve, cero cambio por defecto); con `salida > 0` manda
 *  `salida` (la ventana y el relieve viejos quedan respetados solo en el estado, sin aplicarse
 *  a la cámara, para no pelear dos convergencias a la vez).
 *  Tramo 1 (0 < salida ≤ 0,25): interpolación continua en (bk, 1/C) desde parametrosEstereo
 *  hasta «En el vidrio» (C = zCercano, d(zCercano) = 0, d(zLejano) = disparidadMax).
 *  Tramo 2 (0,25 < salida ≤ 1): la salida percibida de la MEDIANA se fija en milímetros y se
 *  resuelve (bk, 1/C) de forma conjunta con los topes de confort. Un puente corto continuo
 *  une el estado «En el vidrio» con la solución del tramo 2, sin saltos. */
export function parametrosSalida(
  zCercano: number,
  zLejano: number,
  tanH: number,
  salida: number,
  vistaFisica: VistaFisica,
  reglas: ReglasEstereo = REGLAS_BLENDER,
  zMediana?: number | null,
): ParametrosSalida {
  const s = limitarSalida(salida);
  if (s <= 0) return parametrosEstereo(zCercano, zLejano, tanH, reglas);

  const k = 1 / (2 * tanH);
  const p0 = parametrosEstereo(zCercano, zLejano, tanH, reglas);
  const bk0 = p0.base * k;
  const invC0 = 1 / p0.convergencia;
  // Coherencia con parametrosEstereo ante objetos casi planos.
  const zLejEff = Math.max(zLejano, zCercano * 1.05);
  const invCerc = 1 / zCercano, invLej = 1 / zLejEff;
  const span = invCerc - invLej;
  // zMed: mediana observada si cae estrictamente dentro del rango; si no, media armónica
  // (punto medio exacto en 1/z, donde d(z) es lineal).
  const zMed = typeof zMediana === 'number' && Number.isFinite(zMediana) && zMediana > zCercano && zMediana < zLejEff
    ? zMediana
    : 2 / (invCerc + invLej);
  const invMed = 1 / zMed;

  // Estado «En el vidrio»: C = zCercano, d(zCercano) = 0, d(zLejEff) = disparidadMax.
  const bkVidrio = reglas.disparidadMax / span;
  const invCVidrio = invCerc;

  let bk: number;
  let invC: number;
  const dFondoCap = Math.min(reglas.disparidadMax, DISTANCIA_INTEROCULAR_MM / vistaFisica.anchoVistaMm);

  if (s <= SALIDA_VIDRIO) {
    const u = s / SALIDA_VIDRIO;
    bk = (1 - u) * bk0 + u * bkVidrio;
    invC = (1 - u) * invC0 + u * invCVidrio;
  } else {
    const t = (s - SALIDA_VIDRIO) / (1 - SALIDA_VIDRIO); // en (0, 1]; en «Sale» t = 2/3
    const deltaMedMm = SALIDA_MEDIANA_TOPE_MM[vistaFisica.perfil] * t;
    const pMedMm = paralajeParaSalidaMm(deltaMedMm, vistaFisica.distanciaVisionMm);
    // Disparidad objetivo de la mediana: valor estrictamente NEGATIVO (delante del vidrio).
    const dMedObj = pMedMm / vistaFisica.anchoVistaMm;

    // Resolución conjunta EXACTA: d(zMed) = dMedObj < 0 y d(zLejEff) = dFondoCap > 0.
    // bk > 0 siempre (dFondoCap − dMedObj = dFondoCap + |dMedObj| > 0) e invC queda en
    // (invLej, invMed), o sea zMed < C < zLejEff: la mediana NUNCA queda detrás del vidrio
    // (dMed > 0) y el fondo nunca supera su tope, para CUALQUIER zMed en (zCercano, zLejano).
    const bkObj = (dFondoCap - dMedObj) / (invMed - invLej);
    const invCObj = invMed + dMedObj / bkObj;

    // Puente continuo en el límite salida = SALIDA_VIDRIO: se mezclan (bk, 1/C) con el
    // estado «En el vidrio» en los primeros instantes del tramo 2, y se respeta la solución
    // exacta a partir de t = 0,08 (en «Sale» y en el tope ya es exacta).
    const tPuente = 0.08;
    const w = t >= tPuente ? 1 : (() => { const x = t / tPuente; return x * x * (3 - 2 * x); })();
    bk = (1 - w) * bkVidrio + w * bkObj;
    invC = (1 - w) * invCVidrio + w * invCObj;
  }

  // Tope de fondo (interpolación bilinear de (bk, 1/C) puede excederlo en ~1e-6): se baja 1/C
  // lo justo para respetar dFondoCap sin tocar el frente; después se aplica el tope del frente.
  // Correr 1/C corre TODAS las disparidades lo mismo (d(z) = bk·(1/C − 1/z) es lineal en 1/C),
  // así que conserva d(zMed) − d(zLej) = bk·(invLej − invMed): si la mediana estaba delante,
  // sigue delante.
  if (bk * (invC - invLej) > dFondoCap) invC = invLej + dFondoCap / bk;
  if (s > SALIDA_VIDRIO) {
    const dFrenteCap = Math.min(topeFrenteMm(vistaFisica) / vistaFisica.anchoVistaMm, D_FRENTE_MAX_FRAC);
    const dFrente = bk * (invC - invCerc);
    if (-dFrente > dFrenteCap) {
      // Tope de confort en el frente (paralaje en mm y fracción de encuadre): se escala SOLO bk
      // con 1/C FIJO. Así d(zCercano) = −dFrenteCap exacto (nunca supera el tope), d(zMed) =
      // d(zMed)·escala (misma mediana, más cerca del vidrio, SIEMPRE con su signo original: si
      // era < 0 sigue < 0) y d(zLejano) = d(zLejano)·escala ≤ dFondoCap. La escala tiende a 1 al
      // acercarse −dFrente al tope: 100 % continuo al entrar y salir del tope, sin ningún salto.
      bk = bk * (dFrenteCap / (-dFrente));
    }
  }

  const base = bk / k;
  const convergencia = 1 / invC;
  return {
    base,
    convergencia,
    k,
    dFrente: bk * (invC - invCerc),
    dMediana: bk * (invC - invMed),
    dFondo: bk * (invC - invLej),
  };
}

/** Extensión horizontal máxima (fracción del ancho de UNA vista, desde el centro) que alcanza
 *  un punto de disparidad negativa en el ojo más desplazado: |x|/(2·z·tanH) + |d|/2.
 *  Si supera 0,5 hay violación de ventana (el punto con d < 0 toca el borde lateral). */
export function bordeConParalaje(x: number, z: number, d: number, tanH: number): number {
  if (!(z > 0) || !(tanH > 0) || !(d < 0)) return 0;
  return Math.abs(x) / (2 * z * tanH) + (-d) / 2;
}

/** Factor de encuadre (achique sin tocar la cámara del usuario) y ancho de la ventana flotante.
 *  El factor nunca supera FACTOR_ENCUADRE_MAX (1,45); si aun así queda borde violado, se
 *  devuelve el ancho de la franja opaca del color de fondo en el borde del ojo correspondiente. */
export function factorEncuadreBorde(maxBorde: number): { factor: number; ventanaFlotante: number } {
  const b = Number.isFinite(maxBorde) && maxBorde > 0 ? maxBorde : 0;
  const factor = Math.min(FACTOR_ENCUADRE_MAX, Math.max(1, b / 0.5));
  const bordeRestante = b / factor;
  const ventanaFlotante = bordeRestante > 0.5 ? Math.min(FRANJA_VENTANA_MAX, bordeRestante - 0.5) : 0;
  return { factor, ventanaFlotante };
}

/**
 * Convierte ángulo en radianes a grados.
 */
function radAGrados(rad: number): number {
  return rad * (180 / Math.PI);
}

/**
 * 1. fovVerticalGrados(lente_mm, sensor_mm, aspecto) → 2·atan(tanH/aspecto) en grados.
 */
/** La primera vez el objeto se muestra a 1/3 del tamaño del encuadre de Blender (cámara 3× más lejos). */
export const FACTOR_VISTA_INICIAL = 3;
/** Se puede acercar hasta el encuadre de Blender y un poco más (75 % de esa distancia). */
export const FACTOR_DISTANCIA_MINIMA = 0.75;

export function distanciaVistaInicial(distanciaBlender: number): number {
  return distanciaBlender * FACTOR_VISTA_INICIAL;
}

export function distanciaMinimaOrbita(distanciaBlender: number): number {
  return distanciaBlender * FACTOR_DISTANCIA_MINIMA;
}

/** Zoom libre: la órbita deja acercarse hasta el 1 % de la diagonal; el límite real lo pone la superficie (distanciaSuperficie). */
export function distanciaMinimaLibre(diagonal: number): number {
  return diagonal * 0.01;
}

/**
 * Distancia desde el centro de giro hasta la superficie del objeto en la dirección de la cámara:
 * el mayor avance (p·dir) entre los puntos que caen dentro de un cilindro de radio `tolerancia` alrededor de ese eje.
 * 0 si ningún punto cae en el cilindro. Sirve para no meter la cámara dentro del objeto al acercarse.
 */
export function distanciaSuperficie(
  puntos: Float32Array, centro: [number, number, number], dir: [number, number, number], tolerancia: number,
): number {
  let s = 0; const t2 = tolerancia * tolerancia;
  for (let i = 0; i + 2 < puntos.length; i += 3) {
    const x = puntos[i] - centro[0], y = puntos[i + 1] - centro[1], z = puntos[i + 2] - centro[2];
    const a = x * dir[0] + y * dir[1] + z * dir[2];
    if (a <= s) continue;
    const perp2 = x * x + y * y + z * z - a * a;
    if (perp2 <= t2) s = a;
  }
  return s;
}

export function fovVerticalGrados(lente_mm: number, sensor_mm: number, aspecto: number): number {
  const tanH = sensor_mm / 2 / lente_mm;
  const fovRad = 2 * Math.atan(tanH / aspecto);
  return radAGrados(fovRad);
}

/**
 * 1b. tanHAjustado(tanHBlender, aspectoBlender, aspectoVentana)
 * Encuadre «contain»: el objeto del render de Blender entra entero en cualquier proporción.
 * Si la ventana es más ancha que el render, se conserva el FOV vertical de Blender y se abre el horizontal.
 * Si es más angosta, se conserva el FOV horizontal (el tanH del catálogo).
 */
export function tanHAjustado(tanHBlender: number, aspectoBlender: number, aspectoVentana: number): number {
  if (aspectoVentana > aspectoBlender && aspectoBlender > 0) {
    return tanHBlender * (aspectoVentana / aspectoBlender);
  }
  return tanHBlender;
}

/** FOV vertical en grados a partir de un tanH (el del catálogo o el ajustado) y el aspecto de la vista. */
export function fovVerticalDesdeTanH(tanH: number, aspecto: number): number {
  return radAGrados(2 * Math.atan(tanH / aspecto));
}

/**
 * 3. parametrosEstereo(zCercano, zLejano, tanH, reglas) → { base, convergencia, k }
 * convergencia = zCercano·(1 − margenVentana)
 * k = 1/(2·tanH)
 * base = disparidadMax / (k·(1/convergencia − 1/zLejano))
 * Si zLejano < convergencia·1,05 (objeto casi plano), se usa convergencia·1,05 para acotar la base
 */
export function parametrosEstereo(
  zCercano: number,
  zLejano: number,
  tanH: number,
  reglas: ReglasEstereo
): { base: number; convergencia: number; k: number } {
  const convergencia = zCercano * (1 - reglas.margenVentana);
  const k = 1 / (2 * tanH);

  let zLejanoAjustado = zLejano;
  // Objeto casi plano frente a la cámara: sin un mínimo de profundidad la base crecería sin límite.
  // Se toma al menos un 5 % de profundidad detrás de la convergencia.
  if (zLejanoAjustado < convergencia * 1.05) {
    zLejanoAjustado = convergencia * 1.05;
  }

  const base = reglas.disparidadMax / (k * (1 / convergencia - 1 / zLejanoAjustado));

  return { base, convergencia, k };
}

/**
 * 4. disparidad(z, base, convergencia, tanH) → fracción del ancho.
 * d(z) = b·k·(1/C − 1/z) con k = 1/(2·tanH)
 */
export function disparidad(z: number, base: number, convergencia: number, tanH: number): number {
  const k = 1 / (2 * tanH);
  return base * k * (1 / convergencia - 1 / z);
}

/**
 * 5. rangoProfundidad(posiciones, camPos, adelante, zMinimo) → { zCercano, zLejano }
 * Mínimo y máximo de (p − camPos)·adelante sobre todos los puntos, con zCercano ≥ zMinimo.
 */
export function rangoProfundidad(
  posiciones: Float32Array,
  camPos: [number, number, number],
  adelante: [number, number, number],
  zMinimo: number
): { zCercano: number; zLejano: number } {
  let zCercano = Infinity;
  let zLejano = -Infinity;

  for (let i = 0; i < posiciones.length; i += 3) {
    const px = posiciones[i] - camPos[0];
    const py = posiciones[i + 1] - camPos[1];
    const pz = posiciones[i + 2] - camPos[2];
    const prof = px * adelante[0] + py * adelante[1] + pz * adelante[2];

    if (prof < zCercano) zCercano = prof;
    if (prof > zLejano) zLejano = prof;
  }

  if (zCercano < zMinimo) zCercano = zMinimo;

  return { zCercano, zLejano };
}

/**
 * Rango de profundidad solo de los puntos que caen en el cuadro (con un margen). Al acercarse, los puntos al costado
 * o detrás de la cámara no se ven ni dan disparidad: contarlos achicaría la base de más. Sin puntos visibles,
 * devuelve el rango completo.
 */
export function rangoVisible(
  posiciones: Float32Array, camPos: [number, number, number], adelante: [number, number, number],
  derecha: [number, number, number], arriba: [number, number, number], tanH: number, tanV: number, zMinimo: number, margen = 1.15,
): { zCercano: number; zLejano: number } {
  let zc = Infinity, zl = -Infinity;
  const th = tanH * margen, tv = tanV * margen;
  for (let i = 0; i + 2 < posiciones.length; i += 3) {
    const x = posiciones[i] - camPos[0], y = posiciones[i + 1] - camPos[1], z = posiciones[i + 2] - camPos[2];
    const prof = x * adelante[0] + y * adelante[1] + z * adelante[2];
    if (prof <= 0) continue;
    const lx = x * derecha[0] + y * derecha[1] + z * derecha[2];
    const ly = x * arriba[0] + y * arriba[1] + z * arriba[2];
    if (Math.abs(lx) > prof * th || Math.abs(ly) > prof * tv) continue;
    if (prof < zc) zc = prof; if (prof > zl) zl = prof;
  }
  if (!Number.isFinite(zc)) return rangoProfundidad(posiciones, camPos, adelante, zMinimo);
  const zCercano = Math.max(zc, zMinimo);
  return { zCercano, zLejano: Math.max(zl, zCercano) };
}

/**
 * 6. Frustum para makePerspective (valores en el plano cercano).
 */
export interface Frustum {
  izquierda: number;
  derecha: number;
  arriba: number;
  abajo: number;
  cerca: number;
  lejos: number;
}

/**
 * frustumOjo(ojo: -1 | 0 | 1, base, convergencia, tanH, aspecto, cerca, lejos)
 * ojo: -1 = izquierdo, 0 = centro (mono), 1 = derecho
 * izquierda = −cerca·tanH − ojo·(base/2)·cerca/convergencia
 * derecha = cerca·tanH − ojo·(base/2)·cerca/convergencia
 * (el ojo izquierdo, en −b/2, corre su ventana hacia +x: como shift_x = +sh en Blender)
 * arriba = cerca·tanH/aspecto
 * abajo = −arriba
 */
export function frustumOjo(
  ojo: -1 | 0 | 1,
  base: number,
  convergencia: number,
  tanH: number,
  aspecto: number,
  cerca: number,
  lejos: number
): Frustum {
  const offsetX = -ojo * (base / 2) * (cerca / convergencia);
  const izquierda = -cerca * tanH + offsetX;
  const derecha = cerca * tanH + offsetX;
  const arriba = (cerca * tanH) / aspecto;
  const abajo = -arriba;

  return { izquierda, derecha, arriba, abajo, cerca, lejos };
}

/**
 * 7. subFrustum(f, anchoTotal, altoTotal, x, y, ancho, alto)
 * Recorte de mosaico (como setViewOffset). Región [x, x+ancho) × [y, y+alto), origen arriba-izquierda.
 * Interpolar linealmente izquierda→derecha por x y arriba→abajo por y.
 */
export function subFrustum(
  f: Frustum,
  anchoTotal: number,
  altoTotal: number,
  x: number,
  y: number,
  ancho: number,
  alto: number
): Frustum {
  const leftRatio = x / anchoTotal;
  const rightRatio = (x + ancho) / anchoTotal;
  const topRatio = y / altoTotal;
  const bottomRatio = (y + alto) / altoTotal;

  const anchoFrustum = f.derecha - f.izquierda;
  const altoFrustum = f.arriba - f.abajo;

  const izquierda = f.izquierda + leftRatio * anchoFrustum;
  const derecha = f.izquierda + rightRatio * anchoFrustum;
  const arriba = f.arriba - topRatio * altoFrustum; // y crece hacia abajo
  const abajo = f.arriba - bottomRatio * altoFrustum;

  return { izquierda, derecha, arriba, abajo, cerca: f.cerca, lejos: f.lejos };
}

/**
 * 8. mosaicos(anchoTotal, altoTotal, maxLado) → lista de {x, y, ancho, alto}
 * Cubre la imagen sin solaparse.
 */
export function mosaicos(
  anchoTotal: number,
  altoTotal: number,
  maxLado: number
): Array<{ x: number; y: number; ancho: number; alto: number }> {
  const resultado: Array<{ x: number; y: number; ancho: number; alto: number }> = [];

  for (let y = 0; y < altoTotal; y += maxLado) {
    const alto = Math.min(maxLado, altoTotal - y);
    for (let x = 0; x < anchoTotal; x += maxLado) {
      const ancho = Math.min(maxLado, anchoTotal - x);
      resultado.push({ x, y, ancho, alto });
    }
  }

  return resultado;
}

/**
 * 9. matrizProyeccion(f: Frustum): number[16]
 * Matriz column-major (WebGL) equivalente a THREE.Matrix4.makePerspective.
 * [ 2*near/(r-l), 0, (r+l)/(r-l), 0,
 *   0, 2*near/(t-b), (t+b)/(t-b), 0,
 *   0, 0, -(f+n)/(f-n), -2*f*n/(f-n),
 *   0, 0, -1, 0 ]
 */
export function matrizProyeccion(f: Frustum): number[] {
  const { izquierda, derecha, arriba, abajo, cerca, lejos } = f;

  const rl = derecha - izquierda;
  const tb = arriba - abajo;
  const fn = lejos - cerca;

  const m00 = (2 * cerca) / rl;
  const m11 = (2 * cerca) / tb;
  const m02 = (derecha + izquierda) / rl;
  const m12 = (arriba + abajo) / tb;
  const m22 = -(lejos + cerca) / fn;
  const m23 = (-2 * lejos * cerca) / fn;

  return [
    m00, 0, 0, 0,
    0, m11, 0, 0,
    m02, m12, m22, -1,
    0, 0, m23, 0,
  ];
}
/** Cámara de catálogo calculada en el visor para una pieza que se carga en vivo desde su fuente (no hay render de Blender):
 *  mismas fórmulas que herramientas/camara_catalogo.mjs (lente 85 mm, sensor 36 mm, cámaras paralelas off-axis). Marco glTF, Y arriba. */
export interface CamaraCalculada {
  motor: string; metodo: string; lente_mm: number; sensor_mm: number; ajuste_sensor: string; fov_horizontal_grados: number;
  resolucion_por_vista_px: [number, number]; disparidad_max_fraccion_ancho: number; margen_ventana: number;
  base: number; convergencia: number; distancia: number; z_cercano: number; z_lejano: number; shift_x: number; disparidad_teorica_pct: number;
  clip_start: number; clip_end: number; marco: string;
  centro: { posicion: [number, number, number]; adelante: [number, number, number]; arriba: [number, number, number] };
  ojo_izquierdo: [number, number, number]; ojo_derecho: [number, number, number];
}
export interface VistaCalculada { azimut_grados: number; elevacion_grados: number; distancia_camara: number; llenado: number }

export function camaraDesdePuntos(puntos: Float32Array, azimut = 20, elevacion = 15, llenado = 0.7, miraFrac = 0.5, reglas: ReglasEstereo = REGLAS_BLENDER): { camara: CamaraCalculada; vista: VistaCalculada } {
  const LENTE = 85, SENSOR = 36, RES: [number, number] = [1400, 1000];
  const tanH = SENSOR / 2 / LENTE, tanV = (tanH * RES[1]) / RES[0];
  if (puntos.length < 3) throw new Error('camaraDesdePuntos: la pieza no tiene vértices');
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < puntos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], puntos[i + k]); mx[k] = Math.max(mx[k], puntos[i + k]); }
  const tam = mx.map((m, k) => m - mn[k]); const diag = Math.hypot(tam[0], tam[1], tam[2]);
  if (!(diag > 0)) throw new Error('camaraDesdePuntos: la pieza tiene tamaño cero');
  const mira: [number, number, number] = [(mn[0] + mx[0]) / 2, mn[1] + miraFrac * tam[1], (mn[2] + mx[2]) / 2];
  const rad = (g: number) => (g * Math.PI) / 180;
  const d: [number, number, number] = [Math.sin(rad(azimut)) * Math.cos(rad(elevacion)), Math.sin(rad(elevacion)), Math.cos(rad(azimut)) * Math.cos(rad(elevacion))];
  const fwd: [number, number, number] = [-d[0], -d[1], -d[2]];
  const cruz = (a: number[], b: number[]): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const rc = cruz(fwd, [0, 1, 0]); const lr = Math.hypot(rc[0], rc[1], rc[2]);
  const right: [number, number, number] = lr > 1e-9 ? [rc[0] / lr, rc[1] / lr, rc[2] / lr] : [1, 0, 0];
  const up = cruz(right, fwd);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const medir = (D: number) => {
    const cam: [number, number, number] = [mira[0] + d[0] * D, mira[1] + d[1] * D, mira[2] + d[2] * D];
    let tx = 0, ty = 0, zc = Infinity, zl = -Infinity;
    for (let i = 0; i < puntos.length; i += 3) {
      const rel = [puntos[i] - cam[0], puntos[i + 1] - cam[1], puntos[i + 2] - cam[2]];
      const z = dot(rel, fwd); if (z <= 0) return { llena: Infinity, zc, zl, cam };
      tx = Math.max(tx, Math.abs(dot(rel, right)) / z); ty = Math.max(ty, Math.abs(dot(rel, up)) / z);
      zc = Math.min(zc, z); zl = Math.max(zl, z);
    }
    return { llena: Math.max(tx / tanH, ty / tanV), zc, zl, cam };
  };
  let lo = diag * 0.2, hi = diag * 60;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (medir(m).llena > llenado) lo = m; else hi = m; }
  const D = hi; const r = medir(D);
  const { base, convergencia } = parametrosEstereo(r.zc, r.zl, tanH, reglas);
  const shift = base / 2 / convergencia / (2 * tanH);
  const sumar = (a: number[], b: number[], s: number): [number, number, number] => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const camara: CamaraCalculada = {
    motor: 'calculada en el visor al cargar la pieza desde su fuente (sin render de Blender)', metodo: 'cámaras paralelas off-axis (shift de lente), sin toe-in',
    lente_mm: LENTE, sensor_mm: SENSOR, ajuste_sensor: 'HORIZONTAL', fov_horizontal_grados: (2 * Math.atan(tanH) * 180) / Math.PI,
    resolucion_por_vista_px: RES, disparidad_max_fraccion_ancho: reglas.disparidadMax, margen_ventana: reglas.margenVentana,
    base, convergencia, distancia: D, z_cercano: r.zc, z_lejano: r.zl, shift_x: shift, disparidad_teorica_pct: reglas.disparidadMax * 100,
    clip_start: r.zc * 0.5, clip_end: r.zl + diag * 4, marco: 'glTF (Y arriba); frente de la pieza = +Z',
    centro: { posicion: r.cam, adelante: fwd, arriba: up },
    ojo_izquierdo: sumar(r.cam, right, -base / 2), ojo_derecho: sumar(r.cam, right, base / 2),
  };
  return { camara, vista: { azimut_grados: azimut, elevacion_grados: elevacion, distancia_camara: D, llenado } };
}

/**
 * 10. Ajustes de los objetos 3D sobre la cámara estéreo que calcula el motor (parametrosEstereo).
 * Dos factores de exhibición, con valores neutros que reproducen el comportamiento actual exacto:
 * - relieve: factor sobre la base (separación ocular). 1 = sin cambio; el tope 1,5 es 1,5× el
 *   relieve base = 3,6 % de disparidad máxima (0,024 · 1,5).
 * - ventana: cuánto adelanta la ventana estereoscópica (el plano de convergencia) hacia el objeto,
 *   para que una parte del objeto sobresalga delante de la ventana. 0 = sin cambio (convergenciaAuto);
 *   1 = el plano llega hasta zCercano + FRACCION_SOBRESALIR_MAX·(zLejano − zCercano), o sea hasta un
 *   70 % de la profundidad del objeto sobresaliendo delante de la ventana. Se interpola en 1/C y no
 *   en C porque d(z) = base·k·(1/C − 1/z) es lineal en 1/C: así el corrimiento de disparidad de cada
 *   punto es lineal con el deslizador.
 * El relieve total del objeto es invariante al mover la ventana: disparidad(zLejano) −
 * disparidad(zCercano) = base·k·(1/zCercano − 1/zLejano), sin término en C (el «1/C» se cancela en
 * la resta). Con la base fija —base = baseAuto·relieve, que no depende de la ventana—, el relieve
 * no cambia: la ventana solo corre el conjunto de disparidades hacia adelante, sin estirarlo.
 */
export const RELIEVE_MIN = 0;
export const RELIEVE_MAX = 1.5;
export const VENTANA_MIN = 0;
export const VENTANA_MAX = 1;
/** Fracción de la profundidad del objeto (zLejano − zCercano) que la ventana puede dejar delante. */
export const FRACCION_SOBRESALIR_MAX = 0.7;

/** Ajustes de un objeto 3D: ventana (adelanto del plano de convergencia), relieve (factor de la base)
 *  y salida (control «Salir de la pantalla», 0 = detrás / sin cambio, 1 = tope de confort). */
export interface AjustesObjeto3D {
  ventana: number;
  relieve: number;
  salida: number;
}

/** Acota los ajustes al rango válido: ventana en [0, 1], relieve en [0, 1,5] y salida en [0, 1];
 *  usa 0, 1 y 0 (los neutros) si falta un valor, si no es finito o si no hay objeto. Los valores
 *  dentro del rango vuelven idénticos. Con salida > 0 manda salida sobre ventana/relieve. */
export function limitarAjustesObjeto(a: Partial<AjustesObjeto3D>): AjustesObjeto3D {
  const ventana = a && typeof a.ventana === 'number' && Number.isFinite(a.ventana) ? a.ventana : 0;
  const relieve = a && typeof a.relieve === 'number' && Number.isFinite(a.relieve) ? a.relieve : 1;
  const salida = a && typeof a.salida === 'number' && Number.isFinite(a.salida) ? a.salida : 0;
  return {
    ventana: Math.max(VENTANA_MIN, Math.min(VENTANA_MAX, ventana)),
    relieve: Math.max(RELIEVE_MIN, Math.min(RELIEVE_MAX, relieve)),
    salida: limitarSalida(salida),
  };
}

/** Factores de exhibición para un objeto 3D: multiplican la base y la convergencia que calcula el
 *  motor (parametrosEstereo). Con ventana 0 y relieve 1 devuelve exactamente { separacion: 1,
 *  convergencia: 1 }, es decir el resultado 100 % idéntico al actual. La separación es el relieve
 *  acotado a [RELIEVE_MIN, RELIEVE_MAX]; con ventana > 0 ubica el plano de convergencia C dentro
 *  de [convergenciaAuto, zMaxVentana] interpolando linealmente en 1/C, y devuelve el factor
 *  C / convergenciaAuto para que el motor lo multiplique por su convergencia. */
export function factoresAjusteEstereo(
  zCercano: number,
  zLejano: number,
  convergenciaAuto: number,
  ajustes: AjustesObjeto3D,
): { separacion: number; convergencia: number } {
  const ajustesSanos = limitarAjustesObjeto(ajustes);
  const separacion = ajustesSanos.relieve;
  if (ajustesSanos.ventana <= 0) return { separacion, convergencia: 1 };
  const zMaxVentana = Math.max(convergenciaAuto, zCercano + FRACCION_SOBRESALIR_MAX * Math.max(0, zLejano - zCercano));
  const t = ajustesSanos.ventana;
  const invC = (1 - t) * (1 / convergenciaAuto) + t * (1 / zMaxVentana);
  const convergenciaVentana = 1 / invC;
  return { separacion, convergencia: convergenciaVentana / convergenciaAuto };
}
