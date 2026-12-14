// Pestaña «Lugares»: historia de la topografía estereoscópica y relieve real en 3D.

import { cargarTexto } from '../i18n.js';
import { md, mdConMeta } from '../md.js';
import { cargarLugar, mallaDesdeGrilla, coloresRampa } from '../relieve/heightfield.js';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import { crearControlesEjes, envolverConEjes } from '../relieve/ejes-ui.js';
import { crearBarraVista } from '../relieve/barra-vista.js';
import {
  cargarRegistro, cargarCatalogoExterno, usable, fichaTerrarium, centroTeselas,
  buscarNominatim, buscarPhoton, parsearCoordenadas, formatoCoordenadas
} from '../lugares/fuentes.js';
import { cargarIndice, buscarEnIndice } from '../lugares/indice.js';
import { evaluarLicencia } from '../lugares/compuerta.js';
import { leerStl } from '../lugares/stl.js';
import * as THREE from 'three';
import '../estereo/estereo-vista.js';

const CATALOGO = 'datos/lugares/catalogo.json';
const IMAGENES = 'datos/lugares/imagenes-historia.json';
const FICHAS = 'datos/lugares/fichas/';
const LADOS = [2, 5, 10, 20, 40];
const MB = 1024 * 1024;

const fichasCache = new Map();
const grillasCache = new Map();
const nombresPaises = new Map();
let sugerenciasId = 0;

// Solo guardamos los últimos seis lugares vivos: el resto se descarta por antigüedad.
function limitarGrillasVivas() {
  const vivos = [...grillasCache.keys()].filter((clave) => clave.indexOf('vivo-') === 0);
  while (vivos.length > 6) grillasCache.delete(vivos.shift());
}

// En paralelo/cruzado cada ojo ocupa media anchura: con el llenado de mono/anaglifo
// el modelo se corta contra los bordes de cada mitad.
const llenadoSegunModo = (modo) => (modo === 'paralelo' || modo === 'cruzado') ? '0.9' : '1.5';

async function json(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('No se pudo cargar ' + url);
  return resp.json();
}

async function texto(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('No se pudo cargar ' + url);
  return resp.text();
}

async function cargarFicha(id) {
  if (!fichasCache.has(id)) {
    const tarea = json(FICHAS + id + '.json').catch((err) => {
      fichasCache.delete(id);
      throw err;
    });
    fichasCache.set(id, tarea);
  }
  return fichasCache.get(id);
}

function localizado(valor, idioma) {
  if (valor && typeof valor === 'object') return valor[idioma] || valor.es || '';
  return String(valor == null ? '' : valor);
}

function urlSegura(valor) {
  return /^https?:\/\//i.test(String(valor == null ? '' : valor).trim());
}

// El país de cada sugerencia sale del código ISO del índice; si Intl no lo conoce, va el código.
function nombrePais(codigo, idioma) {
  const pais = String(codigo == null ? '' : codigo);
  if (!pais) return '';
  try {
    if (!nombresPaises.has(idioma)) {
      nombresPaises.set(idioma, new Intl.DisplayNames([idioma], { type: 'region' }));
    }
    const nombre = nombresPaises.get(idioma).of(pais);
    return nombre && nombre !== pais ? nombre : pais;
  } catch (_) {
    return pais;
  }
}

function num(valor, decimales = 0) {
  const n = Number(valor) || 0;
  const fijo = decimales ? n.toFixed(decimales) : String(Math.round(n));
  const reducido = decimales ? fijo.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : fijo;
  const [entero, fraccion] = reducido.split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraccion ? conMiles + ',' + fraccion : conMiles;
}

function parametrosHash() {
  const corte = location.hash.indexOf('?');
  return new URLSearchParams(corte === -1 ? '' : location.hash.slice(corte + 1));
}

function linea(textoPlano) {
  const p = document.createElement('p');
  p.textContent = textoPlano;
  return p;
}

function enlace(dato, idioma = 'es') {
  const texto = localizado(dato && dato.texto, idioma);
  if (urlSegura(dato && dato.url)) {
    const a = document.createElement('a');
    a.href = dato.url;
    a.rel = 'noopener';
    a.target = '_blank';
    a.textContent = texto;
    return a;
  }
  return document.createTextNode(texto);
}

// Las etiquetas de la compuerta pueden ser claves de i18n o códigos neutros (CC BY 4.0).
function traducir(ctx, clave, valor) {
  const resultado = ctx.t(clave);
  return resultado === clave ? valor : resultado;
}

function etiquetaVeredicto(veredicto, ctx) {
  const etiqueta = (veredicto && veredicto.etiqueta) || '';
  return etiqueta.indexOf('lugares.') === 0 ? ctx.t(etiqueta) : etiqueta;
}

function nombreCuerpo(cuerpo, ctx) {
  const valor = cuerpo || '';
  return traducir(ctx, 'lugares.cuerpo.' + valor, valor);
}

function fuenteDe(ficha, registro) {
  const id = ficha && ficha.fuente_dem && ficha.fuente_dem.id;
  return ((registro && registro.fuentes) || []).find((f) => f.id === id) || null;
}

function fuentePorId(registro, id) {
  return ((registro && registro.fuentes) || []).find((f) => f.id === id) || null;
}

// Un objeto-modelo solo se abre si su licencia es libre y su fuente del registro es usable.
function modeloHabilitado(entrada, registro) {
  if (!entrada || entrada.destino !== 'objeto' || entrada.modo !== 'modelo') return false;
  if (!entrada.modelo || entrada.modelo.formato !== 'stl' || !urlSegura(entrada.modelo.url)) return false;
  const veredicto = entrada.veredicto || evaluarLicencia(entrada.licencia, { atribucion: entrada.atribucion });
  return veredicto.decision === 'libre' && usable(fuentePorId(registro, entrada.fuente));
}

function convencionDe(ficha, registro, idioma) {
  const fuente = fuenteDe(ficha, registro);
  if (fuente && fuente.referencia && fuente.referencia.coordenadas) {
    return localizado(fuente.referencia.coordenadas, idioma);
  }
  return localizado(ficha && ficha.referencia && ficha.referencia.coordenadas, idioma);
}

// 1, 2 o 5 × 10^n más cercano al objetivo (en metros).
function valorRedondo(cercano) {
  if (!(cercano > 0)) return 1;
  let mejor = 1;
  let distancia = Infinity;
  for (let exp = -2; exp <= 7; exp++) {
    for (const base of [1, 2, 5]) {
      const valor = base * 10 ** exp;
      const d = Math.abs(Math.log(valor / cercano));
      if (d < distancia) { distancia = d; mejor = valor; }
    }
  }
  return mejor;
}

function agregarFiguras(articulo, imagenes) {
  const titulos = [...articulo.querySelectorAll('h2')];
  for (const imagen of imagenes) {
    const titulo = titulos.find((n) => n.textContent.trim() === imagen.seccion);
    if (!titulo) continue;
    const figura = document.createElement('figure');
    figura.className = 'figura';
    const img = document.createElement('img');
    img.src = imagen.archivo;
    img.alt = imagen.leyenda;
    img.loading = 'lazy';
    img.decoding = 'async';
    const pie = document.createElement('figcaption');
    pie.append(document.createTextNode(imagen.leyenda));
    const credito = document.createElement('span');
    credito.className = 'figura-credito';
    credito.append(document.createTextNode(imagen.credito + ' · '));
    if (urlSegura(imagen.url)) {
      const a = document.createElement('a');
      a.href = imagen.url;
      a.rel = 'noopener';
      a.target = '_blank';
      a.textContent = imagen.licencia;
      credito.append(a);
    } else {
      credito.append(document.createTextNode(imagen.licencia || ''));
    }
    pie.append(credito);
    figura.append(img, pie);
    const siguiente = titulos[titulos.indexOf(titulo) + 1];
    if (siguiente) siguiente.before(figura);
    else articulo.append(figura);
  }
}

async function construirHistoria(ctx) {
  const fragmento = document.createDocumentFragment();
  const { texto: fuente, pendiente } = await cargarTexto('lugares-historia');
  const { html, meta } = mdConMeta(fuente);

  if (meta.estado && /borrador/i.test(String(meta.estado)) && !/class="borrador"/.test(html)) {
    const sello = document.createElement('p');
    sello.className = 'sello-borrador';
    sello.textContent = ctx.t('borrador');
    fragmento.append(sello);
  }
  if (pendiente) {
    const aviso = document.createElement('p');
    aviso.className = 'aviso';
    aviso.textContent = ctx.t('traduccion.pendiente');
    fragmento.append(aviso);
  }

  const articulo = document.createElement('article');
  articulo.className = 'texto texto--margen';
  articulo.innerHTML = html;
  fragmento.append(articulo);
  try {
    agregarFiguras(articulo, await json(IMAGENES));
  } catch (_) {
    // Sin imágenes: la historia sigue legible.
  }
  const seccion = document.createElement('section');
  seccion.className = 'lugares-historia';
  seccion.append(fragmento);
  return seccion;
}

async function construirFamilias(catalogo, ctx) {
  const contenedor = document.createElement('div');
  contenedor.className = 'lugares-familias';
  const todos = catalogo.familias.flatMap((f) => f.fichas);
  const rotulos = new Map(await Promise.all(todos.map(async (id) => {
    try {
      const ficha = await cargarFicha(id);
      return [id, localizado(ficha.titulo, ctx.idioma) || id];
    } catch (_) {
      return [id, id];
    }
  })));

  for (const familia of catalogo.familias) {
    const bloque = document.createElement('section');
    const nombre = document.createElement('h3');
    nombre.textContent = localizado(familia.titulo, ctx.idioma);
    const botones = document.createElement('div');
    botones.className = 'lugares-botones';
    for (const id of familia.fichas) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.dataset.ficha = id;
      boton.textContent = rotulos.get(id) || id;
      boton.setAttribute('aria-pressed', 'false');
      botones.append(boton);
    }
    bloque.append(nombre, botones);

    if (familia.texto_sin_superficie) {
      const nota = document.createElement('div');
      nota.className = 'lugares-nota';
      try {
        nota.innerHTML = md(await texto(familia.texto_sin_superficie));
      } catch (_) {
        // Sin texto adicional: la familia queda con sus fichas.
      }
      bloque.append(nota);
    }
    contenedor.append(bloque);
  }
  return contenedor;
}

function bloqueTitulo(ctx, clave) {
  const h = document.createElement('h3');
  h.textContent = ctx.t(clave);
  return h;
}

function selectorLado(ctx) {
  const etiqueta = document.createElement('label');
  etiqueta.className = 'lugares-campo';
  const rotulo = document.createElement('span');
  rotulo.textContent = ctx.t('lugares.ladoArea');
  const selector = document.createElement('select');
  for (const lado of LADOS) {
    const opcion = document.createElement('option');
    opcion.value = String(lado);
    opcion.textContent = num(lado) + ' km';
    selector.append(opcion);
  }
  selector.value = '10';
  etiqueta.append(rotulo, selector);
  return { etiqueta, selector };
}

function botonAccion(ctx, clave) {
  const boton = document.createElement('button');
  boton.type = 'submit';
  boton.className = 'lugares-boton';
  boton.textContent = ctx.t(clave);
  return boton;
}

function entradaEntrada(entrada, ctx, clase, modelosHabilitados) {
  if (entrada.destino === 'objeto' && entrada.modo === 'modelo' &&
      modelosHabilitados && modelosHabilitados.has(entrada.id)) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = clase || 'lugares-entrada-titulo';
    boton.dataset.objeto = entrada.id;
    boton.setAttribute('aria-pressed', 'false');
    boton.textContent = localizado(entrada.titulo, ctx.idioma) || entrada.id;
    return boton;
  }
  if (entrada.destino === 'lugar' && entrada.ficha &&
      (!entrada.veredicto || entrada.veredicto.decision === 'libre')) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = clase || 'lugares-entrada-titulo';
    boton.dataset.ficha = entrada.ficha;
    boton.setAttribute('aria-pressed', 'false');
    boton.textContent = localizado(entrada.titulo, ctx.idioma) || entrada.ficha;
    return boton;
  }
  if (urlSegura(entrada.url)) {
    const a = document.createElement('a');
    a.href = entrada.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.className = clase || 'lugares-entrada-titulo';
    a.textContent = localizado(entrada.titulo, ctx.idioma) || entrada.id;
    return a;
  }
  const span = document.createElement('span');
  span.className = clase || 'lugares-entrada-titulo';
  span.textContent = localizado(entrada.titulo, ctx.idioma) || entrada.id;
  return span;
}

function construirCatalogo(catalogoExterno, registro, ctx) {
  const seccion = document.createElement('section');
  seccion.className = 'lugares-bloque';
  seccion.append(bloqueTitulo(ctx, 'lugares.catalogo'));
  const porId = new Map((catalogoExterno.entradas || []).map((e) => [e.id, e]));
  const fuenteDeEntrada = (entrada) => fuentePorId(registro, entrada.fuente);
  const modelosHabilitados = new Set((catalogoExterno.entradas || [])
    .filter((e) => modeloHabilitado(e, registro)).map((e) => e.id));
  const entradaVisible = (entrada) => {
    // Un «lugar» abre datos: hace falta una fuente usable, tenga o no licencia propia.
    if (entrada.destino === 'lugar') return usable(fuenteDeEntrada(entrada));
    return Boolean(entrada.veredicto && entrada.veredicto.decision !== 'excluido');
  };

  for (const categoria of catalogoExterno.categorias || []) {
    const grupo = document.createElement('div');
    grupo.className = 'lugares-catalogo-grupo';
    const h4 = document.createElement('h4');
    h4.textContent = localizado(categoria.titulo, ctx.idioma);
    grupo.append(h4);

    for (const sub of categoria.subcategorias || []) {
      const bloque = document.createElement('div');
      bloque.className = 'lugares-subcat';
      const h5 = document.createElement('h5');
      h5.className = 'lugares-subcat-titulo';
      h5.textContent = localizado(sub.titulo, ctx.idioma);
      bloque.append(h5);

      const entradas = (catalogoExterno.entradas || []).filter((e) =>
        e.subcategoria === sub.id && entradaVisible(e));
      if (!entradas.length) {
        const vacio = document.createElement('p');
        vacio.className = 'lugares-vacio';
        vacio.textContent = ctx.t('lugares.proximamente');
        bloque.append(vacio);
      } else {
        const lista = document.createElement('ul');
        lista.className = 'lugares-entradas';
        for (const entrada of entradas) {
          const li = document.createElement('li');
          li.className = 'lugares-entrada';
          const cabecera = document.createElement('div');
          cabecera.className = 'lugares-entrada-cabecera';
          cabecera.append(entradaEntrada(entrada, ctx, undefined, modelosHabilitados));
          if (entrada.autor) {
            const autor = document.createElement('span');
            autor.className = 'lugares-entrada-autor';
            autor.textContent = ' ' + ctx.t('lugares.porAutor') + ' ' + entrada.autor;
            cabecera.append(autor);
          }
          if (entrada.veredicto && entrada.destino === 'objeto') {
            // Si la fuente no es usable, el modelo queda solo como fuente citada.
            const sinFuente = entrada.modo === 'modelo' && !modelosHabilitados.has(entrada.id);
            const insignia = document.createElement('span');
            insignia.className = 'licencia-insignia';
            insignia.dataset.decision = sinFuente ? 'solo_fuente' : entrada.veredicto.decision;
            insignia.textContent = sinFuente
              ? ctx.t('lugares.estado.solo_fuente')
              : etiquetaVeredicto(entrada.veredicto, ctx);
            cabecera.append(insignia);
          }
          li.append(cabecera);

          if (entrada.nota) {
            const nota = document.createElement('p');
            nota.className = 'lugares-entrada-nota';
            nota.textContent = localizado(entrada.nota, ctx.idioma);
            li.append(nota);
          }
          if (entrada.verificado) {
            const fecha = document.createElement('p');
            fecha.className = 'lugares-entrada-verificado';
            fecha.textContent = ctx.t('lugares.verificado') + ': ' + entrada.verificado;
            li.append(fecha);
          }
          if (Array.isArray(entrada.enlaces) && entrada.enlaces.length) {
            const otros = document.createElement('p');
            otros.className = 'lugares-ver-tambien';
            otros.append(document.createTextNode(ctx.t('lugares.verTambien') + ': '));
            let primero = true;
            for (const id of entrada.enlaces) {
              const otra = porId.get(id);
              if (!otra || !entradaVisible(otra)) continue;
              if (!primero) otros.append(document.createTextNode(' · '));
              otros.append(entradaEntrada(otra, ctx, 'lugares-ver-tambien-enlace', modelosHabilitados));
              primero = false;
            }
            if (!primero) li.append(otros);
          }
          lista.append(li);
        }
        bloque.append(lista);
      }
      grupo.append(bloque);
    }
    seccion.append(grupo);
  }

  // Licencia de los textos y las fichas del catálogo, con su enlace.
  if (catalogoExterno.licencia_textos) {
    const licencia = document.createElement('p');
    licencia.className = 'lugares-atribucion';
    licencia.append(enlace({
      texto: localizado(catalogoExterno.licencia_textos, ctx.idioma),
      url: catalogoExterno.licencia_textos.url
    }, ctx.idioma));
    seccion.append(licencia);
  }
  return seccion;
}

function construirBusqueda(fuente, fuenteElevacion, ctx, abrirTransitoria, fuenteRespaldo, fuenteIndice) {
  const seccion = document.createElement('section');
  seccion.className = 'lugares-bloque';
  seccion.append(bloqueTitulo(ctx, 'lugares.buscarTitulo'));

  const sinElevacion = !usable(fuenteElevacion);
  const indiceUtilizable = usable(fuenteIndice) &&
    typeof fuenteIndice.archivo === 'string' && fuenteIndice.archivo.trim() !== '' && !sinElevacion;
  const idSugerencias = 'lugares-sugerencias-' + (++sugerenciasId);

  const formulario = document.createElement('form');
  formulario.className = 'lugares-form';
  const campo = document.createElement('label');
  campo.className = 'lugares-campo';
  const rotulo = document.createElement('span');
  rotulo.textContent = ctx.t('lugares.buscarEtiqueta');
  const entrada = document.createElement('input');
  entrada.type = 'text';
  entrada.name = 'q';
  entrada.autocomplete = 'off';
  if (indiceUtilizable) {
    entrada.setAttribute('role', 'combobox');
    entrada.setAttribute('aria-expanded', 'false');
    entrada.setAttribute('aria-controls', idSugerencias);
    entrada.setAttribute('aria-autocomplete', 'list');
  }
  campo.append(rotulo, entrada);
  const lado = selectorLado(ctx);
  formulario.append(campo, lado.etiqueta, botonAccion(ctx, 'lugares.buscar'));

  const estado = document.createElement('p');
  estado.className = 'lugares-estado';
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');
  const resultados = document.createElement('ul');
  resultados.className = 'lugares-resultados';

  const creditos = document.createElement('p');
  creditos.className = 'lugares-atribucion';
  creditos.id = 'lugares-aviso-nominatim';
  creditos.append(document.createTextNode(ctx.t('lugares.avisoNominatim')));
  for (const dato of (fuente && fuente.atribucion) || []) {
    if (creditos.childNodes.length) creditos.append(document.createTextNode(' · '));
    creditos.append(enlace(dato, ctx.idioma));
  }
  if (fuente && urlSegura(fuente.politica)) {
    const politica = document.createElement('a');
    politica.href = fuente.politica;
    politica.target = '_blank';
    politica.rel = 'noopener';
    politica.textContent = ctx.t('lugares.politicaUso');
    if (creditos.childNodes.length) creditos.append(document.createTextNode(' · '));
    creditos.append(politica);
  }

  // Misma información para el respaldo: el texto y el enlace salen del registro.
  const creditosPhoton = document.createElement('p');
  creditosPhoton.className = 'lugares-atribucion';
  creditosPhoton.id = 'lugares-aviso-photon';
  creditosPhoton.hidden = true;
  for (const dato of (fuenteRespaldo && fuenteRespaldo.atribucion) || []) {
    if (creditosPhoton.childNodes.length) creditosPhoton.append(document.createTextNode(' · '));
    creditosPhoton.append(enlace(dato, ctx.idioma));
  }
  if (fuenteRespaldo && urlSegura(fuenteRespaldo.politica)) {
    const politica = document.createElement('a');
    politica.href = fuenteRespaldo.politica;
    politica.target = '_blank';
    politica.rel = 'noopener';
    politica.textContent = ctx.t('lugares.politicaUso');
    if (creditosPhoton.childNodes.length) creditosPhoton.append(document.createTextNode(' · '));
    creditosPhoton.append(politica);
  }

  function alternarCreditos(servicio) {
    creditos.hidden = servicio !== 'nominatim';
    creditosPhoton.hidden = servicio !== 'photon';
    entrada.setAttribute('aria-describedby', servicio === 'photon' ? creditosPhoton.id : creditos.id);
  }

  // El autocompletado vive debajo del campo y solo consulta el índice local.
  let lista = null;
  let sugerencias = [];
  let marcada = -1;
  let control = null;
  let tareaIndice = null;
  let turnoSugerencias = 0;
  let temporizador = null;

  if (indiceUtilizable) {
    const envoltorio = document.createElement('div');
    envoltorio.className = 'lugares-sugerencias';
    lista = document.createElement('ul');
    lista.id = idSugerencias;
    lista.className = 'lugares-sugerencias-lista';
    lista.setAttribute('role', 'listbox');
    lista.setAttribute('aria-label', ctx.t('lugares.sugerencias'));
    lista.hidden = true;
    const creditoIndice = document.createElement('p');
    creditoIndice.className = 'lugares-atribucion lugares-sugerencias-atribucion';
    for (const dato of (fuenteIndice.atribucion || [])) {
      if (creditoIndice.childNodes.length) creditoIndice.append(document.createTextNode(' · '));
      creditoIndice.append(enlace(dato, ctx.idioma));
    }
    envoltorio.append(lista, creditoIndice);
    formulario.append(envoltorio);
  }

  function vaciarSugerencias() {
    sugerencias = [];
    marcada = -1;
    if (lista) {
      lista.replaceChildren();
      lista.hidden = true;
    }
    entrada.setAttribute('aria-expanded', 'false');
    entrada.removeAttribute('aria-activedescendant');
  }

  function cerrarSugerencias() {
    ++turnoSugerencias;
    clearTimeout(temporizador);
    vaciarSugerencias();
  }

  // Elegir una sugerencia corta la búsqueda en curso y descarta estado y resultados viejos.
  function cancelarBusqueda() {
    if (!control) return;
    control.abort();
    control = null;
    estado.textContent = '';
    resultados.replaceChildren();
  }

  function marcar(indice) {
    if (!lista || !sugerencias.length) return;
    marcada = (indice + sugerencias.length) % sugerencias.length;
    for (const opcion of lista.children) {
      const activa = Number(opcion.dataset.indice) === marcada;
      opcion.setAttribute('aria-selected', String(activa));
      opcion.classList.toggle('lugares-sugerencia-activa', activa);
    }
    entrada.setAttribute('aria-activedescendant', idSugerencias + '-opcion-' + marcada);
    if (lista.children[marcada].scrollIntoView) lista.children[marcada].scrollIntoView({ block: 'nearest' });
  }

  function pintarSugerencias(datos) {
    sugerencias = datos;
    marcada = -1;
    lista.replaceChildren();
    for (let i = 0; i < datos.length; i++) {
      const dato = datos[i];
      const opcion = document.createElement('li');
      opcion.className = 'lugares-sugerencia';
      opcion.id = idSugerencias + '-opcion-' + i;
      opcion.setAttribute('role', 'option');
      opcion.setAttribute('aria-selected', 'false');
      opcion.dataset.indice = String(i);
      opcion.textContent = [dato.nombre, dato.region, nombrePais(dato.pais, ctx.idioma)]
        .filter(Boolean).join(', ');
      lista.append(opcion);
    }
    lista.hidden = !datos.length;
    entrada.setAttribute('aria-expanded', String(datos.length > 0));
    entrada.removeAttribute('aria-activedescendant');
  }

  function elegir(indice) {
    const dato = sugerencias[indice];
    if (!dato || sinElevacion) return;
    cancelarBusqueda();
    cerrarSugerencias();
    const ladoKm = Number(lado.selector.value);
    const centro = centroTeselas(dato.lat, dato.lon);
    const ficha = fichaTerrarium(fuenteElevacion, { ...centro, ladoKm, titulo: dato.nombre });
    for (const datoAtribucion of (fuenteIndice.atribucion || [])) {
      if (!ficha.atribucion.some((a) => a.url === datoAtribucion.url)) {
        ficha.atribucion.push(datoAtribucion);
      }
    }
    abrirTransitoria(ficha, { ...centro, lado: ladoKm }, true);
  }

  if (indiceUtilizable) {
    entrada.addEventListener('input', () => {
      const texto = entrada.value.trim();
      const turno = ++turnoSugerencias;
      clearTimeout(temporizador);
      if (texto.length < 2) {
        vaciarSugerencias();
        return;
      }
      temporizador = setTimeout(async () => {
        try {
          if (!tareaIndice) {
            tareaIndice = cargarIndice(fuenteIndice.archivo).catch((err) => {
              tareaIndice = null;
              throw err;
            });
          }
          const indice = await tareaIndice;
          if (turno !== turnoSugerencias) return;
          const limite = Number(fuenteIndice.limite && fuenteIndice.limite.resultados) || 8;
          pintarSugerencias(buscarEnIndice(indice, texto, { limite }));
        } catch (_) {
          if (turno === turnoSugerencias) vaciarSugerencias();
        }
      }, 120);
    });

    entrada.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        marcar(marcada + 1);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        marcar(marcada - 1);
      } else if (ev.key === 'Escape') {
        if (lista.hidden && !entrada.hasAttribute('aria-activedescendant')) return;
        ev.preventDefault();
        cerrarSugerencias();
      } else if (ev.key === 'Enter' && marcada >= 0) {
        ev.preventDefault();
        elegir(marcada);
      }
    });

    lista.addEventListener('mousedown', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('[data-indice]')) ev.preventDefault();
    });
    lista.addEventListener('click', (ev) => {
      const opcion = ev.target && ev.target.closest ? ev.target.closest('[data-indice]') : null;
      if (!opcion || !lista.contains(opcion)) return;
      elegir(Number(opcion.dataset.indice));
    });
    // El foco puede ir al botón de búsqueda o fuera del formulario: se cierra la lista.
    formulario.addEventListener('focusout', (ev) => {
      const destino = ev.relatedTarget;
      if (destino && (entrada.contains(destino) || (lista && lista.contains(destino)))) return;
      cerrarSugerencias();
    });
  }

  alternarCreditos(usable(fuente) ? 'nominatim' : 'photon');
  seccion.append(formulario, creditos, creditosPhoton, estado, resultados);

  formulario.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const mio = new AbortController();
    if (control) control.abort();
    control = mio;
    const consulta = entrada.value.trim();
    resultados.replaceChildren();
    if (indiceUtilizable) cerrarSugerencias();
    if (!consulta) {
      estado.textContent = ctx.t('lugares.consultaVacia');
      return;
    }
    if (sinElevacion) {
      estado.textContent = ctx.t('lugares.sinElevacion');
      return;
    }
    // Primero las coordenadas: se abren directo, sin consultar ningún servicio.
    const coords = parsearCoordenadas(consulta);
    if (coords) {
      const centro = centroTeselas(coords.lat, coords.lon);
      const ladoKm = Number(lado.selector.value);
      const ficha = fichaTerrarium(fuenteElevacion, {
        ...centro, ladoKm, titulo: formatoCoordenadas(centro.lat, centro.lon, ctx.idioma)
      });
      abrirTransitoria(ficha, { ...centro, lado: ladoKm }, true);
      estado.textContent = '';
      return;
    }

    const hayBusqueda = usable(fuente);
    const hayRespaldo = usable(fuenteRespaldo);
    if (!hayBusqueda && !hayRespaldo) {
      estado.textContent = ctx.t('lugares.busquedaNoDisponible');
      return;
    }
    estado.textContent = ctx.t('lugares.buscando');
    let datos = [];
    let servicio = '';
    let fallo = false;
    try {
      if (hayBusqueda) {
        try {
          datos = await buscarNominatim(fuente, consulta, { idioma: ctx.idioma, senal: mio.signal });
          if (control !== mio || mio.signal.aborted) return;
          if (datos.length) servicio = 'nominatim';
        } catch (err) {
          if (control !== mio || mio.signal.aborted) return;
          fallo = true;
          datos = [];
        }
      }
      if (!servicio && hayRespaldo) {
        datos = await buscarPhoton(fuenteRespaldo, consulta, { idioma: ctx.idioma, senal: mio.signal });
        if (control !== mio || mio.signal.aborted) return;
        servicio = 'photon';
      }
      if (control !== mio || mio.signal.aborted) return;
      if (!datos.length) {
        if (servicio) {
          alternarCreditos(servicio);
          estado.textContent = ctx.t('lugares.sinResultados') + ' ' + ctx.t('lugares.servicio.' + servicio);
        } else {
          estado.textContent = fallo ? ctx.t('lugares.busquedaNoDisponible') : ctx.t('lugares.sinResultados');
        }
        return;
      }

      alternarCreditos(servicio);
      estado.textContent = (datos.length === 1 ? ctx.t('lugares.resultadoUno')
        : ctx.t('lugares.resultados').replace('{n}', String(datos.length))) +
        ' ' + ctx.t('lugares.servicio.' + servicio);
      const fuenteServicio = servicio === 'photon' ? fuenteRespaldo : fuente;
      const limite = Math.max(1, Number(fuenteServicio.limite && fuenteServicio.limite.resultados) || 5);
      for (const dato of datos.slice(0, limite)) {
        const li = document.createElement('li');
        li.className = 'lugares-resultado';
        const nombre = document.createElement('span');
        nombre.className = 'lugares-resultado-nombre';
        nombre.textContent = dato.nombre;
        const tipo = document.createElement('span');
        tipo.className = 'lugares-resultado-tipo';
        tipo.textContent = dato.tipo;
        const ver = document.createElement('button');
        ver.type = 'button';
        ver.className = 'lugares-boton';
        ver.textContent = ctx.t('lugares.verEnEstereo');
        ver.setAttribute('aria-label', ctx.t('lugares.verEnEstereo') + ': ' + dato.nombre);
        ver.addEventListener('click', () => {
          const ladoKm = Number(lado.selector.value);
          const centro = centroTeselas(dato.lat, dato.lon);
          const ficha = fichaTerrarium(fuenteElevacion, { ...centro, ladoKm, titulo: dato.nombre });
          for (const datoAtribucion of (fuenteServicio.atribucion || [])) {
            if (!ficha.atribucion.some((a) => a.url === datoAtribucion.url)) {
              ficha.atribucion.push(datoAtribucion);
            }
          }
          abrirTransitoria(ficha, { ...centro, lado: ladoKm }, true);
        });
        li.append(nombre, tipo, ver);
        resultados.append(li);
      }
    } catch (err) {
      if (control !== mio || mio.signal.aborted) return;
      estado.textContent = ctx.t('lugares.busquedaNoDisponible');
    }
  });

  if (!usable(fuente) && !usable(fuenteRespaldo)) estado.textContent = ctx.t('lugares.busquedaNoDisponible');
  else if (sinElevacion) estado.textContent = ctx.t('lugares.sinElevacion');
  return {
    seccion,
    limpiar() {
      cancelarBusqueda();
      if (indiceUtilizable) cerrarSugerencias();
    }
  };
}

function construirCoordenadas(fuente, ctx, abrirTransitoria) {
  const seccion = document.createElement('section');
  seccion.className = 'lugares-bloque';
  seccion.append(bloqueTitulo(ctx, 'lugares.porCoordenadas'));

  const formulario = document.createElement('form');
  formulario.className = 'lugares-form';
  const campo = document.createElement('label');
  campo.className = 'lugares-campo';
  const rotulo = document.createElement('span');
  rotulo.textContent = ctx.t('lugares.coordenadasEtiqueta');
  const entrada = document.createElement('input');
  entrada.type = 'text';
  entrada.name = 'coordenadas';
  entrada.placeholder = '-27.6087, -61.6848';
  campo.append(rotulo, entrada);
  const lado = selectorLado(ctx);
  const boton = botonAccion(ctx, 'lugares.verEnEstereo');
  if (!usable(fuente)) boton.disabled = true;
  formulario.append(campo, lado.etiqueta, boton);

  const error = document.createElement('p');
  error.className = 'lugares-coordenadas-error';
  error.id = 'lugares-coordenadas-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;
  function limpiarError() {
    error.textContent = '';
    error.hidden = true;
    entrada.removeAttribute('aria-invalid');
    entrada.removeAttribute('aria-describedby');
  }
  entrada.addEventListener('input', () => {
    if (entrada.getAttribute('aria-invalid') === 'true') limpiarError();
  });
  const partes = [formulario];
  const textoConvencion = localizado(fuente && fuente.referencia && fuente.referencia.coordenadas, ctx.idioma);
  if (textoConvencion) {
    const convencion = document.createElement('p');
    convencion.className = 'lugares-atribucion';
    convencion.textContent = ctx.t('lugares.coordenadasConvencion') + ': ' + textoConvencion;
    partes.push(convencion);
  }
  if (!usable(fuente)) {
    const aviso = document.createElement('p');
    aviso.className = 'lugares-estado';
    aviso.textContent = ctx.t('lugares.sinElevacion');
    partes.push(aviso);
  }
  partes.push(error);
  seccion.append(...partes);

  formulario.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!usable(fuente)) return;
    const coords = parsearCoordenadas(entrada.value);
    if (!coords) {
      error.textContent = ctx.t('lugares.coordenadasError');
      error.hidden = false;
      entrada.setAttribute('aria-invalid', 'true');
      entrada.setAttribute('aria-describedby', error.id);
      return;
    }
    limpiarError();
    const centro = centroTeselas(coords.lat, coords.lon);
    const ladoKm = Number(lado.selector.value);
    const ficha = fichaTerrarium(fuente, {
      ...centro, ladoKm, titulo: formatoCoordenadas(centro.lat, centro.lon, ctx.idioma)
    });
    abrirTransitoria(ficha, { ...centro, lado: ladoKm }, true);
  });
  return seccion;
}

function construirTablaFuentes(registro, ctx) {
  const seccion = document.createElement('section');
  seccion.className = 'lugares-bloque';
  seccion.append(bloqueTitulo(ctx, 'lugares.fuentesDatos'));

  const envoltorio = document.createElement('div');
  envoltorio.className = 'lugares-tabla-wrap';
  const tabla = document.createElement('table');
  tabla.className = 'lugares-tabla-fuentes';
  const cabecera = document.createElement('thead');
  const filaCabecera = document.createElement('tr');
  for (const clave of ['lugares.colNombre', 'lugares.colCuerpos', 'lugares.colAcceso',
    'lugares.colLicencia', 'lugares.colEstado', 'lugares.colVerificado']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = ctx.t(clave);
    filaCabecera.append(th);
  }
  cabecera.append(filaCabecera);

  const cuerpo = document.createElement('tbody');
  for (const fuente of (registro && registro.fuentes) || []) {
    const tr = document.createElement('tr');
    const nombre = document.createElement('td');
    nombre.textContent = fuente.nombre || fuente.id;
    const cuerpos = document.createElement('td');
    cuerpos.textContent = (fuente.cuerpos || []).map((cuerpo) => nombreCuerpo(cuerpo, ctx)).join(', ');
    const acceso = document.createElement('td');
    acceso.textContent = traducir(ctx, 'lugares.acceso.' + fuente.acceso, fuente.acceso || '');
    const licencia = document.createElement('td');
    const insignia = document.createElement('span');
    insignia.className = 'licencia-insignia';
    insignia.dataset.decision = fuente.veredicto ? fuente.veredicto.decision : 'excluido';
    insignia.textContent = etiquetaVeredicto(fuente.veredicto, ctx) ||
      localizado(fuente.licencia && fuente.licencia.texto, ctx.idioma) ||
      (fuente.licencia && fuente.licencia.spdx) || '';
    licencia.append(insignia);
    const estado = document.createElement('td');
    const decision = fuente.veredicto ? fuente.veredicto.decision : 'excluido';
    estado.textContent = ctx.t('lugares.estado.' + decision);
    estado.dataset.decision = decision;
    const verificado = document.createElement('td');
    verificado.textContent = fuente.verificado || '—';
    tr.append(nombre, cuerpos, acceso, licencia, estado, verificado);
    cuerpo.append(tr);
  }
  tabla.append(cabecera, cuerpo);
  envoltorio.append(tabla);
  seccion.append(envoltorio);
  return seccion;
}

function construirPanel(ficha, grilla, ctx, estado, registro) {
  const panel = document.createElement('section');
  panel.className = 'lugar-panel';

  const titulo = document.createElement('h3');
  titulo.textContent = localizado(ficha.titulo, ctx.idioma);
  const resumen = document.createElement('p');
  resumen.className = 'lugar-resumen';
  resumen.textContent = localizado(ficha.resumen, ctx.idioma);

  const control = document.createElement('div');
  control.className = 'lugar-control';
  const etiqueta = document.createElement('label');
  const entrada = document.createElement('input');
  const idControl = 'exageracion-' + ficha.id;
  entrada.type = 'range';
  entrada.id = idControl;
  entrada.min = String(ficha.exageracion.min);
  entrada.max = String(ficha.exageracion.max);
  entrada.step = String(ficha.exageracion.paso);
  entrada.value = String(estado.exageracion);
  etiqueta.htmlFor = idControl;
  const valor = document.createElement('output');
  valor.htmlFor = idControl;
  valor.textContent = '×' + num(estado.exageracion, 1);
  etiqueta.append(document.createTextNode(ctx.t('lugares.exageracion') + ' '), valor);
  control.append(etiqueta, entrada);

  const figura = document.createElement('figure');
  figura.className = 'lugar-figura';
  const vista = document.createElement('estereo-vista');
  vista.setAttribute('tipo', 'escena');
  vista.setAttribute('zoom', '');
  vista.setAttribute('alt', localizado(ficha.titulo, ctx.idioma));
  vista.setAttribute('llenado', llenadoSegunModo(leerModo()));
  vista.setAttribute('elevacion', '35');
  const anchoM = grilla.ancho * grilla.celdaX;
  const altoM = grilla.alto * grilla.celdaY;
  const unidadHorizontal = Math.max(anchoM, altoM) >= 5000 ? 'km' : 'm';
  const factorHorizontal = unidadHorizontal === 'km' ? 1000 : 1;
  const reconstruir = () => {
    if (!estado.activo) return;
    vista.escena = (THREE) => {
      const malla = mallaDesdeGrilla(THREE, grilla, {
        exageracion: estado.exageracion,
        rampa: ficha.rampa || 'hipsometrica'
      });
      return envolverConEjes(THREE, malla, {
        rango: { x: [0, anchoM], y: [0, altoM], z: [grilla.min, grilla.max] },
        rotulos: {
          x: { nombre: 'x' },
          y: { nombre: 'y' },
          z: { nombre: ctx.idioma === 'en' ? 'height' : 'altura' }
        },
        unidades: { x: unidadHorizontal, y: unidadHorizontal, z: 'm' },
        factor: { x: factorHorizontal, y: factorHorizontal, z: 1 },
        nota: '×' + estado.exageracion.toLocaleString(ctx.idioma === 'en' ? 'en' : 'es-AR', { maximumFractionDigits: 1 }),
        idioma: ctx.idioma
      });
    };
  };
  reconstruir();

  // El pie sale de la figura: queda debajo del texto como parte de la explicación.
  const pie = document.createElement('div');
  pie.className = 'lugar-pie';
  const exageracion = linea(ctx.t('lugares.exageracion') + ' ');
  const exageracionValor = document.createElement('span');
  exageracionValor.textContent = '×' + num(estado.exageracion, 1);
  exageracion.append(exageracionValor);
  const anchoKm = anchoM / 1000;
  const altoKm = altoM / 1000;
  const crs = ficha.crs || {};
  // Los textos fijos en castellano se traducen en la vista; los JSON no se tocan.
  const traducirCrs = (valor) => String(localizado(valor, ctx.idioma))
    .replace('plano métrico local', traducir(ctx, 'lugares.crs.plano_metrico_local', 'plano métrico local'))
    .replace('teselas web', traducir(ctx, 'lugares.crs.teselas_web', 'teselas web'));
  const origen = traducirCrs(crs.origen);
  const visor = traducirCrs(crs.visor);
  const sistema = crs.utm || (origen ? origen + (visor ? ' · ' + visor : '') : '');
  pie.append(
    exageracion,
    linea(ctx.t('lugares.altMin') + ': ' + num(grilla.min) + ' m · ' + ctx.t('lugares.altMax') + ': ' + num(grilla.max) + ' m'),
    linea(ctx.t('lugares.area') + ': ' + num(anchoKm, 1) + ' × ' + num(altoKm, 1) + ' km · ' +
      ctx.t('lugares.celda') + ': ' + num(grilla.celdaX, 1) + ' × ' + num(grilla.celdaY, 1) + ' m'),
    linea(ctx.t('lugares.cuerpo') + ': ' + nombreCuerpo(ficha.cuerpo, ctx) + ' · ' + ctx.t('lugares.sistema') + ': ' + sistema),
    linea(ctx.t('lugares.relieve') + ': ' + num(grilla.max - grilla.min) + ' m ' +
      ctx.t('lugares.desnivel') + ' ' + num(Math.max(anchoKm, altoKm), 1) + ' km')
  );

  // Centro y convención de coordenadas de la fuente.
  let centro = ficha.centro_lonlat;
  if (!Array.isArray(centro) && Array.isArray(ficha.bbox) && ficha.bbox.length === 4) {
    centro = [(ficha.bbox[0] + ficha.bbox[2]) / 2, (ficha.bbox[1] + ficha.bbox[3]) / 2];
  }
  if (Array.isArray(centro) && centro.length >= 2) {
    const lon = Number(centro[0]);
    const lat = Number(centro[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const textoCentro = ficha.cuerpo && ficha.cuerpo !== 'Tierra'
        ? lat + ', ' + lon
        : formatoCoordenadas(lat, lon, ctx.idioma);
      const centroLinea = linea(ctx.t('lugares.centro') + ': ' + textoCentro);
      const convencion = convencionDe(ficha, registro, ctx.idioma);
      if (convencion) {
        centroLinea.append(document.createTextNode(' · ' + ctx.t('lugares.convencion') + ': ' + convencion));
      }
      pie.append(centroLinea);
    }
  }

  // Regla que representa todo el ancho del área y una barra con una medida redonda.
  const medidaM = valorRedondo(anchoM / 4);
  const fraccion = anchoM > 0 ? Math.min(1, medidaM / anchoM) : 1;
  const enKm = medidaM >= 1000;
  const escalaValor = enKm ? medidaM / 1000 : medidaM;
  const escala = document.createElement('div');
  escala.className = 'lugar-escala';
  const regla = document.createElement('div');
  regla.className = 'lugar-escala-regla';
  const barra = document.createElement('div');
  barra.className = 'lugar-escala-barra';
  barra.style.width = (fraccion * 100).toFixed(2) + '%';
  regla.append(barra);
  const rotuloEscala = document.createElement('span');
  rotuloEscala.className = 'lugar-escala-rotulo';
  rotuloEscala.textContent = ctx.t('lugares.escala') + ': ' + num(escalaValor, enKm && escalaValor < 10 ? 1 : 0) +
    ' ' + (enKm ? 'km' : 'm') + ' · ' + ctx.t('lugares.anchoArea') + ' ' + num(anchoKm, 1) + ' km';
  escala.append(regla, rotuloEscala);
  pie.append(escala);

  // Gradiente de la rampa con extremos de altura y datum vertical de la fuente.
  const alturas = document.createElement('div');
  alturas.className = 'lugar-alturas';
  const rotuloAlturas = document.createElement('span');
  rotuloAlturas.textContent = ctx.t('lugares.alturas');
  const gradiente = document.createElement('div');
  gradiente.className = 'lugar-alturas-gradiente';
  gradiente.style.background = 'linear-gradient(to right, ' + coloresRampa(ficha.rampa)
    .map(([t, color]) => '#' + color.toString(16).padStart(6, '0') + ' ' + Math.round(t * 100) + '%')
    .join(', ') + ')';
  const extremos = document.createElement('div');
  extremos.className = 'lugar-alturas-extremos';
  const minimo = document.createElement('span');
  minimo.textContent = num(grilla.min) + ' m';
  const maximo = document.createElement('span');
  maximo.textContent = num(grilla.max) + ' m';
  extremos.append(minimo, maximo);
  alturas.append(rotuloAlturas, gradiente, extremos);
  pie.append(alturas);

  const fuente = fuenteDe(ficha, registro);
  const datum = fuente && fuente.referencia && fuente.referencia.datum_vertical;
  if (datum) {
    const referencia = linea(ctx.t('lugares.referenciaAlturas') + ': ');
    referencia.append(enlace({ texto: localizado(datum, ctx.idioma), url: datum.url }, ctx.idioma));
    pie.append(referencia);
  }
  if (Array.isArray(grilla.fuentesTeselas) && grilla.fuentesTeselas.length) {
    pie.append(linea(ctx.t('lugares.teselas') + ': ' + grilla.fuentesTeselas.join(' · ')));
  }
  if (Array.isArray(ficha.enlaces) && ficha.enlaces.length) {
    const verTambien = linea(ctx.t('lugares.verTambien') + ': ');
    ficha.enlaces.forEach((dato, i) => {
      if (i) verTambien.append(document.createTextNode(' · '));
      verTambien.append(enlace(dato, ctx.idioma));
    });
    pie.append(verTambien);
  }

  const atribucion = (Array.isArray(ficha.atribucion) && ficha.atribucion.length)
    ? ficha.atribucion
    : ((fuente && fuente.atribucion) || []);
  if (atribucion.length) {
    const fuentes = linea(ctx.t('lugares.fuentes') + ': ');
    atribucion.forEach((dato, i) => {
      if (i) fuentes.append(document.createTextNode(' · '));
      fuentes.append(enlace(dato, ctx.idioma));
    });
    pie.append(fuentes);
  }

  const licencia = ficha.licencia || {};
  pie.append(linea(
    ctx.t('lugares.ficha') + ': ' + (licencia.ficha || '') + ' · ' +
    ctx.t('lugares.codigo') + ': ' + (licencia.codigo || '') +
    (licencia.datos ? ' · ' + ctx.t('lugares.datos') + ': ' + licencia.datos : '')
  ));

  const sincronizar = () => {
    estado.exageracion = Number(entrada.value);
    valor.textContent = '×' + num(estado.exageracion, 1);
    exageracionValor.textContent = valor.textContent;
    if (window.__lugar && window.__lugar.id === ficha.id) window.__lugar.exageracion = estado.exageracion;
  };
  entrada.addEventListener('input', sincronizar);
  entrada.addEventListener('change', () => {
    sincronizar();
    reconstruir();
  });

  // En todos los anchos: título y resumen compactos arriba; después el visor con su barra y ejes, control y pie.
  figura.append(vista);
  const barraVista = crearBarraVista(ctx, () => vista, ficha.id);
  panel.append(titulo, resumen, figura, barraVista, crearControlesEjes(ctx, reconstruir), control, pie);
  return panel;
}

// Panel de un objeto-modelo: acá no hay relieve, sino un STL que se baja al pedirlo.
function construirPanelObjeto(entrada, ctx, registro) {
  const panel = document.createElement('section');
  panel.className = 'lugar-panel';

  const titulo = document.createElement('h3');
  titulo.textContent = localizado(entrada.titulo, ctx.idioma);
  panel.append(titulo);

  if (entrada.nota) {
    const nota = document.createElement('p');
    nota.className = 'lugar-resumen';
    nota.textContent = localizado(entrada.nota, ctx.idioma);
    panel.append(nota);
  }

  const tamano = ((Number(entrada.modelo && entrada.modelo.bytes) || 0) / MB)
    .toLocaleString(ctx.idioma === 'en' ? 'en' : 'es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  panel.append(linea(ctx.t('lugares.tamanoModelo').replace('{n}', tamano)));

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'lugares-boton';
  boton.textContent = ctx.t('lugares.cargarModelo').replace('{n}', tamano);
  const progreso = document.createElement('p');
  progreso.className = 'lugares-cargando';
  progreso.setAttribute('role', 'status');
  progreso.setAttribute('aria-live', 'polite');
  progreso.hidden = true;
  const figura = document.createElement('figure');
  figura.className = 'lugar-figura';

  const pie = document.createElement('div');
  pie.className = 'lugar-pie';
  const veredicto = entrada.veredicto || evaluarLicencia(entrada.licencia, { atribucion: entrada.atribucion });
  pie.append(linea(ctx.t('lugares.colLicencia') + ': ' + etiquetaVeredicto(veredicto, ctx)));

  if (urlSegura(entrada.pagina)) {
    const paginaLinea = linea('');
    const enlacePagina = document.createElement('a');
    enlacePagina.href = entrada.pagina;
    enlacePagina.rel = 'noopener';
    enlacePagina.target = '_blank';
    enlacePagina.textContent = ctx.t('lugares.paginaOrigen');
    paginaLinea.append(enlacePagina);
    pie.append(paginaLinea);
  }

  const fuente = fuentePorId(registro, entrada.fuente);
  const atribucion = (fuente && fuente.atribucion) || [];
  if (atribucion.length) {
    const fuentes = linea(ctx.t('lugares.fuentes') + ': ');
    atribucion.forEach((dato, i) => {
      if (i) fuentes.append(document.createTextNode(' · '));
      fuentes.append(enlace(dato, ctx.idioma));
    });
    pie.append(fuentes);
  }

  if (urlSegura(entrada.modelo && entrada.modelo.url)) {
    const archivo = linea('');
    const enlaceArchivo = document.createElement('a');
    enlaceArchivo.href = entrada.modelo.url;
    enlaceArchivo.rel = 'noopener';
    enlaceArchivo.target = '_blank';
    enlaceArchivo.textContent = ctx.t('lugares.archivoModelo');
    archivo.append(enlaceArchivo);
    pie.append(archivo);
  }

  panel.append(boton, progreso, figura, pie);
  return { panel, boton, progreso, figura };
}

export async function montar(el, ctx) {
  const raiz = document.createElement('div');
  raiz.className = 'lugares';

  const seccion3d = document.createElement('section');
  seccion3d.className = 'lugares-3d';
  const titulo3d = document.createElement('h2');
  titulo3d.className = 'lugares-titulo-3d';
  titulo3d.textContent = ctx.t('lugares.titulo3d');

  const tablist = document.createElement('div');
  tablist.className = 'lugares-subtabs';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', ctx.t('lugares.titulo3d'));
  const crearSubtab = (id, clave, controlado, seleccionada) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'lugares-subtab';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', controlado);
    b.setAttribute('aria-selected', String(seleccionada));
    b.tabIndex = seleccionada ? 0 : -1;
    b.textContent = ctx.t(clave);
    return b;
  };
  const tabEjemplos = crearSubtab('lugares-tab-ejemplos', 'lugares.tabEjemplos', 'lugares-panel-ejemplos', true);
  const tabFuentes = crearSubtab('lugares-tab-fuentes', 'lugares.tabFuentes', 'lugares-panel-fuentes', false);
  tablist.append(tabEjemplos, tabFuentes);

  const panelEjemplos = document.createElement('div');
  panelEjemplos.className = 'lugares-subpanel';
  panelEjemplos.id = 'lugares-panel-ejemplos';
  panelEjemplos.setAttribute('role', 'tabpanel');
  panelEjemplos.setAttribute('aria-labelledby', tabEjemplos.id);
  const panelFuentes = document.createElement('div');
  panelFuentes.className = 'lugares-subpanel';
  panelFuentes.id = 'lugares-panel-fuentes';
  panelFuentes.setAttribute('role', 'tabpanel');
  panelFuentes.setAttribute('aria-labelledby', tabFuentes.id);
  panelFuentes.hidden = true;
  seccion3d.append(tablist, panelEjemplos, panelFuentes);

  const panel = document.createElement('section');
  panel.className = 'lugar-panel';
  // Orden: título, panel estéreo, subpestañas y (al final) la historia.
  raiz.append(titulo3d, panel, seccion3d);
  el.replaceChildren(raiz);

  const pestanas = [
    { nombre: 'ejemplos', boton: tabEjemplos, panel: panelEjemplos },
    { nombre: 'fuentes', boton: tabFuentes, panel: panelFuentes }
  ];
  function activarPestana(nombre, enfocar = false) {
    for (const p of pestanas) {
      const seleccionada = p.nombre === nombre;
      p.boton.setAttribute('aria-selected', String(seleccionada));
      p.boton.tabIndex = seleccionada ? 0 : -1;
      p.panel.hidden = !seleccionada;
      if (seleccionada && enfocar) p.boton.focus();
    }
  }

  for (const p of pestanas) {
    p.boton.addEventListener('click', () => activarPestana(p.nombre));
    p.boton.addEventListener('keydown', (ev) => {
      const i = pestanas.indexOf(p);
      let destino = null;
      if (ev.key === 'ArrowRight') destino = pestanas[(i + 1) % pestanas.length];
      else if (ev.key === 'ArrowLeft') destino = pestanas[(i - 1 + pestanas.length) % pestanas.length];
      else if (ev.key === 'Home') destino = pestanas[0];
      else if (ev.key === 'End') destino = pestanas[pestanas.length - 1];
      if (!destino) return;
      ev.preventDefault();
      activarPestana(destino.nombre, true);
    });
  }

  let turno = 0;
  let activo = true;
  let registro = null;
  let vistaActual = null;
  let controlObjeto = null;
  const desuscribirModo = alCambiarModo((modo) => {
    if (vistaActual) vistaActual.setAttribute('llenado', llenadoSegunModo(modo));
  });

  // Tras elegir un ejemplo o un resultado, dejamos el par estéreo a la vista.
  // No se llama al cargar la pestaña ni ante un enlace directo.
  function desplazarFiguraSiHaceFalta() {
    const figura = panel.querySelector('.lugar-figura');
    if (!figura) return;
    const rect = figura.getBoundingClientRect();
    if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
    const reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    figura.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
  }

  function seleccionar(id, fichaProvista, desplazar = false) {
    if (controlObjeto) { controlObjeto.abort(); controlObjeto = null; }
    const mio = ++turno;
    const estado = { exageracion: 1, activo: true };
    for (const boton of raiz.querySelectorAll('[data-ficha], [data-objeto]')) {
      boton.setAttribute('aria-pressed', String(boton.dataset.ficha === id));
    }
    vistaActual = null;
    panel.replaceChildren();
    const cargando = document.createElement('p');
    cargando.className = 'lugares-cargando';
    cargando.textContent = ctx.t('lugares.cargando');
    panel.append(cargando);

    (async () => {
      try {
        const ficha = fichaProvista || await cargarFicha(id);
        if (!activo || mio !== turno) return;
        const clave = ficha.id || id;
        estado.exageracion = Number(ficha.exageracion.inicial);
        if (!grillasCache.has(clave)) {
          const tarea = cargarLugar(ficha).catch((err) => {
            grillasCache.delete(clave);
            throw err;
          });
          grillasCache.set(clave, tarea);
          if (clave.indexOf('vivo-') === 0) limitarGrillasVivas();
        }
        const grilla = await grillasCache.get(clave);
        if (!activo || mio !== turno) return;

        if (ficha.exageracion.inicial == null) {
          const rango = grilla.max - grilla.min;
          const paso = Number(ficha.exageracion.paso) || 0.5;
          const mayorM = Math.max(grilla.ancho * grilla.celdaX, grilla.alto * grilla.celdaY);
          const crudo = rango > 0 ? 0.15 * mayorM / rango : Number(ficha.exageracion.max);
          const redondeado = Math.round(crudo / paso) * paso;
          estado.exageracion = Math.min(Number(ficha.exageracion.max),
            Math.max(Number(ficha.exageracion.min), redondeado));
          estado.exageracion = Math.round(estado.exageracion * 1000) / 1000;
        }

        panel.replaceChildren(construirPanel(ficha, grilla, ctx, estado, registro));
        vistaActual = panel.querySelector('estereo-vista');
        window.__lugar = {
          id: clave, min: grilla.min, max: grilla.max,
          ancho: grilla.ancho, alto: grilla.alto,
          celdaX: grilla.celdaX, celdaY: grilla.celdaY,
          exageracion: estado.exageracion
        };
        if (desplazar) desplazarFiguraSiHaceFalta();
      } catch (err) {
        if (!activo || mio !== turno) return;
        const aviso = document.createElement('p');
        aviso.className = 'error';
        aviso.textContent = ctx.t('lugares.error') + ' ' + (err && err.message ? err.message : String(err));
        panel.replaceChildren(aviso);
      }
    })();
  }

  function abrirFicha(id) {
    history.replaceState(null, '', '#/lugares?ficha=' + encodeURIComponent(id));
    seleccionar(id, null, true);
  }

  // El modelo se baja recién cuando se toca el botón; cambiar de selección cancela el pedido.
  function cargarModelo(entrada, boton, progreso, figura) {
    if (!modeloHabilitado(entrada, registro)) return;
    if (controlObjeto) controlObjeto.abort();
    const mio = new AbortController();
    const miTurno = turno;
    controlObjeto = mio;
    // El corte por tamaño o tiempo es interno: avisa, a diferencia de un cambio de selección.
    let limiteAlcanzado = false;
    boton.disabled = true;
    progreso.hidden = false;
    progreso.textContent = ctx.t('lugares.descargando');
    const fallo = (err) => {
      if (!activo || miTurno !== turno || controlObjeto !== mio) return;
      if (mio.signal.aborted && !limiteAlcanzado) return;
      const mensaje = err && err.message ? err.message : String(err);
      const codigo = /^stl\.[a-z_]+$/.test(mensaje) ? mensaje : '';
      const detalle = codigo ? traducir(ctx, 'lugares.' + codigo, '') : '';
      progreso.textContent = ctx.t('lugares.errorModelo') + (detalle ? ' ' + detalle : '');
      boton.disabled = false;
    };
    const temporizador = setTimeout(() => {
      limiteAlcanzado = true;
      mio.abort();
      fallo(new Error(''));
    }, 120000);
    (async () => {
      try {
        const resp = await fetch(entrada.modelo.url, { signal: mio.signal });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const limite = Math.max(1, (Number(entrada.modelo.bytes) || 0) * 1.1);
        const total = Number(resp.headers.get('content-length')) || 0;
        if (total > limite) {
          limiteAlcanzado = true;
          mio.abort();
          throw new Error('');
        }
        let buffer;
        if (resp.body && typeof resp.body.getReader === 'function') {
          const reader = resp.body.getReader();
          const pedazos = [];
          let recibido = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (limiteAlcanzado) throw new Error('');
            pedazos.push(value);
            recibido += value.length;
            if (recibido > limite) {
              limiteAlcanzado = true;
              mio.abort();
              throw new Error('');
            }
            if (total > 0) {
              progreso.textContent = ctx.t('lugares.descargando') + ' ' +
                Math.min(100, Math.round(recibido * 100 / total)) + '%';
            }
          }
          const junto = new Uint8Array(recibido);
          let posicion = 0;
          for (const pedazo of pedazos) {
            junto.set(pedazo, posicion);
            posicion += pedazo.length;
          }
          buffer = junto.buffer;
        } else {
          const respondido = await resp.arrayBuffer();
          if (respondido.byteLength > limite) {
            limiteAlcanzado = true;
            mio.abort();
            throw new Error('');
          }
          buffer = respondido;
        }
        if (!activo || miTurno !== turno || mio.signal.aborted || controlObjeto !== mio) return;
        const geometria = leerStl(buffer, THREE);
        if (entrada.modelo.orientacion === 'z_arriba') geometria.rotateX(-Math.PI / 2);
        const vista = document.createElement('estereo-vista');
        vista.setAttribute('tipo', 'escena');
        vista.setAttribute('zoom', '');
        vista.setAttribute('alt', localizado(entrada.titulo, ctx.idioma));
        vista.setAttribute('llenado', llenadoSegunModo(leerModo()));
        vista.setAttribute('elevacion', '25');
        vista.escena = (THREE) => new THREE.Mesh(geometria,
          new THREE.MeshStandardMaterial({ color: 0x9a8f80, roughness: 0.9 }));
        figura.replaceChildren(vista);
        vistaActual = vista;
        progreso.hidden = true;
        boton.hidden = true;
        desplazarFiguraSiHaceFalta();
      } catch (err) {
        fallo(err);
      } finally {
        clearTimeout(temporizador);
      }
    })();
  }

  function seleccionarObjeto(id) {
    if (controlObjeto) { controlObjeto.abort(); controlObjeto = null; }
    const mio = ++turno;
    const entrada = ((catalogoExterno && catalogoExterno.entradas) || []).find((e) => e.id === id);
    if (!activo || mio !== turno || !modeloHabilitado(entrada, registro)) return;
    for (const boton of raiz.querySelectorAll('[data-ficha], [data-objeto]')) {
      boton.setAttribute('aria-pressed', String(boton.dataset.objeto === id));
    }
    vistaActual = null;
    delete window.__lugar;
    const construido = construirPanelObjeto(entrada, ctx, registro);
    panel.replaceChildren(construido.panel);
    construido.boton.addEventListener('click', () =>
      cargarModelo(entrada, construido.boton, construido.progreso, construido.figura));
  }

  function abrirObjeto(id) {
    history.replaceState(null, '', '#/lugares?objeto=' + encodeURIComponent(id));
    seleccionarObjeto(id);
  }

  function abrirTransitoria(ficha, coords, desplazar = false) {
    const params = new URLSearchParams({
      lat: String(coords.lat), lon: String(coords.lon), lado: String(coords.lado)
    });
    history.replaceState(null, '', '#/lugares?' + params.toString());
    seleccionar(ficha.id, ficha, desplazar);
  }

  raiz.addEventListener('click', (ev) => {
    const destino = ev.target && ev.target.closest
      ? ev.target.closest('[data-ficha], [data-objeto]') : null;
    if (!destino || !raiz.contains(destino)) return;
    if (destino.dataset.objeto) abrirObjeto(destino.dataset.objeto);
    else abrirFicha(destino.dataset.ficha);
  });

  // La historia y el catálogo de fichas sostienen los ejemplos. El registro y el
  // catálogo externo pueden fallar sin llevarse la pestaña Ejemplos por delante.
  const [historia, catalogo] = await Promise.all([construirHistoria(ctx), json(CATALOGO)]);
  const datosFuentes = await Promise.allSettled([cargarRegistro(), cargarCatalogoExterno()]);
  registro = datosFuentes[0].status === 'fulfilled' ? datosFuentes[0].value : null;
  const catalogoExterno = datosFuentes[1].status === 'fulfilled' ? datosFuentes[1].value : null;
  raiz.append(historia);
  if (!registro || !catalogoExterno) {
    const aviso = document.createElement('p');
    aviso.className = 'aviso';
    aviso.textContent = ctx.t('lugares.errorFuentes');
    panelFuentes.append(aviso);
  }

  panelEjemplos.append(await construirFamilias(catalogo, ctx));

  const fuentes = (registro && registro.fuentes) || [];
  const fuenteElevacion = fuentes.find((f) => usable(f) && f.id === 'terrarium') ||
    fuentes.find((f) => usable(f) && f.tipo === 'elevacion' && (f.cuerpos || []).includes('Tierra')) || null;
  const fuenteBusqueda = fuentes.find((f) => f.id === 'nominatim') || null;
  const fuenteRespaldo = fuentes.find((f) => f.id === 'photon') || null;
  const fuenteIndice = fuentes.find((f) => f.id === 'indice-geonames') || null;
  const busqueda = construirBusqueda(fuenteBusqueda, fuenteElevacion, ctx, abrirTransitoria,
    fuenteRespaldo, fuenteIndice);
  if (catalogoExterno) panelFuentes.append(construirCatalogo(catalogoExterno, registro, ctx));
  panelFuentes.append(busqueda.seccion, construirCoordenadas(fuenteElevacion, ctx, abrirTransitoria));
  if (registro) panelFuentes.append(construirTablaFuentes(registro, ctx));

  const params = parametrosHash();
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const lado = Number(params.get('lado'));
  if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 &&
      lon >= -180 && lon <= 180 && LADOS.includes(lado) && fuenteElevacion) {
    const centro = centroTeselas(lat, lon);
    abrirTransitoria(fichaTerrarium(fuenteElevacion, { ...centro, ladoKm: lado }),
      { ...centro, lado });
    activarPestana('fuentes');
  } else {
    // El enlace directo a un objeto selecciona, pero no descarga el modelo.
    const pedidoObjeto = params.get('objeto');
    const entradaObjeto = ((catalogoExterno && catalogoExterno.entradas) || [])
      .find((e) => e.id === pedidoObjeto);
    if (modeloHabilitado(entradaObjeto, registro)) {
      seleccionarObjeto(pedidoObjeto);
    } else {
      const todos = catalogo.familias.flatMap((f) => f.fichas);
      const pedido = params.get('ficha');
      seleccionar(todos.includes(pedido) ? pedido : todos[0]);
      activarPestana(params.get('fuentes') === '1' ? 'fuentes' : 'ejemplos');
    }
  }

  return {
    desmontar() {
      activo = false;
      if (controlObjeto) controlObjeto.abort();
      busqueda.limpiar();
      desuscribirModo();
    }
  };
}
