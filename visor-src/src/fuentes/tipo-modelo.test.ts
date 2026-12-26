// tipo-modelo.test.ts — los adaptadores de modelos emiten tipo: 'modelo' explícito y cumplen
// resultado.schema.json validado con Ajv 2020. Fuentes simuladas, sin red.
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, it, expect } from 'vitest';
import esquema from './resultado.schema.json';
import type { Fetch } from './adaptador';
import type { ResultadoNormalizado } from './resultado';
import { crearAdaptadorNasa } from './nasa';
import { crearAdaptadorNasaScience } from './nasa-science';
import { crearAdaptadorSmithsonian } from './smithsonian';

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const validar = ajv.compile(esquema);

interface Simulacion { datos?: unknown; texto?: string; status?: number }

function simulador(mapa: Record<string, Simulacion>): Fetch {
  return async (url) => {
    const sim = mapa[url];
    if (!sim) throw new Error(`URL no simulada: ${url}`);
    return new Response(sim.texto ?? JSON.stringify(sim.datos ?? {}), { status: sim.status ?? 200 });
  };
}

function expectarModelos(resultados: ResultadoNormalizado[]): void {
  expect(resultados.length).toBeGreaterThan(0);
  for (const r of resultados) {
    expect(r.tipo).toBe('modelo');
    expect(validar(r), JSON.stringify(validar.errors)).toBe(true);
  }
}

const AHORA = () => new Date('2026-05-06T07:08:09.000Z');

describe("contrato tipo: 'modelo' y resultado.schema.json (Ajv 2020)", () => {
  describe('NASA 3D Resources', () => {
    const urlIndice = 'https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1';
    const indice = {
      tree: [
        { path: '3D Models/Curiosity/rover.glb', type: 'blob', size: 200 },
        { path: '3D Models/Curiosity/rover.png', type: 'blob', size: 10 },
        { path: '3D Printing/curiosity rover.stl', type: 'blob', size: 20 },
      ],
    };

    it('buscar() emite tipo modelo y pasa el esquema', async () => {
      const adaptador = crearAdaptadorNasa({ fetch: simulador({ [urlIndice]: { datos: indice } }), ahora: AHORA });
      expectarModelos(await adaptador.buscar('3d'));
    });

    it('resolver() emite tipo modelo y pasa el esquema', async () => {
      const adaptador = crearAdaptadorNasa({ fetch: simulador({ [urlIndice]: { datos: indice } }), ahora: AHORA });
      expectarModelos([await adaptador.resolver('3D Models/Curiosity/rover.glb')]);
    });
  });

  describe('NASA Science', () => {
    const base = 'https://science.nasa.gov/wp-json/wp/v2/topic';
    const campos = 'id,link,title,content,modified';
    const urlBusqueda = `${base}?parent=447593&per_page=100&_fields=${campos}&search=pioneer%20anomaly`;
    const itemGlb = {
      id: 101,
      link: 'https://science.nasa.gov/3d-resources/pioneer/',
      title: { rendered: 'Pioneer' },
      content: { rendered: '<a href="https://assets.science.nasa.gov/content/dam/3d/pioneer.glb">GLB</a>' },
    };
    const itemStl = {
      id: 102,
      link: 'https://science.nasa.gov/3d-resources/lander/',
      title: { rendered: 'Lander' },
      content: { rendered: '<a href="https://assets.science.nasa.gov/content/dam/3d/lander.stl">STL</a>' },
    };

    it('buscar() emite tipo modelo y pasa el esquema', async () => {
      const adaptador = crearAdaptadorNasaScience({
        fetch: simulador({ [urlBusqueda]: { datos: [itemGlb, itemStl] } }),
        ahora: AHORA,
      });
      expectarModelos(await adaptador.buscar('pioneer anomaly'));
    });

    it('resolver() emite tipo modelo y pasa el esquema', async () => {
      const url = `${base}/101?_fields=${campos}`;
      const adaptador = crearAdaptadorNasaScience({ fetch: simulador({ [url]: { datos: itemGlb } }), ahora: AHORA });
      expectarModelos([await adaptador.resolver('101')]);
    });
  });

  describe('Smithsonian 3D', () => {
    const urlBusqueda = 'https://3d-api.si.edu/api/v1.0/content/file/search?q=estrellas&rows=500';
    const id = '3d_package:aaa';
    const urlDocumento = `https://3d-api.si.edu/content/document/${id}/document.json`;
    const documento = {
      title: 'Estereoscopio Mattey',
      assets: [{ copyright: 'All rights reserved' }],
      models: [{ derivatives: [
        { usage: 'Web3D', quality: 'Medium', assets: [{ uri: 'resources/medio.glb', byteSize: 600 }] },
      ] }],
    };
    const busqueda = { data: [
      { title: 'Estereoscopio Mattey', content: {
        usage: 'Web3D', quality: 'Medium', uri: `/content/document/${id}/resources/medio.glb`,
        model_url: id, file_size: 600,
      } },
    ] };
    const mapa = { [urlBusqueda]: { datos: busqueda }, [urlDocumento]: { datos: documento } };

    it('buscar() emite tipo modelo y pasa el esquema', async () => {
      const adaptador = crearAdaptadorSmithsonian({ fetch: simulador(mapa), ahora: AHORA });
      expectarModelos(await adaptador.buscar('estrellas'));
    });

    it('resolver() emite tipo modelo y pasa el esquema', async () => {
      const adaptador = crearAdaptadorSmithsonian({ fetch: simulador(mapa), ahora: AHORA });
      expectarModelos([await adaptador.resolver(id)]);
    });
  });
});
