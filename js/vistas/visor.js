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

// Convierte las llamadas [1]–[4] en enlaces clickeables a las notas al pie.
function conRefs(html) {
  return html.replace(/\[(\d+)\]/g, '<sup class="visor-ref"><a href="#/visor#nota-visor-$1" data-nota="nota-visor-$1">$1</a></sup>');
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
      parrafo.innerHTML = conRefs(mdEnLinea(texto));
      resumen.append(parrafo);
    }
    section.append(resumen);
  }

  // Botón grande para abrir el visor
  const enlaceVisor = document.createElement('a');
  enlaceVisor.className = 'boton boton--grande';
  enlaceVisor.href = datos.abrir || 'visor/index.html';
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
      li.innerHTML = conRefs(mdEnLinea(item));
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
      li.innerHTML = conRefs(mdEnLinea(item));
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

  return { desmontar: () => section.removeEventListener('click', irANota) };
}
