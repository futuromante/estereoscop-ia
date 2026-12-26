import { describe, it, expect } from 'vitest';
import { puntaje, ordenarPorPuntaje, normalizarFrase, consultaParaFuente, sinonimos } from './ranking';

describe('ranking de la búsqueda federada', () => {
  it('«bell x-1» trae el avión Bell X-1 antes que la «Ringside bell»', () => {
    const titulos = ['Alto saxophone owned and played by Charlie Parker', "Ringside bell from Dundee's 5th St. Gym", 'Bell X-1', 'Hunting horn'];
    expect(ordenarPorPuntaje(titulos, 'bell x-1', (t) => t)[0]).toBe('Bell X-1');
    expect(puntaje('bell x-1', 'Bell X-1')).toBeGreaterThan(puntaje('bell x-1', "Ringside bell from Dundee's 5th St. Gym"));
  });
  it('frase completa antes que palabras sueltas, y palabra entera antes que subcadena', () => {
    expect(puntaje('valles marineris', 'Valles Marineris B')).toBeGreaterThan(puntaje('valles marineris', 'Marineris and other valles'));
    expect(puntaje('gale', 'Mars - Gale Crater')).toBeGreaterThan(puntaje('gale', 'Nightingale'));
    expect(puntaje('apollo', 'Apollo 11')).toBeGreaterThan(puntaje('apollo', 'Apollonia'));
  });
  it('el título pesa más que la ruta o la descripción', () => {
    expect(puntaje('skull', 'Diplocaulus magnicornis: Skull')).toBeGreaterThan(puntaje('skull', 'Pongo pygmaeus: mandible', ['skull and mandible']));
  });
  it('las letras o números sueltos no cuentan como subcadena', () => {
    expect(puntaje('x', 'Saxophone')).toBe(0);
  });
  it('sinónimos castellano ↔ inglés', () => {
    expect(sinonimos('craneo')).toContain('skull'); expect(sinonimos('skull')).toContain('craneo');
    expect(puntaje('cráneo', 'Leptophoca lenis True: Skull')).toBeGreaterThan(0);
    expect(puntaje('cráneo', 'Leptophoca lenis True: Skull')).toBeLessThan(puntaje('skull', 'Leptophoca lenis True: Skull'));
    expect(consultaParaFuente('cráneo de mamut')).toBe('skull de mammoth');
    expect(consultaParaFuente('Bell X-1')).toBe('Bell X-1');
  });
  it('normaliza etiquetas HTML, tildes y guiones', () => {
    expect(normalizarFrase('Ritual wine container (<em>fangyi</em>)')).toBe('ritual wine container fangyi');
    expect(normalizarFrase('Cráneo — X-1')).toBe('craneo x 1');
  });
  it('a igual puntaje respeta el orden de la fuente', () => {
    expect(ordenarPorPuntaje(['b', 'a', 'c'], 'zzz', (t) => t)).toEqual(['b', 'a', 'c']);
  });
  it('las fichas cortas solas no alcanzan', () => {
    expect(puntaje('bell x-1', '9P/Tempel 1 — Deep Impact')).toBe(0);
    expect(puntaje('bell x-1', 'Ringside bell')).toBeGreaterThan(0);
    expect(puntaje('bell x-1', 'Bell X-1')).toBeGreaterThan(puntaje('bell x-1', 'Ringside bell'));
  });
});
