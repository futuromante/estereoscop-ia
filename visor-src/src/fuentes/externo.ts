// externo.ts — adapta un resultado de fuente ajena a la ficha y la escena del visor.
// Sin DOM ni red: solo transforma datos ya verificados por la compuerta de licencias.
import type { LuzVisor, Objeto } from '../catalogo';
import { admitido, type Decision, type Veredicto } from './compuerta';
import { camaraAutomatica } from './encuadre';
import type { ResultadoNormalizado } from './resultado';

/** Datos propios de una fuente ajena que la ficha muestra aparte del catálogo propio. */
export interface ExtraExterno {
  fuenteNombre: string;
  decision: Decision;
  etiqueta: string;
  institucion: string | null;
  fecha: string | null;
  descripcion: string | null;
  formato: string;
  tamano_bytes: number | null;
  /** Fotos estéreo reales: cómo se obtuvieron las dos vistas. */
  foto?: { forma: 'anaglifo_rojo_cian' | 'tarjeta' | 'par_separado'; confianza: number | null; manual?: boolean };
  /** Clips de animación que trae el modelo (no se reproducen). */
  animaciones?: number;
  /** Descripción breve en castellano de Wikidata (solo con coincidencia exacta del título). */
  wikidata?: { id: string; etiqueta: string; descripcion: string; url: string };
}

const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

const NC = /(^|[^A-Z])NC([^A-Z]|$)/;
const SA = /(^|[^A-Z])SA([^A-Z]|$)/;

function textoDe(r: ResultadoNormalizado): string {
  return norm(`${r.licencia.spdx ?? ''} ${r.licencia.texto_original ?? ''}`);
}

function esCC0(n: string): boolean {
  return /\bCC0\b/.test(n);
}

function esDominioPublico(n: string): boolean {
  return n.includes('LICENSEREF-NASA-PD') ||
    n.includes('LICENSEREF-NASA-MEDIA') ||
    n.includes('SIN COPYRIGHT') ||
    n.includes('WITHOUT COPYRIGHT') ||
    n.includes('PUBLIC DOMAIN') ||
    n.includes('DOMINIO PUBLICO') ||
    n.includes('CC-PDDC') ||
    /\bPDM\b/.test(n);
}

function esNC(n: string): boolean {
  return NC.test(n) || n.includes('NONCOMMERCIAL') || n.includes('NO COMERCIAL');
}

function esSA(n: string): boolean {
  return SA.test(n) || n.includes('SHAREALIKE') || n.includes('COMPARTIR IGUAL');
}

function esBY(n: string): boolean {
  return /\bCC[ -]?BY\b/.test(n) || n.includes('CREATIVE COMMONS ATTRIBUTION');
}

function versionDe(n: string): string {
  const m = n.match(/(\d+\.\d+)/);
  return m ? m[1] : '4.0';
}

function nombreFuente(r: ResultadoNormalizado): string {
  if (r.fuente === 'nasa-3d-resources') return 'NASA 3D Resources';
  if (r.fuente === 'nasa-science') return 'NASA Science 3D Resources';
  if (r.fuente === 'smithsonian-3d') return 'Smithsonian 3D';
  return r.fuente;
}

/** Nombre legible de la licencia; para NC conserva «NC» para que la ficha muestre «No comercial · …». */
export function nombreLicencia(r: ResultadoNormalizado): string {
  const n = textoDe(r);
  if (esCC0(n)) return 'CC0 1.0';
  if (esDominioPublico(n)) {
    return r.fuente === 'nasa-3d-resources' || r.fuente === 'nasa-science'
      ? 'Dominio público (NASA, sin copyright)'
      : 'Dominio público';
  }
  if (esBY(n)) {
    const variante = esNC(n) ? '-NC' : '';
    const compartir = esSA(n) ? '-SA' : '';
    return `CC BY${variante}${compartir} ${versionDe(n)}`;
  }
  const texto = r.licencia.texto_original.trim();
  if (texto) return texto;
  const spdx = r.licencia.spdx?.trim();
  return spdx ?? '';
}

function fuenteLegible(r: ResultadoNormalizado): string {
  return nombreFuente(r);
}

/** Luz de estudio compensada por el albedo: los modelos oscuros reciben más luz y los claros, menos. */
export function luzExterna(albedo: number): LuzVisor {
  const a = Number.isFinite(albedo) ? Math.min(1, Math.max(0, albedo)) : 0.5;
  const factor = a > 0.55 ? Math.max(0.5, 0.55 / a)
    : a < 0.12 ? Math.min(1.6, 0.12 / Math.max(a, 0.03))
    : 1;
  return {
    entorno: 'estudio',
    intensidad_entorno: 0.45 * factor,
    hemisferio: 0.9 * factor,
    clave: 1.8 * factor,
    relleno: 0.6 * factor,
    descripcion: `Luz de estudio ajustada al albedo (≈ ${Math.round(a * 100)} %)`,
  };
}

function factorLegible(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString('es-AR', { maximumFractionDigits: 1 });
}

export interface OpcionesExterno {
  albedo?: number;
  exageracion?: number;
  /** Se quitó la base maciza del archivo para imprimir. */
  baseRecortada?: boolean;
  foto?: { forma: 'anaglifo_rojo_cian' | 'tarjeta' | 'par_separado'; confianza: number | null; manual?: boolean };
  animaciones?: number;
  /** Pendiente regional restada (grados), si el mosaico era sobre todo un plano inclinado. */
  pendienteQuitada?: number;
}

/** Convierte un resultado admitido en una pieza del visor, con los datos extra de la fuente. */
export function resultadoAObjeto(
  r: ResultadoNormalizado,
  v: Veredicto,
  tamano: [number, number, number],
  op: OpcionesExterno = {},
): Objeto & { externo: ExtraExterno } {
  if (!admitido(v)) throw new Error(`El modelo «${r.titulo}» está excluido por licencia: ${v.motivo}.`);

  const nombre = nombreLicencia(r);
  const n = textoDe(r);
  const requiereAtribucion = !(esCC0(n) || esDominioPublico(n));
  const autor = r.autor ?? fuenteLegible(r);
  const externo: ExtraExterno = {
    fuenteNombre: fuenteLegible(r),
    decision: v.decision,
    etiqueta: v.etiqueta,
    institucion: r.pedagogico.institucion,
    fecha: r.pedagogico.fecha,
    descripcion: r.pedagogico.descripcion,
    formato: r.formato ?? (op.foto ? 'imagen' : ''),
    tamano_bytes: r.tamano_bytes,
    ...(op.foto ? { foto: op.foto } : {}),
    ...(op.animaciones !== undefined ? { animaciones: op.animaciones } : {}),
  };

  const campos: [string, string][] = [['Fuente', externo.fuenteNombre]];
  if (externo.institucion) campos.push(['Institución', externo.institucion]);
  if (externo.fecha) campos.push(['Fecha', externo.fecha]);
  campos.push(['Licencia', nombre]);

  const notas: string[] = [];
  if (esBY(n) && esSA(n)) notas.push('Cualquier derivada se comparte con la misma licencia.');
  if (op.foto) notas.push(op.foto.forma === 'anaglifo_rojo_cian'
    ? 'Foto estéreo real: el anaglifo se separó en dos vistas grises (rojo = ojo izquierdo, cian = ojo derecho).'
    : op.foto.manual === true
      ? 'Foto estéreo real: las dos vistas se recortaron manualmente.'
      : `Foto estéreo real: la tarjeta se cortó automáticamente en dos vistas${op.foto.confianza !== null ? ` (coincidencia ${factorLegible(op.foto.confianza * 100)} %)` : ''}.`);
  if (op.baseRecortada) notas.push('Sin la base maciza del archivo para imprimir: se ve solo la superficie.');
  if (op.pendienteQuitada !== undefined) notas.push(`Nivelado: se restó la pendiente regional (${factorLegible(op.pendienteQuitada)}°) para que se lea el relieve local.`);
  if (op.exageracion !== undefined && op.exageracion > 1) {
    notas.push(`Relieve exagerado ×${factorLegible(op.exageracion)} (vertical) para leerlo en estéreo.`);
  }

  return {
    id: `ext:${r.fuente}:${r.id}`,
    catalogo: v.decision === 'solo_fuente' ? 'no_comercial' : 'libre',
    titulo: r.titulo,
    objeto: null,
    autor,
    credito: null,
    generado_por_ia: false,
    licencia: {
      nombre,
      texto: r.licencia.texto_original,
      urls: r.licencia.url ? [r.licencia.url] : null,
      api: null,
      consultado: r.consultado,
      atribucion_requerida: requiereAtribucion,
      nota: null,
    },
    atribucion: {
      texto: `“${r.titulo}”, ${autor}. ${fuenteLegible(r)}. ${nombre}. Archivo original mostrado desde la fuente, sin copia propia.`,
      nota: notas.length ? notas.join(' ') : null,
      avisos_marca: r.avisos ?? null,
    },
    fuente: {
      proveedor: fuenteLegible(r),
      pagina: r.url_origen,
      url_original: r.url_origen,
      archivo: r.url_archivo,
      bytes: r.tamano_bytes,
      sha256: r.sha256 ?? null,
    },
    tarjeta: { titulo: r.titulo, campos },
    vista: { azimut_grados: 35, elevacion_grados: 20, distancia_camara: null },
    luz: {
      esquema: null,
      luces: [],
      contraluz: null,
      visor: op.albedo === undefined
        ? { entorno: 'estudio', intensidad_entorno: 0.7, descripcion: 'Luz de estudio genérica (objeto de fuente ajena)' }
        : luzExterna(op.albedo),
    },
    camara_blender: camaraAutomatica(tamano),
    copia_visor: { archivo: r.url_archivo ?? '', bytes: r.tamano_bytes ?? 0, sha256: r.sha256 ?? '', triangulos: 0 },
    externo,
  };
}
