// Compuerta de licencias: decide qué fuentes se pueden mostrar y con qué etiqueta.
// Fail closed: ante cualquier duda, la fuente queda excluida.

function texto(valor) {
  return String(valor == null ? '' : valor).trim();
}

function spdx(lic) {
  return texto(lic && (lic.spdx || lic.id || lic.codigo));
}

function urlSegura(valor) {
  return /^https?:\/\//i.test(texto(valor));
}

function etiquetaCc(codigo) {
  // CC-BY-4.0 -> «CC BY 4.0»; CC-BY-SA-4.0 -> «CC BY-SA 4.0».
  // El guion se conserva entre BY y SA/NC/ND, como en el nombre oficial.
  const pedazos = codigo.split('-');
  const version = pedazos.pop();
  const nombre = pedazos.join('-').replace('-', ' ');
  return /^\d/.test(version) ? nombre + ' ' + version : nombre;
}

/**
 * Evalúa una licencia del registro de fuentes.
 * @param {object} lic objeto con spdx y verificada, u objeto vacío
 * @param {object} extra datos complementarios (atribucion)
 * @returns {{decision:'libre'|'solo_fuente'|'excluido', etiqueta:string, motivo:string}}
 */
export function evaluarLicencia(lic, extra = {}) {
  // Las etiquetas genéricas son claves de i18n: la vista las traduce al mostrarlas.
  const excluido = (motivo, etiqueta) => ({ decision: 'excluido', etiqueta: etiqueta || 'lugares.estado.excluido', motivo });

  if (!lic || typeof lic !== 'object' || lic.verificada !== true) {
    return excluido('sin verificar', 'lugares.estado.sin_verificar');
  }

  const codigo = spdx(lic);
  const mayusculas = codigo.toUpperCase();
  const texts = [
    texto(lic.texto && lic.texto.es),
    texto(lic.texto && lic.texto.en),
    texto(lic.tipo),
    texto(lic.reserva)
  ];

  // 1. Sin derivadas: ni siquiera como fuente citada.
  if (/\bND\b|NO[- ]?DERIV|SIN[- ]?DERIV/.test(mayusculas)) {
    return excluido('nd', 'lugares.estado.nd');
  }

  // 2. Reserva de derechos. El «©» se mira en el identificador, no en el texto
  //    de atribución (ODbL y CC BY lo usan legítimamente dentro del texto).
  if (mayusculas.includes('©') || /ALL RIGHTS RESERVED|TODOS LOS DERECHOS RESERVADOS/.test(mayusculas) ||
      texts.some((t) => /ALL RIGHTS RESERVED|TODOS LOS DERECHOS RESERVADOS/i.test(t))) {
    return excluido('reserva de derechos', 'lugares.estado.reserva');
  }

  // 3. No comercial: se puede citar como fuente, no reutilizar.
  //    Igual que la reserva de derechos, se mira también el texto de la licencia.
  if (/\bNC\b|NON-?COMMERCIAL|NO COMERCIAL|SIN FINES COMERCIALES/i.test(mayusculas) ||
      texts.some((t) => /\bNC\b|NON-?COMMERCIAL|NO COMERCIAL|SIN FINES COMERCIALES/i.test(t))) {
    return { decision: 'solo_fuente', etiqueta: etiquetaCc(codigo) || 'lugares.estado.nc', motivo: 'nc' };
  }

  // 4. Dominio público y CC0.
  if (/^CC0|CC0-?1\.0|PUBLIC DOMAIN|DOMINIO P[ÚU]BLICO|^PD[-_]/.test(mayusculas)) {
    const etiqueta = /^CC0/.test(mayusculas) ? 'CC0 1.0' : 'lugares.estado.dominio_publico';
    return { decision: 'libre', etiqueta, motivo: 'dominio publico' };
  }

  // 5. CC BY y CC BY-SA.
  if (/^CC-BY(-SA)?-\d/.test(mayusculas)) {
    return { decision: 'libre', etiqueta: etiquetaCc(codigo), motivo: 'cc-by' };
  }

  // 6. ODbL.
  if (mayusculas === 'ODBL-1.0') {
    return { decision: 'libre', etiqueta: 'ODbL 1.0', motivo: 'odbl' };
  }

  // 7. NASA 3D Resources: sin copyright, siempre que haya una URL que lo respalde.
  if (mayusculas === 'LICENSEREF-NASA-SIN-COPYRIGHT') {
    if (!urlSegura(lic.url)) return excluido('sin url', 'lugares.estado.nasa_sin_copyright');
    return { decision: 'libre', etiqueta: 'lugares.estado.nasa_sin_copyright', motivo: 'nasa sin copyright' };
  }

  // 8. Cada modelo trae su licencia: acá solo se puede citar la fuente.
  if (mayusculas === 'LICENSEREF-POR-MODELO') {
    return { decision: 'solo_fuente', etiqueta: 'lugares.estado.por_modelo', motivo: 'por modelo' };
  }

  // 9. Licencia propia con atribución obligatoria verificable.
  if (mayusculas.startsWith('LICENSEREF-ATRIBUCION-POR-PROVEEDOR')) {
    const atribucion = extra && extra.atribucion;
    if (Array.isArray(atribucion) && atribucion.length > 0) {
      return { decision: 'libre', etiqueta: 'lugares.estado.atribucion_proveedor', motivo: 'atribucion' };
    }
    return excluido('sin atribución', 'lugares.estado.atribucion_proveedor');
  }

  return excluido('licencia desconocida', texto(lic.spdx) || 'lugares.estado.desconocida');
}

/** Una decisión es admitida si permite mostrar la fuente (incluso solo como fuente). */
export function admitido(veredicto) {
  return Boolean(veredicto) &&
    (veredicto.decision === 'libre' || veredicto.decision === 'solo_fuente');
}
