import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import esquema from './resultado.schema.json';
import { MAX_PAGINAS_EXTRA_TARJETAS, RESERVA_POST_PAGINAS_EXTRA, TOPE_CONSULTAS_BUSQUEDA_FOTOS, buscarEnCommons, categoriasDePagina, crearAdaptadorCommons3D, crearAdaptadorCommonsFotos, spdxDeCommons, tieneVerificacionAnaglifoPendiente, verificacionAnaglifoPendiente } from './commons';
import { CATEGORIA_DENNIS, CATEGORIA_WALLACH } from './filtro-metadatos';
import { validarResultado } from './resultado';

const pagina = (titulo: string, indice: number, licencia: string, url: string) => ({
  title: titulo, index: indice,
  imageinfo: [{
    url, size: 12345, thumburl: url + '/320px.png', descriptionurl: 'https://commons.wikimedia.org/wiki/' + titulo,
    extmetadata: {
      LicenseShortName: { value: licencia === 'pd' ? 'Public domain' : licencia.toUpperCase() },
      License: { value: licencia }, UsageTerms: { value: '' },
      Artist: { value: '<a href="x">Ana &amp; Luis</a>' },
      ImageDescription: { value: '<p>Una descripción</p>' },
    },
  }],
});

/** Página de foto estéreo con imageinfo a medida (MIME, thumburl, etc.). */
const paginaFoto = (titulo: string, ii: Record<string, unknown>) => ({
  title: titulo, index: 1,
  imageinfo: [{
    size: 12345,
    descriptionurl: 'https://commons.wikimedia.org/wiki/' + titulo.replace(/^File:/, ''),
    extmetadata: {
      LicenseShortName: { value: 'Public domain' },
      License: { value: 'pd' }, UsageTerms: { value: '' },
      Artist: { value: '<a href="x">Ana &amp; Luis</a>' },
    },
    ...ii,
  }],
});

/** Página con categorías, como las entrega la API cuando se pide prop=imageinfo|categories. */
const paginaCats = (pageid: number, titulo: string, indice: number, categorias: string[]) => ({
  pageid, title: titulo, index: indice,
  categories: categorias.map((c) => ({ ns: 14, title: c })),
  imageinfo: [{
    url: `https://upload.wikimedia.org/${pageid}.jpg`, size: 100, mime: 'image/jpeg',
    thumburl: `https://upload.wikimedia.org/${pageid}/320px.jpg`,
    descriptionurl: 'https://commons.wikimedia.org/wiki/' + titulo.replace(/^File:/, ''),
    extmetadata: { LicenseShortName: { value: 'Public domain' }, License: { value: 'pd' }, Artist: { value: 'Ana' } },
  }],
});

/** Página de tarjeta con categorías y, a medida, dimensiones del original (como con prop=imageinfo|categories). */
const paginaTarjeta = (pageid: number, titulo: string, indice: number, categorias: string[], dimension?: [number, number]) => ({
  pageid, title: titulo, index: indice,
  categories: categorias.map((c) => ({ ns: 14, title: c })),
  imageinfo: [{
    url: `https://upload.wikimedia.org/${pageid}.jpg`, size: 100, mime: 'image/jpeg',
    ...(dimension ? { width: dimension[0], height: dimension[1] } : {}),
    thumburl: `https://upload.wikimedia.org/${pageid}/320px.jpg`,
    descriptionurl: 'https://commons.wikimedia.org/wiki/' + titulo.replace(/^File:/, ''),
    extmetadata: { LicenseShortName: { value: 'Public domain' }, License: { value: 'pd' }, Artist: { value: 'Ana' } },
  }],
});

function falso(respuestas: Record<string, unknown>) {
  const pedidos: string[] = [];
  const f = (async (url: string) => {
    pedidos.push(String(url));
    const clave = Object.keys(respuestas).find((k) => decodeURIComponent(String(url)).includes(k)) ?? '';
    const valor = respuestas[clave];
    if (valor instanceof Error) throw valor; // rechazo de red crudo
    if (valor instanceof Response) return valor; // respuesta con estado a medida (500, etc.)
    return new Response(JSON.stringify(valor ?? {}), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, pedidos };
}

describe('commons', () => {
  it('convierte los códigos de licencia de Commons a SPDX', () => {
    expect(spdxDeCommons('cc0')).toBe('CC0-1.0');
    expect(spdxDeCommons('cc-by-sa-4.0')).toBe('CC-BY-SA-4.0');
    expect(spdxDeCommons('cc-by-nc-2.0')).toBe('CC-BY-NC-2.0');
    expect(spdxDeCommons('pd')).toBeNull();
    expect(spdxDeCommons(null)).toBeNull();
  });

  it('busca modelos 3D, respeta el orden de Commons y descarta lo que no es 3D', async () => {
    const { f, pedidos } = falso({ 'filetype:3d': { query: { pages: {
      2: pagina('File:Skull_B.stl', 2, 'cc-by-4.0', 'https://upload.wikimedia.org/b/Skull_B.stl'),
      1: pagina('File:Skull_A.stl', 1, 'cc0', 'https://upload.wikimedia.org/a/Skull_A.stl'),
      3: pagina('File:Foto.jpg', 3, 'cc0', 'https://upload.wikimedia.org/c/Foto.jpg'),
    } } } });
    const rs = await crearAdaptadorCommons3D({ fetch: f, ahora: () => new Date('2026-12-07T00:00:00Z') }).buscar('skull');
    expect(pedidos[0]).toContain('origin=*');
    expect(rs.map((r) => r.titulo)).toEqual(['Skull A', 'Skull B']);
    expect(rs[0].licencia.spdx).toBe('CC0-1.0');
    expect(rs[0].autor).toBe('Ana & Luis');
    expect(rs[0].fuente).toBe('commons-3d');
    for (const r of rs) expect(validarResultado({ sha256: null, ...r })).toEqual([]);
  });

  it('intercala anaglifos y tarjetas en las fotos estéreo', async () => {
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: { 1: pagina('File:Mars_anaglyph.jpg', 1, 'pd', 'https://upload.wikimedia.org/m/a.jpg') } } },
      'deepcat:Stereo_cards': { query: { pages: { 1: pagina('File:Card.jpg', 1, 'pd', 'https://upload.wikimedia.org/m/c.jpg') } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('mars');
    expect(rs.map((r) => [r.tipo, r.foto?.forma])).toEqual([['foto_estereo', 'anaglifo_rojo_cian'], ['foto_estereo', 'tarjeta']]);
    expect(rs[0].licencia.texto_original).toContain('Public domain');
  });

  // ——— categorías ———

  it('pide categorías solo en la búsqueda de tarjetas (con gsroffset 0 y gsrlimit acotado), no en la de anaglifos', async () => {
    const fotos = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
    });
    await crearAdaptadorCommonsFotos({ fetch: fotos.f }).buscar('mars');
    expect(fotos.pedidos).toHaveLength(2);
    const ana = fotos.pedidos.map((p) => decodeURIComponent(p)).find((u) => u.includes('deepcat:Anaglyphs'))!;
    const tar = fotos.pedidos.map((p) => decodeURIComponent(p)).find((u) => u.includes('deepcat:Stereo_cards'))!;
    // Anaglyphs sin categorías: no pasa por el filtro de metadatos ni gasta rondas de clcontinue.
    expect(ana).toMatch(/prop=imageinfo(&|$)/);
    expect(ana).not.toContain('categories');
    expect(ana).not.toContain('cllimit');
    expect(ana).not.toContain('gsroffset');
    // Tarjetas con categorías, gsroffset inicial 0 y gsrlimit = mitad (12 / 2 = 6).
    expect(tar).toContain('prop=imageinfo|categories');
    expect(tar).toContain('cllimit=max');
    expect(tar).toContain('gsroffset=0');
    expect(tar).toContain('gsrlimit=6');
    const d3 = falso({ 'filetype:3d': { query: { pages: {} } } });
    await crearAdaptadorCommons3D({ fetch: d3.f }).buscar('skull');
    expect(d3.pedidos).toHaveLength(1);
    expect(decodeURIComponent(d3.pedidos[0])).toMatch(/prop=imageinfo(&|$)/);
    expect(decodeURIComponent(d3.pedidos[0])).not.toContain('categories');
    expect(d3.pedidos[0]).not.toContain('cllimit');
  });

  it('sigue la paginación de categorías por clcontinue, fusiona las páginas y se detiene sin clcontinue', async () => {
    // Ronda 1: dos páginas y un continue con clcontinue. Ronda 2: las mismas páginas
    // reaparecen con categorías nuevas más una página extra, y el continue ya solo trae
    // gsroffset: ahí se corta (el gsroffset no se sigue).
    const ronda1 = {
      continue: { clcontinue: 'Anaglyphs|NEXT', continue: '||' },
      query: { pages: {
        10: paginaCats(10, 'File:A.jpg', 1, ['Category:Anaglyphs', 'Category:Mars']),
        20: paginaCats(20, 'File:B.jpg', 2, ['Category:Anaglyphs']),
      } },
    };
    const ronda2 = {
      continue: { gsroffset: 24 },
      query: { pages: {
        10: paginaCats(10, 'File:A.jpg', 1, ['Category:Anaglyphs', 'Category:Mars', 'Category:Rovers']),
        20: paginaCats(20, 'File:B.jpg', 2, ['Category:Anaglyphs', 'Category:Cards']),
        30: paginaCats(30, 'File:C.jpg', 3, ['Category:Cards']),
      } },
    };
    // Orden de las claves: la ronda 2 lleva ambas marcas, gana la de clcontinue.
    const { f, pedidos } = falso({ 'clcontinue=': ronda2, 'deepcat:Anaglyphs': ronda1 });
    const paginas = await buscarEnCommons(f, 'filetype:bitmap deepcat:Anaglyphs', 'mars', 12, undefined, true);
    // Dos rondas: la original y una sola con clcontinue; sin gsroffset en la URL de la segunda.
    expect(pedidos).toHaveLength(2);
    expect(decodeURIComponent(pedidos[1])).toContain('clcontinue=Anaglyphs|NEXT');
    expect(decodeURIComponent(pedidos[1])).toContain('continue=||');
    expect(decodeURIComponent(pedidos[1])).not.toContain('gsroffset');
    // Los parámetros originales se mantienen en la continuación.
    expect(decodeURIComponent(pedidos[1])).toContain('deepcat:Anaglyphs');
    expect(decodeURIComponent(pedidos[1])).toContain('prop=imageinfo|categories');
    // Fusión por pageid: una página por id, sin duplicar resultados, ordenadas por index.
    expect(paginas.map((p) => p.title)).toEqual(['File:A.jpg', 'File:B.jpg', 'File:C.jpg']);
    // Categorías acumuladas de ambas rondas, sin duplicar por título.
    expect(categoriasDePagina(paginas[0])).toEqual(['Anaglyphs', 'Mars', 'Rovers']);
    expect(categoriasDePagina(paginas[1])).toEqual(['Anaglyphs', 'Cards']);
    expect(categoriasDePagina(paginas[2])).toEqual(['Cards']);
  });

  it('las fotos estéreo no duplican resultados cuando la búsqueda de tarjetas pagina categorías', async () => {
    const ronda1 = {
      continue: { clcontinue: 'A|B', continue: '||' },
      query: { pages: { 10: paginaCats(10, 'File:A.jpg', 1, ['Category:Stereo cards']) } },
    };
    const ronda2 = {
      continue: { gsroffset: 12 },
      query: { pages: {
        10: paginaCats(10, 'File:A.jpg', 1, ['Category:Stereo cards', 'Category:Mars']),
        30: paginaCats(30, 'File:C.jpg', 3, ['Category:Stereo cards']),
      } },
    };
    const { f } = falso({
      'gsroffset=12': { query: { pages: {} } },
      'clcontinue=': ronda2,
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('mars');
    expect(rs.map((r) => r.id)).toEqual(['File:A.jpg', 'File:C.jpg']);
  });

  it('pone un tope de 15 rondas al seguimiento de categorías y respeta la señal de aborto', async () => {
    const siempre = { continue: { clcontinue: 'X', continue: '||' }, query: { pages: {} } };
    const pedidos: string[] = [];
    const f = (async (url: string) => {
      pedidos.push(String(url));
      return new Response(JSON.stringify(siempre), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    // Tope: aunque la API siempre devuelva clcontinue, a lo sumo 15 rondas.
    const paginas = await buscarEnCommons(f, 'filetype:bitmap deepcat:Anaglyphs', 'x', 5, undefined, true);
    expect(pedidos).toHaveLength(15);
    expect(paginas).toEqual([]);
    // Y el aborto interrumpe la paginación en la ronda en curso.
    const pedidos2: string[] = [];
    const control2 = new AbortController();
    const f2 = (async (url: string) => {
      pedidos2.push(String(url));
      if (pedidos2.length === 2) { control2.abort(); throw new DOMException('aborted', 'AbortError'); }
      return new Response(JSON.stringify(siempre), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    await expect(buscarEnCommons(f2, 'filetype:bitmap deepcat:Anaglyphs', 'x', 5, control2.signal, true)).rejects.toThrow();
    expect(pedidos2).toHaveLength(2);
  });

  it('categoriasDePagina quita el prefijo, ignora vacíos y deduplica', () => {
    expect(categoriasDePagina({
      categories: [
        { ns: 14, title: 'Category:Anaglyphs' },
        { ns: 14, title: 'Category:Anaglyphs' }, // duplicada
        { ns: 14, title: 'Category:' }, // vacía
        { ns: 14, title: 'Category:Mars' },
      ],
    })).toEqual(['Anaglyphs', 'Mars']);
    // Sin categories, o página ausente: lista vacía, nunca undefined.
    expect(categoriasDePagina({})).toEqual([]);
    expect(categoriasDePagina({ categories: [] })).toEqual([]);
    expect(categoriasDePagina(null)).toEqual([]);
    expect(categoriasDePagina(undefined)).toEqual([]);
  });

  // ——— filtro de metadatos en commons-fotos ———

  it('filtra dorsos, reversos, postales, verticales y Wallach sin Dennis en Stereo_cards', async () => {
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: {
        1: paginaTarjeta(1, 'File:Dorso.jpg', 1, ['Backs of stereo cards from the MET', 'Stereo cards']),
        2: paginaTarjeta(2, 'File:Reverso.jpg', 2, ['Reverses of stereo cards']),
        3: paginaTarjeta(3, 'File:Postal.jpg', 3, ['Postcards', 'Views of Buenos Aires']),
        4: paginaTarjeta(4, 'File:Vertical.jpg', 4, ['Stereo cards'], [600, 900]),
        5: paginaTarjeta(5, 'File:Wallach.jpg', 5, [CATEGORIA_WALLACH, 'Photographs by Napoleon Sarony']),
        // Las rescatables sí entran: Wallach con Dennis y postal con estéreo explícito.
        6: paginaTarjeta(6, 'File:Philadelphia.jpg', 6, [CATEGORIA_WALLACH, CATEGORIA_DENNIS, 'Stereographs of United States']),
        7: paginaTarjeta(7, 'File:Postal_estereo.jpg', 7, ['Postcards', 'Stereo cards from the MET']),
      } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    expect(rs.map((r) => [r.id, r.foto?.forma])).toEqual([
      ['File:Philadelphia.jpg', 'tarjeta'],
      ['File:Postal_estereo.jpg', 'tarjeta'],
    ]);
  });

  it('NO aplica el filtro de metadatos a los anaglifos de Anaglyphs', async () => {
    // Categorías y dimensiones que el filtro rechazaría de plano: postal, dorso y vertical.
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: {
        1: paginaTarjeta(1, 'File:Mars_vertical.jpg', 1, ['Postcards', 'Backs of stereo cards'], [600, 900]),
      } } },
      'deepcat:Stereo_cards': { query: { pages: {
        2: paginaTarjeta(2, 'File:Card.jpg', 2, ['Stereo cards'], [900, 600]),
      } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('mars');
    expect(rs.map((r) => [r.id, r.foto?.forma])).toEqual([
      ['File:Mars_vertical.jpg', 'anaglifo_rojo_cian'],
      ['File:Card.jpg', 'tarjeta'],
    ]);
  });

  it('tarjetas sin categorías ni dimensiones pasan el filtro sin cambios', async () => {
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: { 1: pagina('File:Card.jpg', 1, 'pd', 'https://upload.wikimedia.org/m/c.jpg') } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('card');
    expect(rs.map((r) => r.id)).toEqual(['File:Card.jpg']);
  });

  // ——— presupuesto de consultas y páginas extra en commons-fotos ———

  it('exporta los topes de la búsqueda de fotos', () => {
    expect(TOPE_CONSULTAS_BUSQUEDA_FOTOS).toBe(10);
    expect(MAX_PAGINAS_EXTRA_TARJETAS).toBe(2);
    expect(RESERVA_POST_PAGINAS_EXTRA).toBe(2);
  });

  it('pide páginas extra de tarjetas cuando el filtro descarta los resultados, sin duplicados', async () => {
    const postales = (base: number) => Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [String(base + i), paginaTarjeta(base + i, `File:Postal_${base}_${i}.jpg`, i + 1, ['Postcards'], [1200, 700])]));
    const ronda1 = { continue: { gsroffset: '6' }, query: { pages: postales(1) } };
    const extra1 = { continue: { gsroffset: '12' }, query: { pages: postales(10) } };
    const extra2 = {
      query: { pages: {
        101: paginaTarjeta(101, 'File:Buena_A.jpg', 1, ['Stereo cards'], [1200, 700]),
        102: paginaTarjeta(102, 'File:Buena_B.jpg', 2, ['Stereo cards'], [1200, 700]),
      } },
    };
    const { f, pedidos } = falso({
      'gsroffset=12': extra2,
      'gsroffset=6': extra1,
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    // Tres consultas de tarjetas: la inicial y dos páginas extra (tope MAX_PAGINAS_EXTRA_TARJETAS).
    const tarjetasPedidos = pedidos.filter((p) => p.includes('deepcat%3AStereo_cards'));
    expect(tarjetasPedidos).toHaveLength(3);
    expect(decodeURIComponent(tarjetasPedidos[1])).toContain('gsroffset=6');
    expect(decodeURIComponent(tarjetasPedidos[2])).toContain('gsroffset=12');
    // Solo pasan las dos tarjetas aceptadas de la última página: las postales quedan afuera
    // (el rescate no las salva) y no hay duplicados entre páginas.
    expect(rs.map((r) => r.id)).toEqual(['File:Buena_A.jpg', 'File:Buena_B.jpg']);
    // El rescate de postales acota el total de la búsqueda a TOPE_POSTALES_RESCATE (8),
    // aunque las dos páginas sumen 12 candidatas; van primero las de las páginas tempranas.
    const rescate = decodeURIComponent(pedidos.find((p) => p.includes('iiurlwidth=560'))!);
    const titulosRescate = rescate.split('titles=')[1].split('&')[0].split('|');
    expect(titulosRescate).toHaveLength(8);
    expect(titulosRescate).toEqual([
      'File:Postal_1_0.jpg', 'File:Postal_1_1.jpg', 'File:Postal_1_2.jpg', 'File:Postal_1_3.jpg',
      'File:Postal_1_4.jpg', 'File:Postal_1_5.jpg', 'File:Postal_10_0.jpg', 'File:Postal_10_1.jpg',
    ]);
  });

  it('respeta el tope fijo de consultas API contando clcontinue, rescate y rasterización', async () => {
    const rondaSiempre = {
      continue: { clcontinue: 'X', continue: '||', gsroffset: '6' },
      query: { pages: { 1: paginaFoto('File:Carta_lago.tiff', { url: 'https://upload.wikimedia.org/carta.tiff', mime: 'image/tiff', thumburl: 'https://thumb.wikimedia.org/carta/320px.jpg' }) } },
    };
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': rondaSiempre,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lago');
    // Las rondas de clcontinue de la primera página frenan en la reserva (8 consultas),
    // dejando cupo para la rasterización (2048) del TIFF dentro del tope fijo de 10.
    expect(pedidos.length).toBeLessThanOrEqual(TOPE_CONSULTAS_BUSQUEDA_FOTOS);
    expect(pedidos.filter((p) => p.includes('deepcat%3AStereo_cards')).length)
      .toBeLessThanOrEqual(TOPE_CONSULTAS_BUSQUEDA_FOTOS - RESERVA_POST_PAGINAS_EXTRA - 1);
    expect(pedidos.some((p) => p.includes('iiurlwidth=560'))).toBe(false);
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(true);
    // La tarjeta (siempre la misma página) aparece una sola vez.
    expect(rs.map((r) => r.id)).toEqual(['File:Carta_lago.tiff']);
  });

  it('si una página extra falla (red o HTTP), conserva los resultados ya obtenidos y no falla la búsqueda', async () => {
    // El filtro descarta una postal de la primera página: recién ahí se pide una página extra,
    // que falla (red o HTTP); la búsqueda conserva lo ya obtenido y termina bien igual.
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: {
        1: paginaTarjeta(1, 'File:Buena.jpg', 1, ['Stereo cards'], [1200, 700]),
        2: paginaTarjeta(2, 'File:Postal.jpg', 2, ['Postcards'], [1200, 700]),
      } },
    };
    const fallas: unknown[] = [new Error('red cortada'), new Response('boom', { status: 500 })];
    for (const falla of fallas) {
      const { f, pedidos } = falso({
        'deepcat:Anaglyphs': { query: { pages: {} } },
        'gsroffset=6': falla,
        'deepcat:Stereo_cards': ronda1,
      });
      const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
      expect(rs.map((r) => r.id)).toEqual(['File:Buena.jpg']);
      // La página extra se intentó y falló: la búsqueda termina bien igual.
      expect(pedidos.some((p) => p.includes('gsroffset=6'))).toBe(true);
    }
  });

  it('propaga el AbortError de una página extra', async () => {
    const control = new AbortController();
    // Con una postal descartada por el filtro corresponde pedir una página extra; el aborto
    // interrumpe exactamente esa consulta.
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: {
        1: paginaTarjeta(1, 'File:Buena.jpg', 1, ['Stereo cards'], [1200, 700]),
        2: paginaTarjeta(2, 'File:Postal.jpg', 2, ['Postcards'], [1200, 700]),
      } },
    };
    const pedidos: string[] = [];
    const f = (async (url: string) => {
      pedidos.push(String(url));
      if (String(url).includes('gsroffset=6')) { control.abort(); throw new DOMException('aborted', 'AbortError'); }
      if (String(url).includes('deepcat:Anaglyphs')) return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
      return new Response(JSON.stringify(ronda1), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(crearAdaptadorCommonsFotos({ fetch: f }).buscar('views', { senal: control.signal })).rejects.toThrow();
  });

  it('no pide páginas extra si el filtro no descartó ninguna tarjeta, aunque haya pocos anaglifos', async () => {
    // Un solo anaglifo y una tarjeta aceptada: el filtro no descartó nada, así que aunque
    // Commons siga teniendo resultados (gsroffset presente) no se pide ninguna página extra.
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: { 1: paginaTarjeta(1, 'File:Buena.jpg', 1, ['Stereo cards'], [1200, 700]) } },
    };
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: { 10: paginaTarjeta(10, 'File:Anaglifo_unico.jpg', 1, ['Anaglyphs'], [1200, 700]) } } },
      'gsroffset=6': { query: { pages: {} } },
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    expect(rs.map((r) => [r.id, r.foto?.forma])).toEqual([
      ['File:Anaglifo_unico.jpg', 'anaglifo_rojo_cian'],
      ['File:Buena.jpg', 'tarjeta'],
    ]);
    // Dos búsquedas iniciales, nada más: 0 páginas extra.
    expect(pedidos).toHaveLength(2);
    expect(pedidos.some((p) => p.includes('gsroffset=6'))).toBe(false);
  });

  it('cuando el filtro sí descarta, la página extra apunta a reponer hasta mitad (no a limite - anaglifos)', async () => {
    // 1 tarjeta aceptada + 4 postales descartadas, y 2 anaglifos: con el criterio viejo
    // (limite - anaglifos.length) el gsrlimit extra sería 9; reponiendo hasta mitad es 5.
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: {
        1: paginaTarjeta(1, 'File:Buena.jpg', 1, ['Stereo cards'], [1200, 700]),
        2: paginaTarjeta(2, 'File:Postal_1.jpg', 2, ['Postcards'], [1200, 700]),
        3: paginaTarjeta(3, 'File:Postal_2.jpg', 3, ['Postcards'], [1200, 700]),
        4: paginaTarjeta(4, 'File:Postal_3.jpg', 4, ['Postcards'], [1200, 700]),
        5: paginaTarjeta(5, 'File:Postal_4.jpg', 5, ['Postcards'], [1200, 700]),
      } },
    };
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {
        10: paginaTarjeta(10, 'File:Anaglifo_A.jpg', 1, ['Anaglyphs'], [1200, 700]),
        11: paginaTarjeta(11, 'File:Anaglifo_B.jpg', 2, ['Anaglyphs'], [1200, 700]),
      } } },
      'gsroffset=6': { query: { pages: {} } },
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    expect(rs.map((r) => r.id)).toEqual([
      'File:Anaglifo_A.jpg', 'File:Buena.jpg', 'File:Anaglifo_B.jpg',
    ]);
    const extra = decodeURIComponent(pedidos.find((p) => p.includes('gsroffset=6'))!);
    expect(extra).toContain('gsrlimit=5'); // mitad (6) - 1 aceptada; reponer lo descartado
    expect(extra).toContain('gsroffset=6');
  });

  it('las páginas extra respetan la reserva: el rescate de postales y la rasterización corren dentro del tope de 10', async () => {
    // Presupuesto: 1 anaglifos + 1 ronda inicial de tarjetas (6 postales descartadas) +
    // 3 rondas de la página extra (con clcontinue) + 1 página extra más + 1 rescate (560 px)
    // + 1 rasterización (2048 px) = 8 consultas, dentro del tope de 10 con la reserva intacta.
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: {
        1: paginaTarjeta(1, 'File:Postal_1.jpg', 1, ['Postcards'], [1200, 700]),
        2: paginaTarjeta(2, 'File:Postal_2.jpg', 2, ['Postcards'], [1200, 700]),
        3: paginaTarjeta(3, 'File:Postal_3.jpg', 3, ['Postcards'], [1200, 700]),
        4: paginaTarjeta(4, 'File:Postal_4.jpg', 4, ['Postcards'], [1200, 700]),
        5: paginaTarjeta(5, 'File:Postal_5.jpg', 5, ['Postcards'], [1200, 700]),
        6: paginaTarjeta(6, 'File:Postal_6.jpg', 6, ['Postcards'], [1200, 700]),
      } },
    };
    const extraConClcontinue = {
      continue: { clcontinue: 'B', continue: '||', gsroffset: '12' },
      query: { pages: { 100: paginaFoto('File:Buena.tiff', { url: 'https://upload.wikimedia.org/buena.tiff', mime: 'image/tiff', thumburl: 'https://thumb.wikimedia.org/buena/320px.jpg' }) } },
    };
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'clcontinue=B': { continue: { clcontinue: 'C', continue: '||' }, query: { pages: {} } },
      'clcontinue=C': { query: { pages: {} } },
      'gsroffset=6': extraConClcontinue,
      'gsroffset=12': { query: { pages: {} } },
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    expect(rs.map((r) => r.id)).toEqual(['File:Buena.tiff']);
    // El tope total sigue siendo 10 y no se lo consumieron las páginas extra: 8 consultas,
    // dejando las 2 reservadas para el rescate (560) y la rasterización (2048), que corrieron.
    expect(pedidos).toHaveLength(8);
    expect(pedidos.some((p) => p.includes('iiurlwidth=560'))).toBe(true);
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(true);
    expect(pedidos.length).toBeLessThanOrEqual(TOPE_CONSULTAS_BUSQUEDA_FOTOS);
  });

  it('descarta completa una página extra con categorías incompletas (clcontinue pendiente al tocar el límite de la reserva)', async () => {
    // La página extra trae una tarjeta válida pero clcontinue nunca termina: al llegar al
    // límite efectivo (10 - 2 de reserva) el bucle se corta con categorías truncadas, la
    // página extra se descarta entera (la tarjeta no aparece) y la reserva queda para el rescate.
    const truncada = {
      continue: { clcontinue: 'X', continue: '||', gsroffset: '12' },
      query: { pages: { 100: paginaTarjeta(100, 'File:Truncada.jpg', 1, ['Stereo cards'], [1200, 700]) } },
    };
    const ronda1 = {
      continue: { gsroffset: '6' },
      query: { pages: {
        1: paginaTarjeta(1, 'File:Postal_1.jpg', 1, ['Postcards'], [1200, 700]),
        2: paginaTarjeta(2, 'File:Postal_2.jpg', 2, ['Postcards'], [1200, 700]),
        3: paginaTarjeta(3, 'File:Postal_3.jpg', 3, ['Postcards'], [1200, 700]),
        4: paginaTarjeta(4, 'File:Postal_4.jpg', 4, ['Postcards'], [1200, 700]),
        5: paginaTarjeta(5, 'File:Postal_5.jpg', 5, ['Postcards'], [1200, 700]),
        6: paginaTarjeta(6, 'File:Postal_6.jpg', 6, ['Postcards'], [1200, 700]),
      } },
    };
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'gsroffset=6': truncada,
      'clcontinue=X': truncada,
      'deepcat:Stereo_cards': ronda1,
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('views');
    // La página extra se descartó completa: la tarjeta (válida, pero con categorías truncadas)
    // no se filtra ni aparece; tampoco las postales, que quedaron sin rescate exitoso.
    expect(rs).toEqual([]);
    // Rondas de tarjetas: la inicial + las de la página extra hasta el límite efectivo
    // (10 - 2): 1 anaglifos + 1 inicial + 6 rondas extra = 8, y la reserva alcanzó al rescate.
    expect(pedidos).toHaveLength(9);
    expect(pedidos.some((p) => p.includes('iiurlwidth=560'))).toBe(true);
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(false);
  });

  it('acota la salida de commons-fotos al límite pedido', async () => {
    const paginas: Record<string, unknown> = {};
    for (let i = 1; i <= 20; i++) paginas[i] = pagina(`File:Anaglifo_${i}.jpg`, i, 'pd', `https://upload.wikimedia.org/${i}.jpg`);
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: paginas } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('mars');
    expect(rs).toHaveLength(12); // límite por omisión
  });

  // Caso real verificado en vivo: TIFF de la NYPL en Commons, no decodificable por el navegador.
  const TITULO_NYPL = 'File:Lake at the Zoo, Cincinnati, Ohio (NYPL b12647398-69529).tiff';
  const TIFF_NYPL = 'https://upload.wikimedia.org/wikipedia/commons/e/e2/Lake_at_the_Zoo%2C_Cincinnati%2C_Ohio_%28NYPL_b12647398-69529%29.tiff';
  const THUMB_320_NYPL = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Lake_at_the_Zoo%2C_Cincinnati%2C_Ohio_%28NYPL_b12647398-69529%29.tiff/lossy-page1-330px-Lake_at_the_Zoo%2C_Cincinnati%2C_Ohio_%28NYPL_b12647398-69529%29.tiff.jpg?utm_source=visor';
  const THUMB_ALTA_NYPL = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Lake_at_the_Zoo%2C_Cincinnati%2C_Ohio_%28NYPL_b12647398-69529%29.tiff/lossy-page1-1920px-Lake_at_the_Zoo%2C_Cincinnati%2C_Ohio_%28NYPL_b12647398-69529%29.tiff.jpg?utm_source=visor';

  it('sirve el TIFF de la NYPL como la rasterización de ~2048 px en JPEG', async () => {
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } },
      'iiurlwidth=2048': { query: { pages: { 1: { title: TITULO_NYPL, imageinfo: [{ url: TIFF_NYPL, thumburl: THUMB_ALTA_NYPL }] } } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f, ahora: () => new Date('2026-12-27T00:00:00Z') }).buscar('lake zoo');
    expect(rs).toHaveLength(1);
    const r = rs[0];
    expect(validarResultado({ sha256: null, ...r })).toEqual([]);
    expect(r.tipo).toBe('foto_estereo');
    // url_archivo: la versión rasterizada de alta resolución, sin el parámetro de seguimiento.
    expect(r.url_archivo).toBe(THUMB_ALTA_NYPL.split('?')[0]);
    expect(r.url_archivo!.endsWith('.jpg')).toBe(true);
    // La miniatura sigue siendo la liviana de ~320 px, tal cual la entrega la API.
    expect(r.miniatura).toBe(THUMB_320_NYPL);
    // El origen, la licencia y el autor siguen apuntando al original en Commons.
    expect(r.url_origen).toBe('https://commons.wikimedia.org/wiki/Lake at the Zoo, Cincinnati, Ohio (NYPL b12647398-69529).tiff');
    expect(r.titulo).toBe('Lake at the Zoo, Cincinnati, Ohio (NYPL b12647398-69529)');
    expect(r.licencia.texto_original).toContain('Public domain');
    expect(r.autor).toBe('Ana & Luis');
    expect(r.tamano_bytes).toBe(12345);
    // Dos búsquedas (anaglifos y tarjetas) + una consulta de alta resolución, nada más.
    expect(pedidos).toHaveLength(3);
    const alta = pedidos.find((p) => p.includes('iiurlwidth=2048'));
    expect(alta).toBeTruthy();
    expect(decodeURIComponent(alta!)).toContain('Lake');
    expect(alta).toContain('iiprop=url%7Csize%7Cmime');
    // Ningún pedido de más para las búsquedas: el ancho 320 sigue intacto.
    expect(pedidos.filter((p) => p.includes('iiurlwidth=320'))).toHaveLength(2);
  });

  it('deja intactas las fotos en formatos nativos y no hace consultas extra', async () => {
    const mimes = ['image/jpeg', 'IMAGE/JPEG; charset=binary', 'image/png', 'image/webp', 'IMAGE/GIF ; charset=utf-8'];
    const urls = ['https://upload.wikimedia.org/a.jpg', 'https://upload.wikimedia.org/b.jpg', 'https://upload.wikimedia.org/c.png', 'https://upload.wikimedia.org/d.webp', 'https://upload.wikimedia.org/e.gif'];
    const paginas: Record<string, unknown> = {};
    mimes.forEach((mime, i) => { paginas[i + 1] = paginaFoto(`File:Foto_${i}`, { url: urls[i], mime, thumburl: urls[i] + '/320px.jpg' }); });
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: paginas } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('foto');
    expect(rs).toHaveLength(5);
    rs.forEach((r, i) => {
      expect(r.url_archivo).toBe(urls[i]); // el original, no una rasterización
      expect(r.miniatura).toBe(urls[i] + '/320px.jpg');
    });
    // Mismo número de pedidos que antes del cambio: solo las dos búsquedas.
    expect(pedidos).toHaveLength(2);
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(false);
  });

  it('rasteriza los demás MIME no nativos, incluso si faltan parámetros', async () => {
    const casos: Array<[string, Record<string, unknown>]> = [
      ['File:X_tiff.tiff', { url: 'https://upload.wikimedia.org/x.tiff', mime: 'image/x-tiff', thumburl: 'https://thumb.wikimedia.org/x.tiff/330px-x.jpg' }],
      ['File:Charset.tiff', { url: 'https://upload.wikimedia.org/y.tiff', mime: 'IMAGE/TIFF; charset=binary', thumburl: 'https://thumb.wikimedia.org/y.tiff/330px-y.jpg' }],
      ['File:Photoshop.psd', { url: 'https://upload.wikimedia.org/z.psd', mime: 'image/vnd.adobe.photoshop', thumburl: 'https://thumb.wikimedia.org/z.psd/330px-z.jpg' }],
      ['File:Sin_mime.tif', { url: 'https://upload.wikimedia.org/w.tif', thumburl: 'https://thumb.wikimedia.org/w.tif/330px-w.jpg' }], // MIME ausente: decide la extensión
      ['File:Sin_mime_tif.tif', { url: 'https://upload.wikimedia.org/v.tiff', mime: null, thumburl: 'https://thumb.wikimedia.org/v.tiff/330px-v.jpg' }],
    ];
    const paginas: Record<string, unknown> = {};
    casos.forEach(([titulo, ii], i) => { paginas[i + 1] = paginaFoto(titulo, ii); });
    const raster: Record<string, unknown> = {};
    casos.forEach(([titulo], i) => { raster[i + 1] = { title: titulo, imageinfo: [{ thumburl: `https://thumb.wikimedia.org/${i}-2048px.jpg` }] }; });
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: paginas } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
      'iiurlwidth=2048': { query: { pages: raster } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('x');
    expect(rs).toHaveLength(5);
    rs.forEach((r, i) => {
      expect(r.url_archivo).toBe(`https://thumb.wikimedia.org/${i}-2048px.jpg`);
      expect(r.url_archivo).not.toMatch(/\.tiff?$/);
    });
  });

  it('si la consulta de alta resolución no trae thumburl (respuesta vacía), cae a la miniatura JPEG y no al TIFF crudo', async () => {
    // Sin respuesta para iiurlwidth=2048: el fetch falso devuelve {} y no hay thumburl.
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lake');
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(true);
    expect(rs[0].url_archivo).toBe(THUMB_320_NYPL.split('?')[0]); // JPEG de 320 px, no el TIFF
  });

  it('si la consulta de alta resolución rechaza o responde 500, cae a la miniatura JPEG de 320 y no al TIFF', async () => {
    const fallas: unknown[] = [new Error('red cortada'), new Response('boom', { status: 500 })];
    for (const falla of fallas) {
      const { f, pedidos } = falso({
        'deepcat:Anaglyphs': { query: { pages: {} } },
        'deepcat:Stereo_cards': { query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } },
        'iiurlwidth=2048': falla,
      });
      const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lake');
      expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(true);
      expect(rs[0].url_archivo).toBe(THUMB_320_NYPL.split('?')[0]); // JPEG de 320 px, no el TIFF
      expect(rs[0].url_archivo).not.toMatch(/\.tiff?$/);
    }
  });

  it('si la señal se aborta durante la consulta de alta resolución, buscar se rechaza y no cachea el respaldo degradado', async () => {
    const control = new AbortController();
    const pedidos: string[] = [];
    const normal = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'content-type': 'application/json' } });
    const f = (async (url: string) => {
      pedidos.push(String(url));
      if (String(url).includes('iiurlwidth=2048')) {
        // La señal se corta justo durante la consulta de alta resolución: el fetch rechaza con aborto.
        control.abort();
        throw new DOMException('This operation was aborted', 'AbortError');
      }
      if (decodeURIComponent(String(url)).includes('deepcat:Anaglyphs')) return normal({ query: { pages: {} } });
      // Stereo_cards (búsqueda) y la consulta por título de resolver() devuelven el mismo TIFF.
      return normal({ query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } });
    }) as unknown as typeof fetch;
    const ad = crearAdaptadorCommonsFotos({ fetch: f, ahora: () => new Date('2026-12-27T00:00:00Z') });
    // La búsqueda no termina «bien» con la miniatura degradada: se rechaza.
    await expect(ad.buscar('lake', { senal: control.signal })).rejects.toThrow();
    // Y como se rechazó, no quedó nada en el caché: resolver() vuelve a consultar en lugar de
    // devolver el resultado degradado de 320 px guardado por una búsqueda abortada.
    const antes = pedidos.length;
    await expect(ad.resolver(TITULO_NYPL, { senal: control.signal })).rejects.toThrow();
    expect(pedidos.length).toBeGreaterThan(antes);
  });

  it('reparte las consultas de alta resolución también por largo de URL, sin perder títulos', async () => {
    // Títulos largos: codificados ocupan ~210 c/u, así que no pueden viajar todos en un solo GET.
    const titulos = Array.from({ length: 20 }, (_, i) => `File:Lago_${'a'.repeat(200)}_${i}.tiff`);
    const paginas: Record<string, unknown> = {};
    titulos.forEach((t, i) => { paginas[i + 1] = paginaFoto(t, { url: `https://upload.wikimedia.org/${i}.tiff`, mime: 'image/tiff', thumburl: `https://thumb.wikimedia.org/${i}/320px.jpg` }); });
    const raster: Record<string, unknown> = {};
    titulos.forEach((t, i) => { raster[i + 1] = { title: t, imageinfo: [{ thumburl: `https://thumb.wikimedia.org/${i}-2048px.jpg` }] }; });
    const { f, pedidos } = falso({
      'deepcat:Anaglyphs': { query: { pages: paginas } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
      'iiurlwidth=2048': { query: { pages: raster } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lago', { limite: 30 });
    const alta = pedidos.filter((p) => p.includes('iiurlwidth=2048'));
    expect(alta.length).toBeGreaterThan(1); // ningún GET de alta resolución gigante
    for (const p of alta) expect(p.length).toBeLessThanOrEqual(2000);
    expect(rs).toHaveLength(20);
    rs.forEach((r, i) => expect(r.url_archivo).toBe(`https://thumb.wikimedia.org/${i}-2048px.jpg`));
    // Sin perder títulos: cada uno viajó en algún pedido de alta resolución.
    for (const t of titulos) expect(alta.some((p) => decodeURIComponent(p).includes(t))).toBe(true);
  });

  it('si la miniatura no sirve ni Commons trae alta resolución, usa Special:Redirect', async () => {
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: { 1: paginaFoto('File:Sin_thumb.tiff', { url: 'https://upload.wikimedia.org/s.tiff', mime: 'image/tiff' }) } } },
      'deepcat:Stereo_cards': { query: { pages: {} } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('sin thumb');
    expect(rs[0].url_archivo).toBe('https://commons.wikimedia.org/wiki/Special:Redirect/file/Sin_thumb.tiff?width=2048');
  });

  it('descarta un thumburl de alta resolución que fuera TIFF y conserva el respaldo', async () => {
    const { f } = falso({
      'deepcat:Anaglyphs': { query: { pages: {} } },
      'deepcat:Stereo_cards': { query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } },
      'iiurlwidth=2048': { query: { pages: { 1: { title: TITULO_NYPL, imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/1920px-sigue-siendo-tiff.tiff' }] } } } },
    });
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lake');
    expect(rs[0].url_archivo).toBe(THUMB_320_NYPL.split('?')[0]);
  });

  it('resuelve por título un TIFF y pide la versión de alta resolución', async () => {
    const { f, pedidos } = falso({
      'extmetadata': { query: { pages: { 1: paginaFoto(TITULO_NYPL, { url: TIFF_NYPL, mime: 'image/tiff', thumburl: THUMB_320_NYPL }) } } },
      'iiurlwidth=2048': { query: { pages: { 1: { title: TITULO_NYPL, imageinfo: [{ thumburl: THUMB_ALTA_NYPL }] } } } },
    });
    const r = await crearAdaptadorCommonsFotos({ fetch: f }).resolver(TITULO_NYPL);
    expect(validarResultado({ sha256: null, ...r })).toEqual([]);
    expect(r.url_archivo).toBe(THUMB_ALTA_NYPL.split('?')[0]);
    expect(r.miniatura).toBe(THUMB_320_NYPL);
    expect(pedidos).toHaveLength(2); // la consulta por título + la de alta resolución
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(true);
  });

  it('resuelve por título un JPEG sin consultas extra', async () => {
    const { f, pedidos } = falso({
      'extmetadata': { query: { pages: { 1: paginaFoto('File:Foto_nativa.jpg', { url: 'https://upload.wikimedia.org/n.jpg', mime: 'image/jpeg', thumburl: 'https://thumb.wikimedia.org/n.jpg/320px-n.jpg' }) } } },
    });
    const r = await crearAdaptadorCommonsFotos({ fetch: f }).resolver('File:Foto_nativa.jpg');
    expect(r.url_archivo).toBe('https://upload.wikimedia.org/n.jpg');
    expect(pedidos).toHaveLength(1);
    expect(pedidos.some((p) => p.includes('iiurlwidth=2048'))).toBe(false);
  });

  it('resolver de commons-fotos trae categorías sin truncar (clcontinue) y reconoce anaglifos por categoría', async () => {
    const titulo = 'File:Victoria Crater taken by Mars Reconnaissance Orbiter.jpg';
    const ronda1 = {
      continue: { clcontinue: '1|NEXT', continue: '||' },
      query: { pages: { 1: paginaCats(1, titulo, 1, ['Category:Victoria Crater']) } },
    };
    const ronda2 = {
      query: { pages: { 1: paginaCats(1, titulo, 1, ['Category:Stereoscopic 3D files (anaglyphic)']) } },
    };
    const { f, pedidos } = falso({ 'clcontinue=': ronda2, 'titles=': ronda1 });
    const r = await crearAdaptadorCommonsFotos({ fetch: f }).resolver(titulo);
    expect(pedidos).toHaveLength(2);
    expect(decodeURIComponent(pedidos[0])).toContain('prop=imageinfo|categories');
    expect(pedidos[0]).toContain('cllimit=max');
    expect(r.foto?.forma).toBe('anaglifo_rojo_cian');
  });

  it('resolver de commons-fotos deja como tarjeta cuando ni título ni categorías son de anaglifo; commons-3d no pide categories', async () => {
    const titulo = 'File:Plain_card.jpg';
    const { f: fFoto } = falso({ 'titles=': { query: { pages: { 1: paginaCats(1, titulo, 1, ['Category:Stereo cards']) } } } });
    const rFoto = await crearAdaptadorCommonsFotos({ fetch: fFoto }).resolver(titulo);
    expect(rFoto.foto?.forma).toBe('tarjeta');

    const { f: f3d, pedidos } = falso({ 'titles=': { query: { pages: { 1: pagina('File:Skull.stl', 1, 'pd', 'https://upload.wikimedia.org/s.stl') } } } });
    await crearAdaptadorCommons3D({ fetch: f3d }).resolver('File:Skull.stl');
    expect(decodeURIComponent(pedidos[0])).not.toContain('categories');
  });

  it('rescata una postal sin categoría estéreo explícita si pasa validarParLocal sobre la miniatura de 560 px, y descarta si falla o hay error de red', async () => {
    // Genera un par sintético con textura desplazada (pasa validarParLocal) y una imagen uniforme (falla).
    const parSintetico = () => {
      const w = 560, h = 280, gris = new Float32Array(w * h);
      let s = 424242 >>> 0;
      const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s >>> 8) & 255; };
      const mitad = new Float32Array(260 * h);
      for (let i = 0; i < mitad.length; i++) mitad[i] = rnd();
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < 260; x++) {
          const v = mitad[y * 260 + x];
          gris[y * w + 10 + x] = v;
          gris[y * w + 280 + x] = v;
        }
      }
      return { gris, w, h };
    };
    const pStereo = paginaTarjeta(1, 'File:Postal_estereo.jpg', 1, ['Postcards of Argentina'], [1200, 700]);
    const pComun = paginaTarjeta(2, 'File:Postal_comun.jpg', 2, ['Postcards of Argentina'], [1200, 700]);
    const pError = paginaTarjeta(3, 'File:Postal_error.jpg', 3, ['Postcards of Argentina'], [1200, 700]);
    const pNormal = paginaTarjeta(4, 'File:Tarjeta_normal.jpg', 4, ['Stereo cards'], [1200, 700]);

    const f = (async (url: string) => {
      const u = decodeURIComponent(String(url));
      if (u.includes('deepcat:Anaglyphs')) return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
      if (u.includes('deepcat:Stereo_cards')) {
        return new Response(JSON.stringify({ query: { pages: { 1: pStereo, 2: pComun, 3: pError, 4: pNormal } } }), { status: 200 });
      }
      if (u.includes('iiurlwidth=560')) {
        return new Response(JSON.stringify({ query: { pages: {
          1: { title: 'File:Postal_estereo.jpg', imageinfo: [{ thumburl: 'https://thumb.local/estereo.jpg' }] },
          2: { title: 'File:Postal_comun.jpg', imageinfo: [{ thumburl: 'https://thumb.local/comun.jpg' }] },
          3: { title: 'File:Postal_error.jpg', imageinfo: [{ thumburl: 'https://thumb.local/error.jpg' }] },
        } } }), { status: 200 });
      }
      if (u === 'https://thumb.local/estereo.jpg') return new Response('ESTEREO', { status: 200 });
      if (u === 'https://thumb.local/comun.jpg') return new Response('COMUN', { status: 200 });
      if (u === 'https://thumb.local/error.jpg') return new Response('fail', { status: 500 });
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const decodificarGris = async (blob: Blob) => {
      const txt = await blob.text();
      if (txt === 'ESTEREO') return parSintetico();
      return { gris: new Float32Array(560 * 280).fill(128), w: 560, h: 280 };
    };

    const rs = await crearAdaptadorCommonsFotos({ fetch: f, decodificarGris }).buscar('argentina');
    expect(rs.map((r) => r.id)).toEqual(['File:Postal_estereo.jpg', 'File:Tarjeta_normal.jpg']);
  });

  it('resolver comprueba pertenencia real a deepcat:Anaglyphs por pageid para subcategorías como (red-cyan)', async () => {
    const titulo = 'File:PIA21135 Schiaparelli Impact Site on Mars, Stereo.jpg';
    const { f, pedidos } = falso({
      'list=search': { query: { search: [{ pageid: 56792145, title: titulo }] } },
      'titles=': { query: { pages: { 56792145: paginaCats(56792145, titulo, 1, ['Category:Stereoscopic 3D files (red-cyan)']) } } },
    });
    const r = await crearAdaptadorCommonsFotos({ fetch: f }).resolver(titulo);
    expect(r.foto?.forma).toBe('anaglifo_rojo_cian');
    expect(pedidos).toHaveLength(2);
    expect(new URL(pedidos[1]).searchParams.get('srsearch')).toBe('pageid:56792145 deepcat:Anaglyphs');
  });

  it('resolver evita la consulta deepcat:Anaglyphs si ya se sabe anaglifo o si tiene categoría explícita de tarjeta', async () => {
    const tAna = 'File:Mars_anaglyph.jpg';
    const { f: f1, pedidos: p1 } = falso({ 'titles=': { query: { pages: { 1: paginaCats(1, tAna, 1, ['Category:Mars']) } } } });
    expect((await crearAdaptadorCommonsFotos({ fetch: f1 }).resolver(tAna)).foto?.forma).toBe('anaglifo_rojo_cian');
    expect(p1).toHaveLength(1);

    const tCard = 'File:StereocardCarabao.jpg';
    const { f: f2, pedidos: p2 } = falso({ 'titles=': { query: { pages: { 2: paginaCats(2, tCard, 1, ['Category:Stereo cards of the Philippines', 'Category:Stereoscopic 3D files (red-cyan)']) } } } });
    expect((await crearAdaptadorCommonsFotos({ fetch: f2 }).resolver(tCard)).foto?.forma).toBe('tarjeta');
    expect(p2).toHaveLength(1);
  });

  it('resolver degrada a tarjeta si list=search falla o devuelve otro pageid, y propaga AbortError', async () => {
    const titulo = 'File:Ambiguous_stereo.jpg';
    const fOtro = (async (url: string) => {
      if (String(url).includes('list=search')) return new Response(JSON.stringify({ query: { search: [{ pageid: 999, title: 'File:Otro.jpg' }] } }), { status: 200 });
      return new Response(JSON.stringify({ query: { pages: { 42: paginaCats(42, titulo, 1, ['Category:Mars']) } } }), { status: 200 });
    }) as unknown as typeof fetch;
    expect((await crearAdaptadorCommonsFotos({ fetch: fOtro }).resolver(titulo)).foto?.forma).toBe('tarjeta');

    const fErr = (async (url: string) => {
      if (String(url).includes('list=search')) return new Response('boom', { status: 503 });
      return new Response(JSON.stringify({ query: { pages: { 42: paginaCats(42, titulo, 1, ['Category:Mars']) } } }), { status: 200 });
    }) as unknown as typeof fetch;
    const rErr = await crearAdaptadorCommonsFotos({ fetch: fErr, esperaReintentoMs: 0 }).resolver(titulo);
    expect(rErr.foto?.forma).toBe('tarjeta');
    expect(tieneVerificacionAnaglifoPendiente(rErr)).toBe(true);
    expect(Object.keys(rErr.foto ?? {})).toEqual(['forma']);

    const ac = new AbortController();
    const fAbort = (async (url: string) => {
      if (String(url).includes('list=search')) { ac.abort(); throw new DOMException('aborted', 'AbortError'); }
      return new Response(JSON.stringify({ query: { pages: { 42: paginaCats(42, titulo, 1, ['Category:Mars']) } } }), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(crearAdaptadorCommonsFotos({ fetch: fAbort }).resolver(titulo, { senal: ac.signal })).rejects.toThrow();
  });

  // ——— fallback ante falla de deepcat (reintento único y verificacion_pendiente) ———

  const TITULO_AMBIGUO = 'File:Ambiguous_stereo.jpg';
  const paginaAmbigua = () => ({ query: { pages: { 42: paginaCats(42, TITULO_AMBIGUO, 1, ['Category:Mars']) } } });

  it('reintenta exactamente una vez tras una falla temporal y se queda con el reintento', async () => {
    let intentos = 0;
    const f = (async (url: string) => {
      if (String(url).includes('list=search')) {
        intentos++;
        if (intentos === 1) return new Response('boom', { status: 500 });
        return new Response(JSON.stringify({ query: { search: [] } }), { status: 200 });
      }
      return new Response(JSON.stringify(paginaAmbigua()), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await crearAdaptadorCommonsFotos({ fetch: f, esperaReintentoMs: 0 }).resolver(TITULO_AMBIGUO);
    expect(intentos).toBe(2);
    expect(r.foto?.forma).toBe('tarjeta');
    expect(tieneVerificacionAnaglifoPendiente(r)).toBe(false);
  });

  it('detecta HTTP 200 con campo error y respuesta malformada; si ambos intentos fallan marca verificacion_pendiente', async () => {
    let intentos = 0;
    const f = (async (url: string) => {
      if (String(url).includes('list=search')) {
        intentos++;
        return intentos === 1
          ? new Response(JSON.stringify({ error: { code: 'internal_api_error', info: 'boom' } }), { status: 200 })
          : new Response('{ no soy json', { status: 200 });
      }
      return new Response(JSON.stringify(paginaAmbigua()), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await crearAdaptadorCommonsFotos({ fetch: f, esperaReintentoMs: 0 }).resolver(TITULO_AMBIGUO);
    expect(intentos).toBe(2);
    expect(r.foto?.forma).toBe('tarjeta');
    expect(tieneVerificacionAnaglifoPendiente(r)).toBe(true);
    expect(Object.keys(r.foto ?? {})).toEqual(['forma']);
    // El resultado con la marca sigue siendo válido según el contrato.
    expect(validarResultado({ sha256: null, ...r })).toEqual([]);
  });

  it('una lista vacía válida es «no» y no reintenta', async () => {
    let intentos = 0;
    const f = (async (url: string) => {
      if (String(url).includes('list=search')) {
        intentos++;
        return new Response(JSON.stringify({ query: { search: [] } }), { status: 200 });
      }
      return new Response(JSON.stringify(paginaAmbigua()), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await crearAdaptadorCommonsFotos({ fetch: f, esperaReintentoMs: 0 }).resolver(TITULO_AMBIGUO);
    expect(intentos).toBe(1);
    expect(r.foto?.forma).toBe('tarjeta');
    expect(tieneVerificacionAnaglifoPendiente(r)).toBe(false);
  });

  it('propaga el AbortError durante la espera del reintento', async () => {
    const control = new AbortController();
    const f = (async (url: string) => {
      if (String(url).includes('list=search')) throw new Error('No se pudo consultar la fuente: falló la conexión.');
      return new Response(JSON.stringify(paginaAmbigua()), { status: 200 });
    }) as unknown as typeof fetch;
    // La primera consulta falla; el aborto corta la espera previa al reintento.
    setTimeout(() => control.abort(), 5);
    await expect(crearAdaptadorCommonsFotos({ fetch: f }).resolver(TITULO_AMBIGUO, { senal: control.signal })).rejects.toThrow();
  });

  it('un resultado resuelto con falla de deepcat cumple resultado.schema.json (Ajv 2020) y lleva la marca fuera del objeto', async () => {
    const ajv = new Ajv2020({ allErrors: true });
    addFormats(ajv);
    const validar = ajv.compile(esquema);

    const f = (async (url: string) => {
      if (String(url).includes('list=search')) {
        return new Response(JSON.stringify({ error: { code: 'maxlag', info: 'falla simulada' } }), { status: 503 });
      }
      return new Response(JSON.stringify(paginaAmbigua()), { status: 200 });
    }) as unknown as typeof fetch;

    const r = await crearAdaptadorCommonsFotos({ fetch: f, esperaReintentoMs: 0, ahora: () => new Date('2026-12-27T12:00:00.000Z') }).resolver(TITULO_AMBIGUO);
    expect(validar(r), JSON.stringify(validar.errors)).toBe(true);
    expect(validarResultado({ sha256: null, ...r })).toEqual([]);
    expect(Object.keys(r.foto ?? {})).toEqual(['forma']);
    expect(verificacionAnaglifoPendiente.has(r)).toBe(true);
    expect(tieneVerificacionAnaglifoPendiente(r)).toBe(true);
    // La marca está fuera del objeto serializable: una copia clonada no la tiene.
    expect(tieneVerificacionAnaglifoPendiente({ ...r })).toBe(false);
  });

  it('la primera página de tarjetas respeta RESERVA_POST_PAGINAS_EXTRA en sus rondas de clcontinue para no dejar sin consulta a la rasterización TIFF', async () => {
    let totalApi = 0;
    let rondasPrimeraPagina = 0;
    let consultasRaster = 0;

    const f = (async (url: string) => {
      totalApi++;
      const u = new URL(String(url));
      const gsr = u.searchParams.get('gsrsearch') ?? '';
      if (gsr.includes('deepcat:Anaglyphs')) {
        return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
      }
      if (gsr.includes('deepcat:Stereo_cards')) {
        rondasPrimeraPagina++;
        // Simula 15 rondas infinitas de clcontinue en la página inicial con un TIFF estéreo válido.
        const tiff = {
          pageid: 901,
          index: 1,
          title: 'File:Estereo_TIFF_ronda.tiff',
          categories: [{ title: `Category:${CATEGORIA_DENNIS}` }, { title: `Category:Cat_${rondasPrimeraPagina}` }],
          imageinfo: [{
            url: 'https://upload.wikimedia.org/estereo.tiff',
            size: 50000,
            width: 1920,
            height: 1100,
            mime: 'image/tiff',
            extmetadata: { LicenseShortName: { value: 'Public domain' } },
          }],
        };
        return new Response(JSON.stringify({
          continue: { clcontinue: `901|Cat_${rondasPrimeraPagina + 1}`, continue: '||' },
          query: { pages: { '901': tiff } },
        }), { status: 200 });
      }
      if (u.searchParams.get('iiurlwidth') === '2048') {
        consultasRaster++;
        return new Response(JSON.stringify({
          query: {
            pages: {
              '901': {
                pageid: 901,
                title: 'File:Estereo_TIFF_ronda.tiff',
                imageinfo: [{ thumburl: 'https://upload.wikimedia.org/estereo-2048.jpg', width: 1920, height: 1100, mime: 'image/tiff' }],
              },
            },
          },
        }), { status: 200 });
      }
      throw new Error('URL inesperada: ' + url);
    }) as unknown as typeof fetch;

    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('tiff', { limite: 12 });
    expect(totalApi).toBeLessThanOrEqual(TOPE_CONSULTAS_BUSQUEDA_FOTOS);
    // 1 anaglifos + rondasPrimeraPagina <= 10 - 2 = 8 -> a lo sumo 7 rondas en la página 1.
    expect(rondasPrimeraPagina).toBeLessThanOrEqual(TOPE_CONSULTAS_BUSQUEDA_FOTOS - RESERVA_POST_PAGINAS_EXTRA - 1);
    // La reserva quedó intacta y permitió rasterizar el TIFF.
    expect(consultasRaster).toBe(1);
    expect(rs).toHaveLength(1);
    expect(rs[0].url_archivo).toBe('https://upload.wikimedia.org/estereo-2048.jpg');
  });
});
