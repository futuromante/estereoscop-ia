import { describe, it, expect } from 'vitest';
import { FUENTES_FEDERADAS, URL_PUBLICA_VISOR, enlaceDirecto, enlaceCanonico, leerEnlace, aJsonl, idCanonico, crearFederacion } from './federacion';
import { validarResultado, ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';

const R: ResultadoNormalizado = {
  esquema: ESQUEMA_RESULTADO, nivel: 'busqueda', fuente: 'nasa-3d-resources', id: '3D Printing/Gale Crater/Gale Crater.stl', titulo: 'Gale Crater',
  autor: 'NASA', licencia: { spdx: 'LicenseRef-NASA-PD', texto_original: 'free', url: null, verificada: true, origen: 'README' },
  url_origen: 'https://github.com/nasa/NASA-3D-Resources', url_archivo: 'https://raw.githubusercontent.com/x.stl', formato: 'stl', tamano_bytes: 1,
  orientacion: 'z_arriba', miniatura: null, pedagogico: { descripcion: null, fecha: null, institucion: 'NASA' }, consultado: '2026-12-07T04:00:00.000Z',
};

describe('federación: módulo único', () => {
  it('registra seis fuentes con ids únicos y crea un adaptador por fuente', () => {
    const ids = FUENTES_FEDERADAS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const as = crearFederacion(async () => new Response('{}'));
    expect(as.map((a) => a.id)).toEqual(ids);
  });
  it('acepta los ids del harness de Sysadmin como alias', () => {
    expect(idCanonico('nasa-github')).toBe('nasa-3d-resources');
    expect(idCanonico('smithsonian')).toBe('smithsonian-3d');
  });
  it('enlace directo ida y vuelta, con espacios, barras y dos puntos', () => {
    const e = enlaceDirecto('file:///C:/x/visor.html?modo=mono#viejo', R);
    expect(e.startsWith('file:///C:/x/visor.html?modo=mono#r=')).toBe(true);
    expect(leerEnlace(e.slice(e.indexOf('#')))).toEqual({ fuente: R.fuente, id: R.id });
    expect(leerEnlace('#r=smithsonian~3d_package%3Aabc')).toEqual({ fuente: 'smithsonian-3d', id: '3d_package:abc' });
    expect(leerEnlace('#otra-cosa')).toBeNull();
  });
  it('el enlace canónico es la URL pública fija, sin importar la página donde se genera', () => {
    expect(enlaceCanonico(R)).toBe(`${URL_PUBLICA_VISOR}#r=${encodeURIComponent(R.fuente)}~${encodeURIComponent(R.id)}`);
    expect(enlaceCanonico(R).startsWith('https://futuromante.github.io/estereoscop-ia/visor/index.html#r=')).toBe(true);
  });
  it('JSONL válido contra el contrato, una línea por resultado', () => {
    const txt = aJsonl([R, { ...R, id: 'otro' }], 'file:///v.html');
    const lineas = txt.trim().split('\n');
    expect(lineas).toHaveLength(2);
    for (const l of lineas) { const o = JSON.parse(l); expect(validarResultado(o)).toEqual([]); expect(o.enlace).toMatch(/#r=/); }
  });
  it('la exportación JSONL usa la URL pública canónica aunque la página sea local, con o sin base', () => {
    const local = 'http://127.0.0.1:18771/?modo=mono&objeto=foo';
    const previa = (globalThis as { location?: { href: string } }).location;
    (globalThis as { location?: unknown }).location = { href: local };
    try {
      const sinBase = JSON.parse(aJsonl([R]).trim());
      expect(sinBase.enlace).toBe(`${URL_PUBLICA_VISOR}#r=${encodeURIComponent(R.fuente)}~${encodeURIComponent(R.id)}`);
      expect(sinBase.enlace).not.toContain('127.0.0.1');
      expect(sinBase.enlace).not.toContain('?modo=');
      expect(leerEnlace(sinBase.enlace.slice(sinBase.enlace.indexOf('#')))).toEqual({ fuente: R.fuente, id: R.id });
      // El segundo parámetro quedó por compatibilidad: se acepta y se ignora.
      const conBase = JSON.parse(aJsonl([R], local).trim());
      expect(conBase.enlace).toBe(sinBase.enlace);
    } finally {
      (globalThis as { location?: { href: string } | undefined }).location = previa;
    }
  });
});
