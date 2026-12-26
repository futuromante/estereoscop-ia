// Comprueba el índice local de búsqueda y la compuerta de licencias, sin red.
// Uso: node pruebas/lugares-busqueda.mjs
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = dirname(fileURLToPath(import.meta.url));
// Los módulos del repo son ESM pero no hay "type": "module": se importan por data URL.
function urlModulo(archivo) {
  const fuente = readFileSync(resolve(base, archivo), 'utf8');
  return 'data:text/javascript;base64,' + Buffer.from(fuente).toString('base64');
}
function importar(archivo) {
  return import(urlModulo(archivo));
}

const { buscarEnIndice } = await importar('../js/lugares/indice.js');
const { evaluarLicencia } = await importar('../js/lugares/compuerta.js');
const { leerStl } = await importar('../js/lugares/stl.js');
const indice = JSON.parse(readFileSync(resolve(base, '../datos/lugares/indice-geonames.json'), 'utf8'));

let total = 0;
let fallos = 0;
function comprobar(nombre, condicion) {
  total++;
  if (condicion) {
    console.log('OK   ' + nombre);
  } else {
    console.log('FAIL ' + nombre);
    fallos++;
  }
}
function buscar(texto, opciones) {
  return buscarEnIndice(indice, texto, opciones);
}

// --- Contrato del índice lugares-indice/2 ---
comprobar('el índice usa el esquema lugares-indice/2', indice.esquema === 'lugares-indice/2');
const camposEsperados = ['nombre', 'otros_nombres', 'pais', 'region', 'lat', 'lon', 'poblacion', 'geonameid'];
comprobar('los campos son las 8 columnas con geonameid al final',
  JSON.stringify(indice.campos) === JSON.stringify(camposEsperados));
comprobar('el índice tiene 34.280 lugares', indice.lugares.length === 34280);
comprobar('todas las filas tienen exactamente 8 columnas',
  indice.lugares.every((f) => Array.isArray(f) && f.length === 8));
const geonameids = indice.lugares.map((f) => f[7]);
comprobar('todos los geonameid son enteros positivos',
  geonameids.every((g) => Number.isInteger(g) && g > 0 && g <= Number.MAX_SAFE_INTEGER));
comprobar('los geonameid son únicos', new Set(geonameids).size === geonameids.length);

// Resultados de búsqueda con el geonameid de su fila.
function geonameidDe(nombre, pais) {
  const fila = indice.lugares.find((f) => f[0] === nombre && f[2] === pais);
  return fila ? fila[7] : null;
}
function traeSuGeonameid(texto, nombre, pais) {
  const resultados = buscar(texto);
  const esperado = geonameidDe(nombre, pais);
  const primero = resultados[0];
  return Boolean(esperado && primero && primero.nombre === nombre &&
    primero.pais === pais && primero.geonameid === esperado &&
    resultados.every((r) => Number.isInteger(r.geonameid) && r.geonameid > 0));
}
comprobar('«buenos» trae el geonameid de la fila de Buenos Aires',
  traeSuGeonameid('buenos', 'Buenos Aires', 'AR'));
comprobar('«cordoba» trae el geonameid de la fila de Córdoba',
  traeSuGeonameid('cordoba', 'Córdoba', 'AR'));
comprobar('«Londres» trae el geonameid de la fila de London',
  traeSuGeonameid('Londres', 'London', 'GB'));

// --- Rechazo de identificadores inválidos o duplicados en /2 ---
function copiaCon(mutaciones) {
  const copia = JSON.parse(JSON.stringify(indice));
  mutaciones(copia.lugares, copia);
  return copia;
}
function rechaza(nombre, indiceRoto) {
  let error = null;
  try {
    buscarEnIndice(indiceRoto, 'buenos', { limite: 1 });
  } catch (e) {
    error = e;
  }
  comprobar('rechaza ' + nombre, Boolean(error && /geonameid|columnas|nombre de búsqueda|esquema|campos/.test(error.message)));
}
rechaza('el esquema desconocido', { esquema: 'lugares-indice/3', campos: camposEsperados, lugares: [] });
rechaza('el esquema heredado «constructor»', { esquema: 'constructor', lugares: [] });
rechaza('campos que no coinciden con las columnas',
  copiaCon((_, doc) => { doc.campos = camposEsperados.slice(0, 7); }));
rechaza('una fila de 7 columnas', copiaCon((filas) => { filas[0].length = 7; }));
rechaza('una fila de 9 columnas', copiaCon((filas) => { filas[0].push(0); }));
rechaza('un geonameid negativo', copiaCon((filas) => { filas[0][7] = -1; }));
rechaza('un geonameid no entero', copiaCon((filas) => { filas[0][7] = 123.5; }));
rechaza('un geonameid como texto', copiaCon((filas) => { filas[0][7] = String(filas[0][7]); }));
rechaza('un geonameid repetido', copiaCon((filas) => { filas[1][7] = filas[0][7]; }));
rechaza('una fila sin nombre de búsqueda', copiaCon((filas) => { filas[0][0] = '   '; filas[0][1] = ''; }));

// --- Compatibilidad hacia atrás: un índice lugares-indice/1 sigue leyéndose ---
const indiceV1 = {
  esquema: 'lugares-indice/1',
  campos: ['nombre', 'otros_nombres', 'pais', 'region', 'lat', 'lon', 'poblacion'],
  lugares: indice.lugares.slice(0, 200).map((f) => f.slice(0, 7))
};
const resultadosV1 = buscarEnIndice(indiceV1, 'buenos', { limite: 8 });
comprobar('un índice /1 se lee sin geonameid y conserva las demás propiedades',
  resultadosV1.length > 0 &&
  resultadosV1.every((r) => !('geonameid' in r)) &&
  resultadosV1[0].nombre === 'Buenos Aires' && resultadosV1[0].pais === 'AR');
comprobar('un índice /1 acepta filas más largas que 7 (comportamiento previo)',
  buscarEnIndice({ esquema: 'lugares-indice/1', lugares: [indice.lugares[0]] }, 'Shanghai', { limite: 1 }).length === 1);

const buenos = buscar('buenos');
comprobar('«buenos» encuentra Buenos Aires (AR) por su nombre',
  buenos.length > 0 && buenos[0].nombre === 'Buenos Aires' && buenos[0].pais === 'AR' &&
  buenos[0].coincidencia === 'Buenos Aires');
comprobar('el resultado trae región, coordenadas y población',
  Boolean(buenos[0] && buenos[0].region &&
    Number.isFinite(buenos[0].lat) && Number.isFinite(buenos[0].lon) &&
    Number.isFinite(buenos[0].poblacion)));

const cordoba = buscar('cordoba');
comprobar('«cordoba» (sin tilde) encuentra Córdoba (AR) primero',
  cordoba.length > 0 && cordoba[0].nombre === 'Córdoba' && cordoba[0].pais === 'AR');

const londres = buscar('Londres');
comprobar('«Londres» encuentra London (GB) por un nombre alternativo',
  londres.length > 0 && londres[0].nombre === 'London' && londres[0].pais === 'GB' &&
  londres[0].coincidencia === 'Londres');

const limitados = buscar('buenos', { limite: 3 });
comprobar('el límite se respeta', limitados.length > 0 && limitados.length <= 3);
comprobar('con un carácter no hay sugerencias', buscar('b').length === 0);

const libre = evaluarLicencia({ spdx: 'CC-BY-4.0', verificada: true });
comprobar('CC-BY-4.0 verificada es libre', libre.decision === 'libre');
const sinVerificar = evaluarLicencia({ spdx: 'CC-BY-4.0', verificada: false });
comprobar('CC-BY-4.0 sin verificar queda excluida', sinVerificar.decision === 'excluido');
const noComercial = evaluarLicencia({ spdx: 'CC-BY-NC-4.0', verificada: true });
comprobar('CC-BY-NC-4.0 queda como solo fuente', noComercial.decision === 'solo_fuente');
const sinDerivadas = evaluarLicencia({ spdx: 'CC-BY-ND-4.0', verificada: true });
comprobar('CC-BY-ND-4.0 queda excluida', sinDerivadas.decision === 'excluido');

const nasa = evaluarLicencia({
  spdx: 'LicenseRef-NASA-sin-copyright', verificada: true, url: 'https://github.com/nasa/NASA-3D-Resources#readme'
});
comprobar('NASA sin copyright con url es libre', nasa.decision === 'libre' &&
  nasa.etiqueta === 'lugares.estado.nasa_sin_copyright');
const nasaSinUrl = evaluarLicencia({ spdx: 'LicenseRef-NASA-sin-copyright', verificada: true });
comprobar('NASA sin url queda excluida (fail closed)', nasaSinUrl.decision === 'excluido');
const porModelo = evaluarLicencia({ spdx: 'LicenseRef-por-modelo', verificada: true });
comprobar('LicenseRef-por-modelo queda como solo fuente', porModelo.decision === 'solo_fuente' &&
  porModelo.etiqueta === 'lugares.estado.por_modelo');

// three.js mínimo: alcanza con lo que usa el lector de STL.
class BufferGeometryStub {
  constructor() { this.attributes = {}; }
  setAttribute(nombre, atributo) { this.attributes[nombre] = atributo; }
  computeVertexNormals() { this.normales = true; }
  center() { this.centrado = true; }
}
class Float32BufferAttributeStub {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; }
}
const THREE = { BufferGeometry: BufferGeometryStub, Float32BufferAttribute: Float32BufferAttributeStub };

// STL binario de un triángulo armado en memoria: 80 de cabecera, uint32 de conteo y 50 por triángulo.
const binario = new ArrayBuffer(84 + 50);
const vista = new DataView(binario);
vista.setUint32(80, 1, true);
const vertices = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
vertices.forEach((vertice, i) => vertice.forEach((n, j) => vista.setFloat32(96 + i * 12 + j * 4, n, true)));
const geometria = leerStl(binario, THREE);
const posiciones = geometria.attributes.position;
comprobar('leerStl binario devuelve 3 vértices (9 componentes)',
  Boolean(posiciones) && posiciones.itemSize === 3 && posiciones.array.length === 9);
comprobar('leerStl consume los vértices, calcula normales y centra',
  geometria.normales === true && geometria.centrado === true &&
  Array.from(posiciones.array).every((n, i) => n === vertices[Math.floor(i / 3)][i % 3]));

const ascii = new TextEncoder().encode(
  'solid ejemplo\nfacet normal 0 0 0\nouter loop\n' +
  vertices.map((v) => 'vertex ' + v.join(' ')).join('\n') +
  '\nendloop\nendfacet\nendsolid ejemplo\n'
).buffer;
const geometriaAscii = leerStl(ascii, THREE);
comprobar('leerStl detecta ASCII y devuelve los 3 vértices',
  geometriaAscii.attributes.position.array.length === 9);

// Cola compartida entre Nominatim y Photon, con fetch y sessionStorage simulados.
// El módulo trae un import relativo: se rescribe a la data URL de compuerta.js.
const fuentesCodigo = readFileSync(resolve(base, '../js/lugares/fuentes.js'), 'utf8')
  .replace("'./compuerta.js'", JSON.stringify(urlModulo('../js/lugares/compuerta.js')));
const { buscarNominatim, buscarPhoton } = await import(
  'data:text/javascript;base64,' + Buffer.from(fuentesCodigo).toString('base64'));

const almacen = new Map();
const sessionOriginal = globalThis.sessionStorage;
const fetchOriginal = globalThis.fetch;
globalThis.sessionStorage = {
  getItem: (clave) => (almacen.has(clave) ? almacen.get(clave) : null),
  setItem: (clave, valor) => almacen.set(clave, String(valor))
};
const pedidos = [];
globalThis.fetch = async (url) => {
  pedidos.push({ url: String(url), momento: Date.now() });
  if (String(url).includes('nominatim.test')) {
    return {
      ok: true,
      json: async () => [{ display_name: 'Buenos Aires, Argentina', lat: '-34.6',
        lon: '-58.4', category: 'city', type: 'city' }]
    };
  }
  return {
    ok: true,
    json: async () => ({ features: [{
      properties: { name: 'Córdoba', city: 'Córdoba', osm_value: 'city' },
      geometry: { coordinates: [-64.2, -31.4] }
    }] })
  };
};

try {
  const fuenteNom = { url: 'https://nominatim.test/search', limite: { resultados: 5, pedidos_por_segundo: 1 } };
  const fuentePhoton = { url: 'https://photon.test/search', limite: { resultados: 5, pedidos_por_segundo: 1 } };
  const [nominatim, photon] = await Promise.all([
    buscarNominatim(fuenteNom, 'Buenos Aires'),
    buscarPhoton(fuentePhoton, 'Cordoba')
  ]);
  comprobar('Nominatim y Photon devuelven resultados con el fetch simulado',
    nominatim.length === 1 && photon.length === 1);
  comprobar('Photon toma el tipo de osm_value o type, no de osm_type',
    photon[0].tipo === 'Córdoba/city');
  comprobar('los dos pedidos pasan por la cola compartida',
    pedidos.length === 2 && pedidos[0].url.includes('nominatim.test') &&
    pedidos[1].url.includes('photon.test'));
  comprobar('Photon arranca al menos 1000 ms después de Nominatim',
    pedidos.length === 2 && pedidos[1].momento - pedidos[0].momento >= 1000);

  const cantidadAntes = pedidos.length;
  const repetido = await buscarNominatim(fuenteNom, 'Buenos Aires');
  comprobar('repetir la misma consulta sale de la caché sin llamar a fetch',
    repetido.length === 1 && pedidos.length === cantidadAntes);
} finally {
  globalThis.fetch = fetchOriginal;
  globalThis.sessionStorage = sessionOriginal;
}

if (fallos) {
  console.log('FAIL ' + fallos + ' de ' + total + ' pruebas');
  process.exitCode = 1;
} else {
  console.log('OK ' + total + ' pruebas');
}
