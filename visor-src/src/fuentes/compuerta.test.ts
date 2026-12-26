// compuerta.test.ts — casos de la compuerta fail closed (al menos 20).
import { describe, it, expect } from 'vitest';
import { evaluarLicencia, admitido } from './compuerta';

describe('compuerta de licencias', () => {
  it('CC0-1.0 entra como libre', () => {
    const v = evaluarLicencia({ spdx: 'CC0-1.0' });
    expect(v.decision).toBe('libre');
    expect(v.puedeReducir).toBe(true);
    expect(v.puedeCopiar).toBe(true);
    expect(v.etiqueta).toBe('');
    expect(v.spdx).toBe('CC0-1.0');
  });

  it('«CC0» por texto entra como libre', () => {
    const v = evaluarLicencia({ texto_original: 'CC0' });
    expect(v.decision).toBe('libre');
    expect(v.etiqueta).toBe('');
  });

  it('LicenseRef-NASA-PD entra como libre', () => {
    const v = evaluarLicencia({ spdx: 'LicenseRef-NASA-PD' });
    expect(v.decision).toBe('libre');
    expect(v.puedeReducir).toBe(true);
    expect(v.etiqueta).toBe('');
  });

  it('el README de NASA «free and without copyright» entra como libre', () => {
    const v = evaluarLicencia({ spdx: 'LicenseRef-NASA-PD', texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources)' });
    expect(v.decision).toBe('libre');
    expect(v.puedeCopiar).toBe(true);
  });

  it('LicenseRef-NASA-Media entra como libre, equivalente a LicenseRef-NASA-PD', () => {
    const v = evaluarLicencia({ spdx: 'LicenseRef-NASA-Media' });
    expect(v.decision).toBe('libre');
    expect(v.etiqueta).toBe('');
    expect(v.puedeCopiar).toBe(true);
  });

  it('«public domain» entra como libre', () => {
    expect(evaluarLicencia({ texto_original: 'public domain' }).decision).toBe('libre');
  });

  it('«dominio público» entra como libre', () => {
    expect(evaluarLicencia({ texto_original: 'dominio público' }).decision).toBe('libre');
  });

  it('CC-PDDC entra como libre', () => {
    expect(evaluarLicencia({ spdx: 'CC-PDDC' }).decision).toBe('libre');
  });

  it('PDM entra como libre', () => {
    expect(evaluarLicencia({ spdx: 'PDM' }).decision).toBe('libre');
  });

  it('CC-BY-4.0 entra como libre con etiqueta BY', () => {
    const v = evaluarLicencia({ spdx: 'CC-BY-4.0' });
    expect(v.decision).toBe('libre');
    expect(v.etiqueta).toBe('CC BY 4.0');
  });

  it('«CC BY 4.0» por texto entra como libre', () => {
    expect(evaluarLicencia({ texto_original: 'CC BY 4.0' }).etiqueta).toBe('CC BY 4.0');
  });

  it('«Creative Commons Attribution 4.0 International» entra como libre', () => {
    const v = evaluarLicencia({ texto_original: 'Creative Commons Attribution 4.0 International' });
    expect(v.decision).toBe('libre');
    expect(v.etiqueta).toBe('CC BY 4.0');
  });

  it('CC-BY-SA-4.0 entra como libre con aviso de derivadas', () => {
    const v = evaluarLicencia({ spdx: 'CC-BY-SA-4.0' });
    expect(v.decision).toBe('libre');
    expect(v.etiqueta).toBe('CC BY-SA 4.0 (derivadas con la misma licencia)');
  });

  it('«CC BY-SA» por texto entra como libre con la etiqueta SA', () => {
    expect(evaluarLicencia({ texto_original: 'CC BY-SA' }).etiqueta).toBe('CC BY-SA 4.0 (derivadas con la misma licencia)');
  });

  it('CC BY-NC 4.0 queda solo en la fuente', () => {
    const v = evaluarLicencia({ spdx: 'CC BY-NC 4.0' });
    expect(v.decision).toBe('solo_fuente');
    expect(v.puedeReducir).toBe(false);
    expect(v.puedeCopiar).toBe(false);
    expect(v.etiqueta).toBe('No comercial · CC BY-NC 4.0 · desde la fuente');
  });

  it('CC BY-NC-SA 4.0 queda solo en la fuente', () => {
    const v = evaluarLicencia({ spdx: 'CC BY-NC-SA 4.0' });
    expect(v.decision).toBe('solo_fuente');
    expect(v.etiqueta).toContain('No comercial');
    expect(v.etiqueta).toContain('desde la fuente');
  });

  it('«Creative Commons Attribution-NonCommercial» queda solo en la fuente', () => {
    const v = evaluarLicencia({ texto_original: 'Creative Commons Attribution-NonCommercial 4.0 International' });
    expect(v.decision).toBe('solo_fuente');
    expect(v.puedeReducir).toBe(false);
  });

  it('CC BY-ND 4.0 se excluye', () => {
    const v = evaluarLicencia({ spdx: 'CC BY-ND 4.0' });
    expect(v.decision).toBe('excluido');
    expect(v.motivo).toContain('ND');
  });

  it('CC BY-NC-ND 4.0 se excluye', () => {
    expect(evaluarLicencia({ spdx: 'CC BY-NC-ND 4.0' }).decision).toBe('excluido');
  });

  it('«Creative Commons Attribution-NoDerivatives» se excluye', () => {
    expect(evaluarLicencia({ texto_original: 'Creative Commons Attribution-NoDerivatives' }).decision).toBe('excluido');
  });

  it('«All rights reserved» se excluye', () => {
    expect(evaluarLicencia({ texto_original: 'All rights reserved' }).decision).toBe('excluido');
  });

  it('«Usage conditions apply» se excluye', () => {
    const v = evaluarLicencia({ texto_original: 'Usage conditions apply' });
    expect(v.decision).toBe('excluido');
    expect(v.spdx).toBeNull();
  });

  it('una cadena vacía se excluye como ilegible', () => {
    const v = evaluarLicencia({ texto_original: '' });
    expect(v.decision).toBe('excluido');
    expect(v.motivo).toContain('licencia ilegible o desconocida');
  });

  it('spdx y texto null se excluyen', () => {
    expect(evaluarLicencia({ spdx: null, texto_original: null }).decision).toBe('excluido');
  });

  it('«MIT» se excluye: no es licencia de contenido prevista', () => {
    expect(evaluarLicencia({ spdx: 'MIT' }).decision).toBe('excluido');
  });

  it('ficción comercial con CC BY se excluye', () => {
    const v = evaluarLicencia({ spdx: 'CC-BY-4.0' }, { ficcion_comercial: true });
    expect(v.decision).toBe('excluido');
    expect(v.motivo).toContain('ficción comercial');
    expect(v.puedeReducir).toBe(false);
    expect(v.puedeCopiar).toBe(false);
  });

  it('SPDX y texto contradictorios: el ND del texto gana', () => {
    const v = evaluarLicencia({ spdx: 'CC-BY-4.0', texto_original: 'Attribution-NoDerivatives 4.0' });
    expect(v.decision).toBe('excluido');
    expect(v.spdx).toBe('CC-BY-4.0');
  });

  it('mayúsculas y acentos no cambian el fallo: «SIN DERIVADAS»', () => {
    expect(evaluarLicencia({ texto_original: 'Sin derivadas' }).decision).toBe('excluido');
  });

  it('mayúsculas y acentos no cambian el fallo: «DOMINIO PÚBLICO»', () => {
    expect(evaluarLicencia({ texto_original: 'DOMINIO PÚBLICO' }).decision).toBe('libre');
  });

  it('«CREATIVE COMMONS ATTRIBUTION-SHAREALIKE 4.0» se reconoce', () => {
    expect(evaluarLicencia({ texto_original: 'CREATIVE COMMONS ATTRIBUTION-SHAREALIKE 4.0' }).etiqueta)
      .toBe('CC BY-SA 4.0 (derivadas con la misma licencia)');
  });

  it('© sin licencia libre reconocida se excluye; con CC BY también (fail closed)', () => {
    expect(evaluarLicencia({ texto_original: '© 2025 alguien' }).decision).toBe('excluido');
    expect(evaluarLicencia({ texto_original: '© 2025 alguien, CC BY 4.0' }).decision).toBe('excluido');
  });

  it('NC en el texto gana aunque el SPDX diga CC0', () => {
    const v = evaluarLicencia({ spdx: 'CC0-1.0', texto_original: 'CC BY-NC 4.0' });
    expect(v.decision).toBe('solo_fuente');
    expect(v.puedeReducir).toBe(false);
    expect(v.etiqueta).toContain('No comercial');
  });

  it('«All rights reserved» en el texto excluye aunque el SPDX diga CC BY', () => {
    expect(evaluarLicencia({ spdx: 'CC-BY-4.0', texto_original: 'All rights reserved' }).decision).toBe('excluido');
  });

  it('«All rights reserved» junto a CC BY en el mismo texto excluye', () => {
    expect(evaluarLicencia({ texto_original: 'CC BY 4.0. All rights reserved' }).decision).toBe('excluido');
  });

  it('admitido solo basta con no estar excluido', () => {
    expect(admitido(evaluarLicencia({ spdx: 'CC0-1.0' }))).toBe(true);
    expect(admitido(evaluarLicencia({ spdx: 'CC BY-NC 4.0' }))).toBe(true);
    expect(admitido(evaluarLicencia({ spdx: 'CC BY-ND 4.0' }))).toBe(false);
  });
});
