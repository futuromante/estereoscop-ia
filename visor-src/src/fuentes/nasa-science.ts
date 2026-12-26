// nasa-science.ts — adaptador del catálogo 3D Resources de science.nasa.gov (WordPress REST).
// El catálogo publica los enlaces .glb/.stl dentro del HTML de cada «topic»: acá se extraen sin DOM.

import type { Adaptador, Fetch } from './adaptador';
import { formatoDeRuta, leerJson } from './adaptador';
import { ESQUEMA_RESULTADO, type Formato, type ResultadoNormalizado } from './resultado';

const BASE = 'https://science.nasa.gov/wp-json/wp/v2/topic';
const PARENT = '447593';
const CAMPOS = 'id,link,title,content,modified';
const HOST_ASSETS = 'assets.science.nasa.gov';

const LICENCIA_NASA = {
  spdx: 'LicenseRef-NASA-PD',
  texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources); NASA Media Usage Guidelines',
  url: 'https://www.nasa.gov/nasa-brand-center/images-and-media',
  verificada: true,
  origen: 'README del repositorio y NASA Media Usage Guidelines',
};
const AVISO = 'NASA no respalda este visor ni este uso.';

const ENTIDADES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', middot: '·', times: '×', copy: '©',
};

interface Item {
  id?: unknown;
  link?: unknown;
  title?: { rendered?: unknown };
  content?: { rendered?: unknown };
}

export interface OpcionesNasaScience {
  fetch: Fetch;
  ahora?: () => Date;
}

function decodificarEntidades(texto: string): string {
  return texto.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (original, entidad: string) => {
    if (entidad[0] === '#') {
      const hexadecimal = entidad[1]?.toLowerCase() === 'x';
      const numero = parseInt(entidad.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
      return Number.isFinite(numero) ? String.fromCodePoint(numero) : original;
    }
    return ENTIDADES[entidad.toLowerCase()] ?? original;
  });
}

/** Texto visible de un fragmento de HTML: sin etiquetas ni entidades. */
export function textoPlano(html: unknown): string {
  const fuente = typeof html === 'string' ? html : '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const cuerpo = new DOMParser().parseFromString(fuente, 'text/html').body;
      return (cuerpo?.textContent ?? '').replace(/\s+/g, ' ').trim();
    } catch {
      // Se sigue con la extracción por expresiones regulares.
    }
  }
  return decodificarEntidades(fuente.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Valores de un atributo en todas las etiquetas que lo traigan, en orden de aparición. */
function valoresDe(html: string, atributo: string, etiqueta?: string): string[] {
  const fuente = String(html ?? '');
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(fuente, 'text/html');
      const selector = etiqueta ? `${etiqueta}[${atributo}]` : `[${atributo}]`;
      return Array.from(doc.querySelectorAll(selector))
        .map((el) => el.getAttribute(atributo) ?? '')
        .filter(Boolean);
    } catch {
      // Se sigue con la extracción por expresiones regulares.
    }
  }
  const tag = etiqueta ?? '[a-z][a-z0-9:-]*';
  const patron = new RegExp(`<${tag}\\b[^>]*?\\b${atributo}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'gi');
  const valores: string[] = [];
  let coincidencia: RegExpExecArray | null;
  while ((coincidencia = patron.exec(fuente)) !== null) {
    valores.push(coincidencia[1] ?? coincidencia[2] ?? coincidencia[3] ?? '');
  }
  return valores.filter(Boolean);
}

function urlDeAssets(href: string, base: string): URL | null {
  try {
    const url = new URL(href, base);
    return url.hostname === HOST_ASSETS ? url : null;
  } catch {
    return null;
  }
}

/** Primer .glb de assets.science.nasa.gov del contenido; si no hay, el primer .stl. */
function archivo3D(contenido: string, base: string): { url: string; formato: Formato } | null {
  const candidatos: { url: string; formato: Formato }[] = [];
  for (const href of valoresDe(contenido, 'href')) {
    const url = urlDeAssets(href, base);
    if (!url) continue;
    const formato = formatoDeRuta(url.pathname);
    if (formato !== 'glb' && formato !== 'stl') continue;
    candidatos.push({ url: url.href, formato });
  }
  return candidatos.find((c) => c.formato === 'glb') ?? candidatos[0] ?? null;
}

function miniaturaDe(contenido: string, base: string): string | null {
  for (const src of valoresDe(contenido, 'src', 'img')) {
    const url = urlDeAssets(src, base);
    if (!url) continue;
    // El redimensionador de assets.science.nasa.gov sirve la vista previa en 1920×1080 (varios MB):
    // para la lista alcanza una de 320×180 (decenas de kB), que llega antes y no deja el cuadro vacío.
    if (url.pathname.startsWith('/dynamicimage/')) {
      url.searchParams.set('w', '320');
      url.searchParams.set('h', '180');
      url.searchParams.set('fit', 'clip');
    }
    return url.href;
  }
  return null;
}

function resultadoDe(item: Item, nivel: ResultadoNormalizado['nivel'], ahora: () => Date): ResultadoNormalizado | null {
  const id = item?.id;
  if (typeof id !== 'number' && typeof id !== 'string') return null;
  const identificador = String(id);
  const link = typeof item?.link === 'string' ? item.link : '';
  const contenido = typeof item?.content?.rendered === 'string' ? item.content.rendered : '';
  const archivo = archivo3D(contenido, link || 'https://science.nasa.gov/');
  if (!archivo) return null;

  return {
    esquema: ESQUEMA_RESULTADO,
    nivel,
    fuente: 'nasa-science',
    id: identificador,
    titulo: textoPlano(item?.title?.rendered) || `NASA Science ${identificador}`,
    autor: 'NASA',
    licencia: { ...LICENCIA_NASA },
    url_origen: link,
    url_archivo: archivo.url,
    formato: archivo.formato,
    tamano_bytes: null,
    orientacion: archivo.formato === 'glb' ? 'y_arriba' : 'z_arriba',
    miniatura: miniaturaDe(contenido, link || 'https://science.nasa.gov/'),
    pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' },
    avisos: [AVISO],
    tipo: 'modelo',
    consultado: ahora().toISOString(),
  };
}

function urlBusqueda(consulta: string): string {
  return `${BASE}?parent=${PARENT}&per_page=100&_fields=${CAMPOS}&search=${encodeURIComponent(consulta.trim())}`;
}

/** Adaptador de science.nasa.gov: los .glb/.stl viven enlazados en el HTML de cada topic. */
export function crearAdaptadorNasaScience({ fetch, ahora = () => new Date() }: OpcionesNasaScience): Adaptador {
  return {
    id: 'nasa-science',
    nombre: 'NASA Science',

    async buscar(consulta, op = {}) {
      const datos = await leerJson<unknown>(fetch, urlBusqueda(consulta), { senal: op.senal });
      const items = Array.isArray(datos) ? datos as Item[] : [];
      const resultados = items
        .map((item) => resultadoDe(item, 'busqueda', ahora))
        .filter((r): r is ResultadoNormalizado => r !== null);
      return op.limite === undefined ? resultados : resultados.slice(0, Math.max(0, op.limite));
    },

    async resolver(id, op = {}) {
      if (!/^\d+$/.test(String(id))) {
        throw new Error(`Id de NASA Science no válido: "${String(id)}"`);
      }
      const item = await leerJson<Item>(fetch, `${BASE}/${id}?_fields=${CAMPOS}`, { senal: op.senal });
      const resultado = resultadoDe(item, 'resuelto', ahora);
      if (!resultado) throw new Error(`No se pudo resolver "${id}": el topic no tiene archivo .glb ni .stl.`);
      return resultado;
    },
  };
}
