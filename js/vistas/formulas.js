// Pestaña «Fórmulas»: catálogo por disciplina y fichas 3D con parámetros en vivo.

import { renderToString } from 'katex';
import { cargarCatalogo, cargarFicha } from '../formulas/ficha.js';
import { construir as construirExplicita } from '../formulas/tipos/explicita.js';
import { construir as construirDensidad } from '../formulas/tipos/densidad.js';
import { construir as construirParametrica } from '../formulas/tipos/parametrica.js';
import { exportarJulia, exportarR } from '../formulas/exportar.js';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import '../estereo/estereo-vista.js';

const CONSTRUCTORES = {
  explicita: construirExplicita,
  densidad: construirDensidad,
  parametrica: construirParametrica
};

// En paralelo/cruzado cada ojo ocupa media anchura: con el llenado de mono/anaglifo
// el modelo se corta contra los bordes de cada mitad.
const llenadoSegunModo = (modo) => (modo === 'paralelo' || modo === 'cruzado') ? '0.9' : '1.5';

function localizado(valor, idioma) {
  if (valor && typeof valor === 'object') return valor[idioma] || valor.es || '';
  return String(valor == null ? '' : valor);
}

function urlSegura(valor) {
  return /^https?:\/\//i.test(String(valor == null ? '' : valor).trim());
}

function numeroComa(valor) {
  return String(Number(valor)).replace('.', ',');
}

function leerRuta() {
  const crudo = location.hash.replace(/^#\/?/, '');
  const corte = crudo.indexOf('?');
  const camino = corte === -1 ? crudo : crudo.slice(0, corte);
  const consulta = corte === -1 ? '' : crudo.slice(corte + 1);
  const partes = camino.split('/').filter(Boolean);
  let id = null;
  if (partes.length > 1) {
    try {
      id = decodeURIComponent(partes[1]);
    } catch (_) {
      id = partes[1];
    }
  }
  return { id, params: new URLSearchParams(consulta) };
}

function nombreDisciplina(id, ctx) {
  const clave = 'formulas.disciplina.' + id;
  const texto = ctx.t(clave);
  if (texto !== clave) return texto;
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function valoresIniciales(ficha, params) {
  const valores = {};
  for (const [nombre, parametro] of Object.entries(ficha.parametros)) {
    const crudo = params.get(nombre);
    const n = crudo === null ? NaN : Number(crudo);
    valores[nombre] = Number.isFinite(n) && n >= parametro.min && n <= parametro.max
      ? n
      : parametro.valor;
  }
  return valores;
}

function agregarFuente(parrafo, fuente) {
  const lista = Array.isArray(fuente) ? fuente : [fuente];
  lista.forEach((dato, i) => {
    if (i) parrafo.append(document.createTextNode(' · '));
    const texto = typeof dato === 'string' ? dato : (dato && (dato.texto || dato.titulo)) || '';
    const url = typeof dato === 'string' ? dato : dato && dato.url;
    if (url && urlSegura(url)) {
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.rel = 'noopener';
      enlace.target = '_blank';
      enlace.textContent = texto || url;
      parrafo.append(enlace);
    } else {
      parrafo.append(document.createTextNode(texto || String(dato == null ? '' : dato)));
    }
  });
}

async function montarListado(el, ctx) {
  window.__formula = null;
  const catalogo = await cargarCatalogo();
  const raiz = document.createElement('div');
  raiz.className = 'formulas';

  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('formulas.titulo');
  raiz.append(titulo);

  if (!catalogo.fichas.length) {
    const vacio = document.createElement('p');
    vacio.textContent = ctx.t('formulas.listaVacia');
    raiz.append(vacio);
    el.replaceChildren(raiz);
    return;
  }

  const grupos = new Map();
  for (const ficha of catalogo.fichas) {
    const disciplina = ficha.disciplina || 'otras';
    if (!grupos.has(disciplina)) grupos.set(disciplina, []);
    grupos.get(disciplina).push(ficha);
  }

  for (const [disciplina, fichas] of grupos) {
    const seccion = document.createElement('section');
    seccion.className = 'formulas-grupo';
    const nombre = document.createElement('h2');
    nombre.textContent = nombreDisciplina(disciplina, ctx);
    const lista = document.createElement('ul');
    lista.className = 'formulas-lista';
    for (const ficha of fichas) {
      const item = document.createElement('li');
      const enlace = document.createElement('a');
      enlace.href = '#/formulas/' + encodeURIComponent(ficha.id);
      enlace.textContent = localizado(ficha.titulo, ctx.idioma) || ficha.id;
      item.append(enlace);
      lista.append(item);
    }
    seccion.append(nombre, lista);
    raiz.append(seccion);
  }

  el.replaceChildren(raiz);
}

async function montarFicha(el, ctx, id, params) {
  const catalogo = await cargarCatalogo();
  const entrada = catalogo.fichas.find((ficha) => ficha.id === id);
  if (!entrada) throw new Error(ctx.t('formulas.noEncontrada'));
  const ficha = await cargarFicha(entrada.archivo);
  const constructora = CONSTRUCTORES[ficha.tipo];

  const valores = valoresIniciales(ficha, params);
  let activo = true;
  let temporizador = 0;

  const raiz = document.createElement('div');
  raiz.className = 'formulas formulas--ficha';

  const volver = document.createElement('p');
  volver.className = 'formulas-volver';
  const enlaceVolver = document.createElement('a');
  enlaceVolver.href = '#/formulas';
  enlaceVolver.textContent = ctx.t('formulas.todas');
  volver.append(enlaceVolver);

  const titulo = document.createElement('h1');
  titulo.textContent = localizado(ficha.titulo, ctx.idioma) || ficha.id;

  const ecuacion = document.createElement('div');
  ecuacion.className = 'formulas-ecuacion';
  ecuacion.innerHTML = renderToString(ficha.latex, { output: 'mathml', throwOnError: false });

  const figura = document.createElement('figure');
  figura.className = 'formulas-figura';
  const vista = document.createElement('estereo-vista');
  vista.setAttribute('tipo', 'escena');
  vista.setAttribute('alt', titulo.textContent);
  vista.setAttribute('llenado', llenadoSegunModo(leerModo()));
  vista.setAttribute('elevacion', '35');
  const desuscribirModo = alCambiarModo((modo) => {
    vista.setAttribute('llenado', llenadoSegunModo(modo));
  });
  figura.append(vista);

  function dibujar(resolucionFactor) {
    const actuales = { ...valores };
    vista.escena = (THREE) => {
      const objeto = constructora(THREE, ficha, actuales, { resolucionFactor });
      const meta = objeto.userData || {};
      window.__formula = { id: ficha.id, valores: { ...actuales }, min: meta.min, max: meta.max };
      return objeto;
    };
  }

  function actualizarUrl() {
    const consulta = new URLSearchParams();
    for (const [nombre, valor] of Object.entries(valores)) consulta.set(nombre, String(valor));
    const sufijo = consulta.toString();
    history.replaceState(null, '', '#/formulas/' + encodeURIComponent(ficha.id) + (sufijo ? '?' + sufijo : ''));
  }

  const controles = document.createElement('div');
  controles.className = 'formulas-controles';
  const nombres = Object.keys(ficha.parametros);
  if (nombres.length) {
    const subtitulo = document.createElement('h2');
    subtitulo.textContent = ctx.t('formulas.parametros');
    controles.append(subtitulo);
  }
  for (const [nombre, parametro] of Object.entries(ficha.parametros)) {
    const etiqueta = document.createElement('label');
    etiqueta.className = 'formulas-control';
    const rotulo = document.createElement('span');
    rotulo.className = 'formulas-control-rotulo';
    const salida = document.createElement('output');
    salida.textContent = numeroComa(valores[nombre]);
    rotulo.append(document.createTextNode(nombre + ' '), salida);

    const entrada = document.createElement('input');
    entrada.type = 'range';
    const idControl = 'formula-' + ficha.id + '-' + nombre.replace(/[^A-Za-z0-9_-]/g, '_');
    entrada.id = idControl;
    etiqueta.htmlFor = idControl;
    salida.htmlFor = idControl;
    entrada.min = String(parametro.min);
    entrada.max = String(parametro.max);
    entrada.step = String(parametro.paso);
    entrada.value = String(valores[nombre]);

    const sincronizar = () => {
      if (!activo) return;
      valores[nombre] = Number(entrada.value);
      salida.textContent = numeroComa(valores[nombre]);
      actualizarUrl();
    };
    entrada.addEventListener('input', () => {
      sincronizar();
      if (!activo || temporizador) return;
      temporizador = setTimeout(() => {
        temporizador = 0;
        if (activo) dibujar(0.5);
      }, 150);
    });
    entrada.addEventListener('change', () => {
      clearTimeout(temporizador);
      temporizador = 0;
      sincronizar();
      if (activo) dibujar(1);
    });

    etiqueta.append(rotulo, entrada);
    controles.append(etiqueta);
  }

  const explicacion = document.createElement('p');
  explicacion.className = 'formulas-explicacion';
  explicacion.textContent = localizado(ficha.explicacion, ctx.idioma);

  const fuente = document.createElement('p');
  fuente.className = 'formulas-fuente';
  if (ficha.fuente != null) {
    fuente.append(document.createTextNode(ctx.t('formulas.fuente') + ': '));
    agregarFuente(fuente, ficha.fuente);
  }

  const licencia = ficha.licencia || {};
  const creditos = document.createElement('p');
  creditos.className = 'formulas-licencia';
  creditos.textContent = ctx.t('formulas.ficha') + ': ' + (licencia.texto || '') + ' · ' +
    ctx.t('formulas.codigo') + ': ' + (licencia.codigo || '');

  const acciones = document.createElement('div');
  acciones.className = 'formulas-exportar';
  const botonJulia = document.createElement('button');
  botonJulia.type = 'button';
  botonJulia.textContent = ctx.t('formulas.exportarJulia');
  const botonR = document.createElement('button');
  botonR.type = 'button';
  botonR.textContent = ctx.t('formulas.exportarR');

  const panel = document.createElement('div');
  panel.className = 'formulas-codigo';
  panel.hidden = true;
  const bloque = document.createElement('pre');
  const codigo = document.createElement('code');
  bloque.append(codigo);
  const copiar = document.createElement('button');
  copiar.type = 'button';
  copiar.textContent = ctx.t('formulas.copiar');
  panel.append(bloque, copiar);

  function mostrar(texto) {
    codigo.textContent = texto;
    copiar.textContent = ctx.t('formulas.copiar');
    panel.hidden = false;
    if (panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
  }

  botonJulia.addEventListener('click', () => mostrar(exportarJulia(ficha, valores)));
  botonR.addEventListener('click', () => mostrar(exportarR(ficha, valores)));
  copiar.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(codigo.textContent);
      copiar.textContent = ctx.t('formulas.copiado');
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = codigo.textContent;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.append(area);
      area.select();
      try {
        if (document.execCommand('copy')) copiar.textContent = ctx.t('formulas.copiado');
      } catch (_) {
        // Sin portapapeles disponible: el texto queda visible para copiarlo a mano.
      }
      area.remove();
    }
  });

  acciones.append(botonJulia, botonR);
  raiz.append(volver, titulo, ecuacion, figura, controles, explicacion, fuente, creditos, acciones, panel);
  el.replaceChildren(raiz);

  dibujar(1);

  return {
    desmontar() {
      activo = false;
      desuscribirModo();
      clearTimeout(temporizador);
      if (window.__formula && window.__formula.id === ficha.id) window.__formula = null;
    }
  };
}

export async function montar(el, ctx) {
  const ruta = leerRuta();
  let desmontar = () => {};
  try {
    if (ruta.id) {
      desmontar = await montarFicha(el, ctx, ruta.id, ruta.params);
    } else {
      await montarListado(el, ctx);
    }
  } catch (err) {
    const aviso = document.createElement('p');
    aviso.className = 'error';
    aviso.textContent = ctx.t('formulas.error') + ' ' + (err && err.message ? err.message : String(err));
    el.replaceChildren(aviso);
  }
  return { desmontar() { desmontar(); } };
}
