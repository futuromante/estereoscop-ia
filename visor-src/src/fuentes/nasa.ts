// nasa.ts — adaptador del índice git de nasa/NASA-3D-Resources.
// El índice de GitHub trae tamaño y URL, así que resolver() no pide nada nuevo.

import type { Adaptador, Fetch } from './adaptador';
import { formatoDeRuta, leerJson, normalizarTexto, palabras, urlPorSegmentos } from './adaptador';
import { ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';
import { puntaje, sinonimos } from './ranking';

const URL_INDICE = 'https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1';
const BASE_ARCHIVO = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/';
const BASE_CARPETA = 'https://github.com/nasa/NASA-3D-Resources/tree/master/';

const LICENCIA_NASA = {
  spdx: 'LicenseRef-NASA-PD',
  texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources)',
  url: 'https://github.com/nasa/NASA-3D-Resources#readme',
  verificada: true,
  origen: 'README del repositorio',
};
const AVISO = 'NASA no respalda este visor ni este uso.';
const ERROR_LIMITE = 'Límite de la API de GitHub';

interface Entrada {
  path?: string;
  type?: string;
  size?: number;
}
interface Indice {
  tree?: Entrada[];
}

export interface OpcionesNasa {
  fetch: Fetch;
  ahora?: () => Date;
}

/** Prioridad de formatos dentro de una carpeta; GLB primero, STL después. */
function esCandidato(entrada: Entrada): boolean {
  if (entrada.type !== undefined && entrada.type !== 'blob') return false;
  const ruta = entrada.path ?? '';
  const carpeta = ruta.split('/')[0];
  const formato = formatoDeRuta(ruta);
  if (carpeta === '3D Models') {
    return formato === 'glb' || formato === '3ds' || formato === 'obj' || formato === 'ply';
  }
  if (carpeta === '3D Printing') {
    return formato === 'stl' || formato === '3ds' || formato === 'obj' || formato === 'ply';
  }
  return false;
}

function orientacionDe(formato: ReturnType<typeof formatoDeRuta>): 'y_arriba' | 'z_arriba' | null {
  if (formato === 'glb') return 'y_arriba';
  if (formato === 'stl' || formato === '3ds') return 'z_arriba';
  return null;
}

/** Los tamaños desconocidos van al final, sin restar Infinity − Infinity. */
function compararTamano(a: number | null, b: number | null): number {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return a - b;
}

function resultadoDe(entrada: Entrada, pngs: Map<string, Entrada[]>, ahora: () => Date): ResultadoNormalizado | null {
  const ruta = entrada.path;
  if (!ruta) return null;
  const formato = formatoDeRuta(ruta);
  if (!formato) return null;
  const partes = ruta.split('/');
  const nombre = partes[partes.length - 1];
  const titulo = nombre.replace(/\.[^.]+$/, '');
  const carpeta = partes.slice(0, -1).join('/');
  const base = nombre.replace(/\.[^.]+$/, '');

  const hermanos = pngs.get(carpeta) ?? [];
  const hermano = hermanos.find((p) => (p.path ?? '').split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase());
  const miniatura = hermano?.path ?? hermanos[0]?.path;

  return {
    esquema: ESQUEMA_RESULTADO,
    nivel: 'busqueda',
    fuente: 'nasa-3d-resources',
    id: ruta,
    titulo,
    autor: 'NASA',
    licencia: { ...LICENCIA_NASA },
    url_origen: urlPorSegmentos(BASE_CARPETA, carpeta),
    url_archivo: urlPorSegmentos(BASE_ARCHIVO, ruta),
    formato,
    tamano_bytes: typeof entrada.size === 'number' && Number.isFinite(entrada.size) ? entrada.size : null,
    orientacion: orientacionDe(formato),
    miniatura: miniatura ? urlPorSegmentos(BASE_ARCHIVO, miniatura) : null,
    pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' },
    avisos: [AVISO],
    tipo: 'modelo',
    consultado: ahora().toISOString(),
  };
}

/** índice en memoria por instancia del adaptador (una sesión, una sola consulta). */
export function crearAdaptadorNasa({ fetch, ahora = () => new Date() }: OpcionesNasa): Adaptador {
  let indicePromise: Promise<Entrada[]> | null = null;

  function cargarIndice(senal?: AbortSignal): Promise<Entrada[]> {
    if (!indicePromise) {
      const pedido = leerJson<Indice>(fetch, URL_INDICE, {
        senal,
        mensajesPorEstado: { 403: ERROR_LIMITE, 429: ERROR_LIMITE },
      }).then((datos) => (Array.isArray(datos.tree) ? datos.tree : []));
      // Si falla (límite, aborto o red), no queda nada cacheado: el próximo buscar() reintenta.
      indicePromise = pedido.catch((e) => {
        indicePromise = null;
        throw e;
      });
    }
    return indicePromise;
  }

  async function resultados(senal?: AbortSignal): Promise<ResultadoNormalizado[]> {
    const tree = await cargarIndice(senal);
    const pngs = new Map<string, Entrada[]>();
    for (const entrada of tree) {
      const ruta = entrada.path ?? '';
      if (entrada.type !== undefined && entrada.type !== 'blob') continue;
      if (!/\.png$/i.test(ruta)) continue;
      const carpeta = ruta.split('/').slice(0, -1).join('/');
      const lista = pngs.get(carpeta) ?? [];
      lista.push(entrada);
      pngs.set(carpeta, lista);
    }
    return tree
      .filter(esCandidato)
      .map((entrada) => resultadoDe(entrada, pngs, ahora))
      .filter((r): r is ResultadoNormalizado => r !== null);
  }

  return {
    id: 'nasa-3d-resources',
    nombre: 'NASA 3D Resources',

    async buscar(consulta, op = {}) {
      const terminos = palabras(consulta).filter((p) => p.length > 1);
      if (terminos.length === 0) return [];
      const todos = await resultados(op.senal);
      const encontrados = todos
        .filter((r) => terminos.every((p) => [p, ...sinonimos(p)].some((s) => normalizarTexto(r.id).includes(s))))
        .map((r) => {
          // Ranking común: frase completa y palabra entera en el título primero; la ruta cuenta menos.
          const puntos = puntaje(consulta, r.titulo, [r.id]);
          const prioridadFormato = r.formato === 'glb' ? 0 : r.formato === 'stl' ? 1 : 2;
          return { r, puntos, prioridadFormato };
        })
        .sort((a, b) => b.puntos - a.puntos
          || a.prioridadFormato - b.prioridadFormato
          || compararTamano(a.r.tamano_bytes, b.r.tamano_bytes)
          || a.r.id.localeCompare(b.r.id))
        .map((x) => x.r);
      return op.limite === undefined ? encontrados : encontrados.slice(0, Math.max(0, op.limite));
    },

    async resolver(id, op = {}) {
      const todos = await resultados(op.senal);
      const encontrado = todos.find((r) => r.id === id);
      if (!encontrado) throw new Error(`No se encontró el modelo «${id}» en el índice de NASA.`);
      return { ...encontrado, nivel: 'resuelto' };
    },
  };
}
