import { describe, expect, it } from 'vitest';
import { crearAdaptadorCommons3D, crearAdaptadorCommonsFotos, spdxDeCommons } from './commons';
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
    const rs = await crearAdaptadorCommonsFotos({ fetch: f }).buscar('lago');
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
});
