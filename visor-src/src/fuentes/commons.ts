// commons.ts — Wikimedia Commons: modelos 3D (STL) y fotos estéreo reales (anaglifos y tarjetas estereoscópicas).
// API de MediaWiki con origin=* (CORS abierto) y archivos en upload.wikimedia.org (ACAO *). Sin clave.
// La licencia sale de extmetadata (LicenseShortName / License / UsageTerms) de cada archivo; la compuerta decide.
// Las fotos estéreo en formatos que el navegador no decodifica (TIFF, etc.) se sirven como la
// rasterización de ~2048 px que Commons genera a pedido; la miniatura sigue siendo la de 320 px.

import type { Adaptador, Fetch } from './adaptador';
import { formatoDeRuta, leerJson } from './adaptador';
import { ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';
import { evaluarFiltroMetadatos } from './filtro-metadatos';
import { aGris } from './par-estereo';
import { validarParLocal } from './validacion-local';

const API = 'https://commons.wikimedia.org/w/api.php';
const AVISO = 'Wikimedia Commons no respalda este visor ni este uso.';
type Obj = Record<string, any>;

// Formatos que el navegador decodifica por su cuenta; el resto (TIFF, PSD, etc.)
// se reemplaza por una versión rasterizada que Commons genera a pedido.
const MIME_NATIVOS = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const EXT_NATIVAS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
// Extensiones aceptables para la versión rasterizada (nunca devolver un TIFF como url_archivo).
const EXT_RASTERIZADAS = new Set(['jpg', 'jpeg', 'png']);
const ANCHO_ALTA = '2048';
const ANCHO_VALIDACION = '560';
const TOPE_POSTALES_RESCATE = 8;
const CONCURRENCIA_RESCATE = 3;
/**
 * Presupuesto fijo de consultas a la API de Commons por búsqueda de commons-fotos: cuenta TODAS
 * las llamadas a commons.wikimedia.org/w/api.php (búsquedas iniciales de Anaglyphs y Stereo_cards,
 * rondas de clcontinue, páginas extra por gsroffset, miniaturas del rescate de postales y
 * rasterización), para que ninguna búsqueda se convierta en una ráfaga de pedidos.
 */
export const TOPE_CONSULTAS_BUSQUEDA_FOTOS = 10;
/**
 * Consultas reservadas dentro del tope total para las etapas posteriores a las páginas extra:
 * 1 para el rescate de postales (miniaturas de ~560 px) y 1 para la rasterización final de
 * TIFF (~2048 px). Las páginas extra (y sus rondas de clcontinue) no pueden consumir esta
 * reserva: su límite efectivo es presupuesto.maximo - RESERVA_POST_PAGINAS_EXTRA.
 */
export const RESERVA_POST_PAGINAS_EXTRA = 2;

/**
 * Marca en memoria (fuera del JSON serializable de ResultadoNormalizado, para respetar
 * additionalProperties: false en resultado.schema.json) los resultados resueltos cuya
 * verificación de deepcat:Anaglyphs falló tras el reintento.
 */
export const verificacionAnaglifoPendiente = new WeakSet<ResultadoNormalizado>();

export function tieneVerificacionAnaglifoPendiente(r: ResultadoNormalizado): boolean {
  return verificacionAnaglifoPendiente.has(r);
}
/** Máximo de páginas extra de tarjetas que se piden cuando el filtro descarta muchos resultados. */
export const MAX_PAGINAS_EXTRA_TARJETAS = 2;
// Lote de alta resolución: a lo sumo 50 títulos por GET y, además, una URL codificada
// que no supere este largo (títulos largos se expanden al codificarse y un GET gigante
// puede ser rechazado por el servidor o los proxies intermedios).
const LOTE_TITULOS = 50;
const LARGO_MAX_URL = 2000;

/** Texto plano de un campo de extmetadata (viene con HTML). */
function texto(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const nombres: Record<string, string> = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  const t = x.replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => nombres[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ').trim();
  return t || null;
}

/** «cc-by-sa-4.0» → «CC-BY-SA-4.0»; «cc0» → «CC0-1.0»; «pd» → null (lo resuelve el texto «Public domain»). */
export function spdxDeCommons(codigo: string | null): string | null {
  if (!codigo) return null;
  const c = codigo.trim().toLowerCase();
  if (c === 'cc0') return 'CC0-1.0';
  const m = /^cc-(by(?:-nc)?(?:-sa|-nd)?)-(\d\.\d)$/.exec(c);
  if (m) return `CC-${m[1].toUpperCase()}-${m[2]}`;
  return null;
}

function tituloLegible(t: string): string {
  return t.replace(/^File:/, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
}

/** MIME normalizado: minúsculas, sin espacios ni parámetros («IMAGE/TIFF; charset=binary» → «image/tiff»). */
function mimeNormalizado(ii: Obj | null | undefined): string | null {
  const m = ii?.mime;
  if (typeof m !== 'string') return null;
  const base = m.split(';')[0].trim().toLowerCase();
  return base || null;
}

function extensionDe(url: string): string {
  const nombre = url.split(/[?#]/)[0].split('/').pop() ?? '';
  return nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : '';
}

/** ¿El navegador decodifica este formato sin ayuda? Por MIME; si falta, por la extensión de la URL. */
function esFormatoNativo(ii: Obj | null | undefined, url: string): boolean {
  const mime = mimeNormalizado(ii);
  if (mime) return MIME_NATIVOS.has(mime);
  return EXT_NATIVAS.has(extensionDe(url));
}

/** ¿Esta página es una foto estéreo en un formato que el navegador no puede mostrar? */
function necesitaRasterizar(pagina: Obj | null | undefined): boolean {
  const ii = Array.isArray(pagina?.imageinfo) ? pagina.imageinfo[0] : null;
  if (!ii || typeof ii.url !== 'string') return false;
  return !esFormatoNativo(ii, ii.url);
}

/**
 * url_archivo para una foto estéreo. En formatos nativos es el original; en TIFF y demás
 * no decodificables, el mejor respaldo disponible sin red extra: la miniatura de 320 px si
 * ya es JPEG/PNG, o como último recurso una URL de Commons que redirige a la rasterizada.
 */
function urlArchivoDe(ii: Obj, titulo: string, nativo: boolean): string {
  const url = ii.url.split('?')[0];
  if (nativo) return url;
  const mini = typeof ii.thumburl === 'string' ? ii.thumburl : null;
  if (mini && EXT_RASTERIZADAS.has(extensionDe(mini))) return mini.split('?')[0];
  return `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(titulo.replace(/^File:/, ''))}?width=${ANCHO_ALTA}`;
}

export type DecodificarGris = (blob: Blob) => Promise<{ gris: Float32Array; w: number; h: number } | null>;

export interface OpcionesCommons {
  fetch: Fetch;
  ahora?: () => Date;
  /** Inyectable para pruebas en Node: decodifica una miniatura a grises para validar postales. */
  decodificarGris?: DecodificarGris;
  /** Espera (ms) antes del único reintento de la verificación deepcat; 450 por omisión, 0 en pruebas. */
  esperaReintentoMs?: number;
}

function resultadoDe(pagina: Obj, ahora: () => Date, tipo: 'modelo' | 'foto_estereo', forma?: 'anaglifo_rojo_cian' | 'tarjeta'): ResultadoNormalizado | null {
  const ii = Array.isArray(pagina?.imageinfo) ? pagina.imageinfo[0] : null;
  if (!ii || typeof ii.url !== 'string' || typeof pagina.title !== 'string') return null;
  const em: Obj = ii.extmetadata ?? {};
  const corto = texto(em.LicenseShortName?.value);
  const codigo = texto(em.License?.value);
  const uso = texto(em.UsageTerms?.value);
  const url = ii.url.split('?')[0];
  const formato = tipo === 'modelo' ? formatoDeRuta(url) : null;
  if (tipo === 'modelo' && !formato) return null;
  const nativo = tipo === 'foto_estereo' ? esFormatoNativo(ii, ii.url) : true;
  const autor = texto(em.Artist?.value);
  return {
    esquema: ESQUEMA_RESULTADO,
    nivel: 'resuelto',
    fuente: tipo === 'modelo' ? 'commons-3d' : 'commons-fotos',
    id: pagina.title,
    titulo: tituloLegible(pagina.title),
    autor: autor && !/^unknown author/i.test(autor) ? autor.slice(0, 200) : null,
    licencia: {
      spdx: spdxDeCommons(codigo),
      texto_original: [corto, uso].filter(Boolean).join(' · ') || 'sin licencia declarada',
      url: texto(em.LicenseUrl?.value),
      verificada: true,
      origen: 'extmetadata de Wikimedia Commons',
    },
    url_origen: typeof ii.descriptionurl === 'string' ? ii.descriptionurl : `https://commons.wikimedia.org/wiki/${encodeURIComponent(pagina.title)}`,
    url_archivo: tipo === 'foto_estereo' ? urlArchivoDe(ii, pagina.title, nativo) : url,
    formato,
    tamano_bytes: typeof ii.size === 'number' ? ii.size : null,
    orientacion: tipo === 'modelo' ? 'z_arriba' : null,
    miniatura: typeof ii.thumburl === 'string' ? ii.thumburl : null,
    pedagogico: {
      descripcion: texto(em.ImageDescription?.value)?.slice(0, 600) ?? null,
      fecha: texto(em.DateTimeOriginal?.value)?.slice(0, 40) ?? null,
      institucion: texto(em.Credit?.value)?.slice(0, 160) ?? null,
    },
    avisos: [AVISO],
    consultado: ahora().toISOString(),
    ...(tipo === 'foto_estereo' ? { tipo, foto: { forma: forma ?? 'tarjeta' } } : { tipo }),
  };
}

/**
 * Nombres de las categorías de una página de Commons: sin el prefijo «Category:»,
 * sin vacíos y sin duplicados. Acepta la forma que entrega la API (objetos con title)
 * y, por robustez, también strings sueltos.
 */
export function categoriasDePagina(pagina: Record<string, any> | null | undefined): string[] {
  const crudo = pagina?.categories;
  const lista = Array.isArray(crudo) ? crudo : [];
  const salidas: string[] = [];
  const vistas = new Set<string>();
  for (const c of lista) {
    const t = typeof c === 'string' ? c : c?.title;
    if (typeof t !== 'string') continue;
    const nombre = t.replace(/^Category:/, '').trim();
    if (!nombre || vistas.has(nombre)) continue;
    vistas.add(nombre);
    salidas.push(nombre);
  }
  return salidas;
}

// Tope de seguridad para el seguimiento de la paginación de categorías: sin él, una
// respuesta malintencionada (o una ronda de «continue» que nunca termina) podría colgar la búsqueda.
/** ¿Esta página de Commons corresponde a un anaglifo (por título o por categorías directas)? */
export function esPaginaAnaglifo(idRes: string, pagina: Obj | null | undefined): boolean {
  if (/anaglyph|anaglifo|3d /i.test(idRes)) return true;
  return categoriasDePagina(pagina).some((c) => /anaglyph|anaglifo/i.test(c));
}

/** ¿Alguna categoría directa identifica explícitamente una tarjeta estereoscópica (o su dorso)? */
function esTarjetaExplicitaEnCategorias(pagina: Obj | null | undefined): boolean {
  return categoriasDePagina(pagina).some((c) =>
    c === 'Robert N. Dennis collection of stereoscopic views' ||
    /^Stereo cards\b/i.test(c) ||
    /^Backs of stereo cards/i.test(c));
}

/** Espera abortable: resuelve a los ms pedidos, o rechaza con AbortError si la señal se corta antes. */
function esperar(ms: number, senal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolver, rechazar) => {
    if (senal?.aborted) { rechazar(new DOMException('aborted', 'AbortError')); return; }
    const alAbortar = () => { clearTimeout(plazo); rechazar(new DOMException('aborted', 'AbortError')); };
    const plazo = setTimeout(() => {
      senal?.removeEventListener('abort', alAbortar);
      resolver();
    }, ms);
    senal?.addEventListener('abort', alAbortar, { once: true });
  });
}

/**
 * Consulta única de pertenencia a deepcat:Anaglyphs por pageid exacto (CirrusSearch). Lanza ante
 * cualquier falla: error de red, HTTP no-ok, HTTP 200 con campo «error» en el JSON o JSON
 * malformado donde query.search no es un arreglo. Una lista vacía válida no es falla: es «no».
 */
async function consultarDeepcatAnaglyphs(fetch: Fetch, pageid: number, senal?: AbortSignal): Promise<boolean> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', list: 'search', srnamespace: '6', srlimit: '3',
    srsearch: `pageid:${pageid} deepcat:Anaglyphs`,
  });
  const datos = await leerJson<Obj>(fetch, `${API}?${params}`, { senal });
  if (datos && typeof datos === 'object' && (datos as Obj).error) {
    throw new Error('La API de Commons devolvió un error en la verificación deepcat.');
  }
  const busqueda = (datos as Obj | null)?.query;
  if (!datos || typeof datos !== 'object' || !busqueda || typeof busqueda !== 'object' || !Array.isArray(busqueda.search)) {
    throw new Error('La respuesta de la verificación deepcat es inválida.');
  }
  return (busqueda.search as Obj[]).some((s) => s?.pageid === pageid);
}

/**
 * Comprueba pertenencia real a deepcat:Anaglyphs mediante una búsqueda de CirrusSearch acotada
 * al pageid exacto. Cubre subcategorías como «Stereoscopic 3D files (red-cyan)» sin mantener
 * listas frágiles de palabras. Devuelve 'si' | 'no' | 'error': una lista vacía válida es 'no'
 * (sin reintento); ante una falla (red, HTTP no-ok, campo «error» o JSON malformado) reintenta
 * exactamente una vez tras una espera breve que respeta la señal; si el reintento también
 * falla devuelve 'error'. Un AbortError (en la petición o en la espera) se propaga siempre.
 */
async function estaEnDeepcatAnaglyphs(fetch: Fetch, pageid: number, senal?: AbortSignal, esperaReintentoMs = 450): Promise<'si' | 'no' | 'error'> {
  for (let intento = 0; intento <= 1; intento++) {
    try {
      if (intento > 0) await esperar(esperaReintentoMs, senal);
      return (await consultarDeepcatAnaglyphs(fetch, pageid, senal)) ? 'si' : 'no';
    } catch (e) {
      if (senal?.aborted || esErrorAborto(e)) throw e;
    }
  }
  return 'error';
}

function fusionarPagina(fusion: Map<string, Obj>, p: Obj): void {
  const clave = typeof p?.pageid === 'number' ? `id:${p.pageid}` : typeof p?.title === 'string' ? `t:${p.title}` : null;
  if (!clave) return;
  const previa = fusion.get(clave);
  if (!previa) {
    fusion.set(clave, Array.isArray(p.categories) ? { ...p, categories: [...p.categories] } : { ...p });
    return;
  }
  const previas = Array.isArray(previa.categories) ? previa.categories : [];
  const titulos = new Set(previas.map((c: Obj) => (typeof c === 'string' ? c : c?.title)));
  for (const c of Array.isArray(p.categories) ? p.categories : []) {
    const t = typeof c === 'string' ? c : c?.title;
    if (t != null && !titulos.has(t)) { titulos.add(t); previas.push(c); }
  }
  previa.categories = previas;
  if (!Array.isArray(previa.imageinfo) && Array.isArray(p.imageinfo)) previa.imageinfo = p.imageinfo;
}

const RONDAS_MAX = 15;

/** Presupuesto de consultas a la API compartido por todas las etapas de una misma búsqueda. */
interface PresupuestoConsultas { usadas: number; maximo: number }

/** Gasta una consulta del presupuesto si queda; false cuando ya está agotado (sin presupuesto: siempre true).
 *  `tope` acota el límite efectivo de esta llamada por debajo del máximo del presupuesto
 *  (p. ej. el máximo menos la reserva post-páginas-extras), sin consumir la reserva. */
function gastarConsulta(p?: PresupuestoConsultas, tope?: number): boolean {
  if (!p) return true;
  const limite = tope ?? p.maximo;
  if (p.usadas >= limite) return false;
  p.usadas++;
  return true;
}

interface OpcionesBusquedaPaginas {
  /** Pide prop=imageinfo|categories y sigue continue.clcontinue (rondas dentro del presupuesto). */
  incluirCategorias?: boolean;
  /** Presupuesto compartido de consultas; sin él no hay tope (es el caso de buscarEnCommons). */
  presupuesto?: PresupuestoConsultas;
  /** Límite efectivo de consultas para esta llamada, por debajo del máximo del presupuesto
   *  (las páginas extra no pueden consumir la reserva post-páginas-extras). */
  tope?: number;
  /** gsroffset inicial: 0 en la primera búsqueda de tarjetas, el retomado en las páginas extra. */
  gsroffset?: number;
}

/** Lo que devuelve la búsqueda paginada: las páginas fusionadas y, si Commons tiene más resultados,
 *  el desplazamiento para retomar. Con categorías, `categoriasIncompletas` marca que el bucle se
 *  cortó por presupuesto o por el tope de rondas con un continue.clcontinue todavía pendiente. */
interface PaginasCommons { paginas: Obj[]; siguienteOffset: number | null; categoriasIncompletas: boolean }

/**
 * Búsqueda por generator=search en Commons con seguimiento de paginación. Con incluirCategorias
 * pide también las categorías de cada página (prop=imageinfo|categories, cllimit=max) y sigue
 * continue.clcontinue: como cada ronda vuelve a traer las páginas ya vistas, se fusionan por
 * pageid (o title si falta) conservando imageinfo, title e index, y acumulando las categorías
 * sin duplicar por título. Sin clcontinue se corta: el gsroffset no se sigue dentro de la
 * búsqueda (refrescaría la búsqueda desde otro desplazamiento y no aporta categorías nuevas),
 * pero se captura en siguienteOffset para que la búsqueda de tarjetas pueda pedir páginas extra.
 */
async function buscarPaginasCommons(
  fetch: Fetch, filtro: string, consulta: string, limite: number,
  senal: AbortSignal | undefined, op: OpcionesBusquedaPaginas = {},
): Promise<PaginasCommons> {
  const incluirCategorias = op.incluirCategorias ?? false;
  const q = `${consulta.trim()} ${filtro}`.trim();
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: String(limite), gsrsearch: q,
    prop: incluirCategorias ? 'imageinfo|categories' : 'imageinfo',
    iiprop: 'url|size|mime|extmetadata', iiurlwidth: '320',
    iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|UsageTerms|Artist|ImageDescription|DateTimeOriginal|Credit',
  });
  if (incluirCategorias) params.set('cllimit', 'max');
  if (op.gsroffset !== undefined) params.set('gsroffset', String(op.gsroffset));
  const fusion = new Map<string, Obj>();
  let siguienteOffset: number | null = null;
  /** ¿La última ronda completada dejó un continue.clcontinue pendiente de seguir? */
  let clcontinueVigente = false;
  /** ¿El bucle terminó por un corte normal (rondas completadas, sin clcontinue pendiente)? */
  let cortadaSinPendiente = false;
  for (let ronda = 0; ronda < RONDAS_MAX; ronda++) {
    if (!gastarConsulta(op.presupuesto, op.tope)) break;
    const datos = await leerJson<Obj>(fetch, `${API}?${params}`, { senal });
    const paginas = Object.values(datos?.query?.pages ?? {}) as Obj[];
    for (const p of paginas) {
      const clave = typeof p?.pageid === 'number' ? `id:${p.pageid}` : typeof p?.title === 'string' ? `t:${p.title}` : null;
      if (!clave) continue;
      const previa = fusion.get(clave);
      if (!previa) { fusion.set(clave, Array.isArray(p.categories) ? { ...p, categories: [...p.categories] } : { ...p }); continue; }
      // La página ya apareció en una ronda previa: se acumulan solo las categorías nuevas.
      const previas = Array.isArray(previa.categories) ? previa.categories : [];
      const titulos = new Set(previas.map((c: Obj) => (typeof c === 'string' ? c : c?.title)));
      for (const c of Array.isArray(p.categories) ? p.categories : []) {
        const t = typeof c === 'string' ? c : c?.title;
        if (t != null && !titulos.has(t)) { titulos.add(t); previas.push(c); }
      }
      previa.categories = previas;
      if (!Array.isArray(previa.imageinfo) && Array.isArray(p.imageinfo)) previa.imageinfo = p.imageinfo;
    }
    const cont: Obj | undefined = datos?.continue;
    const bruto = cont?.gsroffset;
    const n = typeof bruto === 'number' ? bruto : typeof bruto === 'string' ? Number(bruto) : NaN;
    if (Number.isFinite(n) && n > 0) siguienteOffset = n;
    if (!incluirCategorias) { cortadaSinPendiente = true; break; }
    const clcontinue = cont?.clcontinue;
    clcontinueVigente = Boolean(clcontinue);
    if (!clcontinue) { cortadaSinPendiente = true; break; }
    params.set('clcontinue', String(clcontinue));
    params.set('continue', String(cont.continue ?? '||'));
  }
  // Cortada por presupuesto (antes de una ronda) o por RONDAS_MAX con clcontinue todavía
  // pendiente: las categorías quedaron incompletas y la página no se puede filtrar con confianza.
  const categoriasIncompletas = incluirCategorias && !cortadaSinPendiente && clcontinueVigente;
  return { paginas: [...fusion.values()].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)), siguienteOffset, categoriasIncompletas };
}

/**
 * Búsqueda por generator=search en Commons (firma pública histórica): delega en
 * buscarPaginasCommons sin presupuesto y sin seguir gsroffset. Se exporta para las pruebas:
 * los resultados normalizados no exponen las categorías.
 */
export async function buscarEnCommons(fetch: Fetch, filtro: string, consulta: string, limite: number, senal?: AbortSignal, incluirCategorias = false): Promise<Obj[]> {
  return (await buscarPaginasCommons(fetch, filtro, consulta, limite, senal, { incluirCategorias })).paginas;
}

/** ¿Este error es de cancelación? (DOMException AbortError, o un mensaje que lo indique). */
function esErrorAborto(e: unknown): boolean {
  const nombre = (e as { name?: unknown } | null)?.name;
  const mensaje = (e as { message?: unknown } | null)?.message;
  return nombre === 'AbortError' || (typeof mensaje === 'string' && /abort/i.test(mensaje));
}

/**
 * Parte los títulos en lotes para las consultas de alta resolución: a lo sumo 50 títulos por
 * lote y sin superar el largo máximo de URL codificada, para que títulos largos con caracteres
 * que se expanden al codificarse no terminen en un GET demasiado largo. Nunca pierde títulos:
 * el primer título de cada lote entra aunque por sí solo exceda el presupuesto.
 */
function armarLotes(titulos: string[], ancho: string): string[][] {
  const base = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', titles: '',
    prop: 'imageinfo', iiprop: 'url|size|mime', iiurlwidth: ancho,
  }).toString();
  const largoFijo = `${API}?${base}`.length;
  const lotes: string[][] = [];
  for (let i = 0; i < titulos.length; ) {
    const lote: string[] = [];
    let largo = largoFijo;
    while (i < titulos.length && lote.length < LOTE_TITULOS) {
      const extra = encodeURIComponent(titulos[i]).length + 3; // + «%7C», el separador de títulos
      if (lote.length > 0 && largo + extra > LARGO_MAX_URL) break;
      lote.push(titulos[i]);
      largo += extra;
      i++;
    }
    lotes.push(lote);
  }
  return lotes;
}

/**
 * Consulta a Commons los thumburl de ~2048 px (JPEG/PNG) para los títulos dados, en lotes de
 * a lo sumo 50 títulos y con la URL codificada acotada. El ancho real del thumb no coincide con
 * el pedido (Commons usa su escalonado estándar), así que se usa la URL tal cual la API la
 * entrega, sin reescribir el tamaño. Se descarta el parámetro de seguimiento de la consulta,
 * igual que con el resto de las URLs de archivo.
 */
async function miniaturasDeAncho(fetch: Fetch, titulos: string[], ancho: string, senal?: AbortSignal, presupuesto?: PresupuestoConsultas): Promise<Map<string, string>> {
  const salidas = new Map<string, string>();
  for (const lote of armarLotes(titulos, ancho)) {
    // Cada lote es una consulta a la API: cuenta dentro del presupuesto de la búsqueda.
    if (!gastarConsulta(presupuesto)) break;
    const params = new URLSearchParams({
      action: 'query', format: 'json', origin: '*', titles: lote.join('|'),
      prop: 'imageinfo', iiprop: 'url|size|mime', iiurlwidth: ancho,
    });
    try {
      const datos = await leerJson<Obj>(fetch, `${API}?${params}`, { senal });
      const paginas = Object.values(datos?.query?.pages ?? {}) as Obj[];
      for (const p of paginas) {
        const thumb = Array.isArray(p?.imageinfo) ? p.imageinfo[0]?.thumburl : null;
        if (typeof p?.title !== 'string' || typeof thumb !== 'string') continue;
        if (!EXT_RASTERIZADAS.has(extensionDe(thumb))) continue; // por si llegara a venir TIFF
        salidas.set(p.title, thumb.split('?')[0]);
        salidas.set(p.title.replace(/ /g, '_'), thumb.split('?')[0]);
      }
    } catch (e) {
      // Un aborto no es un fallo de red: se propaga para que la búsqueda no termine con el
      // respaldo degradado (miniatura de 320 px) como si fuera bueno, ni lo guarde en caché.
      // Los fallos reales de la API o de la red sí caen al respaldo que ya puso resultadoDe.
      if (senal?.aborted || esErrorAborto(e)) throw e;
    }
  }
  return salidas;
}

/**
 * Reemplaza url_archivo de las fotos estéreo no nativas por el thumburl de ~2048 px que
 * devuelve la API (thumb.wikimedia.org responde con CORS *; Special:FilePath redirige sin
 * CORS, por eso se prefiere el thumburl). Los formatos nativos no generan consultas extra.
 */
async function rasterizarFotos(fetch: Fetch, pares: Array<[ResultadoNormalizado, Obj | undefined]>, senal?: AbortSignal, presupuesto?: PresupuestoConsultas): Promise<void> {
  const faltantes = pares.filter(([, pagina]) => necesitaRasterizar(pagina));
  if (faltantes.length === 0) return;
  const thumburls = await miniaturasDeAncho(fetch, faltantes.map(([r]) => r.id), ANCHO_ALTA, senal, presupuesto);
  if (thumburls.size === 0) return;
  for (const [r] of faltantes) {
    const thumb = thumburls.get(r.id) ?? thumburls.get(r.id.replace(/ /g, '_'));
    if (thumb) r.url_archivo = thumb;
  }
}

function adaptador(id: string, nombre: string, op: OpcionesCommons, buscar: (consulta: string, limite: number, senal?: AbortSignal) => Promise<ResultadoNormalizado[]>): Adaptador {
  const vistos = new Map<string, ResultadoNormalizado>();
  return {
    id, nombre,
    async buscar(consulta, o = {}) {
      if (!consulta.trim()) return [];
      const rs = await buscar(consulta, Math.min(o.limite ?? 12, 30), o.senal);
      for (const r of rs) { vistos.delete(r.id); vistos.set(r.id, r); }
      while (vistos.size > 200) vistos.delete(vistos.keys().next().value as string);
      return rs;
    },
    async resolver(idRes, o = {}) {
      const previo = vistos.get(idRes);
      if (previo) return previo;
      // Enlace directo sin búsqueda previa: se pide el archivo por título.
      // En commons-fotos también se traen las categorías completas (clcontinue) para reconocer
      // anaglifos cuyo título no incluye «anaglyph» / «3d».
      const esFoto = id === 'commons-fotos';
      const params = new URLSearchParams({
        action: 'query', format: 'json', origin: '*', titles: idRes,
        prop: esFoto ? 'imageinfo|categories' : 'imageinfo',
        iiprop: 'url|size|mime|extmetadata', iiurlwidth: '320',
        iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|UsageTerms|Artist|ImageDescription|DateTimeOriginal|Credit',
      });
      if (esFoto) params.set('cllimit', 'max');
      const fusion = new Map<string, Obj>();
      for (let ronda = 0; ronda < RONDAS_MAX; ronda++) {
        const datos = await leerJson<Obj>(op.fetch, `${API}?${params}`, { senal: o.senal });
        for (const p of Object.values(datos?.query?.pages ?? {}) as Obj[]) fusionarPagina(fusion, p);
        if (!esFoto) break;
        const clcontinue = datos?.continue?.clcontinue;
        if (!clcontinue) break;
        params.set('clcontinue', String(clcontinue));
        params.set('continue', String(datos.continue.continue ?? '||'));
      }
      const pagina = fusion.values().next().value as Obj | undefined;
      // Clasificación de forma en enlace directo:
      // 1) Si el título o una categoría directa ya dicen anaglifo → anaglifo sin consultas extra.
      // 2) Si tiene categoría explícita de tarjeta (Stereo cards / Dennis / Backs) → tarjeta sin
      //    consultas extra; esto también resuelve la intersección Anaglyphs ∩ Stereo_cards a favor
      //    de tarjeta salvo que el archivo se declare explícitamente anaglifo (paso 1).
      // 3) En otro caso, comprobar pertenencia real a deepcat:Anaglyphs por pageid exacto.
      let forma: 'anaglifo_rojo_cian' | 'tarjeta' | undefined;
      let verificacionPendiente = false;
      if (esFoto && pagina) {
        if (esPaginaAnaglifo(idRes, pagina)) {
          forma = 'anaglifo_rojo_cian';
        } else if (esTarjetaExplicitaEnCategorias(pagina)) {
          forma = 'tarjeta';
        } else if (typeof pagina.pageid === 'number') {
          // Fallback ante falla de deepcat: 'error' NO degrada a anaglifo. Queda como tarjeta
          // con verificacion_pendiente para que el visor ofrezca reintentar la verificación.
          const enDeepcat = await estaEnDeepcatAnaglyphs(op.fetch, pagina.pageid, o.senal, op.esperaReintentoMs);
          forma = enDeepcat === 'si' ? 'anaglifo_rojo_cian' : 'tarjeta';
          if (enDeepcat === 'error') verificacionPendiente = true;
        } else {
          forma = 'tarjeta';
        }
      }
      const r = pagina ? resultadoDe(pagina, op.ahora ?? (() => new Date()), esFoto ? 'foto_estereo' : 'modelo', forma) : null;
      if (!r) throw new Error(`No se encontró «${idRes}» en Wikimedia Commons.`);
      if (verificacionPendiente) verificacionAnaglifoPendiente.add(r);
      if (id === 'commons-fotos') await rasterizarFotos(op.fetch, [[r, pagina]], o.senal);
      return r;
    },
  };
}

/** Modelos 3D de Commons (STL; filetype:3d). */
export function crearAdaptadorCommons3D(op: OpcionesCommons): Adaptador {
  const ahora = op.ahora ?? (() => new Date());
  return adaptador('commons-3d', 'Wikimedia Commons 3D', op, async (consulta, limite, senal) =>
    (await buscarEnCommons(op.fetch, 'filetype:3d', consulta, limite, senal))
      .map((p) => resultadoDe(p, ahora, 'modelo'))
      .filter((r): r is ResultadoNormalizado => r !== null));
}

/** Decodifica un Blob de imagen a grises en el navegador; en entornos sin DOM devuelve null. */
async function decodificarGrisNavegador(blob: Blob): Promise<{ gris: Float32Array; w: number; h: number } | null> {
  if (typeof createImageBitmap !== 'function') return null;
  let bmp: ImageBitmap | null = null;
  try {
    bmp = await createImageBitmap(blob);
    const w = bmp.width, h = bmp.height;
    if (w < 32 || h < 32) return null;
    if (typeof OffscreenCanvas === 'function') {
      const c = new OffscreenCanvas(w, h);
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0, w, h);
      const datos = ctx.getImageData(0, 0, w, h).data;
      return { gris: aGris(datos, w, h), w, h };
    }
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0, w, h);
      const datos = ctx.getImageData(0, 0, w, h).data;
      return { gris: aGris(datos, w, h), w, h };
    }
    return null;
  } catch {
    return null;
  } finally {
    bmp?.close();
  }
}

/**
 * Rescate acotado de postales candidatas (requiereValidacionLocal): pide miniaturas de ~560 px,
 * las descarga con concurrencia limitada y corre validarParLocal. Respeta AbortSignal; un error
 * puntual de descarga o decodificación deja esa postal afuera sin romper la búsqueda.
 */
async function rescatarPostales(
  fetch: Fetch,
  candidatas: Array<{ indice: number; pagina: Obj; categorias: string[]; ancho: number | null; alto: number | null }>,
  decodificar: DecodificarGris,
  senal?: AbortSignal,
  presupuesto?: PresupuestoConsultas,
): Promise<Set<number>> {
  const rescatadas = new Set<number>();
  const acotadas = candidatas.slice(0, TOPE_POSTALES_RESCATE);
  if (acotadas.length === 0) return rescatadas;
  const titulos = acotadas.map((c) => c.pagina.title).filter((t): t is string => typeof t === 'string');
  if (titulos.length === 0) return rescatadas;
  const thumburls = await miniaturasDeAncho(fetch, titulos, ANCHO_VALIDACION, senal, presupuesto);
  if (thumburls.size === 0) return rescatadas;

  let cursor = 0;
  const trabajador = async (): Promise<void> => {
    while (cursor < acotadas.length) {
      if (senal?.aborted) throw new DOMException('aborted', 'AbortError');
      const item = acotadas[cursor++];
      const titulo = item.pagina.title;
      const url = typeof titulo === 'string'
        ? (thumburls.get(titulo) ?? thumburls.get(titulo.replace(/ /g, '_')))
        : undefined;
      if (!url) continue;
      try {
        const resp = await fetch(url, senal ? { signal: senal } : undefined);
        if (!resp.ok) continue;
        const img = await decodificar(await resp.blob());
        if (!img) continue;
        const val = validarParLocal(img.gris, img.w, img.h);
        if (val.aceptar && evaluarFiltroMetadatos(
          { categorias: item.categorias, ancho: item.ancho, alto: item.alto },
          { pasaValidacionLocal: true },
        ).aceptar) {
          rescatadas.add(item.indice);
        }
      } catch (e) {
        if (senal?.aborted || esErrorAborto(e)) throw e;
      }
    }
  };
  const workers = Array.from({ length: Math.min(CONCURRENCIA_RESCATE, acotadas.length) }, () => trabajador());
  await Promise.all(workers);
  return rescatadas;
}

/** Fotos estéreo reales de Commons: anaglifos (rojo/cian) y tarjetas estereoscópicas (dos fotos en una imagen). */
export function crearAdaptadorCommonsFotos(op: OpcionesCommons): Adaptador {
  const ahora = op.ahora ?? (() => new Date());
  const decodificar = op.decodificarGris ?? decodificarGrisNavegador;
  return adaptador('commons-fotos', 'Fotos estéreo (Commons)', op, async (consulta, limite, senal) => {
    const mitad = Math.max(1, Math.ceil(limite / 2));
    // Presupuesto fijo de consultas API para TODA la búsqueda: búsquedas iniciales, rondas de
    // clcontinue, páginas extra por gsroffset, miniaturas del rescate de postales y rasterización.
    const presupuesto: PresupuestoConsultas = { usadas: 0, maximo: TOPE_CONSULTAS_BUSQUEDA_FOTOS };
    const maximoExtras = Math.max(0, presupuesto.maximo - RESERVA_POST_PAGINAS_EXTRA);
    const claveDe = (p: Obj): string | null =>
      typeof p?.pageid === 'number' ? `id:${p.pageid}` : typeof p?.title === 'string' ? `t:${p.title}` : null;
    const [resAnaglifos, resTarjetas] = await Promise.all([
      // Anaglyphs es una categoría limpia: sin categorías no pasa por el filtro de metadatos
      // ni gasta rondas de clcontinue innecesarias.
      buscarPaginasCommons(op.fetch, 'filetype:bitmap deepcat:Anaglyphs', consulta, mitad, senal, { presupuesto }),
      // Stereo_cards arrastra ruido: con categorías (clcontinue) y desde gsroffset 0 para que
      // las páginas extra retomen con el desplazamiento que la API devuelva; respeta la reserva
      // para que sus rondas de clcontinue no dejen sin consulta al rescate ni a la rasterización.
      buscarPaginasCommons(op.fetch, 'filetype:bitmap deepcat:Stereo_cards', consulta, mitad, senal, { incluirCategorias: true, presupuesto, tope: maximoExtras, gsroffset: 0 }),
    ]);
    const anaglifos = resAnaglifos.paginas;
    // Compuerta por metadatos solo para las tarjetas: deepcat:Stereo_cards arrastra dorsos,
    // reversos, postales, verticales y la colección Wallach sin la colección Dennis. Las postales
    // sin categoría estéreo explícita pueden rescatarse si pasan la validación local sobre ~560 px.
    const tarjetasVistas = new Set<string>();
    const tarjetasUnicas: Obj[] = [];
    const aceptadas = new Set<number>();
    /** Tarjetas descartadas por el filtro (!ev.aceptar): directas y postales a validar. */
    let descartadasPorFiltro = 0;
    const postalesCandidatas: Array<{ indice: number; pagina: Obj; categorias: string[]; ancho: number | null; alto: number | null }> = [];
    const procesarTarjetas = (paginas: Obj[]): void => {
      for (const p of paginas) {
        const clave = claveDe(p);
        if (!clave || tarjetasVistas.has(clave)) continue; // dedup por pageid (o title) entre páginas
        tarjetasVistas.add(clave);
        const indice = tarjetasUnicas.length;
        tarjetasUnicas.push(p);
        const ii = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
        const categorias = categoriasDePagina(p);
        const ancho = typeof ii?.width === 'number' ? ii.width : null;
        const alto = typeof ii?.height === 'number' ? ii.height : null;
        const ev = evaluarFiltroMetadatos({ categorias, ancho, alto });
        if (ev.aceptar) aceptadas.add(indice);
        else {
          // Descartada por el filtro: cuenta para decidir si conviene pedir páginas extra,
          // tanto las descartadas directas como las postales que requieran validación local.
          descartadasPorFiltro++;
          if (ev.requiereValidacionLocal) postalesCandidatas.push({ indice, pagina: p, categorias, ancho, alto });
        }
      }
    };
    procesarTarjetas(resTarjetas.paginas);

    // Páginas extra de tarjetas: SOLO si el filtro descartó al menos una tarjeta y Commons tiene
    // más resultados, se apunta a reponer las descartadas hasta `mitad` con hasta
    // MAX_PAGINAS_EXTRA_TARJETAS páginas pedidas con el gsroffset devuelto por la API.
    // Sin descartes no se pide ninguna página extra, aunque falten resultados (así se conserva
    // el presupuesto y los resultados ya obtenidos). Las páginas extra no pueden consumir la
    // reserva RESERVA_POST_PAGINAS_EXTRA: su límite efectivo es `maximoExtras` y sus rondas de
    // clcontinue tampoco la superan. Una falla de red o HTTP en una página extra conserva lo ya
    // obtenido y corta el bucle sin fallar la búsqueda; un AbortError se propaga.
    const metaTarjetas = mitad;
    let siguienteOffset = resTarjetas.siguienteOffset;
    for (let extra = 0; extra < MAX_PAGINAS_EXTRA_TARJETAS
      && descartadasPorFiltro > 0
      && presupuesto.usadas < maximoExtras
      && aceptadas.size < metaTarjetas
      && siguienteOffset !== null && siguienteOffset > 0; extra++) {
      const gsrlimitExtra = Math.min(12, Math.max(1, metaTarjetas - aceptadas.size));
      let paginaExtra: PaginasCommons;
      try {
        paginaExtra = await buscarPaginasCommons(op.fetch, 'filetype:bitmap deepcat:Stereo_cards', consulta, gsrlimitExtra, senal, { incluirCategorias: true, presupuesto, tope: maximoExtras, gsroffset: siguienteOffset });
      } catch (e) {
        if (senal?.aborted || esErrorAborto(e)) throw e;
        break;
      }
      // Una página extra con categorías truncadas (clcontinue pendiente al cortar por
      // presupuesto o por el tope de rondas) no se puede filtrar con confianza: se descarta
      // completa (sin procesarTarjetas) y se corta el bucle de páginas extra.
      if (paginaExtra.categoriasIncompletas) break;
      procesarTarjetas(paginaExtra.paginas);
      siguienteOffset = paginaExtra.siguienteOffset;
    }

    // Rescate de postales: TOPE_POSTALES_RESCATE en total para toda la búsqueda (todas las
    // páginas juntas) y dentro del mismo presupuesto de consultas API.
    if (postalesCandidatas.length > 0) {
      const rescatadas = await rescatarPostales(op.fetch, postalesCandidatas, decodificar, senal, presupuesto);
      for (const idx of rescatadas) aceptadas.add(idx);
    }

    const tarjetasFiltradas = tarjetasUnicas.filter((_, i) => aceptadas.has(i));
    // Salida intercalada, deduplicada por pageid (o title) también entre anaglifos y tarjetas
    // (las categorías se superponen), y acotada al límite pedido.
    const salida: ResultadoNormalizado[] = [];
    const pares: Array<[ResultadoNormalizado, Obj]> = [];
    const vistasSalida = new Set<string>();
    const agregar = (pagina: Obj, forma: 'anaglifo_rojo_cian' | 'tarjeta'): void => {
      if (salida.length >= limite) return;
      const clave = claveDe(pagina);
      if (!clave || vistasSalida.has(clave)) return;
      vistasSalida.add(clave);
      const r = resultadoDe(pagina, ahora, 'foto_estereo', forma);
      if (r) { salida.push(r); pares.push([r, pagina]); }
    };
    for (let i = 0; i < Math.max(anaglifos.length, tarjetasFiltradas.length) && salida.length < limite; i++) {
      if (i < anaglifos.length) agregar(anaglifos[i], 'anaglifo_rojo_cian');
      if (i < tarjetasFiltradas.length) agregar(tarjetasFiltradas[i], 'tarjeta');
    }
    await rasterizarFotos(op.fetch, pares, senal, presupuesto);
    return salida;
  });
}
