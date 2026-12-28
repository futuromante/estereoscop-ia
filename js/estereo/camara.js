// Transpilado sin cambios de lógica desde visor-estereo/visor/src/camara.ts (F1, 6/12/2026).
// camara.ts — Funciones puras para cálculo de cámara estereoscópica (tipo Blender)
// Sin dependencias del DOM; corre en Node con Vitest.
// Convenciones: sensor horizontal sensor_mm (36), lente_mm (85).
// tanH = sensor_mm/2/lente_mm. Aspecto a = ancho/alto. tanV = tanH/a.
// Disparidad d = (x_der − x_izq) / ancho (fracción; positiva = detrás de la ventana).
// Cámaras paralelas off-axis: ojo izq en −derecha·b/2, ojo der +derecha·b/2, misma orientación.
// Con convergencia C y profundidad z: d(z) = b·k·(1/C − 1/z) con k = 1/(2·tanH).

                                
                                 
                                 
 

export const REGLAS_BLENDER                = {
  disparidadMax: 0.024,
  margenVentana: 0.004,
};

/**
 * Convierte ángulo en radianes a grados.
 */
function radAGrados(rad        )         {
  return rad * (180 / Math.PI);
}

/**
 * 1. fovVerticalGrados(lente_mm, sensor_mm, aspecto) → 2·atan(tanH/aspecto) en grados.
 */
/** La primera vez el objeto se muestra a 1/3 del tamaño del encuadre de Blender (cámara 3× más lejos). */
export const FACTOR_VISTA_INICIAL = 3;
/** Se puede acercar hasta el encuadre de Blender y un poco más (75 % de esa distancia). */
export const FACTOR_DISTANCIA_MINIMA = 0.75;

export function distanciaVistaInicial(distanciaBlender        )         {
  return distanciaBlender * FACTOR_VISTA_INICIAL;
}

export function distanciaMinimaOrbita(distanciaBlender        )         {
  return distanciaBlender * FACTOR_DISTANCIA_MINIMA;
}

/** Zoom libre: la órbita deja acercarse hasta el 1 % de la diagonal; el límite real lo pone la superficie (distanciaSuperficie). */
export function distanciaMinimaLibre(diagonal        )         {
  return diagonal * 0.01;
}

/**
 * Distancia desde el centro de giro hasta la superficie del objeto en la dirección de la cámara:
 * el mayor avance (p·dir) entre los puntos que caen dentro de un cilindro de radio `tolerancia` alrededor de ese eje.
 * 0 si ningún punto cae en el cilindro. Sirve para no meter la cámara dentro del objeto al acercarse.
 */
export function distanciaSuperficie(
  puntos              , centro                          , dir                          , tolerancia        ,
)         {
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

export function fovVerticalGrados(lente_mm        , sensor_mm        , aspecto        )         {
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
export function tanHAjustado(tanHBlender        , aspectoBlender        , aspectoVentana        )         {
  if (aspectoVentana > aspectoBlender && aspectoBlender > 0) {
    return tanHBlender * (aspectoVentana / aspectoBlender);
  }
  return tanHBlender;
}

/** FOV vertical en grados a partir de un tanH (el del catálogo o el ajustado) y el aspecto de la vista. */
export function fovVerticalDesdeTanH(tanH        , aspecto        )         {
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
  zCercano        ,
  zLejano        ,
  tanH        ,
  reglas               
)                                                    {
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
export function disparidad(z        , base        , convergencia        , tanH        )         {
  const k = 1 / (2 * tanH);
  return base * k * (1 / convergencia - 1 / z);
}

/**
 * 5. rangoProfundidad(posiciones, camPos, adelante, zMinimo) → { zCercano, zLejano }
 * Mínimo y máximo de (p − camPos)·adelante sobre todos los puntos, con zCercano ≥ zMinimo.
 */
export function rangoProfundidad(
  posiciones              ,
  camPos                          ,
  adelante                          ,
  zMinimo        
)                                        {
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
  posiciones              , camPos                          , adelante                          ,
  derecha                          , arriba                          , tanH        , tanV        , zMinimo        , margen = 1.15,
)                                        {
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
  ojo            ,
  base        ,
  convergencia        ,
  tanH        ,
  aspecto        ,
  cerca        ,
  lejos        
)          {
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
  f         ,
  anchoTotal        ,
  altoTotal        ,
  x        ,
  y        ,
  ancho        ,
  alto        
)          {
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
  anchoTotal        ,
  altoTotal        ,
  maxLado        
)                                                               {
  const resultado                                                               = [];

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
export function matrizProyeccion(f         )           {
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
                                  
                                                                                                                           
                                                                                                           
                                                                                                                                              
                                                      
                                                                                                                       
                                                                                 
 
                                                                                                                              

export function camaraDesdePuntos(puntos              , azimut = 20, elevacion = 15, llenado = 0.7, miraFrac = 0.5, reglas                = REGLAS_BLENDER)                                                     {
  const LENTE = 85, SENSOR = 36, RES                   = [1400, 1000];
  const tanH = SENSOR / 2 / LENTE, tanV = (tanH * RES[1]) / RES[0];
  if (puntos.length < 3) throw new Error('camaraDesdePuntos: la pieza no tiene vértices');
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < puntos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], puntos[i + k]); mx[k] = Math.max(mx[k], puntos[i + k]); }
  const tam = mx.map((m, k) => m - mn[k]); const diag = Math.hypot(tam[0], tam[1], tam[2]);
  if (!(diag > 0)) throw new Error('camaraDesdePuntos: la pieza tiene tamaño cero');
  const mira                           = [(mn[0] + mx[0]) / 2, mn[1] + miraFrac * tam[1], (mn[2] + mx[2]) / 2];
  const rad = (g        ) => (g * Math.PI) / 180;
  const d                           = [Math.sin(rad(azimut)) * Math.cos(rad(elevacion)), Math.sin(rad(elevacion)), Math.cos(rad(azimut)) * Math.cos(rad(elevacion))];
  const fwd                           = [-d[0], -d[1], -d[2]];
  const cruz = (a          , b          )                           => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const rc = cruz(fwd, [0, 1, 0]); const lr = Math.hypot(rc[0], rc[1], rc[2]);
  const right                           = lr > 1e-9 ? [rc[0] / lr, rc[1] / lr, rc[2] / lr] : [1, 0, 0];
  const up = cruz(right, fwd);
  const dot = (a          , b          ) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const medir = (D        ) => {
    const cam                           = [mira[0] + d[0] * D, mira[1] + d[1] * D, mira[2] + d[2] * D];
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
  const sumar = (a          , b          , s        )                           => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const camara                  = {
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

/** Ajustes de un objeto 3D: ventana (adelanto del plano de convergencia) y relieve (factor de base). */
                
                

/** Acota los ajustes al rango válido: ventana en [0, 1] y relieve en [0, 1,5]; usa 0 y 1 (los
 *  neutros) si falta un valor, si no es finito o si no hay objeto. Los valores dentro del rango
 *  vuelven idénticos. */
export function limitarAjustesObjeto(a                            )                    {
  const ventana = a && typeof a.ventana === 'number' && Number.isFinite(a.ventana) ? a.ventana : 0;
  const relieve = a && typeof a.relieve === 'number' && Number.isFinite(a.relieve) ? a.relieve : 1;
  return {
    ventana: Math.max(VENTANA_MIN, Math.min(VENTANA_MAX, ventana)),
    relieve: Math.max(RELIEVE_MIN, Math.min(RELIEVE_MAX, relieve)),
  };
}

/** Factores de exhibición para un objeto 3D: multiplican la base y la convergencia que calcula el
 *  motor (parametrosEstereo). Con ventana 0 y relieve 1 devuelve exactamente { separacion: 1,
 *  convergencia: 1 }, es decir el resultado 100 % idéntico al actual. La separación es el relieve
 *  acotado a [RELIEVE_MIN, RELIEVE_MAX]; con ventana > 0 ubica el plano de convergencia C dentro
 *  de [convergenciaAuto, zMaxVentana] interpolando linealmente en 1/C, y devuelve el factor
 *  C / convergenciaAuto para que el motor lo multiplique por su convergencia. */
export function factoresAjusteEstereo(
  zCercano        ,
  zLejano        ,
  convergenciaAuto        ,
  ajustes                 
)                                       {
  const ajustesSanos = limitarAjustesObjeto(ajustes);
  const separacion = ajustesSanos.relieve;
  if (ajustesSanos.ventana <= 0) return { separacion, convergencia: 1 };
  const zMaxVentana = Math.max(convergenciaAuto, zCercano + FRACCION_SOBRESALIR_MAX * Math.max(0, zLejano - zCercano));
  const t = ajustesSanos.ventana;
  const invC = (1 - t) * (1 / convergenciaAuto) + t * (1 / zMaxVentana);
  const convergenciaVentana = 1 / invC;
  return { separacion, convergencia: convergenciaVentana / convergenciaAuto };
}
