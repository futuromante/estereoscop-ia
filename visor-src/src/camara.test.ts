// camara.test.ts — Pruebas Vitest para camara.ts y anaglifo.ts
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  fovVerticalGrados,
  tanHAjustado,
  fovVerticalDesdeTanH,
  REGLAS_BLENDER,
  parametrosEstereo,
  disparidad,
  rangoProfundidad,
  frustumOjo,
  subFrustum,
  mosaicos,
  matrizProyeccion,
  Frustum,
  distanciaVistaInicial,
  distanciaMinimaOrbita,
  FACTOR_VISTA_INICIAL,
} from './camara';
import {
  DUBOIS_ROJO_CIAN,
  srgbALineal,
  linealASrgb,
  mezclarAnaglifo,
  aColumnas,
} from './anaglifo';

describe('camara.ts', () => {
  const TOL = 1e-6;

  it('fovVerticalGrados(85, 36, 1.4) ≈ 17.2028° y horizontal ≈ 23.9132°', () => {
    const fovV = fovVerticalGrados(85, 36, 1.4);
    expect(fovV).toBeCloseTo(17.2028, 3);

    const tanH = 18 / 85;
    const fovH = 2 * Math.atan(tanH) * (180 / Math.PI);
    expect(fovH).toBeCloseTo(23.9132, 3);
  });

  it('tanHAjustado conserva el FOV que limita y la disparidad máxima sigue en 0,024', () => {
    const tanH = 18 / 85;
    const aspectoBlender = 1.4; // 1400 × 1000
    expect(tanHAjustado(tanH, aspectoBlender, 1.4)).toBeCloseTo(tanH, 12);
    expect(tanHAjustado(tanH, aspectoBlender, 390 / 844)).toBeCloseTo(tanH, 12); // más angosta: se conserva tanH
    const aspectoAncha = 1938 / 1038;
    const tAncha = tanHAjustado(tanH, aspectoBlender, aspectoAncha);
    expect(tAncha).toBeGreaterThan(tanH);
    // FOV vertical igual al de Blender; el horizontal se abre
    expect(fovVerticalDesdeTanH(tAncha, aspectoAncha)).toBeCloseTo(fovVerticalDesdeTanH(tanH, aspectoBlender), 10);
    const baja = tanHAjustado(tanH, aspectoBlender, 1024 / 520);
    expect(fovVerticalDesdeTanH(baja, 1024 / 520)).toBeCloseTo(fovVerticalDesdeTanH(tanH, aspectoBlender), 10);
    const { base, convergencia } = parametrosEstereo(76.7763467362436, 97.54154532199384, tAncha, REGLAS_BLENDER);
    expect(disparidad(convergencia, base, convergencia, tAncha)).toBeCloseTo(0, 12);
    expect(disparidad(97.54154532199384, base, convergencia, tAncha)).toBeCloseTo(0.024, 6);
  });

  it('parametrosEstereo coincide con render de Blender (tolerancia 1e-6 relativa)', () => {
    const zCercano = 76.7763467362436;
    const zLejano = 97.54154532199384;
    const tanH = 18 / 85;

    const { base, convergencia, k } = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);

    expect(convergencia).toBeCloseTo(76.46924134929863, 12);
    expect(base).toBeCloseTo(3.597983833148605, 12);
    expect(k).toBeCloseTo(1 / (2 * tanH), 12);
  });

  it('disparidad(convergencia) = 0 y disparidad(zLejano) = 0.024', () => {
    const zCercano = 76.7763467362436;
    const zLejano = 97.54154532199384;
    const tanH = 18 / 85;

    const { base, convergencia } = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);

    expect(disparidad(convergencia, base, convergencia, tanH)).toBeCloseTo(0, 12);
    expect(disparidad(zLejano, base, convergencia, tanH)).toBeCloseTo(0.024, 6);
  });

  it('Proyección NDC: (x_ndc_der − x_ndc_izq)/2 = disparidad(z)', () => {
    const zCercano = 76.7763467362436;
    const zLejano = 97.54154532199384;
    const tanH = 18 / 85;
    const aspecto = 1.4;
    const cerca = 0.1;
    const lejos = 1000;

    const { base, convergencia } = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);

    // Probar varias profundidades
    for (const z of [convergencia, 85, 90, zLejano]) {
      const fIzq = frustumOjo(-1, base, convergencia, tanH, aspecto, cerca, lejos);
      const fDer = frustumOjo(1, base, convergencia, tanH, aspecto, cerca, lejos);

      const mIzq = new THREE.Matrix4().fromArray(matrizProyeccion(fIzq));
      const mDer = new THREE.Matrix4().fromArray(matrizProyeccion(fDer));

      // Punto del mundo en (0, 0, −z): visto desde el ojo izquierdo (en x = −b/2) queda en x = +b/2, y al revés.
      const puntoIzq = new THREE.Vector3(base / 2, 0, -z);
      const puntoDer = new THREE.Vector3(-base / 2, 0, -z);

      const ndcIzq = puntoIzq.clone().applyMatrix4(mIzq);
      const ndcDer = puntoDer.clone().applyMatrix4(mDer);

      // x_ndc está en [-1, 1], disparidad está en fracción del ancho [0, 1]
      // (x_ndc_der - x_ndc_izq) / 2 = disparidad
      const dCalc = (ndcDer.x - ndcIzq.x) / 2;
      const dEsp = disparidad(z, base, convergencia, tanH);

      expect(dCalc).toBeCloseTo(dEsp, 5);
    }
  });

  it('mosaicos(3508, 2480, 1024) cubre exacto el área y subFrustum de región completa = frustum original', () => {
    const anchoTotal = 3508;
    const altoTotal = 2480;
    const maxLado = 1024;

    const tiles = mosaicos(anchoTotal, altoTotal, maxLado);

    // Verificar cobertura exacta sin solapamiento
    let areaTotal = 0;
    for (const t of tiles) {
      expect(t.x + t.ancho).toBeLessThanOrEqual(anchoTotal);
      expect(t.y + t.alto).toBeLessThanOrEqual(altoTotal);
      areaTotal += t.ancho * t.alto;
    }
    expect(areaTotal).toBe(anchoTotal * altoTotal);

    // Verificar que no hay solapamiento
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        const a = tiles[i];
        const b = tiles[j];
        const solapan =
          a.x < b.x + b.ancho &&
          a.x + a.ancho > b.x &&
          a.y < b.y + b.alto &&
          a.y + a.alto > b.y;
        expect(solapan).toBe(false);
      }
    }

    // subFrustum de la región completa devuelve el frustum original
    const fOriginal: Frustum = {
      izquierda: -1,
      derecha: 1,
      arriba: 1,
      abajo: -1,
      cerca: 0.1,
      lejos: 100,
    };
    const fCompleto = subFrustum(fOriginal, anchoTotal, altoTotal, 0, 0, anchoTotal, altoTotal);
    expect(fCompleto.izquierda).toBeCloseTo(fOriginal.izquierda);
    expect(fCompleto.derecha).toBeCloseTo(fOriginal.derecha);
    expect(fCompleto.arriba).toBeCloseTo(fOriginal.arriba);
    expect(fCompleto.abajo).toBeCloseTo(fOriginal.abajo);
    expect(fCompleto.cerca).toBe(fOriginal.cerca);
    expect(fCompleto.lejos).toBe(fOriginal.lejos);

    // Dos mosaicos vecinos comparten el borde
    // Buscar dos tiles adyacentes horizontalmente
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        const a = tiles[i];
        const b = tiles[j];
        if (a.y === b.y && a.x + a.ancho === b.x) {
          // Vecinos horizontales: borde derecho de a = borde izquierdo de b
          const fA = subFrustum(fOriginal, anchoTotal, altoTotal, a.x, a.y, a.ancho, a.alto);
          const fB = subFrustum(fOriginal, anchoTotal, altoTotal, b.x, b.y, b.ancho, b.alto);
          expect(fA.derecha).toBeCloseTo(fB.izquierda, 10);
        }
        if (a.x === b.x && a.y + a.alto === b.y) {
          // Vecinos verticales: borde abajo de a = borde arriba de b
          const fA = subFrustum(fOriginal, anchoTotal, altoTotal, a.x, a.y, a.ancho, a.alto);
          const fB = subFrustum(fOriginal, anchoTotal, altoTotal, b.x, b.y, b.ancho, b.alto);
          expect(fA.abajo).toBeCloseTo(fB.arriba, 10);
        }
      }
    }
  });

  it('frustumOjo coincide con THREE.StereoCamera (tolerancia 1e-9)', () => {
    const zCercano = 76.7763467362436;
    const zLejano = 97.54154532199384;
    const tanH = 18 / 85;
    const aspecto = 1.4;
    const cerca = 0.1;
    const lejos = 1000;

    const { base, convergencia } = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);

    // Configurar THREE.StereoCamera igual que Blender
    const camera = new THREE.PerspectiveCamera();
    camera.aspect = aspecto;
    camera.near = cerca;
    camera.far = lejos;
    camera.fov = fovVerticalGrados(85, 36, aspecto);
    camera.updateProjectionMatrix();

    const stereo = new THREE.StereoCamera();
    stereo.aspect = 1; // aspect interno = 1 según especificación
    stereo.eyeSep = base;
    camera.focus = convergencia; // StereoCamera toma el foco de la cámara, no de sí misma

    stereo.update(camera);

    // Ojo izquierdo
    const fIzq = frustumOjo(-1, base, convergencia, tanH, aspecto, cerca, lejos);
    const mIzqCalc = matrizProyeccion(fIzq);
    const mIzqThree = stereo.cameraL.projectionMatrix.elements;

    for (let i = 0; i < 16; i++) {
      expect(mIzqCalc[i]).toBeCloseTo(mIzqThree[i], 9);
    }

    // Ojo derecho
    const fDer = frustumOjo(1, base, convergencia, tanH, aspecto, cerca, lejos);
    const mDerCalc = matrizProyeccion(fDer);
    const mDerThree = stereo.cameraR.projectionMatrix.elements;

    for (let i = 0; i < 16; i++) {
      expect(mDerCalc[i]).toBeCloseTo(mDerThree[i], 9);
    }
  });
});

describe('anaglifo.ts', () => {
  it('linealASrgb(srgbALineal(x)) ≈ x (inversión)', () => {
    for (const x of [0, 0.1, 0.2, 0.5, 0.8, 0.9, 1]) {
      const lin = srgbALineal(x);
      const srgb = linealASrgb(lin);
      expect(srgb).toBeCloseTo(x, 3);
    }
  });

  it('mezclarAnaglifo blanco/blanco con rojo-cian: R ≈ linealASrgb(min(1, suma fila 0 izq + suma fila 0 der))', () => {
    const ancho = 4;
    const alto = 4;
    const size = ancho * alto * 4;

    const izq = new Uint8ClampedArray(size);
    const der = new Uint8ClampedArray(size);
    const salida = new Uint8ClampedArray(size);

    // Llenar con blanco (255)
    izq.fill(255);
    der.fill(255);

    mezclarAnaglifo(izq, der, salida, DUBOIS_ROJO_CIAN);

    // Calcular suma de fila 0 (canal R) de ambas matrices
    const sumaFila0Izq = DUBOIS_ROJO_CIAN.izquierda[0].reduce((a, b) => a + b, 0);
    const sumaFila0Der = DUBOIS_ROJO_CIAN.derecha[0].reduce((a, b) => a + b, 0);
    const sumaTotal = sumaFila0Izq + sumaFila0Der;

    const esperado = linealASrgb(Math.min(1, sumaTotal));

    // Verificar que todos los píxeles tienen R ≈ esperado
    for (let i = 0; i < size; i += 4) {
      const rObtenido = salida[i] / 255;
      expect(rObtenido).toBeCloseTo(esperado, 3);
    }
  });

  it('aColumnas convierte matriz 3x3 por filas a column-major', () => {
    const m = [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ];
    const col = aColumnas(m);
    expect(col).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
  });
});
describe('casos límite', () => {
  it('objeto casi plano: la base queda acotada', () => {
    const tanH = 18 / 85;
    const plano = parametrosEstereo(100, 100.001, tanH, REGLAS_BLENDER);
    const normal = parametrosEstereo(100, 130, tanH, REGLAS_BLENDER);
    expect(plano.base).toBeLessThan(normal.base * 6);
    expect(disparidad(plano.convergencia * 1.05, plano.base, plano.convergencia, tanH)).toBeCloseTo(0.024, 6);
  });
});

describe('vista inicial más alejada', () => {
  it('la distancia inicial es 3 veces la de Blender (el objeto se ve a 1/3)', () => {
    expect(FACTOR_VISTA_INICIAL).toBe(3);
    expect(distanciaVistaInicial(10)).toBe(30);
  });

  it('el zoom puede llegar al encuadre de Blender y un poco más, no más cerca que el 75 %', () => {
    expect(distanciaMinimaOrbita(10)).toBe(7.5);
    expect(distanciaMinimaOrbita(10)).toBeLessThan(10);
  });
});

describe('zoom libre: superficie sobre el eje de mirada', () => {
  it('encuentra la superficie de una esfera de puntos y la ignora fuera del cilindro', async () => {
    const { distanciaSuperficie, distanciaMinimaLibre } = await import('./camara');
    const p: number[] = [];
    for (let i = 0; i < 2000; i++) { const u = Math.acos(2 * ((i + 0.5) / 2000) - 1), w = i * 2.399963; p.push(Math.sin(u) * Math.cos(w), Math.sin(u) * Math.sin(w), Math.cos(u)); }
    const s = distanciaSuperficie(new Float32Array(p), [0, 0, 0], [0, 0, 1], 0.1);
    expect(s).toBeGreaterThan(0.99); expect(s).toBeLessThanOrEqual(1.0001);
    expect(distanciaSuperficie(new Float32Array([5, 0, 0]), [0, 0, 0], [0, 0, 1], 0.1)).toBe(0);
    expect(distanciaMinimaLibre(10)).toBeCloseTo(0.1);
  });
});
