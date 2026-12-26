// federacion.ts — el módulo único de la búsqueda federada: qué fuentes hay, cómo se crean, cómo se exportan
// los resultados (JSONL, estereoscop-ia/resultado@1) y cómo se arma el enlace directo a un resultado.
// Unifica las dos implementaciones de la F0 (el visor y el harness de Sysadmin): los identificadores de fuente
// del harness se aceptan como alias.

import type { Adaptador, Fetch } from './adaptador';
import { crearAdaptadorNasa } from './nasa';
import { crearAdaptadorNasaScience } from './nasa-science';
import { crearAdaptadorSmithsonian } from './smithsonian';
import { crearAdaptadorCommons3D, crearAdaptadorCommonsFotos } from './commons';
import { crearAdaptadorSbn } from './sbn';
import { ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';

export interface FuenteFederada {
  id: string;
  nombre: string;
  tipo: 'modelo' | 'foto_estereo';
  /** Marcada por omisión en el panel. */
  activa: boolean;
  crear: (fetch: Fetch) => Adaptador;
}

export const FUENTES_FEDERADAS: readonly FuenteFederada[] = [
  { id: 'nasa-3d-resources', nombre: 'NASA 3D Resources', tipo: 'modelo', activa: true, crear: (fetch) => crearAdaptadorNasa({ fetch }) },
  { id: 'nasa-science', nombre: 'NASA Science', tipo: 'modelo', activa: true, crear: (fetch) => crearAdaptadorNasaScience({ fetch }) },
  { id: 'smithsonian-3d', nombre: 'Smithsonian 3D', tipo: 'modelo', activa: true, crear: (fetch) => crearAdaptadorSmithsonian({ fetch }) },
  { id: 'commons-3d', nombre: 'Commons 3D', tipo: 'modelo', activa: true, crear: (fetch) => crearAdaptadorCommons3D({ fetch }) },
  { id: 'pds-sbn', nombre: 'PDS Small Bodies', tipo: 'modelo', activa: true, crear: (fetch) => crearAdaptadorSbn({ fetch }) },
  { id: 'commons-fotos', nombre: 'Fotos estéreo (Commons)', tipo: 'foto_estereo', activa: false, crear: (fetch) => crearAdaptadorCommonsFotos({ fetch }) },
];

/** Identificadores del harness de Sysadmin (F0) → los del visor. */
export const ALIAS_FUENTES: Readonly<Record<string, string>> = {
  nasa: 'nasa-3d-resources',
  'nasa-github': 'nasa-3d-resources',
  smithsonian: 'smithsonian-3d',
  'nasa-science': 'nasa-science',
};

export function idCanonico(fuente: string): string {
  return ALIAS_FUENTES[fuente] ?? fuente;
}

export function crearFederacion(fetch: Fetch): Adaptador[] {
  return FUENTES_FEDERADAS.map((f) => f.crear(fetch));
}

export function nombreDeFuente(id: string): string {
  return FUENTES_FEDERADAS.find((f) => f.id === idCanonico(id))?.nombre ?? id;
}

/** Enlace directo: «#r=<fuente>~<id>» sobre la página actual (el id puede llevar «/», «:» y espacios). */
export function enlaceDirecto(base: string, r: Pick<ResultadoNormalizado, 'fuente' | 'id'>): string {
  const sinHash = base.split('#')[0];
  return `${sinHash}#r=${encodeURIComponent(r.fuente)}~${encodeURIComponent(r.id)}`;
}

/** URL pública fija del visor publicado: ahí viven los enlaces que se copian o se exportan. */
export const URL_PUBLICA_VISOR = 'https://futuromante.github.io/estereoscop-ia/visor/index.html';

/** Enlace canónico público: igual codificación que enlaceDirecto, pero siempre sobre la URL pública del visor. */
export function enlaceCanonico(r: Pick<ResultadoNormalizado, 'fuente' | 'id'>): string {
  return enlaceDirecto(URL_PUBLICA_VISOR, r);
}

export function leerEnlace(hash: string): { fuente: string; id: string } | null {
  const m = /(?:^#|&)r=([^~&]+)~([^&]+)/.exec(hash);
  if (!m) return null;
  try { return { fuente: idCanonico(decodeURIComponent(m[1])), id: decodeURIComponent(m[2]) }; } catch { return null; }
}

/** Una línea JSON por resultado, con el enlace canónico público y sin campos de uso interno.
 * El segundo parámetro quedó opcional por compatibilidad: se ignora, el enlace ya no depende de la página actual. */
export function aJsonl(resultados: ResultadoNormalizado[], _base?: string): string {
  return resultados.map((r) => JSON.stringify({ ...r, sha256: r.sha256 ?? null, esquema: ESQUEMA_RESULTADO, enlace: enlaceCanonico(r) })).join('\n') + (resultados.length ? '\n' : '');
}
