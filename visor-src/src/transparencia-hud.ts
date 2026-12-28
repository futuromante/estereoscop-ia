// transparencia-hud.ts — Tanda 4 de la fase C: transparencia de los botones y paneles del HUD
// cuando el objeto 3D o la foto estéreo queda debajo de ellos. Módulo puro (sin DOM ni three):
// recibe los rectángulos de los elementos del HUD y la cobertura por ojo (los puntos proyectados
// del objeto o el rectángulo de la foto) y devuelve un único mapa id → opacidad. El mapa es uno
// solo para los dos ojos a propósito: si cada ojo atenuara sus propios elementos, el HUD se dibujaría
// con opacidades distintas en cada mitad y la fusión estéreo se rompería (parpadeo o doble imagen).

export const OPACIDAD_COMPLETA = 1;
/** Opacidad de un botón o panel cubierto por el contenido (fase C, tanda 4). 0,65: sigue legible
 *  de un vistazo (los paneles conservan casi todo su contraste) y la atenuación queda como un
 *  aviso sutil de que el contenido pasa por debajo; con hover o toque vuelve a 1. */
export const OPACIDAD_ATENUADA = 0.65;

export type Punto2D = { x: number; y: number };
export type Rect2D = { x: number; y: number; w: number; h: number };
/** Un elemento atenuable del HUD: cada botón (por su acción) o panel abierto (por su id). */
export type ElementoHudRect = { id: string; rect: Rect2D };

/** Cobertura de lo que se dibuja detrás del HUD, por ojo: los puntos proyectados del objeto 3D
 *  (tipo 'puntos') o el rectángulo de la foto estéreo en cada ojo, null si no hay (tipo 'rectangulos'). */
export type CoberturaHud =
  | { tipo: 'puntos'; puntosPorOjo: readonly (readonly Punto2D[])[] }
  | { tipo: 'rectangulos'; rectsPorOjo: readonly (Rect2D | null)[] };

/** ¿El punto cae dentro del rectángulo? Bordes incluidos (como la prueba de toque del HUD). */
export function puntoEnRect(p: Punto2D, r: Rect2D): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** ¿Se superponen con área positiva? El borde tocado exacto no cuenta (no tapa nada visible). */
export function rectsSeSuperponen(a: Rect2D, b: Rect2D): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Rectángulo mínimo que envuelve las esquinas (ya en coordenadas de vista, y con y hacia abajo),
 *  recortado a la vista [0, anchoVista] × [0, altoVista]. Devuelve null si no hay esquinas o si el
 *  recorte queda con ancho o alto ≤ 0: una caja totalmente afuera de la vista no cubre nada. */
export function proyectarCajaARect2D(esquinas: readonly Punto2D[], anchoVista: number, altoVista: number): Rect2D | null {
  if (esquinas.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const e of esquinas) {
    const x = Math.min(anchoVista, Math.max(0, e.x));
    const y = Math.min(altoVista, Math.max(0, e.y));
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const w = maxX - minX, h = maxY - minY;
  if (w <= 0 || h <= 0) return null;
  return { x: minX, y: minY, w, h };
}

/** ¿La cobertura toca el rectángulo en alguno de los ojos? Con puntos basta que uno caiga adentro;
 *  con rectángulos (fotos) basta una superposición de área positiva con un rect no nulo. */
function cubierto(cobertura: CoberturaHud, rect: Rect2D): boolean {
  if (cobertura.tipo === 'puntos') return cobertura.puntosPorOjo.some((puntos) => puntos.some((p) => puntoEnRect(p, rect)));
  return cobertura.rectsPorOjo.some((r) => r !== null && rectsSeSuperponen(r, rect));
}

export interface OpcionesOpacidadHud {
  /** En mono no hace falta atenuar: no hay fusión estéreo que proteger y el HUD se lee mejor opaco. */
  esMono: boolean;
  /** Ids de botones o paneles con el puntero encima o con un toque reciente: vuelven a opacidad 1. */
  activosIds?: ReadonlySet<string>;
  /** Opacidad para los elementos cubiertos (por omisión OPACIDAD_ATENUADA). */
  opacidadAtenuada?: number;
}

/** Mapa único id → opacidad para todos los elementos, compartido por los dos ojos (mismo valor en
 *  ambos por construcción). Orden de decisión por elemento: activo (hover/toque) → 1; en mono → 1;
 *  cubierto en algún ojo → opacidad atenuada; el resto → 1. Los elementos atenuados siguen siendo
 *  100 % clicables: la opacidad solo cambia el dibujo, nunca el toque. */
export function calcularOpacidadesHud(
  elementos: readonly ElementoHudRect[],
  cobertura: CoberturaHud,
  opciones: OpcionesOpacidadHud,
): Record<string, number> {
  const atenuada = opciones.opacidadAtenuada ?? OPACIDAD_ATENUADA;
  const out: Record<string, number> = {};
  for (const el of elementos) {
    out[el.id] = opciones.esMono || opciones.activosIds?.has(el.id) || !cubierto(cobertura, el.rect)
      ? OPACIDAD_COMPLETA
      : atenuada;
  }
  return out;
}
