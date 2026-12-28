// filtro-metadatos.ts — Compuerta por metadatos de categorías y dimensiones para las fotos
// estéreo de Wikimedia Commons. Se aplica a los resultados de deepcat:Stereo_cards (que arrastra
// mucho ruido: dorsos y reversos de tarjetas, postales, la colección Wallach entera, imágenes
// verticales) antes de armar los ResultadoNormalizado. Los anaglifos de deepcat:Anaglyphs no
// pasan por acá: esa categoría es limpia y el filtro la descartaría de más.

/** Categoría de la división Wallach de la NYPL (todo el acervo de fotos, no solo estéreo). */
export const CATEGORIA_WALLACH = 'NYPL The Miriam and Ira D. Wallach Division of Art, Prints and Photographs: Photography Collection';

/** Categoría de la colección Robert N. Dennis de vistas estereoscópicas. */
export const CATEGORIA_DENNIS = 'Robert N. Dennis collection of stereoscopic views';

/** Por qué se rechaza una tarjeta por sus metadatos. */
export type MotivoExclusionMetadatos = 'dorso' | 'reverso' | 'vertical' | 'wallach_sin_dennis' | 'postal';

/** Metadatos mínimos que necesita el filtro: categorías de la página y dimensiones del original. */
export interface MetadatosTarjeta {
  categorias: readonly string[];
  ancho?: number | null;
  alto?: number | null;
}

/** Opciones del filtro. */
export interface OpcionesFiltroMetadatos {
  /** Gancho de la compuerta de validación local: salta la exclusión por postal. */
  pasaValidacionLocal?: boolean;
}

/** Resultado de evaluar los metadatos de una tarjeta. */
export interface ResultadoFiltroMetadatos {
  aceptar: boolean;
  motivo: MotivoExclusionMetadatos | null;
  /** Presente cuando se rechaza una postal que podría pasar tras la validación local. */
  requiereValidacionLocal?: boolean;
}

/** Sin «Category:» y sin bordes, como vienen (o no) de la API. */
function normalizarCategoria(c: string): string {
  return c.replace(/^Category:/, '').trim();
}

/** ¿La categoría empieza por alguno de los prefijos de dorsos/reversos? */
function esDorsoOReverso(nombre: string): boolean {
  return /^(Backs of |Reverses of )/i.test(nombre);
}

/**
 * ¿Alguna categoría declara explícitamente contenido estereoscópico? La colección Dennis
 * cuenta, como también «Stereo cards», «Stereoscope...», «Stereograph...» y menciones de
 * «stereo cards» / «stereoscopes» / «stereographs» en el cuerpo del nombre. Las categorías
 * de dorsos y reversos no valen (el verso de una tarjeta no la hace estéreo de frente).
 */
export function esCategoriaEstereoExplicita(categorias: readonly string[]): boolean {
  const prefijoDorso = /^(Backs of |Reverses of )/i;
  for (const cruda of categorias) {
    if (typeof cruda !== 'string') continue;
    const nombre = normalizarCategoria(cruda);
    if (!nombre || prefijoDorso.test(nombre)) continue;
    if (nombre === CATEGORIA_DENNIS) return true;
    if (/^(Stereo cards|Stereoscop|Stereograph)/i.test(nombre)) return true;
    if (/\b(stereo cards?|stereoscop\w*|stereographs?)\b/i.test(nombre)) return true;
  }
  return false;
}

/**
 * Evalúa los metadatos de una tarjeta en orden de precedencia: dorsos, reversos, verticales,
 * Wallach sin Dennis y postales. Solo las postales son rescatables: pasan si ya hay una
 * categoría estéreo explícita o si el gancho pasaValidacionLocal así lo indica; en otro caso
 * se rechazan dejando la marca requiereValidacionLocal para que la compuerta local decida.
 */
export function evaluarFiltroMetadatos(meta: MetadatosTarjeta, opciones?: OpcionesFiltroMetadatos): ResultadoFiltroMetadatos {
  const cats = (Array.isArray(meta?.categorias) ? meta.categorias : [])
    .filter((c): c is string => typeof c === 'string')
    .map(normalizarCategoria)
    .filter((c) => c !== '');
  const esWallach = cats.some((c) => c === CATEGORIA_WALLACH);
  const esDennis = cats.some((c) => c === CATEGORIA_DENNIS);

  if (cats.some((c) => /^Backs of stereo cards/i.test(c))) return { aceptar: false, motivo: 'dorso' };
  if (cats.some((c) => /^Reverses of\b/i.test(c))) return { aceptar: false, motivo: 'reverso' };

  const { ancho, alto } = meta ?? {};
  if (typeof ancho === 'number' && typeof alto === 'number' && ancho > 0 && alto > 0 && alto > ancho) {
    return { aceptar: false, motivo: 'vertical' };
  }

  if (esWallach && !esDennis) return { aceptar: false, motivo: 'wallach_sin_dennis' };

  if (cats.some((c) => /^Postcards\b/i.test(c))) {
    if (esCategoriaEstereoExplicita(cats)) return { aceptar: true, motivo: null };
    if (opciones?.pasaValidacionLocal === true) return { aceptar: true, motivo: null };
    return { aceptar: false, motivo: 'postal', requiereValidacionLocal: true };
  }

  return { aceptar: true, motivo: null };
}

/** Conveniencia: ¿los metadatos de esta tarjeta la dejan entrar? */
export function aceptaMetadatosTarjeta(meta: MetadatosTarjeta, opciones?: OpcionesFiltroMetadatos): boolean {
  return evaluarFiltroMetadatos(meta, opciones).aceptar;
}
