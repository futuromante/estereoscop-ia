// resultado.ts — contrato de «una línea JSON por resultado» (JSONL), compatible en espíritu con rast.
// Sin dependencias: la validación se hace a mano para que el módulo también sirva desde Node.

export type Formato = 'glb' | 'gltf' | 'obj' | 'stl' | 'ply' | '3ds' | 'ldraw';

export interface Parte {
  url: string;
  formato: Formato;
  bytes: number | null;
  traslacion?: [number, number, number] | null;
  rotacion?: [number, number, number, number] | null;
  unidades?: string | null;
}

export interface ResultadoNormalizado {
  esquema: 'estereoscop-ia/resultado@1';
  nivel: 'busqueda' | 'resuelto';       // busqueda: lo que devuelve buscar(); resuelto: con archivos y licencia confirmados
  fuente: string;                        // 'nasa-3d-resources' | 'smithsonian-3d'
  id: string;                            // estable dentro de la fuente
  titulo: string;
  autor: string | null;
  licencia: { spdx: string | null; texto_original: string; url: string | null; verificada: boolean; origen: string };
  url_origen: string;                    // página humana de la fuente
  url_archivo: string | null;            // archivo principal (null si aún no se conoce)
  formato: Formato | null;
  tamano_bytes: number | null;
  partes?: Parte[];                      // si el modelo viene en varias piezas (Smithsonian Voyager)
  orientacion: 'y_arriba' | 'z_arriba' | null;
  miniatura: string | null;
  pedagogico: { descripcion: string | null; fecha: string | null; institucion: string | null };
  sha256?: string | null;
  avisos?: string[];                     // no afiliación / no respaldo
  ficcion_comercial?: boolean;
  /** 'modelo' (por omisión) o 'foto_estereo' (par fotográfico real, no un modelo 3D). */
  tipo?: 'modelo' | 'foto_estereo';
  /** Solo fotos: cómo viene el par en el archivo. verificacion_pendiente: la comprobación
   *  de deepcat falló en la fuente, así que la forma 'tarjeta' aún debe confirmarse. */
  foto?: { forma: 'anaglifo_rojo_cian' | 'tarjeta' | 'par_separado'; url_derecha?: string | null; verificacion_pendiente?: boolean };
  /** Clips de animación del modelo (null: todavía no se abrió; 0: no trae). */
  animaciones?: number | null;
  /** Enlace directo al resultado dentro del visor. */
  enlace?: string;
  consultado: string;                    // ISO 8601
}

export const ESQUEMA_RESULTADO = 'estereoscop-ia/resultado@1';

const FORMATOS: readonly string[] = ['glb', 'gltf', 'obj', 'stl', 'ply', '3ds', 'ldraw'];

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function esNumero(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function esNumeroONulo(x: unknown): boolean {
  return x === null || esNumero(x);
}

function esCadenaONulo(x: unknown): boolean {
  return x === null || typeof x === 'string';
}

function agregar(errores: string[], campo: string, motivo: string): void {
  errores.push(`${campo}: ${motivo}`);
}

/** Devuelve los errores de un resultado (vacío si está bien), sin ajv. */
export function validarResultado(x: unknown): string[] {
  const errores: string[] = [];
  if (!esObjeto(x)) {
    agregar(errores, 'raíz', 'debe ser un objeto');
    return errores;
  }
  const r = x;

  if (r.esquema !== ESQUEMA_RESULTADO) agregar(errores, 'esquema', `debe ser «${ESQUEMA_RESULTADO}»`);
  if (r.nivel !== 'busqueda' && r.nivel !== 'resuelto') agregar(errores, 'nivel', "debe ser 'busqueda' o 'resuelto'");
  for (const campo of ['fuente', 'id', 'titulo', 'url_origen', 'consultado']) {
    if (typeof r[campo] !== 'string') agregar(errores, campo, 'debe ser una cadena');
  }
  if (!esCadenaONulo(r.autor)) agregar(errores, 'autor', 'debe ser una cadena o null');

  if (!esObjeto(r.licencia)) {
    agregar(errores, 'licencia', 'debe ser un objeto');
  } else {
    const lic = r.licencia;
    if (!esCadenaONulo(lic.spdx)) agregar(errores, 'licencia.spdx', 'debe ser una cadena o null');
    if (typeof lic.texto_original !== 'string') agregar(errores, 'licencia.texto_original', 'debe ser una cadena');
    if (!esCadenaONulo(lic.url)) agregar(errores, 'licencia.url', 'debe ser una cadena o null');
    if (typeof lic.verificada !== 'boolean') agregar(errores, 'licencia.verificada', 'debe ser boolean');
    if (typeof lic.origen !== 'string') agregar(errores, 'licencia.origen', 'debe ser una cadena');
  }

  if (!esCadenaONulo(r.url_archivo)) agregar(errores, 'url_archivo', 'debe ser una cadena o null');
  if (r.formato !== null && (typeof r.formato !== 'string' || !FORMATOS.includes(r.formato))) {
    agregar(errores, 'formato', `debe ser null o uno de ${FORMATOS.join(', ')}`);
  }
  if (!esNumeroONulo(r.tamano_bytes)) agregar(errores, 'tamano_bytes', 'debe ser un número o null');

  if (r.partes !== undefined) {
    if (!Array.isArray(r.partes)) {
      agregar(errores, 'partes', 'debe ser un arreglo');
    } else {
      r.partes.forEach((p, i) => validarParte(p, `partes[${i}]`, errores));
    }
  }

  if (r.orientacion !== null && r.orientacion !== 'y_arriba' && r.orientacion !== 'z_arriba') {
    agregar(errores, 'orientacion', "debe ser 'y_arriba', 'z_arriba' o null");
  }
  if (!esCadenaONulo(r.miniatura)) agregar(errores, 'miniatura', 'debe ser una cadena o null');

  if (!esObjeto(r.pedagogico)) {
    agregar(errores, 'pedagogico', 'debe ser un objeto');
  } else {
    for (const campo of ['descripcion', 'fecha', 'institucion']) {
      if (!esCadenaONulo(r.pedagogico[campo])) agregar(errores, `pedagogico.${campo}`, 'debe ser una cadena o null');
    }
  }

  if (!esCadenaONulo(r.sha256)) agregar(errores, 'sha256', 'debe ser una cadena o null');
  if (r.avisos !== undefined) {
    if (!Array.isArray(r.avisos) || r.avisos.some((a) => typeof a !== 'string')) {
      agregar(errores, 'avisos', 'debe ser un arreglo de cadenas');
    }
  }
  if (r.tipo !== undefined && r.tipo !== 'modelo' && r.tipo !== 'foto_estereo') agregar(errores, 'tipo', "debe ser 'modelo' o 'foto_estereo'");
  if (r.foto !== undefined) {
    if (!esObjeto(r.foto) || !['anaglifo_rojo_cian', 'tarjeta', 'par_separado'].includes(String(r.foto.forma))) {
      agregar(errores, 'foto', 'forma desconocida');
    } else if (r.foto.verificacion_pendiente !== undefined && typeof r.foto.verificacion_pendiente !== 'boolean') {
      agregar(errores, 'foto.verificacion_pendiente', 'debe ser boolean');
    }
  }
  if (r.animaciones !== undefined && !esNumeroONulo(r.animaciones)) agregar(errores, 'animaciones', 'debe ser un número o null');
  if (r.enlace !== undefined && typeof r.enlace !== 'string') agregar(errores, 'enlace', 'debe ser una cadena');
  if (r.ficcion_comercial !== undefined && typeof r.ficcion_comercial !== 'boolean') {
    agregar(errores, 'ficcion_comercial', 'debe ser boolean');
  }

  return errores;
}

function validarParte(p: unknown, prefijo: string, errores: string[]): void {
  if (!esObjeto(p)) {
    agregar(errores, prefijo, 'debe ser un objeto');
    return;
  }
  if (typeof p.url !== 'string') agregar(errores, `${prefijo}.url`, 'debe ser una cadena');
  if (typeof p.formato !== 'string' || !FORMATOS.includes(p.formato)) {
    agregar(errores, `${prefijo}.formato`, `debe ser uno de ${FORMATOS.join(', ')}`);
  }
  if (!esNumeroONulo(p.bytes)) agregar(errores, `${prefijo}.bytes`, 'debe ser un número o null');
  if (!esVectorONulo(p.traslacion, 3)) agregar(errores, `${prefijo}.traslacion`, 'debe ser null o un vector de 3 números');
  if (!esVectorONulo(p.rotacion, 4)) agregar(errores, `${prefijo}.rotacion`, 'debe ser null o un cuaternión de 4 números');
  if (!esCadenaONulo(p.unidades)) agregar(errores, `${prefijo}.unidades`, 'debe ser una cadena o null');
}

function esVectorONulo(x: unknown, n: number): boolean {
  return x === null || (Array.isArray(x) && x.length === n && x.every(esNumero));
}

/** Serializa un resultado en una sola línea: los saltos de línea quedan escapados dentro del JSON. */
export function aLineaJsonl(r: ResultadoNormalizado): string {
  return JSON.stringify(r).replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

/** Interpreta una línea JSONL y valida el resultado; lanza Error con el motivo. */
export function deLineaJsonl(linea: string): ResultadoNormalizado {
  if (typeof linea !== 'string' || !linea.trim()) {
    throw new Error('JSONL vacío: se esperaba una línea con un resultado');
  }
  let datos: unknown;
  try {
    datos = JSON.parse(linea);
  } catch (e) {
    throw new Error(`JSONL inválido: ${(e as Error).message}`);
  }
  const errores = validarResultado(datos);
  if (errores.length > 0) throw new Error(`Resultado inválido: ${errores.join('; ')}`);
  return datos as ResultadoNormalizado;
}
