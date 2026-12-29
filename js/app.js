// Armazón del sitio: rutas por hash, tema, idioma y modo estéreo.

import { t, idioma, fijarIdioma, IDIOMAS } from './i18n.js';
import { MODOS, leerModo, fijarModo, alCambiarModo } from './estereo/modo.js';

// Importaciones con ruta literal: así también se pueden empaquetar en un solo HTML.
const MODULOS = {
  portal: () => import('./vistas/portal.js'),
  'mi-acercamiento': () => import('./vistas/texto.js'),
  visores: () => import('./vistas/texto.js'),
  lugares: () => import('./vistas/lugares.js'),
  formulas: () => import('./vistas/formulas.js'),
  cubo: () => import('./vistas/cubo.js'),
  visor: () => import('./vistas/visor.js'),
  editor: () => import('./vistas/editor.js'),
  'como-se-hizo': () => import('./vistas/texto.js'),
  'por-que': () => import('./vistas/texto.js'),
  bibliografia: () => import('./vistas/bibliografia.js')
};

const ENLACES = [
  ['portal', 'nav.portal'],
  ['mi-acercamiento', 'nav.acercamiento'],
  ['visor', 'nav.visor'],
  ['visores', 'nav.visores'],
  ['lugares', 'nav.lugares'],
  ['formulas', 'nav.formulas'],
  ['cubo', 'nav.cubo'],
  ['editor', 'nav.editor'],
  ['como-se-hizo', 'nav.como'],
  ['por-que', 'nav.porque'],
  ['bibliografia', 'nav.biblio']
];

const TEMAS = ['auto', 'claro', 'oscuro'];
const CLAVE_TEMA = 'estereoscopia-tema';

const vistaEl = document.getElementById('vista');
const navEl = document.getElementById('nav');
const selectorEl = document.getElementById('selector-modo');
const temaEl = document.getElementById('tema');
const idiomaEl = document.getElementById('idioma');
const pieEl = document.getElementById('pie');
const saltarEl = document.querySelector('.saltar');

let desmontarActual = null;
let contador = 0;
let rutaActual = 'portal';

window.__vistaLista = false;

// Rutas viejas que ahora viven en otra pestaña.
const REDIRIGIR = { historia: 'mi-acercamiento' };

function rutaDelHash() {
  // Corta también por '#': '#/bibliografia#declaracion-ia' enruta a 'bibliografia'.
  let crudo = location.hash.replace(/^#\/?/, '').split(/[?#]/)[0].replace(/\/+$/, '');
  // El primer segmento decide la pestaña; el resto lo lee cada vista del hash.
  let ruta = crudo.split('/')[0];
  if (Object.prototype.hasOwnProperty.call(REDIRIGIR, ruta)) {
    ruta = REDIRIGIR[ruta];
    history.replaceState(null, '', '#/' + ruta);
  }
  return Object.prototype.hasOwnProperty.call(MODULOS, ruta) ? ruta : 'portal';
}

function claveNav(ruta) {
  const encontrado = ENLACES.find(([r]) => r === ruta);
  return encontrado ? encontrado[1] : 'nav.portal';
}

function pintarNav(ruta) {
  navEl.replaceChildren();
  for (const [r, clave] of ENLACES) {
    const a = document.createElement('a');
    a.href = '#/' + r;
    a.dataset.ruta = r;
    a.textContent = t(clave);
    if (r === ruta) a.setAttribute('aria-current', 'page');
    navEl.append(a);
  }
}

function sincronizarModo() {
  const actual = leerModo();
  for (const b of document.querySelectorAll('[data-modo][role="radio"]')) {
    b.setAttribute('aria-checked', String(b.dataset.modo === actual));
  }
}

function pintarSelectorModo() {
  selectorEl.replaceChildren();
  for (const m of MODOS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.modo = m;
    b.textContent = t('modo.' + m);
    b.title = t('modo.ayuda.' + m);
    b.addEventListener('click', () => fijarModo(m));
    selectorEl.append(b);
  }
  sincronizarModo();
}

function temaGuardado() {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA);
    return TEMAS.includes(guardado) ? guardado : 'auto';
  } catch (_) {
    return 'auto';
  }
}

function aplicarTema(valor) {
  const elegido = TEMAS.includes(valor) ? valor : 'auto';
  document.documentElement.dataset.tema = elegido;
  temaEl.value = elegido;
  try {
    localStorage.setItem(CLAVE_TEMA, elegido);
  } catch (_) {
    // Sin almacenamiento: el tema sigue aplicado igual.
  }
}

function pintarPie() {
  pieEl.replaceChildren();
  pieEl.append(document.createTextNode(t('pie')));

  const contacto = document.createElement('p');
  contacto.append(document.createTextNode(t('pie.contacto')));
  const enlace = document.createElement('a');
  enlace.href = 'https://x.com/futuromante';
  enlace.rel = 'noopener';
  enlace.textContent = '@futuromante';
  contacto.append(enlace);
  pieEl.append(contacto);

  const declaracion = document.createElement('p');
  declaracion.className = 'pie-declaracion';
  const enlaceDeclaracion = document.createElement('a');
  enlaceDeclaracion.href = '#/bibliografia#declaracion-ia';
  enlaceDeclaracion.textContent = t('pie.declaracionIa');
  declaracion.append(enlaceDeclaracion);
  pieEl.append(declaracion);
}

function aplicarRotulos() {
  saltarEl.textContent = t('saltar');
  pintarPie();
  selectorEl.setAttribute('aria-label', t('modo.etiqueta'));
  temaEl.options[0].textContent = t('tema.auto');
  temaEl.options[1].textContent = t('tema.claro');
  temaEl.options[2].textContent = t('tema.oscuro');
  idiomaEl.options[0].textContent = IDIOMAS[0].toUpperCase();
  idiomaEl.options[1].textContent = IDIOMAS[1].toUpperCase();
  idiomaEl.value = idioma();
}

async function montar(ruta) {
  const turno = ++contador;
  rutaActual = ruta;
  window.__vistaLista = false;

  if (typeof desmontarActual === 'function') {
    try {
      desmontarActual();
    } catch (_) {
      // Un desmontaje roto no debe trabar la navegación.
    }
  }
  desmontarActual = null;
  vistaEl.replaceChildren();

  document.body.dataset.ruta = ruta;
  delete document.body.dataset.fondo;
  delete document.body.dataset.diseno;
  if (ruta === 'portal' || ruta === 'visor') document.body.dataset.fondo = 'oscuro';
  if (ruta === 'mi-acercamiento' || ruta === 'visores' || ruta === 'lugares' || ruta === 'formulas' || ruta === 'cubo' || ruta === 'como-se-hizo' || ruta === 'por-que') {
    document.body.dataset.diseno = 'margen';
  }

  pintarNav(ruta);
  document.title = ruta === 'portal' ? t('titulo') : t(claveNav(ruta)) + ' · ' + t('titulo');

  const ctx = {
    ruta,
    t,
    idioma: idioma(),
    navegar(h) {
      const destino = String(h || '').replace(/^#\/?/, '').replace(/^\/+/, '');
      location.hash = '#/' + (Object.prototype.hasOwnProperty.call(MODULOS, destino) ? destino : 'portal');
    }
  };

  try {
    const modulo = await MODULOS[ruta]();
    if (turno !== contador) return;
    const resultado = await modulo.montar(vistaEl, ctx);
    if (turno !== contador) return;
    if (resultado && typeof resultado.desmontar === 'function') desmontarActual = resultado.desmontar;
  } catch (err) {
    if (turno !== contador) return;
    const parrafo = document.createElement('p');
    parrafo.className = 'error';
    parrafo.textContent = t('error') + ' ' + (err && err.message ? err.message : String(err));
    vistaEl.replaceChildren(parrafo);
  }

  vistaEl.focus();
  window.__vistaLista = true;
}

// ?modo=xxx permite fijar el modo para capturas automáticas.
const modoUrl = new URLSearchParams(location.search).get('modo');
if (MODOS.includes(modoUrl)) fijarModo(modoUrl);

aplicarTema(temaGuardado());
aplicarRotulos();
pintarSelectorModo();
alCambiarModo(sincronizarModo);

temaEl.addEventListener('change', () => aplicarTema(temaEl.value));
idiomaEl.addEventListener('change', () => {
  fijarIdioma(idiomaEl.value);
  aplicarRotulos();
  pintarNav(rutaActual);
  pintarSelectorModo();
  montar(rutaActual);
});
window.addEventListener('hashchange', () => montar(rutaDelHash()));
// El salto al contenido no toca el hash (si no, el router lo tomaría como ruta).
saltarEl.addEventListener('click', (ev) => { ev.preventDefault(); vistaEl.dataset.saltado = ''; vistaEl.focus(); vistaEl.scrollIntoView(); });
vistaEl.addEventListener('blur', () => { delete vistaEl.dataset.saltado; });

montar(rutaDelHash());
