// compuerta.ts — clasificación fail closed de licencias de fuentes ajenas.
// Ante la duda, excluye: nunca reduce ni copia un modelo sin licencia reconocida.

export type Decision = 'libre' | 'solo_fuente' | 'excluido';

export interface Veredicto {
  decision: Decision;
  puedeReducir: boolean;
  puedeCopiar: boolean;
  etiqueta: string;
  motivo: string;
  spdx: string | null;
}

type TipoLibre = 'cc0' | 'pd' | 'by' | 'by-sa';

const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

const ND = /(^|[^A-Z])ND([^A-Z]|$)/;
const NC = /(^|[^A-Z])NC([^A-Z]|$)/;
const SA = /(^|[^A-Z])SA([^A-Z]|$)/;

function tieneND(n: string): boolean {
  return ND.test(n) || n.includes('NODERIV') || n.includes('SIN DERIVADAS') || n.includes('SINDERIVADAS');
}

function tieneNC(n: string): boolean {
  return NC.test(n) || n.includes('NONCOMMERCIAL') || n.includes('NO COMERCIAL');
}

function tieneSA(n: string): boolean {
  return SA.test(n) || n.includes('SHAREALIKE') || n.includes('COMPARTIR IGUAL');
}

function tieneCC(n: string): boolean {
  return /\bCC\b/.test(n) || n.includes('CREATIVE COMMONS');
}

function tieneReserva(n: string): boolean {
  return n.includes('ALL RIGHTS RESERVED') ||
    n.includes('TODOS LOS DERECHOS RESERVADOS') ||
    n.includes('USAGE CONDITIONS APPLY') ||
    n.includes('USO CON CONDICIONES') ||
    n.includes('©') ||
    n.includes('(C)');
}

function tipoLibre(n: string): TipoLibre | null {
  if (/\bCC0\b/.test(n)) return 'cc0';
  if (n.includes('LICENSEREF-NASA-PD') || n.includes('LICENSEREF-NASA-MEDIA') ||
      n.includes('SIN COPYRIGHT') || n.includes('WITHOUT COPYRIGHT') ||
      n.includes('PUBLIC DOMAIN') || n.includes('DOMINIO PUBLICO') || n.includes('CC-PDDC') || /\bPDM\b/.test(n)) {
    return 'pd';
  }
  const esBY = /\bCC[ -]?BY\b/.test(n) || n.includes('CREATIVE COMMONS ATTRIBUTION');
  if (esBY) return tieneSA(n) ? 'by-sa' : 'by';
  return null;
}

function excluido(motivo: string, spdx: string | null): Veredicto {
  return { decision: 'excluido', puedeReducir: false, puedeCopiar: false, etiqueta: '', motivo, spdx };
}

/**
 * Decide si una licencia permite reducir y copiar el modelo.
 * Fail closed: SPDX manda cuando viene, pero ND, NC o reserva de derechos en cualquiera de los dos gana.
 */
export function evaluarLicencia(
  lic: { spdx?: string | null; texto_original?: string | null },
  extra?: { ficcion_comercial?: boolean },
): Veredicto {
  const spdx = typeof lic.spdx === 'string' && lic.spdx.trim() ? lic.spdx.trim() : null;
  const texto = typeof lic.texto_original === 'string' ? lic.texto_original : '';
  const ns = norm(spdx ?? '');
  const nt = norm(texto);
  const n = ns || nt;

  // 1. Ficción comercial: se corta antes de mirar cualquier licencia.
  if (extra?.ficcion_comercial === true) return excluido('ficción comercial', spdx);

  // 2-3. ND en el SPDX o en el texto (el texto contradictorio gana).
  if (tieneND(ns) || tieneND(nt)) {
    return excluido('licencia ND (sin derivadas)', spdx);
  }

  // 4. Reserva de derechos en cualquiera de los dos: excluye aunque el otro diga CC BY o CC0.
  if (tieneReserva(ns) || tieneReserva(nt)) {
    return excluido('derechos reservados o uso con condiciones sin licencia libre reconocida', spdx);
  }

  const libre = tipoLibre(n);

  // 5. NC en cualquiera de los dos con CC: se muestra, pero no se reduce ni se copia.
  if ((tieneNC(ns) || tieneNC(nt)) && (tieneCC(ns) || tieneCC(nt))) {
    const licenciaNC = tieneNC(ns) ? spdx! : tieneNC(nt) ? texto : (spdx ?? texto);
    const etiqueta = `No comercial · ${licenciaNC.trim()} · desde la fuente`;
    return {
      decision: 'solo_fuente',
      puedeReducir: false,
      puedeCopiar: false,
      etiqueta,
      motivo: 'licencia no comercial: solo desde la fuente',
      spdx,
    };
  }

  // 6. Licencias libres reconocidas.
  if (libre) {
    const etiqueta = libre === 'by' ? 'CC BY 4.0'
      : libre === 'by-sa' ? 'CC BY-SA 4.0 (derivadas con la misma licencia)' : '';
    return {
      decision: 'libre',
      puedeReducir: true,
      puedeCopiar: true,
      etiqueta,
      motivo: 'licencia libre reconocida',
      spdx,
    };
  }

  // 7. Todo lo demás, vacío o null: afuera.
  return excluido('licencia ilegible o desconocida', spdx);
}

/** Un veredicto admite el modelo si no está excluido (incluye las licencias solo de fuente). */
export function admitido(v: Veredicto): boolean {
  return v.decision !== 'excluido';
}
