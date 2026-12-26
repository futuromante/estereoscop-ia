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

function falso(respuestas: Record<string, unknown>) {
  const pedidos: string[] = [];
  const f = (async (url: string) => {
    pedidos.push(String(url));
    const clave = Object.keys(respuestas).find((k) => decodeURIComponent(String(url)).includes(k)) ?? '';
    return new Response(JSON.stringify(respuestas[clave] ?? {}), { status: 200, headers: { 'content-type': 'application/json' } });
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
});
