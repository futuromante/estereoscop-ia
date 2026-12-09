// Vistas de texto largo: siempre en mono, sin estéreo.

import { cargarTexto } from '../i18n.js';
import { mdConMeta } from '../md.js';

const ARCHIVOS = {
  'mi-acercamiento': 'mi-acercamiento',
  visores: 'visores',
  'como-se-hizo': 'como-se-hizo',
  'por-que': 'por-que'
};

export async function montar(el, ctx) {
  const nombre = ARCHIVOS[ctx.ruta] || 'mi-acercamiento';
  const { texto, pendiente } = await cargarTexto(nombre);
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
}
