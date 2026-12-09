// Estado global del modo estéreo: mono | paralelo | cruzado | anaglifo.
// Lee y persiste la elección en localStorage y avisa mediante eventos DOM.

export const MODOS = ['mono', 'paralelo', 'cruzado', 'anaglifo'];
export const CLAVE = 'estereo-modo';

const VALORES_VIEJOS = {
  '2d': 'mono',
  'wiggle': 'mono',
  'rojo-cian': 'anaglifo'
};

function _esValido(m) {
  return typeof m === 'string' && MODOS.includes(m);
}

/** Lee el modo guardado. Valores viejos: '2d'|'wiggle' → 'mono', 'rojo-cian' → 'anaglifo'. Desconocido → 'mono'. */
export function leerModo() {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === null) return 'mono';
    const mapeado = VALORES_VIEJOS[guardado];
    if (mapeado !== undefined) return mapeado;
    return _esValido(guardado) ? guardado : 'mono';
  } catch (_) {
    return 'mono';
  }
}

/** Valida, guarda y dispara el evento 'estereo-modo'. */
export function fijarModo(m) {
  if (!_esValido(m)) { console.warn('Modo estéreo inválido:', m); return false; }
  try { localStorage.setItem(CLAVE, m); } catch (_) { /* sin almacenamiento: igual se aplica */ }
  window.dispatchEvent(new CustomEvent('estereo-modo', { detail: { modo: m } }));
  return true;
}

/** Escucha cambios de modo (esta pestaña y otras pestañas vía `storage`). Devuelve desuscriptor. */
export function alCambiarModo(fn) {
  const handler = (ev) => {
    let m;
    if (ev && ev.detail && typeof ev.detail.modo === 'string') {
      m = ev.detail.modo;
    } else if (ev && ev.key === CLAVE) {
      m = _esValido(ev.newValue) ? ev.newValue : 'mono'; // clave borrada o desconocida → plano
    } else {
      return;
    }
    if (_esValido(m)) fn(m);
  };
  window.addEventListener('estereo-modo', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('estereo-modo', handler);
    window.removeEventListener('storage', handler);
  };
}

/** true si el usuario prefiere poco movimiento. */
export function movimientoReducido() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Prueba una vez si hay WebGL (webgl2 o webgl) en un canvas descartable. Cachea el resultado. */
let _cacheWebGL = null;
export function hayWebGL() {
  if (_cacheWebGL !== null) return _cacheWebGL;
  const c = document.createElement('canvas');
  try {
    _cacheWebGL = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (_) {
    _cacheWebGL = false;
  }
  return _cacheWebGL;
}
