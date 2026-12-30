// Pestaña «Cubo» (Pasos 1 y 2): educubo 3×3 de alambre rotable en estéreo, con los rebordes de
// color y las letras flotantes de cada cuadrito (capas separables: el botón «Letras» apaga solo
// las letras). El educubo es el proyecto original de Gabriel Chapunov (apl-educubo,
// GPL-3.0-or-later); esta pestaña, escrita de cero para estereoscopIA, no ejecuta APL todavía:
// solo muestra la geometría.

import * as THREE from 'three';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import { crearBarraVista } from '../relieve/barra-vista.js';
import { crearCuboAlambre, crearEjesCubo } from '../cubo/escena-alambre.js';
import { crearPegatinasCubo } from '../cubo/pegatinas.js';
import '../estereo/estereo-vista.js';

const REPOSITORIO = 'https://github.com/estudiochapunov/apl-educubo';
const SITIO = 'https://estudiochapunov.github.io/apl-educubo/';

// En paralelo/cruzado cada ojo ocupa media anchura: con el llenado de mono/anaglifo
// el modelo se corta contra los bordes de cada mitad.
const llenadoSegunModo = (modo) => (modo === 'paralelo' || modo === 'cruzado') ? '0.9' : '1.0';

// En pantallas estrechas (≤ 520 px, celulares ~390 px) el marco 16/9 limita el cubo por la altura
// y se ve chico. El CSS (base.css) le da al marco un aspecto 1/1 en pantallas angostas, para que
// limite el ancho del viewport; en paralelo/cruzado cada ojo ya queda limitado por su media
// anchura, así que acá volvemos al 16/9 (un marco alto solo agregaría espacio vacío). El llenado
// sube a 0,95 en pantallas angostas: margen justo para que el cubo no toque los bordes del marco.
const consultaEstrecha = (typeof matchMedia === 'function')
  ? matchMedia('(max-width: 520px)')
  : null;
const esEstrecho = () => Boolean(consultaEstrecha && consultaEstrecha.matches);
// En pantalla angosta el llenado sube a 0,95 en todos los modos: margen justo para que el cubo no
// toque los bordes del marco (ni del cuadro de cada ojo en paralelo/cruzado).
const llenadoSegunContexto = (modo) => esEstrecho() ? '0.95' : llenadoSegunModo(modo);
const aspectoSegunContexto = (modo) =>
  (esEstrecho() && (modo === 'paralelo' || modo === 'cruzado')) ? '16 / 9' : '';

function numeroComa(valor) {
  return String(Number(valor)).replace('.', ',');
}

function plantilla(texto, datos) {
  return String(texto == null ? '' : texto).replace(/\{([^}]+)\}/g, (_, clave) => (
    Object.prototype.hasOwnProperty.call(datos, clave) ? String(datos[clave]) : ''
  ));
}

// Texto oculto para lectores de pantalla en los enlaces que abren pestaña nueva.
function marcarNuevaPestana(enlace, ctx) {
  const aviso = document.createElement('span');
  aviso.className = 'sr-only';
  aviso.textContent = ' ' + ctx.t('formulas.catalogo.enlace.nuevaPestana');
  enlace.append(aviso);
}

function enlaceExterno(url, texto, ctx) {
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.rel = 'noopener noreferrer';
  enlace.target = '_blank';
  enlace.textContent = texto;
  marcarNuevaPestana(enlace, ctx);
  return enlace;
}

/** Deslizador de un ajuste (ventana o relieve) con su salida formateada. */
function crearDeslizador(ctx, clave, min, max, paso, valor, alCambiar) {
  const etiqueta = document.createElement('label');
  etiqueta.className = 'cubo-ajuste';
  const rotulo = document.createElement('span');
  rotulo.className = 'cubo-ajuste-rotulo';
  const salida = document.createElement('output');
  salida.textContent = numeroComa(valor);
  rotulo.append(document.createTextNode(ctx.t(clave) + ' '), salida);

  const entrada = document.createElement('input');
  entrada.type = 'range';
  entrada.min = String(min);
  entrada.max = String(max);
  entrada.step = String(paso);
  entrada.value = String(valor);
  salida.htmlFor = entrada.id = 'cubo-ajuste-' + clave.replace(/[^A-Za-z0-9_-]/g, '_');
  entrada.addEventListener('input', () => {
    salida.textContent = numeroComa(Number(entrada.value));
    alCambiar(Number(entrada.value));
  });

  etiqueta.append(rotulo, entrada);
  return { fila: etiqueta, entrada, salida };
}

export async function montar(el, ctx) {
  const raiz = document.createElement('div');
  raiz.className = 'cubo';

  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('cubo.titulo');

  const subtitulo = document.createElement('p');
  subtitulo.className = 'cubo-subtitulo';
  subtitulo.textContent = ctx.t('cubo.subtitulo');

  const credito = document.createElement('p');
  credito.className = 'cubo-credito';
  credito.append(
    document.createTextNode(ctx.t('cubo.credito.pre')),
    enlaceExterno(REPOSITORIO, 'apl-educubo', ctx),
    document.createTextNode(' · '),
    enlaceExterno(SITIO, ctx.t('cubo.credito.sitio'), ctx)
  );

  const licencia = document.createElement('p');
  licencia.className = 'cubo-licencia';
  licencia.textContent = ctx.t('cubo.licencia');

  let activo = true;
  let reticula = 3;
  let ejesVisibles = false;
  let letrasVisibles = true; // Paso 2: los cuadritos llevan reborde de color y letra flotante

  // ── Visor estéreo (motor unificado) ──
  const figura = document.createElement('figure');
  figura.className = 'cubo-figura';
  const vista = document.createElement('estereo-vista');
  vista.setAttribute('tipo', 'escena');
  vista.setAttribute('zoom', '');
  vista.setAttribute('paneo', '');
  vista.setAttribute('alt', ctx.t('cubo.titulo'));
  vista.setAttribute('llenado', llenadoSegunContexto(leerModo()));
  vista.setAttribute('elevacion', '30');
  // Encuadre según modo y ancho de pantalla: llenado y, en paralelo/cruzado angosto, el aspecto.
  function actualizarEncuadre(modo) {
    vista.setAttribute('llenado', llenadoSegunContexto(modo));
    const aspecto = aspectoSegunContexto(modo);
    if (aspecto) vista.style.setProperty('--ev-aspecto', aspecto);
    else vista.style.removeProperty('--ev-aspecto');
  }
  const alCambiarEstrecho = () => {
    if (activo) actualizarEncuadre(leerModo());
  };
  if (consultaEstrecha) {
    if (typeof consultaEstrecha.addEventListener === 'function') {
      consultaEstrecha.addEventListener('change', alCambiarEstrecho);
    } else if (typeof consultaEstrecha.addListener === 'function') {
      consultaEstrecha.addListener(alCambiarEstrecho); // MediaQueryList viejo (Safari ≤ 13)
    }
  }
  const desuscribirModo = alCambiarModo((modo) => {
    if (activo) actualizarEncuadre(modo);
  });

  // Modelo: el cubo de alambre, los ejes y las pegatinas se reconstruyen en el lugar (sin recrear el visor).
  const modelo = new THREE.Group();
  let grupoCubo = null;
  let grupoEjes = null;
  let grupoLetras = null;

  function construir() {
    if (grupoCubo) { modelo.remove(grupoCubo); grupoCubo.userData.liberar(); }
    if (grupoEjes) { modelo.remove(grupoEjes); grupoEjes.userData.liberar(); }
    if (grupoLetras) { modelo.remove(grupoLetras); grupoLetras.userData.liberar(); }
    grupoCubo = crearCuboAlambre(THREE, { n: reticula });
    grupoEjes = crearEjesCubo(THREE, { lado: reticula });
    grupoLetras = crearPegatinasCubo(THREE, { n: reticula });
    grupoEjes.visible = ejesVisibles;
    // Los rebordes de color quedan siempre; el botón «Letras» apaga solo la capa de letras.
    if (grupoLetras.userData.letras) grupoLetras.userData.letras.visible = letrasVisibles;
    modelo.add(grupoCubo, grupoEjes, grupoLetras);
  }

  vista.escena = () => modelo;

  // ── Controles de cámara y de escena ──
  const controles = document.createElement('div');
  controles.className = 'cubo-controles lugares-botones';

  const etiquetaReticula = document.createElement('label');
  etiquetaReticula.className = 'cubo-reticula';
  const textoReticula = document.createElement('span');
  textoReticula.textContent = ctx.t('cubo.reticula');
  const selectorReticula = document.createElement('select');
  for (const n of [3, 2]) {
    const opcion = document.createElement('option');
    opcion.value = String(n);
    opcion.textContent = plantilla(ctx.t('cubo.reticula.opcion'), { n });
    selectorReticula.append(opcion);
  }
  selectorReticula.value = '3';
  selectorReticula.addEventListener('change', () => {
    if (!activo) return;
    reticula = Number(selectorReticula.value) === 2 ? 2 : 3;
    construir();
    vista.redibujar();
  });
  etiquetaReticula.append(textoReticula, selectorReticula);

  const botonEjes = document.createElement('button');
  botonEjes.type = 'button';
  botonEjes.setAttribute('aria-pressed', 'false');
  botonEjes.textContent = ctx.t('cubo.ejes');
  botonEjes.addEventListener('click', () => {
    if (!activo || !grupoEjes) return;
    ejesVisibles = !ejesVisibles;
    grupoEjes.visible = ejesVisibles;
    botonEjes.setAttribute('aria-pressed', String(ejesVisibles));
    vista.redibujar();
  });

  const botonLetras = document.createElement('button');
  botonLetras.type = 'button';
  botonLetras.setAttribute('aria-pressed', 'true');
  botonLetras.textContent = ctx.t('cubo.letras');
  botonLetras.addEventListener('click', () => {
    if (!activo || !grupoLetras) return;
    letrasVisibles = !letrasVisibles;
    // Solo la capa de letras: los rebordes de color siguen visibles con «Letras» apagado.
    if (grupoLetras.userData.letras) grupoLetras.userData.letras.visible = letrasVisibles;
    botonLetras.setAttribute('aria-pressed', String(letrasVisibles));
    vista.redibujar();
  });

  const botonRecentrar = document.createElement('button');
  botonRecentrar.type = 'button';
  botonRecentrar.textContent = ctx.t('cubo.recentrar');
  botonRecentrar.addEventListener('click', () => {
    if (activo) vista.recentrar();
  });

  controles.append(etiquetaReticula, botonEjes, botonLetras, botonRecentrar);

  // ── Panel colapsable de ajustes (ventana y relieve, neutros = comportamiento de siempre) ──
  const ajustes = document.createElement('details');
  ajustes.className = 'cubo-ajustes';
  const resumen = document.createElement('summary');
  resumen.textContent = ctx.t('cubo.ajustes');
  ajustes.append(resumen);

  function aplicar() {
    vista.fijarAjustesObjeto({
      ventana: Number(deslizadorVentana.entrada.value),
      relieve: Number(deslizadorRelieve.entrada.value)
    });
  }

  const deslizadorVentana = crearDeslizador(ctx, 'cubo.ventana', 0, 1, 0.05, 0, aplicar);
  const deslizadorRelieve = crearDeslizador(ctx, 'cubo.relieve', 0, 1.5, 0.05, 1, aplicar);

  const botonRestablecer = document.createElement('button');
  botonRestablecer.type = 'button';
  botonRestablecer.textContent = ctx.t('cubo.restablecer');
  botonRestablecer.addEventListener('click', () => {
    if (!activo) return;
    deslizadorVentana.entrada.value = '0';
    deslizadorVentana.salida.textContent = numeroComa(0);
    deslizadorRelieve.entrada.value = '1';
    deslizadorRelieve.salida.textContent = numeroComa(1);
    vista.restablecerAjustesObjeto();
  });

  ajustes.append(deslizadorVentana.fila, deslizadorRelieve.fila, botonRestablecer);

  construir();
  figura.append(vista);
  raiz.append(titulo, subtitulo, credito, licencia, figura, controles, ajustes,
    crearBarraVista(ctx, () => vista, 'cubo-educubo'));
  el.replaceChildren(raiz);

  return {
    desmontar() {
      activo = false;
      desuscribirModo();
      if (consultaEstrecha) {
        if (typeof consultaEstrecha.removeEventListener === 'function') {
          consultaEstrecha.removeEventListener('change', alCambiarEstrecho);
        } else if (typeof consultaEstrecha.removeListener === 'function') {
          consultaEstrecha.removeListener(alCambiarEstrecho); // MediaQueryList viejo (Safari ≤ 13)
        }
      }
    }
  };
}
