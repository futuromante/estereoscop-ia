import { describe, expect, it } from 'vitest';
import {
  CATEGORIA_DENNIS,
  CATEGORIA_WALLACH,
  aceptaMetadatosTarjeta,
  esCategoriaEstereoExplicita,
  evaluarFiltroMetadatos,
} from './filtro-metadatos';

const W = CATEGORIA_WALLACH;
const D = CATEGORIA_DENNIS;
const meta = (categorias: string[], ancho?: number | null, alto?: number | null) => ({ categorias, ancho, alto });

describe('esCategoriaEstereoExplicita', () => {
  it('acepta la colección Dennis sin prefijo ni con él', () => {
    expect(esCategoriaEstereoExplicita([D])).toBe(true);
    expect(esCategoriaEstereoExplicita(['Category:' + D])).toBe(true);
  });

  it('acepta prefijos y menciones de estéreo en el cuerpo de la categoría', () => {
    expect(esCategoriaEstereoExplicita(['Stereo cards from the MET'])).toBe(true);
    expect(esCategoriaEstereoExplicita(['Stereoscope photographs'])).toBe(true);
    expect(esCategoriaEstereoExplicita(['Stereographs of Switzerland'])).toBe(true);
    expect(esCategoriaEstereoExplicita(['Views in stereo cards series'])).toBe(true);
    expect(esCategoriaEstereoExplicita(['Albumen prints from stereographs'])).toBe(true);
  });

  it('ignora dorsos y reversos aunque mencionen estéreo', () => {
    expect(esCategoriaEstereoExplicita(['Backs of stereo cards from the MET'])).toBe(false);
    expect(esCategoriaEstereoExplicita(['Reverses of stereo cards'])).toBe(false);
    expect(esCategoriaEstereoExplicita(['Category:Backs of stereo cards'])).toBe(false);
  });

  it('responde false sin categorías estéreo, con vacíos o con valores no string', () => {
    expect(esCategoriaEstereoExplicita([])).toBe(false);
    expect(esCategoriaEstereoExplicita(['Anaglyphs', 'Postcards', W])).toBe(false);
    expect(esCategoriaEstereoExplicita([''])).toBe(false);
    expect(esCategoriaEstereoExplicita([undefined as unknown as string])).toBe(false);
  });
});

describe('evaluarFiltroMetadatos', () => {
  it('rechaza dorsos de tarjetas estéreo', () => {
    expect(evaluarFiltroMetadatos(meta(['Backs of stereo cards from the MET', 'Stereo cards'], 1000, 700)))
      .toEqual({ aceptar: false, motivo: 'dorso' });
  });

  it('rechaza reversos', () => {
    expect(evaluarFiltroMetadatos(meta(['Reverses of stereographs'])))
      .toEqual({ aceptar: false, motivo: 'reverso' });
  });

  it('rechaza verticales cuando alto > ancho, con dimensiones válidas', () => {
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], 600, 900)))
      .toEqual({ aceptar: false, motivo: 'vertical' });
    // Horizontales y cuadradas pasan.
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], 900, 600)).aceptar).toBe(true);
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], 700, 700)).aceptar).toBe(true);
    // Sin dimensiones, con cero o negativas no hay exclusión por vertical.
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'])).aceptar).toBe(true);
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], null, null)).aceptar).toBe(true);
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], 0, 0)).aceptar).toBe(true);
  });

  it('rechaza Wallach sin Dennis y acepta Wallach con Dennis', () => {
    expect(evaluarFiltroMetadatos(meta([W, 'Photographs by Napoleon Sarony'])))
      .toEqual({ aceptar: false, motivo: 'wallach_sin_dennis' });
    expect(evaluarFiltroMetadatos(meta([W, D, 'Stereo cards']))).toEqual({ aceptar: true, motivo: null });
  });

  it('rechaza postales sin estéreo explícito y deja la marca de validación local', () => {
    expect(evaluarFiltroMetadatos(meta(['Postcards', 'Views of Buenos Aires'])))
      .toEqual({ aceptar: false, motivo: 'postal', requiereValidacionLocal: true });
    expect(evaluarFiltroMetadatos(meta(['Category:Postcards']))).toEqual({
      aceptar: false, motivo: 'postal', requiereValidacionLocal: true,
    });
  });

  it('acepta postales con categoría estéreo explícita', () => {
    expect(evaluarFiltroMetadatos(meta(['Postcards', 'Stereo cards from Buenos Aires'])))
      .toEqual({ aceptar: true, motivo: null });
    expect(evaluarFiltroMetadatos(meta(['Postcards', D]))).toEqual({ aceptar: true, motivo: null });
  });

  it('el gancho pasaValidacionLocal rescata postales sin estéreo explícito', () => {
    expect(evaluarFiltroMetadatos(meta(['Postcards']), { pasaValidacionLocal: true }))
      .toEqual({ aceptar: true, motivo: null });
    // Y no rescata nada más: dorsos, reversos, verticales y Wallach siguen afuera.
    expect(evaluarFiltroMetadatos(meta(['Backs of stereo cards']), { pasaValidacionLocal: true }).motivo).toBe('dorso');
    expect(evaluarFiltroMetadatos(meta(['Reverses of stereo cards']), { pasaValidacionLocal: true }).motivo).toBe('reverso');
    expect(evaluarFiltroMetadatos(meta([W]), { pasaValidacionLocal: true }).motivo).toBe('wallach_sin_dennis');
    expect(evaluarFiltroMetadatos(meta(['Stereo cards'], 500, 800), { pasaValidacionLocal: true }).motivo).toBe('vertical');
  });

  it('la precedencia importa: dorso antes que postal, Wallach antes que postal', () => {
    expect(evaluarFiltroMetadatos(meta(['Backs of stereo cards', 'Postcards'])).motivo).toBe('dorso');
    expect(evaluarFiltroMetadatos(meta(['Reverses of stereo cards', 'Postcards'])).motivo).toBe('reverso');
    expect(evaluarFiltroMetadatos(meta([W, 'Postcards'])).motivo).toBe('wallach_sin_dennis');
    expect(evaluarFiltroMetadatos(meta(['Postcards'], 400, 600)).motivo).toBe('vertical');
  });

  it('acepta lo limpio y tolera entradas malformadas', () => {
    expect(evaluarFiltroMetadatos(meta(['Stereo cards', 'Robert N. Dennis collection of stereoscopic views'])))
      .toEqual({ aceptar: true, motivo: null });
    expect(evaluarFiltroMetadatos(meta(['Category:  Stereo cards ']))).toEqual({ aceptar: true, motivo: null });
    // Sin categorías, o entradas no string: nada que excluir, pasa.
    expect(evaluarFiltroMetadatos(meta([]))).toEqual({ aceptar: true, motivo: null });
    expect(evaluarFiltroMetadatos(meta([null as unknown as string, 42 as unknown as string])))
      .toEqual({ aceptar: true, motivo: null });
  });

  it('categorías Wallach/Dennis con prefijo Category: se comparan igual', () => {
    expect(evaluarFiltroMetadatos(meta(['Category:' + W]))).toEqual({ aceptar: false, motivo: 'wallach_sin_dennis' });
    expect(evaluarFiltroMetadatos(meta(['Category:' + W, 'Category:' + D]))).toEqual({ aceptar: true, motivo: null });
  });
});

describe('aceptaMetadatosTarjeta', () => {
  it('es la forma booleana de evaluarFiltroMetadatos', () => {
    expect(aceptaMetadatosTarjeta(meta(['Stereo cards']))).toBe(true);
    expect(aceptaMetadatosTarjeta(meta(['Postcards']))).toBe(false);
    expect(aceptaMetadatosTarjeta(meta(['Postcards']), { pasaValidacionLocal: true })).toBe(true);
    expect(aceptaMetadatosTarjeta(meta(['Backs of stereo cards']))).toBe(false);
  });
});

// ——— casos reales verificados en vivo en Commons ———

describe('casos reales', () => {
  // Lake at the Zoo, Cincinnati, Ohio (NYPL b12647398-69529): Wallach sin Dennis → afuera.
  const CINCINNATI = [
    'NYPL The Miriam and Ira D. Wallach Division of Art, Prints and Photographs: Photography Collection',
    'Stereographs of United States',
  ];
  // Views of Philadelphia (Robert N. Dennis): Wallach + Dennis → adentro.
  const PHILADELPHIA = [
    'NYPL The Miriam and Ira D. Wallach Division of Art, Prints and Photographs: Photography Collection',
    'Robert N. Dennis collection of stereoscopic views',
    'Stereographs of United States',
  ];

  it('Cincinnati (Wallach sin Dennis) queda afuera', () => {
    const r = evaluarFiltroMetadatos(meta(CINCINNATI, 4000, 3000));
    expect(r).toEqual({ aceptar: false, motivo: 'wallach_sin_dennis' });
  });

  it('Philadelphia (Wallach con Dennis) queda adentro', () => {
    expect(evaluarFiltroMetadatos(meta(PHILADELPHIA, 4000, 3000))).toEqual({ aceptar: true, motivo: null });
  });

  it('Feeding the Swan (postcard con Dennis y estéreo explícito) queda adentro', () => {
    // Tarjeta real del acervo Dennis distribuida también como postal.
    const r = evaluarFiltroMetadatos(meta([
      'Robert N. Dennis collection of stereoscopic views',
      'Postcards of birds',
      'Stereoscopic views of swans',
    ], 3500, 1800));
    expect(r).toEqual({ aceptar: true, motivo: null });
  });

  it('una tarjeta del MET (Stereo cards from the MET, horizontal) queda adentro', () => {
    const r = evaluarFiltroMetadatos(meta([
      'Stereo cards from the MET',
      'Photographs by the Metropolitan Museum of Art',
    ], 5459, 3680));
    expect(r).toEqual({ aceptar: true, motivo: null });
    // Su dorso correspondiente, con la misma colección, queda afuera.
    expect(evaluarFiltroMetadatos(meta([
      'Backs of stereo cards from the MET',
      'Photographs by the Metropolitan Museum of Art',
    ], 5459, 3680))).toEqual({ aceptar: false, motivo: 'dorso' });
  });
});
