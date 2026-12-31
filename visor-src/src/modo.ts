// modo.ts — Modo de exhibición estéreo: vocabulario único, conversión, persistencia y controlador (capa 2).
// Fuente de verdad de js/estereo/modo.js (portal). El visor (main.ts) lo usa sin persistencia: su modo
// viene solo de la URL. El Taller publicado (editor/, que no se modifica) sigue leyendo y escribiendo la
// clave histórica 'taller-modo': se lee para migrar la preferencia y nunca se borra.
// Sin elección guardada el modo inicial es «cruzado». El controlador funciona en Node sin DOM si el
// almacenamiento se inyecta. La lectura (el getter `modo` y `leerModo`) y las notificaciones (eventos
// `storage` en `alCambiarModo`) siempre pasan por el mismo camino, así el modo informado y el modo
// leído coinciden aunque la clave unificada falte y rija el respaldo del Taller.

import { factoresAjusteEstereo, limitarAjustesObjeto, type AjustesObjeto3D } from './camara';

/** Vocabulario del portal: el selector de js/app.js recorre exactamente este arreglo de 4 modos. */
export type ModoPortal = 'mono' | 'paralelo' | 'cruzado' | 'anaglifo';
/** Vocabulario completo del visor y del Taller: el anaglifo se abre en dos variantes de anteojos. */
export type ModoVisor = ModoPortal | 'rojo-cian' | 'verde-magenta';

/** Modos del portal (orden fijo: es el del selector). */
export const MODOS: ModoPortal[] = ['mono', 'paralelo', 'cruzado', 'anaglifo'];
/** Modos del visor y del Taller (orden del HUD del visor). */
export const MODOS_VISOR: ModoVisor[] = ['mono', 'cruzado', 'paralelo', 'rojo-cian', 'verde-magenta'];

/** Clave unificada de preferencia de modo: la escriben el portal y el controlador con persistencia. */
export const CLAVE = 'estereo-modo';
/** Clave histórica del Taller publicado (editor/): se lee si no hay 'estereo-modo' y no se borra nunca. */
export const CLAVE_TALLER = 'taller-modo';

/** Límites del zoom de exhibición de las herramientas enchufables (1 = encuadre del motor). */
export const ZOOM_MINIMO = 0.25;
export const ZOOM_MAXIMO = 8;

/** Valores guardados de épocas anteriores, en cualquiera de las dos claves, y su modo del portal. */
const VALORES_VIEJOS: Record<string, ModoPortal> = {
  '2d': 'mono',
  'wiggle': 'mono',
  'rojo-cian': 'anaglifo',
  'verde-magenta': 'anaglifo',
};

/** Almacenamiento mínimo de preferencias (localStorage en el navegador; inyectable para pruebas). */
export interface Almacenamiento {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem?(clave: string): void;
}

export function esPortal(modo: unknown): modo is ModoPortal {
  return typeof modo === 'string' && MODOS.includes(modo as ModoPortal);
}

/** Vocabulario del visor y del Taller: 5 modos, sin 'anaglifo' (que es el valor unificado del portal). */
export function esVisor(modo: unknown): modo is ModoVisor {
  return typeof modo === 'string' && MODOS_VISOR.includes(modo as ModoVisor);
}

/** Conversión visor → portal: las variantes de anaglifo colapsan en 'anaglifo'; lo desconocido → 'cruzado'. */
export function aPortal(modo: ModoVisor | string): ModoPortal {
  if (typeof modo !== 'string') return 'cruzado';
  if (Object.prototype.hasOwnProperty.call(VALORES_VIEJOS, modo)) return VALORES_VIEJOS[modo];
  return esPortal(modo) ? modo : 'cruzado';
}

/** Conversión portal → visor: 'anaglifo' se abre en la variante pedida (por omisión rojo-cian); desconocido → null. */
export function aVisor(modo: ModoPortal | string, variante: 'rojo-cian' | 'verde-magenta' = 'rojo-cian'): ModoVisor | null {
  if (typeof modo !== 'string') return null;
  if (esVisor(modo)) return modo;
  if (modo === 'anaglifo') return variante;
  if (modo === '2d' || modo === 'wiggle') return 'mono';
  return null;
}

/** Resuelve un valor guardado (en 'estereo-modo' o en 'taller-modo') a un modo del portal. */
export function resolverGuardado(valor: string | null | undefined): ModoPortal {
  return aPortal(valor === null || valor === undefined ? '' : valor);
}

/** Limita el factor de zoom al rango de exhibición (0,25 a 8), igual que siempre en las herramientas. */
export function limitarZoom(z: number): number {
  return Math.max(ZOOM_MINIMO, Math.min(ZOOM_MAXIMO, z));
}

function almacenamientoDelNavegador(): Almacenamiento | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch { /* acceso denegado: sin almacenamiento */ }
  return null;
}

function leerSeguro(alm: Almacenamiento | null, clave: string): string | null {
  if (!alm) return null;
  try { return alm.getItem(clave); } catch { return null; }
}

export interface OpcionesControladorModo {
  /** Almacenamiento de preferencias. Por omisión window.localStorage si está disponible; null lo desactiva. */
  almacenamiento?: Almacenamiento | null;
  /** Guardar el modo al cambiar (por omisión sí). El visor usa false: su modo viene solo de la URL. */
  persistir?: boolean;
  /** Clave propia de preferencia (por omisión 'estereo-modo'). */
  clave?: string;
  /** Si la clave propia no tiene valor, leer 'taller-modo' y normalizarlo (por omisión sí). */
  migrarTaller?: boolean;
  /** Modo inicial si no hay nada guardado (por omisión 'cruzado'). */
  inicial?: ModoVisor;
}

/** Estado de exhibición: factores sobre lo que el motor estereoscópico calcula (1 = sin cambio). */
export interface EstadoExhibicion {
  /** Factor sobre la separación ocular (base) que calcula el motor. */
  separacion: number;
  /** Factor sobre la convergencia (distancia de la ventana) que calcula el motor. */
  convergencia: number;
  /** Factor sobre la distancia de la cámara: distancia = distanciaBase / zoom. */
  zoom: number;
}

/** Controlador único de modos de exhibición (capa 2): modo, separación ocular, convergencia, zoom,
 *  ajustes de los objetos 3D (ventana y relieve, con su derivación de factores), reset, suscripción
 *  a cambios y persistencia configurable. Usable en Node sin DOM. */
export class ControladorModo {
  private almacenamiento: Almacenamiento | null;
  private persistir: boolean;
  private clave: string;
  private migrarTaller: boolean;
  private inicial: ModoVisor;
  private suscriptores: ((modo: ModoVisor) => void)[] = [];
  private modoActual: ModoVisor;
  private exhibicionActual: EstadoExhibicion = { separacion: 1, convergencia: 1, zoom: 1 };
  /** Ajustes de los objetos 3D (fase C): ventana (adelanto del plano de convergencia), relieve
   *  (factor de la base) y salida («Salir de la pantalla», 0 = detrás). Estado único: el visor ya
   *  no guarda una copia aparte; los factores de exhibición se derivan solo de acá
   *  (factoresObjeto / aplicarAjustesObjeto). Con salida > 0 manda salida sobre ventana/relieve. */
  private objetoActual: AjustesObjeto3D = { ventana: 0, relieve: 1, salida: 0 };
  /** true mientras el modo vigente en memoria proviene de una elección que no pudo guardarse y no hay
   *  ningún valor guardado que la contradiga (almacenamiento que rechaza toda escritura): las lecturas
   *  no lo revierten. Cualquier escritura propia exitosa o valor guardado legible lo apaga. */
  private sinPersistencia = false;

  constructor(opciones: OpcionesControladorModo = {}) {
    this.almacenamiento = opciones.almacenamiento !== undefined ? opciones.almacenamiento : almacenamientoDelNavegador();
    this.persistir = opciones.persistir !== false;
    this.clave = opciones.clave ?? CLAVE;
    this.migrarTaller = opciones.migrarTaller !== false;
    this.inicial = opciones.inicial && esVisor(opciones.inicial) ? opciones.inicial : 'cruzado';
    this.modoActual = this.leerGuardado() ?? this.inicial;
  }

  /** Modo vigente. Con persistencia, se relee del almacenamiento para respetar cambios externos
   *  (otras pestañas u otra herramienta que escriba la clave unificada). Si no queda ningún valor
   *  guardado (por ejemplo, la clave se borró en otra pestaña), vuelve el modo inicial, igual que
   *  en una lectura fresca; el modo en memoria solo se conserva mientras rige una elección que no
   *  pudo guardarse (sinPersistencia) y nada guardado la contradice. */
  get modo(): ModoVisor {
    if (this.persistir && this.almacenamiento) {
      const guardado = this.leerGuardado();
      if (guardado !== null) { this.sinPersistencia = false; this.modoActual = guardado; }
      else if (!this.sinPersistencia && this.modoActual !== this.inicial) this.modoActual = this.inicial;
    }
    return this.modoActual;
  }

  /** Fija el modo (vocabulario unificado: los valores del portal y las variantes del visor valen).
   *  Guarda si hay persistencia y notifica a suscriptores y, si hay DOM, con el evento 'estereo-modo'.
   *  Si la escritura falla y el almacenamiento conserva una preferencia distinta, el modo nuevo no se
   *  aplica ni se anuncia (la próxima lectura lo habría revertido): se devuelve false. Si no hay valor
   *  guardado, el modo se aplica igual en memoria, como siempre con el almacenamiento no disponible. */
  fijar(modo: ModoVisor | string): boolean {
    if (!esPortal(modo) && !esVisor(modo)) { console.warn('Modo estéreo inválido:', modo); return false; }
    this.modoActual = modo;
    if (this.persistir && this.almacenamiento) {
      if (this.guardar(modo)) this.sinPersistencia = false;
      else {
        const vigente = this.leerGuardado();
        if (vigente !== null) { this.modoActual = vigente; return false; }
        this.sinPersistencia = true;
      }
    }
    this.notificar(modo);
    return true;
  }

  /** Suscripción a cambios de modo. Devuelve la desuscripción. */
  suscribir(fn: (modo: ModoVisor) => void): () => void {
    this.suscriptores.push(fn);
    return () => {
      const i = this.suscriptores.indexOf(fn);
      if (i >= 0) this.suscriptores.splice(i, 1);
    };
  }

  /** Relee la preferencia del almacenamiento y notifica si cambió (otras pestañas vía `storage`).
   *  Si no queda ningún valor guardado, el modo vuelve al inicial (igual que el getter) y también
   *  se notifica. Con notificarCambio en false solo actualiza el estado interno: para quien ya va
   *  a informar el modo por su cuenta (alCambiarModo con un evento `storage`), evita el aviso doble. */
  sincronizarDesdeAlmacenamiento(notificarCambio = true): void {
    if (!this.persistir || !this.almacenamiento) return;
    const guardado = this.leerGuardado();
    if (guardado !== null) this.sinPersistencia = false;
    else if (this.sinPersistencia) return; // la elección sin persistir sigue mandando en memoria
    const objetivo = guardado ?? this.inicial;
    if (objetivo !== this.modoActual) {
      this.modoActual = objetivo;
      if (notificarCambio) this.notificar(objetivo);
    }
  }

  get separacion(): number { return this.exhibicionActual.separacion; }
  setSeparacion(factor: number): void { this.exhibicionActual.separacion = numeroSano(factor); }
  get convergencia(): number { return this.exhibicionActual.convergencia; }
  setConvergencia(factor: number): void { this.exhibicionActual.convergencia = numeroSano(factor); }
  get zoom(): number { return this.exhibicionActual.zoom; }
  setZoom(factor: number): void { this.exhibicionActual.zoom = limitarZoom(factor); }

  /** Copia del estado de exhibición (para informar sin exponer el estado interno). */
  get exhibicion(): EstadoExhibicion { return { ...this.exhibicionActual }; }

  /** Ajustes de los objetos 3D (fase C): ventana (0 = sin adelanto), relieve (1 = base) y
   *  salida (0 = detrás, 1 = tope de confort). */
  get ventana(): number { return this.objetoActual.ventana; }
  get relieve(): number { return this.objetoActual.relieve; }
  get salida(): number { return this.objetoActual.salida; }
  /** Copia de los ajustes de objetos 3D (para informar sin exponer el estado interno). */
  get ajustesObjeto(): AjustesObjeto3D { return { ...this.objetoActual }; }

  /** Fija la ventana (adelanto del plano de convergencia), acotada con limitarAjustesObjeto al
   *  rango [0, 1] (un valor no finito vuelve al neutro 0). No toca el modo ni el zoom ni los
   *  factores de exhibición: los factores se derivan después, con aplicarAjustesObjeto. */
  setVentana(v: number): void {
    this.objetoActual = limitarAjustesObjeto({ ...this.objetoActual, ventana: v });
  }

  /** Fija el relieve (factor de la base), acotado con limitarAjustesObjeto al rango [0, 1,5] (un
   *  valor no finito vuelve al neutro 1). No toca el modo ni el zoom ni los factores de exhibición. */
  setRelieve(r: number): void {
    this.objetoActual = limitarAjustesObjeto({ ...this.objetoActual, relieve: r });
  }

  /** Fija el control «Salir de la pantalla», acotado con limitarAjustesObjeto al rango [0, 1]
   *  (un valor no finito vuelve al neutro 0). Con salida > 0 manda sobre ventana/relieve. */
  setSalida(v: number): void {
    this.objetoActual = limitarAjustesObjeto({ ...this.objetoActual, salida: v });
  }

  /** Fusiona ajustes parciales de objetos 3D con los vigentes, los acota con limitarAjustesObjeto y
   *  devuelve el estado acotado resultante (copia). No toca el modo ni el zoom. */
  setAjustesObjeto(parcial: Partial<AjustesObjeto3D>): AjustesObjeto3D {
    this.objetoActual = limitarAjustesObjeto({ ...this.objetoActual, ...parcial });
    return { ...this.objetoActual };
  }

  /** Factores de exhibición que aplican los ajustes de objetos 3D sobre la cámara que calcula el
   *  motor para este rango de profundidad (ventana y relieve). Derivación única: la pantalla, la
   *  impresión y la exportación pasan todas por acá. No modifica el estado. */
  factoresObjeto(zCercano: number, zLejano: number, convergenciaAuto: number): { separacion: number; convergencia: number } {
    return factoresAjusteEstereo(zCercano, zLejano, convergenciaAuto, this.objetoActual);
  }

  /** Deriva los factores con factoresObjeto y los deja vigentes en la exhibición (como siempre
   *  hicieron setSeparacion y setConvergencia, ahora en un solo lugar): el motor multiplica su base
   *  y su convergencia por ellos. Devuelve los factores aplicados. */
  aplicarAjustesObjeto(zCercano: number, zLejano: number, convergenciaAuto: number): { separacion: number; convergencia: number } {
    const fact = this.factoresObjeto(zCercano, zLejano, convergenciaAuto);
    this.setSeparacion(fact.separacion);
    this.setConvergencia(fact.convergencia);
    return fact;
  }

  /** Vuelve al estado inicial: modo inicial (guardado y notificado) y factores de exhibición en 1
   *  (ajustes de objetos 3D incluidos: ventana 0, relieve 1 y salida 0). */
  reset(): void {
    this.objetoActual = { ventana: 0, relieve: 1, salida: 0 };
    this.exhibicionActual = { separacion: 1, convergencia: 1, zoom: 1 };
    this.fijar(this.inicial);
  }

  /** Vuelve SOLO los ajustes al neutro: ventana 0, relieve 1, salida 0, separación y convergencia
   *  en 1. A diferencia de reset(), no toca el modo ni el zoom, no escribe nada y no notifica
   *  (igual que los setters de los factores). */
  restablecerAjustes(): void {
    this.objetoActual = { ventana: 0, relieve: 1, salida: 0 };
    this.exhibicionActual.separacion = 1;
    this.exhibicionActual.convergencia = 1;
  }

  /** Escribe el modo en la clave propia. Devuelve true si no hay nada que escribir (sin
   *  almacenamiento) o si la escritura salió bien, y false si el almacenamiento la rechazó. */
  private guardar(modo: ModoVisor): boolean {
    if (!this.almacenamiento) return true;
    try { this.almacenamiento.setItem(this.clave, modo); return true; } catch { return false; }
  }

  private notificar(modo: ModoVisor): void {
    for (const fn of [...this.suscriptores]) {
      try { fn(modo); } catch { /* un suscriptor con error no corta a los demás */ }
    }
    if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function') {
      try { window.dispatchEvent(new CustomEvent('estereo-modo', { detail: { modo } })); } catch { /* sin eventos DOM */ }
    }
  }

  /** Valor guardado en la clave propia y, si falta y hay migración, en la clave del Taller.
   *  Devuelve un modo del vocabulario del visor, o null si no hay valor utilizable. */
  private leerGuardado(): ModoVisor | null {
    if (!this.almacenamiento) return null;
    let valor = leerSeguro(this.almacenamiento, this.clave);
    if (valor === null && this.migrarTaller && this.clave !== CLAVE_TALLER) valor = leerSeguro(this.almacenamiento, CLAVE_TALLER);
    if (valor === null) return null;
    return aVisor(valor);
  }
}

function numeroSano(factor: number): number {
  return typeof factor === 'number' && Number.isFinite(factor) && factor >= 0 ? factor : 1;
}

// Portal: las funciones de siempre, apoyadas en el controlador compartido (una sola fuente de estado).

let compartido: ControladorModo | null = null;

/** Controlador compartido del navegador: persiste en 'estereo-modo' (con migración desde 'taller-modo'). */
export function controladorCompartido(): ControladorModo {
  if (!compartido) compartido = new ControladorModo({ persistir: true });
  return compartido;
}

/** Lee el modo guardado (con migración desde 'taller-modo'), normalizado al vocabulario del portal;
 *  una elección válida (incluido 'mono') se respeta, si no hay ninguna el inicial es 'cruzado'. */
export function leerModo(): ModoPortal {
  return aPortal(controladorCompartido().modo);
}

/** Valida contra el vocabulario del portal, guarda en la clave unificada y notifica
 *  (suscriptores del controlador y evento 'estereo-modo'). */
export function fijarModo(m: string): boolean {
  if (!esPortal(m)) { console.warn('Modo estéreo inválido:', m); return false; }
  return controladorCompartido().fijar(m);
}

/** Escucha cambios de modo (esta pestaña y otras pestañas vía `storage`). Devuelve desuscriptor.
 *  En los eventos `storage` de 'estereo-modo' o 'taller-modo' no se informa el valor entrante, sino
 *  el modo que resulta de releer la preferencia por el mismo camino que leerModo(): así el modo
 *  informado y el que devuelve la lectura coinciden (la clave unificada borrada cae en el respaldo
 *  del Taller o en el inicial, y mientras rige el respaldo un cambio de 'taller-modo' también se informa). */
export function alCambiarModo(fn: (m: ModoPortal) => void): () => void {
  const handler = (ev: Event): void => {
    const evDetalle = ev as CustomEvent | null;
    const evStorage = ev as StorageEvent | null;
    const detalle = evDetalle && evDetalle.detail;
    if (ev && detalle && typeof detalle.modo === 'string') {
      if (esPortal(detalle.modo)) fn(detalle.modo);
      return;
    }
    if (ev && evStorage && (evStorage.key === CLAVE || evStorage.key === CLAVE_TALLER)) {
      // El controlador compartido se actualiza primero (sin avisar, para no duplicar) y el modo
      // informado sale de la misma lectura que hace el resto del portal.
      controladorCompartido().sincronizarDesdeAlmacenamiento(false);
      fn(leerModo());
    }
  };
  window.addEventListener('estereo-modo', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('estereo-modo', handler);
    window.removeEventListener('storage', handler);
  };
}

/** true si el usuario prefiere poco movimiento (sin DOM: false). */
export function movimientoReducido(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Prueba una vez si hay WebGL (webgl2 o webgl) en un canvas descartable. Cachea el resultado. */
let _cacheWebGL: boolean | null = null;
export function hayWebGL(): boolean {
  if (_cacheWebGL !== null) return _cacheWebGL;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') { _cacheWebGL = false; return _cacheWebGL; }
  const c = document.createElement('canvas');
  try {
    _cacheWebGL = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    _cacheWebGL = false;
  }
  return _cacheWebGL;
}
