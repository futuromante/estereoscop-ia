// Componente web <estereo-vista>: visor estéreo puro (sin compilación).
// Reusa js/estereo/escena.js, camara.js y anaglifo.js (lógica del visor F1).
import * as THREE from 'three';
import { Visor3D } from './escena.js';
import { DUBOIS_ROJO_CIAN, mezclarAnaglifo } from './anaglifo.js';
import {
  parametrosEstereo, parametrosSalida, rangoVisible, medianaProfundidadVisible,
  estimarVistaFisica, bordeConParalaje, factorEncuadreBorde, limitarSalida,
  REGLAS_BLENDER, factoresAjusteEstereo, limitarAjustesObjeto, SUAVIZADO_SALIDA_MS
} from './camara.js';
import { MODOS, leerModo, fijarModo, alCambiarModo, movimientoReducido, hayWebGL, limitarZoom } from './modo.js';

/** Lector mínimo de CONSTELACIÓN 0.1 / osamenta 0.1 (solo lectura, aproximado). Devuelve [{texto, x, y, z}] en em.
 *  La composición completa (§3.2: giros, pivotes, variantes) la hará el parser del editor P1.2; se enchufa con `lectorCst`. */
export function leerCstMinimo(texto) {
  const nodos = new Map();
  const raices = [];
  let cabecera = false;
  for (const crudo of String(texto).split(/\r?\n/)) {
    const linea = crudo.trim();
    if (!linea || linea.startsWith('#')) continue;
    if (!cabecera) { cabecera = /^(constelacion|osamenta)\s+\d+\.\d+$/.test(linea); continue; }
    const tokens = linea.match(/[^\s=]+="(?:[^"\\]|\\.)*"|\S+/g) || [];
    if (tokens[0] !== 'nodo' || !tokens[1]) continue;
    const campos = {};
    for (const tk of tokens.slice(2)) {
      const eq = tk.indexOf('=');
      if (eq < 1) continue;
      let val = tk.slice(eq + 1);
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1).replace(/\\n/g, ' ').replace(/\\(["\\])/g, '$1');
      campos[tk.slice(0, eq)] = val;
    }
    const nodo = { id: tokens[1], campos, hijos: [] };
    nodos.set(nodo.id, nodo);
    const padre = campos.en && nodos.get(campos.en);
    if (padre) padre.hijos.push(nodo); else raices.push(nodo);
  }
  const salida = [];
  const cursor = { x: 0, y: 0, primero: true };
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  function recorrer(nodo, z, tracking) {
    if (nodo.campos.clase === 'verso') {
      if (!cursor.primero) cursor.y += 1.4;
      cursor.x = 0;
    }
    const zNodo = z + num(nodo.campos.z);
    if (nodo.campos.texto) {
      const ancho = nodo.campos.texto.length * 0.6;
      salida.push({ texto: nodo.campos.texto, x: cursor.x + num(nodo.campos.x) + ancho / 2, y: -(cursor.y + num(nodo.campos.y)), z: zNodo });
      cursor.x += ancho + tracking + (nodo.campos.clase === 'palabra' || nodo.campos.clase === 'verso' ? 0.3 : 0);
      cursor.primero = false;
    }
    const escalera = num(nodo.campos.escalera);
    nodo.hijos.forEach((hijo, k) => recorrer(hijo, zNodo + k * escalera, num(nodo.campos.tracking)));
  }
  for (const raiz of raices) recorrer(raiz, 0, 0);
  return salida;
}

const TAN_V = 18 / 85 / 1.4; // ≈ 0.1513, lente 85 mm, sensor 36 mm (como el visor F1)
const COLOR_DEFECTO = '#121315';
const EM_PX = 96;

function _numAttr(el, name, def) {
  const crudo = el.getAttribute(name);
  if (crudo === null || crudo.trim() === '') return def; // Number(null) daría 0
  const a = Number(crudo);
  return Number.isFinite(a) ? a : def;
}

function _limitarZoom(z) {
  // Mismo rango de siempre (0,25 a 8), definido una sola vez en modo.js.
  return limitarZoom(z);
}

function _hexNumero(hex) {
  return parseInt(String(hex || '').startsWith('#') ? String(hex).slice(1) : String(hex), 16) || 0;
}

function _parseHex(hex) {
  const c = String(hex || '').startsWith('#') ? String(hex).slice(1) : String(hex);
  return new THREE.Color(
    parseInt(c.slice(0, 2), 16) / 255,
    parseInt(c.slice(2, 4), 16) / 255,
    parseInt(c.slice(4, 6), 16) / 255
  );
}

export class EstereoVista extends HTMLElement {
  static get observedAttributes() {
    return ['modo', 'src', 'izq', 'der', 'texto', 'fondo', 'azimut', 'elevacion', 'girar', 'profundidad', 'poster', 'llenado', 'paneo'];
  }

  constructor() {
    super();
    const sombra = this.attachShadow({ mode: 'open' });
    const estilo = document.createElement('style');
    estilo.textContent = `
      :host { display: block; position: relative; aspect-ratio: var(--ev-aspecto, 16/9); }
      .marco { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; }
      .contenido { position: absolute; inset: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
      :host([data-doble]) { aspect-ratio: var(--ev-aspecto-doble, var(--ev-aspecto, 16/9)); }
      [part="boton-3d"] { font: 600 .85rem/1 system-ui, sans-serif; padding: .6rem .9rem; border-radius: 4px; border: 1px solid currentColor; background: rgba(0,0,0,.55); color: #fff; cursor: pointer; }
      canvas, img { display: block; width: 100%; height: 100%; object-fit: contain; }
    `;
    const marco = document.createElement('div');
    marco.setAttribute('part', 'marco');
    marco.className = 'marco';
    const contenido = document.createElement('div');
    contenido.className = 'contenido';
    const slot = document.createElement('slot');
    // Superposición a paralaje cero (plano de la pantalla): marco de referencia y ventana flotante.
    // pointer-events: none para no tapar el objeto ni los controles.
    const superposicion = document.createElement('div');
    superposicion.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;overflow:hidden';
    marco.appendChild(contenido);
    marco.appendChild(slot);
    marco.appendChild(superposicion);
    sombra.appendChild(estilo);
    sombra.appendChild(marco);

    this._sombra = sombra;
    this._marco = marco;
    this._contenido = contenido;
    this._superposicion = superposicion;

    this._tipo = null;
    this._modoAttr = null;
    this._src = null;
    this._izq = null;
    this._der = null;
    this._texto = null;
    this._fondoAttr = null;
    this._azimut = 30;
    this._elevacion = 20;
    this._llenado = 0.8;
    this._girar = false;
    this._profundidad = -0.0071;
    this._poster = null;
    this._alt = null;
    this._forzar3D = false;
    this._zoom = 1;
    this._zoomBase = 1;
    this._zoomListeners = null;
    // Paneo (capa 2, optativo con el atributo `paneo`): desplazamiento de la mira como fracción
    // del encuadre de un ojo. En (0, 0) el comportamiento es idéntico al de siempre.
    this._pan = { x: 0, y: 0 };
    this._panBoton = false;
    // Ajustes de los objetos 3D (fase C): ventana (adelanto del plano de convergencia), relieve
    // (factor de la base) y salida («Salir de la pantalla»). Los neutros
    // { ventana: 0, relieve: 1, salida: 0 } reproducen el comportamiento anterior exacto.
    this._ajustes = { ventana: 0, relieve: 1, salida: 0 };
    // Suavizado exponencial (~180 ms) del VALOR DE CONTROL «Salir de la pantalla» y de la razón
    // normalizada uMed de la mediana en (0, 1): cada cuadro evalúa parametrosSalida sobre el
    // rango del cuadro, así girar, acercar o alejar nunca deja la convergencia delante del
    // objeto (C < zCercano) ni excede el tope frontal, y el encuadre sale del mismo resultado
    // renderizado.
    this._suaveSalida = null;
    this._ultimoSuave = 0;
    this._transicionSalida = false;

    this._v = null;
    this._canvas = null;
    this._rafId = 0;
    this._sucio = false;
    this._visible = true;
    this._conectado = false;
    this._io = null;
    this._ro = null;
    this._modoUnsub = null;
    this._punteros = null;
    this._imgIzq = null;
    this._imgDer = null;
    this._escena = null;
    this._curva = null;
    this._lectorCst = null;
    this._centro3D = null;
    this._radio3D = 1;
    this._listoDisparado = false;
    // El estado inicial se pone al conectar: un constructor no puede agregar atributos
    // (si no, document.createElement('estereo-vista') falla cuando el elemento ya está registrado).
  }

  set escena(fn) { this._escena = typeof fn === 'function' ? fn : null; this._rearmar(); }
  get escena() { return this._escena; }
  set curva(fn) { this._curva = typeof fn === 'function' ? fn : null; this._rearmar(); }
  get curva() { return this._curva; }
  set lectorCst(fn) { this._lectorCst = typeof fn === 'function' ? fn : null; this._rearmar(); }
  get lectorCst() { return this._lectorCst; }

  /** Vuelve a la vista inicial: azimut y elevación de los atributos (o los valores por defecto). */
  reiniciarVista() {
    this._azimut = _numAttr(this, 'azimut', 30);
    this._elevacion = _numAttr(this, 'elevacion', 20);
    this._zoom = 1;
    this._sucio = true;
  }

  /** Base de la cámara en coordenadas de mundo, con los mismos ángulos _azimut/_elevacion que usa
   *  _dibujar3D: frente apunta DESDE el cubo HACIA la cámara, arriba es el vector up de la cámara
   *  y derecha el vector right (ambos con el up (0,1,0) del lookAt de siempre). Devuelve
   *  { frente: [x,y,z], arriba: [x,y,z], derecha: [x,y,z] }. Método público y optativo para las
   *  vistas que lo pidan (la pestaña del cubo lo usa para traducir las teclas de giro a la vista
   *  actual, como TraducirGiros en apl-educubo): no cambia ningún comportamiento por defecto del
   *  visor ni toca la escena. */
  obtenerBaseCamara() {
    const a = this._azimut * Math.PI / 180;
    const e = this._elevacion * Math.PI / 180;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a));
    // Misma orientación que la cámara de _dibujar3D (posición en +dir mirando al centro, con el
    // up (0,1,0)): la matriz lookAt da los ejes right/up que _dibujar3D lee del quaternion.
    const orientacion = new THREE.Matrix4().lookAt(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3().copy(dir).negate(),
      new THREE.Vector3(0, 1, 0)
    );
    const q = new THREE.Quaternion().setFromRotationMatrix(orientacion);
    const derecha = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const arriba = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    return {
      frente: [dir.x, dir.y, dir.z],
      arriba: [arriba.x, arriba.y, arriba.z],
      derecha: [derecha.x, derecha.y, derecha.z],
    };
  }

  /** Fuerza un redibujo y resuelve con un Blob PNG (o null si todavía no hay canvas). */
  capturarPNG() {
    return new Promise((resolver) => {
      if (!this._canvas || typeof this._canvas.toBlob !== 'function') { resolver(null); return; }
      this._sucio = true;
      if (typeof this._dibujar === 'function') this._dibujar();
      this._canvas.toBlob((blob) => resolver(blob || null), 'image/png');
    });
  }

  /** Marca la escena sucia y redibuja sin recrear el contexto WebGL ni el Visor3D. Recalcula el
   *  encuadre (caja y radio del modelo), útil cuando la escena cambió en el lugar (por ejemplo,
   *  se reconstruyeron los objetos de un grupo). Si el contenido no es 3D, solo marca y redibuja. */
  redibujar() {
    if (!this._conectado) return;
    if (this._v && this._v.modelo) this._calcularEncuadre();
    this._sucio = true;
    this._dibujar();
  }

  /** Copia del paneo vigente (fracciones del ancho y del alto de un ojo). */
  get paneo() { return { x: this._pan.x, y: this._pan.y }; }

  /** Fija el paneo (fracciones del encuadre de un ojo, acotadas a [−1, 1]) y redibuja. */
  fijarPaneo(x, y) {
    const acotar = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
    this._pan.x = acotar(x);
    this._pan.y = acotar(y);
    this._sucio = true;
    this._dibujar();
  }

  /** Vuelve el paneo a (0, 0): el objeto vuelve al centro del encuadre. */
  recentrar() {
    this.fijarPaneo(0, 0);
  }

  /** Copia de los ajustes de los objetos 3D (ventana, relieve y salida). */
  get ajustesObjeto() { return { ...this._ajustes }; }

  set ajustesObjeto(valor) { this.fijarAjustesObjeto(valor); }

  /** Valor del control «Salir de la pantalla» (0 = detrás, 0,25 = en el vidrio, 0,75 = sale, 1 = tope). */
  get salida() { return this._ajustes.salida; }
  set salida(valor) { this.fijarAjustesObjeto({ ...this._ajustes, salida: valor }); }

  /** Fija los ajustes de los objetos 3D (AjustesObjeto3D: ventana, relieve y salida), acotados con
   *  limitarAjustesObjeto (ventana y salida en [0, 1], relieve en [0, 1,5]; un valor no finito vuelve
   *  al neutro). Con los neutros { 0, 1, 0 } la cámara estéreo es exactamente la de siempre.
   *  Con salida > 0 manda salida sobre ventana/relieve; al volver a 0 se restauran estos últimos. */
  fijarAjustesObjeto(valor) {
    this._ajustes = limitarAjustesObjeto(valor && typeof valor === 'object' ? valor : {});
    this._sucio = true;
    this._dibujar();
  }

  /** Vuelve los ajustes al neutro: ventana 0, relieve 1 y salida 0. */
  restablecerAjustesObjeto() {
    this.fijarAjustesObjeto({ ventana: 0, relieve: 1, salida: 0 });
  }

  /** Suavizado exponencial del VALOR DE CONTROL (salida) y de la razón normalizada uMed de la
   *  mediana en (0, 1) (0 = frente, 1 = fondo). El suavizado vive en el control, NO en (base,
   *  1/C): cada cuadro evalúa parametrosSalida sobre el rango del cuadro, así girar, acercar o
   *  alejar nunca deja la convergencia delante del objeto (C < zCercano) ni excede el tope
   *  frontal, y el encuadre (factor y ventana flotante) sale del mismo resultado renderizado.
   *  Con salida === 0 fija el valor exacto inmediato; al converger fija el objetivo exacto y deja
   *  de pedir cuadros. Si este cuadro no hubo mediana observable se conserva la última. */
  _suavizarControlSalida(salidaObjetivo, uMedObjetivo) {
    const ahora = performance.now();
    const dt = Math.max(0, ahora - this._ultimoSuave);
    this._ultimoSuave = ahora;
    if (this._suaveSalida === null) {
      // Primer cuadro con salida > 0: el control nace en el objetivo, sin retraso.
      this._suaveSalida = { salida: salidaObjetivo, uMed: uMedObjetivo, uMedValida: uMedObjetivo !== null };
      this._transicionSalida = false;
      return { salida: salidaObjetivo, uMed: uMedObjetivo };
    }
    const previa = this._suaveSalida;
    const alpha = dt > 0 ? 1 - Math.exp(-dt / SUAVIZADO_SALIDA_MS) : 0;
    let salidaNueva = previa.salida + (salidaObjetivo - previa.salida) * alpha;
    if (Math.abs(salidaNueva - salidaObjetivo) <= 1e-6) salidaNueva = salidaObjetivo;
    let uMedNueva;
    if (uMedObjetivo !== null) {
      if (previa.uMedValida && previa.uMed !== null) {
        uMedNueva = previa.uMed + (uMedObjetivo - previa.uMed) * alpha;
        if (Math.abs(uMedNueva - uMedObjetivo) <= 1e-6) uMedNueva = uMedObjetivo;
      } else {
        uMedNueva = uMedObjetivo;
      }
    } else {
      uMedNueva = previa.uMedValida ? previa.uMed : null; // sin mediana observable: se conserva la última
    }
    this._suaveSalida = { salida: salidaNueva, uMed: uMedNueva, uMedValida: uMedNueva !== null };
    this._transicionSalida = salidaNueva !== salidaObjetivo || (uMedObjetivo !== null && uMedNueva !== uMedObjetivo);
    if (this._transicionSalida) this._sucio = true; // mantiene el bucle de render bajo demanda activo
    return { salida: salidaNueva, uMed: uMedNueva };
  }

  /** Marco de referencia a paralaje cero y franjas de ventana flotante (capa HTML sobre el lienzo,
   *  idéntica posición en ambos ojos, sin bloquear punteros). Con salida === 0 no se dibuja nada. */
  _actualizarSuperposicion(modo, salida, ventanaFlotante, fondo) {
    const capa = this._superposicion;
    capa.replaceChildren();
    if (!(salida > 0)) return;
    const borde = '1px solid rgba(109,102,90,0.65)';
    const marco = (left, width) => {
      const d = document.createElement('div');
      d.style.cssText = `position:absolute;top:3px;bottom:3px;left:${left};width:${width};box-sizing:border-box;border:${borde}`;
      capa.appendChild(d);
    };
    const doble = modo === 'paralelo' || modo === 'cruzado';
    if (doble) {
      marco('3px', 'calc(50% - 6px)');
      marco('calc(50% + 3px)', 'calc(50% - 6px)');
    } else {
      marco('3px', 'calc(100% - 6px)');
    }
    if (!(ventanaFlotante > 0) || modo === 'mono') return;
    // La ventana flotante flota DELANTE (disparidad negativa): el ojo IZQUIERDO recorta su borde
    // IZQUIERDO y el DERECHO su borde DERECHO. En paralelo el ojo izquierdo es la mitad izquierda
    // (franja en el borde exterior izquierdo del contenedor) y el derecho la mitad derecha (borde
    // exterior derecho); en cruzado están cruzados: el ojo izquierdo se dibuja en la mitad derecha
    // (franja pegada al centro, borde izquierdo de esa mitad) y el derecho en la mitad izquierda
    // (franja pegada al centro, borde derecho de esa mitad). `ventanaFlotante` es fracción del
    // ancho de UNA vista: en modo doble cada franja mide franja·50 % del contenedor.
    const w = `${ventanaFlotante * (doble ? 50 : 100)}%`;
    const franja = (left, right) => {
      const d = document.createElement('div');
      d.style.cssText = `position:absolute;top:0;bottom:0;${left !== null ? 'left:' + left : 'right:' + right};width:${w};background:${fondo}`;
      capa.appendChild(d);
    };
    if (doble) {
      if (modo === 'paralelo') {
        franja('0', null);   // ojo izquierdo (mitad izquierda): su borde izquierdo
        franja(null, '0');   // ojo derecho (mitad derecha): su borde derecho
      } else {
        franja('50%', null); // ojo izquierdo (mitad derecha): su borde izquierdo, pegado al centro
        franja(null, '50%'); // ojo derecho (mitad izquierda): su borde derecho, pegado al centro
      }
    } else {
      franja(null, '0');
      franja('0', null);
    }
  }

  connectedCallback() {
    this._conectado = true;
    if (!this.dataset.estado) this.dataset.estado = 'cargando';
    // Propiedades asignadas antes de que se registrara el elemento: se pasan a los setters.
    for (const prop of ['escena', 'curva', 'lectorCst']) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) { const v = this[prop]; delete this[prop]; this['_' + prop] = typeof v === 'function' ? v : null; }
    }
    this._leerAtributos();
    // El zoom se instala al conectar, antes de que cargue el modelo, y sólo una vez.
    this._configurarZoomListeners();
    this._aplicarAccesibilidad();
    this._configurarObservadores();
    this._modoUnsub = alCambiarModo((m) => {
      if (!this._modoAttr) { this._sucio = true; this._dibujar(); }
    });
    this._rearmar();
  }

  disconnectedCallback() {
    this._conectado = false;
    this._cancelarBucle();
    if (this._io) { this._io.disconnect(); this._io = null; }
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    if (this._modoUnsub) { this._modoUnsub(); this._modoUnsub = null; }
    this._quitarZoomListeners();
    if (this._punteros) {
      const c = this._canvas;
      if (c) {
        c.removeEventListener('pointerdown', this._punteros.ab);
        c.removeEventListener('pointermove', this._punteros.mv);
        c.removeEventListener('pointerup', this._punteros.te);
        c.removeEventListener('pointercancel', this._punteros.te);
        c.removeEventListener('pointerleave', this._punteros.te);
        c.removeEventListener('contextmenu', this._punteros.menu);
      }
      this._punteros = null;
    }
    if (this._v) {
      try { this._v.renderer.dispose(); } catch (_) {}
      try { this._v.renderer.forceContextLoss(); } catch (_) {}
      this._v = null;
    }
    this._canvas = null;
  }

  _quitarZoomListeners() {
    if (!this._zoomListeners) return;
    const z = this._zoomListeners;
    this.removeEventListener('wheel', z.rueda);
    this.removeEventListener('gesturestart', z.inicio);
    this.removeEventListener('gesturechange', z.cambio);
    this.removeEventListener('gestureend', z.fin);
    this._zoomListeners = null;
  }

  _configurarZoomListeners() {
    if (this._zoomListeners || !this.hasAttribute('zoom')) return;
    // `wheel` y los gestos burbujean y componen desde el canvas del shadow DOM:
    // alcanza con escuchar en el anfitrión, sin esperar al modelo 3D.
    const rueda = (ev) => {
      ev.preventDefault(); // ni scroll de página ni zoom del navegador sobre el visor
      let delta = ev.deltaY;
      if (ev.deltaMode === 1) delta *= 16;
      else if (ev.deltaMode === 2) delta *= 100;
      const k = ev.ctrlKey ? 0.01 : 0.0015;
      this._zoom = _limitarZoom(this._zoom * Math.exp(-delta * k));
      this._sucio = true;
    };
    const inicio = (ev) => { ev.preventDefault(); this._zoomBase = this._zoom; };
    const cambio = (ev) => {
      ev.preventDefault();
      this._zoom = _limitarZoom(this._zoomBase * ev.scale);
      this._sucio = true;
    };
    const fin = (ev) => { ev.preventDefault(); };
    this.addEventListener('wheel', rueda, { passive: false });
    this.addEventListener('gesturestart', inicio, { passive: false });
    this.addEventListener('gesturechange', cambio, { passive: false });
    this.addEventListener('gestureend', fin, { passive: false });
    this._zoomListeners = { rueda, inicio, cambio, fin };
  }

  attributeChangedCallback(name, old, valor) {
    if (old === valor) return;
    this._leerAtributos();
    if (name === 'alt') this._aplicarAccesibilidad();
    if (name === 'poster' && this.dataset.estado === '2d') { this._mostrarFallback(hayWebGL()); return; }
    if (['tipo', 'src', 'izq', 'der', 'texto'].includes(name)) {
      this._rearmar();
    } else {
      this._sucio = true;
      this._dibujar();
    }
  }

  _leerAtributos() {
    this._tipo = this.getAttribute('tipo') || null;
    const m = this.getAttribute('modo');
    this._modoAttr = MODOS.includes(m) ? m : null;
    this._src = this.getAttribute('src') || null;
    this._izq = this.getAttribute('izq') || null;
    this._der = this.getAttribute('der') || null;
    this._texto = this.getAttribute('texto') || null;
    this._fondoAttr = this.getAttribute('fondo') || null;
    this._azimut = _numAttr(this, 'azimut', 30);
    this._elevacion = _numAttr(this, 'elevacion', 20);
    this._llenado = _numAttr(this, 'llenado', 0.8);
    if (this._llenado <= 0) this._llenado = 0.8;
    this._girar = this.hasAttribute('girar');
    // la regla de disparidad del visor: nunca más de 2,4 % del ancho del ojo
    this._profundidad = Math.max(-0.024, Math.min(0.024, _numAttr(this, 'profundidad', -0.0071)));
    this._poster = this.getAttribute('poster') || null;
    this._alt = this.getAttribute('alt') || null;
  }

  _aplicarAccesibilidad() {
    if (this._alt) {
      this.setAttribute('role', 'img');
      this.setAttribute('aria-label', this._alt);
    } else {
      this.removeAttribute('role');
      this.removeAttribute('aria-label');
    }
  }

  _configurarObservadores() {
    this._io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        this._visible = e.isIntersecting;
        if (this._visible) this._sucio = true;
      }
    }, { threshold: 0 });
    this._io.observe(this);
    this._ro = new ResizeObserver(() => { this._sucio = true; this._dibujar(); });
    this._ro.observe(this._marco);
  }

  _getModoActual() {
    if (this._modoAttr) return this._modoAttr;
    return leerModo();
  }

  _fondoResuelto() {
    if (this._fondoAttr) return this._fondoAttr;
    const cssVar = getComputedStyle(this).getPropertyValue('--ev-fondo').trim();
    if (cssVar) return cssVar;
    return COLOR_DEFECTO;
  }

  _dispatchListo() {
    if (this._listoDisparado) return;
    this._listoDisparado = true;
    this.dispatchEvent(new CustomEvent('estereo-vista:listo', { bubbles: true }));
  }

  async _rearmar() {
    if (!this._conectado) return;
    const turno = (this._turno = (this._turno || 0) + 1);
    this._desechar3D();
    this._listoDisparado = false;
    this._marcarDoble();
    this._contenido.replaceChildren();
    this.dataset.estado = 'cargando';
    const tipo = this._tipo;
    if (tipo === 'modelo' || tipo === 'escena' || tipo === 'curva' || tipo === 'cst') {
      // escena y curva esperan a que se asigne la función (propiedad JS)
      if ((tipo === 'escena' && !this._escena) || (tipo === 'curva' && !this._curva)) return;
      if (!hayWebGL()) { this._mostrarFallback(false); return; }
      if (movimientoReducido() && !this._forzar3D) { this._mostrarFallback(true); return; }
      try {
        await this._armar3D(turno);
        if (turno !== this._turno || !this._conectado || !this._v) return; // llegó otro pedido o se desmontó
        this.dataset.estado = 'listo';
        this._sucio = true;
        this._dibujar();
        this._iniciarBucle();
        this._dispatchListo();
      } catch (err) {
        if (turno !== this._turno || !this._conectado) return;
        this.dataset.estado = 'error';
        this._dispatchListo();
        console.error('estereo-vista:', err);
      }
    } else if (tipo === 'par') {
      this._armarPar();
    } else if (tipo === 'texto') {
      this._dibujar();
      this.dataset.estado = 'listo';
      this._dispatchListo();
      // las tipografías web llegan tarde: redibujar cuando estén
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (turno === this._turno) this._dibujar(); });
    }
  }

  _mostrarFallback(conBoton) {
    this._contenido.replaceChildren();
    if (this._poster) {
      const img = document.createElement('img');
      img.src = this._poster;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      this._contenido.appendChild(img);
    }
    // sin poster: se muestra el contenido light DOM (<slot>)
    if (conBoton) {
      const btn = document.createElement('button');
      btn.setAttribute('part', 'boton-3d');
      btn.textContent = document.documentElement.lang === 'en' ? 'View in 3D' : 'Ver en 3D';
      btn.style.position = 'absolute';
      btn.style.bottom = '1rem';
      btn.style.right = '1rem';
      btn.addEventListener('click', () => {
        btn.remove();
        this._forzar3D = true;
        this._rearmar();
      });
      this._contenido.appendChild(btn);
    }
    this.dataset.estado = '2d';
    this._dispatchListo();
  }

  async _armar3D(turno) {
    const canvas = document.createElement('canvas');
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this._contenido.replaceChildren(canvas);
    this._canvas = canvas;
    // El portal no crea el trío cartesiano: los ejes los arma cada vista (por ejemplo con envolverConEjes).
    // Las escenas locales (escena/curva/cst) entran por la API genérica de montaje del motor.
    const v = new Visor3D(canvas, { trioCartesiano: false });
    v.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this._v = v;

    if (this._tipo === 'modelo') {
      const resp = await fetch(this._src);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const buf = await resp.arrayBuffer();
      if (turno !== this._turno) return;
      await v.cargar(buf);
      if (this._v !== v) return; // se desmontó mientras cargaba
    } else if (this._tipo === 'escena') {
      v.montar(this._escena(THREE));
    } else if (this._tipo === 'curva') {
      v.montar(this._armarCurvaMesh());
    } else if (this._tipo === 'cst') {
      v.montar(await this._armarCstGroup());
    }

    if (turno !== this._turno || this._v !== v) return;
    this._calcularEncuadre();
    this._configurarInteraccion();
  }

  _calcularEncuadre() {
    const v = this._v;
    const caja = new THREE.Box3().setFromObject(v.modelo);
    const centro = caja.getCenter(new THREE.Vector3());
    const tam = caja.getSize(new THREE.Vector3());
    this._centro3D = centro;
    this._radio3D = Math.max(tam.length() / 2, 0.001);
  }

  _armarCurvaMesh() {
    const t0 = _numAttr(this, 't0', 0);
    const t1 = _numAttr(this, 't1', 1);
    const pasos = _numAttr(this, 'pasos', 600);
    const grosor = _numAttr(this, 'grosor', 0.02);
    const puntos = [];
    for (let i = 0; i <= pasos; i++) {
      const t = t0 + (t1 - t0) * i / pasos;
      const xyz = this._curva(t);
      puntos.push(new THREE.Vector3(xyz[0], xyz[1], xyz[2]));
    }
    const curva = new THREE.CatmullRomCurve3(puntos);
    const geometria = new THREE.TubeGeometry(curva, pasos, grosor, 8, false);
    const material = new THREE.MeshStandardMaterial({ color: 0x0097A7, roughness: 0.5 });
    const mesh = new THREE.Mesh(geometria, material);
    // normaliza al tamaño 1 (lado mayor)
    const caja = new THREE.Box3().setFromObject(mesh);
    const tam = caja.getSize(new THREE.Vector3());
    const mayor = Math.max(tam.x, tam.y, tam.z);
    if (mayor > 0) mesh.scale.setScalar(1 / mayor);
    return mesh;
  }

  async _armarCstGroup() {
    const resp = await fetch(this._src);
    const texto = await resp.text();
    const lector = this._lectorCst || leerCstMinimo;
    const estrellas = lector(texto);
    const group = new THREE.Group();
    const colorLetras = getComputedStyle(this).color || '#e8e5de';
    for (const est of estrellas) {
      const w = Math.max(1, Math.ceil(est.texto.length * 0.6 * EM_PX));
      const h = EM_PX;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.font = `${EM_PX}px "Source Serif 4", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = colorLetras;
      ctx.fillText(est.texto, w / 2, h / 2);
      const textura = new THREE.CanvasTexture(canvas);
      textura.needsUpdate = true;
      textura.colorSpace = THREE.SRGBColorSpace;
      const geometria = new THREE.PlaneGeometry(est.texto.length * 0.6, 1);
      const material = new THREE.MeshBasicMaterial({ map: textura, transparent: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geometria, material);
      mesh.position.set(est.x, est.y, est.z);
      group.add(mesh);
    }
    return group;
  }

  _configurarInteraccion() {
    const c = this._canvas;
    if (!c) return;
    let abajo = false, xa = 0, ya = 0;
    const conPaneo = this.hasAttribute('paneo');
    const ab = (ev) => {
      abajo = true;
      // Paneo optativo: botón derecho arrastrado o Shift + arrastre (el arrastre normal sigue girando).
      this._panBoton = conPaneo && ev.button === 2;
      xa = ev.clientX;
      ya = ev.clientY;
    };
    const mv = (ev) => {
      if (!abajo) return;
      const dx = ev.clientX - xa;
      const dy = ev.clientY - ya;
      xa = ev.clientX;
      ya = ev.clientY;
      if (conPaneo && (this._panBoton || ev.shiftKey)) this._panear(dx, dy);
      else this._arrastrar(dx, dy);
    };
    const te = () => { abajo = false; this._panBoton = false; };
    // El clic derecho arrastra la vista: el menú contextual del canvas no ayuda acá.
    const menu = (ev) => { ev.preventDefault(); };
    c.addEventListener('pointerdown', ab);
    c.addEventListener('pointermove', mv);
    c.addEventListener('pointerup', te);
    c.addEventListener('pointercancel', te);
    c.addEventListener('pointerleave', te);
    c.addEventListener('contextmenu', menu);
    this._punteros = { ab, mv, te, menu };
  }

  /** Paneo «agarrar»: el contenido sigue al puntero. El desplazamiento se guarda como fracción del
   *  encuadre de un ojo, así la velocidad coincide en mono/anaglifo (ojo completo) y en paralelo/
   *  cruzado (mitad). Acotado a [−1, 1] para que el objeto no se pierda fuera del cuadro. */
  _panear(dx, dy) {
    const W = this._marco.clientWidth;
    const H = this._marco.clientHeight;
    if (!(W > 0) || !(H > 0)) return;
    const ew = (this._getModoActual() === 'paralelo' || this._getModoActual() === 'cruzado') ? W / 2 : W;
    const acotar = (v) => Math.max(-1, Math.min(1, v));
    this._pan.x = acotar(this._pan.x - dx / ew);
    this._pan.y = acotar(this._pan.y + dy / H);
    this._sucio = true;
  }

  _arrastrar(dx, dy) {
    // El desplazamiento es relativo: sirve igual desde cualquiera de las dos mitades.
    this._azimut -= dx * 0.4;
    this._elevacion += dy * 0.4;
    this._elevacion = Math.max(-80, Math.min(80, this._elevacion));
    this._sucio = true;
  }

  _iniciarBucle() {
    this._cancelarBucle();
    let ultimo = null;
    const paso = (tiempo) => {
      if (this._girar && !movimientoReducido() && ultimo !== null) {
        const dt = (tiempo - ultimo) / 1000;
        this._azimut = (this._azimut + 6 * dt + 360) % 360; // 6°/s
        this._sucio = true;
      }
      ultimo = tiempo;
      if (this._sucio && this._visible && this._conectado) {
        this._dibujar();
        // Mantiene el render bajo demanda activo mientras dure el suavizado de salida.
        this._sucio = this._transicionSalida;
      }
      if (this._conectado) this._rafId = requestAnimationFrame(paso);
    };
    this._rafId = requestAnimationFrame(paso);
  }

  _cancelarBucle() {
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = 0; }
  }

  _desechar3D() {
    this._cancelarBucle();
    if (this._punteros) {
      const c = this._canvas;
      if (c) {
        c.removeEventListener('pointerdown', this._punteros.ab);
        c.removeEventListener('pointermove', this._punteros.mv);
        c.removeEventListener('pointerup', this._punteros.te);
        c.removeEventListener('pointercancel', this._punteros.te);
        c.removeEventListener('pointerleave', this._punteros.te);
        c.removeEventListener('contextmenu', this._punteros.menu);
      }
      this._punteros = null;
    }
    if (this._v) {
      try { this._v.renderer.dispose(); } catch (_) {}
      try { this._v.renderer.forceContextLoss(); } catch (_) {}
      this._v = null;
    }
    this._canvas = null;
    this._centro3D = null;
    this._pan = { x: 0, y: 0 };
    this._panBoton = false;
    this._suaveSalida = null;
    this._ultimoSuave = 0;
    this._transicionSalida = false;
    this._superposicion.replaceChildren();
  }

  _marcarDoble() {
    const m = this._getModoActual();
    this.toggleAttribute('data-doble', m === 'paralelo' || m === 'cruzado');
  }

  _dibujar() {
    if (!this._conectado) return;
    this._marcarDoble();
    const modo = this._getModoActual();
    const tipo = this._tipo;
    if (tipo === 'modelo' || tipo === 'escena' || tipo === 'curva' || tipo === 'cst') {
      this._dibujar3D(modo);
    } else if (tipo === 'par') {
      this._actualizarSuperposicion(modo, 0, 0, '');
      this._dibujarPar(modo);
    } else if (tipo === 'texto') {
      this._actualizarSuperposicion(modo, 0, 0, '');
      this._dibujarTexto(modo);
    }
  }

  _dibujar3D(modo) {
    const v = this._v;
    if (!v || !v.modelo || !this._centro3D) return; // todavía cargando
    const W = this._marco.clientWidth;
    const H = this._marco.clientHeight;
    if (W <= 0 || H <= 0) return;
    const dpr = Math.min(devicePixelRatio, 2);
    const r = v.renderer;
    r.setPixelRatio(dpr);
    r.setSize(W, H, false);

    // cámara mirando al centro desde azimut/elevación; la esfera entra en el lado más angosto de UN ojo
    const ewEncuadre = (modo === 'paralelo' || modo === 'cruzado') ? W / 2 : W;
    let dist = this._radio3D / (Math.min(TAN_V, TAN_V * (ewEncuadre / H)) * this._llenado);
    dist = dist / this._zoom;
    const a = this._azimut * Math.PI / 180;
    const e = this._elevacion * Math.PI / 180;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a));
    // Paneo: la mira se corre sobre los ejes de la cámara (fracciones del encuadre de un ojo).
    // Con paneo (0, 0) la mira es el centro del objeto, como siempre.
    const pan = this._pan || { x: 0, y: 0 };
    let mira = this._centro3D;
    if (pan.x !== 0 || pan.y !== 0) {
      const orientacion = new THREE.Matrix4().lookAt(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3().copy(dir).negate(),
        new THREE.Vector3(0, 1, 0)
      );
      const derPan = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(orientacion));
      const arrPan = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(orientacion));
      const tanHPan = TAN_V * (ewEncuadre / H);
      const anchoVisible = 2 * dist * tanHPan;
      const altoVisible = 2 * dist * TAN_V;
      mira = this._centro3D.clone()
        .addScaledVector(derPan, pan.x * anchoVisible)
        .addScaledVector(arrPan, pan.y * altoVisible);
    }
    v.camara.position.copy(mira).addScaledVector(dir, dist);
    v.camara.lookAt(mira);

    const adelante = new THREE.Vector3(0, 0, -1).applyQuaternion(v.camara.quaternion);
    const derecha = new THREE.Vector3(1, 0, 0).applyQuaternion(v.camara.quaternion);
    const arriba = new THREE.Vector3(0, 1, 0).applyQuaternion(v.camara.quaternion);
    const pos = [v.camara.position.x, v.camara.position.y, v.camara.position.z];

    const ew = (modo === 'paralelo' || modo === 'cruzado') ? W / 2 : W;
    const aspecto = ew / H;
    const tanH = TAN_V * aspecto;
    const rango = rangoVisible(
      v.puntos, pos,
      [adelante.x, adelante.y, adelante.z],
      [derecha.x, derecha.y, derecha.z],
      [arriba.x, arriba.y, arriba.z],
      tanH, TAN_V, v.diagonal * 0.01
    );
    const cerca = Math.max(rango.zCercano * 0.5, v.diagonal * 0.001);
    const lejos = rango.zLejano * 2 + v.diagonal;
    const salida = limitarSalida(this._ajustes.salida);
    let ojos, ventanaFlotante = 0;

    if (salida > 0) {
      // Anti-reset: se suaviza el VALOR DE CONTROL (y la razón uMed de la mediana) y
      // parametrosSalida se evalúa SIEMPRE sobre el rango visible ACTUAL de este cuadro, así
      // girar, acercar o alejar nunca deja la convergencia delante del objeto ni excede el tope
      // frontal, y el encuadre (factor y ventana flotante) sale del mismo resultado renderizado.
      // Con salida > 0 manda salida (ventana y relieve se restauran al volver a 0).
      const vistaFisica = estimarVistaFisica({ anchoCss: W, altoCss: H, dpr, modo });
      const zMediana = medianaProfundidadVisible(
        v.puntos, pos,
        [adelante.x, adelante.y, adelante.z],
        [derecha.x, derecha.y, derecha.z],
        [arriba.x, arriba.y, arriba.z],
        tanH, TAN_V, v.diagonal * 0.01
      );
      // Razón normalizada de la mediana en (0, 1): 0 = frente, 1 = fondo; se suaviza para que la
      // mediana no salte al girar. Es relativa al rango de CADA cuadro.
      const invCercR = 1 / rango.zCercano;
      const invLejR = 1 / Math.max(rango.zLejano, rango.zCercano * 1.05);
      let uMed = null;
      if (zMediana !== null) {
        const u = (invCercR - 1 / zMediana) / (invCercR - invLejR);
        if (u > 0 && u < 1) uMed = u;
      }
      const suave = this._suavizarControlSalida(salida, uMed);
      const zMedSuavizada = suave.uMed !== null ? 1 / (invCercR - suave.uMed * (invCercR - invLejR)) : null;
      const par = parametrosSalida(rango.zCercano, rango.zLejano, tanH, suave.salida, vistaFisica, REGLAS_BLENDER, zMedSuavizada);
      const bk = par.base * par.k, invC = 1 / par.convergencia;
      const paso = Math.max(1, Math.ceil(v.puntos.length / 3 / 4000));
      let maxBorde = 0;
      for (let i = 0; i + 2 < v.puntos.length; i += 3 * paso) {
        const x = v.puntos[i] - pos[0], y = v.puntos[i + 1] - pos[1], z = v.puntos[i + 2] - pos[2];
        const prof = x * adelante.x + y * adelante.y + z * adelante.z;
        if (prof <= 0) continue;
        const lx = x * derecha.x + y * derecha.y + z * derecha.z;
        const ly = x * arriba.x + y * arriba.y + z * arriba.z;
        // Margen holgado (1,6): no se descartan puntos cerca del borde, que son justamente los
        // que definen la violación de ventana con paralaje negativa.
        if (Math.abs(lx) > prof * tanH * 1.6 || Math.abs(ly) > prof * TAN_V * 1.6) continue;
        const b = bordeConParalaje(lx, prof, bk * (invC - 1 / prof), tanH);
        if (b > maxBorde) maxBorde = b;
      }
      // El factor y la ventana flotante salen del MISMO par renderizado: con el control suavizado
      // cambian suaves, y un giro o zoom los mantiene alineados con el render.
      const borde = factorEncuadreBorde(maxBorde);
      // Factor de encuadre aplicado solo a los ojos derivados del render: sin mutar la cámara
      // del usuario ni acumularse entre cuadros.
      ventanaFlotante = borde.ventanaFlotante;
      ojos = {
        base: par.base,
        convergencia: par.convergencia,
        tanH: tanH * borde.factor,
        aspecto, cerca, lejos
      };
    } else {
      const p = parametrosEstereo(rango.zCercano, rango.zLejano, tanH, REGLAS_BLENDER);
      // Ajustes viejos (ventana y relieve), idénticos a hoy con los neutros { 0, 1 }.
      const fact = factoresAjusteEstereo(rango.zCercano, rango.zLejano, p.convergencia, this._ajustes);
      ojos = {
        base: p.base * fact.separacion,
        convergencia: p.convergencia * fact.convergencia,
        tanH,
        aspecto, cerca, lejos
      };
      this._suaveSalida = null;
      this._ultimoSuave = 0;
      this._transicionSalida = false;
    }
    v.camara.fov = 2 * Math.atan(TAN_V) * 180 / Math.PI;
    v.camara.aspect = aspecto;
    v.camara.updateProjectionMatrix();

    const fondoActual = this._fondoResuelto();
    this._actualizarSuperposicion(modo, salida, ventanaFlotante, fondoActual);
    const fondoHex = _hexNumero(fondoActual);
    const fondoRGB = _parseHex(fondoActual);
    v.salida.material.uniforms.fondo.value.set(fondoRGB.r, fondoRGB.g, fondoRGB.b);
    r.setClearColor(fondoHex, 1);
    r.setRenderTarget(null);
    r.setViewport(0, 0, W, H);
    r.clear();

    const px = (n) => Math.max(1, Math.round(n * dpr));
    if (modo === 'mono') {
      v.renderOjo(v.camaraOjo(0, ojos), null, px(W), px(H), null, [0, 0, W, H]);
    } else if (modo === 'paralelo') {
      v.renderOjo(v.camaraOjo(-1, ojos), null, px(ew), px(H), null, [0, 0, ew, H]);
      v.renderOjo(v.camaraOjo(1, ojos), null, px(ew), px(H), null, [ew, 0, ew, H]);
    } else if (modo === 'cruzado') {
      v.renderOjo(v.camaraOjo(1, ojos), null, px(ew), px(H), null, [0, 0, ew, H]);
      v.renderOjo(v.camaraOjo(-1, ojos), null, px(ew), px(H), null, [ew, 0, ew, H]);
    } else if (modo === 'anaglifo') {
      const w = px(W);
      const h = px(H);
      const a = v.rt('ojoIzq', w, h, false);
      const b = v.rt('ojoDer', w, h, false);
      v.renderOjo(v.camaraOjo(-1, ojos), a, w, h, null, undefined, 2, 'escena-anaglifo');
      v.renderOjo(v.camaraOjo(1, ojos), b, w, h, null, undefined, 2, 'escena-anaglifo');
      v.mezclar(a.texture, b.texture, DUBOIS_ROJO_CIAN.izquierda, DUBOIS_ROJO_CIAN.derecha, null, [0, 0, W, H]);
    }
  }

  // ---- tipo par (fotos, sin WebGL) ----

  _armarPar() {
    this._contenido.replaceChildren();
    this._imgIzq = null;
    this._imgDer = null;
    if (!this._izq || !this._der) { this.dataset.estado = 'error'; this._dispatchListo(); return; }
    this.dataset.estado = 'cargando';
    let pendiente = 2;
    const izq = new Image(), der = new Image();
    const vigente = () => this._imgIzq === izq && this._imgDer === der;
    const done = () => {
      if (!vigente()) return;
      if (--pendiente === 0) {
        this.dataset.estado = 'listo';
        this._sucio = true;
        this._dibujar();
        this._dispatchListo();
      }
    };
    const fail = () => { if (!vigente()) return; this.dataset.estado = 'error'; this._dispatchListo(); };
    this._imgIzq = izq; this._imgDer = der;
    izq.src = this._izq; der.src = this._der;
    izq.decode().then(done).catch(fail);
    der.decode().then(done).catch(fail);
  }

  _dibujarPar(modo) {
    if (!this._imgIzq || !this._imgDer || this.dataset.estado !== 'listo') return;
    this._contenido.replaceChildren();
    const W = this._marco.clientWidth;
    const H = this._marco.clientHeight;
    const poner = (img, w, h) => {
      img.style.width = w + 'px';
      img.style.height = h + 'px';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
    };
    if (modo === 'mono') {
      poner(this._imgIzq, W, H);
      this._contenido.appendChild(this._imgIzq);
    } else if (modo === 'paralelo') {
      poner(this._imgIzq, W / 2, H);
      poner(this._imgDer, W / 2, H);
      this._contenido.appendChild(this._imgIzq);
      this._contenido.appendChild(this._imgDer);
    } else if (modo === 'cruzado') {
      poner(this._imgDer, W / 2, H);
      poner(this._imgIzq, W / 2, H);
      this._contenido.appendChild(this._imgDer);
      this._contenido.appendChild(this._imgIzq);
    } else if (modo === 'anaglifo') {
      this._dibujarParAnaglifo(W, H);
    }
  }

  _dibujarParAnaglifo(W, H) {
    const izq = this._imgIzq;
    const der = this._imgDer;
    const naturalW = izq.naturalWidth || W;
    const aspect = izq.naturalHeight / naturalW;
    const w = Math.round(Math.min(1600, naturalW));
    const h = Math.max(1, Math.round(w * aspect));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.objectFit = 'contain';
    canvas.style.display = 'block';
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(izq, 0, 0, w, h);
    const izqData = ctx.getImageData(0, 0, w, h);
    ctx.drawImage(der, 0, 0, w, h);
    const derData = ctx.getImageData(0, 0, w, h);
    const salida = new Uint8ClampedArray(w * h * 4);
    mezclarAnaglifo(izqData.data, derData.data, salida, DUBOIS_ROJO_CIAN);
    ctx.putImageData(new ImageData(salida, w, h), 0, 0);
    this._contenido.replaceChildren(canvas);
  }

  // ---- tipo texto (título en estéreo, sin WebGL) ----
  // Cada ojo es un canvas 2D con el texto corrido ±d/2. d = profundidad × ancho de un ojo
  // (negativa = por delante de la pantalla: el ojo izquierdo se corre a la derecha).

  _dibujarTexto(modo) {
    const texto = this._texto;
    if (!texto) return;
    const W = this._marco.clientWidth;
    const H = this._marco.clientHeight;
    if (W <= 0 || H <= 0) return;
    const cs = getComputedStyle(this);
    const color = cs.color;
    const fondo = this._fondoResuelto();
    const doble = modo === 'paralelo' || modo === 'cruzado';
    const ew = doble ? W / 2 : W;
    const d = this._profundidad * ew;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // achicar la letra si no entra en el ancho de un ojo
    const medir = document.createElement('canvas').getContext('2d');
    let tam = parseFloat(cs.fontSize) || 48;
    medir.font = `${cs.fontWeight} ${tam}px ${cs.fontFamily}`;
    const ancho = medir.measureText(texto).width;
    if (ancho > ew * 0.92) tam *= (ew * 0.92) / ancho;
    tam = Math.min(tam, H * 0.8);
    const fuente = `${cs.fontWeight} ${tam}px ${cs.fontFamily}`;
    const ojo = (desplazamiento, anchoOjo) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(anchoOjo * dpr));
      c.height = Math.max(1, Math.round(H * dpr));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.scale(dpr, dpr);
      ctx.fillStyle = fondo; ctx.fillRect(0, 0, anchoOjo, H);
      ctx.font = fuente; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(texto, anchoOjo / 2 + desplazamiento, H / 2);
      c.style.width = (anchoOjo / W) * 100 + '%';
      c.style.height = '100%';
      return c;
    };
    if (modo === 'mono') {
      this._contenido.replaceChildren(ojo(0, W));
    } else if (modo === 'paralelo') {
      this._contenido.replaceChildren(ojo(-d / 2, ew), ojo(d / 2, ew));
    } else if (modo === 'cruzado') {
      this._contenido.replaceChildren(ojo(d / 2, ew), ojo(-d / 2, ew));
    } else if (modo === 'anaglifo') {
      const izq = ojo(-d / 2, W), der = ojo(d / 2, W);
      const w = izq.width, h = izq.height;
      const a = izq.getContext('2d').getImageData(0, 0, w, h);
      const b = der.getContext('2d').getImageData(0, 0, w, h);
      const salida = new Uint8ClampedArray(w * h * 4);
      mezclarAnaglifo(a.data, b.data, salida, DUBOIS_ROJO_CIAN);
      izq.getContext('2d').putImageData(new ImageData(salida, w, h), 0, 0);
      this._contenido.replaceChildren(izq);
    }
  }
}

if (!customElements.get('estereo-vista')) {
  customElements.define('estereo-vista', EstereoVista);
}
