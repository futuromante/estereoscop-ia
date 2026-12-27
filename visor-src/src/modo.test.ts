// modo.test.ts — Pruebas Vitest (entorno node) para modo.ts: vocabulario unificado y conversiones,
// controlador de modos (modo, separación ocular, convergencia, zoom, reset, suscripción),
// persistencia configurable y migración 'taller-modo' → 'estereo-modo'.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MODOS,
  MODOS_VISOR,
  CLAVE,
  CLAVE_TALLER,
  ZOOM_MINIMO,
  ZOOM_MAXIMO,
  esPortal,
  esVisor,
  aPortal,
  aVisor,
  resolverGuardado,
  limitarZoom,
  ControladorModo,
  controladorCompartido,
  leerModo,
  fijarModo,
  alCambiarModo,
  movimientoReducido,
  hayWebGL,
  type Almacenamiento,
} from './modo';

interface AlmacenamientoFalso extends Almacenamiento {
  datos: Record<string, string | null>;
}

function almacenamientoFalso(inicial: Record<string, string> = {}): AlmacenamientoFalso {
  const datos: Record<string, string | null> = { ...inicial };
  return {
    datos,
    getItem(clave: string): string | null { return clave in datos ? (datos[clave] as string) : null; },
    setItem(clave: string, valor: string): void { datos[clave] = valor; },
    removeItem(clave: string): void { delete datos[clave]; },
  };
}

function sinVentanaNiDocumento(): void {
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { document?: unknown }).document;
}

beforeEach(() => { sinVentanaNiDocumento(); });
afterEach(() => { sinVentanaNiDocumento(); });

describe('vocabulario unificado', () => {
  it('MODOS es exactamente el arreglo del portal y MODOS_VISOR agrega las variantes de anaglifo', () => {
    expect(MODOS).toEqual(['mono', 'paralelo', 'cruzado', 'anaglifo']);
    expect(MODOS_VISOR).toEqual(['mono', 'cruzado', 'paralelo', 'rojo-cian', 'verde-magenta']);
  });

  it('esPortal y esVisor reconocen los valores y rechazan los demás', () => {
    expect(esPortal('mono')).toBe(true);
    expect(esPortal('anaglifo')).toBe(true);
    expect(esPortal('rojo-cian')).toBe(false);
    expect(esPortal('x')).toBe(false);
    expect(esPortal(42)).toBe(false);
    expect(esVisor('verde-magenta')).toBe(true);
    expect(esVisor('rojo-cian')).toBe(true);
    expect(esVisor('anaglifo')).toBe(false); // 'anaglifo' es el valor del portal, no del visor
    expect(esVisor(null)).toBe(false);
  });

  it('aPortal: las variantes del visor colapsan en anaglifo; lo desconocido da cruzado', () => {
    expect(aPortal('mono')).toBe('mono');
    expect(aPortal('cruzado')).toBe('cruzado');
    expect(aPortal('paralelo')).toBe('paralelo');
    expect(aPortal('anaglifo')).toBe('anaglifo');
    expect(aPortal('rojo-cian')).toBe('anaglifo');
    expect(aPortal('verde-magenta')).toBe('anaglifo');
    expect(aPortal('no-existe')).toBe('cruzado');
  });

  it('aVisor: anaglifo se abre en la variante pedida; valores del visor pasan; lo desconocido da null', () => {
    expect(aVisor('anaglifo')).toBe('rojo-cian');
    expect(aVisor('anaglifo', 'verde-magenta')).toBe('verde-magenta');
    expect(aVisor('mono')).toBe('mono');
    expect(aVisor('cruzado')).toBe('cruzado');
    expect(aVisor('paralelo')).toBe('paralelo');
    expect(aVisor('rojo-cian')).toBe('rojo-cian');
    expect(aVisor('verde-magenta')).toBe('verde-magenta');
    expect(aVisor('no-existe')).toBeNull();
    expect(aVisor('2d')).toBe('mono');
    expect(aVisor('wiggle')).toBe('mono');
  });

  it('resolverGuardado normaliza valores guardados viejos y desconocidos', () => {
    expect(resolverGuardado(null)).toBe('cruzado');
    expect(resolverGuardado(undefined)).toBe('cruzado');
    expect(resolverGuardado('2d')).toBe('mono');
    expect(resolverGuardado('wiggle')).toBe('mono');
    expect(resolverGuardado('rojo-cian')).toBe('anaglifo');
    expect(resolverGuardado('verde-magenta')).toBe('anaglifo');
    expect(resolverGuardado('mono')).toBe('mono');
    expect(resolverGuardado('no-existe')).toBe('cruzado');
  });
});

describe('ControladorModo en Node (sin DOM, sin almacenamiento)', () => {
  it('sin opciones el modo inicial es cruzado; con inicial se respeta', () => {
    expect(new ControladorModo({ almacenamiento: null }).modo).toBe('cruzado');
    expect(new ControladorModo({ almacenamiento: null, inicial: 'paralelo' }).modo).toBe('paralelo');
  });

  it('fijar cambia el modo, valida y notifica a los suscriptores', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const c = new ControladorModo({ almacenamiento: null });
    const vistos: string[] = [];
    const desuscribir = c.suscribir((m) => vistos.push(m));
    expect(c.fijar('mono')).toBe(true);
    expect(c.modo).toBe('mono');
    expect(vistos).toEqual(['mono']);
    desuscribir();
    c.fijar('cruzado');
    expect(vistos).toEqual(['mono']);
    expect(c.fijar('no-existe')).toBe(false);
    expect(c.modo).toBe('cruzado');
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });

  it('exhibición: separación, convergencia y zoom con valores sanos y límites de zoom', () => {
    const c = new ControladorModo({ almacenamiento: null });
    expect(c.separacion).toBe(1);
    expect(c.convergencia).toBe(1);
    expect(c.zoom).toBe(1);
    expect(ZOOM_MINIMO).toBe(0.25);
    expect(ZOOM_MAXIMO).toBe(8);
    c.setSeparacion(2);
    c.setConvergencia(0.5);
    c.setZoom(100);
    expect(c.separacion).toBe(2);
    expect(c.convergencia).toBe(0.5);
    expect(c.zoom).toBe(8);
    c.setZoom(0.01);
    expect(c.zoom).toBe(0.25);
    c.setZoom(3);
    expect(c.exhibicion).toEqual({ separacion: 2, convergencia: 0.5, zoom: 3 });
    // un factor no finito o negativo vuelve a 1, sin NaN
    c.setSeparacion(Number.NaN);
    expect(c.separacion).toBe(1);
    c.setConvergencia(-2);
    expect(c.convergencia).toBe(1);
  });

  it('reset vuelve al modo inicial y a los factores 1, y notifica', () => {
    const c = new ControladorModo({ almacenamiento: null, inicial: 'paralelo' });
    const vistos: string[] = [];
    c.suscribir((m) => vistos.push(m));
    c.fijar('mono');
    c.setZoom(8);
    c.reset();
    expect(c.modo).toBe('paralelo');
    expect(c.exhibicion).toEqual({ separacion: 1, convergencia: 1, zoom: 1 });
    expect(vistos).toEqual(['mono', 'paralelo']);
  });

  it('sincronizarDesdeAlmacenamiento sin almacenamiento es un no-op', () => {
    const c = new ControladorModo({ almacenamiento: null });
    c.sincronizarDesdeAlmacenamiento();
    expect(c.modo).toBe('cruzado');
  });
});

describe('persistencia configurable', () => {
  it('guarda en la clave unificada y el valor se lee en un controlador nuevo', () => {
    const alm = almacenamientoFalso();
    const c = new ControladorModo({ almacenamiento: alm });
    c.fijar('mono');
    expect(alm.datos[CLAVE]).toBe('mono');
    expect(new ControladorModo({ almacenamiento: alm }).modo).toBe('mono');
  });

  it('persistir: false aplica el modo pero no escribe nada', () => {
    const alm = almacenamientoFalso();
    const c = new ControladorModo({ almacenamiento: alm, persistir: false });
    c.fijar('paralelo');
    expect(c.modo).toBe('paralelo');
    expect(Object.keys(alm.datos)).toEqual([]);
  });

  it('un almacenamiento que falla al escribir no impide aplicar el modo', () => {
    const roto: Almacenamiento = {
      getItem(): string | null { return null; },
      setItem(): void { throw new Error('denegado'); },
    };
    const c = new ControladorModo({ almacenamiento: roto });
    expect(c.fijar('mono')).toBe(true);
    expect(c.modo).toBe('mono');
  });

  it('una lectura que falla se trata como sin valor', () => {
    const roto: Almacenamiento = {
      getItem(): string | null { throw new Error('denegado'); },
      setItem(): void {},
    };
    const c = new ControladorModo({ almacenamiento: roto, inicial: 'paralelo' });
    expect(c.modo).toBe('paralelo');
  });

  it('el modo se relee del almacenamiento cuando alguien escribe por fuera', () => {
    const alm = almacenamientoFalso();
    const c = new ControladorModo({ almacenamiento: alm });
    expect(c.modo).toBe('cruzado');
    alm.setItem(CLAVE, 'mono');
    expect(c.modo).toBe('mono');
  });

  it('sincronizarDesdeAlmacenamiento notifica cuando cambia por fuera', () => {
    const alm = almacenamientoFalso();
    const c = new ControladorModo({ almacenamiento: alm });
    const vistos: string[] = [];
    c.suscribir((m) => vistos.push(m));
    alm.setItem(CLAVE, 'mono');
    c.sincronizarDesdeAlmacenamiento();
    expect(vistos).toEqual(['mono']);
    c.sincronizarDesdeAlmacenamiento();
    expect(vistos).toEqual(['mono']); // sin cambio, no notifica de nuevo
  });
});

describe('migración suave: taller-modo → estereo-modo', () => {
  it('lee taller-modo cuando no hay estereo-modo, conservando la variante del visor', () => {
    const verde = new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE_TALLER]: 'verde-magenta' }) });
    expect(verde.modo).toBe('verde-magenta');           // el visor conserva la variante
    expect(aPortal(verde.modo)).toBe('anaglifo');       // el portal la ve como anaglifo
    const rojo = new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE_TALLER]: 'rojo-cian' }) });
    expect(rojo.modo).toBe('rojo-cian');
    expect(aPortal(rojo.modo)).toBe('anaglifo');
    const cruzado = new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE_TALLER]: 'cruzado' }) });
    expect(cruzado.modo).toBe('cruzado');
  });

  it('estereo-modo tiene prioridad sobre taller-modo', () => {
    const alm = almacenamientoFalso({ [CLAVE]: 'paralelo', [CLAVE_TALLER]: 'mono' });
    expect(new ControladorModo({ almacenamiento: alm }).modo).toBe('paralelo');
  });

  it('migrar nunca borra taller-modo: el Taller publicado sigue leyendo y escribiendo su clave', () => {
    const alm = almacenamientoFalso({ [CLAVE_TALLER]: 'verde-magenta' });
    const c = new ControladorModo({ almacenamiento: alm });
    expect(c.modo).toBe('verde-magenta');
    c.fijar('mono');
    expect(alm.datos[CLAVE]).toBe('mono');
    expect(alm.datos[CLAVE_TALLER]).toBe('verde-magenta'); // intacta
    // a partir de ahora rige la clave unificada
    expect(new ControladorModo({ almacenamiento: alm }).modo).toBe('mono');
  });

  it('valores desconocidos y valores viejos caen en el inicial', () => {
    expect(new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE_TALLER]: 'no-existe' }) }).modo).toBe('cruzado');
    expect(new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE]: '2d' }) }).modo).toBe('mono');
    expect(new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE]: 'wiggle' }) }).modo).toBe('mono');
  });

  it('migrarTaller: false ignora la clave del Taller', () => {
    const c = new ControladorModo({ almacenamiento: almacenamientoFalso({ [CLAVE_TALLER]: 'mono' }), migrarTaller: false });
    expect(c.modo).toBe('cruzado');
  });

  it('una clave propia distinta sigue migrando desde taller-modo si se pide', () => {
    const alm = almacenamientoFalso({ [CLAVE_TALLER]: 'mono' });
    const c = new ControladorModo({ almacenamiento: alm, clave: 'otra-clave' });
    expect(c.modo).toBe('mono');
    c.fijar('paralelo');
    expect(alm.datos['otra-clave']).toBe('paralelo');
  });
});

describe('funciones del portal sobre el controlador compartido (Node, sin DOM)', () => {
  it('leerModo devuelve cruzado sin almacenamiento y fijarModo valida el vocabulario del portal', () => {
    controladorCompartido().fijar('cruzado'); // estado limpio del singleton
    expect(leerModo()).toBe('cruzado');
    expect(fijarModo('mono')).toBe(true);
    expect(leerModo()).toBe('mono');
    expect(fijarModo('rojo-cian')).toBe(false); // no es un modo del portal
    expect(leerModo()).toBe('mono');
    expect(fijarModo('no-existe')).toBe(false);
    fijarModo('cruzado'); // se deja como estaba
  });
});

describe('evento DOM estereo-modo (ventana falsa)', () => {
  interface Oyentes extends Map<string, ((ev: unknown) => void)[]> {}
  let oyentes: Oyentes;
  let eventos: { tipo: string; detalle?: unknown }[];

  beforeEach(() => {
    oyentes = new Map();
    eventos = [];
    class EventoFalso {
      type: string;
      detail?: unknown;
      constructor(tipo: string, init?: { detail?: unknown }) { this.type = tipo; this.detail = init?.detail; }
    }
    (globalThis as { window?: unknown }).window = {
      CustomEvent: EventoFalso,
      dispatchEvent(ev: { type: string; detail?: unknown }): boolean {
        eventos.push({ tipo: ev.type, detalle: ev.detail });
        for (const fn of oyentes.get(ev.type) ?? []) fn(ev);
        return true;
      },
      addEventListener(tipo: string, fn: (ev: unknown) => void): void {
        if (!oyentes.has(tipo)) oyentes.set(tipo, []);
        oyentes.get(tipo)!.push(fn);
      },
      removeEventListener(tipo: string, fn: (ev: unknown) => void): void {
        const lista = oyentes.get(tipo);
        if (lista) oyentes.set(tipo, lista.filter((f) => f !== fn));
      },
    };
  });

  afterEach(() => { sinVentanaNiDocumento(); });

  it('fijarModo dispara el evento estereo-modo con el modo en detail y alCambiarModo lo recibe', () => {
    controladorCompartido().fijar('cruzado');
    eventos.length = 0; // descarta el evento del modo limpio
    const vistos: string[] = [];
    const desuscribir = alCambiarModo((m) => vistos.push(m));
    fijarModo('mono');
    expect(vistos).toEqual(['mono']);
    const evento = eventos.find((e) => e.tipo === 'estereo-modo');
    expect(evento).toBeTruthy();
    expect((evento!.detalle as { modo: string }).modo).toBe('mono');
    desuscribir();
    fijarModo('paralelo');
    expect(vistos).toEqual(['mono']);
    fijarModo('cruzado');
  });

  it('alCambiarModo reacciona a eventos storage de la clave unificada y traduce valores viejos', () => {
    const vistos: string[] = [];
    const desuscribir = alCambiarModo((m) => vistos.push(m));
    const storage = oyentes.get('storage')![0];
    expect(storage).toBeTruthy();
    storage({ key: CLAVE, newValue: 'paralelo' });
    storage({ key: CLAVE, newValue: 'rojo-cian' });
    storage({ key: 'otra-clave', newValue: 'mono' });
    storage({ key: CLAVE, newValue: null });
    expect(vistos).toEqual(['paralelo', 'anaglifo', 'cruzado']);
    desuscribir();
  });

  it('movimientoReducido con matchMedia disponible refleja la preferencia del usuario', () => {
    expect(movimientoReducido()).toBe(false); // ventana falsa sin matchMedia
    (globalThis as { window?: unknown }).window = {
      matchMedia: (consulta: string) => ({ matches: consulta === '(prefers-reduced-motion: reduce)' }),
    };
    expect(movimientoReducido()).toBe(true);
  });

  it('hayWebGL sin documento es false (y se cachea)', () => {
    expect(hayWebGL()).toBe(false);
    expect(hayWebGL()).toBe(false);
  });
});
