// licencias-verificadas.ts — lista de licencias verificadas a mano contra la API del Smithsonian (api.si.edu, 6/12/2026).
// La compuerta la consulta solo cuando el volcado Open Access no trae el registro (los 3D de la Oficina de Programas de Digitalización, DPO, no están en el volcado). No lleva ninguna clave:
// la verificación se hizo fuera del visor y acá solo queda su resultado (registro, licencia, fecha y fuente).
// Evidencia: estereoscop-ia-espacial/verificaciones-licencia-si.json.

export interface LicenciaVerificada {
  /** Registro Open Access (api.si.edu) en el que se verificó la licencia. */
  registro: string;
  /** Id del paquete 3D (3d_package:…): es la clave de la consulta. */
  paquete: string;
  /** Título que consta en la fuente. */
  titulo_fuente: string;
  /** Título con el que el visor lo muestra, si difiere (p. ej. para no confundirlo con otro objeto). */
  titulo_visor?: string;
  unidad: string;
  licencia: 'CC0';
  spdx: 'CC0-1.0';
  /** Fecha de la verificación (AAAA-MM-DD). */
  verificado: string;
  /** Dónde se verificó (URL sin clave). */
  fuente: string;
}

export const LICENCIAS_VERIFICADAS: readonly LicenciaVerificada[] = [
  {
    registro: 'con-1620124231687-1620137436899-0',
    paquete: '3d_package:571330ee-71f5-4f81-b09e-ebb1ff0236d0',
    titulo_fuente: 'Chandra X-ray Observatory',
    unidad: 'SAO',
    licencia: 'CC0',
    spdx: 'CC0-1.0',
    verificado: '2026-12-06',
    fuente: 'https://api.si.edu/openaccess/api/v1.0/content/con-1620124231687-1620137436899-0',
  },
  {
    registro: 'ocd-1713373904763-1713473675619-0',
    paquete: '3d_package:414a42d3-7445-46c8-a57d-9418738ea167',
    titulo_fuente: 'Vela Pulsar',
    titulo_visor: 'Vela Pulsar',
    unidad: 'SAO',
    licencia: 'CC0',
    spdx: 'CC0-1.0',
    verificado: '2026-12-06',
    fuente: 'https://api.si.edu/openaccess/api/v1.0/content/ocd-1713373904763-1713473675619-0',
  },
];

/** Entrada verificada para un paquete 3D. La clave es el id del paquete: el documento del 3D trae el registro interno
 *  del Digitization Program Office (edanmdm:dpo_…), que no es el registro Open Access donde se verificó la licencia (campo `registro`). */
export function licenciaVerificada(paquete: string, lista: readonly LicenciaVerificada[] = LICENCIAS_VERIFICADAS): LicenciaVerificada | null {
  return lista.find((x) => x.paquete === paquete) ?? null;
}

/** Título con el que el visor muestra el paquete, si difiere del de la fuente. */
export function tituloVerificado(paquete: string, lista: readonly LicenciaVerificada[] = LICENCIAS_VERIFICADAS): string | null {
  return licenciaVerificada(paquete, lista)?.titulo_visor ?? null;
}
