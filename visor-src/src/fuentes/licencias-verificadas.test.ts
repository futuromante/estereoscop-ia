// licencias-verificadas.test.ts — la compuerta consulta la lista de licencias verificadas solo si el volcado no trae el registro.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Fetch } from './adaptador';
import { evaluarLicencia, admitido } from './compuerta';
import { crearAdaptadorSmithsonian } from './smithsonian';
import { LICENCIAS_VERIFICADAS, licenciaVerificada, tituloVerificado, type LicenciaVerificada } from './licencias-verificadas';

const CHANDRA_ID = '3d_package:571330ee-71f5-4f81-b09e-ebb1ff0236d0';
const CHANDRA_REG = 'con-1620124231687-1620137436899-0';
const CHANDRA_DPO = 'edanmdm:dpo_3d_200120';
const VELA_ID = '3d_package:414a42d3-7445-46c8-a57d-9418738ea167';
const VELA_REG = 'ocd-1713373904763-1713473675619-0';
const VELA_DPO = 'edanmdm:dpo_3d_230008';
const DOC = 'https://3d-api.si.edu/content/document/';
const BUSQ = (q: string) => `https://3d-api.si.edu/api/v1.0/content/file/search?q=${q}&rows=500`;

function doc(registro: string): unknown {
  return { title: 'Sin título del documento', models: [{ derivatives: [{ usage: 'Web3D', quality: 'Medium', assets: [{ uri: 'resources/m.glb', byteSize: 1000 }] }] }], metas: [{ collection: { edanRecordId: registro } }] };
}
function busqueda(id: string, titulo: string): unknown {
  return { data: [{ title: titulo, content: { usage: 'Web3D', quality: 'Medium', uri: `/content/document/${id}/resources/m.glb`, file_type: 'glb', model_url: id, file_size: 1000 } }] };
}
function simulador(mapa: Record<string, unknown>) {
  const llamadas: string[] = [];
  const fetch: Fetch = async (url) => {
    llamadas.push(url);
    if (url in mapa) return new Response(JSON.stringify(mapa[url]), { status: 200 });
    if (url.includes('smithsonian-open-access')) return new Response('', { status: 404 }); // el volcado no trae el registro
    throw new Error('URL no simulada: ' + url);
  };
  return { fetch, llamadas };
}

describe('lista de licencias verificadas', () => {
  it('tiene Chandra y Vela Pulsar con registro, licencia CC0, fecha y fuente, y sin ninguna clave', () => {
    expect(LICENCIAS_VERIFICADAS.map((x) => x.registro).sort()).toEqual([CHANDRA_REG, VELA_REG].sort());
    for (const v of LICENCIAS_VERIFICADAS) {
      expect(v.licencia).toBe('CC0'); expect(v.spdx).toBe('CC0-1.0');
      expect(v.verificado).toBe('2026-12-06');
      expect(v.fuente).toMatch(/^https:\/\/api\.si\.edu\/openaccess\/api\/v1\.0\/content\//);
      expect(JSON.stringify(v)).not.toMatch(/api_key|DEMO_KEY/i);
    }
  });
  it('la clave es el paquete 3D: el registro de la lista es el Open Access, no el DPO del documento', () => {
    expect(licenciaVerificada(CHANDRA_ID)?.titulo_fuente).toBe('Chandra X-ray Observatory');
    expect(licenciaVerificada(VELA_ID)?.registro).toBe(VELA_REG);
    expect(licenciaVerificada('3d_package:otro')).toBeNull();
  });
  it('Vela se muestra como «Vela Pulsar»', () => expect(tituloVerificado(VELA_ID)).toBe('Vela Pulsar'));
});

describe('la lista coincide con la evidencia guardada (visor/catalogo/verificaciones-licencia-si.json)', () => {
  const evidencia = JSON.parse(readFileSync(new URL('../../../visor/catalogo/verificaciones-licencia-si.json', import.meta.url), 'utf8')) as Array<Record<string, string>>;
  it('cada entrada tiene su par registro/paquete/licencia/fecha/fuente en la evidencia', () => {
    expect(evidencia.length).toBe(LICENCIAS_VERIFICADAS.length);
    for (const v of LICENCIAS_VERIFICADAS) {
      const e = evidencia.find((x) => x.registro === v.registro);
      expect(e, v.registro).toBeTruthy();
      expect(e!.voyager).toBe(`https://3d-api.si.edu/voyager/${v.paquete}`);
      expect(e!.licencia).toBe(v.licencia); expect(e!.licencia_medio_3d).toBe(v.licencia);
      expect(e!.verificado).toBe(v.verificado); expect(e!.fuente).toBe(v.fuente); expect(e!.titulo).toBe(v.titulo_fuente); expect(e!.unidad).toBe(v.unidad);
    }
  });
});

describe('el adaptador del Smithsonian con la lista', () => {
  it('Chandra: el volcado no trae el registro, pero la lista confirma CC0 y la compuerta lo admite', async () => {
    const s = simulador({ [`${DOC}${CHANDRA_ID}/document.json`]: doc(CHANDRA_DPO), [BUSQ('chandra')]: busqueda(CHANDRA_ID, 'Chandra X-ray Observatory') });
    const a = crearAdaptadorSmithsonian({ fetch: s.fetch });
    const [r] = await a.buscar('chandra');
    expect(r.licencia.verificada).toBe(true); expect(r.licencia.spdx).toBe('CC0-1.0');
    expect(r.licencia.origen).toMatch(/lista de licencias verificadas.*2026-12-06/);
    expect(admitido(evaluarLicencia(r.licencia, {}))).toBe(true);
    expect(s.llamadas.some((u) => /api_key|DEMO_KEY|\/\/api\.si\.edu/.test(u))).toBe(false); // sin clave y sin llamar a api.si.edu desde el cliente
    const res = await a.resolver(CHANDRA_ID);
    expect(res.licencia.verificada).toBe(true); expect(res.partes?.length).toBe(1);
  });
  it('Vela: el título del resultado es «Vela Pulsar» aunque la búsqueda traiga otro', async () => {
    const s = simulador({ [`${DOC}${VELA_ID}/document.json`]: doc(VELA_DPO), [BUSQ('vela')]: busqueda(VELA_ID, 'Vela (modelo)') });
    const [r] = await crearAdaptadorSmithsonian({ fetch: s.fetch }).buscar('vela');
    expect(r.titulo).toBe('Vela Pulsar');
    expect(r.licencia.verificada).toBe(true);
  });
  it('un paquete que no está en la lista sigue sin verificar y la compuerta lo excluye', async () => {
    const s = simulador({ [`${DOC}3d_package:zzz/document.json`]: doc('edanmdm:dpo_3d_999999'), [BUSQ('zzz')]: busqueda('3d_package:zzz', 'Otro') });
    const [r] = await crearAdaptadorSmithsonian({ fetch: s.fetch }).buscar('zzz');
    expect(r.licencia.verificada).toBe(false);
    expect(admitido(evaluarLicencia(r.licencia, {}))).toBe(false);
  });
  it('documento sin edanRecordId: la lista igual confirma el paquete verificado', async () => {
    const s = simulador({ [`${DOC}${VELA_ID}/document.json`]: { models: [], metas: [{ collection: {} }] }, [BUSQ('vela')]: busqueda(VELA_ID, 'Vela') });
    const [r] = await crearAdaptadorSmithsonian({ fetch: s.fetch }).buscar('vela');
    expect(r.licencia.verificada).toBe(true);
  });
  it('si el volcado trae el registro con otra licencia, manda el volcado y no la lista', async () => {
    const reg = 'edanmdm:nasm_A1';
    const lista: LicenciaVerificada[] = [{ ...LICENCIAS_VERIFICADAS[0], paquete: '3d_package:neg' }];
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(reg))), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 2);
    const fila = { url: reg, title: 'x', content: { descriptiveNonRepeating: { online_media: { media: [{ id: '3d_package:neg', usage: { access: 'Usage conditions apply' } }] } } } };
    const fetch: Fetch = async (url) => {
      if (url === `${DOC}3d_package:neg/document.json`) return new Response(JSON.stringify(doc(reg)), { status: 200 });
      if (url === BUSQ('neg')) return new Response(JSON.stringify(busqueda('3d_package:neg', 'Neg')), { status: 200 });
      if (url === `https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/nasm/${sha}.txt`) return new Response(JSON.stringify(fila), { status: 200 });
      return new Response('', { status: 404 });
    };
    const [r] = await crearAdaptadorSmithsonian({ fetch, verificadas: lista }).buscar('neg');
    expect(r.licencia.verificada).toBe(false);
    expect(admitido(evaluarLicencia(r.licencia, {}))).toBe(false);
  });
});
