// adaptador.ts — contrato común de los adaptadores de fuentes ajenas.
// Las búsquedas devuelven resultados «busqueda»; resolver() los completa con archivos y licencia.

import type { Formato, ResultadoNormalizado } from './resultado';

export interface OpcionesBusqueda {
  limite?: number;
  senal?: AbortSignal;
}

export interface Adaptador {
  id: string;
  nombre: string;
  buscar(consulta: string, op?: OpcionesBusqueda): Promise<ResultadoNormalizado[]>;
  resolver(id: string, op?: OpcionesBusqueda): Promise<ResultadoNormalizado>;
}

/** Inyección de fetch: el llamador decide si hay red, cuándo hay clave y qué señal de cancelación va. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Sin acentos y en minúsculas, para comparar textos de fuentes ajenas. */
export function normalizarTexto(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Palabras significativas de una consulta (sin tildes ni signos). */
export function palabras(consulta: string): string[] {
  return normalizarTexto(consulta).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Solo se pasa la señal cuando existe: los pedidos simples no llevan opciones propias. */
export function initConSenal(senal?: AbortSignal): RequestInit | undefined {
  return senal ? { signal: senal } : undefined;
}

/**
 * GET de JSON con mensajes en castellano. Nunca incluye la URL en el error:
 * en la consulta de licencias esa URL lleva la clave del visitante.
 */
export async function leerJson<T>(
  fetch: Fetch,
  url: string,
  op?: { senal?: AbortSignal; mensajesPorEstado?: Record<number, string> },
): Promise<T> {
  const init = initConSenal(op?.senal);
  let resp: Response;
  try {
    resp = init ? await fetch(url, init) : await fetch(url);
  } catch {
    throw new Error('No se pudo consultar la fuente: falló la conexión.');
  }
  if (!resp.ok) {
    throw new Error(op?.mensajesPorEstado?.[resp.status] ?? `La fuente respondió con estado ${resp.status}.`);
  }
  try {
    return await resp.json() as T;
  } catch {
    throw new Error('La fuente devolvió una respuesta JSON inválida.');
  }
}

/** Extensión de una ruta a formato del contrato, o null si no es un formato previsto. */
export function formatoDeRuta(ruta: string): Formato | null {
  const nombre = ruta.split(/[?#]/)[0].split('/').pop() ?? '';
  const ext = nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : '';
  const formatos: Formato[] = ['glb', 'gltf', 'obj', 'stl', 'ply', '3ds', 'ldraw'];
  return formatos.find((f) => f === ext) ?? null;
}

/** Segmentos codificados por separado: los espacios y caracteres raros no rompen la URL. */
export function urlPorSegmentos(base: string, ruta: string): string {
  return base + ruta.split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

/**
 * Tamaño de un archivo por HEAD (Content-Length es cabecera CORS segura). null si la fuente no lo informa,
 * no permite CORS o falla la red: el tamaño es un dato de cortesía y nunca corta la búsqueda.
 */
export async function tamanoPorHead(fetch: Fetch, url: string, senal?: AbortSignal): Promise<number | null> {
  try {
    const resp = await fetch(url, { method: 'HEAD', ...(senal ? { signal: senal } : {}) });
    if (!resp.ok) return null;
    const n = Number(resp.headers.get('content-length'));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
