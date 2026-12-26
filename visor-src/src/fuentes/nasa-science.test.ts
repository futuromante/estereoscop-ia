// nasa-science.test.ts — WordPress de science.nasa.gov simulado, sin red.
import { describe, it, expect } from 'vitest';
import type { Fetch } from './adaptador';
import { crearAdaptadorNasaScience, textoPlano } from './nasa-science';

const BASE = 'https://science.nasa.gov/wp-json/wp/v2/topic';
const CAMPOS = 'id,link,title,content,modified';
const URL_BUSQUEDA = `${BASE}?parent=447593&per_page=100&_fields=${CAMPOS}&search=pioneer%20anomaly`;
const AHORA = () => new Date('2026-04-05T06:07:08.000Z');
const AVISO = 'NASA no respalda este visor ni este uso.';
const LICENCIA = {
  spdx: 'LicenseRef-NASA-PD',
  texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources); NASA Media Usage Guidelines',
  url: 'https://www.nasa.gov/nasa-brand-center/images-and-media',
  verificada: true,
  origen: 'README del repositorio y NASA Media Usage Guidelines',
};

const ITEM_GLB = {
  id: 101,
  link: 'https://science.nasa.gov/3d-resources/pioneer/',
  modified: '2026-01-02T03:04:05',
  title: { rendered: 'Pioneer &amp; <em>anomaly</em>' },
  content: { rendered: `<p>Modelo.
    <a href="https://assets.science.nasa.gov/content/dam/3d/pioneer.stl">STL</a>
    <a href="https://assets.science.nasa.gov/content/dam/3d/pioneer.glb">GLB</a>
    <img src="/interfaz/primera.png">
    <img src="https://assets.science.nasa.gov/content/dam/3d/mini.png">
  </p>` },
};

const ITEM_STL = {
  id: 102,
  link: 'https://science.nasa.gov/3d-resources/lander/',
  title: { rendered: 'Lander' },
  content: { rendered: '<a href="https://assets.science.nasa.gov/content/dam/3d/lander.stl">STL</a>' },
};

const ITEM_SIN_ARCHIVO = {
  id: 103,
  link: 'https://science.nasa.gov/3d-resources/sin-modelo/',
  title: { rendered: 'Sin modelo' },
  content: { rendered: '<a href="https://example.com/otro.glb">Otro</a>' },
};

interface Simulacion { datos?: unknown; texto?: string; status?: number }

function simulador(mapa: Record<string, Simulacion>): { fetch: Fetch; llamadas: Array<{ url: string; init?: RequestInit }> } {
  const llamadas: Array<{ url: string; init?: RequestInit }> = [];
  const fetch: Fetch = async (url, init) => {
    llamadas.push({ url, init });
    const sim = mapa[url];
    if (!sim) throw new Error(`URL no simulada: ${url}`);
    return new Response(sim.texto ?? JSON.stringify(sim.datos ?? {}), { status: sim.status ?? 200 });
  };
  return { fetch, llamadas };
}

function con(mapa: Record<string, Simulacion>) {
  const simulado = simulador(mapa);
  return { adaptador: crearAdaptadorNasaScience({ fetch: simulado.fetch, ahora: AHORA }), ...simulado };
}

describe('adaptador de NASA Science', () => {
  it('consulta el topic 447593 con búsqueda codificada y GET simple', async () => {
    const { adaptador, llamadas } = con({ [URL_BUSQUEDA]: { datos: [ITEM_GLB] } });
    await adaptador.buscar('  pioneer anomaly  ');
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url).toBe(URL_BUSQUEDA);
    expect(llamadas[0].init).toBeUndefined();
    expect(adaptador.id).toBe('nasa-science');
    expect(adaptador.nombre).toBe('NASA Science');
  });

  it('mapea el resultado, prefiere GLB sobre STL y limpia el título', async () => {
    const { adaptador } = con({ [URL_BUSQUEDA]: { datos: [ITEM_GLB, ITEM_STL, ITEM_SIN_ARCHIVO] } });
    const resultados = await adaptador.buscar('pioneer anomaly');

    expect(resultados.map((r) => r.id)).toEqual(['101', '102']);
    expect(resultados[0]).toMatchObject({
      esquema: 'estereoscop-ia/resultado@1',
      nivel: 'busqueda',
      fuente: 'nasa-science',
      id: '101',
      titulo: 'Pioneer & anomaly',
      autor: 'NASA',
      licencia: LICENCIA,
      url_origen: 'https://science.nasa.gov/3d-resources/pioneer/',
      url_archivo: 'https://assets.science.nasa.gov/content/dam/3d/pioneer.glb',
      formato: 'glb',
      tamano_bytes: null,
      orientacion: 'y_arriba',
      miniatura: 'https://assets.science.nasa.gov/content/dam/3d/mini.png',
      pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' },
      avisos: [AVISO],
      consultado: '2026-04-05T06:07:08.000Z',
    });
    expect(resultados[1]).toMatchObject({
      id: '102',
      formato: 'stl',
      orientacion: 'z_arriba',
      miniatura: null,
    });
  });

  it('sin GLB usa el primer STL disponible', async () => {
    const conDos = {
      ...ITEM_STL,
      content: { rendered: `
        <a href="https://assets.science.nasa.gov/a/uno.stl">uno</a>
        <a href="https://assets.science.nasa.gov/a/dos.stl">dos</a>` },
    };
    const { adaptador } = con({ [URL_BUSQUEDA]: { datos: [conDos] } });
    const [r] = await adaptador.buscar('pioneer anomaly');
    expect(r.url_archivo).toBe('https://assets.science.nasa.gov/a/uno.stl');
  });

  it('un topic sin archivo en assets.science.nasa.gov se descarta', async () => {
    const { adaptador } = con({ [URL_BUSQUEDA]: { datos: [ITEM_SIN_ARCHIVO] } });
    expect(await adaptador.buscar('pioneer anomaly')).toEqual([]);
  });

  it('respeta el límite de resultados', async () => {
    const { adaptador } = con({ [URL_BUSQUEDA]: { datos: [ITEM_GLB, ITEM_STL] } });
    expect(await adaptador.buscar('pioneer anomaly', { limite: 1 })).toHaveLength(1);
    expect(await adaptador.buscar('pioneer anomaly', { limite: 0 })).toHaveLength(0);
  });

  it('resolver pide el topic por id y devuelve nivel resuelto', async () => {
    const url = `${BASE}/101?_fields=${CAMPOS}`;
    const { adaptador, llamadas } = con({ [url]: { datos: ITEM_GLB } });
    const r = await adaptador.resolver('101');
    expect(llamadas.map((l) => l.url)).toEqual([url]);
    expect(r.nivel).toBe('resuelto');
    expect(r.url_archivo).toBe('https://assets.science.nasa.gov/content/dam/3d/pioneer.glb');
    await expect(adaptador.resolver('abc')).rejects.toThrow(/no válido/);
  });

  it('traduce errores de red y de JSON al castellano y pasa la señal', async () => {
    const control = new AbortController();
    const { adaptador, llamadas } = con({ [URL_BUSQUEDA]: { datos: [ITEM_GLB] } });
    await adaptador.buscar('pioneer anomaly', { senal: control.signal });
    expect(llamadas[0].init?.signal).toBe(control.signal);

    const estado = con({ [URL_BUSQUEDA]: { datos: {}, status: 500 } });
    await expect(estado.adaptador.buscar('pioneer anomaly')).rejects.toThrow(/estado 500/);
    const roto = con({ [URL_BUSQUEDA]: { texto: 'no es json' } });
    await expect(roto.adaptador.buscar('pioneer anomaly')).rejects.toThrow(/JSON inválida/);
  });
});

describe('textoPlano', () => {
  it('quita etiquetas y decodifica entidades', () => {
    expect(textoPlano('<p>Uno &amp; <strong>dos</strong> &#8212; tres</p>')).toBe('Uno & dos — tres');
    expect(textoPlano('  <em>Hola</em>\n mundo ')).toBe('Hola mundo');
  });
});
