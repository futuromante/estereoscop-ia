import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { leerIndiceSbn, crearAdaptadorSbn } from './sbn';

const MINI = `app.factory('Asteroids', function () { return [{
  name: '101955 Bennu', type: 'asteroid', datasets: [{
    name: 'Radar Shape Model of Bennu', link: 'https://sbn.psi.edu/pds/resource/bennu.html',
    files: { data: { primary: { downloadLink: 'https://sbnarchive.psi.edu/x/bennu.obj', fileFormat: 'OBJ' },
      derived: [{ downloadLink: 'shape-models/files/bennu/radar/101955bennu.tab.obj', fileFormat: 'OBJ' }] },
      previews: { default: { path: 'shape-models/previews/bennu.png', fileFormat: 'PNG' } } } }] },
  { name: '162173 Ryugu', type: 'asteroid', datasets: [{ name: 'SfM', link: 'https://x',
    files: { data: { primary: { downloadLink: 'https://data.darts.isas.jaxa.jp/r.obj', fileFormat: 'OBJ' } } } }] }]; });`;

describe('PDS SBN', () => {
  it('lee el índice JS sin evaluarlo y deja solo los OBJ de sbn.psi.edu', () => {
    const e = leerIndiceSbn(MINI);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ cuerpo: '101955 Bennu', tipo: 'asteroid', conjunto: 'Radar Shape Model of Bennu', obj: 'https://sbn.psi.edu/pds/shape-models/files/bennu/radar/101955bennu.tab.obj', vista_previa: 'https://sbn.psi.edu/pds/shape-models/previews/bennu.png' });
  });
  it('busca con el ranking común', async () => {
    const fetch = async () => new Response(MINI, { status: 200 });
    const a = crearAdaptadorSbn({ fetch });
    const rs = await a.buscar('bennu');
    expect(rs.map((r) => r.titulo)).toEqual(['101955 Bennu — Radar Shape Model of Bennu']);
    expect(rs[0].licencia.texto_original).toMatch(/Public domain/);
    expect(await a.buscar('ryugu')).toEqual([]);
  });
  it('el índice real guardado (6/12) da decenas de OBJ', () => {
    // Ruta opcional a un índice descargado localmente (p. ej. sbn-data.js); se declara con SBN_DATA_FILE.
    // Sin la variable (o si el archivo no existe) la prueba se omite: no hay rutas absolutas locales acá.
    const ruta = process.env.SBN_DATA_FILE;
    if (!ruta || !existsSync(ruta)) return;
    const e = leerIndiceSbn(readFileSync(ruta, 'utf8'));
    expect(e.length).toBeGreaterThan(20);
    expect(e.every((x) => x.obj.startsWith('https://sbn.psi.edu/'))).toBe(true);
  });
});
