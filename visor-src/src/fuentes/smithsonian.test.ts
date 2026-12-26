// smithsonian.test.ts — API 3D y volcado Open Access en S3 simulados, sin red ni claves.
import { describe, it, expect, vi } from 'vitest';
import type { Fetch } from './adaptador';
import { evaluarLicencia } from './compuerta';
import { candidatasDe, crearAdaptadorSmithsonian } from './smithsonian';

type Obj = Record<string, any>;

const URL_BUSQUEDA = 'https://3d-api.si.edu/api/v1.0/content/file/search?q=estrellas&rows=500';
const BASE_DOC = 'https://3d-api.si.edu/content/document/';
const BASE_VOLCADO = 'https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/';
const AHORA = () => new Date('2026-03-04T05:06:07.000Z');
const AVISO = 'Sin afiliación con el Smithsonian ni respaldo de su parte; CC0 no cubre su nombre ni su logo.';
const TEXTO_CC0 = 'CC0 (Smithsonian Open Access, usage.access del volcado)';
const URL_CC0 = 'https://www.si.edu/openaccess/faq';
const EDAN_AAA = 'edanmdm:nmnhanthropology_A1878';
const EDAN_BBB = 'edanmdm:nasm_A19650001000';
const AAA = '3d_package:aaa';
const BBB = '3d_package:bbb';

const urlDoc = (id: string) => `${BASE_DOC}${id}/document.json`;
const urlVolcado = (carpeta: string, shard: string) => `${BASE_VOLCADO}${carpeta}/${shard}.txt`;

async function shardDe(id: string): Promise<string> {
  const resumen = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 2);
}

function jsonl(filas: unknown[]): string {
  return filas.map((f) => JSON.stringify(f)).join('\n');
}

function filaOpenAccess(url: string, idPaquete: string, acceso = 'CC0'): Obj {
  return {
    url,
    title: 'Estereoscopio Mattey',
    content: {
      descriptiveNonRepeating: {
        data_source: 'The Cleveland Museum of Art',
        record_link: 'https://www.clevelandart.org/art/1916.242',
        online_media: { media: [
          { type: '3d_voyager', id: idPaquete, usage: { access: acceso } },
          { type: 'image', id: idPaquete, usage: { access: 'Usage conditions apply' } },
        ] },
      },
      freetext: {
        date: [{ content: '1878' }],
        notes: [
          { label: 'Physical Description', content: 'otra nota' },
          { label: 'Summary', content: 'Un estereoscopio de madera.' },
        ],
      },
    },
  };
}

function documento(edanRecordId: string): Obj {
  return {
    title: 'Estereoscopio Mattey',
    assets: [{ copyright: 'All rights reserved' }],
    models: [
      { derivatives: [
        { usage: 'Web3D', quality: 'Low', assets: [{ uri: 'resources/bajo.glb', byteSize: 100 }] },
        { usage: 'Web3D', quality: 'Medium', translation: [1, 2, 3], rotation: [0, 0, 0, 1], units: 'mm',
          assets: [{ uri: 'resources/medio.glb', byteSize: 600, copyright: 'All rights reserved' }] },
        { usage: 'Image2D', quality: 'Thumb', assets: [{ uri: 'resources/mini.png', byteSize: 10 }] },
      ] },
      { derivatives: [
        { usage: 'Web3D', quality: 'Medium', assets: [
          { uri: 'resources/segunda.glb', byteSize: 400, translation: [0, 0, 0], rotation: [0, 0, 0, 1], units: 'cm' },
        ] },
      ] },
    ],
    // El edanEntry embebido es viejo: la pedagogía debe venir de la fila del volcado.
    metas: [{ collection: { edanRecordId, edanEntry: JSON.stringify({
      freetext: { date: [{ content: '1880' }], notes: [{ label: 'Brief Description', content: 'Nota de respaldo.' }] },
      descriptiveNonRepeating: { data_source: 'Smithsonian Institution' },
    }) } }],
  };
}

const BUSQUEDA_UNO = { data: [
  { title: 'Estereoscopio Mattey', content: { usage: 'Web3D', quality: 'High', uri: '3d_package:aaa/resources/alto.glb', file_type: 'glb', model_url: AAA, file_size: 900 } },
  { title: 'Estereoscopio Mattey', content: { usage: 'Web3D', quality: 'Medium', uri: '/content/document/3d_package:aaa/resources/medio.glb', file_type: 'glb', model_url: AAA, file_size: 600 } },
  { content: { usage: 'Web3D', quality: 'Low', uri: '/content/document/3d_package:aaa/resources/bajo.glb', model_url: AAA, file_size: 100 } },
  { content: { usage: 'Web3D', quality: 'Thumb', uri: '/content/document/3d_package:aaa/resources/mini.glb', model_url: AAA, file_size: 20 } },
  { content: { usage: 'Image2D', quality: 'High', uri: '/content/document/3d_package:aaa/resources/alta.png', model_url: AAA } },
  { content: { usage: 'Image2D', quality: 'Low', uri: '/content/document/3d_package:aaa/resources/baja.png', model_url: AAA } },
  { content: { usage: 'Image2D', quality: 'Thumb', uri: '/content/document/3d_package:aaa/resources/mini.png', model_url: AAA } },
] };

const BUSQUEDA = { data: [
  ...BUSQUEDA_UNO.data,
  { title: 'Campana X1', content: { usage: 'Web3D', quality: 'Thumb', uri: '/content/document/3d_package:bbb/resources/x1.glb', model_url: BBB, file_size: 30 } },
  { title: 'Sin GLB', content: { usage: 'Web3D', quality: 'Medium', uri: '/content/document/3d_package:ccc/resources/cosa.obj', file_type: 'obj', model_url: '3d_package:ccc' } },
] };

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
  return { adaptador: crearAdaptadorSmithsonian({ fetch: simulado.fetch, ahora: AHORA }), ...simulado };
}

describe('adaptador de Smithsonian 3D (volcado Open Access, sin clave)', () => {
  it('pide document.json y el shard del volcado con el id literal: nunca usa %3A', async () => {
    const shardA = await shardDe(EDAN_AAA);
    const shardB = await shardDe(EDAN_BBB);
    const urlA = urlVolcado('nmnhanthro', shardA);
    const urlB = urlVolcado('nasm', shardB);
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlA]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
      [urlDoc(BBB)]: { datos: documento(EDAN_BBB) },
      [urlB]: { texto: jsonl([filaOpenAccess(EDAN_BBB, BBB)]) },
    });

    const resultados = await adaptador.buscar('estrellas');
    expect(resultados.map((r) => r.id)).toEqual([AAA, BBB]);
    const urls = llamadas.map((l) => l.url);
    expect(urls).toHaveLength(5);
    expect(urls[0]).toBe(URL_BUSQUEDA);
    expect(urls).toEqual(expect.arrayContaining([urlDoc(AAA), urlA, urlDoc(BBB), urlB]));
    expect(urls.every((u) => !u.includes('%3A'))).toBe(true);
    expect(urls.some((u) => u.includes('3d_package:'))).toBe(true);
    expect(urls.some((u) => u.includes('api_key'))).toBe(false);
  });

  it('confirma CC0 con usage.access del volcado; ignora el copyright de asset', async () => {
    const shard = await shardDe(EDAN_AAA);
    const { adaptador } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    const [r] = await adaptador.buscar('estrellas');

    expect(r.licencia).toEqual({
      spdx: 'CC0-1.0',
      texto_original: TEXTO_CC0,
      url: URL_CC0,
      verificada: true,
      origen: `volcado Open Access S3 nmnhanthro/${shard}.txt`,
    });
    expect(r).toMatchObject({
      esquema: 'estereoscop-ia/resultado@1',
      nivel: 'busqueda',
      fuente: 'smithsonian-3d',
      titulo: 'Estereoscopio Mattey',
      autor: 'The Cleveland Museum of Art',
      url_origen: 'https://www.clevelandart.org/art/1916.242',
      url_archivo: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/medio.glb',
      formato: 'glb',
      tamano_bytes: 600,
      miniatura: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/mini.png',
      pedagogico: { descripcion: 'Un estereoscopio de madera.', fecha: '1878', institucion: 'The Cleveland Museum of Art' },
      avisos: [AVISO],
      consultado: '2026-03-04T05:06:07.000Z',
    });
    expect(JSON.stringify(r)).not.toContain('All rights reserved');
    expect(evaluarLicencia(r.licencia).decision).toBe('libre');
  });

  it('shard de varias líneas: localiza la fila buscada en el medio por indexOf', async () => {
    const shard = await shardDe(EDAN_AAA);
    const anterior = JSON.stringify(filaOpenAccess('edanmdm:otro_X', AAA));
    const buscada = JSON.stringify(filaOpenAccess(EDAN_AAA, AAA));
    const posterior = JSON.stringify(filaOpenAccess('edanmdm:otro_Y', AAA));
    const texto = [anterior, '{línea corrupta anterior', buscada, '{línea corrupta posterior', posterior].join('\n');
    expect(texto.split('\n')).toHaveLength(5);
    expect(texto.indexOf(`"url":"${EDAN_AAA}"`)).toBeGreaterThan(0); // no está ni al principio ni al final
    const { adaptador } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlVolcado('nmnhanthro', shard)]: { texto },
    });

    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia).toEqual({
      spdx: 'CC0-1.0',
      texto_original: TEXTO_CC0,
      url: URL_CC0,
      verificada: true,
      origen: `volcado Open Access S3 nmnhanthro/${shard}.txt`,
    });
    expect(r.url_origen).toBe('https://www.clevelandart.org/art/1916.242');
    expect(r.pedagogico).toEqual({
      descripcion: 'Un estereoscopio de madera.', fecha: '1878', institucion: 'The Cleveland Museum of Art',
    });
  });

  it('fila ausente en el volcado: licencia sin verificar y compuerta que excluye', async () => {
    const shard = await shardDe(EDAN_AAA);
    const { adaptador } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([filaOpenAccess('edanmdm:otro_X', AAA)]) },
      [urlVolcado('nmnhanthropology', shard)]: { status: 404 },
    });
    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia).toEqual({
      spdx: null, texto_original: '', url: null, verificada: false, origen: 'no está en Open Access',
    });
    expect(r.pedagogico).toEqual({ descripcion: null, fecha: null, institucion: null });
    expect(r.autor).toBe('Autor no informado por la fuente');
    expect(evaluarLicencia(r.licencia).decision).toBe('excluido');
  });

  it('media sin CC0 (access distinto): no se usa como licencia y queda excluido', async () => {
    const shard = await shardDe(EDAN_AAA);
    const { adaptador } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlVolcado('nmnhanthro', shard)]: {
        texto: jsonl([filaOpenAccess(EDAN_AAA, AAA, 'Usage conditions apply')]),
      },
    });
    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia).toEqual({
      spdx: null, texto_original: '', url: null, verificada: false,
      origen: '3D sin CC0 en Open Access (access: Usage conditions apply)',
    });
    expect(evaluarLicencia(r.licencia).decision).toBe('excluido');
  });

  it('registro DPO: se excluye sin consultar ninguna carpeta del volcado', async () => {
    const edan = 'edanmdm:dpo_12345';
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(edan) },
    });
    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia).toEqual({
      spdx: null, texto_original: '', url: null, verificada: false,
      origen: 'registro DPO fuera de Open Access',
    });
    expect(llamadas.map((l) => l.url)).not.toContainEqual(expect.stringContaining(BASE_VOLCADO));
    expect(llamadas).toHaveLength(2);
  });

  it('alias nmnhinvertebratezoology → nmnhinv: busca primero en la carpeta alias', async () => {
    const edan = 'edanmdm:nmnhinvertebratezoology_A1234';
    const shard = await shardDe(edan);
    expect(candidatasDe(edan)).toEqual(['nmnhinv', 'nmnhinvertebratezoology']);
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(edan) },
      [urlVolcado('nmnhinv', shard)]: { texto: jsonl([filaOpenAccess(edan, AAA)]) },
    });
    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia.spdx).toBe('CC0-1.0');
    expect(r.licencia.origen).toBe(`volcado Open Access S3 nmnhinv/${shard}.txt`);
    expect(llamadas.map((l) => l.url)).toContain(urlVolcado('nmnhinv', shard));
    expect(llamadas.map((l) => l.url)).not.toContain(urlVolcado('nmnhinvertebratezoology', shard));
  });

  it('alias con shard ausente: prueba el alias y después el prefijo tal cual', async () => {
    const edan = 'edanmdm:nmnhpaleobiology_A1234';
    const shard = await shardDe(edan);
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(edan) },
      [urlVolcado('nmnhpaleo', shard)]: { status: 404 },
      [urlVolcado('nmnhpaleobiology', shard)]: { texto: jsonl([filaOpenAccess(edan, AAA)]) },
    });
    const [r] = await adaptador.buscar('estrellas');
    expect(r.licencia.spdx).toBe('CC0-1.0');
    expect(r.licencia.origen).toBe(`volcado Open Access S3 nmnhpaleobiology/${shard}.txt`);
    expect(llamadas.map((l) => l.url)).toEqual(expect.arrayContaining([
      urlVolcado('nmnhpaleo', shard), urlVolcado('nmnhpaleobiology', shard),
    ]));
  });

  it('guarda en caché los dictámenes definitivos y reutiliza la verificación en resolver', async () => {
    const shard = await shardDe(EDAN_AAA);
    const urlA = urlVolcado('nmnhanthro', shard);
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlA]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    await adaptador.buscar('estrellas');
    const despuesDeBuscar = llamadas.length;
    await adaptador.buscar('estrellas');
    expect(llamadas.length).toBe(despuesDeBuscar + 1); // solo la nueva búsqueda

    const r = await adaptador.resolver(AAA);
    expect(llamadas.length).toBe(despuesDeBuscar + 1);
    expect(r.licencia.spdx).toBe('CC0-1.0');
  });

  it('los errores de red no se cachean: una búsqueda posterior reintenta', async () => {
    const shard = await shardDe(EDAN_AAA);
    const urlA = urlVolcado('nmnhanthro', shard);
    let fallarDoc = true;
    const fetch: Fetch = async (url) => {
      if (url === URL_BUSQUEDA) return new Response(JSON.stringify(BUSQUEDA_UNO), { status: 200 });
      if (url === urlDoc(AAA) && fallarDoc) {
        fallarDoc = false;
        return new Response('error', { status: 500 });
      }
      if (url === urlDoc(AAA)) return new Response(JSON.stringify(documento(EDAN_AAA)), { status: 200 });
      if (url === urlA) return new Response(jsonl([filaOpenAccess(EDAN_AAA, AAA)]), { status: 200 });
      throw new Error(`URL no simulada: ${url}`);
    };
    const adaptador = crearAdaptadorSmithsonian({ fetch, ahora: AHORA });

    const fallida = await adaptador.buscar('estrellas');
    expect(fallida[0].licencia).toEqual({
      spdx: null, texto_original: '', url: null, verificada: false,
      origen: 'sin verificar: error de red al consultar el volcado Open Access',
    });
    const reintentada = await adaptador.buscar('estrellas');
    expect(reintentada[0].licencia.spdx).toBe('CC0-1.0');
  });

  it('un error del volcado tampoco se guarda en caché', async () => {
    const shard = await shardDe(EDAN_AAA);
    const urlA = urlVolcado('nmnhanthro', shard);
    let fallarShard = true;
    const fetch: Fetch = async (url) => {
      if (url === URL_BUSQUEDA) return new Response(JSON.stringify(BUSQUEDA_UNO), { status: 200 });
      if (url === urlDoc(AAA)) return new Response(JSON.stringify(documento(EDAN_AAA)), { status: 200 });
      if (url === urlA) {
        if (fallarShard) { fallarShard = false; return new Response('error', { status: 500 }); }
        return new Response(jsonl([filaOpenAccess(EDAN_AAA, AAA)]), { status: 200 });
      }
      throw new Error(`URL no simulada: ${url}`);
    };
    const adaptador = crearAdaptadorSmithsonian({ fetch, ahora: AHORA });
    const fallida = await adaptador.buscar('estrellas');
    expect(fallida[0].licencia.origen).toBe('sin verificar: error de red al consultar el volcado Open Access');
    const reintentada = await adaptador.buscar('estrellas');
    expect(reintentada[0].licencia.spdx).toBe('CC0-1.0');
  });

  it('verifica con concurrencia 4 como máximo', async () => {
    const filas = Array.from({ length: 6 }, (_, i) => ({
      title: `Modelo ${i}`,
      content: { usage: 'Web3D', quality: 'Medium', uri: `/content/document/3d_package:p${i}/resources/m.glb`, model_url: `3d_package:p${i}`, file_size: 10 },
    }));
    const shard = await shardDe(EDAN_AAA);
    const fila = filaOpenAccess(EDAN_AAA, '3d_package:p0');
    fila.content.descriptiveNonRepeating.online_media.media = filas.map((_, i) => ({
      type: '3d_voyager', id: `3d_package:p${i}`, usage: { access: 'CC0' },
    }));
    const mapa: Record<string, Simulacion> = {
      [URL_BUSQUEDA]: { datos: { data: filas } },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([fila]) },
    };
    for (let i = 0; i < 6; i++) mapa[urlDoc(`3d_package:p${i}`)] = { datos: documento(EDAN_AAA) };

    let activas = 0;
    let maxima = 0;
    const fetch: Fetch = async (url) => {
      const sim = mapa[url];
      if (!sim) throw new Error(`URL no simulada: ${url}`);
      if (url !== URL_BUSQUEDA) {
        activas++;
        maxima = Math.max(maxima, activas);
        await new Promise((resolver) => setTimeout(resolver, 0));
        activas--;
      }
      return new Response(sim.texto ?? JSON.stringify(sim.datos ?? {}), { status: sim.status ?? 200 });
    };
    const resultados = await crearAdaptadorSmithsonian({ fetch, ahora: AHORA }).buscar('estrellas');
    expect(resultados).toHaveLength(6);
    expect(maxima).toBe(4);
  });

  it('por defecto verifica los primeros 12 paquetes y respeta op.limite', async () => {
    const filas = Array.from({ length: 14 }, (_, i) => ({
      title: `Modelo ${i}`,
      content: { usage: 'Web3D', quality: 'Medium', uri: `/content/document/3d_package:p${i}/resources/m.glb`, model_url: `3d_package:p${i}`, file_size: 10 },
    }));
    const shard = await shardDe(EDAN_AAA);
    const fila = filaOpenAccess(EDAN_AAA, '3d_package:p0');
    fila.content.descriptiveNonRepeating.online_media.media = filas.map((_, i) => ({
      type: '3d_voyager', id: `3d_package:p${i}`, usage: { access: 'CC0' },
    }));
    const mapa: Record<string, Simulacion> = {
      [URL_BUSQUEDA]: { datos: { data: filas } },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([fila]) },
    };
    for (let i = 0; i < 14; i++) mapa[urlDoc(`3d_package:p${i}`)] = { datos: documento(EDAN_AAA) };

    const todo = simulador(mapa);
    const resultados = await crearAdaptadorSmithsonian({ fetch: todo.fetch, ahora: AHORA }).buscar('estrellas');
    expect(resultados).toHaveLength(12);
    expect(todo.llamadas.filter((l) => l.url.startsWith(BASE_DOC))).toHaveLength(12);

    const corto = simulador(mapa);
    const dos = await crearAdaptadorSmithsonian({ fetch: corto.fetch, ahora: AHORA }).buscar('estrellas', { limite: 2 });
    expect(dos).toHaveLength(2);
    expect(corto.llamadas.filter((l) => l.url.startsWith(BASE_DOC))).toHaveLength(2);
  });

  it('resuelve las partes desde document.json, suma bytes y toma la pedagogía del volcado', async () => {
    const shard = await shardDe(EDAN_AAA);
    const urlA = urlVolcado('nmnhanthro', shard);
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlA]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    await adaptador.buscar('estrellas');
    const r = await adaptador.resolver(AAA);

    expect(llamadas.map((l) => l.url)).toEqual([URL_BUSQUEDA, urlDoc(AAA), urlA]);
    expect(r.nivel).toBe('resuelto');
    expect(r.partes).toHaveLength(2);
    expect(r.partes![0]).toEqual({
      url: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/medio.glb',
      formato: 'glb', bytes: 600, traslacion: [1, 2, 3], rotacion: [0, 0, 0, 1], unidades: 'mm',
    });
    expect(r.partes![1].url).toBe('https://3d-api.si.edu/content/document/3d_package:aaa/resources/segunda.glb');
    expect(r.url_archivo).toBe(r.partes![0].url);
    expect(r.tamano_bytes).toBe(1000);
    expect(r.pedagogico).toEqual({
      descripcion: 'Un estereoscopio de madera.', fecha: '1878', institucion: 'The Cleveland Museum of Art',
    });
    expect(JSON.stringify(r)).not.toContain('Nota de respaldo.');
    expect(JSON.stringify(r)).not.toContain('All rights reserved');
  });

  it('resolver sin búsqueda previa pide el documento y el shard, con la licencia del volcado', async () => {
    const shard = await shardDe(EDAN_AAA);
    const urlA = urlVolcado('nmnhanthro', shard);
    const { adaptador, llamadas } = con({
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlA]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    const r = await adaptador.resolver(AAA);
    expect(llamadas.map((l) => l.url)).toEqual([urlDoc(AAA), urlA]);
    expect(r.titulo).toBe('Estereoscopio Mattey');
    expect(r.url_origen).toBe('https://www.clevelandart.org/art/1916.242');
    expect(r.licencia.spdx).toBe('CC0-1.0');
    expect(llamadas.every((l) => !l.url.includes('%3A'))).toBe(true);
  });

  it('resolver ignora derivadas Web3D cuyo asset no es .glb ni .gltf', async () => {
    const shard = await shardDe(EDAN_AAA);
    const sinModelo = documento(EDAN_AAA);
    sinModelo.models = [{ derivatives: [
      { usage: 'Web3D', quality: 'Medium', assets: [{ uri: 'resources/portada.png', byteSize: 5 }] },
      { usage: 'Web3D', quality: 'Thumb', assets: [{ uri: 'resources/modelo.glb', byteSize: 10 }] },
    ] }];
    const { adaptador } = con({
      [urlDoc(AAA)]: { datos: sinModelo },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    const r = await adaptador.resolver(AAA);
    expect(r.partes).toHaveLength(1);
    expect(r.partes![0].url).toBe('https://3d-api.si.edu/content/document/3d_package:aaa/resources/modelo.glb');
  });

  it('ordena por título antes de verificar licencias: frase completa, después todas las palabras, después alguna, después el resto', async () => {
    const consulta = 'mamut craneo';
    const prefijo = '3d_package:';
    const urlBusqueda = `https://3d-api.si.edu/api/v1.0/content/file/search?q=${encodeURIComponent(consulta)}&rows=500`;
    const titulos: Record<string, string> = {
      p1: 'Objeto sin relación', // ninguna palabra
      p2: 'Cráneo de animal', // alguna
      p3: 'Mamut y cráneo', // todas, sin la frase
      p4: 'Mamut de Siberia', // alguna (después de p2)
      p5: 'Huesos de mamut cráneo', // frase completa: primero
    };
    const ids = Object.keys(titulos).map((id) => `${prefijo}${id}`);
    const filas = ids.map((id) => ({
      title: titulos[id.slice(prefijo.length)],
      content: { usage: 'Web3D', quality: 'Medium', uri: `/content/document/${id}/resources/m.glb`, model_url: id, file_size: 10 },
    }));
    const shard = await shardDe(EDAN_AAA);
    const fila = filaOpenAccess(EDAN_AAA, ids[0]);
    fila.content.descriptiveNonRepeating.online_media.media = ids.slice(1).map((id) => ({
      type: '3d_voyager', id, usage: { access: 'CC0' },
    }));
    const mapa: Record<string, Simulacion> = {
      [urlBusqueda]: { datos: { data: filas } },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([fila]) },
    };
    for (const id of ids.slice(1)) mapa[urlDoc(id)] = { datos: documento(EDAN_AAA) };

    const simulado = simulador(mapa);
    const resultados = await crearAdaptadorSmithsonian({ fetch: simulado.fetch, ahora: AHORA })
      .buscar(consulta, { limite: 4 });

    expect(resultados.map((r) => r.id)).toEqual([`${prefijo}p5`, `${prefijo}p3`, `${prefijo}p2`, `${prefijo}p4`]);
    expect(resultados.every((r) => r.licencia.spdx === 'CC0-1.0')).toBe(true);
    // El descartado por el límite ni siquiera se verificó: el orden se aplicó antes de pedir licencias.
    expect(simulado.llamadas.map((l) => l.url)).not.toContain(urlDoc(ids[0]));
  });

  it('pasa la señal, traduce errores al castellano y no escribe en consola', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const shard = await shardDe(EDAN_AAA);
    const control = new AbortController();
    const { adaptador, llamadas } = con({
      [URL_BUSQUEDA]: { datos: BUSQUEDA_UNO },
      [urlDoc(AAA)]: { datos: documento(EDAN_AAA) },
      [urlVolcado('nmnhanthro', shard)]: { texto: jsonl([filaOpenAccess(EDAN_AAA, AAA)]) },
    });
    await adaptador.buscar('estrellas', { senal: control.signal });
    expect(llamadas.every((l) => l.init?.signal === control.signal)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();

    const estado = con({ [URL_BUSQUEDA]: { datos: {}, status: 500 } });
    await expect(estado.adaptador.buscar('estrellas')).rejects.toThrow(/estado 500/);
    const roto = con({ [URL_BUSQUEDA]: { texto: 'no es json' } });
    await expect(roto.adaptador.buscar('estrellas')).rejects.toThrow(/JSON inválida/);
  });
});

describe('miniatura y tamaño desde document.json (la búsqueda no siempre los trae)', () => {
  it('toma la imagen Thumb (o Low) de metas[].images y el byteSize del asset elegido', async () => {
    const { miniaturaDelDocumento, bytesDelDocumento } = await import('./smithsonian');
    const base = 'https://3d-api.si.edu/content/document/3d_package:x/';
    const doc = {
      metas: [{ images: [{ uri: 'M-image-low.jpg', quality: 'Low' }, { uri: 'M-image-thumb.jpg', quality: 'Thumb' }] }],
      models: [{ derivatives: [{ usage: 'Web3D', quality: 'Medium', assets: [{ uri: 'M-150k-2048-medium.glb', byteSize: 1732564 }] }] }],
    };
    expect(miniaturaDelDocumento(doc, base)).toBe(base + 'M-image-thumb.jpg');
    expect(miniaturaDelDocumento({ metas: [{ images: [{ uri: 'M-image-low.jpg', quality: 'Low' }] }] }, base)).toBe(base + 'M-image-low.jpg');
    expect(miniaturaDelDocumento({}, base)).toBeNull();
    expect(bytesDelDocumento(doc, base + 'M-150k-2048-medium.glb')).toBe(1732564);
    expect(bytesDelDocumento(doc, base + 'otro.glb')).toBeNull();
    expect(bytesDelDocumento(doc, null)).toBeNull();
  });
});
