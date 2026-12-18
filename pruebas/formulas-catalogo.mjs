// Catálogo de Fórmulas: compuerta de licencias, índice local, formatos, enlaces y red.
// Uso: node pruebas/formulas-catalogo.mjs
// El repo no declara "type": "module": los módulos ESM se importan por data URL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const base = dirname(fileURLToPath(import.meta.url));
const leer = (ruta) => readFileSync(resolve(base, '..', ruta), 'utf8');
const json = (ruta) => JSON.parse(leer(ruta));
const dataURL = (codigo) => 'data:text/javascript;base64,' + Buffer.from(codigo).toString('base64');

const urlCompuerta = dataURL(leer('js/formulas/compuerta.js'));
// catalogo-externo.js importa ./compuerta.js: dentro de una data URL esa ruta
// relativa no existe, así que se sustituye por la data URL del módulo ya leído.
const fuenteCatalogo = leer('js/formulas/catalogo-externo.js').replace(
  /from\s+['"]\.\/compuerta\.js['"]/g,
  'from ' + JSON.stringify(urlCompuerta)
);
assert.notEqual(fuenteCatalogo, leer('js/formulas/catalogo-externo.js'), 'no se pudo reescribir el import');

const { evaluarFuente, admitido, permiteEnlace, contarVeredictos } = await import(urlCompuerta);
const {
  normalizar, crearBuscador, formatoFecha, historiaDeEntrada,
  enlacesDeEntrada, citaWikidata, urlWbsearch, motivoDeFuente, traducirCondiciones,
  decisionDe
} = await import(dataURL(fuenteCatalogo));

// i18n: t() lee el idioma de localStorage en cada llamada; un stub mínimo
// permite comprobar los textos en castellano y en inglés.
let idiomaDePrueba = 'es';
globalThis.localStorage = {
  getItem: () => idiomaDePrueba,
  setItem: (_clave, valor) => { idiomaDePrueba = valor; }
};
const { t } = await import(dataURL(leer('js/i18n.js')));

const fuentes = json('datos/formulas/fuentes.json');
const indice = json('datos/formulas/indice.json');
let pruebas = 0;
function prueba(nombre, funcion) {
  funcion();
  pruebas++;
  console.log('OK  ' + nombre);
}

// (a) Los veredictos declarados sobreviven a la compuerta.
const evaluadas = fuentes.fuentes.map((fuente) => ({ ...fuente, veredicto: evaluarFuente(fuente) }));
const esperado = {
  wikidata: 'libre',
  mactutor: 'adaptable',
  oeis: 'adaptable',
  wikipedia: 'solo_enlace',
  mathworld: 'solo_enlace',
  dlmf: 'solo_enlace',
  zbmath: 'solo_enlace',
  mardi: 'excluido',
  crossref: 'excluido',
  'encyclopedia-of-mathematics': 'excluido',
  mathcurve: 'excluido'
};
prueba('veredictos del registro de fuentes', () => {
  assert.equal(Object.keys(esperado).length, fuentes.fuentes.length);
  for (const fuente of fuentes.fuentes) {
    assert.equal(evaluarFuente(fuente).decision, esperado[fuente.id], fuente.id);
  }
  assert.equal(evaluarFuente(null).decision, 'excluido');
  assert.ok(admitido('libre') && admitido('adaptable') && admitido('solo_enlace') && !admitido('excluido'));
  assert.ok(permiteEnlace('solo_enlace') && !permiteEnlace('excluido'));
});

prueba('admitido rechaza undefined y valores mal escritos', () => {
  assert.ok(admitido('libre') && admitido('adaptable') && admitido('solo_enlace'));
  assert.ok(!admitido(undefined));
  assert.ok(!admitido('adpatable'));
  assert.ok(!admitido('Solo_enlace'));
  assert.ok(!admitido('excluido'));
});

prueba('decisionDe sin veredicto evaluado', () => {
  const fuente = {
    activo: true, licencia: { spdx: 'CC-BY-SA-4.0', verificada: true }, veredicto: {}
  };
  assert.equal(decisionDe(fuente), evaluarFuente(fuente).decision);
  assert.equal(decisionDe(undefined), 'excluido');
  // Veredicto declarado como texto: se evalúa, no se devuelve tal cual.
  const nc = {
    activo: true,
    licencia: { spdx: 'CC-BY-NC-4.0', verificada: true },
    veredicto: 'libre'
  };
  assert.equal(decisionDe(nc), 'solo_enlace');
  const adaptable = {
    activo: true,
    licencia: { spdx: 'CC-BY-SA-4.0', verificada: true },
    veredicto: 'adaptable'
  };
  assert.equal(decisionDe(adaptable), 'adaptable');
  assert.equal(decisionDe({ veredicto: { decision: 'adaptable' } }), 'adaptable');
});

// (b) Casos sintéticos: la compuerta falla cerrada y aplica el rigor máximo.
prueba('casos sintéticos de la compuerta', () => {
  const base = (cambios) => ({
    id: 'sintetica', nombre: 'Sintética', activo: true,
    licencia: { spdx: 'CC0-1.0', verificada: true }, veredicto: 'libre',
    ...cambios
  });
  const decision = (fuente) => evaluarFuente(fuente).decision;

  assert.equal(decision(base({ licencia: { spdx: 'CC0-1.0', verificada: false } })), 'excluido');
  assert.equal(decision(base({ licencia: { spdx: 'CC-BY-SA-4.0', verificada: true } })), 'adaptable');
  assert.equal(decision(base({ activo: false })), 'excluido');
  assert.equal(decision(base({ licencia: { spdx: 'CC-BY-ND-4.0', verificada: true } })), 'excluido');
  assert.equal(decision(base({ licencia: { spdx: 'Licencia-rara', verificada: true } })), 'excluido');
  assert.equal(decision(base({ veredicto: 'quizas' })), 'excluido');
  assert.equal(decision(base({ licencia: { spdx: 'LicenseRef-terminos-propios', verificada: true } })), 'solo_enlace');
  assert.equal(decision(base({ licencia: { spdx: 'CC-BY-NC-4.0', verificada: true } })), 'solo_enlace');
  assert.equal(decision(base({ licencia: null })), 'excluido');
  assert.equal(decision(base({ veredicto: 'libre', licencia: { spdx: 'CC-BY-SA-4.0', verificada: true } })), 'adaptable');
  assert.equal(evaluarFuente().decision, 'excluido');
});

// (c) Forma del índice precalculado.
prueba('estructura del índice', () => {
  assert.equal(indice.esquema, 'formula-catalogo/1');
  assert.ok(indice.entradas.length > 6000, 'deben ser más de 6000 entradas');
  const vistos = new Set();
  for (const entrada of indice.entradas) {
    assert.match(entrada.id, /^Q\d+$/);
    assert.ok(!vistos.has(entrada.id), 'id repetido: ' + entrada.id);
    vistos.add(entrada.id);
    assert.equal(typeof entrada.latex, 'string');
    assert.ok(entrada.latex.length > 0 && entrada.latex.length <= 400, 'LaTeX fuera de rango: ' + entrada.id);
    if (Array.isArray(entrada.clases)) {
      assert.ok(!entrada.clases.includes('Q49008'), 'los números primos no deben estar: ' + entrada.id);
    }
  }
});

// (d) Búsqueda local sobre 6590 entradas.
const buscador = crearBuscador(indice);
prueba('búsqueda por nombre, alias e id', () => {
  assert.equal(buscador.buscar('pitagoras').resultados[0].id, 'Q11518');
  assert.equal(buscador.buscar('Pythagorean').resultados[0].id, 'Q11518');
  assert.equal(buscador.buscar('q12510').resultados[0].id, 'Q12510');
  assert.equal(buscador.buscar('Q12510').resultados[0].id, 'Q12510');
  assert.equal(buscador.buscar('zzzzqqq').total, 0);
});
prueba('filtro por clase', () => {
  const encontrado = buscador.buscar('', { clase: 'Q65943', limite: 30 });
  assert.ok(encontrado.resultados.length > 0);
  assert.ok(encontrado.resultados.every((entrada) => Array.isArray(entrada.clases) && entrada.clases.includes('Q65943')));
});
prueba('rendimiento de 100 búsquedas variadas', () => {
  const terminos = [];
  for (const entrada of indice.entradas.slice(0, 400)) {
    for (const valor of [entrada.nombre && entrada.nombre.es, entrada.nombre && entrada.nombre.en]) {
      if (typeof valor === 'string' && valor) terminos.push(valor);
    }
  }
  let total = 0;
  for (let i = 0; i < 100; i++) {
    const consulta = terminos[(i * 37) % terminos.length] || 'fórmula';
    const comienzo = performance.now();
    buscador.buscar(consulta, { limite: 30 });
    total += performance.now() - comienzo;
  }
  const promedio = total / 100;
  assert.ok(promedio < 20, 'promedio ' + promedio.toFixed(2) + ' ms supera 20 ms');
});
prueba('normalización y consulta vacía', () => {
  assert.equal(normalizar('  Pitágoras—TEOREMA!!!  '), 'pitagoras teorema');
  const inicial = buscador.buscar('', { limite: 12 });
  assert.equal(inicial.resultados.length, 12);
  assert.ok(inicial.total >= inicial.resultados.length);
  assert.ok(inicial.resultados.every((entrada) => entrada.historia && Object.keys(entrada.historia).length));
});

// (e) Fechas según precisión, en español e inglés.
prueba('formatoFecha en ambos idiomas', () => {
  const fecha = (tiempo, precision, idioma) => formatoFecha({ tiempo, precision }, idioma);
  assert.equal(fecha('1848-12-14T00:00:00Z', 11, 'es'), '14 de diciembre de 1848');
  assert.equal(fecha('+1848-12-14T00:00:00Z', 11, 'en'), 'December 14, 1848');
  assert.equal(fecha('1848-01-01T00:00:00Z', 9, 'es'), '1848');
  assert.equal(fecha('1848-01-01T00:00:00Z', 8, 'es'), 'década de 1840');
  assert.equal(fecha('1848-01-01T00:00:00Z', 8, 'en'), '1840s');
  assert.equal(fecha('1848-01-01T00:00:00Z', 7, 'es'), 'siglo XIX');
  assert.equal(fecha('1848-01-01T00:00:00Z', 7, 'en'), '19th century');
  assert.equal(fecha('-0448-01-01T00:00:00Z', 9, 'es'), '448 a. C.');
  assert.equal(fecha('-0448-01-01T00:00:00Z', 9, 'en'), '448 BC');
  assert.equal(fecha('-0448-01-01T00:00:00Z', 7, 'es'), 'siglo V a. C.');
});
prueba('historia y cita de Wikidata', () => {
  const entrada = indice.entradas.find((e) => e.id === 'Q11518');
  const historia = historiaDeEntrada(entrada, indice, 'es');
  assert.deepEqual(historia.map((dato) => dato.tipo), ['nombrado_en_honor_de', 'descrito_en']);
  assert.equal(historia[0].valores[0].url, 'https://www.wikidata.org/wiki/Q10261');
  const fecha = historiaDeEntrada(indice.entradas.find((e) => e.id === 'Q1543986'), indice, 'en');
  assert.deepEqual(fecha.map((dato) => dato.tipo), ['descubridor', 'fecha']);
  assert.equal(fecha[1].valores[0].texto, '1954');
  assert.equal(citaWikidata(entrada, indice, 'es'), 'Wikidata, Q11518, CC0, consultado el 2026-12-14');
  assert.equal(citaWikidata(entrada, indice, 'en'), 'Wikidata, Q11518, CC0, retrieved 2026-12-14');
});

// (f) Enlaces externos: solo fuentes que pasan la compuerta.
prueba('enlaces de Q12510', () => {
  const entrada = indice.entradas.find((e) => e.id === 'Q12510');
  const enlaces = enlacesDeEntrada(entrada, evaluadas, 'es');
  const ids = enlaces.map((enlace) => enlace.fuente);
  assert.ok(ids.includes('wikidata'));
  assert.ok(ids.includes('wikipedia'));
  assert.ok(ids.includes('mathworld'));
  assert.equal(enlaces.find((enlace) => enlace.fuente === 'mathworld').url, 'https://mathworld.wolfram.com/Torus.html');
  assert.equal(enlaces.filter((enlace) => enlace.fuente === 'wikipedia')[0].url,
    'https://es.wikipedia.org/wiki/Toro_(geometr%C3%ADa)');
  assert.ok(!ids.some((id) => ['mardi', 'crossref', 'encyclopedia-of-mathematics', 'mathcurve'].includes(id)));
  const en = enlacesDeEntrada(entrada, evaluadas, 'en');
  assert.equal(en.filter((enlace) => enlace.fuente === 'wikipedia')[0].url,
    'https://en.wikipedia.org/wiki/Torus');
});

prueba('ids de Wikidata, MathWorld y OEIS codificados en la URL', () => {
  const fuentesCodificadas = [
    { id: 'wikidata', veredicto: { decision: 'libre' }, url_plantilla: 'https://www.wikidata.org/wiki/{id}' },
    { id: 'mathworld', veredicto: { decision: 'solo_enlace' }, url_plantilla: 'https://mathworld.wolfram.com/{id}.html' },
    { id: 'oeis', veredicto: { decision: 'adaptable' }, url_plantilla: 'https://oeis.org/{id}' }
  ];
  const entrada = { id: 'Q 42&A', enlaces: { mathworld: 'A/B?C', oeis: 'A000001/2' } };
  const enlaces = enlacesDeEntrada(entrada, fuentesCodificadas, 'es');
  assert.equal(enlaces.find((e) => e.fuente === 'wikidata').url, 'https://www.wikidata.org/wiki/Q%2042%26A');
  assert.equal(enlaces.find((e) => e.fuente === 'mathworld').url, 'https://mathworld.wolfram.com/A%2FB%3FC.html');
  assert.equal(enlaces.find((e) => e.fuente === 'oeis').url, 'https://oeis.org/A000001%2F2');
});

// (g) URL de la consulta viva.
prueba('urlWbsearch', () => {
  const url = urlWbsearch('teorema de Pitágoras', 'es');
  assert.ok(url.startsWith('https://www.wikidata.org/w/api.php?'));
  assert.ok(url.includes('origin=*'));
  assert.ok(url.includes('search=teorema%20de%20Pit%C3%A1goras'));
  assert.ok(url.includes('language=es') && url.includes('uselang=es'));
  assert.ok(urlWbsearch('x', 'en').includes('language=en&uselang=en'));
});

// (h) El contador coincide con los veredictos evaluados.
prueba('contarVeredictos', () => {
  const conteo = contarVeredictos(evaluadas);
  const valores = Object.values(esperado);
  assert.equal(conteo.mostrar, valores.filter((v) => v === 'libre' || v === 'adaptable').length);
  assert.equal(conteo.soloEnlace, valores.filter((v) => v === 'solo_enlace').length);
  assert.equal(conteo.excluidas, valores.filter((v) => v === 'excluido').length);
  assert.deepEqual(conteo, { mostrar: 3, soloEnlace: 4, excluidas: 4 });
});

// (i) El motivo nombra la licencia real: CC BY y CC BY-SA no dicen lo mismo.
prueba('motivo CC BY y CC BY-SA en ambos idiomas', () => {
  const motivo = (spdx) => evaluarFuente({
    activo: true, licencia: { spdx, verificada: true }, veredicto: 'libre'
  }).motivo;
  assert.equal(motivo('CC-BY-4.0'), 'formulas.catalogo.motivo.ccby');
  assert.equal(motivo('CC-BY-SA-4.0'), 'formulas.catalogo.motivo.ccbySA');
  assert.equal(motivo('CC-BY-SA'), 'formulas.catalogo.motivo.ccbySA');
  idiomaDePrueba = 'es';
  assert.equal(t('formulas.catalogo.motivo.ccby'), 'Licencia CC BY: se puede adaptar con cita.');
  assert.equal(t('formulas.catalogo.motivo.ccbySA'),
    'Licencia CC BY-SA: se puede adaptar con cita y compartiendo igual.');
  idiomaDePrueba = 'en';
  assert.equal(t('formulas.catalogo.motivo.ccby'), 'CC BY license: it may be adapted with attribution.');
  assert.equal(t('formulas.catalogo.motivo.ccbySA'),
    'CC BY-SA license: it may be adapted with attribution and shared under the same terms.');
  idiomaDePrueba = 'es';
});

// (j) Condiciones legibles: claves conocidas se traducen, desconocidas se dejan.
prueba('condiciones de fuentes en es y en', () => {
  const condiciones = [
    'cita_completa', 'atribucion_completa', 'sin_copia_en_bloque',
    'excluye_paginas_extras', 'condicion_desconocida'
  ];
  idiomaDePrueba = 'es';
  assert.deepEqual(traducirCondiciones(condiciones, t), [
    'cita completa', 'atribución completa', 'sin copia en bloque',
    'excepto las páginas Extras', 'condicion_desconocida'
  ]);
  idiomaDePrueba = 'en';
  assert.deepEqual(traducirCondiciones(condiciones, t), [
    'full citation', 'full attribution', 'no bulk copying',
    'except the Extras pages', 'condicion_desconocida'
  ]);
  assert.deepEqual(traducirCondiciones(null, t), []);
  assert.deepEqual(traducirCondiciones([], t), []);
  idiomaDePrueba = 'es';
});

// (k) Motivo visible: el de la fuente gana; sin él, licencia sin verificar antes que inactiva.
prueba('prioridad del motivo visible', () => {
  const base = {
    activo: false,
    licencia: { spdx: null, verificada: false },
    veredicto: 'excluido'
  };
  const sinVerificar = evaluarFuente(base);
  assert.equal(sinVerificar.decision, 'excluido');
  assert.equal(sinVerificar.motivo, 'formulas.catalogo.motivo.licenciaNoVerificada');
  assert.equal(evaluarFuente({
    ...base, licencia: { spdx: 'CC0-1.0', verificada: true }
  }).motivo, 'formulas.catalogo.motivo.inactiva');

  const crossref = evaluadas.find((f) => f.id === 'crossref');
  assert.equal(crossref.veredicto.motivo, 'formulas.catalogo.motivo.licenciaNoVerificada');
  assert.equal(motivoDeFuente(crossref, 'es').texto, 'formulas.catalogo.motivo.licenciaNoVerificada');

  const propio = {
    ...base,
    motivo: { es: 'Motivo propio de la fuente', en: 'The source own reason' }
  };
  propio.veredicto = evaluarFuente(propio);
  assert.equal(propio.veredicto.motivo, 'formulas.catalogo.motivo.licenciaNoVerificada');
  assert.equal(propio.motivo.es, 'Motivo propio de la fuente');
  assert.equal(motivoDeFuente(propio, 'es').texto, 'Motivo propio de la fuente');
  assert.equal(motivoDeFuente(propio, 'en').texto, 'The source own reason');
  const mardi = evaluadas.find((f) => f.id === 'mardi');
  assert.equal(motivoDeFuente(mardi, 'es').texto, mardi.motivo.es);
  assert.equal(motivoDeFuente(mardi, 'en').texto, mardi.motivo.en);
});

prueba('textos revisados en es y en', () => {
  idiomaDePrueba = 'es';
  assert.equal(t('formulas.catalogo.veredicto.libre'), 'libre');
  assert.equal(t('formulas.catalogo.fuentes.contador.uno'), '1 se puede mostrar · 1 solo enlace · 1 excluida');
  assert.equal(t('formulas.catalogo.cargando'), 'Cargando el catálogo…');
  assert.equal(t('formulas.catalogo.vivo.nota'), 'No aparecen en la búsqueda local del índice.');
  assert.equal(t('formulas.catalogo.vivo.estado.uno'), '1 resultado en vivo');
  assert.equal(t('formulas.catalogo.enlace.nuevaPestana'), '(se abre en otra pestaña)');
  assert.ok(t('formulas.catalogo.intro').includes('las fórmulas del índice de Wikidata'));
  assert.ok(!t('formulas.catalogo.intro').includes('canónicas'));
  assert.ok(t('pie').includes('CC BY 4.0') && t('pie').includes('CC BY-SA 4.0'));
  idiomaDePrueba = 'en';
  assert.equal(t('formulas.catalogo.veredicto.libre'), 'free');
  assert.equal(t('formulas.catalogo.fuentes.contador.uno'), '1 can be shown · 1 link only · 1 excluded');
  assert.equal(t('formulas.catalogo.cargando'), 'Loading the catalogue…');
  assert.equal(t('formulas.catalogo.vivo.nota'), 'These do not appear in the local index search.');
  assert.equal(t('formulas.catalogo.vivo.estado.uno'), '1 live result');
  assert.equal(t('formulas.catalogo.enlace.nuevaPestana'), '(opens in a new tab)');
  assert.ok(!t('formulas.catalogo.intro').includes('canonical'));
  assert.ok(t('pie').includes('CC BY 4.0') && t('pie').includes('CC BY-SA 4.0'));
  idiomaDePrueba = 'es';
});

console.log('OK ' + pruebas + ' pruebas');
