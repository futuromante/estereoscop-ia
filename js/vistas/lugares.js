// Pestaña «Lugares»: historia de la topografía estereoscópica y relieve real en 3D.

import { cargarTexto } from '../i18n.js';
import { md, mdConMeta } from '../md.js';
import { cargarLugar, mallaDesdeGrilla } from '../relieve/heightfield.js';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import { crearControlesEjes, envolverConEjes } from '../relieve/ejes-ui.js';
import { crearBarraVista } from '../relieve/barra-vista.js';
import '../estereo/estereo-vista.js';

const CATALOGO = 'datos/lugares/catalogo.json';
const IMAGENES = 'datos/lugares/imagenes-historia.json';
const FICHAS = 'datos/lugares/fichas/';

const fichasCache = new Map();
const grillasCache = new Map();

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

function num(valor, decimales = 0) {
  const n = Number(valor) || 0;
  const fijo = decimales ? n.toFixed(decimales) : String(Math.round(n));
  const reducido = decimales ? fijo.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : fijo;
  const [entero, fraccion] = reducido.split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraccion ? conMiles + ',' + fraccion : conMiles;
}

function fichaDelHash() {
  const corte = location.hash.indexOf('?');
  if (corte === -1) return null;
  return new URLSearchParams(location.hash.slice(corte + 1)).get('ficha');
}

function linea(textoPlano) {
  const p = document.createElement('p');
  p.textContent = textoPlano;
  return p;
}

function enlace(dato) {
  if (urlSegura(dato.url)) {
    const a = document.createElement('a');
    a.href = dato.url;
    a.rel = 'noopener';
    a.target = '_blank';
    a.textContent = dato.texto;
    return a;
  }
  return document.createTextNode(dato.texto || '');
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
  return fragmento;
}

async function construirFamilias(catalogo, ctx) {
  const seccion = document.createElement('section');
  seccion.className = 'lugares-3d';
  const titulo = document.createElement('h2');
  titulo.textContent = ctx.t('lugares.titulo3d');
  seccion.append(titulo);

  const todos = catalogo.familias.flatMap((f) => f.fichas);
  const rotulos = new Map(await Promise.all(todos.map(async (id) => {
    try {
      const ficha = await cargarFicha(id);
      return [id, localizado(ficha.titulo, ctx.idioma) || id];
    } catch (_) {
      return [id, id];
    }
  })));

  const contenedor = document.createElement('div');
  contenedor.className = 'lugares-familias';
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
  seccion.append(contenedor);
  return seccion;
}

function construirPanel(ficha, grilla, ctx, estado) {
  const panel = document.createElement('section');
  panel.className = 'lugar-panel';

  const titulo = document.createElement('h3');
  titulo.textContent = localizado(ficha.titulo, ctx.idioma);
  const resumen = document.createElement('p');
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
  const anchoKm = grilla.ancho * grilla.celdaX / 1000;
  const altoKm = grilla.alto * grilla.celdaY / 1000;
  const sistema = (ficha.crs && (ficha.crs.utm || ficha.crs.origen)) || '';
  pie.append(
    exageracion,
    linea(ctx.t('lugares.altMin') + ': ' + num(grilla.min) + ' m · ' + ctx.t('lugares.altMax') + ': ' + num(grilla.max) + ' m'),
    linea(ctx.t('lugares.area') + ': ' + num(anchoKm, 1) + ' × ' + num(altoKm, 1) + ' km · ' +
      ctx.t('lugares.celda') + ': ' + num(grilla.celdaX, 1) + ' × ' + num(grilla.celdaY, 1) + ' m'),
    linea(ctx.t('lugares.cuerpo') + ': ' + (ficha.cuerpo || '') + ' · ' + ctx.t('lugares.sistema') + ': ' + sistema),
    linea(ctx.t('lugares.relieve') + ': ' + num(grilla.max - grilla.min) + ' m ' +
      ctx.t('lugares.desnivel') + ' ' + num(Math.max(anchoKm, altoKm), 1) + ' km')
  );

  if (Array.isArray(ficha.atribucion) && ficha.atribucion.length) {
    const fuentes = linea(ctx.t('lugares.fuentes') + ': ');
    ficha.atribucion.forEach((dato, i) => {
      if (i) fuentes.append(document.createTextNode(' · '));
      fuentes.append(enlace(dato));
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

  // En todos los anchos: primero el visor y sus controles de ejes, luego título, resumen, control y pie.
  figura.append(vista);
  const barraVista = crearBarraVista(ctx, () => vista, ficha.id);
  panel.append(figura, barraVista, crearControlesEjes(ctx, reconstruir), titulo, resumen, control, pie);
  return panel;
}

export async function montar(el, ctx) {
  const [historia, catalogo] = await Promise.all([
    construirHistoria(ctx),
    json(CATALOGO)
  ]);

  const raiz = document.createElement('div');
  raiz.className = 'lugares';
  const familias = await construirFamilias(catalogo, ctx);
  const panel = document.createElement('section');
  panel.className = 'lugar-panel';
  raiz.append(historia, familias, panel);
  el.replaceChildren(raiz);

  let turno = 0;
  let activo = true;
  let estadoActual = null;
  let vistaActual = null;
  const desuscribirModo = alCambiarModo((modo) => {
    if (vistaActual) vistaActual.setAttribute('llenado', llenadoSegunModo(modo));
  });

  function seleccionar(id) {
    const mio = ++turno;
    estadoActual = { exageracion: 1, activo: true };
    const estado = estadoActual;
    for (const boton of raiz.querySelectorAll('[data-ficha]')) {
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
        const ficha = await cargarFicha(id);
        if (!activo || mio !== turno) return;
        estado.exageracion = Number(ficha.exageracion.inicial);
        if (!grillasCache.has(id)) {
          const tarea = cargarLugar(ficha).catch((err) => {
            grillasCache.delete(id);
            throw err;
          });
          grillasCache.set(id, tarea);
        }
        const grilla = await grillasCache.get(id);
        if (!activo || mio !== turno) return;
        panel.replaceChildren(construirPanel(ficha, grilla, ctx, estado));
        vistaActual = panel.querySelector('estereo-vista');
        window.__lugar = {
          id, min: grilla.min, max: grilla.max,
          ancho: grilla.ancho, alto: grilla.alto,
          celdaX: grilla.celdaX, celdaY: grilla.celdaY,
          exageracion: estado.exageracion
        };
      } catch (err) {
        if (!activo || mio !== turno) return;
        const aviso = document.createElement('p');
        aviso.className = 'error';
        aviso.textContent = ctx.t('lugares.error') + ' ' + (err && err.message ? err.message : String(err));
        panel.replaceChildren(aviso);
      }
    })();
  }

  for (const boton of raiz.querySelectorAll('[data-ficha]')) {
    boton.addEventListener('click', () => {
      const id = boton.dataset.ficha;
      history.replaceState(null, '', '#/lugares?ficha=' + id);
      seleccionar(id);
    });
  }

  const todos = catalogo.familias.flatMap((f) => f.fichas);
  const pedido = fichaDelHash();
  seleccionar(todos.includes(pedido) ? pedido : todos[0]);

  return {
    desmontar() {
      activo = false;
      desuscribirModo();
    }
  };
}
