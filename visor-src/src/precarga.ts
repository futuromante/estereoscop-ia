// Precarga en segundo plano y caché de modelos parseados. Solo se carga en la versión web
// (main.ts lo importa dinámicamente cuando VITE_UN_ARCHIVO !== '1'); el HTML de un archivo
// no incluye este módulo. Las funciones puras de abajo son las que prueba precarga.test.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { cargarModelo, type LuzVisor, type Objeto } from './catalogo';
import type { Visor3D } from './escena';

/** Orden de la cola: el siguiente y el anterior del modelo actual (botones de pasar), y después el resto por distancia. */
export function ordenPrecarga(ids: string[], actual: string): string[] {
  const i = ids.indexOf(actual);
  if (i < 0) return [...ids];
  const n = ids.length;
  const out: string[] = [];
  const vistos = new Set<string>([actual]);
  const anadir = (id: string): void => { if (!vistos.has(id)) { vistos.add(id); out.push(id); } };
  anadir(ids[(i + 1) % n]);
  anadir(ids[(i - 1 + n) % n]);
  for (let paso = 2; paso < n; paso++) {
    anadir(ids[(i + paso) % n]);
    anadir(ids[(i - paso + n) % n]);
  }
  return out;
}

export interface ConexionPrecarga { saveData?: boolean; effectiveType?: string }
/** Margen de pausa tras el último gesto del usuario sobre el lienzo. */
export const MARGEN_INTERACCION_MS = 700;
export interface SenalesPrecarga {
  oculto: boolean;
  girando: boolean;
  /** Ms desde el último gesto (rueda, arrastre o pellizco); Infinity si nunca hubo uno. */
  msDesdeInteraccion?: number;
  conexion?: ConexionPrecarga | null;
}

/**
 * El arrastre mantiene `girando` en true, pero OrbitControls dispara start/end de forma
 * sincrónica en cada evento de rueda: el margen cubre esa ráfaga y la suelta posterior.
 */
export function interactuando(s: Pick<SenalesPrecarga, 'girando' | 'msDesdeInteraccion'>, margenMs = MARGEN_INTERACCION_MS): boolean {
  return s.girando || (s.msDesdeInteraccion ?? Infinity) < margenMs;
}

/** Razón de la pausa, o null si se puede precargar. */
export function motivoPausa(s: SenalesPrecarga): string | null {
  if (s.oculto) return 'pestaña oculta';
  if (interactuando(s)) return 'girando o haciendo zoom';
  if (s.conexion?.saveData) return 'ahorro de datos';
  const t = s.conexion?.effectiveType;
  if (t === 'slow-2g' || t === '2g' || t === '3g') return `red lenta (${t})`;
  return null;
}

export interface EntradaLRU { ultimoUso: number; enEscena: boolean }

/** Ids a descartar, del menos usado hace más tiempo, nunca los que están en escena. */
export function idsADescartar<T extends EntradaLRU>(entradas: Map<string, T>, tope: number): string[] {
  if (entradas.size <= tope) return [];
  const descartables = [...entradas].filter(([, e]) => !e.enEscena).sort((a, b) => a[1].ultimoUso - b[1].ultimoUso);
  return descartables.slice(0, entradas.size - tope).map(([id]) => id);
}

/** Sin límite en escritorio; tope bajo en dispositivos con poca memoria. */
export function topeParaMemoria(deviceMemory?: number): number {
  return deviceMemory !== undefined && deviceMemory <= 4 ? 6 : Number.POSITIVE_INFINITY;
}

export type ManejadorModelo = (o: Objeto, visor: Visor3D) => Promise<ArrayBuffer>;
export interface OpcionesPrecarga {
  visor: Visor3D;
  ponerManejador: (fn: ManejadorModelo | null) => void;
  catalogo: () => { objetos: Objeto[] };
  actual: () => string;
  girando: () => boolean;
  /** Ids que main.ts descargó directamente antes de instalar este módulo (evita pedirlos dos veces). */
  yaDescargados?: () => ReadonlySet<string> | null;
}

interface Entrada {
  id: string;
  objeto: THREE.Object3D | null;
  bytes: ArrayBuffer | null;
  descarga: Promise<ArrayBuffer> | null;
  parseo: Promise<THREE.Object3D> | null;
  ultimoUso: number;
  enEscena: boolean;
  fallido: boolean;
}

type ConexionNavegador = ConexionPrecarga & { addEventListener?: (tipo: string, fn: () => void) => void };

function conexion(): ConexionNavegador | null {
  if (typeof navigator === 'undefined') return null;
  return (navigator as Navigator & { connection?: ConexionNavegador }).connection ?? null;
}

/** Igual que el bloque `luz.metal` de escena.ts, pero aplicado una sola vez por objeto parseado. */
function aplicarMetal(objeto: THREE.Object3D, luz: LuzVisor): void {
  objeto.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshPhysicalMaterial[]) {
      mat.metalness = 1; mat.roughness *= luz.rugosidad_factor ?? 1; mat.color.multiplyScalar(luz.color_factor ?? 1);
      if (luz.color_tinte) mat.color.multiply(new THREE.Color().setRGB(...luz.color_tinte, THREE.LinearSRGBColorSpace));
      if (mat.isMeshPhysicalMaterial) { mat.ior = 1.5; mat.specularIntensity = 1; mat.specularColor.setRGB(1, 1, 1); mat.specularColorMap = null; mat.specularIntensityMap = null; }
      mat.needsUpdate = true;
    }
  });
}

/** Igual que la liberación de escena.ts: geometrías, materiales y texturas. */
function liberar(objeto: THREE.Object3D): void {
  objeto.removeFromParent();
  objeto.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as unknown as Record<string, unknown>[]) {
      for (const k of Object.keys(mat)) { const t = mat[k] as THREE.Texture | undefined; if (t && (t as THREE.Texture).isTexture) t.dispose(); }
      (mat as unknown as THREE.Material).dispose();
    }
  });
}

function precargable(o: Objeto): boolean {
  return !o.puntero && !o.externo && Boolean(o.copia_visor?.archivo);
}

/** Instala la caché y la cola. Llamado una sola vez, desde main.ts, solo en la versión web. */
export function conectar(opciones: OpcionesPrecarga): void {
  const { visor } = opciones;
  const cargarOriginal = visor.cargar.bind(visor);
  const ponerOriginal = visor.ponerModelo.bind(visor);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const cache = new Map<string, Entrada>();
  /** Ids ya precargados (o fallidos), aunque después se descarten por el tope de memoria. */
  const procesados = new Set<string>();
  for (const id of opciones.yaDescargados?.() ?? []) procesados.add(id);
  const porObjeto = new WeakMap<THREE.Object3D, Entrada>();
  /** Buffers que main.ts pasa a v.cargar: identifican el modelo de catálogo ya descargado/parseado. */
  const pedidos = new WeakMap<ArrayBuffer, string>();
  const tope = topeParaMemoria(typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number }).deviceMemory);
  let idActual = '', reloj = 0, ocupado = false, programado = false, completo = false, iniciado = false;
  const ahora = (): number => typeof performance !== 'undefined' ? performance.now() : Date.now();
  let ultimaInteraccion = -Infinity;
  function marcarInteraccion(): void { ultimaInteraccion = ahora(); }
  // La rueda (incluido el pellizco con ctrlKey) no deja `girando` en true: se registra directamente.
  const lienzo = visor.renderer.domElement;
  lienzo.addEventListener('wheel', marcarInteraccion, { passive: true });
  lienzo.addEventListener('touchmove', marcarInteraccion, { passive: true });
  lienzo.addEventListener('pointerdown', marcarInteraccion, { passive: true });

  function senales(): SenalesPrecarga {
    const girando = opciones.girando();
    if (girando) ultimaInteraccion = ahora(); // el arrastre termina con 'end': conservar el margen desde su último instante
    return {
      oculto: typeof document !== 'undefined' && document.hidden,
      girando,
      msDesdeInteraccion: ahora() - ultimaInteraccion,
      conexion: conexion(),
    };
  }
  function objetoCatalogo(id: string): Objeto | undefined { return opciones.catalogo().objetos.find((o) => o.id === id); }
  function entrada(id: string): Entrada {
    let e = cache.get(id);
    if (!e) {
      e = { id, objeto: null, bytes: null, descarga: null, parseo: null, ultimoUso: ++reloj, enEscena: false, fallido: false };
      cache.set(id, e);
    }
    return e;
  }
  function sincronizarEnEscena(): void { for (const e of cache.values()) e.enEscena = visor.modelo === e.objeto; }

  function registrar(id: string, objeto: THREE.Object3D): void {
    const e = entrada(id);
    if (e.objeto && e.objeto !== objeto && visor.modelo !== e.objeto) { liberar(e.objeto); porObjeto.delete(e.objeto); }
    e.objeto = objeto; e.bytes = null; e.descarga = null; e.parseo = null; e.fallido = false; e.ultimoUso = ++reloj;
    procesados.add(id);
    porObjeto.set(objeto, e);
    sincronizarEnEscena();
    for (const id2 of idsADescartar(cache, tope)) {
      const v = cache.get(id2)!;
      if (!v.objeto || visor.modelo === v.objeto) continue;
      liberar(v.objeto); porObjeto.delete(v.objeto); cache.delete(id2);
    }
    programar();
  }

  function descargarAsync(e: Entrada): Promise<ArrayBuffer> {
    if (!e.descarga) {
      const o = objetoCatalogo(e.id);
      if (!o) return Promise.reject(new Error('Objeto no encontrado: ' + e.id));
      const p = (async () => { const buf = await cargarModelo(o); e.bytes = buf; return buf; })();
      e.descarga = p;
      const limpiar = (): void => { if (e.descarga === p) e.descarga = null; };
      void p.then(limpiar, limpiar);
    }
    return e.descarga;
  }

  function parsearAsync(e: Entrada): Promise<THREE.Object3D> {
    if (!e.parseo) {
      const p = (async () => {
        const o = objetoCatalogo(e.id); if (!o) throw new Error('Objeto no encontrado: ' + e.id);
        const gltf = await loader.parseAsync(e.bytes!, '');
        e.bytes = null;
        const objeto = gltf.scene;
        const luz = o.luz?.visor;
        if (luz?.metal) aplicarMetal(objeto, luz);
        registrar(e.id, objeto);
        return objeto;
      })();
      e.parseo = p;
      const limpiar = (): void => { if (e.parseo === p) e.parseo = null; };
      void p.then(limpiar, limpiar);
    }
    return e.parseo;
  }

  /** El modelo anterior del catálogo se conserva: se saca de la escena sin liberar sus recursos. */
  function protegerPrevio(): void {
    const prev = visor.modelo;
    if (prev && porObjeto.has(prev)) { visor.scene.remove(prev); visor.modelo = null; }
  }

  function programar(): void {
    if (completo || programado || !iniciado) return;
    programado = true;
    const correr = (): void => { programado = false; void paso(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(correr, { timeout: 1000 });
    else setTimeout(correr, 50);
  }
  function iniciarSiCorresponde(): void { if (!iniciado) { iniciado = true; programar(); } }

  function siguiente(): Entrada | null {
    const ids = opciones.catalogo().objetos.filter(precargable).map((o) => o.id);
    const orden = ordenPrecarga(ids, idActual);
    const pendientes = orden.filter((id) => !procesados.has(id));
    for (const id of pendientes) {
      const e = cache.get(id);
      if (e?.bytes && !e.objeto && !e.fallido && !e.parseo) return e;
    }
    for (const id of pendientes) {
      const e = cache.get(id);
      if (!e || (!e.objeto && !e.fallido && !e.bytes && !e.descarga && !e.parseo)) return e ?? entrada(id);
    }
    return null;
  }
  function hayEnVuelo(): boolean {
    return [...cache.values()].some((e) => !e.objeto && !e.fallido && (!!e.descarga || !!e.parseo));
  }

  async function paso(): Promise<void> {
    if (ocupado || completo || !iniciado) return;
    if (motivoPausa(senales())) { programar(); return; } // seguir sondeando hasta que cambie la condición
    const e = siguiente();
    if (!e) { if (!hayEnVuelo()) completo = true; return; }
    ocupado = true;
    try {
      if (!e.bytes) await descargarAsync(e);
      if (motivoPausa(senales())) return;
      if (!e.objeto) await parsearAsync(e);
    } catch { e.fallido = true; procesados.add(e.id); }
    finally { ocupado = false; programar(); }
  }

  // El pedido del usuario (elegir, pasar, URL) va primero; reutiliza la descarga en vuelo si ya empezó.
  const manejar: ManejadorModelo = async (o, v) => {
    if (!precargable(o)) return cargarModelo(o);
    idActual = o.id;
    if (iniciado) { completo = false; programar(); }
    const e = entrada(o.id);
    try {
      if (!e.objeto && !e.fallido) {
        if (!e.bytes) await descargarAsync(e);
        if (!e.objeto && !e.parseo && !e.fallido) await parsearAsync(e);
        else if (e.parseo) await e.parseo;
      }
    } catch { e.fallido = true; procesados.add(e.id); return cargarModelo(o); }
    if (!e.objeto) return cargarModelo(o);
    const centinela = new ArrayBuffer(0); // v.cargar lo reconoce y pone en escena el objeto ya parseado
    pedidos.set(centinela, o.id);
    return centinela;
  };

  // v.ponerModelo se usa también para piezas de fuentes ajenas: ningún modelo de la caché se libera al sacarlo.
  visor.ponerModelo = (modelo, luz) => {
    protegerPrevio();
    ponerOriginal(modelo, luz);
    sincronizarEnEscena();
    iniciarSiCorresponde();
  };
  visor.cargar = async (buf, luz) => {
    const id = pedidos.get(buf);
    if (id === undefined) { await cargarOriginal(buf, luz); return; }
    pedidos.delete(buf);
    const e = cache.get(id);
    if (e?.objeto) { visor.ponerModelo(e.objeto, luz ? { ...luz, metal: false } : luz); e.ultimoUso = ++reloj; return; }
    await cargarOriginal(buf, luz);
    registrar(id, visor.modelo!);
  };

  opciones.ponerManejador(manejar);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', programar);
  conexion()?.addEventListener?.('change', programar);
  // El módulo llega después de mostrar el modelo elegido: lo registra y es el primero de la cola.
  idActual = opciones.actual();
  if (visor.modelo) {
    const o = objetoCatalogo(idActual);
    if (o && precargable(o)) registrar(idActual, visor.modelo);
    iniciarSiCorresponde();
  }
  (window as unknown as { __visor: Record<string, unknown> }).__visor.precarga = () => {
    const razon = motivoPausa(senales());
    return {
      ids: [...cache.values()].filter((e) => !!e.objeto).map((e) => e.id),
      completa: completo,
      pausada: razon !== null,
      razon,
    };
  };
}
