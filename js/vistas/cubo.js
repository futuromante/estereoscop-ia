// Pestaña «Cubo» (Pasos 1 a 3): educubo de alambre rotable en estéreo, con giros animados por
// piezas rígidas, rebordes de color y letras flotantes por cuadrito (capas separables: el botón
// «Letras» apaga solo las letras), HUD APL y botonera táctil. Las teclas se traducen a la vista
// actual de la cámara (como TraducirGiros en apl-educubo): el cubo gira la cara que el usuario ve.
// El educubo es el proyecto original de Gabriel Chapunov (apl-educubo, GPL-3.0-or-later); esta
// pestaña, escrita de cero para estereoscopIA, reproduce los comandos del educubo.apl (verificados
// contra GNU APL 2.0 en visor-src/src/cubo/motor-cubo.ts).

import * as THREE from 'three';
import { leerModo, alCambiarModo } from '../estereo/modo.js';
import { crearBarraVista } from '../relieve/barra-vista.js';
import { crearEjesCubo } from '../cubo/escena-alambre.js';
import { crearCubitosCubo } from '../cubo/cubitos.js';
import { crearControladorGiros } from '../cubo/giros-cubo.js';
import { estadoResuelto } from '../cubo/estado-cubo.js';
import { giroDesdeTecla, traducirGiroSegunVista } from '../cubo/motor-cubo.js';
import '../estereo/estereo-vista.js';

const REPOSITORIO = 'https://github.com/estudiochapunov/apl-educubo';
const SITIO = 'https://estudiochapunov.github.io/apl-educubo/';

// Teclas de la botonera y del teclado, en el orden del modo interactivo de apl-educubo:
// R r L l U u D e F f B b, donde «e» ejecuta D′ (la tecla «d» gira la cámara en la TUI).
const TECLAS = ['R', 'r', 'L', 'l', 'U', 'u', 'D', 'e', 'F', 'f', 'B', 'b'];

// En paralelo/cruzado cada ojo ocupa media anchura: con el llenado de mono/anaglifo
// el modelo se corta contra los bordes de cada mitad.
const llenadoSegunModo = (modo) => (modo === 'paralelo' || modo === 'cruzado') ? '0.9' : '1.0';

// En ventanas verticales angostas (≤ 47,5 rem de ancho, celulares ~390 px y tabletas angostas)
// el marco 16/9 limita el cubo por la altura y se ve chico. El CSS (base.css) le da al marco un
// aspecto 1/1 en ese rango, para que limite el ancho del viewport; en paralelo/cruzado cada ojo
// ya queda limitado por su media anchura, así que acá volvemos al 16/9 (un marco alto solo
// agregaría espacio vacío). El llenado sube a 0,95 en pantallas angostas: margen justo para que
// el cubo no toque los bordes del marco. En apaisado la barra lateral sigue siendo columna.
// La consulta debe ser idéntica a la de base.css (misma frontera del patrón de celular).
const consultaEstrecha = (typeof matchMedia === 'function')
  ? matchMedia('(max-width: 47.5rem) and (orientation: portrait)')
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

/** Deslizador de un ajuste (ventana, relieve o salida) con su salida formateada. */
function crearDeslizador(ctx, clave, min, max, paso, valor, alCambiar, formatear = numeroComa) {
  const etiqueta = document.createElement('label');
  etiqueta.className = 'cubo-ajuste';
  const rotulo = document.createElement('span');
  rotulo.className = 'cubo-ajuste-rotulo';
  const salida = document.createElement('output');
  salida.textContent = formatear(valor);
  rotulo.append(document.createTextNode(ctx.t(clave) + ' '), salida);

  const entrada = document.createElement('input');
  entrada.type = 'range';
  entrada.min = String(min);
  entrada.max = String(max);
  entrada.step = String(paso);
  entrada.value = String(valor);
  salida.htmlFor = entrada.id = 'cubo-ajuste-' + clave.replace(/[^A-Za-z0-9_-]/g, '_');
  entrada.addEventListener('input', () => {
    salida.textContent = formatear(Number(entrada.value));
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
  let letrasVisibles = true; // los cuadritos llevan reborde de color y letra flotante (capas separables)
  let idioma = (document.documentElement.lang === 'en') ? 'en' : 'es';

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

  // Modelo: los cubitos rígidos y los ejes se reconstruyen en el lugar (sin recrear el visor).
  const modelo = new THREE.Group();
  let grupoCubos = null;
  let grupoEjes = null;

  function construir(estado) {
    if (grupoCubos) { modelo.remove(grupoCubos); grupoCubos.userData.liberar(); }
    if (grupoEjes) { modelo.remove(grupoEjes); grupoEjes.userData.liberar(); }
    grupoCubos = crearCubitosCubo(THREE, { n: reticula, estado, idioma });
    // Los rebordes de color quedan siempre; el botón «Letras» apaga solo la capa de letras
    // (userData.esLetra de cada cuadrito, dentro de su pieza rígida).
    grupoCubos.userData.fijarLetras(letrasVisibles);
    grupoEjes = crearEjesCubo(THREE, { lado: reticula });
    grupoEjes.visible = ejesVisibles;
    modelo.add(grupoCubos, grupoEjes);
  }

  vista.escena = () => modelo;

  /** Giro REAL del modelo para la tecla/botón recibido, según la vista vigente de la cámara (como
   *  TraducirGiros en apl-educubo): el cubo gira la cara que el usuario ve y el HUD muestra el
   *  giro real aplicado. Si el visor todavía no puede dar la base de cámara (o la base llega
   *  degenerada), la traducción devuelve el mismo giro: comportamiento de siempre. */
  function giroSegunVista(giro) {
    if (!giro || typeof vista.obtenerBaseCamara !== 'function') return giro;
    try {
      return traducirGiroSegunVista(giro, vista.obtenerBaseCamara());
    } catch (_) {
      return giro; // el visor sin escena montada: la tecla gira como siempre
    }
  }

  // ── HUD APL (fuera del lienzo estéreo, debajo del visor) ──
  const hud = document.createElement('div');
  hud.className = 'cubo-hud';

  const filaComando = document.createElement('p');
  filaComando.className = 'cubo-hud-fila';
  const rotuloComando = document.createElement('span');
  rotuloComando.className = 'cubo-hud-rotulo';
  rotuloComando.textContent = ctx.t('cubo.hud.comando');
  const comandoCorto = document.createElement('code');
  const comandoDetalle = document.createElement('span');
  comandoDetalle.className = 'cubo-hud-detalle';
  filaComando.append(rotuloComando, comandoCorto, comandoDetalle);

  const filaEstado = document.createElement('p');
  filaEstado.className = 'cubo-hud-fila';
  const rotuloEstado = document.createElement('span');
  rotuloEstado.className = 'cubo-hud-rotulo';
  rotuloEstado.textContent = ctx.t('cubo.hud.estado');
  const estadoSalida = document.createElement('code');
  estadoSalida.className = 'cubo-hud-estado-texto';
  filaEstado.append(rotuloEstado, estadoSalida);

  const filaCuenta = document.createElement('p');
  filaCuenta.className = 'cubo-hud-fila';
  const contador = document.createElement('span');
  contador.className = 'cubo-hud-contador';
  const botonDeshacer = document.createElement('button');
  botonDeshacer.type = 'button';
  botonDeshacer.textContent = ctx.t('cubo.hud.deshacer');
  const botonReiniciar = document.createElement('button');
  botonReiniciar.type = 'button';
  botonReiniciar.textContent = ctx.t('cubo.hud.reiniciar');
  botonDeshacer.addEventListener('click', () => { if (activo) controlador.deshacer(); });
  botonReiniciar.addEventListener('click', () => { if (activo) controlador.reiniciar(); });
  filaCuenta.append(contador, botonDeshacer, botonReiniciar);

  // Botonera compacta de los 12 giros (también para celular): la etiqueta es la TECLA.
  const botonera = document.createElement('div');
  botonera.className = 'cubo-giros';
  botonera.setAttribute('role', 'group');
  botonera.setAttribute('aria-label', ctx.t('cubo.hud.giros'));
  for (const tecla of TECLAS) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.textContent = tecla;
    if (tecla === 'e') boton.title = ctx.t('cubo.hud.leyenda.e');
    boton.addEventListener('click', () => {
      if (!activo) return;
      const giro = giroSegunVista(giroDesdeTecla(tecla));
      if (giro) controlador.encolarGiro(giro);
    });
    botonera.append(boton);
  }

  const leyenda = document.createElement('p');
  leyenda.className = 'cubo-hud-leyenda';
  leyenda.textContent = ctx.t('cubo.hud.leyenda');

  hud.append(filaComando, filaEstado, filaCuenta, botonera, leyenda);

  function actualizarHUD(datos) {
    if (datos.comando) {
      comandoCorto.textContent = datos.comando.corto;
      comandoDetalle.textContent = datos.comando.detalle;
    } else {
      comandoCorto.textContent = '—';
      comandoDetalle.textContent = ctx.t('cubo.hud.sinComando');
    }
    estadoSalida.textContent = datos.estado;
    contador.textContent = plantilla(ctx.t('cubo.hud.movimientos'), { n: datos.movimientos });
    botonDeshacer.disabled = !controlador.puedeDeshacer();
  }

  // ── Barra lateral de controles (patrón del editor 3D de texto poético: aside a la derecha con
  //    fondo #f7f2e4, plegable con botón de aria-expanded; en celular queda como panel
  //    superpuesto y, plegada, un chip sobre la figura alineado a la derecha) ──
  const cuerpo = document.createElement('div');
  cuerpo.className = 'cubo-cuerpo';
  const principal = document.createElement('div');
  principal.className = 'cubo-principal';
  const lateral = document.createElement('aside');
  lateral.className = 'cubo-lateral';
  lateral.setAttribute('aria-label', ctx.t('cubo.ajustes'));
  const botonLateral = document.createElement('button');
  botonLateral.type = 'button';
  botonLateral.className = 'cubo-lateral-btn';
  botonLateral.textContent = ctx.t('cubo.ajustes');
  botonLateral.setAttribute('aria-expanded', 'true');
  botonLateral.setAttribute('aria-controls', 'cubo-lateral-cuerpo');
  const lateralCuerpo = document.createElement('div');
  lateralCuerpo.className = 'cubo-lateral-cuerpo';
  lateralCuerpo.id = 'cubo-lateral-cuerpo';
  function plegarLateral(plegada) {
    lateral.classList.toggle('plegada', plegada);
    botonLateral.setAttribute('aria-expanded', String(!plegada));
    // La figura cambia de ancho: el ResizeObserver del visor redibuja solo, pero disparar el
    // redibujar() de siempre asegura el reencuadre inmediato al plegar o desplegar la barra.
    if (activo) vista.redibujar();
  }
  botonLateral.addEventListener('click', () => plegarLateral(!lateral.classList.contains('plegada')));

  // ── Controles de cámara y de escena (viven en la barra lateral) ──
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
    const estadoInicial = estadoResuelto(reticula);
    construir(estadoInicial);
    controlador.fijarEscena(grupoCubos, reticula, estadoInicial);
    actualizarHUD({ estado: estadoInicial, movimientos: 0, comando: null });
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
    if (!activo || !grupoCubos) return;
    letrasVisibles = !letrasVisibles;
    // Solo la capa de letras: los rebordes de color siguen visibles con «Letras» apagado.
    grupoCubos.userData.fijarLetras(letrasVisibles);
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

  // ── Ajustes de la escena (ventana, relieve y «Salir de la pantalla»; neutros = comportamiento
  //    de siempre): siempre desplegados, dentro de la barra lateral ──
  const ajustes = document.createElement('div');
  ajustes.className = 'cubo-ajustes';

  function aplicar() {
    vista.fijarAjustesObjeto({
      ventana: Number(deslizadorVentana.entrada.value),
      relieve: Number(deslizadorRelieve.entrada.value),
      salida: Number(deslizadorSalida.entrada.value)
    });
    actualizarPresetsSalida();
  }

  const deslizadorVentana = crearDeslizador(ctx, 'cubo.ventana', 0, 1, 0.05, 0, aplicar);
  const deslizadorRelieve = crearDeslizador(ctx, 'cubo.relieve', 0, 1.5, 0.05, 1, aplicar);

  // Sección «Salir de la pantalla»: tres presets y barra fina de 0 a 1 (paso 0,05).
  const seccionSalida = document.createElement('div');
  seccionSalida.className = 'cubo-salida';
  const tituloSalida = document.createElement('p');
  tituloSalida.className = 'cubo-salida-titulo';
  tituloSalida.textContent = ctx.t('cubo.salida.titulo');
  const formatearSalida = (v) => Math.round(v * 100) + ' %';
  const filaPresets = document.createElement('div');
  filaPresets.className = 'cubo-salida-presets lugares-botones';
  filaPresets.setAttribute('role', 'group');
  filaPresets.setAttribute('aria-label', ctx.t('cubo.salida.titulo'));
  const presetsSalida = [
    { valor: 0, clave: 'cubo.salida.detras' },
    { valor: 0.25, clave: 'cubo.salida.vidrio' },
    { valor: 0.75, clave: 'cubo.salida.sale' },
  ];
  const botonesSalida = presetsSalida.map((p) => {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.textContent = ctx.t(p.clave);
    boton.setAttribute('aria-pressed', 'false');
    boton.addEventListener('click', () => {
      if (!activo) return;
      deslizadorSalida.entrada.value = String(p.valor);
      deslizadorSalida.salida.textContent = formatearSalida(p.valor);
      aplicar();
    });
    filaPresets.append(boton);
    return { boton, valor: p.valor };
  });
  function actualizarPresetsSalida() {
    const actual = Number(deslizadorSalida.entrada.value);
    for (const { boton, valor } of botonesSalida) boton.setAttribute('aria-pressed', String(Math.abs(actual - valor) < 1e-6));
  }
  const deslizadorSalida = crearDeslizador(ctx, 'cubo.salida', 0, 1, 0.05, 0, aplicar, formatearSalida);
  // Estado inicial «Detrás» marcado en los presets (aria-pressed) y clase de la barra fina
  // (`.cubo-ajuste-salida` de css/base.css hace el riel más fino).
  deslizadorSalida.fila.classList.add('cubo-ajuste-salida');
  actualizarPresetsSalida();
  seccionSalida.append(tituloSalida, filaPresets, deslizadorSalida.fila);

  const botonRestablecer = document.createElement('button');
  botonRestablecer.type = 'button';
  botonRestablecer.textContent = ctx.t('cubo.restablecer');
  botonRestablecer.addEventListener('click', () => {
    if (!activo) return;
    deslizadorVentana.entrada.value = '0';
    deslizadorVentana.salida.textContent = numeroComa(0);
    deslizadorRelieve.entrada.value = '1';
    deslizadorRelieve.salida.textContent = numeroComa(1);
    deslizadorSalida.entrada.value = '0';
    deslizadorSalida.salida.textContent = formatearSalida(0);
    actualizarPresetsSalida();
    vista.restablecerAjustesObjeto();
  });

  ajustes.append(deslizadorVentana.fila, deslizadorRelieve.fila, seccionSalida, botonRestablecer);

  // ── Giros: teclado + controlador de animación ──
  const controlador = crearControladorGiros({
    THREE,
    idioma, // el detalle del comando APL del HUD sale en el idioma del sitio
    redibujar: () => { if (activo) vista.redibujar(); },
    alAplicar: (datos) => { if (activo) actualizarHUD(datos); },
  });

  const estadoInicial = estadoResuelto(reticula);
  construir(estadoInicial);
  controlador.fijarEscena(grupoCubos, reticula, estadoInicial);

  const alTeclear = (ev) => {
    if (!activo || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const destino = ev.target;
    if (destino && (
      destino.tagName === 'INPUT' || destino.tagName === 'SELECT' || destino.tagName === 'TEXTAREA' ||
      destino.isContentEditable
    )) return; // el foco está en un control: las teclas escriben ahí, no giran el cubo
    const giro = giroSegunVista(giroDesdeTecla(ev.key));
    if (!giro) return;
    ev.preventDefault();
    controlador.encolarGiro(giro);
  };
  document.addEventListener('keydown', alTeclear);

  actualizarHUD({ estado: estadoInicial, movimientos: 0, comando: null });

  // En pantalla angosta (celular) la barra arranca plegada: queda el chip «Ajustes» sobre la
  // figura (alineado a la derecha, sin scroll) y el panel se abre superpuesto al tocarlo.
  if (esEstrecho()) plegarLateral(true);

  figura.append(vista);
  lateralCuerpo.append(controles, ajustes);
  lateral.append(botonLateral, lateralCuerpo);
  principal.append(figura, hud, crearBarraVista(ctx, () => vista, 'cubo-educubo'));
  cuerpo.append(principal, lateral);
  raiz.append(titulo, subtitulo, credito, licencia, cuerpo);
  el.replaceChildren(raiz);

  return {
    desmontar() {
      activo = false;
      desuscribirModo();
      document.removeEventListener('keydown', alTeclear); // limpiar el listener de teclado
      controlador.desmontar(); // cancelar RAF y cola de giros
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
