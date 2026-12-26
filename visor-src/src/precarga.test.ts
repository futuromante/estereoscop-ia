// Lógica pura de la precarga web (sin red, sin three, sin DOM): orden de prioridad, pausas y descarte por tope.
import { describe, it, expect } from 'vitest';
import { ordenPrecarga, motivoPausa, interactuando, MARGEN_INTERACCION_MS, idsADescartar, topeParaMemoria, type EntradaLRU } from './precarga';

describe('orden de prioridad de la precarga', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  it('primero el siguiente y el anterior del modelo actual', () => {
    expect(ordenPrecarga(ids, 'c')).toEqual(['d', 'b', 'e', 'a']);
  });
  it('en un extremo usa el vecino que existe, sin repetirlo', () => {
    expect(ordenPrecarga(ids, 'a')).toEqual(['b', 'e', 'c', 'd']);
    expect(ordenPrecarga(ids, 'e')).toEqual(['a', 'd', 'b', 'c']);
  });
  it('sin vecinos, o con un solo modelo, no hay cola', () => {
    expect(ordenPrecarga(['a'], 'a')).toEqual([]);
    expect(ordenPrecarga(['a', 'b'], 'a')).toEqual(['b']);
    expect(ordenPrecarga([], 'a')).toEqual([]);
  });
  it('si el id no está en el catálogo, conserva el orden visible', () => {
    expect(ordenPrecarga(ids, 'fuera')).toEqual(ids);
  });
});

describe('condiciones de pausa', () => {
  const base = { oculto: false, girando: false };
  it('sin API de conexión se precarga igual', () => {
    expect(motivoPausa(base)).toBeNull();
  });
  it('pestaña oculta, giro/zoom y ahorro de datos pausan', () => {
    expect(motivoPausa({ ...base, oculto: true })).toMatch(/oculta/);
    expect(motivoPausa({ ...base, girando: true })).toMatch(/girando/);
    expect(motivoPausa({ ...base, conexion: { saveData: true } })).toMatch(/datos/);
  });
  it('las redes slow-2g, 2g y 3g pausan; 4g no', () => {
    for (const effectiveType of ['slow-2g', '2g', '3g']) {
      expect(motivoPausa({ ...base, conexion: { effectiveType } })).toMatch(/red lenta/);
    }
    expect(motivoPausa({ ...base, conexion: { effectiveType: '4g' } })).toBeNull();
  });
  it('la primera razón de la lista gana', () => {
    expect(motivoPausa({ oculto: true, girando: true, conexion: { saveData: true, effectiveType: '2g' } })).toMatch(/oculta/);
  });
});

describe('pausa por interacción reciente (rueda, arrastre o pellizco)', () => {
  const base = { oculto: false, girando: false };
  it('una ráfaga de rueda mantiene la pausa hasta que vence el margen del último gesto', () => {
    expect(motivoPausa({ ...base, msDesdeInteraccion: 0 })).toMatch(/girando/);
    expect(motivoPausa({ ...base, msDesdeInteraccion: MARGEN_INTERACCION_MS - 1 })).toMatch(/girando/);
    expect(motivoPausa({ ...base, msDesdeInteraccion: MARGEN_INTERACCION_MS })).toBeNull();
    expect(motivoPausa({ ...base, msDesdeInteraccion: 5000 })).toBeNull();
  });
  it('siempre pausa mientras se arrastra, nunca pausa si no hubo gestos', () => {
    expect(interactuando({ girando: true, msDesdeInteraccion: 5000 })).toBe(true);
    expect(interactuando({ girando: false, msDesdeInteraccion: Infinity })).toBe(false);
    expect(motivoPausa(base)).toBeNull();
  });
});

describe('descarte por tope', () => {
  const e = (ultimoUso: number, enEscena = false): EntradaLRU => ({ ultimoUso, enEscena });
  it('descarta el menos usado hace más tiempo que no está en escena', () => {
    const m = new Map([['a', e(1)], ['b', e(2)], ['c', e(3, true)], ['d', e(4)]]);
    expect(idsADescartar(m, 4)).toEqual([]);
    expect(idsADescartar(m, 3)).toEqual(['a']);
    expect(idsADescartar(m, 2)).toEqual(['a', 'b']);
  });
  it('nunca descarta lo que está en pantalla, aunque se exceda el tope', () => {
    expect(idsADescartar(new Map([['a', e(1, true)], ['b', e(2, true)]]), 1)).toEqual([]);
  });
});

describe('tope según memoria del dispositivo', () => {
  it('sin límite en escritorio y seis entradas con poca memoria', () => {
    expect(topeParaMemoria(4)).toBe(6);
    expect(topeParaMemoria(2)).toBe(6);
    expect(topeParaMemoria(undefined)).toBe(Number.POSITIVE_INFINITY);
    expect(topeParaMemoria(8)).toBe(Number.POSITIVE_INFINITY);
  });
});
