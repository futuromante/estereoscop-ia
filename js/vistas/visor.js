// Vista del Visor 3D: muestra el estado desde datos/visor-estado.json y enlaza al visor pesado.

import { md } from '../md.js';

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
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

  // Título con versión
  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('visor.titulo') + ' (' + (datos.version || '') + ')';
  section.append(titulo);

  // Resumen
  if (datos.resumen) {
    const resumen = document.createElement('p');
    resumen.className = 'visor-resumen';
    resumen.textContent = datos.resumen;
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

  // Dos columnas: Hecho / Falta
  const columnas = document.createElement('div');
  columnas.className = 'visor-columnas';

  // Hecho
  const hechoDiv = document.createElement('div');
  hechoDiv.className = 'visor-columna';
  const h2Hecho = document.createElement('h2');
  h2Hecho.textContent = ctx.t('visor.hecho');
  hechoDiv.append(h2Hecho);
  if (Array.isArray(datos.hecho) && datos.hecho.length) {
    const ul = document.createElement('ul');
    for (const item of datos.hecho) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.append(li);
    }
    hechoDiv.append(ul);
  }
  columnas.append(hechoDiv);

  // Falta
  const faltaDiv = document.createElement('div');
  faltaDiv.className = 'visor-columna';
  const h2Falta = document.createElement('h2');
  h2Falta.textContent = ctx.t('visor.falta');
  faltaDiv.append(h2Falta);
  if (Array.isArray(datos.falta) && datos.falta.length) {
    const ul = document.createElement('ul');
    for (const item of datos.falta) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.append(li);
    }
    faltaDiv.append(ul);
  }
  columnas.append(faltaDiv);

  section.append(columnas);

  // Tabla de mediciones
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
    section.append(tablaWrap);
  }

  // Línea de fuente
  if (datos.fuente) {
    const fuente = document.createElement('p');
    fuente.className = 'visor-fuente';
    // El campo fuente puede tener [BORRADOR] o markdown simple; lo pasamos por md() en línea
    fuente.innerHTML = md(String(datos.fuente));
    section.append(fuente);
  }

  el.append(section);

  return { desmontar: () => {} };
}