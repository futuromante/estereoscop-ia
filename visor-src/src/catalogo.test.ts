// Catálogo libre y no comercial (v2: lo no comercial son PUNTEROS a la fuente, sin copia propia): clasificación de licencias, reglas,
// carga en vivo, interruptor, etiqueta y generador de créditos.
// El puntero de prueba se arma acá, en memoria o en una carpeta temporal: nunca se escribe en catalogo/.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { clasificarLicencia, etiquetaNoComercial, revisarLicencia, esND, type Puntero } from './licencias';
import { combinarCatalogos, etiquetaUso, pieImpresion, leerMostrarNC, guardarMostrarNC, cargarPuntero, completarCamara, BYTES_MAX_PUNTERO, CLAVE_CATALOGO, type Catalogo, type Objeto } from './catalogo';
import { camaraDesdePuntos } from './camara';
import { armarDisposicion, type EstadoHud } from './hud';

const leer = (r: string) => JSON.parse(readFileSync(new URL(r, import.meta.url), 'utf8'));
const libre = leer('../../visor/catalogo/catalogo.json') as Catalogo;
const ncReal = leer('../../visor/catalogo/catalogo-nc.json') as Catalogo;

const PUNTERO_PRUEBA: Puntero = {
  adaptador: 'fuente-de-prueba', id_en_fuente: 'prueba-123', url_origen: 'https://fuente-de-prueba.example/prueba.glb', formato: 'glb',
  licencia_spdx: 'CC-BY-NC-SA-4.0', cors_verificado: 'prueba: ACAO * simulado',
};
/** Pieza no comercial de prueba: un puntero (sin copia_visor ni cámara de Blender), nunca publicada. */
function piezaNC(nombre = 'CC BY-NC-SA 4.0', extra: Partial<Objeto> = {}, puntero: Partial<Puntero> = {}): Objeto {
  const base = structuredClone(libre.objetos[0]) as Partial<Objeto>;
  delete base.copia_visor; delete base.camara_blender;
  base.id = 'prueba_nc_no_publicar';
  base.titulo = 'Pieza no comercial de prueba (no se publica)';
  base.licencia = { ...base.licencia!, nombre, texto: nombre, urls: ['https://creativecommons.org/licenses/by-nc-sa/4.0/'] };
  base.atribucion = { texto: `Pieza de prueba. ${nombre}.`, nota: null, avisos_marca: null };
  base.puntero = { ...PUNTERO_PRUEBA, ...puntero };
  return { ...base, ...extra } as Objeto;
}
const ncCon = (...o: Objeto[]): Catalogo => ({ version: 'prueba', objetos: o });

describe('clasificación de licencias', () => {
  const casos: [string, string][] = [
    ['CC0 1.0', 'libre'], ['Dominio público', 'libre'], ['Public Domain Mark 1.0', 'libre'],
    ['CC BY 4.0', 'libre'], ['CC BY', 'libre'], ['CC BY (sin versión declarada)', 'libre'], ['CC BY 2.0 / CC BY 4.0', 'libre'],
    ['CC BY-SA 4.0', 'libre'],
    ['CC BY-NC 4.0', 'no_comercial'], ['CC BY-NC-SA 4.0', 'no_comercial'], ['CC BY-NC-SA', 'no_comercial'],
    ['CC BY-ND 4.0', 'excluida'], ['CC BY-NC-ND 4.0', 'excluida'], ['CC BY-NC-ND', 'excluida'],
    ['', 'excluida'], ['Todos los derechos reservados', 'excluida'],
  ];
  for (const [n, c] of casos) it(`«${n}» → ${c}`, () => expect(clasificarLicencia(n)).toBe(c));

  it('ND nunca entra, ni siquiera combinado con NC', () => {
    expect(esND('CC BY-ND 4.0')).toBe(true);
    expect(esND('CC BY-NC-ND 4.0')).toBe(true);
    expect(esND('CC BY-SA 4.0')).toBe(false);
  });
  it('la etiqueta visible es «No comercial · licencia» y solo para las NC', () => {
    expect(etiquetaNoComercial('CC BY-NC-SA 4.0')).toBe('No comercial · CC BY-NC-SA 4.0');
    expect(etiquetaNoComercial('CC BY-NC 4.0')).toBe('No comercial · CC BY-NC 4.0');
    expect(etiquetaNoComercial('CC0 1.0')).toBe('');
  });
  it('el generador de créditos en Python clasifica igual que el visor', () => {
    const script = fileURLToPath(new URL('../herramientas/generar_creditos.py', import.meta.url));
    for (const [n, c] of [['CC0 1.0', 'libre'], ['CC BY-SA 4.0', 'libre'], ['CC BY-NC-SA 4.0', 'no_comercial'], ['CC BY-NC-ND 4.0', 'excluida'], ['CC BY', 'libre']]) {
      expect(execFileSync('python3', [script, '--clasificar', n]).toString().trim()).toBe(c);
    }
  });
});

describe('reglas por pieza', () => {
  it('una pieza ND no entra en ningún catálogo', () => {
    const nd = piezaNC('CC BY-NC-ND 4.0');
    expect(revisarLicencia(nd, 'no_comercial').join()).toMatch(/ND/);
    expect(revisarLicencia(nd, 'libre').join()).toMatch(/ND/);
  });
  it('una NC no puede estar en el catálogo libre, ni una libre en el no comercial', () => {
    expect(revisarLicencia(piezaNC(), 'libre').length).toBeGreaterThan(0);
    expect(revisarLicencia(libre.objetos[0] as Objeto, 'no_comercial').length).toBeGreaterThan(0);
    expect(revisarLicencia(piezaNC(), 'no_comercial')).toEqual([]);
  });
  it('una derivada SA libre conserva la licencia original: la copia reducida se declara con ella', () => {
    const libreSA = structuredClone(libre.objetos[0]); libreSA.licencia.nombre = 'CC BY-SA 4.0';
    expect(revisarLicencia(libreSA, 'libre').join()).toMatch(/SA/);
    libreSA.copia_visor!.licencia_declarada = 'CC BY-SA 4.0';
    expect(revisarLicencia(libreSA, 'libre')).toEqual([]);
  });
  it('v2: lo no comercial nunca es una copia propia', () => {
    const conCopia = piezaNC(); conCopia.copia_visor = structuredClone(libre.objetos[0].copia_visor);
    expect(revisarLicencia(conCopia, 'no_comercial').join()).toMatch(/nunca como copia propia/);
    const sinPuntero = piezaNC(); delete sinPuntero.puntero;
    expect(revisarLicencia(sinPuntero, 'no_comercial').join()).toMatch(/falta el puntero/);
    expect(revisarLicencia(piezaNC(), 'no_comercial')).toEqual([]);
  });
  it('v2: las libres llevan copia reducida, no puntero', () => {
    const l = structuredClone(libre.objetos[0]) as Objeto; l.puntero = { ...PUNTERO_PRUEBA };
    expect(revisarLicencia(l, 'libre').join()).toMatch(/no puntero/);
    const sin = structuredClone(libre.objetos[0]) as Objeto; delete sin.copia_visor;
    expect(revisarLicencia(sin, 'libre').join()).toMatch(/falta copia_visor/);
  });
  it('v2: el puntero exige https, formato soportado, sha256 bien formado, SPDX no comercial coherente y CORS verificado', () => {
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { url_origen: 'http://x.example/a.glb' }), 'no_comercial').join()).toMatch(/https/);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { formato: 'stl' }), 'no_comercial').join()).toMatch(/formato/);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { sha256: 'abc' }), 'no_comercial').join()).toMatch(/sha256/);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { sha256: 'a'.repeat(64) }), 'no_comercial')).toEqual([]);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { licencia_spdx: 'CC-BY-4.0' }), 'no_comercial').join()).toMatch(/spdx/i);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { licencia_spdx: 'CC-BY-NC-ND-4.0' }), 'no_comercial').join()).toMatch(/spdx/i);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { licencia_spdx: 'CC-BY-NC-4.0' }), 'no_comercial').join()).toMatch(/no coincide/);
    expect(revisarLicencia(piezaNC('CC BY-NC 4.0', {}, { licencia_spdx: 'CC-BY-NC-4.0' }), 'no_comercial')).toEqual([]);
    expect(revisarLicencia(piezaNC('CC BY-NC-SA 4.0', {}, { cors_verificado: '' }), 'no_comercial').join()).toMatch(/cors_verificado/);
  });
});

describe('catálogos combinados', () => {
  it('las piezas actuales del catálogo libre entran todas como «libre»', () => {
    const c = combinarCatalogos(libre, ncReal, true);
    expect(c.descartados).toEqual([]);
    expect(c.catalogo.objetos.length).toBe(libre.objetos.length);
    expect(c.catalogo.objetos.every((o) => o.catalogo === 'libre')).toBe(true);
  });
  it('el catálogo no comercial real queda vacío y sin piezas de prueba', () => {
    expect(ncReal.objetos.filter((o) => /^prueba_/.test(o.id))).toEqual([]);
  });
  it('mostrar / ocultar las no comerciales', () => {
    const nc = ncCon(piezaNC());
    const con = combinarCatalogos(libre, nc, true);
    expect(con.catalogo.objetos.length).toBe(libre.objetos.length + 1);
    expect(con.hayNC).toBe(1);
    expect(con.catalogo.objetos.at(-1)?.catalogo).toBe('no_comercial');
    const sin = combinarCatalogos(libre, nc, false);
    expect(sin.catalogo.objetos.length).toBe(libre.objetos.length);
    expect(sin.hayNC).toBe(1); // sigue habiendo, solo están ocultas: el interruptor se mantiene
  });
  it('el build «solo libre» no carga las no comerciales', () => {
    const c = combinarCatalogos(libre, ncCon(piezaNC()), true, true);
    expect(c.catalogo.objetos.length).toBe(libre.objetos.length);
    expect(c.hayNC).toBe(0);
  });
  it('se descartan las ND, las NC en el catálogo libre y las piezas sin autor', () => {
    const nd = piezaNC('CC BY-NC-ND 4.0', { id: 'prueba_nd' });
    const sinAutor = piezaNC('CC BY-NC 4.0', { id: 'prueba_sin_autor', autor: '' });
    const c = combinarCatalogos(libre, ncCon(nd, sinAutor), true);
    expect(c.catalogo.objetos.length).toBe(libre.objetos.length);
    expect(c.descartados.map((d) => d.id).sort()).toEqual(['prueba_nd', 'prueba_sin_autor']);
    const colada: Catalogo = { version: 'x', objetos: [...libre.objetos, piezaNC('CC BY-NC 4.0', { id: 'prueba_colada' })] };
    const c2 = combinarCatalogos(colada, null, true);
    expect(c2.catalogo.objetos.map((o) => o.id)).not.toContain('prueba_colada');
    expect(c2.descartados.map((d) => d.id)).toContain('prueba_colada');
  });
});

describe('etiqueta visible y pie de impresión', () => {
  it('la pieza no comercial lleva la etiqueta; la libre no', () => {
    const [nc] = combinarCatalogos(libre, ncCon(piezaNC()), true).catalogo.objetos.slice(-1);
    expect(etiquetaUso(nc)).toBe('No comercial · CC BY-NC-SA 4.0');
    expect(pieImpresion(nc)).toContain('No comercial · CC BY-NC-SA 4.0');
    const l = combinarCatalogos(libre, null, true).catalogo.objetos[0];
    expect(etiquetaUso(l)).toBe('');
    expect(pieImpresion(l)).not.toContain('No comercial');
  });
  it('la banda de crédito del visor dibuja la etiqueta y el panel de objetos ofrece el interruptor solo si hay piezas NC', () => {
    const medir = (t: string, tam: number) => t.length * tam * 0.5;
    const base = (nc: EstadoHud['nc'], etiqueta: string, objetos = true): EstadoHud => ({
      ancho: 1200, alto: 700, modo: 'mono', modos: [{ id: 'mono', nombre: 'Mono', corto: 'Mono' }], titulo: 'T', filas: [], indice: 0,
      objetos: [{ id: 'a', titulo: 'A' }], paneles: { objetos, ficha: false, imprimir: false }, paginaLista: 0,
      impresion: { modo: 'mono', tamano: 'pantalla', tamanos: [], ocupado: false }, aviso: '', sugerencia: '',
      credito: { texto: 'Crédito de prueba', avisos: [], nota: null, etiqueta }, nc,
    });
    const con = armarDisposicion(base({ hay: 1, mostrar: true }, 'No comercial · CC BY-NC-SA 4.0'), medir);
    expect(con.items.some((i) => i.texto === 'No comercial · CC BY-NC-SA 4.0')).toBe(true);
    expect(con.items.some((i) => i.accion === 'nc:alternar')).toBe(true);
    const sin = armarDisposicion(base({ hay: 0, mostrar: true }, ''), medir);
    expect(sin.items.some((i) => i.accion === 'nc:alternar')).toBe(false);
    expect(sin.items.some((i) => (i.texto ?? '').startsWith('No comercial'))).toBe(false);
  });
});

describe('interruptor guardado en localStorage', () => {
  const almacen = new Map<string, string>();
  beforeEach(() => {
    almacen.clear();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => void almacen.set(k, v), removeItem: (k: string) => void almacen.delete(k),
    };
  });
  it('por defecto se muestran', () => expect(leerMostrarNC()).toBe(true));
  it('guarda y recuerda el valor', () => {
    guardarMostrarNC(false); expect(almacen.get(CLAVE_CATALOGO)).toBe('{"mostrarNC":false}'); expect(leerMostrarNC()).toBe(false);
    guardarMostrarNC(true); expect(leerMostrarNC()).toBe(true);
  });
  it('un valor corrupto vuelve al predeterminado', () => { almacen.set(CLAVE_CATALOGO, '{no es json'); expect(leerMostrarNC()).toBe(true); });
});

describe('generador de créditos con el catálogo no comercial', () => {
  const script = fileURLToPath(new URL('../herramientas/generar_creditos.py', import.meta.url));
  it('cubre el puntero NC de prueba con la etiqueta y el origen (sin copia), y dice «Sin piezas» si está vacío', () => {
    const dir = mkdtempSync(join(tmpdir(), 'creditos-nc-'));
    writeFileSync(join(dir, 'nc.json'), JSON.stringify(ncCon(piezaNC())));
    writeFileSync(join(dir, 'vacio.json'), JSON.stringify(ncCon()));
    execFileSync('python3', [script, '--nc', join(dir, 'nc.json'), '--salida', join(dir, 'con.md')]);
    const con = readFileSync(join(dir, 'con.md'), 'utf8');
    expect(con).toContain('# Catálogo no comercial');
    expect(con).toContain('**Uso:** No comercial · CC BY-NC-SA 4.0');
    expect(con).toContain('**Origen (solo desde la fuente, sin copia propia):** https://fuente-de-prueba.example/prueba.glb');
    expect(con).toContain('licencia SPDX CC-BY-NC-SA-4.0');
    expect(con.split('# Catálogo no comercial')[1]).not.toContain('Licencia de la copia reducida');
    execFileSync('python3', [script, '--nc', join(dir, 'vacio.json'), '--salida', join(dir, 'sin.md')]);
    const sin = readFileSync(join(dir, 'sin.md'), 'utf8');
    expect(sin).toContain('Sin piezas por ahora.');
    expect(sin).not.toContain('**Uso:**');
  });
});

describe('primera tanda F2 (catálogo libre)', () => {
  const por = (id: string) => libre.objetos.find((o) => o.id === id)!;
  it('Aconcagua: licencia CC0, cita de LP DAAC, exageración vertical declarada y sin marcas de la NASA', () => {
    const o = por('aconcagua_andes_centrales');
    expect(o).toBeTruthy();
    expect(clasificarLicencia(o.licencia.nombre)).toBe('libre');
    expect(o.atribucion.texto).toContain('NASA JPL (2020). NASADEM Merged DEM Global 1 arc second V001 [Data set]. NASA EOSDIS Land Processes DAAC. Accessed 2026-12-06 from https://doi.org/10.5067/MEaSUREs/NASADEM/NASADEM_HGT.001');
    expect(o.objeto).toMatch(/exageración vertical 1,5×/);
    expect(o.atribucion.nota).toMatch(/Exageración vertical 1,5×/);
    expect(o.atribucion.texto).toMatch(/no está avalada por la NASA/);
    expect(JSON.stringify(o).toLowerCase()).not.toMatch(/logo de la nasa|meatball|worm/);
    expect(o.copia_visor!.licencia_declarada).toBe('CC0 1.0');
    expect(o.copia_visor!.bytes).toBeLessThan(5_000_000);
  });
  it('Colgante de Cleveland: CC0 verificado con la descarga habilitada y luz propia para el oro', () => {
    const o = por('colgante_insecto_oro_cleveland');
    expect(o).toBeTruthy();
    expect(o.licencia.nombre).toBe('CC0 1.0');
    expect(o.licencia.verificacion).toMatch(/share_license_status = CC0/);
    expect(o.licencia.verificacion).toMatch(/descarga habilitada/);
    expect(o.atribucion.texto).toContain('The Cleveland Museum of Art, Severance and Greta Millikin Purchase Fund, n.º 2015.12');
    expect(o.luz.visor?.entorno).toBe('estudio');
    expect(o.luz.visor?.metal).toBe(true);
  });
  it('las dos piezas tienen cámara estéreo con disparidad máxima de 2,4 % y ficha con vista y luz', () => {
    for (const id of ['aconcagua_andes_centrales', 'colgante_insecto_oro_cleveland']) {
      const o = por(id);
      expect(o.camara_blender.disparidad_max_fraccion_ancho).toBeCloseTo(0.024, 6);
      expect(o.camara_blender.lente_mm).toBe(85);
      expect(o.vista.distancia_camara).toBeGreaterThan(0);
      expect(o.luz.visor?.descripcion).toBeTruthy();
      expect(o.tarjeta.campos.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('v2: no comercial solo desde la fuente (punteros)', () => {
  const pieza = () => piezaNC('CC BY-NC-SA 4.0', {}, { sha256: undefined });
  const respuesta = (bytes: Uint8Array, init: { status?: number; largo?: string } = {}) => ({
    ok: (init.status ?? 200) < 400, status: init.status ?? 200,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? init.largo ?? null : null) },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }) as unknown as Response;

  it('baja en vivo desde la url de origen, en modo CORS, sin credenciales ni caché', async () => {
    let visto: { url: string; init?: RequestInit } | null = null;
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const f = (async (url: string, init?: RequestInit) => { visto = { url, init }; return respuesta(bytes); }) as unknown as typeof fetch;
    const buf = await cargarPuntero(pieza(), f);
    expect(new Uint8Array(buf)).toEqual(bytes);
    expect(visto!.url).toBe('https://fuente-de-prueba.example/prueba.glb');
    expect(visto!.init).toMatchObject({ mode: 'cors', credentials: 'omit', cache: 'no-store' });
  });
  it('si la fuente no permite CORS (fetch falla) la pieza no se muestra y el aviso lo dice', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(cargarPuntero(pieza(), f)).rejects.toThrow(/CORS/);
  });
  it('un error HTTP de la fuente se informa', async () => {
    const f = (async () => respuesta(new Uint8Array(1), { status: 404 })) as unknown as typeof fetch;
    await expect(cargarPuntero(pieza(), f)).rejects.toThrow(/404/);
  });
  it('respeta el tope de tamaño (declarado y real)', async () => {
    const grande = (async () => respuesta(new Uint8Array(1), { largo: String(BYTES_MAX_PUNTERO + 1) })) as unknown as typeof fetch;
    await expect(cargarPuntero(pieza(), grande)).rejects.toThrow(/tope/);
    const p = piezaNC('CC BY-NC-SA 4.0', {}, { bytes_max: 3 });
    const real = (async () => respuesta(new Uint8Array(10))) as unknown as typeof fetch;
    await expect(cargarPuntero(p, real)).rejects.toThrow(/tope/);
  });
  it('si el puntero trae sha256, el archivo cambiado se rechaza', async () => {
    const bytes = new Uint8Array([9, 8, 7]);
    const hex = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
    const f = (async () => respuesta(bytes)) as unknown as typeof fetch;
    await expect(cargarPuntero(piezaNC('CC BY-NC-SA 4.0', {}, { sha256: hex }), f)).resolves.toBeInstanceOf(ArrayBuffer);
    await expect(cargarPuntero(piezaNC('CC BY-NC-SA 4.0', {}, { sha256: '0'.repeat(64) }), f)).rejects.toThrow(/sha256/);
  });
  it('un puntero y un catálogo combinado llevan la etiqueta, y combinar no guarda ningún archivo', () => {
    const c = combinarCatalogos(libre, ncCon(pieza()), true);
    const nc = c.catalogo.objetos.at(-1)!;
    expect(nc.puntero?.url_origen).toMatch(/^https:/);
    expect(nc.copia_visor).toBeUndefined();
    expect(etiquetaUso(nc)).toBe('No comercial · CC BY-NC-SA 4.0');
  });
  it('un NC con copia propia se descarta al combinar', () => {
    const conCopia = piezaNC(); conCopia.copia_visor = structuredClone(libre.objetos[0].copia_visor);
    const c = combinarCatalogos(libre, ncCon(conCopia), true);
    expect(c.catalogo.objetos.length).toBe(libre.objetos.length);
    expect(c.descartados[0].motivo).toMatch(/copia propia/);
  });
  it('el repositorio y el build no llevan archivos no comerciales', () => {
    const vite = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    expect(vite).not.toMatch(/modelos-nc['"/]/);
    expect(vite).toMatch(/for \(const c of \['modelos'\]\)/);
    expect(existsSync(new URL('../../visor/catalogo/modelos-nc/', import.meta.url))).toBe(false);
    for (const o of ncReal.objetos) { expect(o.puntero?.url_origen).toMatch(/^https:\/\//); expect(o.copia_visor).toBeUndefined(); }
  });
});

describe('cámara calculada para piezas en vivo', () => {
  // caja de 2 × 1 × 1 con vértices en las 8 esquinas
  const caja = new Float32Array([-1,0,-.5, 1,0,-.5, -1,1,-.5, 1,1,-.5, -1,0,.5, 1,0,.5, -1,1,.5, 1,1,.5]);
  it('encuadra con el llenado pedido y respeta la disparidad máxima de 2,4 %', () => {
    const { camara, vista } = camaraDesdePuntos(caja, 20, 15, 0.7, 0.5);
    expect(camara.lente_mm).toBe(85); expect(camara.disparidad_max_fraccion_ancho).toBeCloseTo(0.024, 6);
    expect(vista.distancia_camara).toBeCloseTo(camara.distancia, 6);
    // la disparidad del punto más lejano, con la base calculada, da el máximo
    const k = 1 / (2 * (36 / 2 / 85));
    const d = camara.base * k * (1 / camara.convergencia - 1 / camara.z_lejano);
    expect(d).toBeCloseTo(0.024, 5);
    expect(camara.convergencia).toBeCloseTo(camara.z_cercano * (1 - 0.004), 8);
    expect(camara.z_lejano).toBeGreaterThan(camara.z_cercano);
    // la cámara mira hacia la pieza
    const c = camara.centro; const mira = [0, 0.5, 0];
    const v = [mira[0] - c.posicion[0], mira[1] - c.posicion[1], mira[2] - c.posicion[2]]; const n = Math.hypot(...v);
    expect(v.reduce((s, x, i) => s + (x / n) * c.adelante[i], 0)).toBeCloseTo(1, 6);
  });
  it('el mismo objeto a distinta escala da el mismo encuadre relativo', () => {
    const grande = caja.map((x) => x * 1000);
    const a = camaraDesdePuntos(caja).camara, b = camaraDesdePuntos(grande).camara;
    expect(b.distancia / a.distancia).toBeCloseTo(1000, 3);
    expect(b.base / a.base).toBeCloseTo(1000, 3);
  });
  it('sin vértices o de tamaño cero falla con un mensaje claro', () => {
    expect(() => camaraDesdePuntos(new Float32Array(0))).toThrow(/vértices/);
    expect(() => camaraDesdePuntos(new Float32Array([1, 1, 1, 1, 1, 1]))).toThrow(/tamaño cero/);
  });
  it('completarCamara deja la pieza lista para el visor', () => {
    const o = piezaNC('CC BY-NC-SA 4.0', { encuadre: { azimut: 30, llenado: 0.6 } });
    completarCamara(o, caja);
    expect(o.camara_blender.distancia).toBeGreaterThan(0);
    expect(o.vista.azimut_grados).toBe(30);
  });
});
