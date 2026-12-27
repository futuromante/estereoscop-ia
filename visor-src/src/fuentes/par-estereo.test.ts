import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { aGris, cortarTarjeta, separarAnaglifo, pareceAnaglifo } from './par-estereo';
import { validarParLocal, decidirTarjetaEstereo, UMBRAL_INLIERS_LOCAL } from './validacion-local';
import type { MetadatosTarjeta } from './filtro-metadatos';

function tarjeta(w = 400, h = 200, borde = 10, sep = 16, corrimiento = 3): Float32Array {
  const g = new Float32Array(w * h).fill(200);
  const ancho = (w - 2 * borde - sep) / 2;
  const escena = (x: number, y: number): number => 80 + 60 * Math.sin(x / 7) * Math.cos(y / 9) + (x * 13 % 17);
  for (let y = borde; y < h - borde; y++) for (let x = 0; x < ancho; x++) {
    g[y * w + borde + x] = escena(x, y);
    g[y * w + borde + ancho + sep + x] = escena(x + corrimiento, y);
  }
  return g;
}

// ── Corpus real ────────────────────────────────────────────────────────────────────────────────

/** Un caso del manifiesto del corpus (solo los campos que usan estas pruebas). */
interface CasoCorpus {
  id: string;
  archivo: string;
  etiqueta: string;
  categorias_commons?: string[];
}

// Rutas relativas a este archivo: el corpus vive en pruebas/corpus-estereo/ del repo.
const dirCorpus = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'pruebas', 'corpus-estereo');
const manifiesto: { casos: CasoCorpus[] } = JSON.parse(readFileSync(path.join(dirCorpus, 'manifiesto.json'), 'utf8'));
const casoPorId = new Map(manifiesto.casos.map((c) => [c.id, c]));

/** Decodifica una imagen del corpus a gris con sharp (RGBA crudo + aGris), igual que evaluar-corpus.mjs. */
async function imagenCorpus(archivo: string): Promise<{ g: Float32Array; w: number; h: number }> {
  const { data, info } = await sharp(path.join(dirCorpus, archivo)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { g: aGris(data, info.width, info.height), w: info.width, h: info.height };
}

/** Metadatos de un caso real del manifiesto: sus categorías de Commons y las dimensiones decodificadas. */
function metadatosDe(id: string, img: { w: number; h: number }): MetadatosTarjeta {
  const caso = casoPorId.get(id);
  if (!caso) throw new Error(`el caso ${id} no está en el manifiesto del corpus`);
  return { categorias: caso.categorias_commons ?? [], ancho: img.w, alto: img.h };
}

describe('fotos estéreo: corte de tarjetas y anaglifos', () => {
  it('encuentra la separación central de una tarjeta y da confianza alta', () => {
    const c = cortarTarjeta(tarjeta(), 400, 200);
    expect(Math.abs(c.separacion - 200)).toBeLessThan(12);
    expect(c.izq.w).toBe(c.der.w);
    expect(c.confianza).toBeGreaterThan(0.8);
    expect(c.izq.x + c.izq.w).toBeLessThanOrEqual(c.der.x);
  });
  it('separa un anaglifo en rojo (izquierda) y cian (derecha)', () => {
    const rgba = new Uint8ClampedArray([200, 10, 30, 255, 0, 100, 120, 255]);
    const { izq, der } = separarAnaglifo(rgba, 2, 1);
    expect([...izq.slice(0, 4)]).toEqual([200, 200, 200, 255]);
    expect([...der.slice(4, 8)]).toEqual([110, 110, 110, 255]);
  });
  it('reconoce un anaglifo y no confunde una foto sepia', () => {
    const n = 200 * 100, a = new Uint8ClampedArray(n * 4), s = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i % 200, v = 128 + 100 * Math.sin(x / 5), u = 128 + 100 * Math.sin((x + 4) / 5 + 1.3);
      a.set([v, u, u, 255], i * 4); s.set([v, v * 0.8, v * 0.6, 255], i * 4);
    }
    expect(pareceAnaglifo(a, 200, 100)).toBe(true);
    expect(pareceAnaglifo(s, 200, 100)).toBe(false);
  });
});

describe('fotos estéreo: validación local contra casos reales del corpus', () => {
  it('rechaza las postales Detroit de las referencias del diagnóstico', async () => {
    for (const archivo of ['referencias/ref-cincinnati.jpg', 'referencias/ref-philadelphia.jpg']) {
      const img = await imagenCorpus(archivo);
      const v = validarParLocal(img.g, img.w, img.h);
      expect(v.aceptar, `${archivo} no se rechazó (motivo: ${v.motivo ?? 'aceptada'}, inliers: ${v.inliers})`).toBe(false);
    }
  });

  it('rechaza dorsos reales del corpus (de tarjeta y de estuche)', async () => {
    for (const id of ['ce-049', 'ce-050', 'ce-090']) {
      const caso = casoPorId.get(id);
      if (!caso) throw new Error(`el caso ${id} no está en el manifiesto del corpus`);
      const img = await imagenCorpus(caso.archivo);
      const v = validarParLocal(img.g, img.w, img.h);
      expect(v.aceptar, `${id} no se rechazó (motivo: ${v.motivo ?? 'aceptado'}, inliers: ${v.inliers})`).toBe(false);
    }
  });

  it('acepta estéreos reales de las referencias y de baja correlación global del corpus', async () => {
    for (const archivo of ['referencias/ref-swan.jpg', 'referencias/ref-met-dp700228.jpg']) {
      const img = await imagenCorpus(archivo);
      const v = validarParLocal(img.g, img.w, img.h);
      expect(v.aceptar, `${archivo} no se aceptó (motivo: ${v.motivo ?? '—'}, inliers: ${v.inliers})`).toBe(true);
      expect(v.motivo).toBeNull();
      expect(v.inliers).toBeGreaterThanOrEqual(UMBRAL_INLIERS_LOCAL);
    }
    // Estéreos que la línea de base (correlación global) deja por debajo del umbral.
    for (const id of ['ce-022', 'ce-031', 'ce-035']) {
      const caso = casoPorId.get(id);
      if (!caso) throw new Error(`el caso ${id} no está en el manifiesto del corpus`);
      const img = await imagenCorpus(caso.archivo);
      const v = validarParLocal(img.g, img.w, img.h);
      expect(v.aceptar, `${id} no se aceptó (motivo: ${v.motivo ?? '—'}, inliers: ${v.inliers})`).toBe(true);
      expect(v.motivo).toBeNull();
      expect(v.inliers).toBeGreaterThanOrEqual(UMBRAL_INLIERS_LOCAL);
    }
  });

  it('decide casos reales combinando la validación local con el filtro de metadatos del manifiesto', async () => {
    // ce-001: tarjeta estereoscópica con categorías de la colección Dennis → pasa filtro y validación.
    const imgPositivo = await imagenCorpus(casoPorId.get('ce-001')!.archivo);
    const positivo = decidirTarjetaEstereo(imgPositivo.g, imgPositivo.w, imgPositivo.h, metadatosDe('ce-001', imgPositivo));
    expect(positivo.validacion.aceptar).toBe(true);
    expect(positivo.filtro?.aceptar).toBe(true);
    expect(positivo.aceptar).toBe(true);
    expect(positivo.motivo).toBeNull();

    // ce-049: dorso real con la categoría «Backs of stereo cards» → rechazado.
    const imgDorso = await imagenCorpus(casoPorId.get('ce-049')!.archivo);
    const dorso = decidirTarjetaEstereo(imgDorso.g, imgDorso.w, imgDorso.h, metadatosDe('ce-049', imgDorso));
    expect(dorso.aceptar).toBe(false);

    // ce-070: postal común (Wallach sin Dennis) → el filtro de metadatos la rechaza.
    const imgPostal = await imagenCorpus(casoPorId.get('ce-070')!.archivo);
    const postal = decidirTarjetaEstereo(imgPostal.g, imgPostal.w, imgPostal.h, metadatosDe('ce-070', imgPostal));
    expect(postal.aceptar).toBe(false);
  });
});
