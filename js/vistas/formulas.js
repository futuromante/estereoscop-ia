// Pestaña «Fórmulas»: catálogo por disciplina y fichas 3D con parámetros en vivo.

import { renderToString } from 'katex';
import { cargarCatalogo, cargarFicha } from '../formulas/ficha.js';
import {
  crearBuscador, cargarIndice, cargarFuentes, cargarDestacados, buscarWikidataVivo,
  historiaDeEntrada, enlacesDeEntrada, citaWikidata, motivoDeFuente, traducirCondiciones,
  decisionDe
} from '../formulas/catalogo-externo.js';
import { contarVeredictos, permiteEnlace } from '../formulas/compuerta.js';
import { construir as construirExplicita } from '../formulas/tipos/explicita.js';
import { construir as construirDensidad } from '../formulas/tipos/densidad.js';
import { construir as construirParametrica } from '../formulas/tipos/parametrica.js';
import { exportarJulia, exportarR } from '../formulas/exportar.js';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import { crearControlesEjes, envolverConEjes } from '../relieve/ejes-ui.js';
import { crearBarraVista } from '../relieve/barra-vista.js';
import '../estereo/estereo-vista.js';

const CONSTRUCTORES = {
  explicita: construirExplicita,
  densidad: construirDensidad,
  parametrica: construirParametrica
};

const PESTANAS = ['ficha', 'historia'];

// En paralelo/cruzado cada ojo ocupa media anchura: con el llenado de mono/anaglifo
// el modelo se corta contra los bordes de cada mitad.
const llenadoSegunModo = (modo) => (modo === 'paralelo' || modo === 'cruzado') ? '0.9' : '1.0';

function localizado(valor, idioma) {
  if (valor && typeof valor === 'object') return valor[idioma] || valor.es || valor.en || '';
  return String(valor == null ? '' : valor);
}

function urlSegura(valor) {
  return /^https?:\/\//i.test(String(valor == null ? '' : valor).trim());
}

function numeroComa(valor) {
  return String(Number(valor)).replace('.', ',');
}

function leerRuta() {
  const crudo = location.hash.replace(/^#\/?/, '');
  const corte = crudo.indexOf('?');
  const camino = corte === -1 ? crudo : crudo.slice(0, corte);
  const consulta = corte === -1 ? '' : crudo.slice(corte + 1);
  const partes = camino.split('/').filter(Boolean);
  let id = null;
  if (partes.length > 1) {
    try {
      id = decodeURIComponent(partes[1]);
    } catch (_) {
      id = partes[1];
    }
  }
  return { id, params: new URLSearchParams(consulta) };
}

function nombreDisciplina(id, catalogo, ctx) {
  const disciplina = catalogo.disciplinas && catalogo.disciplinas[id];
  if (disciplina && typeof disciplina[ctx.idioma] === 'string' && disciplina[ctx.idioma].trim()) {
    return disciplina[ctx.idioma];
  }
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function valoresIniciales(ficha, params) {
  const consulta = new URLSearchParams(params);
  consulta.delete('vista'); // La pestaña no es un parámetro de los deslizadores.
  const valores = {};
  for (const [nombre, parametro] of Object.entries(ficha.parametros)) {
    const crudo = consulta.get(nombre);
    const n = crudo === null ? NaN : Number(crudo);
    valores[nombre] = Number.isFinite(n) && n >= parametro.min && n <= parametro.max
      ? n
      : parametro.valor;
  }
  return valores;
}

// Texto oculto para lectores de pantalla en los enlaces que abren pestaña nueva.
function marcarNuevaPestana(enlace, ctx) {
  const aviso = document.createElement('span');
  aviso.className = 'sr-only';
  aviso.textContent = ' ' + ctx.t('formulas.catalogo.enlace.nuevaPestana');
  enlace.append(aviso);
}

function agregarFuente(parrafo, fuente, ctx) {
  const lista = Array.isArray(fuente) ? fuente : [fuente];
  lista.forEach((dato, i) => {
    if (i) parrafo.append(document.createTextNode(' · '));
    const texto = typeof dato === 'string' ? dato : (dato && (dato.texto || dato.titulo)) || '';
    const url = typeof dato === 'string' ? dato : dato && dato.url;
    if (url && urlSegura(url)) {
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.rel = 'noopener noreferrer';
      enlace.target = '_blank';
      enlace.textContent = texto || url;
      marcarNuevaPestana(enlace, ctx);
      parrafo.append(enlace);
    } else {
      parrafo.append(document.createTextNode(texto || String(dato == null ? '' : dato)));
    }
  });
}

function crearListaEnlaces(entradas, ctx) {
  const lista = document.createElement('ul');
  lista.className = 'formulas-enlaces';
  for (const entrada of entradas) {
    const item = document.createElement('li');
    const texto = entrada && typeof entrada.texto === 'string' ? entrada.texto : '';
    const url = entrada && entrada.url;
    if (url && urlSegura(url)) {
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.rel = 'noopener noreferrer';
      enlace.target = '_blank';
      enlace.textContent = texto || url;
      marcarNuevaPestana(enlace, ctx);
      item.append(enlace);
    } else {
      item.textContent = texto || String(url == null ? '' : url);
    }
    lista.append(item);
  }
  return lista;
}

function crearBloqueFuentes(entradas, rotulo, ctx) {
  const bloque = document.createElement('div');
  bloque.className = 'formulas-fuentes';
  const titulo = document.createElement('h3');
  titulo.textContent = rotulo;
  bloque.append(titulo, crearListaEnlaces(entradas, ctx));
  return bloque;
}

function crearPropuesta(ficha, ctx) {
  const texto = localizado(ficha.propuesta_visualizacion, ctx.idioma);
  if (!texto) return null;
  const aviso = document.createElement('aside');
  aviso.className = 'formula-propuesta';
  const rotulo = document.createElement('strong');
  rotulo.textContent = ctx.t('formulas.propuesta');
  const parrafo = document.createElement('p');
  parrafo.textContent = texto;
  aviso.append(rotulo, parrafo);
  return aviso;
}

function crearEjes(ficha, ctx) {
  const datos = ficha.ejes;
  if (!datos || typeof datos !== 'object') return null;
  const bloque = document.createElement('div');
  bloque.className = 'formulas-ejes';
  const titulo = document.createElement('h3');
  titulo.textContent = ctx.t('formulas.ejes');
  const lista = document.createElement('ul');
  for (const eje of ['x', 'y', 'z']) {
    if (typeof datos[eje] !== 'string' || !datos[eje]) continue;
    const item = document.createElement('li');
    item.textContent = datos[eje];
    lista.append(item);
  }
  if (!lista.children.length) return null;
  bloque.append(titulo, lista);
  return bloque;
}

async function montarListado(el, ctx) {
  window.__formula = null;
  const catalogo = await cargarCatalogo();
  const ruta = leerRuta();
  const consultaInicial = ruta.params.get('q') || '';

  // Mientras bajan los datos, `raiz` todavía no se agregó al DOM: comprobamos
  // que seguimos en la lista y que el contenedor sigue conectado para no pisar
  // otra vista si el usuario navegó durante la espera.
  function sigueEnListado() {
    if (!el.isConnected) return false;
    const camino = location.hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
    return camino === 'formulas';
  }
  if (!sigueEnListado()) return;

  const raiz = document.createElement('div');
  raiz.className = 'formulas';

  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('formulas.titulo');
  raiz.append(titulo);

  // Fuentes y destacados son archivos pequeños: con ellos se pintan ya las fichas.
  // El índice (el archivo grande) se espera aparte, para no retrasar los destacados.
  let indice = null;
  let buscador = null;
  let fuentesEvaluadas = [];
  let destacados = [];
  let datosFuentesError = false;
  try {
    const [datosFuentes, datosDestacados] = await Promise.all([
      cargarFuentes(), cargarDestacados()
    ]);
    fuentesEvaluadas = datosFuentes.fuentes;
    destacados = datosDestacados.relaciones;
  } catch (_) {
    datosFuentesError = true;
    // Sin registro de fuentes, los destacados se pintan sin rótulos de Wikidata.
  }
  if (!sigueEnListado()) return;

  const wikidataDeFicha = new Map(destacados.map((relacion) => [relacion.ficha, relacion.wikidata]));
  const fichaDeWikidata = new Map(destacados.map((relacion) => [relacion.wikidata, relacion.ficha]));
  const wikidataFuente = fuentesEvaluadas.find((f) => f && f.id === 'wikidata');
  const decisionWikidata = decisionDe(wikidataFuente);
  const wikidataParaEnlace = permiteEnlace(decisionWikidata);
  const wikidataParaDescripcion = decisionWikidata === 'libre' || decisionWikidata === 'adaptable';

  function plantilla(texto, datos) {
    return String(texto == null ? '' : texto).replace(/\{([^}]+)\}/g, (_, clave) => (
      Object.prototype.hasOwnProperty.call(datos, clave) ? String(datos[clave]) : ''
    ));
  }

  function publicar(consulta, total, ms) {
    window.__catalogoFormulas = {
      total: indice && Array.isArray(indice.entradas) ? indice.entradas.length : 0,
      ultimaBusqueda: { consulta, total, ms }
    };
  }

  function textoVeredicto(decision) {
    return ctx.t('formulas.catalogo.veredicto.' + (decision || 'excluido'));
  }

  function estadoTexto(total, mostrados) {
    const cuenta = total === 1
      ? ctx.t('formulas.catalogo.resultado')
      : plantilla(ctx.t('formulas.catalogo.resultados'), { n: total });
    if (total > mostrados) {
      return plantilla(ctx.t('formulas.catalogo.mostrando'), { n: mostrados, total }) + ' · ' + cuenta;
    }
    return cuenta;
  }

  function enlaceExterno(url, texto, clase) {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.rel = 'noopener noreferrer';
    enlace.target = '_blank';
    enlace.textContent = texto;
    marcarNuevaPestana(enlace, ctx);
    if (clase) enlace.className = clase;
    return enlace;
  }

  function urlEntidad(qid) {
    const plantillaUrl = wikidataFuente && wikidataFuente.url_plantilla;
    const base = typeof plantillaUrl === 'string' ? plantillaUrl : 'https://www.wikidata.org/wiki/{id}';
    return plantilla(base, { id: encodeURIComponent(String(qid)) });
  }

  function etiquetaLicenciaVisible(evaluada, fuente) {
    const etiqueta = evaluada && evaluada.etiqueta;
    if (typeof etiqueta === 'string' && etiqueta.indexOf('formulas.catalogo.') === 0) return ctx.t(etiqueta);
    if (etiqueta) return etiqueta;
    return localizado(fuente && fuente.licencia && fuente.licencia.texto, ctx.idioma) ||
      ctx.t('formulas.catalogo.licencia.sinVerificar');
  }

  // ── Ejemplos destacados: el listado curado de siempre, sin cambiar su marcado ──
  const seccionDestacados = document.createElement('section');
  seccionDestacados.className = 'formulas-destacados';
  const tituloDestacados = document.createElement('h2');
  tituloDestacados.textContent = ctx.t('formulas.catalogo.destacados.titulo');
  const introDestacados = document.createElement('p');
  introDestacados.className = 'formulas-catalogo-intro';
  introDestacados.textContent = ctx.t('formulas.catalogo.destacados.intro');
  seccionDestacados.append(tituloDestacados, introDestacados);

  if (!catalogo.fichas.length) {
    const vacio = document.createElement('p');
    vacio.textContent = ctx.t('formulas.listaVacia');
    seccionDestacados.append(vacio);
  } else {
    const grupos = new Map();
    for (const ficha of catalogo.fichas) {
      const disciplina = ficha.disciplina || 'otras';
      if (!grupos.has(disciplina)) grupos.set(disciplina, []);
      grupos.get(disciplina).push(ficha);
    }

    for (const [disciplina, fichas] of grupos) {
      const seccion = document.createElement('section');
      seccion.className = 'formulas-grupo';
      const nombre = document.createElement('h2');
      nombre.textContent = nombreDisciplina(disciplina, catalogo, ctx);
      const lista = document.createElement('ul');
      lista.className = 'formulas-lista';
      for (const ficha of fichas) {
        const item = document.createElement('li');
        const enlace = document.createElement('a');
        enlace.href = '#/formulas/' + encodeURIComponent(ficha.id);
        const tituloFicha = localizado(ficha.titulo, ctx.idioma) || ficha.id;
        const miniatura = document.createElement('img');
        miniatura.className = 'formula-miniatura';
        miniatura.src = 'formulas/miniaturas/' + ficha.id + '.webp';
        miniatura.width = 160;
        miniatura.height = 120;
        miniatura.loading = 'lazy';
        miniatura.alt = (ctx.idioma === 'en' ? '3D view of ' : 'Vista 3D de ') + tituloFicha;
        enlace.append(miniatura, document.createTextNode(tituloFicha));
        item.append(enlace);
        const qid = wikidataDeFicha.get(ficha.id);
        if (qid && wikidataParaEnlace) {
          const rotulo = enlaceExterno(urlEntidad(qid), 'Wikidata ' + qid, 'formulas-catalogo-qid');
          item.append(document.createTextNode(' '), rotulo);
        }
        lista.append(item);
      }
      seccion.append(nombre, lista);
      seccionDestacados.append(seccion);
    }
  }

  // Los destacados se pintan antes de esperar al índice; el catálogo queda
  // anunciado con su aviso de carga hasta que el índice termine de llegar.
  const seccionCatalogo = document.createElement('section');
  seccionCatalogo.className = 'formulas-catalogo';
  const avisoCargando = document.createElement('p');
  avisoCargando.className = 'formulas-catalogo-cargando';
  avisoCargando.textContent = ctx.t('formulas.catalogo.cargando');
  seccionCatalogo.append(avisoCargando);
  raiz.append(seccionCatalogo);

  // ── Registro de fuentes con su compuerta de licencias ──
  // Se agrega antes de esperar al índice para que esté también si el índice falla.
  const detalles = document.createElement('details');
  detalles.className = 'formulas-catalogo-fuentes';
  const resumen = document.createElement('summary');
  resumen.textContent = ctx.t('formulas.catalogo.fuentes.titulo');
  detalles.append(resumen);
  if (datosFuentesError) {
    const aviso = document.createElement('p');
    aviso.className = 'error';
    aviso.textContent = ctx.t('formulas.catalogo.fuentes.error');
    detalles.append(aviso);
  } else {
    const cuentas = contarVeredictos(fuentesEvaluadas);
    const contadorFuentes = document.createElement('p');
    contadorFuentes.className = 'formulas-catalogo-fuentes-contador';
    // Cada cuenta tiene su forma singular: «1 se puede mostrar · 1 solo enlace · 1 excluida».
    const partesContador = [];
    for (const clave of ['mostrar', 'soloEnlace', 'excluidas']) {
      const sufijo = cuentas[clave] === 1 ? '.uno' : '';
      partesContador.push(plantilla(ctx.t('formulas.catalogo.fuentes.contador.' + clave + sufijo), {
        n: cuentas[clave]
      }));
    }
    contadorFuentes.textContent = partesContador.join(' · ');
    detalles.append(contadorFuentes);
    const listaFuentes = document.createElement('ul');
    listaFuentes.className = 'formulas-catalogo-fuentes-lista';
    for (const fuente of fuentesEvaluadas) {
      const evaluada = fuente.veredicto || {};
      const decision = evaluada.decision || 'excluido';
      const item = document.createElement('li');
      const nombre = document.createElement('strong');
      nombre.textContent = fuente.nombre || fuente.id;
      item.append(nombre, document.createTextNode(' · ' + textoVeredicto(decision)));
      if (decision !== 'excluido') {
        const url = fuente.licencia && fuente.licencia.url;
        if (urlSegura(url)) {
          item.append(document.createTextNode(' · '), enlaceExterno(url, etiquetaLicenciaVisible(evaluada, fuente)));
        }
      }
      const motivo = motivoDeFuente(fuente, ctx.idioma);
      if (motivo.texto) {
        const parrafo = document.createElement('p');
        parrafo.textContent = ctx.t('formulas.catalogo.motivo') + ': ' +
          (motivo.propio ? motivo.texto : ctx.t(motivo.texto));
        item.append(parrafo);
      }
      if (Array.isArray(fuente.condiciones) && fuente.condiciones.length) {
        const parrafo = document.createElement('p');
        parrafo.textContent = ctx.t('formulas.catalogo.condiciones') + ': ' +
          traducirCondiciones(fuente.condiciones, ctx.t).join(', ');
        item.append(parrafo);
      }
      listaFuentes.append(item);
    }
    detalles.append(listaFuentes);
  }
  // Orden de raíz: catálogo (con su aviso de carga), fuentes y, por último,
  // ejemplos destacados. Las fuentes se agregan antes de esperar al índice para
  // que sigan visibles también si ese archivo falla.
  raiz.append(detalles, seccionDestacados);
  el.replaceChildren(raiz);

  let indiceListo = false;
  try {
    indice = await cargarIndice();
    buscador = crearBuscador(indice);
    indiceListo = true;
  } catch (_) {
    const aviso = document.createElement('p');
    aviso.className = 'error';
    aviso.textContent = ctx.t('formulas.catalogo.errorDatos');
    seccionCatalogo.replaceChildren(aviso);
  }
  if (!raiz.isConnected) return;
  if (!indiceListo) return;

  // ── Catálogo sobre el índice local ──
  const tituloCatalogo = document.createElement('h2');
  tituloCatalogo.textContent = ctx.t('formulas.catalogo.titulo');
  const introCatalogo = document.createElement('p');
  introCatalogo.className = 'formulas-catalogo-intro';
  introCatalogo.textContent = ctx.t('formulas.catalogo.intro');
  seccionCatalogo.replaceChildren(tituloCatalogo, introCatalogo);

  const formulario = document.createElement('form');
  formulario.className = 'formulas-catalogo-form';
  formulario.setAttribute('role', 'search');

  const idBusqueda = 'formulas-catalogo-busqueda';
  const etiqueta = document.createElement('label');
  etiqueta.htmlFor = idBusqueda;
  etiqueta.textContent = ctx.t('formulas.catalogo.buscar.etiqueta');
  const entrada = document.createElement('input');
  entrada.type = 'search';
  entrada.id = idBusqueda;
  entrada.name = 'q';
  entrada.autocomplete = 'off';
  entrada.value = consultaInicial;

  const idClase = 'formulas-catalogo-clase';
  const etiquetaClase = document.createElement('label');
  etiquetaClase.htmlFor = idClase;
  etiquetaClase.textContent = ctx.t('formulas.catalogo.buscar.clase');
  const selector = document.createElement('select');
  selector.id = idClase;
  selector.name = 'clase';
  const todas = document.createElement('option');
  todas.value = '';
  todas.textContent = ctx.t('formulas.catalogo.buscar.todas');
  selector.append(todas);
  for (const qid of (indice && indice.clases) || []) {
    const opcion = document.createElement('option');
    opcion.value = qid;
    opcion.textContent = localizado((indice && indice.etiquetas && indice.etiquetas[qid]) || {}, ctx.idioma) || qid;
    selector.append(opcion);
  }

  const boton = document.createElement('button');
  boton.type = 'submit';
  boton.textContent = ctx.t('formulas.catalogo.buscar.boton');
  formulario.append(etiqueta, entrada, etiquetaClase, selector, boton);

  const estado = document.createElement('p');
  estado.className = 'formulas-catalogo-estado';
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');

  const resultadosEl = document.createElement('div');
  resultadosEl.className = 'formulas-catalogo-resultados';

  const vivoEl = document.createElement('section');
  vivoEl.className = 'formulas-catalogo-vivo';
  const tituloVivo = document.createElement('h3');
  tituloVivo.textContent = ctx.t('formulas.catalogo.vivo.titulo');
  const notaVivo = document.createElement('p');
  notaVivo.className = 'formulas-catalogo-intro';
  notaVivo.textContent = ctx.t('formulas.catalogo.vivo.nota');
  vivoEl.append(tituloVivo, notaVivo);
  vivoEl.hidden = true;

  seccionCatalogo.append(formulario, estado, resultadosEl, vivoEl);

  function crearResultado(entrada) {
    const articulo = document.createElement('article');
    articulo.className = 'formulas-catalogo-resultado';
    const nombre = localizado(entrada.nombre, ctx.idioma) || entrada.id;
    const tituloResultado = document.createElement('h3');
    tituloResultado.textContent = nombre;
    articulo.append(tituloResultado);

    const formula = document.createElement('div');
    formula.className = 'formulas-catalogo-formula';
    try {
      formula.innerHTML = renderToString(entrada.latex, {
        throwOnError: false, displayMode: true, output: 'mathml'
      });
    } catch (_) {
      const codigo = document.createElement('code');
      codigo.textContent = entrada.latex;
      formula.append(codigo);
    }
    articulo.append(formula);

    const chips = document.createElement('div');
    chips.className = 'formulas-catalogo-chips';
    for (const dato of historiaDeEntrada(entrada, indice, ctx.idioma)) {
      for (const valor of dato.valores) {
        const chip = document.createElement(valor.url ? 'a' : 'span');
        chip.className = 'formulas-catalogo-chip';
        if (valor.url) {
          chip.href = valor.url;
          chip.rel = 'noopener noreferrer';
          chip.target = '_blank';
        }
        chip.textContent = ctx.t('formulas.catalogo.historia.' + dato.tipo) + ': ' + valor.texto;
        if (valor.url) marcarNuevaPestana(chip, ctx);
        chips.append(chip);
      }
    }
    if (chips.children.length) articulo.append(chips);

    const enlaces = enlacesDeEntrada(entrada, fuentesEvaluadas, ctx.idioma);
    if (enlaces.length) {
      const linea = document.createElement('p');
      linea.className = 'formulas-catalogo-enlaces';
      enlaces.forEach((enlace, i) => {
        if (i) linea.append(document.createTextNode(' · '));
        const rotuloIdioma = enlace.idiomaArticulo
          ? ' (' + ctx.t('formulas.catalogo.idioma.' + enlace.idiomaArticulo) + ')'
          : '';
        linea.append(enlaceExterno(enlace.url, enlace.nombre + rotuloIdioma + ' · ' + ctx.t(enlace.etiqueta)));
      });
      articulo.append(linea);
    }

    const cita = citaWikidata(entrada, indice, ctx.idioma);
    if (cita) {
      const pie = document.createElement('p');
      pie.className = 'formulas-catalogo-cita';
      pie.textContent = ctx.t('formulas.catalogo.datos') + ': ' + cita;
      articulo.append(pie);
    }

    const ficha = fichaDeWikidata.get(entrada.id);
    if (ficha) {
      const enlaceFicha = document.createElement('a');
      enlaceFicha.className = 'formulas-catalogo-ficha';
      enlaceFicha.href = '#/formulas/' + encodeURIComponent(ficha);
      enlaceFicha.textContent = ctx.t('formulas.catalogo.verFicha3d');
      articulo.append(enlaceFicha);
    } else {
      const proximamente = document.createElement('p');
      proximamente.className = 'formulas-catalogo-proximamente';
      proximamente.textContent = ctx.t('formulas.catalogo.estereoProximamente');
      articulo.append(proximamente);
    }
    return articulo;
  }

  function limpiarVivos() {
    vivoEl.replaceChildren(tituloVivo, notaVivo);
    vivoEl.hidden = true;
  }

  function pintarVivos(resultados) {
    limpiarVivos();
    // Los ids que ya están en el índice se muestran como resultados normales.
    const entradas = Array.isArray(indice && indice.entradas) ? indice.entradas : [];
    const enIndice = [];
    const fueraDelIndice = [];
    for (const resultado of resultados) {
      const entrada = entradas.find((e) => e && e.id === resultado.id);
      if (entrada) enIndice.push(entrada);
      else fueraDelIndice.push(resultado);
    }
    if (enIndice.length) {
      const fragmento = document.createDocumentFragment();
      for (const entrada of enIndice) fragmento.append(crearResultado(entrada));
      resultadosEl.replaceChildren(fragmento);
    }
    if (!resultados.length) {
      // «Tampoco hay resultados» solo cuando Wikidata no devolvió ninguno.
      const sin = document.createElement('p');
      sin.textContent = ctx.t('formulas.catalogo.vivo.sinResultados');
      vivoEl.append(sin);
      vivoEl.hidden = false;
    } else if (fueraDelIndice.length) {
      const lista = document.createElement('ul');
      lista.className = 'formulas-catalogo-vivo-lista';
      for (const resultado of fueraDelIndice) {
        const item = document.createElement('li');
        const tituloResultado = document.createElement('strong');
        tituloResultado.append(enlaceExterno(urlEntidad(resultado.id), resultado.nombre));
        item.append(tituloResultado);
        if (wikidataParaDescripcion && resultado.descripcion) {
          const descripcion = document.createElement('p');
          descripcion.textContent = resultado.descripcion;
          item.append(descripcion);
        }
        const cita = citaWikidata(resultado, indice, ctx.idioma);
        if (cita) {
          const pie = document.createElement('p');
          pie.className = 'formulas-catalogo-cita';
          pie.textContent = ctx.t('formulas.catalogo.datos') + ': ' + cita;
          item.append(pie);
        }
        lista.append(item);
      }
      vivoEl.append(lista);
      vivoEl.hidden = false;
    }
    // Si todos los resultados ya estaban en el índice, `limpiarVivos` dejó la
    // sección en vivo oculta: solo se pintaron como resultados normales.
    // La región aria-live anuncia cuántos resultados en vivo se pintaron.
    estado.textContent = plantilla(ctx.t(resultados.length === 1
      ? 'formulas.catalogo.vivo.estado.uno'
      : 'formulas.catalogo.vivo.estado'), { n: resultados.length });
  }

  function aplicarLocal(consulta, clase, limite) {
    if (!buscador) {
      resultadosEl.replaceChildren();
      estado.textContent = ctx.t('formulas.catalogo.sinResultados');
      publicar(consulta, 0, 0);
      return 0;
    }
    const comienzo = performance.now();
    const encontrado = buscador.buscar(consulta, { clase, limite });
    const ms = performance.now() - comienzo;
    const fragmento = document.createDocumentFragment();
    for (const entrada of encontrado.resultados) fragmento.append(crearResultado(entrada));
    if (!encontrado.resultados.length) {
      const sin = document.createElement('p');
      sin.className = 'formulas-catalogo-intro';
      sin.textContent = ctx.t('formulas.catalogo.sinResultados');
      fragmento.append(sin);
    }
    resultadosEl.replaceChildren(fragmento);
    estado.textContent = estadoTexto(encontrado.total, encontrado.resultados.length);
    publicar(consulta, encontrado.total, ms);
    return encontrado.total;
  }

  let temporizador = 0;
  let controlVivo = null;
  let turno = 0;

  function cancelarVivo() {
    turno++;
    clearTimeout(temporizador);
    if (controlVivo) {
      controlVivo.abort();
      controlVivo = null;
    }
    limpiarVivos();
  }

  function sincronizarQ(consulta) {
    try {
      history.replaceState(null, '', '#/formulas' + (consulta ? '?q=' + encodeURIComponent(consulta) : ''));
    } catch (_) {
      // Sin historial disponible, la búsqueda sigue funcionando igual.
    }
  }

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    cancelarVivo();
    const consulta = entrada.value;
    const miTurno = turno;
    sincronizarQ(consulta);
    const total = aplicarLocal(consulta, selector.value, 30);
    if (total !== 0 || !consulta.trim() || !buscador) return;

    controlVivo = new AbortController();
    const senal = controlVivo.signal;
    try {
      const resultados = await buscarWikidataVivo(consulta, { idioma: ctx.idioma, senal });
      if (miTurno !== turno) return;
      pintarVivos(resultados);
    } catch (error) {
      if (miTurno !== turno || (error && error.message === 'Búsqueda cancelada.')) return;
      const textoError = ctx.t('formulas.catalogo.vivo.error');
      if (!vivoEl.querySelector('.error')) {
        const aviso = document.createElement('p');
        aviso.className = 'error';
        aviso.textContent = textoError;
        vivoEl.append(aviso);
        vivoEl.hidden = false;
      }
      // La región aria-live también anuncia el fallo de la consulta.
      estado.textContent = textoError;
    }
  });

  entrada.addEventListener('input', () => {
    const consulta = entrada.value;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      sincronizarQ(consulta);
      cancelarVivo();
      aplicarLocal(consulta, selector.value, 30);
    }, 150);
  });

  selector.addEventListener('change', () => {
    cancelarVivo();
    aplicarLocal(entrada.value, selector.value, 30);
  });

  // Antes de escribir nada, los primeros 12 con historia; con ?q=, la búsqueda precargada.
  aplicarLocal(entrada.value, selector.value, consultaInicial ? 30 : 12);
}

async function montarFicha(el, ctx, id, params) {
  const catalogo = await cargarCatalogo();
  const entrada = catalogo.fichas.find((ficha) => ficha.id === id);
  if (!entrada) throw new Error(ctx.t('formulas.noEncontrada'));
  const ficha = await cargarFicha(entrada.archivo);
  const constructora = CONSTRUCTORES[ficha.tipo];

  const valores = valoresIniciales(ficha, params);
  const consulta = new URLSearchParams(params);
  const baseId = 'formula-' + ficha.id;
  let pestaña = params.get('vista') === 'historia' ? 'historia' : 'ficha';
  let activo = true;
  let temporizador = 0;

  const raiz = document.createElement('div');
  raiz.className = 'formulas formulas--ficha';

  const volver = document.createElement('p');
  volver.className = 'formulas-volver';
  const enlaceVolver = document.createElement('a');
  enlaceVolver.href = '#/formulas';
  enlaceVolver.textContent = ctx.t('formulas.todas');
  volver.append(enlaceVolver);

  const titulo = document.createElement('h1');
  titulo.textContent = localizado(ficha.titulo, ctx.idioma) || ficha.id;

  const ecuacion = document.createElement('div');
  ecuacion.className = 'formulas-ecuacion';
  ecuacion.innerHTML = renderToString(ficha.latex, { output: 'mathml', throwOnError: false });

  function actualizarUrl() {
    for (const [nombre, valor] of Object.entries(valores)) consulta.set(nombre, String(valor));
    if (pestaña === 'historia') consulta.set('vista', 'historia');
    else consulta.delete('vista');
    const sufijo = consulta.toString();
    history.replaceState(null, '', '#/formulas/' + encodeURIComponent(ficha.id) + (sufijo ? '?' + sufijo : ''));
  }

  const figura = document.createElement('figure');
  figura.className = 'formulas-figura';
  const vista = document.createElement('estereo-vista');
  vista.setAttribute('tipo', 'escena');
  vista.setAttribute('zoom', '');
  vista.setAttribute('alt', titulo.textContent);
  vista.setAttribute('llenado', llenadoSegunModo(leerModo()));
  vista.setAttribute('elevacion', '35');
  const desuscribirModo = alCambiarModo((modo) => {
    vista.setAttribute('llenado', llenadoSegunModo(modo));
  });
  figura.append(vista);

  const rotulosPredeterminados = {
    x: { nombre: 'x' }, y: { nombre: 'y' }, z: { nombre: 'z' }
  };

  function dibujar(resolucionFactor) {
    const actuales = { ...valores };
    vista.escena = (THREE) => {
      const malla = constructora(THREE, ficha, actuales, { resolucionFactor });
      const objeto = envolverConEjes(THREE, malla, {
        rotulos: { ...rotulosPredeterminados, ...(ficha.rotulos_ejes || {}) },
        idioma: ctx.idioma
      });
      const meta = objeto.userData || {};
      window.__formula = { id: ficha.id, valores: { ...actuales }, min: meta.min, max: meta.max };
      return objeto;
    };
  }

  const controles = document.createElement('div');
  controles.className = 'formulas-controles';
  const nombres = Object.keys(ficha.parametros);
  if (nombres.length) {
    const subtitulo = document.createElement('h2');
    subtitulo.textContent = ctx.t('formulas.parametros');
    controles.append(subtitulo);
  }
  for (const [nombre, parametro] of Object.entries(ficha.parametros)) {
    const etiqueta = document.createElement('label');
    etiqueta.className = 'formulas-control';
    const rotulo = document.createElement('span');
    rotulo.className = 'formulas-control-rotulo';
    const salida = document.createElement('output');
    salida.textContent = numeroComa(valores[nombre]);
    rotulo.append(document.createTextNode(nombre + ' '), salida);

    const entrada = document.createElement('input');
    entrada.type = 'range';
    const idControl = 'formula-' + ficha.id + '-' + nombre.replace(/[^A-Za-z0-9_-]/g, '_');
    entrada.id = idControl;
    etiqueta.htmlFor = idControl;
    salida.htmlFor = idControl;
    entrada.min = String(parametro.min);
    entrada.max = String(parametro.max);
    entrada.step = String(parametro.paso);
    entrada.value = String(valores[nombre]);

    const sincronizar = () => {
      if (!activo) return;
      valores[nombre] = Number(entrada.value);
      salida.textContent = numeroComa(valores[nombre]);
      actualizarUrl();
    };
    entrada.addEventListener('input', () => {
      sincronizar();
      if (!activo || temporizador) return;
      temporizador = setTimeout(() => {
        temporizador = 0;
        if (activo) dibujar(0.5);
      }, 150);
    });
    entrada.addEventListener('change', () => {
      clearTimeout(temporizador);
      temporizador = 0;
      sincronizar();
      if (activo) dibujar(1);
    });

    etiqueta.append(rotulo, entrada);
    controles.append(etiqueta);
  }

  const explicacion = document.createElement('p');
  explicacion.className = 'formulas-explicacion';
  explicacion.textContent = localizado(ficha.explicacion, ctx.idioma);

  const panelFicha = document.createElement('div');
  panelFicha.className = 'formulas-panel';
  panelFicha.id = baseId + '-panel-ficha';
  panelFicha.setAttribute('role', 'tabpanel');
  const barraVista = crearBarraVista(ctx, () => vista, 'formula-' + ficha.id);
  panelFicha.append(figura, barraVista, crearControlesEjes(ctx, () => dibujar(1)), controles, explicacion);

  const ejes = crearEjes(ficha, ctx);
  if (ejes) panelFicha.append(ejes);

  const propuestaFicha = crearPropuesta(ficha, ctx);
  if (propuestaFicha) panelFicha.append(propuestaFicha);

  if (Array.isArray(ficha.fuentes)) {
    panelFicha.append(crearBloqueFuentes(ficha.fuentes, ctx.t('formulas.fuentes'), ctx));
  } else if (ficha.fuente != null) {
    const fuente = document.createElement('p');
    fuente.className = 'formulas-fuente';
    fuente.append(document.createTextNode(ctx.t('formulas.fuente') + ': '));
    agregarFuente(fuente, ficha.fuente, ctx);
    panelFicha.append(fuente);
  }

  const licencia = ficha.licencia || {};
  const creditos = document.createElement('p');
  creditos.className = 'formulas-licencia';
  creditos.textContent = ctx.t('formulas.ficha') + ': ' + (licencia.texto || '') + ' · ' +
    ctx.t('formulas.codigo') + ': ' + (licencia.codigo || '');

  const acciones = document.createElement('div');
  acciones.className = 'formulas-exportar';
  const botonJulia = document.createElement('button');
  botonJulia.type = 'button';
  botonJulia.textContent = ctx.t('formulas.exportarJulia');
  const botonR = document.createElement('button');
  botonR.type = 'button';
  botonR.textContent = ctx.t('formulas.exportarR');

  const panel = document.createElement('div');
  panel.className = 'formulas-codigo';
  panel.hidden = true;
  const bloque = document.createElement('pre');
  const codigo = document.createElement('code');
  bloque.append(codigo);
  const copiar = document.createElement('button');
  copiar.type = 'button';
  copiar.textContent = ctx.t('formulas.copiar');
  panel.append(bloque, copiar);

  function mostrar(texto) {
    codigo.textContent = texto;
    copiar.textContent = ctx.t('formulas.copiar');
    panel.hidden = false;
    if (panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
  }

  botonJulia.addEventListener('click', () => mostrar(exportarJulia(ficha, valores)));
  botonR.addEventListener('click', () => mostrar(exportarR(ficha, valores)));
  copiar.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(codigo.textContent);
      copiar.textContent = ctx.t('formulas.copiado');
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = codigo.textContent;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.append(area);
      area.select();
      try {
        if (document.execCommand('copy')) copiar.textContent = ctx.t('formulas.copiado');
      } catch (_) {
        // Sin portapapeles disponible: el texto queda visible para copiarlo a mano.
      }
      area.remove();
    }
  });

  acciones.append(botonJulia, botonR);
  panelFicha.append(creditos, acciones, panel);

  const panelHistoria = document.createElement('div');
  panelHistoria.className = 'formulas-panel';
  panelHistoria.id = baseId + '-panel-historia';
  panelHistoria.setAttribute('role', 'tabpanel');
  const tituloHistoria = document.createElement('h2');
  tituloHistoria.textContent = ctx.t('formulas.historia');
  panelHistoria.append(tituloHistoria);

  const propuestaHistoria = crearPropuesta(ficha, ctx);
  if (propuestaHistoria) panelHistoria.append(propuestaHistoria);

  const textoHistoria = localizado(ficha.historia, ctx.idioma);
  if (!textoHistoria) {
    const sinHistoria = document.createElement('p');
    sinHistoria.className = 'formulas-sin-historia';
    sinHistoria.textContent = ctx.t('formulas.sinHistoria');
    panelHistoria.append(sinHistoria);
  } else {
    const parrafoHistoria = document.createElement('p');
    parrafoHistoria.textContent = textoHistoria;
    panelHistoria.append(parrafoHistoria);
    if (Array.isArray(ficha.historia_fuentes) && ficha.historia_fuentes.length) {
      panelHistoria.append(crearBloqueFuentes(ficha.historia_fuentes, ctx.t('formulas.historiaFuentes'), ctx));
    }
    if (Array.isArray(ficha.enlaces) && ficha.enlaces.length) {
      panelHistoria.append(crearBloqueFuentes(ficha.enlaces, ctx.t('formulas.seguirLeyendo'), ctx));
    }
  }

  const paneles = { ficha: panelFicha, historia: panelHistoria };
  const subtabs = document.createElement('div');
  subtabs.className = 'formulas-subtabs';
  subtabs.setAttribute('role', 'tablist');
  const botones = {};
  for (const clave of PESTANAS) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'formulas-subtab';
    boton.id = baseId + '-tab-' + clave;
    boton.setAttribute('role', 'tab');
    boton.setAttribute('aria-controls', paneles[clave].id);
    boton.textContent = ctx.t(clave === 'ficha' ? 'formulas.ficha' : 'formulas.historia');
    boton.addEventListener('click', () => seleccionar(clave));
    boton.addEventListener('keydown', (evento) => {
      const paso = evento.key === 'ArrowRight' ? 1 : evento.key === 'ArrowLeft' ? -1 : 0;
      if (!paso) return;
      evento.preventDefault();
      const indice = PESTANAS.indexOf(pestaña);
      const destino = PESTANAS[(indice + paso + PESTANAS.length) % PESTANAS.length];
      seleccionar(destino);
      botones[destino].focus();
    });
    paneles[clave].setAttribute('aria-labelledby', boton.id);
    botones[clave] = boton;
    subtabs.append(boton);
  }

  function pintarPestanas() {
    for (const clave of PESTANAS) {
      const activa = clave === pestaña;
      botones[clave].setAttribute('aria-selected', String(activa));
      botones[clave].tabIndex = activa ? 0 : -1;
      paneles[clave].hidden = !activa;
    }
  }

  // Solo se alterna `hidden`: el visor y los deslizadores no se reconstruyen.
  function seleccionar(clave) {
    if (clave === pestaña) return;
    pestaña = clave;
    pintarPestanas();
    actualizarUrl();
  }

  pintarPestanas();
  raiz.append(volver, titulo, ecuacion, subtabs, panelFicha, panelHistoria);
  el.replaceChildren(raiz);

  dibujar(1);

  return {
    desmontar() {
      activo = false;
      desuscribirModo();
      clearTimeout(temporizador);
      if (window.__formula && window.__formula.id === ficha.id) window.__formula = null;
    }
  };
}

export async function montar(el, ctx) {
  const ruta = leerRuta();
  let desmontar = () => {};
  try {
    if (ruta.id) {
      desmontar = await montarFicha(el, ctx, ruta.id, ruta.params);
    } else {
      await montarListado(el, ctx);
    }
  } catch (err) {
    const aviso = document.createElement('p');
    aviso.className = 'error';
    aviso.textContent = ctx.t('formulas.error') + ' ' + (err && err.message ? err.message : String(err));
    el.replaceChildren(aviso);
  }
  return { desmontar() { desmontar(); } };
}
