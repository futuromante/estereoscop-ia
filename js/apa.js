// Referencias APA 7 en castellano desde CSL-JSON.

function esc(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function iniciales(nombre) {
  return String(nombre || '').trim().split(/[\s-]+/).filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + '.').join(' ');
}

function nombreAutor(a) {
  if (!a) return '';
  if (a.literal) return esc(a.literal);
  const apellido = esc(a.family || '');
  const inicial = iniciales(a.given || '');
  return apellido + (inicial ? ', ' + inicial : '');
}

function nombreEditor(a) {
  if (!a) return '';
  if (a.literal) return esc(a.literal);
  const inicial = iniciales(a.given || '');
  return (inicial ? inicial + ' ' : '') + esc(a.family || '');
}

function listaAutores(items) {
  const nombres = (items || []).map(nombreAutor).filter(Boolean);
  if (!nombres.length) return '';
  if (nombres.length > 20) return nombres.slice(0, 19).join(', ') + ', … ' + nombres[nombres.length - 1];
  if (nombres.length === 1) return nombres[0];
  return nombres.slice(0, -1).join(', ') + ', & ' + nombres[nombres.length - 1];
}

function listaEditores(items) {
  const nombres = (items || []).map(nombreEditor).filter(Boolean);
  if (!nombres.length) return '';
  if (nombres.length === 1) return nombres[0];
  return nombres.slice(0, -1).join(', ') + ' & ' + nombres[nombres.length - 1];
}

function datosAnio(item) {
  const partes = item.issued && item.issued['date-parts'] && item.issued['date-parts'][0];
  const anio = partes && partes[0];
  return anio ? { texto: String(anio), falta: false } : { texto: 's. f.', falta: true };
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function recuperado(item) {
  const acc = item.accessed;
  let partes = acc && acc['date-parts'] && acc['date-parts'][0];
  if (!partes && typeof acc === 'string') partes = acc.split('-');
  if (!partes || !partes[0]) return '';
  const anio = partes[0];
  const mes = Number(partes[1] || 1);
  const dia = Number(partes[2] || 1);
  return 'Recuperado el ' + dia + ' de ' + (MESES[mes - 1] || 'enero') + ' de ' + anio + ', de ';
}

function enlaceFinal(item, sinAnio) {
  if (item.DOI) {
    const doi = String(item.DOI).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    const url = 'https://doi.org/' + doi;
    return ' <a href="' + esc(url) + '" rel="noopener">' + esc(url) + '</a>';
  }
  if (item.URL) {
    const url = String(item.URL);
    const prefijo = sinAnio ? recuperado(item) : '';
    return ' ' + prefijo + '<a href="' + esc(url) + '" rel="noopener">' + esc(url) + '</a>';
  }
  return '';
}

function cuerpo(item, encabezado, titulo) {
  const tipo = item.type || '';
  const revista = () => esc(item['container-title'] || '');
  const volumen = () => (item.volume ? '<i>' + esc(item.volume) + '</i>' : '');
  const numero = () => (item.issue ? '(' + esc(item.issue) + ')' : '');
  const paginas = () => (item.page ? esc(item.page) : '');
  const editorial = () => (item.publisher ? ' ' + esc(item.publisher) + '.' : '');

  if (tipo === 'article-journal') {
    const nomRevista = revista();
    const entrega = volumen() + numero();
    const pages = paginas();
    return encabezado + titulo + '. ' +
      (nomRevista ? '<i>' + nomRevista + '</i>' : '') +
      (entrega ? (nomRevista ? ', ' : '') + entrega : '') +
      (pages ? ', ' + pages : '') + '.';
  }

  if (tipo === 'book') {
    return encabezado + '<i>' + titulo + '</i>.' + editorial();
  }

  if (tipo === 'chapter' || tipo === 'paper-conference') {
    const editores = listaEditores(item.editor);
    const libro = revista();
    const rango = paginas();
    const en = (editores ? editores + ' (Ed.), ' : '') +
      (libro ? '<i>' + libro + '</i>' : '') +
      (rango ? ' (pp. ' + rango + ')' : '');
    return encabezado + titulo + '. En ' + en + '.' + editorial();
  }

  // webpage, post-weblog, software, dataset, report, thesis, manuscript…
  const contenedor = esc(item['container-title'] || item.publisher || '');
  // Las descripciones entre corchetes ([Software], [Modelo 3D]) van sin cursiva.
  const m = /^(.*?)(\s\[[^\]]+\])$/.exec(titulo);
  const tituloCursiva = m ? '<i>' + m[1] + '</i>' + m[2] : '<i>' + titulo + '</i>';
  return encabezado + tituloCursiva + '.' + (contenedor ? ' ' + contenedor + '.' : '');
}

export function apa(item) {
  const autor = listaAutores(item.author);
  const anio = datosAnio(item);
  // APA: el autor (también el institucional) cierra con punto antes del año.
  const autorConPunto = autor && !/\.$/.test(autor) ? autor + '.' : autor;
  const encabezado = (autorConPunto ? autorConPunto + ' ' : '') + '(' + anio.texto + '). ';
  const titulo = esc(item.title || '');
  const nota = item.nota_visible && item.note ? ' [' + esc(item.note) + ']' : '';
  return cuerpo(item, encabezado, titulo) + enlaceFinal(item, anio.falta) + nota;
}

function claveOrden(item) {
  const primero = (item.author || [])[0];
  let apellido = primero ? (primero.literal || primero.family || '') : '';
  apellido = String(apellido).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const anio = datosAnio(item).texto;
  return [apellido, Number(anio) || 0];
}

export function ordenar(items) {
  return (items || []).slice().sort((a, b) => {
    const ka = claveOrden(a);
    const kb = claveOrden(b);
    if (ka[0] < kb[0]) return -1;
    if (ka[0] > kb[0]) return 1;
    return ka[1] - kb[1];
  });
}
