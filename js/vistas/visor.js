// Vista del Visor 3D: puerta de entrada desde datos/visor-estado.json y enlace al visor.

import { md } from '../md.js';

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

// Markdown de un solo párrafo sin envoltorio <p>, para meterlo dentro de un <li> o un <p>.
function mdEnLinea(texto) {
  const html = md(String(texto == null ? '' : texto));
  const m = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return m && !m[1].includes('</p>') ? m[1] : html;
}

// Convierte las llamadas [1]–[N] en enlaces clickeables a las notas al pie,
// recorriendo solo nodos de texto y salteando los que están dentro de <a> o <code>.
function conRefs(contenedor, totalNotas) {
  if (!(totalNotas > 0)) return contenedor;
  const walker = document.createTreeWalker(contenedor, NodeFilter.SHOW_TEXT);
  const nodos = [];
  let nodo;
  while ((nodo = walker.nextNode())) {
    const padre = nodo.parentElement;
    if (padre && padre.closest('a, code')) continue;
    if (/\[\d+\]/.test(nodo.nodeValue)) nodos.push(nodo);
  }

  for (const nodoTexto of nodos) {
    const texto = nodoTexto.nodeValue;
    const re = /\[(\d+)\]/g;
    let fragmento = null;
    let ultimo = 0;
    let m;
    while ((m = re.exec(texto))) {
      const n = Number(m[1]);
      if (!Number.isInteger(n) || n < 1 || n > totalNotas) continue;
      if (!fragmento) fragmento = document.createDocumentFragment();
      if (m.index > ultimo) fragmento.append(texto.slice(ultimo, m.index));
      const sup = document.createElement('sup');
      sup.className = 'visor-ref';
      const enlace = document.createElement('a');
      enlace.href = '#/visor#nota-visor-' + n;
      enlace.dataset.nota = 'nota-visor-' + n;
      enlace.textContent = String(n);
      sup.append(enlace);
      fragmento.append(sup);
      ultimo = m.index + m[0].length;
    }
    if (fragmento) {
      if (ultimo < texto.length) fragmento.append(texto.slice(ultimo));
      nodoTexto.replaceWith(fragmento);
    }
  }
  return contenedor;
}

// Renderiza Markdown en un elemento y luego reemplaza las referencias [n] sobre sus nodos de texto.
function renderConRefs(elemento, texto, totalNotas) {
  elemento.innerHTML = mdEnLinea(texto);
  conRefs(elemento, totalNotas);
  return elemento;
}

// Solo acepta una ruta relativa segura o una URL http(s); cualquier otra cosa cae al visor por defecto.
function rutaSeguraVisor(valor) {
  const porDefecto = 'visor/index.html';
  const ruta = String(valor == null ? '' : valor).trim();
  if (!ruta) return porDefecto;
  if (/^https?:\/\//i.test(ruta)) {
    return /[\s<>"'`]/.test(ruta) ? porDefecto : ruta;
  }
  if (ruta.startsWith('/') || ruta.startsWith('\\') || ruta.includes('\\')) return porDefecto;
  if (/^[a-z][a-z0-9+.-]*:/i.test(ruta)) return porDefecto;
  if (/[\s<>"'`]/.test(ruta)) return porDefecto;
  return ruta;
}

export async function montar(el, ctx) {
  let datos;
  try {
    const resp = await fetch('datos/visor-estado.json');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    datos = await resp.json();
  } catch (err) {
    const parrafo = document.createElement('p');
    parrafo.className = 'error';
    parrafo.textContent = ctx.t('error') + ' ' + err.message;
    el.replaceChildren(parrafo);
    return;
  }

  el.replaceChildren();

  const totalNotas = Array.isArray(datos.notas) ? datos.notas.length : 0;

  const section = document.createElement('section');
  section.className = 'visor-estado';

  // Título (sin versión visible)
  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('visor.titulo');
  section.append(titulo);

  // Introducción en dos párrafos
  const intro = Array.isArray(datos.intro) ? datos.intro : (datos.resumen ? [datos.resumen] : []);
  if (intro.length) {
    const resumen = document.createElement('div');
    resumen.className = 'visor-resumen';
    for (const texto of intro) {
      const parrafo = document.createElement('p');
      renderConRefs(parrafo, texto, totalNotas);
      resumen.append(parrafo);
    }
    section.append(resumen);
  }

  // Botón grande para abrir el visor
  const enlaceVisor = document.createElement('a');
  enlaceVisor.className = 'boton boton--grande';
  enlaceVisor.href = rutaSeguraVisor(datos.abrir);
  enlaceVisor.textContent = ctx.t('visor.abrir');
  section.append(enlaceVisor);

  // Nota sobre el peso
  if (ctx.t('visor.nota')) {
    const nota = document.createElement('p');
    nota.className = 'visor-nota';
    nota.textContent = ctx.t('visor.nota');
    section.append(nota);
  }

  // Dos columnas: Qué podés hacer acá / En qué sigo trabajando
  const columnas = document.createElement('div');
  columnas.className = 'visor-columnas';

  const hechoDiv = document.createElement('div');
  hechoDiv.className = 'visor-columna';
  const h2Hecho = document.createElement('h2');
  h2Hecho.textContent = ctx.t('visor.hecho');
  hechoDiv.append(h2Hecho);
  if (Array.isArray(datos.hecho) && datos.hecho.length) {
    const ul = document.createElement('ul');
    for (const item of datos.hecho) {
      const li = document.createElement('li');
      renderConRefs(li, item, totalNotas);
      ul.append(li);
    }
    hechoDiv.append(ul);
  }
  columnas.append(hechoDiv);

  const faltaDiv = document.createElement('div');
  faltaDiv.className = 'visor-columna';
  const h2Falta = document.createElement('h2');
  h2Falta.textContent = ctx.t('visor.falta');
  faltaDiv.append(h2Falta);
  if (Array.isArray(datos.falta) && datos.falta.length) {
    const ul = document.createElement('ul');
    for (const item of datos.falta) {
      const li = document.createElement('li');
      renderConRefs(li, item, totalNotas);
      ul.append(li);
    }
    faltaDiv.append(ul);
  }
  columnas.append(faltaDiv);

  section.append(columnas);

  // Notas al pie numeradas [1]–[4]
  if (Array.isArray(datos.notas) && datos.notas.length) {
    const bloqueNotas = document.createElement('section');
    bloqueNotas.className = 'visor-notas-bloque';
    const h2Notas = document.createElement('h2');
    h2Notas.className = 'visor-notas-titulo';
    h2Notas.textContent = ctx.t('visor.notas');
    bloqueNotas.append(h2Notas);
    const ol = document.createElement('ol');
    ol.className = 'visor-notas';
    datos.notas.forEach((nota, i) => {
      const li = document.createElement('li');
      li.id = 'nota-visor-' + (i + 1);
      li.tabIndex = -1;
      li.innerHTML = mdEnLinea(nota);
      ol.append(li);
    });
    bloqueNotas.append(ol);
    section.append(bloqueNotas);
  }

  // Bloque técnico desplegable, cerrado por defecto
  const detalles = document.createElement('details');
  detalles.className = 'visor-tecnico';
  const summary = document.createElement('summary');
  summary.textContent = ctx.t('visor.tecnico');
  detalles.append(summary);

  if (datos.contextoTecnico) {
    const contextoTecnico = document.createElement('p');
    contextoTecnico.className = 'visor-tecnico-intro';
    contextoTecnico.innerHTML = mdEnLinea(datos.contextoTecnico);
    detalles.append(contextoTecnico);
  }

  if (Array.isArray(datos.mediciones) && datos.mediciones.length) {
    const tablaWrap = document.createElement('div');
    tablaWrap.className = 'visor-tabla-wrap';
    const tabla = document.createElement('table');
    tabla.className = 'visor-tabla';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr><th scope="col">' + esc(ctx.t('visor.que')) + '</th><th scope="col">' + esc(ctx.t('visor.medido')) + '</th><th scope="col">' + esc(ctx.t('visor.esperado')) + '</th></tr>';
    tabla.append(thead);
    const tbody = document.createElement('tbody');
    for (const m of datos.mediciones) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(m.que || '') + '</td><td>' + esc(m.medido || '') + '</td><td>' + esc(m.esperado || '') + '</td>';
      tbody.append(tr);
    }
    tabla.append(tbody);
    tablaWrap.append(tabla);
    detalles.append(tablaWrap);
  }

  if (datos.fuente) {
    const fuente = document.createElement('p');
    fuente.className = 'visor-fuente';
    fuente.innerHTML = mdEnLinea(datos.fuente);
    detalles.append(fuente);
  }

  section.append(detalles);

  // Click en las llamadas [N]: saltar a la nota sin disparar hashchange del router.
  function irANota(ev) {
    const enlace = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('a[data-nota]') : null;
    if (!enlace || !section.contains(enlace)) return;
    const destino = document.getElementById(enlace.dataset.nota);
    if (!destino) return;
    ev.preventDefault();
    destino.scrollIntoView({ behavior: 'smooth', block: 'center' });
    destino.focus();
  }
  section.addEventListener('click', irANota);

  el.append(section);

  // Navegación directa por fragmento (#/visor#nota-visor-N): scrollea y enfoca la nota pedida.
  const hash = location.hash || '';
  const corte = hash.indexOf('#', 1);
  if (corte !== -1) {
    let fragmento = hash.slice(corte + 1);
    try {
      fragmento = decodeURIComponent(fragmento);
    } catch (_) {
      // Si no es un fragmento válido, se usa tal cual.
    }
    if (/^nota-visor-\d+$/.test(fragmento)) {
      const destino = section.querySelector('[id="' + fragmento + '"]');
      if (destino) {
        requestAnimationFrame(() => {
          destino.scrollIntoView({ behavior: 'auto', block: 'center' });
          if (typeof destino.focus === 'function') destino.focus();
        });
      }
    }
  }

  return { desmontar: () => section.removeEventListener('click', irANota) };
}
