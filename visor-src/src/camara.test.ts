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
  camaraDesdePuntos,
  RELIEVE_MIN,
  RELIEVE_MAX,
  VENTANA_MIN,
  VENTANA_MAX,
  FRACCION_SOBRESALIR_MAX,
  limitarAjustesObjeto,
  factoresAjusteEstereo,
  type AjustesObjeto3D,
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

describe('ajustes de objetos 3D (fase C): ventana y relieve', () => {
  const tanH = 18 / 85;
  const k = 1 / (2 * tanH);

  it('constantes de la fase C: topes cómodos de relieve y ventana', () => {
    expect(RELIEVE_MIN).toBe(0);
    expect(RELIEVE_MAX).toBe(1.5); // 1,5× el relieve base = 3,6 % de disparidad máxima
    expect(VENTANA_MIN).toBe(0);
    expect(VENTANA_MAX).toBe(1);
    expect(FRACCION_SOBRESALIR_MAX).toBe(0.7); // 70 % de la profundidad del objeto delante de la ventana
  });

  it('limitarAjustesObjeto acota ventana a [0, 1] y relieve a [0, 1,5], con 0 y 1 si falta o no es finito', () => {
    expect(limitarAjustesObjeto({})).toEqual({ ventana: 0, relieve: 1, salida: 0 });
    expect(limitarAjustesObjeto(undefined as unknown as Partial<AjustesObjeto3D>)).toEqual({ ventana: 0, relieve: 1, salida: 0 });
    expect(limitarAjustesObjeto({ ventana: Number.NaN, relieve: Number.NaN, salida: Number.NaN })).toEqual({ ventana: 0, relieve: 1, salida: 0 });
    expect(limitarAjustesObjeto({ ventana: Number.POSITIVE_INFINITY, relieve: Number.NEGATIVE_INFINITY, salida: Number.POSITIVE_INFINITY })).toEqual({ ventana: 0, relieve: 1, salida: 0 });
    // topes por debajo y por encima
    expect(limitarAjustesObjeto({ ventana: -3, relieve: -1, salida: -1 })).toEqual({ ventana: 0, relieve: 0, salida: 0 });
    expect(limitarAjustesObjeto({ ventana: 5, relieve: 9, salida: 5 })).toEqual({ ventana: 1, relieve: 1.5, salida: 1 });
    // dentro del rango vuelve idéntico, bordes incluidos (comparación bit a bit)
    const dentro = limitarAjustesObjeto({ ventana: 0.3, relieve: 1.2, salida: 0 });
    expect(dentro.ventana).toBe(0.3);
    expect(dentro.relieve).toBe(1.2);
    expect(limitarAjustesObjeto({ ventana: 0, relieve: 0, salida: 0 })).toEqual({ ventana: 0, relieve: 0, salida: 0 });
    expect(limitarAjustesObjeto({ ventana: 1, relieve: 1.5, salida: 1 })).toEqual({ ventana: 1, relieve: 1.5, salida: 1 });
  });

  /** Nube de puntos determinista con la forma y la escala del asteroide 101955 Bennu:
   *  «pestrillo» (spinning top) de radio medio ≈ 250 m, con cresta ecuatorial y hendidura en
   *  latitudes medias. Misma nube en cada corrida (LCG de enteros de 32 bits, semilla fija). */
  function nubeBennu(cantidad = 4000): Float32Array {
    const puntos = new Float32Array(cantidad * 3);
    let semilla = 101955; // el número del asteroide como semilla
    const azar = (): number => {
      semilla = (Math.imul(semilla, 1664525) + 1013904223) >>> 0;
      return semilla / 4294967296;
    };
    for (let i = 0; i < cantidad; i++) {
      const cosLat = azar() * 2 - 1;
      const lon = azar() * Math.PI * 2;
      const rxy = Math.sqrt(1 - cosLat * cosLat);
      const lat = Math.abs(cosLat);
      const radio = 250 * (1 + 0.14 * (1 - lat) - 0.1 * Math.exp(-((lat - 0.45) ** 2) / (2 * 0.12 * 0.12)) + 0.06 * (azar() - 0.5));
      puntos[i * 3] = radio * rxy * Math.cos(lon);
      puntos[i * 3 + 1] = radio * cosLat * 0.86;
      puntos[i * 3 + 2] = radio * rxy * Math.sin(lon);
    }
    return puntos;
  }

  interface Caso { nombre: string; zCercano: number; zLejano: number; convergenciaAuto: number; baseAuto: number }

  /** Casos de prueba: Bennu con la cámara que calcularía el visor al cargarlo desde su fuente,
   *  una esfera genérica, los valores del render de Blender del catálogo (Chandra) y objetos
   *  casi planos (sin profundidad, donde la base queda acotada). */
  function casos(): Caso[] {
    const deParametros = (nombre: string, zCercano: number, zLejano: number): Caso => {
      const { base, convergencia } = parametrosEstereo(zCercano, zLejano, tanH, REGLAS_BLENDER);
      return { nombre, zCercano, zLejano, convergenciaAuto: convergencia, baseAuto: base };
    };
    const bennu = camaraDesdePuntos(nubeBennu()).camara;
    const esfera: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const u = Math.acos(2 * ((i + 0.5) / 3000) - 1), w = i * 2.399963;
      esfera.push(Math.sin(u) * Math.cos(w), Math.sin(u) * Math.sin(w), Math.cos(u));
    }
    const rangoEsfera = rangoProfundidad(new Float32Array(esfera), [0, 0, 4], [0, 0, -1], 0.5);
    return [
      deParametros('Bennu (cámara calculada en el visor)', bennu.z_cercano, bennu.z_lejano),
      deParametros('esfera genérica', rangoEsfera.zCercano, rangoEsfera.zLejano),
      deParametros('render de Blender del catálogo (Chandra)', 76.7763467362436, 97.54154532199384),
      deParametros('chapa casi plana', 100, 100.5),
      deParametros('sin profundidad (plano)', 10, 10),
    ];
  }

  it('con ventana 0 y relieve 1 devuelve exactamente { separacion: 1, convergencia: 1 } (idéntico al actual)', () => {
    for (const caso of casos()) {
      const f = factoresAjusteEstereo(caso.zCercano, caso.zLejano, caso.convergenciaAuto, { ventana: 0, relieve: 1, salida: 0 });
      expect(f.separacion).toBe(1);
      expect(f.convergencia).toBe(1);
      expect(f).toEqual({ separacion: 1, convergencia: 1 });
    }
  });

  it('invarianza del relieve total: mover la ventana de 0 a 1 no cambia base ni relieve (Bennu y genéricos)', () => {
    for (const caso of casos()) {
      for (const relieve of [1, 1.35, 1.5]) {
        const f0 = factoresAjusteEstereo(caso.zCercano, caso.zLejano, caso.convergenciaAuto, { ventana: 0, relieve, salida: 0 });
        const base0 = caso.baseAuto * f0.separacion; // base = baseAuto · separación, sin dependencia de la ventana
        const C0 = caso.convergenciaAuto * f0.convergencia;
        const relief0 = disparidad(caso.zLejano, base0, C0, tanH) - disparidad(caso.zCercano, base0, C0, tanH);
        // el relieve total es exactamente el analítico (sin término en C): base·k·(1/zCercano − 1/zLejano)
        expect(relief0).toBeCloseTo(base0 * k * (1 / caso.zCercano - 1 / caso.zLejano), 12);
        for (const ventana of [0.05, 0.2, 0.5, 0.75, 0.9, 1]) {
          const f = factoresAjusteEstereo(caso.zCercano, caso.zLejano, caso.convergenciaAuto, { ventana, relieve, salida: 0 });
          // la separación (y con ella la base) no cambia al mover la ventana
          expect(f.separacion).toBe(f0.separacion);
          expect(caso.baseAuto * f.separacion).toBe(base0);
          const C = caso.convergenciaAuto * f.convergencia;
          const relief = disparidad(caso.zLejano, base0, C, tanH) - disparidad(caso.zCercano, base0, C, tanH);
          // el relieve total permanece invariante (el «1/C» de d(z) se cancela en la resta)
          expect(relief).toBeCloseTo(relief0, 12);
        }
      }
    }
  });

  it('la separación no depende de la ventana; la convergencia crece de 1 a zMaxVentana/convergenciaAuto, lineal en 1/C', () => {
    const caso = casos()[2]; // render de Blender del catálogo
    const zMaxVentana = Math.max(caso.convergenciaAuto, caso.zCercano + FRACCION_SOBRESALIR_MAX * Math.max(0, caso.zLejano - caso.zCercano));
    expect(zMaxVentana).toBeGreaterThan(caso.convergenciaAuto);
    let anterior = 1;
    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const f = factoresAjusteEstereo(caso.zCercano, caso.zLejano, caso.convergenciaAuto, { ventana: t, relieve: 1.25, salida: 0 });
      expect(f.separacion).toBe(1.25); // la separación es el relieve acotado, sin importar la ventana
      expect(f.convergencia).toBeGreaterThanOrEqual(1);
      expect(f.convergencia).toBeGreaterThanOrEqual(anterior);
      // el plano C se ubica interpolando linealmente en 1/C (corrimiento de disparidad lineal)
      const invC = (1 - t) * (1 / caso.convergenciaAuto) + t * (1 / zMaxVentana);
      expect(f.convergencia).toBeCloseTo(1 / invC / caso.convergenciaAuto, 12);
      anterior = f.convergencia;
    }
    // con ventana 1 el plano llega a zMaxVentana: la disparidad de lo más cercano queda negativa
    const f1 = factoresAjusteEstereo(caso.zCercano, caso.zLejano, caso.convergenciaAuto, { ventana: 1, relieve: 1, salida: 0 });
    expect(1 / (caso.convergenciaAuto * f1.convergencia)).toBeCloseTo(1 / zMaxVentana, 12);
    const base = caso.baseAuto * f1.separacion;
    const C1 = caso.convergenciaAuto * f1.convergencia;
    expect(disparidad(caso.zCercano, base, C1, tanH)).toBeLessThan(0); // sobresale delante de la ventana
    expect(disparidad(caso.zLejano, base, C1, tanH)).toBeGreaterThan(0); // y lo más lejano sigue detrás
  });

  it('caso degenerado sin profundidad hacia atrás: la ventana queda acotada por zCercano y el relieve sigue invariante', () => {
    // zCercano 10, zLejano 5 (fuera de lo común, solo robustez): zMaxVentana = max(convergenciaAuto, 10)
    const f = factoresAjusteEstereo(10, 5, 9.96, { ventana: 1, relieve: 1, salida: 0 });
    expect(f.convergencia).toBeCloseTo(10 / 9.96, 12); // zMaxVentana = max(9,96, 10 + 0,7·0) = 10
    const g = factoresAjusteEstereo(10, 5, 9.96, { ventana: 0, relieve: 1, salida: 0 });
    expect(g).toEqual({ separacion: 1, convergencia: 1 });
  });
});
