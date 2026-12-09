// Transpilado sin cambios de lógica desde visor-estereo/visor/src/anaglifo.ts (F1, 6/12/2026).
// anaglifo.ts — Matrices y funciones para anaglifos (Dubois)
// Sin dependencias del DOM; corre en Node con Vitest.
// Matrices por FILAS (fila = canal de salida R, G, B; columnas = r, g, b de entrada), aplicadas en RGB LINEAL.

/** Matrices Dubois para rojo-cian (izquierda, derecha) */
export const DUBOIS_ROJO_CIAN = {
  izquierda: [
    [0.456100, 0.500484, 0.176381],
    [-0.0400822, -0.0378246, -0.0157589],
    [-0.0152161, -0.0205971, -0.00546856],
  ],
  derecha: [
    [-0.0434706, -0.0879388, -0.00155529],
    [0.378476, 0.73364, -0.0184503],
    [-0.0721527, -0.112961, 1.2264],
  ],
};

/** Matrices Dubois para verde-magenta (izquierda, derecha) */
export const DUBOIS_VERDE_MAGENTA = {
  izquierda: [
    [-0.062, -0.158, -0.039],
    [0.284, 0.668, 0.143],
    [-0.015, -0.027, 0.021],
  ],
  derecha: [
    [0.529, 0.705, 0.024],
    [-0.016, -0.015, -0.065],
    [0.009, 0.075, 0.937],
  ],
};

/** Interfaz para un par de matrices (izquierda, derecha) */
                                   
                        
                      
 

/** Tabla de 256 entradas para sRGB → lineal (precálculo) */
const SRGB_A_LINEAL               = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    if (v <= 0.04045) {
      t[i] = v / 12.92;
    } else {
      t[i] = Math.pow((v + 0.055) / 1.055, 2.4);
    }
  }
  return t;
})();

/** Tabla fina lineal → sRGB 8 bits (4096 pasos: una tabla de 256 pasos lineales aplasta las sombras). */
const PASOS = 4096;
const LINEAL_A_SRGB8             = (() => {
  const t = new Uint8Array(PASOS + 1);
  for (let i = 0; i <= PASOS; i++) t[i] = Math.round(linealASrgb(i / PASOS) * 255);
  return t;
})();

/** srgbALineal(v) — fórmula sRGB exacta por tramos, v en 0..1. */
export function srgbALineal(v        )         {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** linealASrgb(v) — fórmula sRGB exacta por tramos, v en 0..1. */
export function linealASrgb(v        )         {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/**
 * clamp(x, 0, 1) inline para rendimiento.
 */
function clamp01(x        )         {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * 11. mezclarAnaglifo(izq, der, salida, matrices): RGBA 8 bits sRGB.
 * Por píxel: pasar a lineal, salida = clamp(Mi·izq + Md·der), volver a sRGB, alfa 255.
 * Usar tablas de 256 entradas para srgbALineal.
 */
export function mezclarAnaglifo(
  izq                   ,
  der                   ,
  salida                   ,
  matrices                                                                                                          
)       {
  const { izquierda: Mi, derecha: Md } = matrices;
  const len = izq.length;

  for (let i = 0; i < len; i += 4) {
    // Convertir sRGB 8-bit a lineal 0..1 usando tabla
    const rIzq = SRGB_A_LINEAL[izq[i]];
    const gIzq = SRGB_A_LINEAL[izq[i + 1]];
    const bIzq = SRGB_A_LINEAL[izq[i + 2]];

    const rDer = SRGB_A_LINEAL[der[i]];
    const gDer = SRGB_A_LINEAL[der[i + 1]];
    const bDer = SRGB_A_LINEAL[der[i + 2]];

    // Multiplicar matrices (fila = canal salida)
    const rLin = clamp01(
      Mi[0][0] * rIzq + Mi[0][1] * gIzq + Mi[0][2] * bIzq +
      Md[0][0] * rDer + Md[0][1] * gDer + Md[0][2] * bDer
    );
    const gLin = clamp01(
      Mi[1][0] * rIzq + Mi[1][1] * gIzq + Mi[1][2] * bIzq +
      Md[1][0] * rDer + Md[1][1] * gDer + Md[1][2] * bDer
    );
    const bLin = clamp01(
      Mi[2][0] * rIzq + Mi[2][1] * gIzq + Mi[2][2] * bIzq +
      Md[2][0] * rDer + Md[2][1] * gDer + Md[2][2] * bDer
    );

    // Volver a sRGB 8-bit usando tabla
    salida[i] = LINEAL_A_SRGB8[Math.round(rLin * PASOS)];
    salida[i + 1] = LINEAL_A_SRGB8[Math.round(gLin * PASOS)];
    salida[i + 2] = LINEAL_A_SRGB8[Math.round(bLin * PASOS)];
    salida[i + 3] = 255; // alfa siempre 255
  }
}

/**
 * 12. aColumnas(m: number[][]): number[] → 9 números column-major para THREE.Matrix3.fromArray.
 * Convierte matriz 3x3 por filas a column-major (columnas consecutivas).
 */
export function aColumnas(m            )           {
  return [
    m[0][0], m[1][0], m[2][0], // columna 0
    m[0][1], m[1][1], m[2][1], // columna 1
    m[0][2], m[1][2], m[2][2], // columna 2
  ];
}