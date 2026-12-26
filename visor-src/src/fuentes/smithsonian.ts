// smithsonian.ts — adaptador de Smithsonian 3D con licencia del volcado Open Access en S3 (sin clave).
// El id `3d_package:<uuid>` viaja literal en las URLs: codificar los dos puntos da un 301 sin CORS.

import type { Adaptador, Fetch } from './adaptador';
import { formatoDeRuta, initConSenal, leerJson, normalizarTexto, palabras } from './adaptador';
import { ESQUEMA_RESULTADO, type Parte, type ResultadoNormalizado } from './resultado';
import { ordenarPorPuntaje } from './ranking';
import { licenciaVerificada, tituloVerificado, LICENCIAS_VERIFICADAS, type LicenciaVerificada } from './licencias-verificadas';

type Obj = Record<string, any>;

const BASE_3D = 'https://3d-api.si.edu/';
const DOCUMENTO_BASE = `${BASE_3D}content/document/`;
const OPEN_ACCESS_BASE = 'https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/';
const LICENCIA_URL = 'https://www.si.edu/openaccess/faq';
const LICENCIA_TEXTO = 'CC0 (Smithsonian Open Access, usage.access del volcado)';
const AVISO = 'Sin afiliación con el Smithsonian ni respaldo de su parte; CC0 no cubre su nombre ni su logo.';
const AUTOR_DESCONOCIDO = 'Autor no informado por la fuente';
const PREFIJO = '3d_package:';
const CALIDAD: Record<string, number> = { Medium: 0, Low: 1, High: 2, Thumb: 3 };
const CONCURRENCIA = 4;
const LIMITE_POR_DEFECTO = 12;
const ORIGEN_ERROR = 'sin verificar: error de red al consultar el volcado Open Access';

/** Carpetas alternativas del volcado: se prueban en orden y después el prefijo tal cual. */
const ALIAS_UNIDADES: Record<string, string[]> = {
  nmnhinvertebratezoology: ['nmnhinv'],
  nmnhpaleobiology: ['nmnhpaleo'],
  nmnhanthropology: ['nmnhanthro'],
  nmnhmineralsciences: ['nmnhminsci'],
  nmnhentomology: ['nmnhento'],
  nmnhvz: ['nmnhbirds', 'nmnhfishes', 'nmnhherps', 'nmnhmammals'],
  nmnhvertebratezoology: ['nmnhbirds', 'nmnhfishes', 'nmnhherps', 'nmnhmammals'],
  nmnhbotany: ['nmnhbotany'],
};

interface InfoLicencia {
  licencia: ResultadoNormalizado['licencia'];
  pedagogico: ResultadoNormalizado['pedagogico'];
  url_origen: string | null;
}

interface Verificacion {
  info: InfoLicencia;
  documento: Obj;
  /** Solo los resultados definitivos (incluso los negativos) se guardan en caché. */
  definitivo: boolean;
}

interface Paquete {
  id: string;
  titulo: string;
  glb: Obj | null;
  miniatura: Obj | null;
}

export interface OpcionesSmithsonian {
  fetch: Fetch;
  ahora?: () => Date;
  /** Licencias verificadas a mano que se consultan si el volcado no trae el registro (por defecto, la lista del visor). */
  verificadas?: readonly LicenciaVerificada[];
}

function pedagogicoVacio(): ResultadoNormalizado['pedagogico'] {
  return { descripcion: null, fecha: null, institucion: null };
}

function sinVerificar(origen = 'sin verificar: licencia no confirmada en el volcado Open Access'): InfoLicencia {
  return {
    licencia: { spdx: null, texto_original: '', url: null, verificada: false, origen },
    pedagogico: pedagogicoVacio(),
    url_origen: null,
  };
}

/** Miniatura del documento Voyager: metas[].images, Thumb primero y Low después. La búsqueda no siempre la trae. */
export function miniaturaDelDocumento(documento: Obj, baseDocumento: string): string | null {
  const metas = Array.isArray(documento?.metas) ? documento.metas : [];
  for (const calidad of ['Thumb', 'Low']) {
    for (const m of metas) {
      const imagenes = Array.isArray(m?.images) ? m.images : [];
      for (const img of imagenes.filter((i: Obj) => i?.quality === calidad && typeof i?.uri === 'string')) {
        try { const u = urlAbsoluta(img.uri, baseDocumento); if (u) return u; } catch { /* URL inválida: se prueba la siguiente */ }
      }
    }
  }
  return null;
}

/** Último tramo de una ruta, sin ?/# y decodificado; null si la codificación está rota. */
function nombreDeRuta(ruta: string): string | null {
  try { return decodeURIComponent(ruta.split(/[?#]/)[0].split('/').pop() ?? ''); } catch { return null; }
}

/** Bytes del archivo elegido según el documento Voyager (byteSize del asset con el mismo nombre). */
export function bytesDelDocumento(documento: Obj, urlArchivo: string | null): number | null {
  if (!urlArchivo) return null;
  const nombre = nombreDeRuta(urlArchivo);
  if (!nombre) return null;
  const modelos = Array.isArray(documento?.models) ? documento.models : [];
  for (const m of modelos) {
    for (const d of Array.isArray(m?.derivatives) ? m.derivatives : []) {
      for (const a of Array.isArray(d?.assets) ? d.assets : []) {
        if (typeof a?.uri === 'string' && nombreDeRuta(a.uri) === nombre) return numero(a.byteSize);
      }
    }
  }
  return null;
}

/** Algunos títulos traen marcas HTML (<em>…</em>): se muestran como texto. */
function sinEtiquetas(x: unknown): unknown {
  if (typeof x !== 'string') return x;
  return x.replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function cadena(x: unknown): string | null {
  return typeof x === 'string' && x.trim() ? x : null;
}

function numero(x: unknown): number | null {
  if (typeof x === 'number' && Number.isFinite(x)) return x;
  if (typeof x === 'string' && x.trim() !== '') {
    const n = Number(x);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function vector(x: unknown, n: 3): [number, number, number] | null;
function vector(x: unknown, n: 4): [number, number, number, number] | null;
function vector(x: unknown, n: number): number[] | null {
  return Array.isArray(x) && x.length === n && x.every((v) => typeof v === 'number' && Number.isFinite(v))
    ? x as number[]
    : null;
}

function tieneDatos(p: ResultadoNormalizado['pedagogico']): boolean {
  return Boolean(p.descripcion || p.fecha || p.institucion);
}

/** URL absoluta; `base` puede ser la raíz de la API o la carpeta de un documento. */
function urlAbsoluta(uri: string, base: string): string {
  try {
    return new URL(uri, base).toString();
  } catch {
    return uri;
  }
}

function filasDe(datos: Obj): Obj[] {
  const filas = datos?.data ?? datos?.results ?? datos?.response?.docs ?? datos?.rows ?? datos?.response?.rows;
  return Array.isArray(filas) ? filas : [];
}

function notaDe(notas: unknown): string | null {
  if (!Array.isArray(notas)) return null;
  const nota = notas.find((n: Obj) => n && (n.label === 'Brief Description' || n.label === 'Summary'));
  if (!nota) return null;
  return cadena(nota.content ?? nota.note ?? nota.text);
}

function fechaDe(freetext: Obj): string | null {
  const fechas = freetext?.date;
  if (!Array.isArray(fechas) || fechas.length === 0) return null;
  const primera = fechas[0];
  return typeof primera === 'string' ? cadena(primera) : cadena(primera?.content);
}

/** Pedagogía de una fila del volcado Open Access (la del edanEntry embebido está desactualizada). */
function pedagogicoDe(registro: Obj): ResultadoNormalizado['pedagogico'] {
  const texto = registro?.freetext ?? {};
  const dnr = registro?.descriptiveNonRepeating ?? {};
  return {
    descripcion: notaDe(texto.notes),
    fecha: fechaDe(texto),
    institucion: cadena(dnr.data_source),
  };
}

function mejorCalidad(actual: Obj | null, candidata: Obj): Obj {
  if (!actual) return candidata;
  const ranking = (x: Obj) => CALIDAD[x?.quality] ?? 99;
  return ranking(candidata) < ranking(actual) ? candidata : actual;
}

/** Para la miniatura manda Thumb y solo después Low (al revés que para el GLB). */
function mejorMiniatura(actual: Obj | null, candidata: Obj): Obj {
  if (!actual) return candidata;
  const ranking = (x: Obj) => x?.quality === 'Thumb' ? 0 : x?.quality === 'Low' ? 1 : 99;
  return ranking(candidata) < ranking(actual) ? candidata : actual;
}

/** Elige la derivada Web3D de mejor calidad (Medium > Low > High > Thumb) cuyo asset sea un modelo. */
function mejorWeb3D(derivadas: unknown): Obj | null {
  if (!Array.isArray(derivadas)) return null;
  let mejor: Obj | null = null;
  for (const d of derivadas) {
    if (!d || d.usage !== 'Web3D') continue;
    const uri = cadena(Array.isArray(d.assets) ? d.assets[0]?.uri : null);
    const formato = uri ? formatoDeRuta(uri) : null;
    if (formato !== 'glb' && formato !== 'gltf') continue;
    mejor = mejorCalidad(mejor, d);
  }
  return mejor;
}

function prefijoDe(edanRecordId: string): string {
  const partes = String(edanRecordId ?? '').split(':');
  const cola = partes.length > 1 ? partes.slice(1).join(':') : partes[0];
  return String(cola).split('_')[0].toLowerCase();
}

/** Carpetas del volcado a probar, en orden: los alias y después el prefijo tal cual. */
export function candidatasDe(edanRecordId: string): string[] {
  const prefijo = prefijoDe(edanRecordId);
  if (!prefijo || prefijo === 'dpo') return [];
  const alias = ALIAS_UNIDADES[prefijo];
  if (!Array.isArray(alias)) return [prefijo];
  return [...new Set([...alias, prefijo])];
}

async function sha1Hex(texto: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('crypto.subtle no está disponible para calcular el shard de Open Access');
  }
  const resumen = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(resumen), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function crearAdaptadorSmithsonian({ fetch, ahora = () => new Date(), verificadas = LICENCIAS_VERIFICADAS }: OpcionesSmithsonian): Adaptador {
  const verificaciones = new Map<string, Verificacion>();
  const busquedas = new Map<string, ResultadoNormalizado>();

  /** Si el volcado Open Access no trae el registro, se consulta la lista de licencias verificadas (clave: el id del paquete 3D). */
  function dePorLista(id: string, documento: Obj): Verificacion | null {
    const v = licenciaVerificada(id, verificadas);
    if (!v) return null;
    const definitiva: Verificacion = {
      info: {
        licencia: {
          spdx: v.spdx,
          texto_original: `${v.licencia} (Smithsonian, verificada el ${v.verificado} en la fuente indicada)`,
          url: LICENCIA_URL,
          verificada: true,
          origen: `lista de licencias verificadas: ${v.fuente} (${v.verificado})`,
        },
        pedagogico: { descripcion: null, fecha: null, institucion: v.unidad === 'SAO' ? 'Smithsonian Astrophysical Observatory (SAO)' : v.unidad },
        url_origen: null,
      },
      documento,
      definitivo: true,
    };
    verificaciones.set(id, definitiva);
    return definitiva;
  }

  /** Un shard ausente no es un error: significa que esa carpeta no tiene la fila. */
  async function textoDelVolcado(url: string, senal?: AbortSignal): Promise<string | null> {
    const init = initConSenal(senal);
    let respuesta: Response;
    try {
      respuesta = init ? await fetch(url, init) : await fetch(url);
    } catch {
      throw new Error('No se pudo consultar el volcado Open Access: falló la conexión.');
    }
    if (respuesta.status === 404 || respuesta.status === 403) return null;
    if (!respuesta.ok) throw new Error(`El volcado Open Access respondió con estado ${respuesta.status}.`);
    try {
      return await respuesta.text();
    } catch {
      throw new Error('El volcado Open Access devolvió una respuesta inválida.');
    }
  }

  /**
   * document.json da el edanRecordId; el shard SHA-1 y la fila del volcado dan la licencia.
   * Los fallos de red no se cachean; los dictámenes negativos definidos, sí.
   */
  async function verificar(id: string, senal?: AbortSignal): Promise<Verificacion> {
    const guardada = verificaciones.get(id);
    if (guardada) return guardada;

    const baseDocumento = `${DOCUMENTO_BASE}${id}/`;
    const documento = await leerJson<Obj>(fetch, `${baseDocumento}document.json`, { senal });
    const metas = Array.isArray(documento?.metas) ? documento.metas : [];
    const meta = metas.find((m: Obj) => typeof m?.collection?.edanRecordId === 'string' && m.collection.edanRecordId);
    const edanRecordId = cadena(meta?.collection?.edanRecordId);

    if (!edanRecordId) {
      const porLista = dePorLista(id, documento);
      if (porLista) return porLista;
      const definitiva: Verificacion = {
        info: sinVerificar('El documento no trae edanRecordId'), documento, definitivo: true,
      };
      verificaciones.set(id, definitiva);
      return definitiva;
    }

    const candidatas = candidatasDe(edanRecordId);
    if (candidatas.length === 0) {
      const porLista = dePorLista(id, documento);
      if (porLista) return porLista;
      const motivo = prefijoDe(edanRecordId) === 'dpo'
        ? 'registro DPO fuera de Open Access'
        : 'no está en Open Access (sin unidad EDAN)';
      const definitiva: Verificacion = { info: sinVerificar(motivo), documento, definitivo: true };
      verificaciones.set(id, definitiva);
      return definitiva;
    }

    try {
      const shard = (await sha1Hex(edanRecordId)).slice(0, 2);
      // Los shards pesan 7–19 MB: un JSON.parse por línea sería costoso. Se localiza la
      // cadena exacta con indexOf y se parsea únicamente la línea que la contiene.
      const aguja = `"url":"${edanRecordId}"`;
      let fila: Obj | null = null;
      let encontradaEn = '';
      for (const carpeta of candidatas) {
        const url = `${OPEN_ACCESS_BASE}${encodeURIComponent(carpeta)}/${shard}.txt`;
        const texto = await textoDelVolcado(url, senal);
        if (texto === null) continue;
        const pos = texto.indexOf(aguja);
        if (pos === -1) continue;
        const inicio = texto.lastIndexOf('\n', pos) + 1;
        const fin = texto.indexOf('\n', pos);
        const linea = texto.slice(inicio, fin === -1 ? texto.length : fin).trim();
        try {
          const objeto = JSON.parse(linea) as Obj;
          if (objeto && objeto.url === edanRecordId) {
            fila = objeto;
            encontradaEn = carpeta;
            break;
          }
        } catch {
          // Línea corrupta del volcado: se ignora y se prueba la siguiente carpeta.
        }
      }

      if (!fila) {
        const porLista = dePorLista(id, documento);
        if (porLista) return porLista;
        const definitiva: Verificacion = {
          info: sinVerificar('no está en Open Access'), documento, definitivo: true,
        };
        verificaciones.set(id, definitiva);
        return definitiva;
      }

      const descriptivo = fila?.content?.descriptiveNonRepeating;
      const medios = descriptivo?.online_media?.media;
      const medio = Array.isArray(medios) ? medios.find((m: Obj) => m && m.id === id) : null;
      if (!medio) {
        const porLista = dePorLista(id, documento);
        if (porLista) return porLista;
        const definitiva: Verificacion = {
          info: sinVerificar('no está en Open Access'), documento, definitivo: true,
        };
        verificaciones.set(id, definitiva);
        return definitiva;
      }

      const acceso = medio?.usage?.access;
      if (acceso !== 'CC0') {
        const definitiva: Verificacion = {
          info: sinVerificar(`3D sin CC0 en Open Access (access: ${String(acceso)})`),
          documento,
          definitivo: true,
        };
        verificaciones.set(id, definitiva);
        return definitiva;
      }

      const definitiva: Verificacion = {
        info: {
          licencia: {
            spdx: 'CC0-1.0',
            texto_original: LICENCIA_TEXTO,
            url: LICENCIA_URL,
            verificada: true,
            origen: `volcado Open Access S3 ${encontradaEn}/${shard}.txt`,
          },
          pedagogico: pedagogicoDe(fila.content ?? {}),
          url_origen: cadena(descriptivo?.record_link),
        },
        documento,
        definitivo: true,
      };
      verificaciones.set(id, definitiva);
      return definitiva;
    } catch {
      // Un error del volcado sin la lista no se guarda: una búsqueda posterior reintenta el shard.
      // La lista no depende de la red, por eso su dictamen sí queda guardado.
      const porLista = dePorLista(id, documento);
      if (porLista) return porLista;
      return { info: sinVerificar(ORIGEN_ERROR), documento, definitivo: false };
    }
  }

  return {
    id: 'smithsonian-3d',
    nombre: 'Smithsonian 3D',

    async buscar(consulta, op = {}) {
      const url = `${BASE_3D}api/v1.0/content/file/search?q=${encodeURIComponent(consulta)}&rows=500`;
      const datos = await leerJson<Obj>(fetch, url, { senal: op.senal });

      const paquetes = new Map<string, Paquete>();
      for (const fila of filasDe(datos)) {
        const c = fila?.content ?? {};
        const id = typeof c.model_url === 'string' ? c.model_url : null;
        if (!id || !id.startsWith(PREFIJO)) continue;
        const paquete = paquetes.get(id) ?? { id, titulo: '', glb: null, miniatura: null };
        const titulo = tituloVerificado(id, verificadas) ?? cadena(sinEtiquetas(fila.title));
        if (titulo && !paquete.titulo) paquete.titulo = titulo;
        const uri = cadena(c.uri);
        if (c.usage === 'Web3D' && formatoDeRuta(uri ?? '') === 'glb') {
          paquete.glb = mejorCalidad(paquete.glb, c);
        } else if (c.usage === 'Image2D' && (c.quality === 'Thumb' || c.quality === 'Low')) {
          paquete.miniatura = mejorMiniatura(paquete.miniatura, c);
        }
        paquetes.set(id, paquete);
      }

      const limite = op.limite === undefined ? LIMITE_POR_DEFECTO : Math.max(0, op.limite);
      const terminos = palabras(consulta).filter((p) => p.length >= 2);
      // Ranking común (frase completa, palabra entera, título primero) antes de cortar en el límite y verificar licencias.
      const ordenados = terminos.length === 0 ? [...paquetes.values()] : ordenarPorPuntaje([...paquetes.values()], consulta, (p) => p.titulo);
      const elegidos = ordenados.filter((p) => p.glb !== null).slice(0, limite);
      const simples = elegidos.map((p) => {
        const glb = p.glb!;
        const urlArchivo = cadena(glb.uri);
        const miniatura = cadena(p.miniatura?.uri);
        const resultado: ResultadoNormalizado = {
          esquema: ESQUEMA_RESULTADO,
          nivel: 'busqueda',
          fuente: 'smithsonian-3d',
          id: p.id,
          titulo: p.titulo || 'Modelo 3D del Smithsonian',
          autor: AUTOR_DESCONOCIDO,
          licencia: sinVerificar().licencia,
          url_origen: `${BASE_3D}voyager/${p.id}`,
          url_archivo: urlArchivo ? urlAbsoluta(urlArchivo, BASE_3D) : null,
          formato: 'glb',
          tamano_bytes: numero(glb.file_size),
          orientacion: null,
          miniatura: miniatura ? urlAbsoluta(miniatura, BASE_3D) : null,
          pedagogico: pedagogicoVacio(),
          avisos: [AVISO],
          tipo: 'modelo',
          consultado: ahora().toISOString(),
        };
        busquedas.set(p.id, resultado);
        return resultado;
      });

      const resultados: (ResultadoNormalizado | null)[] = new Array(simples.length).fill(null);
      let siguiente = 0;
      async function trabajador(): Promise<void> {
        while (true) {
          const indice = siguiente++;
          if (indice >= simples.length) return;
          const r = simples[indice];
          let verificacion: Verificacion;
          try {
            verificacion = await verificar(r.id, op.senal);
          } catch {
            // Falló document.json: no se cachea y se deja sin verificar para el próximo intento.
            verificacion = { info: sinVerificar(ORIGEN_ERROR), documento: {}, definitivo: false };
          }
          const info = verificacion.info;
          const base = `${DOCUMENTO_BASE}${r.id}/`;
          resultados[indice] = {
            ...r,
            miniatura: r.miniatura ?? miniaturaDelDocumento(verificacion.documento, base),
            tamano_bytes: r.tamano_bytes ?? bytesDelDocumento(verificacion.documento, r.url_archivo),
            autor: info.pedagogico.institucion ?? r.autor,
            licencia: { ...info.licencia },
            url_origen: info.url_origen ?? r.url_origen,
            pedagogico: { ...info.pedagogico },
          };
        }
      }
      const cantidad = Math.min(CONCURRENCIA, simples.length);
      await Promise.all(Array.from({ length: cantidad }, () => trabajador()));
      return resultados.filter((x): x is ResultadoNormalizado => x !== null);
    },

    async resolver(id, op = {}) {
      // Reutiliza la verificación de buscar(); si no hay caché, pide document.json y el volcado.
      const { info, documento: datos } = await verificar(id, op.senal);
      const baseDocumento = `${DOCUMENTO_BASE}${id}/`;
      const previo = busquedas.get(id);

      const partes: Parte[] = [];
      const modelos = Array.isArray(datos?.models) ? datos.models : [];
      for (const modelo of modelos) {
        const derivada = mejorWeb3D(modelo?.derivatives);
        if (!derivada) continue;
        const asset = Array.isArray(derivada.assets) ? derivada.assets[0] : null;
        const uri = cadena(asset?.uri);
        if (!uri) continue;
        const url = urlAbsoluta(uri, baseDocumento);
        const traslacion = vector(modelo?.translation ?? derivada.translation ?? asset?.translation, 3);
        const rotacion = vector(modelo?.rotation ?? derivada.rotation ?? asset?.rotation, 4);
        const unidades = cadena(modelo?.units ?? derivada.units ?? asset?.units);
        partes.push({
          url,
          formato: formatoDeRuta(url) ?? 'glb',
          bytes: numero(asset?.byteSize ?? derivada.byteSize),
          traslacion,
          rotacion,
          unidades,
        });
      }

      const bytes = partes.map((p) => p.bytes).filter((b): b is number => b !== null);
      const previoPedagogico = previo?.pedagogico ?? pedagogicoVacio();
      const pedagogico = tieneDatos(info.pedagogico) ? info.pedagogico
        : tieneDatos(previoPedagogico) ? previoPedagogico : pedagogicoVacio();

      const titulo = previo?.titulo ?? tituloVerificado(id, verificadas) ?? cadena(datos?.title) ?? cadena(datos?.name) ?? 'Modelo 3D del Smithsonian';
      const autor = info.pedagogico.institucion ?? previo?.autor ?? AUTOR_DESCONOCIDO;
      const urlOrigen = info.url_origen ?? previo?.url_origen ?? `${BASE_3D}voyager/${id}`;

      return {
        esquema: ESQUEMA_RESULTADO,
        nivel: 'resuelto',
        fuente: 'smithsonian-3d',
        id,
        titulo,
        autor,
        licencia: { ...info.licencia },
        url_origen: urlOrigen,
        url_archivo: partes[0]?.url ?? null,
        formato: partes[0]?.formato ?? null,
        tamano_bytes: bytes.length ? bytes.reduce((a, b) => a + b, 0) : null,
        partes,
        orientacion: previo?.orientacion ?? null,
        miniatura: previo?.miniatura ?? miniaturaDelDocumento(datos, baseDocumento),
        pedagogico: { ...pedagogico },
        avisos: [AVISO],
        tipo: 'modelo',
        consultado: ahora().toISOString(),
      };
    },
  };
}
