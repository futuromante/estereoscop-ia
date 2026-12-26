// nasa.test.ts — índice de GitHub simulado, sin red y sin claves.
import { describe, it, expect } from 'vitest';
import type { Fetch } from './adaptador';
import { crearAdaptadorNasa } from './nasa';

const URL_INDICE = 'https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1';
const AHORA = () => new Date('2026-02-03T04:05:06.000Z');

const INDICE = {
  tree: [
    { path: '3D Models/Curiosity/rover.glb', type: 'blob', size: 200 },
    { path: '3D Models/Curiosity/curiosity.glb', type: 'blob', size: 300 },
    { path: '3D Models/Curiosity/rover.png', type: 'blob', size: 10 },
    { path: '3D Models/Curiosity/otro.png', type: 'blob', size: 11 },
    { path: '3D Models/Módulo lunar/lunar.glb', type: 'blob', size: 50 },
    { path: '3D Printing/curiosity rover.stl', type: 'blob', size: 20 },
    { path: '3D Models/mezcla.obj', type: 'blob', size: 5 },
    { path: 'README.md', type: 'blob', size: 3 },
    { path: '3D Models', type: 'tree' },
  ],
};

interface Simulacion {
  datos?: unknown;
  texto?: string;
  status?: number;
}

function simulador(mapa: Record<string, Simulacion>): { fetch: Fetch; llamadas: Array<{ url: string; init?: RequestInit }> } {
  const llamadas: Array<{ url: string; init?: RequestInit }> = [];
  const fetch: Fetch = async (url, init) => {
    llamadas.push({ url, init });
    const sim = mapa[url];
    if (!sim) throw new Error(`URL no simulada: ${url}`);
    const cuerpo = sim.texto ?? JSON.stringify(sim.datos ?? {});
    return new Response(cuerpo, { status: sim.status ?? 200 });
  };
  return { fetch, llamadas };
}

function adaptadorCon(mapa: Record<string, Simulacion>) {
  const simulado = simulador(mapa);
  return { adaptador: crearAdaptadorNasa({ fetch: simulado.fetch, ahora: AHORA }), ...simulado };
}

describe('adaptador de NASA 3D Resources', () => {
  it('pide el índice exacto una sola vez, con GET simple y sin cabeceras propias', async () => {
    const { adaptador, llamadas } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    await adaptador.buscar('3d');
    await adaptador.buscar('3d');
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url).toBe(URL_INDICE);
    expect(llamadas[0].init).toBeUndefined();
    expect(adaptador.id).toBe('nasa-3d-resources');
    expect(adaptador.nombre).toBe('NASA 3D Resources');
  });

  it('solo toma archivos de las carpetas previstas, no PNG ni carpetas ni README', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const resultados = await adaptador.buscar('3d');
    expect(resultados.map((r) => r.id)).toEqual([
      '3D Models/Módulo lunar/lunar.glb',
      '3D Models/Curiosity/rover.glb',
      '3D Models/Curiosity/curiosity.glb',
      '3D Printing/curiosity rover.stl',
      '3D Models/mezcla.obj',
    ]);
  });

  it('ordena por coincidencia en el título, luego GLB antes que STL y luego tamaño', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    expect((await adaptador.buscar('rover')).map((r) => r.id)).toEqual([
      '3D Models/Curiosity/rover.glb',
      '3D Printing/curiosity rover.stl',
    ]);
    expect((await adaptador.buscar('curiosity')).map((r) => r.id)).toEqual([
      '3D Models/Curiosity/curiosity.glb',
      '3D Printing/curiosity rover.stl',
      '3D Models/Curiosity/rover.glb',
    ]);
  });

  it('busca todas las palabras, sin acentos y en cualquier orden de la ruta', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    expect((await adaptador.buscar('módulo')).map((r) => r.id)).toEqual(['3D Models/Módulo lunar/lunar.glb']);
    expect((await adaptador.buscar('rover curiosity')).map((r) => r.id)).toEqual([
      '3D Printing/curiosity rover.stl',
      '3D Models/Curiosity/rover.glb',
    ]);
    expect((await adaptador.buscar('rover marte'))).toEqual([]);
  });

  it('codifica cada segmento de la URL de archivo y de la carpeta', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const r = (await adaptador.buscar('rover'))[0];
    expect(r.url_archivo).toBe('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/Curiosity/rover.glb');
    expect(r.url_origen).toBe('https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/Curiosity');
    const stl = (await adaptador.buscar('rover'))[1];
    expect(stl.url_archivo).toBe('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Printing/curiosity%20rover.stl');
  });

  it('usa el PNG hermano, o el primero de la carpeta, o null', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const rover = (await adaptador.buscar('rover'))[0];
    expect(rover.miniatura).toBe('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/Curiosity/rover.png');
    const otro = (await adaptador.buscar('curiosity')).find((r) => r.id === '3D Models/Curiosity/curiosity.glb')!;
    expect(otro.miniatura).toBe('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/Curiosity/rover.png');
    const lunar = (await adaptador.buscar('módulo'))[0];
    expect(lunar.miniatura).toBeNull();
  });

  it('mapea licencia, autor, orientación, pedagogía y avisos del contrato', async () => {
    const { adaptador } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const glb = (await adaptador.buscar('rover'))[0];
    expect(glb).toMatchObject({
      esquema: 'estereoscop-ia/resultado@1',
      nivel: 'busqueda',
      fuente: 'nasa-3d-resources',
      id: '3D Models/Curiosity/rover.glb',
      titulo: 'rover',
      autor: 'NASA',
      licencia: {
        spdx: 'LicenseRef-NASA-PD',
        texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources)',
        url: 'https://github.com/nasa/NASA-3D-Resources#readme',
        verificada: true,
        origen: 'README del repositorio',
      },
      formato: 'glb',
      tamano_bytes: 200,
      orientacion: 'y_arriba',
      pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' },
      avisos: ['NASA no respalda este visor ni este uso.'],
      consultado: '2026-02-03T04:05:06.000Z',
    });
    const stl = (await adaptador.buscar('rover'))[1];
    expect(stl.orientacion).toBe('z_arriba');
    expect(stl.formato).toBe('stl');
    expect(stl.tamano_bytes).toBe(20);
  });

  it('respeta el límite y pasa la señal de cancelación al pedido', async () => {
    const { adaptador, llamadas } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const control = new AbortController();
    const resultados = await adaptador.buscar('3d', { limite: 2, senal: control.signal });
    expect(resultados).toHaveLength(2);
    expect(llamadas[0].init?.signal).toBe(control.signal);
  });

  it('resuelve desde el mismo índice, sin otro pedido, y avisa si el id no existe', async () => {
    const { adaptador, llamadas } = adaptadorCon({ [URL_INDICE]: { datos: INDICE } });
    const r = await adaptador.resolver('3D Models/Curiosity/rover.glb');
    expect(r.nivel).toBe('resuelto');
    expect(r.url_archivo).toBe('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/Curiosity/rover.glb');
    expect(llamadas).toHaveLength(1);
    await expect(adaptador.resolver('no/existe.glb')).rejects.toThrow(/No se encontró/);
  });

  it('traduce el límite de la API de GitHub y los errores de red al castellano', async () => {
    const limite = adaptadorCon({ [URL_INDICE]: { datos: {}, status: 403 } });
    await expect(limite.adaptador.buscar('3d')).rejects.toThrow('Límite de la API de GitHub');
    const excedido = adaptadorCon({ [URL_INDICE]: { datos: {}, status: 429 } });
    await expect(excedido.adaptador.buscar('3d')).rejects.toThrow('Límite de la API de GitHub');
    const roto = adaptadorCon({ [URL_INDICE]: { texto: 'no es json' } });
    await expect(roto.adaptador.buscar('3d')).rejects.toThrow(/JSON inválida/);
  });

  it('descarta el índice fallido para que el próximo buscar() lo reintente', async () => {
    const mapa: Record<string, Simulacion> = { [URL_INDICE]: { datos: {}, status: 403 } };
    const simulado = simulador(mapa);
    const adaptador = crearAdaptadorNasa({ fetch: simulado.fetch, ahora: AHORA });
    await expect(adaptador.buscar('3d')).rejects.toThrow('Límite de la API de GitHub');
    mapa[URL_INDICE] = { datos: INDICE };
    const resultados = await adaptador.buscar('rover');
    expect(simulado.llamadas).toHaveLength(2);
    expect(resultados.map((r) => r.id)).toEqual([
      '3D Models/Curiosity/rover.glb',
      '3D Printing/curiosity rover.stl',
    ]);
  });

  it('ignora palabras de una sola letra: sin palabras no consulta el índice', async () => {
    const { adaptador, llamadas } = adaptadorCon({});
    expect(await adaptador.buscar('a')).toEqual([]);
    expect(await adaptador.buscar('')).toEqual([]);
    expect(llamadas).toHaveLength(0);
  });
});
