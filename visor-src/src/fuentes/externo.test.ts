// externo.test.ts — del resultado normalizado a la ficha del visor, con la compuerta de licencias.
import { describe, it, expect } from 'vitest';
import { etiquetaUso } from '../catalogo';
import { evaluarLicencia } from './compuerta';
import { luzExterna, nombreLicencia, resultadoAObjeto } from './externo';
import type { ResultadoNormalizado } from './resultado';

const TAMANO: [number, number, number] = [0.8, 0.4, 0.2];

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
    url_archivo: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/medio.glb',
    formato: 'glb',
    tamano_bytes: 600,
    orientacion: null,
    miniatura: 'https://3d-api.si.edu/content/document/3d_package:aaa/resources/mini.png',
    pedagogico: {
      descripcion: 'Un estereoscopio de madera.',
      fecha: '1878',
      institucion: 'The Cleveland Museum of Art',
    },
    avisos: ['Sin afiliación con el Smithsonian ni respaldo de su parte; CC0 no cubre su nombre ni su logo.'],
    consultado: '2026-03-04T05:06:07.000Z',
    ...extra,
  };
}

describe('nombreLicencia', () => {
  it('nombra CC0 y las variantes CC BY', () => {
    expect(nombreLicencia(resultado())).toBe('CC0 1.0');
    expect(nombreLicencia(resultado({ licencia: { spdx: 'CC-BY-4.0', texto_original: 'CC BY 4.0', url: null, verificada: true, origen: 'x' } }))).toBe('CC BY 4.0');
    expect(nombreLicencia(resultado({ licencia: { spdx: 'CC-BY-NC-4.0', texto_original: 'CC BY-NC 4.0', url: null, verificada: true, origen: 'x' } }))).toBe('CC BY-NC 4.0');
    expect(nombreLicencia(resultado({ licencia: { spdx: 'CC-BY-SA-4.0', texto_original: 'CC BY-SA 4.0', url: null, verificada: true, origen: 'x' } }))).toBe('CC BY-SA 4.0');
  });

  it('reconoce el dominio público de NASA por SPDX o por el texto del README', () => {
    const nasa = resultado({
      fuente: 'nasa-3d-resources',
      licencia: {
        spdx: 'LicenseRef-NASA-PD',
        texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources)',
        url: 'https://github.com/nasa/NASA-3D-Resources#readme',
        verificada: true,
        origen: 'README del repositorio',
      },
    });
    expect(nombreLicencia(nasa)).toBe('Dominio público (NASA, sin copyright)');
    expect(nombreLicencia({ ...nasa, licencia: { ...nasa.licencia, spdx: null, texto_original: 'public domain' } }))
      .toBe('Dominio público (NASA, sin copyright)');
  });

  it('rotula el dominio público sin NASA para otras fuentes', () => {
    const otro = resultado({
      licencia: { spdx: 'CC-PDDC', texto_original: 'Public domain', url: null, verificada: true, origen: 'x' },
    });
    expect(nombreLicencia(otro)).toBe('Dominio público');
  });

  it('si no reconoce la licencia, devuelve el texto original', () => {
    expect(nombreLicencia(resultado({ licencia: { spdx: null, texto_original: 'Usage conditions apply', url: null, verificada: true, origen: 'x' } })))
      .toBe('Usage conditions apply');
  });

  it('reconoce NASA Science y su licencia de dominio público', () => {
    const ciencia = resultado({
      fuente: 'nasa-science',
      licencia: {
        spdx: 'LicenseRef-NASA-PD',
        texto_original: 'These assets are free and without copyright. (README de nasa/NASA-3D-Resources); NASA Media Usage Guidelines',
        url: 'https://www.nasa.gov/nasa-brand-center/images-and-media',
        verificada: true,
        origen: 'README del repositorio y NASA Media Usage Guidelines',
      },
    });
    expect(nombreLicencia(ciencia)).toBe('Dominio público (NASA, sin copyright)');
    const o = resultadoAObjeto(ciencia, evaluarLicencia(ciencia.licencia), TAMANO);
    expect(o.externo.fuenteNombre).toBe('NASA Science 3D Resources');
    expect(o.fuente.proveedor).toBe('NASA Science 3D Resources');
  });
});

describe('luzExterna', () => {
  it('aclara los modelos oscuros, deja el tramo medio y atempera los claros', () => {
    const oscuro = luzExterna(0.05);
    expect(oscuro.clave).toBeCloseTo(1.8 * 1.6, 10);
    expect(oscuro.descripcion).toContain('≈ 5 %');

    const medio = luzExterna(0.3);
    expect(medio.clave).toBeCloseTo(1.8, 10);
    expect(medio.hemisferio).toBeCloseTo(0.9, 10);
    expect(medio.intensidad_entorno).toBeCloseTo(0.45, 10);
    expect(medio.descripcion).toContain('≈ 30 %');

    const claro = luzExterna(0.8);
    expect(claro.clave).toBeCloseTo(1.8 * (0.55 / 0.8), 10);
    expect(claro.descripcion).toContain('≈ 80 %');
  });

  it('acota los extremos', () => {
    expect(luzExterna(0).clave).toBeCloseTo(1.8 * 1.6, 10);
    expect(luzExterna(1).clave).toBeCloseTo(1.8 * 0.55, 10);
    expect(luzExterna(Number.NaN).clave).toBeCloseTo(1.8, 10);
  });

  it('resultadoAObjeto usa el albedo y agrega la nota de relieve exagerado', () => {
    const r = resultado();
    const v = evaluarLicencia(r.licencia);
    const conAlbedo = resultadoAObjeto(r, v, TAMANO, { albedo: 0.8 });
    expect(conAlbedo.luz.visor).toEqual(luzExterna(0.8));

    const conRelieve = resultadoAObjeto(r, v, TAMANO, { albedo: 0.3, exageracion: 2.5 });
    expect(conRelieve.atribucion.nota).toMatch(/Relieve exagerado ×2[.,]5 \(vertical\) para leerlo en estéreo\./);
  });
});

describe('resultadoAObjeto', () => {
  it('arma una pieza libre CC0 con la ficha, la cámara y los datos extra', () => {
    const r = resultado();
    const v = evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial });
    expect(v.decision).toBe('libre');
    const o = resultadoAObjeto(r, v, TAMANO);

    expect(o.id).toBe('ext:smithsonian-3d:3d_package:aaa');
    expect(o.catalogo).toBe('libre');
    expect(o.licencia.nombre).toBe('CC0 1.0');
    expect(o.licencia.texto).toBe('CC0');
    expect(o.licencia.urls).toEqual(['https://creativecommons.org/publicdomain/zero/1.0/']);
    expect(o.licencia.atribucion_requerida).toBe(false);
    expect(o.atribucion.texto).toBe('“Estereoscopio Mattey”, The Cleveland Museum of Art. Smithsonian 3D. CC0 1.0. Archivo original mostrado desde la fuente, sin copia propia.');
    expect(o.atribucion.nota).toBeNull();
    expect(o.atribucion.avisos_marca).toEqual(r.avisos);
    expect(o.fuente).toEqual({
      proveedor: 'Smithsonian 3D',
      pagina: r.url_origen,
      url_original: r.url_origen,
      archivo: r.url_archivo,
      bytes: 600,
      sha256: null,
    });
    expect(o.tarjeta.campos).toEqual([
      ['Fuente', 'Smithsonian 3D'],
      ['Institución', 'The Cleveland Museum of Art'],
      ['Fecha', '1878'],
      ['Licencia', 'CC0 1.0'],
    ]);
    expect(o.vista).toEqual({ azimut_grados: 35, elevacion_grados: 20, distancia_camara: null });
    expect(o.luz.luces).toEqual([]);
    expect(o.luz.visor?.entorno).toBe('estudio');
    expect(o.camara_blender.lente_mm).toBe(85);
    expect(o.copia_visor).toEqual({ archivo: r.url_archivo, bytes: 600, sha256: '', triangulos: 0 });
    expect(o.externo).toEqual({
      fuenteNombre: 'Smithsonian 3D',
      decision: 'libre',
      etiqueta: '',
      institucion: 'The Cleveland Museum of Art',
      fecha: '1878',
      descripcion: 'Un estereoscopio de madera.',
      formato: 'glb',
      tamano_bytes: 600,
    });
  });

  it('marca la NASA como dominio público sin atribución requerida y conserva sus avisos', () => {
    const r = resultado({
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
      url_origen: 'https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/Curiosity',
      url_archivo: 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/Curiosity/rover.glb',
      pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' },
      avisos: ['NASA no respalda este visor ni este uso.'],
    });
    const v = evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial });
    const o = resultadoAObjeto(r, v, TAMANO);

    expect(o.catalogo).toBe('libre');
    expect(o.licencia.nombre).toBe('Dominio público (NASA, sin copyright)');
    expect(o.licencia.atribucion_requerida).toBe(false);
    expect(o.externo.fuenteNombre).toBe('NASA 3D Resources');
    expect(o.externo.institucion).toBe('NASA');
    expect(o.atribucion.avisos_marca).toEqual(['NASA no respalda este visor ni este uso.']);
  });

  it('una licencia no comercial entra como no_comercial y la ficha muestra «No comercial · …»', () => {
    const r = resultado({
      licencia: {
        spdx: 'CC-BY-NC-4.0',
        texto_original: 'CC BY-NC 4.0',
        url: 'https://creativecommons.org/licenses/by-nc/4.0/',
        verificada: true,
        origen: 'Open Access de Smithsonian (api.si.edu)',
      },
    });
    const v = evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial });
    expect(v.decision).toBe('solo_fuente');
    const o = resultadoAObjeto(r, v, TAMANO);

    expect(o.catalogo).toBe('no_comercial');
    expect(o.licencia.nombre).toContain('NC');
    expect(o.externo.decision).toBe('solo_fuente');
    expect(o.externo.etiqueta).toContain('No comercial');
    expect(etiquetaUso(o)).toContain('No comercial');
  });

  it('agrega la nota de compartir igual para BY-SA', () => {
    const r = resultado({
      licencia: {
        spdx: 'CC-BY-SA-4.0',
        texto_original: 'CC BY-SA 4.0',
        url: 'https://creativecommons.org/licenses/by-sa/4.0/',
        verificada: true,
        origen: 'x',
      },
    });
    const v = evaluarLicencia(r.licencia);
    const o = resultadoAObjeto(r, v, TAMANO);
    expect(o.licencia.atribucion_requerida).toBe(true);
    expect(o.atribucion.nota).toBe('Cualquier derivada se comparte con la misma licencia.');
  });

  it('con foto manual la nota no dice que la tarjeta se cortó automáticamente', () => {
    const r = resultado();
    const v = evaluarLicencia(r.licencia);
    const manual = resultadoAObjeto(r, v, TAMANO, {
      foto: { forma: 'tarjeta', confianza: null, manual: true },
    });
    expect(manual.externo.foto).toEqual({ forma: 'tarjeta', confianza: null, manual: true });
    expect(manual.atribucion.nota).toBe('Foto estéreo real: las dos vistas se recortaron manualmente.');
    expect(manual.atribucion.nota).not.toMatch(/automáticamente/);

    const automatico = resultadoAObjeto(r, v, TAMANO, {
      foto: { forma: 'tarjeta', confianza: 0.8, manual: false },
    });
    expect(automatico.atribucion.nota).toContain('la tarjeta se cortó automáticamente');
  });

  it('lanza si la compuerta excluyó el modelo', () => {
    const r = resultado({
      licencia: {
        spdx: 'CC-BY-ND-4.0',
        texto_original: 'CC BY-ND 4.0',
        url: null,
        verificada: true,
        origen: 'x',
      },
    });
    const v = evaluarLicencia(r.licencia);
    expect(v.decision).toBe('excluido');
    expect(() => resultadoAObjeto(r, v, TAMANO)).toThrow(/excluido por licencia/i);
  });
});
