// foto-objeto.test.ts — preservación de Wikidata y continuidad de respuestas pendientes al reconstruir fotos.
import { describe, it, expect } from 'vitest';
import { correspondeWikidata, reconstruirObjetoFoto } from './foto-objeto';
import { evaluarLicencia } from './fuentes/compuerta';
import { resultadoAObjeto } from './fuentes/externo';
import type { ResultadoNormalizado } from './fuentes/resultado';

const TAMANO: [number, number, number] = [0.8, 0.4, 0.2];
const WIKIDATA = {
  id: 'Q123',
  etiqueta: 'Estereoscopio',
  descripcion: 'Instrumento para ver pares estéreo.',
  url: 'https://www.wikidata.org/wiki/Q123',
};
const NOTA_ANAGLIFO = 'Foto estéreo real: el anaglifo se separó en dos vistas grises (rojo = ojo izquierdo, cian = ojo derecho).';
const NOTA_MANUAL = 'Foto estéreo real: las dos vistas se recortaron manualmente.';

function resultado(extra: Partial<ResultadoNormalizado> = {}): ResultadoNormalizado {
  return {
    esquema: 'estereoscop-ia/resultado@1',
    nivel: 'resuelto',
    fuente: 'smithsonian-3d',
    id: '3d_package:aaa',
    titulo: 'Estereoscopio Mattey',
    autor: 'The Cleveland Museum of Art',
    licencia: {
      spdx: 'CC0-1.0',
      texto_original: 'CC0',
      url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      verificada: true,
      origen: 'Open Access de Smithsonian (api.si.edu)',
    },
    url_origen: 'https://3d-api.si.edu/voyager/3d_package:aaa',
    url_archivo: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/foto.jpg',
    formato: 'glb',
    tamano_bytes: 600,
    orientacion: null,
    miniatura: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/mini.png',
    pedagogico: {
      descripcion: 'Un estereoscopio de madera.',
      fecha: '1878',
      institucion: 'The Cleveland Museum of Art',
    },
    avisos: [],
    consultado: '2026-03-04T05:06:07.000Z',
    ...extra,
  };
}

const r = resultado();
const v = evaluarLicencia(r.licencia);

function conWikidata() {
  const o = resultadoAObjeto(r, v, TAMANO, { foto: { forma: 'tarjeta', confianza: 0.8, manual: false } });
  o.externo.wikidata = WIKIDATA;
  return o;
}

describe('reconstruirObjetoFoto', () => {
  it('conserva externo.wikidata al pasar a recorte manual, volver al automático y restaurar un anaglifo', () => {
    const original = conWikidata();

    const manual = reconstruirObjetoFoto(original, r, v, TAMANO, { forma: 'tarjeta', confianza: null, manual: true });
    expect(manual).not.toBe(original);
    expect(manual.externo?.wikidata).toEqual(WIKIDATA);
    expect(manual.atribucion.nota).toContain(NOTA_MANUAL);

    const automatico = reconstruirObjetoFoto(manual, r, v, TAMANO, { forma: 'tarjeta', confianza: 0.8, manual: false });
    expect(automatico).not.toBe(manual);
    expect(automatico.externo?.wikidata).toEqual(WIKIDATA);
    expect(automatico.externo?.foto).toEqual({ forma: 'tarjeta', confianza: 0.8, manual: false });

    const anaglifo = reconstruirObjetoFoto(automatico, r, v, TAMANO, { forma: 'anaglifo_rojo_cian', confianza: null, manual: false });
    expect(anaglifo).not.toBe(automatico);
    expect(anaglifo.externo?.wikidata).toEqual(WIKIDATA);
  });

  it('restaurar el anaglifo reemplaza la nota de recorte manual y deja manual en false', () => {
    const manual = conWikidata();
    const conManual = reconstruirObjetoFoto(manual, r, v, TAMANO, { forma: 'tarjeta', confianza: null, manual: true });
    expect(conManual.atribucion.nota).toContain(NOTA_MANUAL);

    const restaurado = reconstruirObjetoFoto(conManual, r, v, TAMANO, { forma: 'anaglifo_rojo_cian', confianza: null, manual: false });
    expect(restaurado.atribucion.nota).toContain(NOTA_ANAGLIFO);
    expect(restaurado.atribucion.nota).not.toMatch(/recortaron manualmente/i);
    expect(restaurado.externo?.foto).toEqual({ forma: 'anaglifo_rojo_cian', confianza: null, manual: false });
    expect(restaurado.externo?.wikidata).toEqual(WIKIDATA);
  });
});

describe('correspondeWikidata', () => {
  it('acepta la respuesta para la misma FotoAbierta aunque obj se haya reconstruido', () => {
    const foto = {};
    const destinoObj = conWikidata();
    const actualObj = reconstruirObjetoFoto(destinoObj, r, v, TAMANO, { forma: 'tarjeta', confianza: null, manual: true });

    expect(correspondeWikidata(
      { obj: destinoObj, foto },
      { obj: actualObj, foto },
    )).toBe(true);
  });

  it('rechaza la respuesta si el usuario cambió a otra foto o a un objeto 3D', () => {
    const foto = {};
    const destinoObj = conWikidata();
    const actualObj = reconstruirObjetoFoto(destinoObj, r, v, TAMANO, { forma: 'tarjeta', confianza: null, manual: true });

    expect(correspondeWikidata(
      { obj: destinoObj, foto },
      { obj: actualObj, foto: {} },
    )).toBe(false);
    expect(correspondeWikidata(
      { obj: destinoObj, foto },
      { obj: actualObj, foto: null },
    )).toBe(false);
  });

  it('para objetos 3D acepta solo el mismo objeto y rechaza uno distinto', () => {
    const obj3d = resultadoAObjeto(r, v, TAMANO);
    const otro3d = resultadoAObjeto(r, v, TAMANO);

    expect(correspondeWikidata(
      { obj: obj3d, foto: null },
      { obj: obj3d, foto: null },
    )).toBe(true);
    expect(correspondeWikidata(
      { obj: obj3d, foto: null },
      { obj: otro3d, foto: null },
    )).toBe(false);
  });
});
