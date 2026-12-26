// Clasificación de licencias del visor: «libre» (CC0, dominio público, CC BY, CC BY-SA), «no comercial» (CC BY-NC, CC BY-NC-SA)
// y «excluida» (cualquier ND, o una licencia que no se reconoce). Sin imports: también se carga desde Node (validar_catalogo.mjs).
export type ClaseLicencia = 'libre' | 'no_comercial' | 'excluida';
export type TipoCatalogo = 'libre' | 'no_comercial';

const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

/** ND (sin derivadas) nunca entra: se mira antes que cualquier otra cosa. */
export function esND(nombre: string): boolean {
  const n = norm(nombre);
  return /(^|[^A-Z])ND([^A-Z]|$)/.test(n) || n.includes('NODERIV');
}
export function esNC(nombre: string): boolean {
  const n = norm(nombre);
  return /(^|[^A-Z])NC([^A-Z]|$)/.test(n) || n.includes('NONCOMMERCIAL') || n.includes('NO COMERCIAL');
}
export function esSA(nombre: string): boolean {
  const n = norm(nombre);
  return /(^|[^A-Z])SA([^A-Z]|$)/.test(n) || n.includes('SHAREALIKE') || n.includes('COMPARTIR IGUAL');
}
const LIBRE = [/\bCC0\b/, /DOMINIO PUBLICO/, /PUBLIC DOMAIN/, /\bPDM\b/, /\bCC[ -]?BY\b/];

export function clasificarLicencia(nombre: string | null | undefined): ClaseLicencia {
  if (!nombre || !nombre.trim()) return 'excluida';
  if (esND(nombre)) return 'excluida';
  if (esNC(nombre)) return /\bCC\b/.test(norm(nombre)) ? 'no_comercial' : 'excluida';
  const n = norm(nombre);
  return LIBRE.some((r) => r.test(n)) ? 'libre' : 'excluida';
}

/** Etiqueta visible de las piezas no comerciales: «No comercial · CC BY-NC-SA 4.0». Vacía para las libres. */
export function etiquetaNoComercial(nombre: string): string {
  return clasificarLicencia(nombre) === 'no_comercial' ? `No comercial · ${nombre.trim()}` : '';
}

export interface MotivoRechazo { id: string; motivo: string }

/** Formatos que el visor sabe cargar en vivo desde una fuente (por ahora solo GLB). */
export const FORMATOS_PUNTERO = ['glb'];
/** Puntero a una pieza no comercial: el visor la baja en vivo de la fuente; no hay copia propia. */
export interface Puntero { adaptador: string; id_en_fuente: string; url_origen: string; formato: string; licencia_spdx: string; sha256?: string | null; bytes_max?: number | null; cors_verificado?: string }

/** «CC-BY-NC-SA-4.0» (SPDX) → «CC BY-NC-SA 4.0» a efectos de clasificar. */
export const nombreDesdeSpdx = (spdx: string): string => spdx.replace(/^CC-/, 'CC ').replace(/-(\d)/, ' $1');

const canon = (s: string): string => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const coincide = (a: string, b: string): boolean => canon(a).startsWith(canon(b)) || canon(b).startsWith(canon(a));

/** Reglas por pieza y por catálogo de destino. Devuelve los motivos de rechazo (vacío si entra).
 *  Libre: tiene copia reducida (copia_visor). No comercial: solo puntero a la fuente; una copia propia es motivo de rechazo. */
export function revisarLicencia(o: { id: string; licencia?: { nombre?: string }; copia_visor?: { licencia_declarada?: string } | null; puntero?: Partial<Puntero> | null }, destino: TipoCatalogo): string[] {
  const nombre = o.licencia?.nombre ?? '';
  const errores: string[] = [];
  if (esND(nombre)) { errores.push('licencia ND: nunca entra'); return errores; }
  const clase = clasificarLicencia(nombre);
  if (clase === 'excluida') errores.push(`licencia no reconocida: «${nombre}»`);
  else if (clase !== destino) errores.push(`la licencia «${nombre}» es ${clase === 'libre' ? 'libre' : 'no comercial'} y va en el catálogo ${clase === 'libre' ? 'libre' : 'no comercial'}, no en el ${destino === 'libre' ? 'libre' : 'no comercial'}`);
  if (destino === 'no_comercial') {
    if (o.copia_visor) errores.push('no comercial: solo se muestra desde la fuente, nunca como copia propia (no puede tener copia_visor)');
    const pu = o.puntero;
    if (!pu) errores.push('no comercial: falta el puntero a la fuente (adaptador, id_en_fuente, url_origen, formato, licencia_spdx, cors_verificado)');
    else {
      for (const k of ['adaptador', 'id_en_fuente', 'url_origen', 'formato', 'licencia_spdx', 'cors_verificado'] as const) if (!String(pu[k] ?? '').trim()) errores.push(`puntero sin ${k}`);
      if (pu.url_origen && !/^https:\/\//i.test(pu.url_origen)) errores.push('puntero: url_origen debe ser https');
      if (pu.formato && !FORMATOS_PUNTERO.includes(pu.formato.toLowerCase())) errores.push(`puntero: formato «${pu.formato}» no soportado (por ahora: ${FORMATOS_PUNTERO.join(', ')})`);
      if (pu.sha256 && !/^[0-9a-f]{64}$/.test(pu.sha256)) errores.push('puntero: sha256 mal formado');
      if (pu.licencia_spdx) {
        const cs = clasificarLicencia(nombreDesdeSpdx(pu.licencia_spdx));
        if (cs !== 'no_comercial') errores.push(`puntero: licencia_spdx «${pu.licencia_spdx}» no es una licencia no comercial reconocida`);
        else if (!coincide(nombreDesdeSpdx(pu.licencia_spdx), nombre)) errores.push('puntero: licencia_spdx no coincide con la licencia de la pieza');
      }
    }
  } else {
    if (o.puntero) errores.push('libre: las piezas libres llevan copia reducida, no puntero');
    if (!o.copia_visor) errores.push('libre: falta copia_visor');
    // Una derivada SA conserva la licencia original: la copia reducida se declara con esa misma licencia.
    if (esSA(nombre) && (o.copia_visor?.licencia_declarada ?? '').trim() !== nombre.trim()) {
      errores.push('licencia SA: la copia reducida debe declararse con la licencia original (copia_visor.licencia_declarada)');
    }
  }
  return errores;
}
