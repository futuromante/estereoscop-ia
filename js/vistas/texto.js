// Vistas de texto largo: siempre en mono, sin estéreo.

import { cargarTexto } from '../i18n.js';
import { mdConMeta } from '../md.js';

const ARCHIVOS = {
  'mi-acercamiento': 'mi-acercamiento',
  visores: 'visores',
  'como-se-hizo': 'como-se-hizo',
  'por-que': 'por-que'
};

// Texto de los esquemas ya pedido: la galería y las fichas comparten la carga.
const cacheEsquemas = new Map();
// Texto ya resuelto de cada esquema; los que fallan no quedan acá.
const textosEsquemas = new Map();

async function textoEsquema(ruta) {
  if (!cacheEsquemas.has(ruta)) {
    const tarea = fetch(ruta).then((resp) => {
      if (!resp.ok) throw new Error('No se pudo cargar ' + ruta);
      return resp.text();
    }).catch((err) => {
      cacheEsquemas.delete(ruta);
      throw err;
    });
    cacheEsquemas.set(ruta, tarea);
  }
  return cacheEsquemas.get(ruta);
}

// Los SVG van en el DOM (no con <img>) para tomar el color de acento del tema.
// Cada esquema se inserta dos veces (galería y ficha): los ids internos llevan
// un prefijo distinto por inserción para no repetirlos en el DOM.
const insercionesEsquema = new Map();

function nodoEsquema(texto, opciones = {}, imagen = '') {
  const doc = new DOMParser().parseFromString(texto, 'image/svg+xml');
  if (doc.querySelector('parsererror') || !doc.documentElement || doc.documentElement.nodeName.toLowerCase() !== 'svg') {
    throw new Error('Esquema SVG no válido');
  }
  const svg = doc.documentElement;
  for (const nodo of [...svg.querySelectorAll('script, foreignObject, style, image, iframe, a, animate, set')]) nodo.remove();

  // Accesibilidad: decorativo en la galería (el enlace ya nombra la casilla) o
  // imagen con etiqueta propia en la ficha.
  if (opciones.decorativo) {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.removeAttribute('role');
  } else if (opciones.etiqueta) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opciones.etiqueta);
  }

  const numero = (imagen.match(/(\d+)\.svg$/) || [])[1] || 'x';
  const insercion = (insercionesEsquema.get(numero) || 0) + 1;
  insercionesEsquema.set(numero, insercion);
  const prefijo = `e${numero}-${insercion}-`;

  for (const nodo of [svg, ...svg.querySelectorAll('*')]) {
    const id = nodo.getAttribute('id');
    if (id) nodo.setAttribute('id', prefijo + id);
    for (const attr of [...nodo.attributes]) {
      const nombre = attr.name.toLowerCase();
      if (nombre.startsWith('on')) {
        nodo.removeAttribute(attr.name);
      } else if (nombre === 'href' || nombre.endsWith(':href')) {
        const valor = attr.value.trim();
        if (valor.startsWith('#')) {
          nodo.setAttribute(attr.name, `#${prefijo}${valor.slice(1)}`);
        } else {
          nodo.removeAttribute(attr.name);
        }
      } else {
        let valor = attr.value;
        if (valor.includes('url(#')) {
          valor = valor.replace(/url\(#([^)]*)\)/g, (_, ref) => `url(#${prefijo}${ref})`);
        }
        if (nombre === 'style') {
          valor = valor.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (coincide, _comillas, ref) => (ref.trim().startsWith('#') ? coincide : ''));
        }
        if (valor !== attr.value) nodo.setAttribute(attr.name, valor);
      }
    }
  }
  return document.importNode(svg, true);
}

async function cargarGaleria() {
  const resp = await fetch('datos/visores-galeria.json');
  if (!resp.ok) throw new Error('No se pudo cargar datos/visores-galeria.json');
  const entradas = await resp.json();
  const esquemas = entradas.filter((e) => e.tipo === 'esquema');
  await Promise.all(esquemas.map(async (e) => {
    try {
      textosEsquemas.set(e.img, await textoEsquema(e.img));
    } catch {
      // Un esquema que no carga deja su casilla sin dibujo, sin romper la vista.
    }
  }));
  return entradas;
}

function urlSegura(valor) {
  return /^https?:\/\//i.test(String(valor == null ? '' : valor).trim());
}

function punto() {
  return document.createTextNode(' · ');
}

// Enlace propio de una ficha: #/visores?ficha=NN.
function enlaceFicha(numero) {
  return '#/visores?ficha=' + numero;
}

// La ficha que trae el hash (?ficha=NN), si la hay.
function fichaDelHash() {
  const corte = location.hash.indexOf('?');
  if (corte === -1) return null;
  return new URLSearchParams(location.hash.slice(corte + 1)).get('ficha');
}

// URL absoluta de la ficha; en file:// se devuelve la URL del archivo
// (location.href sin su hash) más el hash de la ficha.
function urlAbsolutaFicha(numero) {
  const hash = enlaceFicha(numero);
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    return location.origin + location.pathname + hash;
  }
  // file:// (u otro protocolo): la base es la URL actual sin su hash.
  const corte = location.href.indexOf('#');
  const base = corte === -1 ? location.href : location.href.slice(0, corte);
  return base + hash;
}

// Copia al portapapeles la URL de la ficha; sin clipboard, respaldo con execCommand.
async function copiarEnlaceFicha(numero) {
  const url = urlAbsolutaFicha(numero);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch (_) {
      // Se cae al respaldo más abajo.
    }
  }
  try {
    const campo = document.createElement('textarea');
    campo.value = url;
    campo.setAttribute('readonly', '');
    campo.style.position = 'fixed';
    campo.style.top = '0';
    campo.style.opacity = '0';
    document.body.append(campo);
    campo.focus();
    campo.select();
    let copiado = false;
    if (typeof document.execCommand === 'function') copiado = document.execCommand('copy');
    document.body.removeChild(campo);
    return copiado;
  } catch (_) {
    return false;
  }
}

// Saca el destacado de las demás fichas y deja la indicada: su h3 gana
// tabindex="-1", la clase ficha-destacada (en el h3 y en su figure) y el foco.
function fijarFicha(numero, porNumero) {
  for (const el of document.querySelectorAll('.ficha-destacada')) {
    el.classList.remove('ficha-destacada');
  }
  const h3 = porNumero.get(numero);
  if (!h3) return null;
  h3.setAttribute('tabindex', '-1');
  h3.classList.add('ficha-destacada');
  const figura = h3.nextElementSibling;
  if (figura && figura.classList.contains('ficha-imagen')) {
    figura.classList.add('ficha-destacada');
  }
  h3.scrollIntoView();
  h3.focus({ preventScroll: true });
  return h3;
}

// Control «Copiar enlace» de cada ficha: al hacer clic copia la URL propia.
function crearControlEnlace(entrada, ctx) {
  const a = document.createElement('a');
  a.href = enlaceFicha(entrada.n);
  a.className = 'ficha-enlace';
  a.textContent = ctx.t('ficha.copiar-enlace');
  a.setAttribute('aria-live', 'polite');
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    copiarEnlaceFicha(entrada.n).then((copiado) => {
      if (!copiado) return;
      a.textContent = ctx.t('ficha.enlace-copiado');
      setTimeout(() => {
        a.textContent = ctx.t('ficha.copiar-enlace');
      }, 2000);
    });
  });
  return a;
}

function construirGaleria(entradas, ctx) {
  const nav = document.createElement('nav');
  nav.className = 'galeria-visores';
  nav.setAttribute('aria-label', ctx.t('galeria.etiqueta'));

  const ol = document.createElement('ol');
  for (const entrada of entradas) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = enlaceFicha(entrada.n);
    a.dataset.ficha = entrada.n;

    const recuadro = document.createElement('span');
    recuadro.className = 'casilla-imagen';
    if (entrada.tipo === 'esquema') {
      recuadro.classList.add('casilla-esquema');
      const texto = textosEsquemas.get(entrada.img);
      if (typeof texto === 'string') {
        try {
          recuadro.append(nodoEsquema(texto, { decorativo: true }, entrada.img));
        } catch {
          // Esquema inválido: la casilla queda sin dibujo.
        }
      }
    } else {
      const img = document.createElement('img');
      img.src = entrada.img;
      img.alt = '';
      img.loading = 'lazy';
      recuadro.append(img);
    }

    const numero = document.createElement('span');
    numero.className = 'casilla-numero';
    numero.textContent = entrada.n;

    const familia = document.createElement('span');
    familia.className = 'casilla-familia';
    familia.textContent = entrada.familia;

    a.append(recuadro, numero, familia);
    if (entrada.tipo === 'esquema') {
      const aviso = document.createElement('span');
      aviso.className = 'casilla-aviso';
      aviso.textContent = ctx.t('galeria.esquema');
      a.append(aviso);
    }
    li.append(a);
    ol.append(li);
  }

  nav.append(ol);
  return nav;
}

function construirFicha(entrada, ctx) {
  const figura = document.createElement('figure');
  figura.className = 'ficha-imagen';
  const caption = document.createElement('figcaption');
  const control = crearControlEnlace(entrada, ctx);

  if (entrada.tipo === 'esquema') {
    const caja = document.createElement('span');
    caja.className = 'ficha-esquema';
    const texto = textosEsquemas.get(entrada.img);
    if (typeof texto === 'string') {
      try {
        caja.append(nodoEsquema(texto, { etiqueta: ctx.t('esquema.alt') + ' ' + entrada.familia }, entrada.img));
      } catch {
        // Esquema inválido: la ficha queda sin dibujo.
      }
    }
    figura.append(caja);
    caption.textContent = ctx.t('ficha.esquema');
    caption.append(punto());
    caption.append(control);
  } else {
    const img = document.createElement('img');
    img.src = entrada.img;
    img.alt = entrada.pie || entrada.familia;
    img.loading = 'lazy';
    figura.append(img);

    const pie = document.createElement('span');
    pie.className = 'ficha-pie';
    pie.textContent = entrada.pie || '';
    caption.append(pie);

    const credito = document.createElement('span');
    credito.className = 'ficha-credito';
    const partes = [];
    if (entrada.autor) partes.push(entrada.autor);
    if (entrada.institucion) partes.push(entrada.institucion);
    if (entrada.licencia) {
      if (entrada.licencia_url && urlSegura(entrada.licencia_url)) {
        const enlace = document.createElement('a');
        enlace.href = entrada.licencia_url;
        enlace.rel = 'noopener';
        enlace.textContent = entrada.licencia;
        partes.push(enlace);
      } else {
        partes.push(entrada.licencia);
      }
    }
    const extra = entrada.licencia_extra;
    if (extra && extra.texto && urlSegura(extra.url)) {
      const enlace = document.createElement('a');
      enlace.href = extra.url;
      enlace.rel = 'noopener';
      enlace.textContent = extra.texto;
      partes.push(enlace);
    }
    if (urlSegura(entrada.pagina)) {
      const enlace = document.createElement('a');
      enlace.href = entrada.pagina;
      enlace.rel = 'noopener';
      enlace.textContent = ctx.t('ficha.original');
      partes.push(enlace);
    }
    partes.forEach((parte, i) => {
      if (i) credito.append(punto());
      credito.append(parte);
    });
    if (partes.length) credito.append(punto());
    credito.append(control);
    caption.append(credito);
  }

  figura.append(caption);
  return figura;
}

export async function montar(el, ctx) {
  const nombre = ARCHIVOS[ctx.ruta] || 'mi-acercamiento';
  const conGaleria = ctx.ruta === 'visores';
  const [{ texto, pendiente }, entradas] = await Promise.all([
    cargarTexto(nombre),
    conGaleria ? cargarGaleria() : Promise.resolve(null)
  ]);
  const { html, meta } = mdConMeta(texto);

  el.replaceChildren();

  if (meta.estado && /borrador/i.test(String(meta.estado)) && !/class="borrador"/.test(html)) {
    const sello = document.createElement('p');
    sello.className = 'sello-borrador';
    sello.textContent = ctx.t('borrador');
    el.append(sello);
  }

  if (pendiente) {
    const aviso = document.createElement('p');
    aviso.className = 'aviso';
    aviso.textContent = ctx.t('traduccion.pendiente');
    el.append(aviso);
  }

  const articulo = document.createElement('article');
  articulo.className = 'texto texto--margen';
  articulo.innerHTML = html; // Viene de md(), que escapa el texto original.
  el.append(articulo);

  if (!conGaleria) return;

  const porNumero = new Map();
  for (const h3 of articulo.querySelectorAll('h3')) {
    const m = /^(\d{2})\./.exec(h3.textContent.trim());
    if (m) porNumero.set(m[1], h3);
  }

  const primera = porNumero.get('01');
  if (primera) {
    const galeria = construirGaleria(entradas, ctx);
    primera.before(galeria);
    for (const a of galeria.querySelectorAll('[data-ficha]')) {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        const ficha = porNumero.get(a.dataset.ficha);
        if (!ficha) return;
        history.pushState(null, '', enlaceFicha(a.dataset.ficha));
        fijarFicha(a.dataset.ficha, porNumero);
      });
    }
  }

  for (const entrada of entradas) {
    const h3 = porNumero.get(entrada.n);
    if (h3) h3.after(construirFicha(entrada, ctx));
  }

  // Enlace propio por ficha: si el hash trae ?ficha=NN y la ficha existe,
  // se destaca y se desplaza hasta su h3.
  const numeroHash = fichaDelHash();
  if (numeroHash && porNumero.has(numeroHash)) {
    const h3 = fijarFicha(numeroHash, porNumero);
    if (h3) {
      // El foco de la vista en app.js puede mover el scroll; se reafirma
      // el desplazamiento en el cuadro siguiente.
      requestAnimationFrame(() => {
        h3.scrollIntoView();
        h3.focus({ preventScroll: true });
      });
    }
  }
}
