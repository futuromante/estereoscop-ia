// giros-cubo.js — Controlador de giros animados del educubo (Paso 3 de 3).
// Encola giros, los anima con piezas rígidas y actualiza el estado lógico al terminar. La lógica
// pura vive en motor-cubo.js (transpilado de visor-src/src/cubo/motor-cubo.ts, verificado contra
// GNU APL 2.0); acá solo vive la puesta en escena: pivote temporal THREE.Group, animación de 90°
// con ease-out cúbico en requestAnimationFrame (llamando a visor.redibujar() sin recrear el
// contexto WebGL), y reasentado limpio en la retícula sin salto al terminar.
//
// Cada pieza (THREE.Group de cubitos.js) lleva userData { home, pos, orient } con la posición en
// la retícula y una matriz de rotación entera 3×3 (fila-major): el reasentado usa valores exactos,
// sin acumulación de error de punto flotante. Con prefers-reduced-motion el giro es instantáneo.

import { aplicarGiro, comandoAplDeGiro, inversoDeGiro, parametrosAnimacionGiro } from './motor-cubo.js';
import { estadoResuelto } from './estado-cubo.js';
import { movimientoReducido } from '../estereo/modo.js';

const DURACION_MS = 220;

// Matrices de rotación enteras exactas, coherentes con parametrosAnimacionGiro (regla de la mano
// derecha): clave «eje+sentido» con sentido −1 = −90°, 1 = +90°, 2 = 180°.
const MATRICES = {
  'x-1': [1, 0, 0, 0, 0, 1, 0, -1, 0],
  'x1': [1, 0, 0, 0, 0, -1, 0, 1, 0],
  'x2': [1, 0, 0, 0, -1, 0, 0, 0, -1],
  'y-1': [0, 0, -1, 0, 1, 0, 1, 0, 0],
  'y1': [0, 0, 1, 0, 1, 0, -1, 0, 0],
  'y2': [-1, 0, 0, 0, 1, 0, 0, 0, -1],
  'z-1': [0, 1, 0, -1, 0, 0, 0, 0, 1],
  'z1': [0, -1, 0, 1, 0, 0, 0, 0, 1],
  'z2': [-1, 0, 0, 0, -1, 0, 0, 0, 1],
};

function matrizDeGiro(giro) {
  const { eje, anguloRad } = parametrosAnimacionGiro(giro);
  const sentido = Math.abs(anguloRad - Math.PI) < 1e-9 ? 2 : (anguloRad > 0 ? 1 : -1);
  return MATRICES[eje + sentido];
}

function multiplicarMatrices(a, b) {
  const c = new Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      c[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
  }
  return c;
}

function aplicarMatriz(m, v) {
  return {
    x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
    y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
    z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
  };
}

const IDENTIDAD = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Crea el controlador. opciones: { THREE, idioma ('es'|'en', para el comando APL del HUD),
 *  redibujar(), alAplicar(datos) }. */
export function crearControladorGiros(opciones = {}) {
  const THREE = opciones.THREE;
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const redibujar = typeof opciones.redibujar === 'function' ? opciones.redibujar : () => {};
  const alAplicar = typeof opciones.alAplicar === 'function' ? opciones.alAplicar : () => {};

  let grupo = null; // el grupo de piezas (crearCubitosCubo)
  let n = 3;
  let estado = '';
  let historial = []; // [{ estado previo, giro }]
  let movimientos = 0;
  let cola = []; // giros pendientes
  let pivote = null;
  let rafId = 0;
  let desmontado = false;

  function piezas() {
    return grupo ? grupo.children.filter((o) => o.userData && o.userData.pos) : [];
  }

  /** Coloca la pieza exactamente en su (pos, orient) lógico, sin acumulación de error. */
  function asentar(pieza) {
    const o = pieza.userData.orient;
    const m4 = new THREE.Matrix4().set(
      o[0], o[1], o[2], 0,
      o[3], o[4], o[5], 0,
      o[6], o[7], o[8], 0,
      0, 0, 0, 1
    );
    pieza.quaternion.setFromRotationMatrix(m4);
    const p = pieza.userData.pos;
    pieza.position.set(p.x, p.y, p.z);
  }

  /** Piezas de la capa del giro (por posición actual; capa 0 = todo el cubo, FlipX2). */
  function capaDe(def) {
    const medio = (n - 1) / 2;
    return piezas().filter((pieza) => Math.abs(pieza.userData.pos[def.eje] - def.capa * medio) < 1e-9);
  }

  /** Aplica el giro al estado lógico y a las piezas (pos/orient enteras + asentado exacto). */
  function aplicarLogico(giro) {
    const def = parametrosAnimacionGiro(giro);
    const previo = estado;
    estado = aplicarGiro(estado, giro, n);
    historial.push({ estado: previo, giro });
    movimientos++;
    const matriz = matrizDeGiro(giro);
    for (const pieza of capaDe(def)) {
      const ud = pieza.userData;
      ud.pos = aplicarMatriz(matriz, ud.pos);
      ud.orient = multiplicarMatrices(matriz, ud.orient);
      asentar(pieza);
    }
    return { estado, movimientos, comando: comandoAplDeGiro(giro, idioma), giro, previo };
  }

  function procesar() {
    if (desmontado || pivote || rafId) return;
    const accion = cola.shift();
    if (!accion) return;
    if (movimientoReducido()) {
      // Sin animación: el giro se aplica de forma instantánea.
      const datos = aplicarLogico(accion.giro);
      redibujar();
      alAplicar(datos);
      procesar();
      return;
    }
    animar(accion.giro);
  }

  function animar(giro) {
    const def = parametrosAnimacionGiro(giro);
    const capa = capaDe(def);
    pivote = new THREE.Group();
    grupo.add(pivote);
    for (const pieza of capa) pivote.attach(pieza); // conserva la transformación mundial
    const inicio = performance.now();
    const paso = (t) => {
      if (desmontado) return;
      const k = Math.min(1, (t - inicio) / DURACION_MS);
      const e = 1 - Math.pow(1 - k, 3); // ease-out cúbico
      pivote.rotation[def.eje] = def.anguloRad * e;
      redibujar();
      if (k < 1) {
        rafId = requestAnimationFrame(paso);
        return;
      }
      rafId = 0;
      // Fin: las piezas vuelven al grupo con la pose final y se reasientan limpiamente en la
      // retícula con los valores exactos del estado lógico (sin salto visible).
      for (const pieza of capa) grupo.attach(pieza);
      grupo.remove(pivote);
      pivote = null;
      const datos = aplicarLogico(giro);
      alAplicar(datos);
      procesar();
    };
    rafId = requestAnimationFrame(paso);
  }

  function ocupado() {
    return !!pivote || !!rafId || cola.length > 0;
  }

  return {
    /** Fija (o reemplaza) la escena de piezas y el estado inicial; limpia cola, historial y cuenta. */
    fijarEscena(escena, lado, estadoInicial) {
      this.cancelar();
      grupo = escena;
      n = lado;
      estado = estadoInicial;
      historial = [];
      movimientos = 0;
      cola = [];
    },

    /** Encola un giro (se anima cuando termine el anterior). */
    encolarGiro(giro) {
      if (desmontado) return;
      cola.push({ tipo: 'giro', giro });
      procesar();
    },

    /** Deshace el último giro (solo en reposo): revierte estado y piezas exactamente. Mientras
     *  queden movimientos en la pila, el HUD sigue mostrando el comando APL del último movimiento
     *  restante; el aviso «Todavía no hay movimientos» (comando null) llega solo con la pila vacía. */
    deshacer() {
      if (desmontado || ocupado() || historial.length === 0) return false;
      const { estado: previo, giro } = historial.pop();
      const def = parametrosAnimacionGiro(inversoDeGiro(giro)); // misma capa, rotación inversa
      const matriz = matrizDeGiro(inversoDeGiro(giro));
      for (const pieza of capaDe(def)) {
        const ud = pieza.userData;
        ud.pos = aplicarMatriz(matriz, ud.pos);
        ud.orient = multiplicarMatrices(matriz, ud.orient);
        asentar(pieza);
      }
      estado = previo;
      movimientos = Math.max(0, movimientos - 1);
      const ultimo = historial.length > 0 ? historial[historial.length - 1].giro : null;
      redibujar();
      alAplicar({
        estado,
        movimientos,
        comando: ultimo ? comandoAplDeGiro(ultimo, idioma) : null,
        giro: ultimo,
      });
      return true;
    },

    /** Vuelve al cubo resuelto (solo en reposo): estado, piezas, historial y cuenta. */
    reiniciar() {
      if (desmontado || ocupado()) return false;
      estado = estadoResuelto(n);
      historial = [];
      movimientos = 0;
      for (const pieza of piezas()) {
        const ud = pieza.userData;
        ud.pos = { x: ud.home.x, y: ud.home.y, z: ud.home.z };
        ud.orient = IDENTIDAD.slice();
        asentar(pieza);
      }
      redibujar();
      alAplicar({ estado, movimientos, comando: null, giro: null });
      return true;
    },

    puedeDeshacer() {
      return !desmontado && !ocupado() && historial.length > 0;
    },

    estaOcupado() {
      return ocupado();
    },

    estadoActual() {
      return estado;
    },

    /** Cancela la animación y vacía la cola (para descartar la escena completa: cambio de
     *  retícula o desmontaje; el pivote se pierde con la escena). */
    cancelar() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      pivote = null;
      cola = [];
    },

    desmontar() {
      desmontado = true;
      this.cancelar();
    },
  };
}
