// Índice local de lugares: una sola carga y búsqueda rápida sobre claves normalizadas.
// Acepta los esquemas lugares-indice/1 (7 columnas) y /2 (agrega geonameid).
// Los datos ya vienen ordenados por población descendente; ese orden se conserva.

// Esquemas soportados: /1 con 7 columnas y /2 que agrega geonameid como 8.ª columna.
const ESQUEMAS = {
  'lugares-indice/1': ['nombre', 'otros_nombres', 'pais', 'region', 'lat', 'lon', 'poblacion'],
  'lugares-indice/2': ['nombre', 'otros_nombres', 'pais', 'region', 'lat', 'lon', 'poblacion', 'geonameid']
};
const cache = new Map();
const preparados = new WeakMap();

function normalizar(texto) {
  return String(texto == null ? '' : texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Prepara las claves una sola vez: 34.000 filas no se normalizan en cada pulsación.
function preparar(datos) {
  // Solo claves propias: 'constructor' u otras heredadas de Object no son esquemas.
  const campos = datos && Object.hasOwn(ESQUEMAS, datos.esquema) ? ESQUEMAS[datos.esquema] : undefined;
  if (!datos || !campos || !Array.isArray(datos.lugares)) {
    throw new Error('El índice local no tiene el esquema esperado.');
  }
  if (Array.isArray(datos.campos) && datos.campos.join('|') !== campos.join('|')) {
    throw new Error('Los campos del índice local no son los esperados.');
  }

  // En /2 el contrato es estricto: exactamente las columnas declaradas y un
  // geonameid válido y único en cada fila. No se descartan filas en silencio.
  const estricto = datos.esquema === 'lugares-indice/2';
  const vistosGeonameid = new Set();

  const filas = [];
  const nombres = [];
  const claves = [];
  const prefijos = new Map();

  for (const fila of datos.lugares) {
    if (!Array.isArray(fila) || fila.length < campos.length || (estricto && fila.length !== campos.length)) {
      if (estricto) {
        throw new Error('Una fila del índice no tiene las ' + campos.length + ' columnas del esquema ' + datos.esquema + '.');
      }
      continue;
    }
    const [nombre, otros, pais, region, lat, lon, poblacion] = fila;
    let geonameid;
    if (estricto) {
      geonameid = fila[7];
      if (!Number.isInteger(geonameid) || geonameid <= 0 || geonameid > Number.MAX_SAFE_INTEGER) {
        throw new Error('geonameid inválido en la fila ' + filas.length + ' del índice: ' + String(geonameid));
      }
      if (vistosGeonameid.has(geonameid)) {
        throw new Error('geonameid duplicado en el índice: ' + geonameid);
      }
      vistosGeonameid.add(geonameid);
    }
    const listaNombres = [String(nombre == null ? '' : nombre)];
    for (const otro of String(otros == null ? '' : otros).split('|')) {
      const alternativo = otro.trim();
      if (alternativo && alternativo !== listaNombres[0]) listaNombres.push(alternativo);
    }
    const listaClaves = listaNombres.map(normalizar).filter(Boolean);
    if (!listaClaves.length) {
      if (estricto) {
        throw new Error('Una fila del índice ' + datos.esquema + ' no tiene nombre de búsqueda (fila ' + filas.length + ').');
      }
      continue;
    }

    const i = filas.length;
    const registro = {
      nombre: listaNombres[0],
      region: String(region == null ? '' : region),
      pais: String(pais == null ? '' : pais),
      lat: Number(lat),
      lon: Number(lon),
      poblacion: Number(poblacion) || 0
    };
    if (estricto) registro.geonameid = geonameid;
    filas.push(registro);
    nombres.push(listaNombres);
    claves.push(listaClaves);

    // Con dos caracteres ya podemos descartar casi todo el índice antes de mirar cada fila.
    const vistos = new Set();
    for (const clave of listaClaves) {
      for (const palabra of clave.split(' ')) {
        if (palabra.length < 2) continue;
        const prefijo = palabra.slice(0, 2);
        if (vistos.has(prefijo)) continue;
        vistos.add(prefijo);
        let lista = prefijos.get(prefijo);
        if (!lista) { lista = []; prefijos.set(prefijo, lista); }
        lista.push(i);
      }
    }
  }

  return {
    esquema: datos.esquema,
    conGeonameid: estricto,
    filas, nombres, claves, prefijos,
    todos: filas.map((_, i) => i)
  };
}

// Acepta tanto el índice ya preparado como el JSON leído directamente.
function obtener(datos) {
  if (datos && Array.isArray(datos.filas) && datos.claves && datos.nombres) return datos;
  if (datos && typeof datos === 'object') {
    if (!preparados.has(datos)) preparados.set(datos, preparar(datos));
    return preparados.get(datos);
  }
  return preparar(datos);
}

/** Carga y prepara el índice una sola vez, incluso si varios pedidos llegan juntos. */
export function cargarIndice(url) {
  const clave = String(url);
  if (!cache.has(clave)) {
    const tarea = fetch(clave)
      .then((resp) => {
        if (!resp.ok) throw new Error('No se pudo cargar ' + clave);
        return resp.json();
      })
      .then(preparar)
      .catch((err) => {
        cache.delete(clave);
        throw err;
      });
    cache.set(clave, tarea);
  }
  return cache.get(clave);
}

/**
 * Primero los nombres que empiezan con el texto; después los que lo traen
 * como palabra que empieza ahí. Dentro de cada grupo, por población.
 * Con un índice lugares-indice/2 cada resultado incluye además `geonameid`,
 * el identificador de GeoNames de la fila; con /1 no está la propiedad.
 * @returns {Array<{nombre:string, region:string, pais:string, lat:number, lon:number, poblacion:number, geonameid?:number, coincidencia:string}>}
 */
export function buscarEnIndice(indice, texto, { limite = 8 } = {}) {
  const q = normalizar(texto);
  if (q.length < 2) return [];
  const preparado = obtener(indice);
  const cantidad = Number(limite);
  const tope = Number.isFinite(cantidad) ? Math.max(0, Math.floor(cantidad)) : 8;
  if (!tope) return [];

  // Las búsquedas cuyo primer término tiene una sola letra no tienen prefijo indexado.
  const primera = q.split(' ')[0];
  const candidatos = primera.length < 2 ? preparado.todos
    : (preparado.prefijos.get(primera.slice(0, 2)) || preparado.todos);
  const empiezan = [];
  const contienen = [];

  for (const i of candidatos) {
    const nombresFila = preparado.nombres[i];
    const clavesFila = preparado.claves[i];
    let coincidencia = '';
    let esInicio = false;

    for (let j = 0; j < clavesFila.length; j++) {
      if (clavesFila[j].startsWith(q)) {
        coincidencia = nombresFila[j];
        esInicio = true;
        break;
      }
    }
    if (!coincidencia) {
      for (let j = 0; j < clavesFila.length && !coincidencia; j++) {
        const clave = clavesFila[j];
        let pos = clave.indexOf(q);
        while (pos >= 0) {
          if (pos > 0 && clave[pos - 1] === ' ') {
            coincidencia = nombresFila[j];
            break;
          }
          pos = clave.indexOf(q, pos + 1);
        }
      }
    }
    if (!coincidencia) continue;

    const fila = preparado.filas[i];
    const resultado = {
      nombre: fila.nombre,
      region: fila.region,
      pais: fila.pais,
      lat: fila.lat,
      lon: fila.lon,
      poblacion: fila.poblacion
    };
    if (preparado.conGeonameid) resultado.geonameid = fila.geonameid;
    resultado.coincidencia = coincidencia;
    // No se corta antes: pueden aparecer más coincidencias iniciales más abajo
    // y desplazar a las que solo contienen el texto.
    (esInicio ? empiezan : contienen).push(resultado);
  }

  return empiezan.concat(contienen).slice(0, tope);
}
