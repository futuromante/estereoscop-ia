// Vista Portal: hero con título estéreo, frase, objeto 3D diferido, 6 puertas y "¿Cómo veo esto?".

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

// Carga portal.json o portal.<idioma>.json según ctx.idioma
async function cargarPortal(idioma) {
  const sufijo = idioma === 'es' ? '' : '.' + idioma;
  let resp = await fetch('datos/portal' + sufijo + '.json');
  if (!resp.ok && idioma !== 'es') {
    resp = await fetch('datos/portal.json');
  }
  if (!resp.ok) throw new Error('No se pudo cargar datos/portal' + sufijo + '.json');
  return resp.json();
}

export async function montar(el, ctx) {
  let datos;
  try {
    datos = await cargarPortal(ctx.idioma);
  } catch (err) {
    const parrafo = document.createElement('p');
    parrafo.className = 'error';
    parrafo.textContent = ctx.t('error') + ' ' + err.message;
    el.replaceChildren(parrafo);
    return;
  }

  el.replaceChildren();

  const section = document.createElement('section');
  section.className = 'portal-hero';

  // ----- Título h1 con estereo-vista tipo="texto" -----
  const h1 = document.createElement('h1');
  h1.className = 'portal-titulo';
  const estereoTitulo = document.createElement('estereo-vista');
  estereoTitulo.setAttribute('tipo', 'texto');
  estereoTitulo.setAttribute('texto', 'estereoscopIA');
  estereoTitulo.setAttribute('alt', 'estereoscopIA');
  const srOnly = document.createElement('span');
  srOnly.className = 'sr-only';
  srOnly.textContent = 'estereoscopIA';
  h1.append(estereoTitulo, srOnly);
  const colTexto = document.createElement('div');
  colTexto.className = 'portal-texto';
  colTexto.append(h1);
  section.append(colTexto);

  // ----- Frase -----
  const frase = document.createElement('p');
  frase.className = 'portal-frase';
  // La frase puede traer [BORRADOR] → pasar por md()
  frase.innerHTML = esc(datos.frase || '').replace(/\[BORRADOR\]/g, '<mark class="borrador">BORRADOR</mark>');
  colTexto.append(frase);

  // ----- Objeto 3D (figure) -----
  const figura = document.createElement('figure');
  figura.className = 'portal-objeto';

  const estereoModelo = document.createElement('estereo-vista');
  estereoModelo.setAttribute('tipo', 'modelo');
  if (datos.objeto?.src) estereoModelo.setAttribute('src', datos.objeto.src);
  if (datos.objeto?.poster) estereoModelo.setAttribute('poster', datos.objeto.poster);
  if (datos.objeto?.alt) estereoModelo.setAttribute('alt', datos.objeto.alt);
  estereoModelo.setAttribute('girar', '');
  estereoModelo.setAttribute('azimut', '30');
  estereoModelo.setAttribute('elevacion', '25');
  estereoModelo.setAttribute('llenado', '1.05');
  figura.append(estereoModelo);

  // Figcaption con título, crédito, licencia, fuente, aviso
  if (datos.objeto) {
    const figcaption = document.createElement('figcaption');
    const partes = [];

    if (datos.objeto.titulo) {
      const strong = document.createElement('strong');
      strong.textContent = datos.objeto.titulo;
      partes.push(strong);
    }
    if (datos.objeto.credito) {
      const p = document.createElement('p');
      p.className = 'portal-credito';
      p.textContent = datos.objeto.credito;
      partes.push(p);
    }
    if (datos.objeto.licencia && datos.objeto.licencia_url) {
      const p = document.createElement('p');
      p.className = 'portal-licencia';
      const a = document.createElement('a');
      a.href = datos.objeto.licencia_url;
      a.rel = 'noopener';
      a.textContent = datos.objeto.licencia;
      p.append('Licencia: ', a);
      partes.push(p);
    }
    if (datos.objeto.fuente_url) {
      const p = document.createElement('p');
      p.className = 'portal-fuente';
      const a = document.createElement('a');
      a.href = datos.objeto.fuente_url;
      a.rel = 'noopener';
      a.textContent = ctx.t('portal.fuente');
      p.append(a);
      partes.push(p);
    }
    if (datos.objeto.aviso) {
      const p = document.createElement('p');
      p.className = 'portal-aviso';
      p.textContent = datos.objeto.aviso;
      partes.push(p);
    }
    figcaption.append(...partes);
    figura.append(figcaption);
  }

  section.append(figura);

  // ----- Puertas (6 enlaces) -----
  const navPuertas = document.createElement('nav');
  navPuertas.className = 'puertas';
  navPuertas.setAttribute('aria-label', 'Puertas');

  if (Array.isArray(datos.puertas)) {
    for (const puerta of datos.puertas) {
      const a = document.createElement('a');
      a.className = 'puerta';
      a.href = '#/' + encodeURIComponent(puerta.ruta || '');
      const spanTitulo = document.createElement('span');
      spanTitulo.className = 'puerta-titulo';
      spanTitulo.textContent = puerta.titulo || '';
      const spanTexto = document.createElement('span');
      spanTexto.className = 'puerta-texto';
      spanTexto.textContent = puerta.texto || '';
      a.append(spanTitulo, spanTexto);
      navPuertas.append(a);
    }
  }

  el.append(section, navPuertas);

  // ----- ¿Cómo veo esto? (details) -----
  const details = document.createElement('details');
  details.className = 'como-veo';
  const summary = document.createElement('summary');
  summary.textContent = ctx.t('portal.como-veo');
  details.append(summary);

  if (Array.isArray(datos.como_veo)) {
    for (const entrada of datos.como_veo) {
      const sec = document.createElement('section');
      const h3 = document.createElement('h3');
      h3.textContent = entrada.titulo || '';
      sec.append(h3);
      if (Array.isArray(entrada.pasos) && entrada.pasos.length) {
        const ol = document.createElement('ol');
        for (const paso of entrada.pasos) {
          const li = document.createElement('li');
          li.textContent = paso;
          ol.append(li);
        }
        sec.append(ol);
      }
      details.append(sec);
    }
  }

  el.append(details);

  // ----- Cargar estereo-vista.js de forma diferida (después del paint) -----
  let moduloEstereo = null;
  function cargarEstereoVista() {
    if (moduloEstereo) return;
    import('../estereo/estereo-vista.js').then((mod) => {
      moduloEstereo = mod;
    }).catch((err) => {
      console.warn('No se pudo cargar estereo-vista.js:', err);
    });
  }
  // requestAnimationFrame + setTimeout(0) para que pinte primero
  requestAnimationFrame(() => setTimeout(cargarEstereoVista, 0));

  // ----- Desmontar -----
  return { desmontar() {} };
}