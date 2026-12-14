// Estado global del modo estéreo: mono | paralelo | cruzado | anaglifo.
// Sin elección guardada el modo inicial es «cruzado»; lee y persiste en localStorage y avisa por eventos DOM.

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

/** Resuelve un valor guardado: '2d'|'wiggle' → 'mono', 'rojo-cian' → 'anaglifo'; ausente o desconocido → 'cruzado'. */
function resolverGuardado(valor) {
  if (valor === null || valor === undefined) return 'cruzado';
  if (Object.prototype.hasOwnProperty.call(VALORES_VIEJOS, valor)) return VALORES_VIEJOS[valor];
  return _esValido(valor) ? valor : 'cruzado';
}

/** Lee el modo guardado; una elección válida (incluido 'mono') se respeta, si no hay ninguna el inicial es 'cruzado'. */
export function leerModo() {
  try {
    return resolverGuardado(localStorage.getItem(CLAVE));
  } catch (_) {
    return 'cruzado';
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
      m = resolverGuardado(ev.newValue); // clave borrada o desconocida → cruzado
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
