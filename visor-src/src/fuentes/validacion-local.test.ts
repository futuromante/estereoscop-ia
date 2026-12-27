import { describe, it, expect } from 'vitest';
import { validarParLocal, decidirTarjetaEstereo, ANCHO_TRABAJO_LOCAL, UMBRAL_INLIERS_LOCAL } from './validacion-local';
import type { MetadatosTarjeta } from './filtro-metadatos';

/** Hash determinista en [0, 1) para textura fina (bloques), igual en cada corrida. */
function ruidoDeterminista(x: number, y: number): number {
  let s = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  s = (s ^ (s >>> 13)) >>> 0;
  s = Math.imul(s, 1274126177) >>> 0;
  return ((s >>> 16) % 1000) / 1000;
}

/** Par estéreo sintético: dos fotos lado a lado con la misma escena corrida `corrimiento`.
 *  Devuelve también el desplazamiento esperado dx = separación entre vistas − corrimiento. */
function parSintetico(escala = 1): { g: Float32Array; w: number; h: number; dx: number } {
  const w = 560 * escala, h = 280 * escala;
  const borde = 10 * escala, x0 = 20 * escala, wv = 240 * escala, corrimiento = 28 * escala;
  const xr = x0 + wv + 30 * escala;
  const g = new Float32Array(w * h).fill(200);
  const escena = (u: number, y: number): number => {
    let v = 128;
    v += 45 * Math.sin(u * 0.35 / escala + Math.sin(y * 0.2 / escala) * 2);
    v += 30 * Math.sin(u * 0.9 / escala + y * 0.7 / escala);
    v += 34 * (ruidoDeterminista(Math.floor(u / (3 * escala)), Math.floor(y / (3 * escala))) - 0.5);
    return v;
  };
  for (let y = borde; y < h - borde; y++) {
    for (let u = 0; u < wv; u++) {
      g[y * w + x0 + u] = escena(u, y);
      g[y * w + xr + u] = escena(u + corrimiento, y);
    }
  }
  return { g, w, h, dx: (xr - x0) - corrimiento };
}

/** Imagen de ruido puro, determinista (no hay traslación que valga). */
function ruido(w: number, h: number): Float32Array {
  const g = new Float32Array(w * h);
  let s = 12345 >>> 0;
  for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; g[i] = (s >>> 16) % 256; }
  return g;
}

describe('validación local de pares estéreo', () => {
  it('acepta un par sintético con textura desplazada y mide la separación', () => {
    const { g, w, h, dx } = parSintetico();
    const v = validarParLocal(g, w, h);
    expect(v.aceptar).toBe(true);
    expect(v.motivo).toBeNull();
    expect(v.inliers).toBeGreaterThanOrEqual(UMBRAL_INLIERS_LOCAL);
    expect(v.puntosClave).toBeGreaterThan(0);
    expect(v.paresRatio).toBeGreaterThan(0);
    expect(v.anchoTrabajo).toBe(Math.min(w, ANCHO_TRABAJO_LOCAL));
    // La separación medida debe acercarse al desplazamiento real de la textura.
    expect(v.separacion).not.toBeNull();
    expect(Math.abs(v.separacion! - dx / w)).toBeLessThan(0.05);
    expect(Math.abs(v.dyRel!)).toBeLessThan(0.05);
    expect(v.celdas).toBeGreaterThanOrEqual(2);
  });

  it('da la misma decisión al duplicar la resolución', () => {
    const a = validarParLocal(parSintetico(1).g, 560, 280);
    const b = validarParLocal(parSintetico(2).g, 1120, 560);
    expect(b.anchoTrabajo).toBe(ANCHO_TRABAJO_LOCAL);
    expect(a.aceptar).toBe(true);
    expect(b.aceptar).toBe(a.aceptar);
    expect(Math.abs(a.separacion! - b.separacion!)).toBeLessThan(0.08);
    expect(Math.abs(a.inliers - b.inliers)).toBeLessThanOrEqual(Math.max(a.inliers, b.inliers) * 0.5 + 2);
  });

  it('rechaza una imagen vertical como no apaisada', () => {
    const g = parSintetico().g;
    const v = validarParLocal(g.slice(0, 200 * 400), 200, 400);
    expect(v.aceptar).toBe(false);
    expect(v.motivo).toBe('no_apaisada');
    expect(v.inliers).toBe(0);
  });

  it('rechaza una imagen uniforme por falta de puntos', () => {
    const v = validarParLocal(new Float32Array(560 * 280).fill(128), 560, 280);
    expect(v.aceptar).toBe(false);
    expect(v.motivo).toBe('pocos_puntos');
    expect(v.puntosClave).toBe(0);
  });

  it('rechaza ruido puro por falta de coincidencias o de traslación consistente', () => {
    const v = validarParLocal(ruido(560, 280), 560, 280);
    expect(v.aceptar).toBe(false);
    expect(['pocas_coincidencias', 'sin_traslacion_consistente']).toContain(v.motivo);
  });

  it('una postal que pasa la validación local cede en el filtro de metadatos', () => {
    const { g, w, h } = parSintetico();
    const meta: MetadatosTarjeta = { categorias: ['Category:Postcards'], ancho: w, alto: h };
    const d = decidirTarjetaEstereo(g, w, h, meta);
    expect(d.validacion.aceptar).toBe(true);
    expect(d.filtro).not.toBeNull();
    expect(d.filtro!.aceptar).toBe(true);
    expect(d.aceptar).toBe(true);
    expect(d.motivo).toBeNull();
  });

  it('un dorso no cede aunque la validación local pase', () => {
    const { g, w, h } = parSintetico();
    const meta: MetadatosTarjeta = { categorias: ['Category:Backs of stereo cards'], ancho: w, alto: h };
    const d = decidirTarjetaEstereo(g, w, h, meta);
    expect(d.validacion.aceptar).toBe(true);
    expect(d.filtro!.aceptar).toBe(false);
    expect(d.filtro!.motivo).toBe('dorso');
    expect(d.aceptar).toBe(false);
    expect(d.motivo).toBe('dorso');
  });

  it('sin metadatos decide solo la validación local', () => {
    const { g, w, h } = parSintetico();
    const d = decidirTarjetaEstereo(g, w, h, null);
    expect(d.filtro).toBeNull();
    expect(d.aceptar).toBe(true);
    const vertical = decidirTarjetaEstereo(g.slice(0, 200 * 400), 200, 400, null);
    expect(vertical.aceptar).toBe(false);
    expect(vertical.motivo).toBe('no_apaisada');
  });
});
