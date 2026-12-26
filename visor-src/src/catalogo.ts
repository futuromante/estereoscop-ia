// Catálogo de objetos: se lee de catalogo/catalogo.json. Un objeto nuevo en el JSON aparece solo, sin tocar código.
import { etiquetaNoComercial, revisarLicencia, type TipoCatalogo, type MotivoRechazo, type Puntero } from './licencias';
import { camaraDesdePuntos } from './camara';
import type { ExtraExterno } from './fuentes/externo';
export type Vec3 = [number, number, number];

export interface Objeto {
  id: string;
  /** «libre» o «no_comercial»: lo fija el archivo de catálogo del que viene (catalogo.json o catalogo-nc.json). */
  catalogo?: TipoCatalogo;
  titulo: string;
  objeto: string | null;
  autor: string;
  credito: string | null;
  generado_por_ia: boolean;
  licencia: { verificacion?: string; nombre: string; texto: string; urls: string[] | null; api: string | null; consultado: string | null; atribucion_requerida: boolean; nota: string | null };
  atribucion: { texto: string; nota: string | null; avisos_marca: string[] | null };
  fuente: { proveedor: string; pagina: string | null; url_original: string; archivo: string | null; bytes: number | null; sha256: string | null };
  tarjeta: { titulo: string; campos: [string, string][] };
  vista: { azimut_grados: number; elevacion_grados: number; distancia_camara: number | null };
  luz: { esquema: string | null; luces: { nombre: string }[]; contraluz: string | null; visor?: LuzVisor };
  /** Piezas no comerciales: puntero a la fuente (se bajan en vivo). Sin copia propia. */
  puntero?: Puntero;
  /** Opcional, solo con puntero: encuadre inicial pedido (la cámara se calcula al cargar la pieza). */
  encuadre?: { azimut?: number; elevacion?: number; llenado?: number; mira?: number };
  /** Las piezas con `puntero` no traen cámara: se calcula al cargarlas (completarCamara). */
  camara_blender: {
    lente_mm: number; sensor_mm: number; ajuste_sensor: string; resolucion_por_vista_px: [number, number];
    disparidad_max_fraccion_ancho: number; margen_ventana: number; base: number; convergencia: number; distancia: number;
    clip_start: number; clip_end: number; centro: { posicion: Vec3; adelante: Vec3; arriba: Vec3 };
  };
  /** Solo las piezas libres: copia reducida embebida. Las no comerciales no tienen copia propia: llevan `puntero`. */
  copia_visor?: { archivo: string; bytes: number; sha256: string; triangulos: number; licencia_declarada?: string };
  /** Presente solo en piezas abiertas desde una fuente ajena (NASA, Smithsonian). */
  externo?: ExtraExterno;
}
/** Ajustes de iluminación propios de una pieza en el visor (opcionales: sin ellos rige la luz de siempre). */
export interface LuzVisor {
  entorno?: 'estudio' | null; intensidad_entorno?: number;
  hemisferio?: number; clave?: number; relleno?: number;
  /** Mostrar el material como metal (metalicidad 1, color de la textura base): para piezas cuyo GLB trae un material de dieléctrico con especular que no se ve metálico. */
  metal?: boolean; rugosidad_factor?: number; color_factor?: number; color_tinte?: [number, number, number];
  descripcion?: string;
}
export interface Catalogo { version: string; objetos: Objeto[] }
export interface CatalogoCombinado { catalogo: Catalogo; descartados: MotivoRechazo[]; hayNC: number }

const SOLO_LIBRE = import.meta.env.VITE_SOLO_LIBRE === '1';
export const CLAVE_CATALOGO = 'estereoscop-ia/catalogo@1';

const UN_ARCHIVO = import.meta.env.VITE_UN_ARCHIVO === '1';

/** Regla del proyecto: no se muestra ni se imprime un objeto sin autor ni licencia. */
export function tieneAtribucion(o: Objeto): boolean {
  return Boolean(o.autor?.trim() && o.licencia?.nombre?.trim() && o.atribucion?.texto?.trim());
}

/** Etiqueta visible de una pieza («No comercial · CC BY-NC-SA 4.0»); vacía si es libre. */
export function etiquetaUso(o: Objeto): string {
  return o.catalogo === 'no_comercial' ? etiquetaNoComercial(o.licencia.nombre) : '';
}

/**
 * Une el catálogo libre y el no comercial. Reglas: sin autor y licencia no entra; ND nunca entra; cada pieza debe estar
 * en el catálogo que le corresponde por su licencia; si el build es solo libre, el no comercial no se carga.
 * mostrarNC=false oculta las no comerciales sin descartarlas del conteo (hayNC).
 */
export function combinarCatalogos(libre: Catalogo, nc: Catalogo | null, mostrarNC: boolean, soloLibre = false): CatalogoCombinado {
  const descartados: MotivoRechazo[] = [];
  const aceptar = (cat: Catalogo | null, destino: TipoCatalogo): Objeto[] => {
    const out: Objeto[] = [];
    for (const o of cat?.objetos ?? []) {
      if (!tieneAtribucion(o)) { descartados.push({ id: o.id, motivo: 'sin autor, licencia o crédito' }); continue; }
      const errs = revisarLicencia(o, destino);
      if (errs.length) { descartados.push({ id: o.id, motivo: errs.join('; ') }); continue; }
      out.push({ ...o, catalogo: destino });
    }
    return out;
  };
  const libres = aceptar(libre, 'libre');
  const noCom = soloLibre ? [] : aceptar(nc, 'no_comercial');
  const objetos = mostrarNC ? [...libres, ...noCom] : libres;
  return { catalogo: { version: libre.version, objetos }, descartados, hayNC: noCom.length };
}

export function leerMostrarNC(): boolean {
  try {
    const raw = localStorage.getItem(CLAVE_CATALOGO);
    if (!raw) return true; // por defecto se muestran
    const j = JSON.parse(raw) as { mostrarNC?: unknown };
    return typeof j.mostrarNC === 'boolean' ? j.mostrarNC : true;
  } catch { return true; }
}
export function guardarMostrarNC(mostrar: boolean): void {
  try { localStorage.setItem(CLAVE_CATALOGO, JSON.stringify({ mostrarNC: mostrar })); } catch { /* sin almacenamiento */ }
}

/** Lee los dos catálogos crudos (el libre es obligatorio; el no comercial puede faltar o estar vacío). */
export async function leerCatalogos(): Promise<{ libre: Catalogo; nc: Catalogo | null }> {
  if (UN_ARCHIVO) {
    const m = await import('./embebido');
    return { libre: m.catalogo as unknown as Catalogo, nc: SOLO_LIBRE ? null : (m.catalogoNC as unknown as Catalogo) };
  }
  const r = await fetch('catalogo/catalogo.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`No pude leer el catálogo (${r.status})`);
  const libre = (await r.json()) as Catalogo;
  let nc: Catalogo | null = null;
  if (!SOLO_LIBRE) {
    try { const rn = await fetch('catalogo/catalogo-nc.json', { cache: 'no-cache' }); if (rn.ok) nc = (await rn.json()) as Catalogo; } catch { nc = null; }
  }
  return { libre, nc };
}

export async function cargarCatalogo(): Promise<CatalogoCombinado & { libre: Catalogo; nc: Catalogo | null }> {
  const { libre, nc } = await leerCatalogos();
  const c = combinarCatalogos(libre, nc, leerMostrarNC(), SOLO_LIBRE);
  for (const d of c.descartados) console.warn('Catálogo: se descarta', d.id, '—', d.motivo);
  return { ...c, libre, nc };
}

/** Tope de lo que se baja en vivo de una fuente (bytes). */
export const BYTES_MAX_PUNTERO = 80 * 1024 * 1024;

async function sha256Hex(b: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Baja una pieza no comercial EN VIVO desde su fuente. Solo en memoria: sin caché ni credenciales, nada se guarda.
 *  Si la fuente no permite CORS (o no responde) la pieza no se puede mostrar y se avisa. */
export async function cargarPuntero(o: Objeto, bajar: typeof fetch = fetch): Promise<ArrayBuffer> {
  const p = o.puntero; if (!p) throw new Error(`La pieza ${o.id} no tiene puntero`);
  let r: Response;
  try { r = await bajar(p.url_origen, { mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); }
  catch { throw new Error(`La fuente (${p.adaptador}) no permite bajar la pieza desde el navegador (CORS) o no responde; por ahora no se puede mostrar`); }
  if (!r.ok) throw new Error(`La fuente (${p.adaptador}) respondió ${r.status}`);
  const tope = p.bytes_max ?? BYTES_MAX_PUNTERO;
  const largo = Number(r.headers.get('content-length') ?? 0);
  if (largo > tope) throw new Error(`La pieza pesa ${(largo / 1048576).toFixed(0)} MB y el tope es ${(tope / 1048576).toFixed(0)} MB`);
  const buf = await r.arrayBuffer();
  if (buf.byteLength > tope) throw new Error(`La pieza pesa ${(buf.byteLength / 1048576).toFixed(0)} MB y el tope es ${(tope / 1048576).toFixed(0)} MB`);
  if (p.sha256 && (await sha256Hex(buf)) !== p.sha256) throw new Error('El archivo de la fuente cambió: su sha256 no coincide con el del puntero');
  return buf;
}

/** Cámara de una pieza con puntero, ya cargada: se calcula con sus vértices. */
export function completarCamara(o: Objeto, puntos: Float32Array): void {
  const e = o.encuadre ?? {};
  const { camara, vista } = camaraDesdePuntos(puntos, e.azimut ?? 20, e.elevacion ?? 15, e.llenado ?? 0.7, e.mira ?? 0.5);
  o.camara_blender = camara;
  o.vista = { azimut_grados: vista.azimut_grados, elevacion_grados: vista.elevacion_grados, distancia_camara: vista.distancia_camara };
}

export async function cargarModelo(o: Objeto): Promise<ArrayBuffer> {
  if (o.puntero) return cargarPuntero(o);
  const archivo = o.copia_visor?.archivo; if (!archivo) throw new Error(`La pieza ${o.id} no tiene copia ni puntero`);
  if (UN_ARCHIVO) {
    const m = await import('./embebido');
    return m.modelo(archivo);
  }
  const r = await fetch('catalogo/' + archivo);
  if (!r.ok) throw new Error(`No pude bajar el modelo ${o.id} (${r.status})`);
  return r.arrayBuffer();
}

/** URL de la licencia (o, si la fuente no declara versión, la página de la fuente). */
export function urlLicencia(o: Objeto): string | null {
  return o.licencia.urls?.[0] ?? o.fuente.pagina ?? o.licencia.api ?? null;
}

/** Pie de la hoja impresa: crédito completo, avisos de marca si hay, y una nota de vista si se pasa. */
export function pieImpresion(o: Objeto, notaVista = ''): string {
  const partes: string[] = [];
  const uso = etiquetaUso(o); if (uso) partes.push(uso + '.');
  partes.push(o.atribucion.texto);
  if (o.atribucion.nota) partes.push(o.atribucion.nota);
  if (o.atribucion.avisos_marca?.length) partes.push(...o.atribucion.avisos_marca);
  if (notaVista) partes.push(notaVista);
  return partes.join(' ');
}
