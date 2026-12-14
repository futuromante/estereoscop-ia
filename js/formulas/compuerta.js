// Compuerta de licencias del catálogo de Fórmulas: módulo puro, sin DOM ni red.
// La decisión final es la más estricta entre lo declarado en fuentes.json y lo
// que se calcula del SPDX de la licencia. Ante la duda, la fuente queda excluida.

const VEREDICTOS = ['libre', 'adaptable', 'solo_enlace', 'excluido'];
const RIGOR = { libre: 0, adaptable: 1, solo_enlace: 2, excluido: 3 };

function etiquetaLicencia(spdx) {
  const texto = String(spdx == null ? '' : spdx).trim();
  if (/^LicenseRef-terminos-/i.test(texto)) return 'formulas.catalogo.terminos.propios';
  const cc0 = texto.match(/^CC0(?:-(\d+(?:\.\d+)?))?$/i);
  if (cc0) return 'CC0 ' + (cc0[1] || '1.0');
  const ccby = texto.match(/^CC-BY(?:-SA)?(?:-(\d+(?:\.\d+)?))?$/i);
  if (ccby) return (/-sa-/i.test(texto) ? 'CC BY-SA ' : 'CC BY ') + (ccby[1] || '4.0');
  return texto || 'formulas.catalogo.licencia.sinVerificar';
}

function decisionPorLicencia(spdx) {
  const texto = String(spdx == null ? '' : spdx).trim();
  const partes = texto.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const etiqueta = etiquetaLicencia(texto);
  const resultado = (decision, motivo) => ({ decision, motivo, etiqueta });

  // El orden importa: ND es más estricto que NC, y NC más que BY.
  if (partes.includes('ND')) return resultado('excluido', 'formulas.catalogo.motivo.nd');
  if (/^LicenseRef-terminos-/i.test(texto)) {
    return resultado('solo_enlace', 'formulas.catalogo.motivo.terminos');
  }
  if (partes.includes('CC0') || partes.includes('PD') || partes.includes('PUBLICDOMAIN')) {
    return resultado('libre', 'formulas.catalogo.motivo.cc0');
  }
  if (partes.includes('NC')) return resultado('solo_enlace', 'formulas.catalogo.motivo.nc');
  if (partes.includes('BY')) {
    const motivo = partes.includes('SA')
      ? 'formulas.catalogo.motivo.ccbySA'
      : 'formulas.catalogo.motivo.ccby';
    return resultado('adaptable', motivo);
  }
  return resultado('excluido', 'formulas.catalogo.motivo.desconocida');
}

/** Evalúa una fuente del registro. Devuelve {decision, etiqueta, motivo}; fail closed. */
export function evaluarFuente(f) {
  const excluida = (motivo) => ({
    decision: 'excluido',
    etiqueta: etiquetaLicencia(f && f.licencia && f.licencia.spdx),
    motivo
  });
  if (!f || typeof f !== 'object' || Array.isArray(f)) {
    return excluida('formulas.catalogo.motivo.sinFuente');
  }
  if (!f.licencia || typeof f.licencia !== 'object' || Array.isArray(f.licencia)) {
    return excluida('formulas.catalogo.motivo.sinLicencia');
  }
  // La licencia sin verificar se nombra antes que la fuente desactivada: ambas
  // excluyen, pero la primera explica mejor por qué no se puede usar el dato.
  if (f.licencia.verificada !== true) {
    return excluida('formulas.catalogo.motivo.licenciaNoVerificada');
  }
  if (f.activo !== true) return excluida('formulas.catalogo.motivo.inactiva');
  if (!VEREDICTOS.includes(f.veredicto)) {
    return excluida('formulas.catalogo.motivo.sinVeredicto');
  }

  const calculada = decisionPorLicencia(f.licencia.spdx);
  const declarada = f.veredicto;
  const decision = RIGOR[declarada] >= RIGOR[calculada.decision] ? declarada : calculada.decision;
  const motivo = declarada !== calculada.decision && RIGOR[declarada] > RIGOR[calculada.decision]
    ? 'formulas.catalogo.motivo.declaracion'
    : calculada.motivo;
  return { decision, etiqueta: calculada.etiqueta, motivo };
}

/** Solo las decisiones admitidas por la compuerta: libre, adaptable y solo enlace. */
export function admitido(v) {
  return v === 'libre' || v === 'adaptable' || v === 'solo_enlace';
}

/** Las decisiones que autorizan a mostrar un enlace a contenido de la fuente. */
export function permiteEnlace(v) {
  return v === 'libre' || v === 'adaptable' || v === 'solo_enlace';
}

/** Cuenta las fuentes ya evaluadas (con .veredicto.decision). */
export function contarVeredictos(fuentesEvaluadas) {
  const salida = { mostrar: 0, soloEnlace: 0, excluidas: 0 };
  for (const fuente of Array.isArray(fuentesEvaluadas) ? fuentesEvaluadas : []) {
    const decision = fuente && fuente.veredicto && fuente.veredicto.decision;
    if (decision === 'libre' || decision === 'adaptable') salida.mostrar++;
    else if (decision === 'solo_enlace') salida.soloEnlace++;
    else salida.excluidas++;
  }
  return salida;
}
