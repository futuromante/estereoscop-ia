// Subconjunto de Markdown para los textos del sitio. Todo se escapa primero.

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function slug(valor) {
  return String(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function sinComillas(valor) {
  const m = /^(["'])(.*)\1$/.exec(valor);
  return m ? m[2] : valor;
}

function urlSeguro(valor) {
  const u = String(valor).trim();
  if (/^(javascript|data|vbscript|file):/i.test(u)) return null;
  return esc(u);
}

function enLinea(valor) {
  const codigos = [];
  let s = esc(valor);

  // El código va aparte para que no se le apliquen negritas ni enlaces.
  s = s.replace(/`([^`]+)`/g, (_, c) => {
    const i = codigos.push('<code>' + c + '</code>') - 1;
    return '\u0000C' + i + '\u0000';
  });

  s = s.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (_, texto, url) => {
    const destino = urlSeguro(url);
    if (destino === null) return texto;
    const rel = /^https?:\/\//i.test(url) ? ' rel="noopener"' : '';
    return '<a href="' + destino + '"' + rel + '>' + texto + '</a>';
  });

  s = s.replace(/\[BORRADOR\]/g, '<mark class="borrador">BORRADOR</mark>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s.replace(/\u0000C(\d+)\u0000/g, (_, i) => codigos[Number(i)] || '');
}

export function mdConMeta(texto) {
  const meta = {};
  let lineas = String(texto == null ? '' : texto).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');

  if ((lineas[0] || '').trim() === '---') {
    let i = 1;
    while (i < lineas.length && (lineas[i] || '').trim() !== '---') {
      const m = /^([^:]+):\s*(.*)$/.exec(lineas[i]);
      if (m) meta[m[1].trim()] = sinComillas(m[2].trim());
      i++;
    }
    if (i < lineas.length) lineas = lineas.slice(i + 1);
  }

  const salida = [];
  const usados = new Set();
  let parrafo = [];

  function cerrarParrafo() {
    if (parrafo.length) {
      salida.push('<p>' + enLinea(parrafo.join(' ')) + '</p>');
      parrafo = [];
    }
  }

  for (let i = 0; i < lineas.length;) {
    const linea = lineas[i] || '';

    if (!linea.trim()) {
      cerrarParrafo();
      i++;
      continue;
    }

    if (/^```/.test(linea)) {
      cerrarParrafo();
      const idioma = linea.slice(3).trim().replace(/[^a-zA-Z0-9+#-]/g, '');
      const bloque = [];
      i++;
      while (i < lineas.length && !/^```/.test(lineas[i] || '')) {
        bloque.push(lineas[i]);
        i++;
      }
      if (i < lineas.length) i++;
      salida.push('<pre><code' + (idioma ? ' class="lang-' + idioma + '"' : '') + '>' + esc(bloque.join('\n')) + '</code></pre>');
      continue;
    }

    // Nota al margen: va justo después del párrafo anterior.
    if (/^>>\s?/.test(linea)) {
      cerrarParrafo();
      const notas = [];
      while (i < lineas.length && /^>>\s?/.test(lineas[i] || '')) {
        notas.push(enLinea((lineas[i] || '').replace(/^>>\s?/, '')));
        i++;
      }
      const nota = '<aside class="nota-margen"><p>' + notas.join('<br>') + '</p></aside>';
      // La nota se agrupa con el bloque anterior: en pantalla ancha va a su lado, en el celular debajo.
      const previo = salida.length && !/^<h\d/.test(salida[salida.length - 1]) ? salida.pop() : '';
      salida.push('<div class="par-nota">' + previo + nota + '</div>');
      continue;
    }

    if (/^>\s?/.test(linea)) {
      cerrarParrafo();
      const citas = [];
      while (i < lineas.length && /^>\s?/.test(lineas[i] || '') && !/^>>/.test(lineas[i] || '')) {
        citas.push(enLinea((lineas[i] || '').replace(/^>\s?/, '')));
        i++;
      }
      salida.push('<blockquote><p>' + citas.join('<br>') + '</p></blockquote>');
      continue;
    }

    const titulo = /^(#{1,4})\s+(.+)$/.exec(linea);
    if (titulo) {
      cerrarParrafo();
      const nivel = titulo[1].length;
      const texto = titulo[2].trim();
      let id = slug(texto); if (usados.has(id)) { let n = 2; while (usados.has(id + '-' + n)) n++; id = id + '-' + n; } usados.add(id);
      salida.push('<h' + nivel + ' id="' + esc(id) + '">' + enLinea(texto) + '</h' + nivel + '>');
      i++;
      continue;
    }

    if (/^\s*-{3,}\s*$/.test(linea)) {
      cerrarParrafo();
      salida.push('<hr>');
      i++;
      continue;
    }

    if (/^\s*-\s+/.test(linea)) {
      cerrarParrafo();
      const items = [];
      while (i < lineas.length && /^\s*-\s+/.test(lineas[i] || '')) {
        items.push('<li>' + enLinea((lineas[i] || '').replace(/^\s*-\s+/, '')) + '</li>');
        i++;
      }
      salida.push('<ul>' + items.join('') + '</ul>');
      continue;
    }

    if (/^\s*\d+\.\s+/.test(linea)) {
      cerrarParrafo();
      const items = [];
      while (i < lineas.length && /^\s*\d+\.\s+/.test(lineas[i] || '')) {
        items.push('<li>' + enLinea((lineas[i] || '').replace(/^\s*\d+\.\s+/, '')) + '</li>');
        i++;
      }
      salida.push('<ol>' + items.join('') + '</ol>');
      continue;
    }

    // Imagen en bloque: una línea suelta con ![alt](ruta "epígrafe").
    const imagen = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+(["'])(.*?)\3)?\)$/.exec(linea);
    if (imagen) {
      cerrarParrafo();
      const destino = urlSeguro(imagen[2]);
      if (destino !== null) {
        const epigrafe = imagen[4] === undefined ? '' : enLinea(imagen[4]);
        salida.push('<figure class="figura"><img src="' + destino + '" alt="' + esc(imagen[1]) + '" loading="lazy" decoding="async">' +
          (epigrafe ? '<figcaption>' + epigrafe + '</figcaption>' : '') + '</figure>');
      }
      i++;
      continue;
    }

    parrafo.push(linea.trim());
    i++;
  }

  cerrarParrafo();
  return { html: salida.join('\n'), meta };
}

export function md(texto) {
  return mdConMeta(texto).html;
}
