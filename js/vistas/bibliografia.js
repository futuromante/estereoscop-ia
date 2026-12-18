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

  // La declaración de uso de IA no es una entrada bibliográfica: se separa antes de agrupar.
  const posDeclaracion = items.findIndex((it) => it && (it.id === 'declaracion-ia' || it.type === 'declaracion'));
  const declaracion = posDeclaracion >= 0 ? items.splice(posDeclaracion, 1)[0] : null;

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

  // Declaración de uso de IA: sección propia, después de los grupos y antes de la nota.
  if (declaracion) {
    const bloque = document.createElement('section');
    bloque.id = 'declaracion-ia';
    bloque.className = 'declaracion-ia';
    const h2 = document.createElement('h2');
    h2.textContent = declaracion.title || '';
    const p = document.createElement('p');
    p.textContent = declaracion.text || '';
    bloque.append(h2, p);
    section.append(bloque);
  }

  // Nota al pie sobre el formato
  const nota = document.createElement('p');
  nota.className = 'biblio-formato';
  nota.textContent = ctx.t('biblio.formato');
  section.append(nota);

  el.append(section);

  // Enlace directo (#/bibliografia#declaracion-ia): esperar al repintado antes de desplazar.
  if (declaracion && location.hash.indexOf('#declaracion-ia') !== -1) {
    const destino = document.getElementById('declaracion-ia');
    if (destino) {
      const mover = () => destino.scrollIntoView();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(mover);
      else mover();
    }
  }

  return { desmontar: () => {} };
}