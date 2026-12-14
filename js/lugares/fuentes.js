// Registro de fuentes, catálogo externo y herramientas de búsqueda/entrada.
// Este módulo no toca el DOM al cargarse: solo al llamar a sus funciones.

import { evaluarLicencia } from './compuerta.js';

const REGISTRO = 'datos/lugares/fuentes.json';
const CATALOGO = 'datos/catalogo-externo.json';
const CLAVE_NOMINATIM = 'lugares-nominatim:';
const CLAVE_PHOTON = 'lugares-photon:';
let registroPromise = null;
let catalogoPromise = null;
let ultimoPedido = 0;
let colaPedidos = Promise.resolve();

async function json(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('No se pudo cargar ' + url);
  return resp.json();
}

/** Registro de fuentes, con el veredicto de licencia ya calculado. Cacheado. */
export function cargarRegistro() {
  if (!registroPromise) {
    registroPromise = json(REGISTRO).then((datos) => {
      for (const fuente of datos.fuentes || []) {
        fuente.veredicto = evaluarLicencia(fuente.licencia, { atribucion: fuente.atribucion });
      }
      return datos;
    }).catch((err) => {
      registroPromise = null;
      throw err;
    });
  }
  return registroPromise;
}

/** Catálogo externo; las entradas con licencia propia llevan su veredicto. Cacheado. */
export function cargarCatalogoExterno() {
  if (!catalogoPromise) {
    catalogoPromise = json(CATALOGO).then((datos) => {
      for (const entrada of datos.entradas || []) {
        if (entrada.licencia) {
          entrada.veredicto = evaluarLicencia(entrada.licencia, { atribucion: entrada.atribucion });
        }
      }
      return datos;
    }).catch((err) => {
      catalogoPromise = null;
      throw err;
    });
  }
  return catalogoPromise;
}

/** Solo se pueden bajar datos de fuentes activas y declaradas libres. */
export function usable(fuente) {
  return Boolean(fuente && fuente.activo === true && fuente.veredicto &&
    fuente.veredicto.decision === 'libre');
}

/** Centro con latitud recortada para teselas y longitud envuelta [-180, 180]. */
export function centroTeselas(lat, lon) {
  return {
    lat: Math.max(-85, Math.min(85, Number(lat) || 0)),
    lon: ((Number(lon) || 0) + 540) % 360 - 180
  };
}

function xMercator(lon, z) {
  return (lon + 180) / 360 * 2 ** z;
}

function yMercator(lat, z) {
  const φ = lat * Math.PI / 180;
  return (1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2 * 2 ** z;
}

function cantidadTeselas(bbox, z) {
  const [oeste, sur, este, norte] = bbox;
  const columnas = Math.floor(xMercator(este, z)) - Math.floor(xMercator(oeste, z)) + 1;
  const filas = Math.floor(yMercator(sur, z)) - Math.floor(yMercator(norte, z)) + 1;
  return Math.max(0, columnas) * Math.max(0, filas);
}

function elegirZoom(bbox, fuente) {
  const min = Math.max(1, Number(fuente.zoom && fuente.zoom.min) || 1);
  const max = Math.max(min, Math.min(14, Number(fuente.zoom && fuente.zoom.max) || 14));
  let elegido = min;
  for (let z = min; z <= max; z++) {
    if (cantidadTeselas(bbox, z) <= 36) elegido = z;
  }
  return elegido;
}

/**
 * Ficha lugar3d/2 transitoria para un rectángulo centrado en lat/lon.
 * Se abre con el mismo flujo que cualquier ficha del catálogo.
 */
export function fichaTerrarium(fuente, { lat, lon, ladoKm, titulo } = {}) {
  const { lat: latitud, lon: longitud } = centroTeselas(lat, lon);
  const lado = Number(ladoKm) > 0 ? Number(ladoKm) : 10;
  const dLat = lado / 111.32;
  const dLon = dLat / Math.cos(latitud * Math.PI / 180);
  const bbox = [
    Math.max(-180, Math.min(180, longitud - dLon / 2)), latitud - dLat / 2,
    Math.max(-180, Math.min(180, longitud + dLon / 2)), latitud + dLat / 2
  ];
  const z = elegirZoom(bbox, fuente);
  const nombre = titulo && typeof titulo === 'object' ? titulo
    : { es: String(titulo || 'Lugar en la Tierra'), en: String(titulo || 'Place on Earth') };

  return {
    esquema: 'lugar3d/2',
    id: 'vivo-' + latitud.toFixed(4) + '_' + longitud.toFixed(4) + '_' + lado,
    familia: 'tierra',
    cuerpo: fuente && fuente.cuerpos && fuente.cuerpos.includes('Marte') ? 'Marte' : 'Tierra',
    kind: 'heightfield',
    titulo: nombre,
    resumen: {
      es: 'Relieve obtenido al vuelo de teselas públicas de elevación.',
      en: 'Terrain built on the fly from public elevation tiles.'
    },
    bbox,
    centro_lonlat: [longitud, latitud],
    crs: { origen: 'EPSG:3857 (teselas web)', visor: 'plano métrico local' },
    fuente_dem: { id: fuente && fuente.id },
    datos: {
      tipo: 'terrarium-teselas',
      url: fuente && fuente.url,
      z,
      grilla_max: typeof window !== 'undefined' && window.innerWidth < 700 ? 256 : 512,
      cabecera_fuentes: fuente && fuente.cabecera_fuentes
    },
    exageracion: { inicial: null, min: 1, max: 40, paso: 0.5 },
    atribucion: ((fuente && fuente.atribucion) || []).slice(),
    licencia: { ficha: 'CC BY-SA 4.0', codigo: 'MIT' },
    rampa: 'hipsometrica'
  };
}

function cacheLeer(clave) {
  try {
    const bruto = sessionStorage.getItem(clave);
    if (!bruto) return null;
    const datos = JSON.parse(bruto);
    return Array.isArray(datos) ? datos : null;
  } catch (_) {
    return null;
  }
}

function cacheEscribir(clave, resultados) {
  try {
    sessionStorage.setItem(clave, JSON.stringify(resultados));
  } catch (_) {
    // Sin almacenamiento de sesión: el pedido sigue funcionando.
  }
}

function esperar(ms, senal) {
  return new Promise((resolver, rechazar) => {
    if (senal && senal.aborted) return rechazar(new Error('La búsqueda fue cancelada.'));
    const cancelar = () => {
      clearTimeout(id);
      rechazar(new Error('La búsqueda fue cancelada.'));
    };
    const id = setTimeout(() => {
      if (senal) senal.removeEventListener('abort', cancelar);
      resolver();
    }, ms);
    if (senal) senal.addEventListener('abort', cancelar, { once: true });
  });
}

// Tope del sitio: nunca más de un pedido por segundo entre Nominatim y Photon,
// aunque el registro diga otra cosa. Los pedidos se encolan juntos.
function enCola(fuente, senal, hacer) {
  const pedido = colaPedidos.then(async () => {
    if (senal && senal.aborted) throw new Error('La búsqueda fue cancelada.');
    const porSegundo = Math.min(1, Math.max(0.1, Number(fuente && fuente.limite &&
      fuente.limite.pedidos_por_segundo) || 1));
    const falta = 1000 / porSegundo - (Date.now() - ultimoPedido);
    if (falta > 0) await esperar(falta, senal);
    ultimoPedido = Date.now();
    return hacer();
  });
  colaPedidos = pedido.catch(() => {});
  return pedido;
}

/**
 * Búsqueda en Nominatim. Solo se llama al enviar el formulario.
 * Un pedido por segundo para todo el sitio, con caché en sessionStorage.
 */
export async function buscarNominatim(fuente, consulta, { idioma = 'es', senal } = {}) {
  const q = String(consulta == null ? '' : consulta).trim();
  if (!q) return [];
  const normal = q.toLowerCase().replace(/\s+/g, ' ');
  const clave = CLAVE_NOMINATIM + idioma + ':' + normal;
  const guardado = cacheLeer(clave);
  if (guardado) return guardado;
  if (senal && senal.aborted) throw new Error('La búsqueda fue cancelada.');

  return enCola(fuente, senal, async () => {
    const params = new URLSearchParams({
      q,
      format: 'jsonv2',
      limit: String((fuente && fuente.limite && fuente.limite.resultados) || 5),
      'accept-language': idioma
    });
    let resp;
    try {
      resp = await fetch(fuente.url + '?' + params.toString(), senal ? { signal: senal } : undefined);
    } catch (_) {
      if (senal && senal.aborted) throw new Error('La búsqueda fue cancelada.');
      throw new Error('No se pudo completar la búsqueda. Intentá de nuevo más tarde.');
    }
    if (!resp.ok) throw new Error('No se pudo completar la búsqueda. Intentá de nuevo más tarde.');
    let datos;
    try {
      datos = await resp.json();
    } catch (_) {
      throw new Error('La respuesta de la búsqueda no se pudo leer.');
    }
    const resultados = (Array.isArray(datos) ? datos : []).map((d) => {
      const partes = [d.category, d.type].map((v) => String(v == null ? '' : v).trim()).filter(Boolean);
      return {
        nombre: String(d.display_name || ''),
        lat: Number(d.lat),
        lon: Number(d.lon),
        tipo: partes.join('/')
      };
    }).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
    cacheEscribir(clave, resultados);
    return resultados;
  });
}

/**
 * Búsqueda de respaldo en Photon (GeoJSON de OpenStreetMap). Solo al enviar.
 * Comparte la cola y el tope de un pedido por segundo con Nominatim.
 */
export async function buscarPhoton(fuente, consulta, { idioma = 'es', senal } = {}) {
  const q = String(consulta == null ? '' : consulta).trim();
  if (!q) return [];
  const normal = q.toLowerCase().replace(/\s+/g, ' ');
  const clave = CLAVE_PHOTON + idioma + ':' + normal;
  const guardado = cacheLeer(clave);
  if (guardado) return guardado;
  if (senal && senal.aborted) throw new Error('La búsqueda fue cancelada.');

  return enCola(fuente, senal, async () => {
    const params = new URLSearchParams({
      q,
      limit: String((fuente && fuente.limite && fuente.limite.resultados) || 5),
      lang: (fuente && fuente.idiomas && fuente.idiomas[idioma]) || 'default'
    });
    let resp;
    try {
      resp = await fetch(fuente.url + '?' + params.toString(), senal ? { signal: senal } : undefined);
    } catch (_) {
      if (senal && senal.aborted) throw new Error('La búsqueda fue cancelada.');
      throw new Error('No se pudo completar la búsqueda. Intentá de nuevo más tarde.');
    }
    if (!resp.ok) throw new Error('No se pudo completar la búsqueda. Intentá de nuevo más tarde.');
    let datos;
    try {
      datos = await resp.json();
    } catch (_) {
      throw new Error('La respuesta de la búsqueda no se pudo leer.');
    }
    const resultados = ((datos && Array.isArray(datos.features)) ? datos.features : []).map((f) => {
      const p = f && f.properties ? f.properties : {};
      const coordenadas = f && f.geometry && Array.isArray(f.geometry.coordinates)
        ? f.geometry.coordinates : [];
      const partes = [p.name, p.city, p.state, p.country]
        .map((v) => String(v == null ? '' : v).trim()).filter(Boolean);
      return {
        nombre: partes[0] || '',
        lat: Number(coordenadas[1]),
        lon: Number(coordenadas[0]),
        tipo: [...new Set(partes.slice(1))].concat([p.osm_value || p.type].filter(Boolean)).join('/')
      };
    }).filter((r) => r.nombre && Number.isFinite(r.lat) && Number.isFinite(r.lon));
    cacheEscribir(clave, resultados);
    return resultados;
  });
}

const HEMISFERIOS = { N: 1, S: -1, E: 1, W: -1, O: -1 };

function numero(texto) {
  let s = String(texto).replace(/\s+/g, '').replace(/[^\d.,+-]/g, '');
  const punto = s.lastIndexOf('.');
  const coma = s.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) {
    s = punto > coma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (coma >= 0) {
    s = s.replace(',', '.');
  }
  return Number(s);
}

function hemisferio(letra) {
  if (!letra) return null;
  const c = String(letra).trim()[0].toUpperCase();
  return Object.prototype.hasOwnProperty.call(HEMISFERIOS, c) ? HEMISFERIOS[c] : null;
}

/**
 * Acepta «-27.6087, -61.6848», «27,6087 S, 61,6848 O» y
 * «27.6087° S · 61.6848° W» (grado opcional; separador ·, ; o coma).
 * Rechaza letras fuera de su eje, dos letras del mismo eje y signos opuestos.
 */
export function parsearCoordenadas(texto) {
  if (typeof texto !== 'string') return null;
  const limpio = texto.trim().replace(/[−–—]/g, '-');
  const patron = /^([+-]?\d+(?:[.,]\d+)?)\s*°?\s*([NSEOWnseow])?\s*[·,;\s]+\s*([+-]?\d+(?:[.,]\d+)?)\s*°?\s*([NSEOWnseow])?$/;
  const m = patron.exec(limpio);
  if (!m) return null;

  let primero = numero(m[1]);
  let segundo = numero(m[3]);
  let signo1 = /^[+-]/.test(m[1]) ? Math.sign(primero) : 0;
  let signo2 = /^[+-]/.test(m[3]) ? Math.sign(segundo) : 0;
  let c1 = m[2] ? m[2].toUpperCase() : null;
  let c2 = m[4] ? m[4].toUpperCase() : null;
  if (c1 && 'EOW'.includes(c1) && c2 && 'NS'.includes(c2)) {
    // Longitud primero: se intercambian los ejes junto con sus signos.
    [primero, segundo] = [segundo, primero];
    [signo1, signo2] = [signo2, signo1];
    [c1, c2] = [c2, c1];
  }

  // N/S solo puede acompañar a la latitud; E/O/W, a la longitud.
  if ((c1 && !'NS'.includes(c1)) || (c2 && !'EOW'.includes(c2))) return null;
  // Un signo explícito no puede contradecir el hemisferio indicado.
  if (signo1 && c1 && Math.sign(HEMISFERIOS[c1]) !== signo1) return null;
  if (signo2 && c2 && Math.sign(HEMISFERIOS[c2]) !== signo2) return null;

  const h1 = hemisferio(c1);
  const h2 = hemisferio(c2);
  const lat = h1 === null ? primero : Math.abs(primero) * h1;
  const lon = h2 === null ? segundo : Math.abs(segundo) * h2;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/** «27,6087° S · 61,6848° O» / «27.6087° S · 61.6848° W». */
export function formatoCoordenadas(lat, lon, idioma = 'es') {
  const decimal = (n) => Math.abs(Number(n) || 0).toFixed(4)
    .replace('.', idioma === 'en' ? '.' : ',');
  const ingles = idioma === 'en';
  const norte = Number(lat) < 0 ? 'S' : 'N';
  const este = Number(lon) < 0 ? (ingles ? 'W' : 'O') : 'E';
  return decimal(lat) + '° ' + norte + ' · ' + decimal(lon) + '° ' + este;
}
