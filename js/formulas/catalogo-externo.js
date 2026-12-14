// Catálogo de fórmulas: búsqueda local sobre el índice precalculado de Wikidata,
// formato de datos históricos, enlaces permitidos y consulta viva de apoyo.
// Las funciones puras no tocan el DOM; la red se usa solo en las funciones cargar*.

import { evaluarFuente, admitido, permiteEnlace } from './compuerta.js';

const WIKIDATA = 'https://www.wikidata.org/wiki/';
const TIPOS_HISTORIA = ['descubridor', 'fecha', 'nombrado_en_honor_de', 'descrito_en'];
const MESES = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

function localizado(valor, idioma) {
  if (!valor || typeof valor !== 'object') return '';
  return valor[idioma] || valor.es || valor.en || '';
}

function plantilla(texto, datos) {
  return String(texto == null ? '' : texto).replace(/\{([^}]+)\}/g, (_, clave) => (
    Object.prototype.hasOwnProperty.call(datos, clave) ? String(datos[clave]) : ''
  ));
}

/** Minúsculas, sin diacríticos ni signos, con espacios colapsados. */
export function normalizar(texto) {
  return String(texto == null ? '' : texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palabrasDe(campos) {
  const salida = [];
  for (const campo of campos) {
    for (const palabra of campo.split(' ')) if (palabra) salida.push(palabra);
  }
  return [...new Set(salida)].sort();
}

function cantidadHistoria(entrada) {
  const historia = (entrada && entrada.historia) || {};
  let total = 0;
  for (const tipo of TIPOS_HISTORIA) {
    if (Array.isArray(historia[tipo])) total += historia[tipo].length;
  }
  return total;
}

// Búsqueda binaria del primer término ≥ prefijo: evita recorrer todas las
// palabras de cada entrada en cada consulta.
function tienePrefijo(ordenadas, prefijo) {
  let bajo = 0;
  let alto = ordenadas.length;
  while (bajo < alto) {
    const medio = (bajo + alto) >> 1;
    if (ordenadas[medio] < prefijo) bajo = medio + 1;
    else alto = medio;
  }
  return bajo < ordenadas.length && ordenadas[bajo].startsWith(prefijo);
}

/** Precalcula una sola vez los textos de búsqueda de las 6590 entradas. */
export function crearBuscador(indice) {
  const entradas = (indice && Array.isArray(indice.entradas)) ? indice.entradas : [];
  const registros = entradas.map((entrada) => {
    const nombre = (entrada && entrada.nombre) || {};
    const alias = (entrada && entrada.alias) || {};
    const campos = [
      nombre.es, nombre.en,
      ...(Array.isArray(alias.es) ? alias.es : []),
      ...(Array.isArray(alias.en) ? alias.en : []),
      entrada.id
    ].map(normalizar).filter(Boolean);
    const nombres = [normalizar(nombre.es), normalizar(nombre.en)].filter(Boolean);
    const historia = cantidadHistoria(entrada);
    return {
      entrada,
      campos,
      texto: campos.join(' '),
      palabras: palabrasDe(campos),
      nombres,
      palabrasNombre: palabrasDe(nombres),
      nombreCorto: nombres.length ? Math.min(...nombres.map((n) => n.length)) : 999,
      id: normalizar(entrada.id),
      clases: Array.isArray(entrada.clases) ? entrada.clases : [],
      historia
    };
  });

  function buscar(consulta, opciones = {}) {
    const limite = Number.isFinite(opciones.limite) ? opciones.limite : 30;
    const clase = opciones.clase || '';
    const candidatos = clase ? registros.filter((r) => r.clases.includes(clase)) : registros;
    const q = normalizar(consulta);

    if (!q) {
      const ordenados = candidatos
        .filter((r) => r.historia > 0)
        .sort((a, b) => b.historia - a.historia || a.entrada.id.localeCompare(b.entrada.id));
      return { total: ordenados.length, resultados: ordenados.slice(0, limite).map((r) => r.entrada) };
    }

    const palabras = q.split(' ');
    const puntuados = [];
    for (const r of candidatos) {
      // Toda palabra de la consulta debe aparecer como prefijo o subcadena.
      if (!palabras.every((p) => r.texto.includes(p))) continue;

      let nivel;
      if (r.id === q) nivel = 6;
      else if (r.nombres.includes(q)) nivel = 5;
      else if (r.nombres.some((n) => n.startsWith(q))) nivel = 4;
      else if (palabras.every((p) => tienePrefijo(r.palabrasNombre, p))) nivel = 3;
      else if (palabras.every((p) => tienePrefijo(r.palabras, p))) nivel = 2;
      else nivel = 1;

      let coincidencias = 0;
      for (const campo of r.campos) {
        if (palabras.every((p) => campo.includes(p))) coincidencias++;
      }
      const puntos = nivel * 1e6 + coincidencias * 1000 + Math.min(r.historia, 99) * 10 - Math.min(r.nombreCorto, 199);
      puntuados.push({ registro: r, puntos });
    }
    puntuados.sort((a, b) => b.puntos - a.puntos || a.registro.entrada.id.localeCompare(b.registro.entrada.id));
    return { total: puntuados.length, resultados: puntuados.slice(0, limite).map((x) => x.registro.entrada) };
  }

  return { buscar };
}

function romano(numero) {
  const pares = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let resto = numero;
  let salida = '';
  for (const [valor, letras] of pares) {
    while (resto >= valor) { salida += letras; resto -= valor; }
  }
  return salida;
}

function ordinal(numero) {
  const ultimos = numero % 100;
  if (ultimos >= 11 && ultimos <= 13) return numero + 'th';
  if (numero % 10 === 1) return numero + 'st';
  if (numero % 10 === 2) return numero + 'nd';
  if (numero % 10 === 3) return numero + 'rd';
  return numero + 'th';
}

/** Fecha de Wikidata según su precisión (11 día, 10 mes, 9 año, 8 década, 7 siglo). */
export function formatoFecha(dato, idioma = 'es') {
  const valor = (dato && typeof dato === 'object') ? dato : {};
  const coincidencia = String(valor.tiempo || '').match(/^([+-]?)(\d+)/);
  if (!coincidencia) return '';
  const negativo = coincidencia[1] === '-';
  const anio = Number(coincidencia[2]) * (negativo ? -1 : 1);
  const absoluto = Math.abs(anio);
  const sufijo = negativo ? (idioma === 'en' ? ' BC' : ' a. C.') : '';
  const precision = Number(valor.precision);
  const en = idioma === 'en';
  const meses = en ? MESES.en : MESES.es;

  if (precision >= 11) {
    const partes = String(valor.tiempo || '').match(/^[+-]?\d+-(\d{2})-(\d{2})/);
    const mes = partes ? Math.min(Math.max(Number(partes[1]), 1), 12) - 1 : 0;
    const dia = partes ? Math.min(Math.max(Number(partes[2]), 1), 31) : 1;
    return en
      ? meses[mes] + ' ' + dia + ', ' + absoluto + sufijo
      : dia + ' de ' + meses[mes] + ' de ' + absoluto + sufijo;
  }
  if (precision === 10) {
    const partes = String(valor.tiempo || '').match(/^[+-]?\d+-(\d{2})/);
    const mes = partes ? Math.min(Math.max(Number(partes[1]), 1), 12) - 1 : 0;
    return en ? meses[mes] + ' ' + absoluto + sufijo : meses[mes] + ' de ' + absoluto + sufijo;
  }
  if (precision === 9) return absoluto + sufijo;
  if (precision === 8) {
    const decada = Math.floor(absoluto / 10) * 10;
    return en ? decada + 's' + sufijo : 'década de ' + decada + sufijo;
  }
  if (precision === 7) {
    const siglo = Math.max(1, Math.floor((absoluto - 1) / 100) + 1);
    return en ? ordinal(siglo) + ' century' + sufijo : 'siglo ' + romano(siglo) + sufijo;
  }
  return absoluto + sufijo;
}

/** Datos históricos de una entrada, con etiquetas del índice y enlaces a Wikidata. */
export function historiaDeEntrada(entrada, indice, idioma = 'es') {
  const historia = (entrada && entrada.historia) || {};
  const etiquetas = (indice && indice.etiquetas) || {};
  const salida = [];
  for (const tipo of TIPOS_HISTORIA) {
    const elementos = historia[tipo];
    if (!Array.isArray(elementos) || !elementos.length) continue;
    const valores = [];
    for (const elemento of elementos) {
      if (tipo === 'fecha') {
        const texto = formatoFecha(elemento, idioma);
        if (texto) valores.push({ texto });
      } else {
        const qid = String(elemento || '');
        const etiqueta = etiquetas[qid] || {};
        valores.push({
          texto: etiqueta[idioma] || etiqueta.es || etiqueta.en || qid,
          url: WIKIDATA + encodeURIComponent(String(qid))
        });
      }
    }
    if (valores.length) salida.push({ tipo, valores });
  }
  return salida;
}

export function decisionDe(fuente) {
  const veredicto = fuente && fuente.veredicto;
  if (veredicto && typeof veredicto === 'object' && veredicto.decision) return veredicto.decision;
  // Un veredicto en texto es una declaración sin evaluar: la compuerta decide
  // con la licencia verificada (puede ser más estricta que lo declarado).
  return evaluarFuente(fuente).decision;
}

/** Enlaces a otras enciclopedias, solo de fuentes admitidas por la compuerta. */
export function enlacesDeEntrada(entrada, fuentesEvaluadas, idioma = 'es') {
  const fuentes = Array.isArray(fuentesEvaluadas) ? fuentesEvaluadas : [];
  const porId = new Map(fuentes.filter((f) => f && f.id).map((f) => [f.id, f]));
  const permitida = (id) => {
    const fuente = porId.get(id);
    return fuente && permiteEnlace(decisionDe(fuente)) ? fuente : null;
  };
  const item = (fuente, url, idiomaArticulo) => ({
    fuente: fuente.id,
    nombre: fuente.nombre || fuente.id,
    url,
    decision: decisionDe(fuente),
    etiqueta: 'formulas.catalogo.veredicto.' + decisionDe(fuente),
    ...(idiomaArticulo ? { idiomaArticulo } : {})
  });

  const salida = [];
  const enlaces = (entrada && entrada.enlaces) || {};

  const wikidata = permitida('wikidata');
  if (wikidata) {
    const plantillaUrl = typeof wikidata.url_plantilla === 'string'
      ? wikidata.url_plantilla
      : WIKIDATA + '{id}';
    salida.push(item(wikidata, plantilla(plantillaUrl, { id: encodeURIComponent(String(entrada.id)) })));
  }

  const wikipedia = permitida('wikipedia');
  if (wikipedia) {
    const pares = idioma === 'en'
      ? [['en', 'wikipedia_en'], ['es', 'wikipedia_es']]
      : [['es', 'wikipedia_es'], ['en', 'wikipedia_en']];
    for (const [codigo, clave] of pares) {
      const titulo = enlaces[clave];
      if (!titulo) continue;
      const plantillaUrl = typeof wikipedia.url_plantilla === 'object' && wikipedia.url_plantilla
        ? wikipedia.url_plantilla[codigo]
        : '';
      if (!plantillaUrl) continue;
      const tituloCodificado = encodeURIComponent(String(titulo).replace(/\s+/g, '_'));
      salida.push(item(wikipedia, plantilla(plantillaUrl, { titulo: tituloCodificado }), codigo));
    }
  }

  const mathworld = permitida('mathworld');
  if (mathworld && enlaces.mathworld) {
    salida.push(item(mathworld, plantilla(mathworld.url_plantilla, {
      id: encodeURIComponent(String(enlaces.mathworld))
    })));
  }

  const oeis = permitida('oeis');
  if (oeis && enlaces.oeis) {
    salida.push(item(oeis, plantilla(oeis.url_plantilla, {
      id: encodeURIComponent(String(enlaces.oeis))
    })));
  }

  return salida;
}

/** Cita del índice, con {qid} y {fecha} ya reemplazados. */
export function citaWikidata(entrada, indice, idioma = 'es') {
  const fuente = (indice && indice.fuente) || {};
  const cita = fuente.cita || {};
  const texto = localizado(cita, idioma);
  return plantilla(texto, { qid: entrada && entrada.id, fecha: indice && indice.generado });
}

/** Motivo a mostrar: el propio de la fuente gana; si no, el de la compuerta. */
export function motivoDeFuente(fuente, idioma = 'es') {
  const propio = localizado(fuente && fuente.motivo, idioma);
  if (propio) return { texto: propio, propio: true };
  const evaluada = fuente && fuente.veredicto;
  const clave = evaluada && typeof evaluada === 'object' ? evaluada.motivo : '';
  return { texto: clave || '', propio: false };
}

/** Condiciones legibles: clave i18n conocida traducida, clave desconocida tal cual. */
export function traducirCondiciones(condiciones, t) {
  const lista = Array.isArray(condiciones) ? condiciones : [];
  const traducir = typeof t === 'function' ? t : (clave) => clave;
  return lista.map((condicion) => {
    const clave = 'formulas.catalogo.condicion.' + String(condicion);
    const texto = traducir(clave);
    return texto === clave ? String(condicion) : texto;
  });
}

/** URL de la API wbsearchentities, sin claves ni cabeceras especiales. */
export function urlWbsearch(consulta, idioma = 'es') {
  const lang = idioma === 'en' ? 'en' : 'es';
  return 'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' +
    encodeURIComponent(String(consulta == null ? '' : consulta)) +
    '&language=' + lang + '&uselang=' + lang +
    '&type=item&limit=7&format=json&origin=*';
}

// ── Red (solo se llama desde la vista, bajo demanda) ─────────────────────────

let promesaFuentes = null;
let promesaIndice = null;
let promesaDestacados = null;
let ultimaPeticionViva = 0;

async function cargarJSON(url, nombre) {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error('No se pudo cargar ' + nombre + ' (HTTP ' + respuesta.status + ').');
  try {
    return await respuesta.json();
  } catch (_) {
    throw new Error(nombre + ': el JSON no es válido.');
  }
}

/** Carga el registro de fuentes y evalúa cada una con la compuerta (cacheado). */
export function cargarFuentes() {
  if (!promesaFuentes) {
    promesaFuentes = cargarJSON('datos/formulas/fuentes.json', 'el registro de fuentes')
      .then((datos) => {
        if (!datos || !Array.isArray(datos.fuentes)) {
          throw new Error('El registro de fuentes no tiene una lista de fuentes.');
        }
        for (const fuente of datos.fuentes) fuente.veredicto = evaluarFuente(fuente);
        return datos;
      })
      .catch((error) => { promesaFuentes = null; throw error; });
  }
  return promesaFuentes;
}

/** Carga el índice precalculado (cacheado) y valida su esquema. */
export function cargarIndice() {
  if (!promesaIndice) {
    promesaIndice = cargarJSON('datos/formulas/indice.json', 'el índice del catálogo de Fórmulas')
      .then((datos) => {
        if (!datos || datos.esquema !== 'formula-catalogo/1' || !Array.isArray(datos.entradas)) {
          throw new Error('El índice del catálogo de Fórmulas no tiene el esquema formula-catalogo/1.');
        }
        return datos;
      })
      .catch((error) => { promesaIndice = null; throw error; });
  }
  return promesaIndice;
}

/** Carga la relación entre fichas curadas y entidades del índice (cacheado). */
export function cargarDestacados() {
  if (!promesaDestacados) {
    promesaDestacados = cargarJSON('datos/formulas/destacados.json', 'los ejemplos destacados')
      .then((datos) => {
        if (!datos || !Array.isArray(datos.relaciones)) {
          throw new Error('El registro de ejemplos destacados no tiene relaciones.');
        }
        return datos;
      })
      .catch((error) => { promesaDestacados = null; throw error; });
  }
  return promesaDestacados;
}

/**
 * Consulta wbsearchentities al enviar el formulario y solo cuando la búsqueda
 * local dio cero resultados. Devuelve [{id, nombre, descripcion}].
 */
export async function buscarWikidataVivo(consulta, opciones = {}) {
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const senal = opciones.senal || null;
  const texto = String(consulta == null ? '' : consulta).trim();
  if (!texto) return [];
  if (senal && senal.aborted) throw new Error('Búsqueda cancelada.');

  const registro = await cargarFuentes();
  const fuente = registro.fuentes.find((f) => f.id === 'wikidata');
  const decision = fuente && fuente.veredicto && fuente.veredicto.decision;
  if (!decision || !admitido(decision)) return [];

  const clave = 'formulas-wbsearch:' + idioma + ':' + normalizar(texto);
  try {
    const guardado = sessionStorage.getItem(clave);
    if (guardado) {
      const resultados = JSON.parse(guardado);
      if (Array.isArray(resultados)) return resultados;
    }
  } catch (_) {
    // Sin sessionStorage (o con caché corrupta) se sigue con la red.
  }

  const espera = 1000 - (Date.now() - ultimaPeticionViva);
  if (espera > 0) await new Promise((resolver) => setTimeout(resolver, espera));
  if (senal && senal.aborted) throw new Error('Búsqueda cancelada.');
  ultimaPeticionViva = Date.now();

  let respuesta;
  try {
    respuesta = await fetch(urlWbsearch(texto, idioma), senal ? { signal: senal } : undefined);
  } catch (_) {
    if (senal && senal.aborted) throw new Error('Búsqueda cancelada.');
    throw new Error('No se pudo conectar con Wikidata en este momento.');
  }
  if (!respuesta.ok) throw new Error('Wikidata no pudo responder (HTTP ' + respuesta.status + ').');

  let datos;
  try {
    datos = await respuesta.json();
  } catch (_) {
    throw new Error('Wikidata devolvió una respuesta inesperada.');
  }
  const resultados = (Array.isArray(datos.search) ? datos.search : [])
    .map((entrada) => ({
      id: String(entrada.id || ''),
      nombre: String(entrada.label || entrada.id || ''),
      descripcion: String(entrada.description || '')
    }))
    .filter((entrada) => entrada.id);

  try {
    sessionStorage.setItem(clave, JSON.stringify(resultados));
  } catch (_) {
    // La caché es opcional.
  }
  return resultados;
}
