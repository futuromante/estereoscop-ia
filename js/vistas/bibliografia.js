// Vista de Bibliografía: baja datos/bibliografia.json (CSL-JSON), agrupa por `grupo` en orden de primera aparición, ordena con apa.ordenar y muestra con apa.apa().

import { apa, ordenar } from '../apa.js';

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

export async function montar(el, ctx) {
  let items;
  try {
    const resp = await fetch('datos/bibliografia.json');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    items = await resp.json();
  } catch (err) {
    const parrafo = document.createElement('p');
    parrafo.className = 'error';
    parrafo.textContent = ctx.t('error') + ' ' + err.message;
    el.replaceChildren(parrafo);
    return;
  }

  if (!Array.isArray(items) || !items.length) {
    const parrafo = document.createElement('p');
    parrafo.textContent = ctx.t('biblio.formato');
    el.replaceChildren(parrafo);
    return;
  }

  // Agrupar por `grupo` en orden de primera aparición
  const grupos = [];
  const itemsPorGrupo = new Map();
  for (const item of items) {
    const grupo = (item.grupo && String(item.grupo).trim()) || 'General';
    if (!itemsPorGrupo.has(grupo)) {
      grupos.push(grupo);
      itemsPorGrupo.set(grupo, []);
    }
    itemsPorGrupo.get(grupo).push(item);
  }

  el.replaceChildren();

  const section = document.createElement('section');
  section.className = 'bibliografia';
  const h1 = document.createElement('h1');
  h1.textContent = ctx.t('nav.biblio');
  section.append(h1);

  for (const grupo of grupos) {
    const itemsGrupo = itemsPorGrupo.get(grupo) || [];
    const ordenados = ordenar(itemsGrupo);

    const h2 = document.createElement('h2');
    h2.textContent = grupo;
    section.append(h2);

    const ol = document.createElement('ol');
    ol.className = 'biblio';
    for (const item of ordenados) {
      const li = document.createElement('li');
      if (item.id) li.id = esc(item.id);
      li.innerHTML = apa(item);
      ol.append(li);
    }
    section.append(ol);
  }

  // Nota al pie sobre el formato
  const nota = document.createElement('p');
  nota.className = 'biblio-formato';
  nota.textContent = ctx.t('biblio.formato');
  section.append(nota);

  el.append(section);

  return { desmontar: () => {} };
}