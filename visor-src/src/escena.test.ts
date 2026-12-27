// escena.test.ts — Pruebas Vitest (entorno node) para la escena configurable de Visor3D:
// montaje genérico, caja envolvente, trío cartesiano por opciones, luces, cámara inicial y fondo.
// WebGLRenderer se reemplaza por un doble: en Node no hay WebGL. El documento es falso solo para
// el canvas 2D que usan los sprites de las letras del trío.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('three', async (importOriginal) => {
  const real = await importOriginal<typeof import('three')>();
  class WebGLRendererFalso {
    toneMapping = 0;
    autoClear = false;
    setClearColor(): void {}
    setRenderTarget(): void {}
    clear(): void {}
    render(): void {}
    setViewport(): void {}
    setScissor(): void {}
    setScissorTest(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    getPixelRatio(): number { return 1; }
    readRenderTargetPixels(): void {}
    getContext(): unknown { return null; }
    dispose(): void {}
    forceContextLoss(): void {}
  }
  return { ...real, WebGLRenderer: WebGLRendererFalso as unknown as typeof real.WebGLRenderer };
});

import { Visor3D, FONDO } from './escena';

/** Canvas falso: el doble de renderer no lo usa, pero la API lo exige. */
function canvasFalso(): HTMLCanvasElement {
  return { width: 320, height: 200 } as unknown as HTMLCanvasElement;
}

/** Documento mínimo: createElement('canvas') con contexto 2D para las letras del trío. */
function instalarDocumentoFalso(): void {
  const ctx2d = {
    clearRect(): void {},
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillText(): void {},
  };
  (globalThis as { document?: unknown }).document = {
    createElement(tag: string): unknown {
      return {
        tagName: tag, width: 0, height: 0, style: {},
        getContext(tipo: string): unknown { return tipo === '2d' ? ctx2d : null; },
      };
    },
  };
}

function quitarDocumentoFalso(): void {
  delete (globalThis as { document?: unknown }).document;
}

function malla(ancho: number, alto: number, profundo: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(ancho, alto, profundo), new THREE.MeshStandardMaterial());
}

function luzDe(scene: THREE.Scene, nombre: string): THREE.Light | undefined {
  return scene.getObjectByName(nombre) as THREE.Light | undefined;
}

function luzHemisferio(scene: THREE.Scene): THREE.HemisphereLight | undefined {
  return scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight | undefined;
}

beforeEach(() => { instalarDocumentoFalso(); });
afterEach(() => { quitarDocumentoFalso(); });

describe('Visor3D sin opciones: comportamiento histórico del visor', () => {
  it('montar una malla devuelve el encuadre y deja el trío creado pero oculto', () => {
    const v = new Visor3D(canvasFalso());
    const esperada = Math.sqrt(2 * 2 + 4 * 4 + 6 * 6);
    const e = v.montar(malla(2, 4, 6));
    expect(e.diagonal).toBeCloseTo(esperada, 10);
    expect(e.tamano.x).toBeCloseTo(2, 10);
    expect(e.tamano.y).toBeCloseTo(4, 10);
    expect(e.tamano.z).toBeCloseTo(6, 10);
    expect(e.centro.x).toBeCloseTo(0, 10);
    expect(e.caja.isEmpty()).toBe(false);
    expect(v.diagonal).toBeCloseTo(esperada, 10);
    expect(v.modelo).toBeTruthy();
    expect(v.ejesVisibles).toBe(false);
    const trio = v.scene.getObjectByName('__trio');
    expect(trio).toBeTruthy();
    expect(trio!.visible).toBe(false);
  });

  it('setEjes y ejesVisibles crean, muestran y ocultan el trío', () => {
    const v = new Visor3D(canvasFalso());
    v.montar(malla(1, 1, 1));
    expect(v.ejesVisibles).toBe(false);
    expect(v.setEjes(true)).toBe(true);
    expect(v.ejesVisibles).toBe(true);
    expect(v.setEjes(false)).toBe(false);
    expect(v.ejesVisibles).toBe(false);
  });

  it('las luces por omisión existen y el montaje las recoloca en tamaño del objeto', () => {
    const v = new Visor3D(canvasFalso());
    v.montar(malla(10, 10, 10));
    expect(luzHemisferio(v.scene)?.intensity).toBeCloseTo(1.2, 10);
    expect(luzDe(v.scene, 'clave')?.intensity).toBeCloseTo(2.5, 10);
    expect(luzDe(v.scene, 'relleno')?.intensity).toBeCloseTo(0.8, 10);
    const diag = Math.sqrt(300);
    const clave = luzDe(v.scene, 'clave') as THREE.DirectionalLight;
    expect(clave.position.x).toBeCloseTo(-0.9 * diag, 6);
    expect(clave.position.y).toBeCloseTo(2.3 * diag, 6);
    expect(clave.position.z).toBeCloseTo(1.1 * diag, 6);
  });

  it('montar dos veces libera la geometría del modelo anterior y lo saca de la escena', () => {
    const v = new Visor3D(canvasFalso());
    const primero = malla(1, 1, 1);
    const espia = vi.spyOn(primero.geometry, 'dispose');
    v.montar(primero);
    v.montar(malla(2, 2, 2));
    expect(espia).toHaveBeenCalled();
    expect(primero.parent).toBeNull();
    expect(v.modelo).not.toBe(primero);
  });

  it('sin opciones la cámara queda como siempre: fov 20, aspecto 1,4, cerca 0,1, lejos 1000, en el origen', () => {
    const v = new Visor3D(canvasFalso());
    expect(v.camara.fov).toBe(20);
    expect(v.camara.aspect).toBeCloseTo(1.4, 10);
    expect(v.camara.near).toBe(0.1);
    expect(v.camara.far).toBe(1000);
    expect(v.camara.position.length()).toBe(0);
  });
});

describe('trioCartesiano por opciones', () => {
  it('false: el portal no crea el trío al montar, pero setEjes(true) puede crearlo y mostrarlo', () => {
    const v = new Visor3D(canvasFalso(), { trioCartesiano: false });
    v.montar(malla(2, 4, 6));
    expect(v.scene.getObjectByName('__trio')).toBeUndefined();
    expect(v.ejesVisibles).toBe(false);
    expect(v.setEjes(true)).toBe(true);
    const trio = v.scene.getObjectByName('__trio');
    expect(trio).toBeTruthy();
    expect(trio!.visible).toBe(true);
    // recolocado con la última caja montada
    expect(trio!.position.length()).toBe(0); // caja centrada en el origen
    expect(v.setEjes(false)).toBe(false);
  });

  it('false: el trío se recoloca con la caja del objeto aunque el centro no sea el origen', () => {
    const v = new Visor3D(canvasFalso(), { trioCartesiano: false });
    const grupo = new THREE.Group();
    const pieza = malla(2, 2, 2);
    pieza.position.set(5, -3, 7);
    grupo.add(pieza);
    v.montar(grupo);
    v.setEjes(true);
    const trio = v.scene.getObjectByName('__trio')!;
    expect(trio.position.x).toBeCloseTo(5, 10);
    expect(trio.position.y).toBeCloseTo(-3, 10);
    expect(trio.position.z).toBeCloseTo(7, 10);
  });

  it('false: un trío creado con setEjes se recoloca también al montar el objeto siguiente', () => {
    const v = new Visor3D(canvasFalso(), { trioCartesiano: false });
    const grupoA = new THREE.Group();
    const piezaA = malla(1, 1, 1);
    piezaA.position.set(2, 0, 0);
    grupoA.add(piezaA);
    v.montar(grupoA);
    v.setEjes(true); // el trío se crea y queda en la caja de A
    const grupoB = new THREE.Group();
    const piezaB = malla(1, 1, 1);
    piezaB.position.set(-4, 1, -2);
    grupoB.add(piezaB);
    v.montar(grupoB);
    // el trío no queda en la caja anterior de A: se recoloca con la caja de B
    const trio = v.scene.getObjectByName('__trio')!;
    expect(trio.position.x).toBeCloseTo(-4, 10);
    expect(trio.position.y).toBeCloseTo(1, 10);
    expect(trio.position.z).toBeCloseTo(-2, 10);
    expect(v.ejesVisibles).toBe(true); // y conserva la visibilidad que le dio setEjes
  });

  it('true: el trío se crea al montar y arranca visible', () => {
    const v = new Visor3D(canvasFalso(), { trioCartesiano: true });
    v.montar(malla(1, 1, 1));
    const trio = v.scene.getObjectByName('__trio');
    expect(trio).toBeTruthy();
    expect(trio!.visible).toBe(true);
    expect(v.ejesVisibles).toBe(true);
  });

  it('sin la opción el trío se crea oculto al montar (como en el visor) y el portal lo pide en false', () => {
    const historico = new Visor3D(canvasFalso());
    historico.montar(malla(1, 1, 1));
    expect(historico.scene.getObjectByName('__trio')!.visible).toBe(false);
    const portal = new Visor3D(canvasFalso(), { trioCartesiano: false });
    portal.montar(malla(1, 1, 1));
    expect(portal.scene.getObjectByName('__trio')).toBeUndefined();
  });
});

describe('opciones de luces', () => {
  it('intensidades parciales del constructor y persistencia al montar', () => {
    const v = new Visor3D(canvasFalso(), { luces: { hemisferio: 0.5, clave: 1.5, relleno: 0.3 } });
    expect(luzHemisferio(v.scene)?.intensity).toBeCloseTo(0.5, 10);
    expect(luzDe(v.scene, 'clave')?.intensity).toBeCloseTo(1.5, 10);
    expect(luzDe(v.scene, 'relleno')?.intensity).toBeCloseTo(0.3, 10);
    // persisten al montar sin luz pedida
    v.montar(malla(1, 1, 1));
    expect(luzHemisferio(v.scene)?.intensity).toBeCloseTo(0.5, 10);
    // un montaje puede indicar otras (parciales: las faltas vuelven a la base del constructor)
    v.montar(malla(1, 1, 1), { luces: { clave: 4 } });
    expect(luzDe(v.scene, 'clave')?.intensity).toBeCloseTo(4, 10);
    expect(luzHemisferio(v.scene)?.intensity).toBeCloseTo(0.5, 10);
    v.montar(malla(1, 1, 1));
    expect(luzDe(v.scene, 'clave')?.intensity).toBeCloseTo(1.5, 10);
  });

  it('luces personalizadas: no se crean las de omisión y ponerModelo/montar siguen funcionando', () => {
    const extra = new THREE.DirectionalLight(0xffffff, 3);
    extra.name = 'mi-luz';
    const v = new Visor3D(canvasFalso(), { luces: { personalizadas: [extra] } });
    expect(v.scene.getObjectByName('mi-luz')).toBeTruthy();
    expect(v.scene.getObjectByName('clave')).toBeUndefined();
    expect(v.scene.getObjectByName('relleno')).toBeUndefined();
    expect(luzHemisferio(v.scene)).toBeUndefined();
    // montar y ponerModelo no exigen 'clave' ni 'relleno'
    const e = v.montar(malla(2, 2, 2));
    expect(e.diagonal).toBeGreaterThan(0);
    expect(() => v.ponerModelo(malla(1, 1, 1))).not.toThrow();
    expect(Number.isFinite(v.diagonal)).toBe(true);
  });

  it('un montaje puede reemplazar las luces personalizadas (las anteriores salen de la escena sin liberarse)', () => {
    const a = new THREE.DirectionalLight(0xffffff, 1); a.name = 'luz-a';
    const b = new THREE.PointLight(0xffffff, 1); b.name = 'luz-b';
    const v = new Visor3D(canvasFalso(), { luces: { personalizadas: [a] } });
    v.montar(malla(1, 1, 1), { luces: { personalizadas: [b] } });
    expect(v.scene.getObjectByName('luz-a')).toBeUndefined();
    expect(v.scene.getObjectByName('luz-b')).toBeTruthy();
    expect(a.parent).toBeNull(); // no se liberó: sigue disponible para quien la creó
  });

  it('montar con luces personalizadas retira las de omisión que el constructor había creado', () => {
    const v = new Visor3D(canvasFalso()); // sin opciones: crea hemisferio + clave + relleno
    expect(luzHemisferio(v.scene)).toBeTruthy();
    const personalizada = new THREE.DirectionalLight(0xffffff, 3); personalizada.name = 'mi-luz';
    v.montar(malla(2, 2, 2), { luces: { personalizadas: [personalizada] } });
    expect(v.scene.getObjectByName('mi-luz')).toBeTruthy();
    expect(luzHemisferio(v.scene)).toBeUndefined();
    expect(v.scene.getObjectByName('clave')).toBeUndefined();
    expect(v.scene.getObjectByName('relleno')).toBeUndefined();
    // la personalizada conserva su intensidad: el montaje no la toca
    expect(personalizada.intensity).toBe(3);
  });

  it('aplicarLuz y montar solo tocan las luces de omisión, no las del contenido (tipo o nombre)', () => {
    const v = new Visor3D(canvasFalso());
    // el contenido trae una luz de hemisferio y dos direccionales llamadas 'clave' y 'relleno'
    const grupo = new THREE.Group();
    grupo.add(malla(2, 2, 2)); // para que la caja y la diagonal sean las de la malla
    const hemiContenido = new THREE.HemisphereLight(0xffffff, 0x000000, 0.25);
    const claveContenido = new THREE.DirectionalLight(0xffffff, 5); claveContenido.name = 'clave';
    const rellenoContenido = new THREE.DirectionalLight(0xffffff, 5); rellenoContenido.name = 'relleno';
    claveContenido.position.set(1, 1, 1);
    grupo.add(hemiContenido, claveContenido, rellenoContenido);
    const diag = Math.sqrt(2 * 2 + 2 * 2 + 2 * 2);
    v.montar(grupo, { luces: { clave: 9, hemisferio: 9 } });
    // las luces del contenido quedan intactas (intensidad y posición)
    expect(hemiContenido.intensity).toBe(0.25);
    expect(claveContenido.intensity).toBe(5);
    expect(rellenoContenido.intensity).toBe(5);
    expect(claveContenido.position.x).toBeCloseTo(1, 10);
    // las de omisión sí reciben las intensidades y la clave se recoloca con la diagonal
    expect(luzHemisferio(v.scene)?.intensity).toBe(9);
    expect(luzDe(v.scene, 'clave')?.intensity).toBe(9);
    expect(luzDe(v.scene, 'clave')!.position.y).toBeCloseTo(2.3 * diag, 6);
    // y con luces personalizadas: las del contenido tampoco se tocan
    const v2 = new Visor3D(canvasFalso(), { luces: { personalizadas: [new THREE.DirectionalLight(0xffffff, 1)] } });
    v2.montar(grupo);
    expect(hemiContenido.intensity).toBe(0.25);
    expect(claveContenido.intensity).toBe(5);
  });
});

describe('opciones de cámara', () => {
  it('camaraInicial completa: posición, objetivo, arriba, fov y planos de recorte', () => {
    const v = new Visor3D(canvasFalso(), {
      camaraInicial: { posicion: [3, 4, 5], objetivo: [0, 0, 0], arriba: [0, 0, 1], fov: 30, cerca: 0.2, lejos: 500 },
    });
    expect(v.camara.position.x).toBeCloseTo(3, 10);
    expect(v.camara.position.y).toBeCloseTo(4, 10);
    expect(v.camara.position.z).toBeCloseTo(5, 10);
    expect(v.camara.up.x).toBeCloseTo(0, 10);
    expect(v.camara.up.y).toBeCloseTo(0, 10);
    expect(v.camara.up.z).toBeCloseTo(1, 10);
    expect(v.camara.fov).toBe(30);
    expect(v.camara.near).toBe(0.2);
    expect(v.camara.far).toBe(500);
    const adelante = new THREE.Vector3();
    v.camara.getWorldDirection(adelante);
    const esperado = new THREE.Vector3(-3, -4, -5).normalize();
    expect(adelante.x).toBeCloseTo(esperado.x, 6);
    expect(adelante.y).toBeCloseTo(esperado.y, 6);
    expect(adelante.z).toBeCloseTo(esperado.z, 6);
  });

  it('camaraInicial con dirección (sin objetivo) mira desde la posición hacia posición+dirección', () => {
    const v = new Visor3D(canvasFalso(), {
      camaraInicial: { posicion: [0, 0, 10], direccion: [0, 0, -1] },
    });
    const adelante = new THREE.Vector3();
    v.camara.getWorldDirection(adelante);
    expect(adelante.z).toBeCloseTo(-1, 6);
    expect(v.camara.fov).toBe(20); // lo no pedido conserva el valor por omisión
  });

  it('caja envolvente sin camaraInicial de mirada: encuadra la caja mirando al centro', () => {
    const caja = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    const v = new Visor3D(canvasFalso(), { caja });
    const centro = caja.getCenter(new THREE.Vector3());
    const diagonal = caja.getSize(new THREE.Vector3()).length();
    const tanMitad = Math.tan(THREE.MathUtils.degToRad(20) / 2);
    const dist = (diagonal / 2) / tanMitad;
    expect(v.camara.position.distanceTo(centro)).toBeCloseTo(dist, 6);
    const adelante = new THREE.Vector3();
    v.camara.getWorldDirection(adelante);
    expect(adelante.z).toBeCloseTo(-1, 6); // mira hacia −Z, hacia la caja
  });

  it('el fov de camaraInicial rige para el encuadre automático (no queda el fov anterior)', () => {
    const caja = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    const centro = caja.getCenter(new THREE.Vector3());
    const diagonal = caja.getSize(new THREE.Vector3()).length();
    // constructor: con fov 5 la distancia se calcula con 5°, no con el fov anterior (20°)
    const v = new Visor3D(canvasFalso(), { caja, camaraInicial: { fov: 5 } });
    const dist5 = (diagonal / 2) / Math.tan(THREE.MathUtils.degToRad(5) / 2);
    expect(v.camara.position.distanceTo(centro)).toBeCloseTo(dist5, 6);
    expect(v.camara.fov).toBe(5);
    // montar: ídem, la distancia a la caja respeta el fov pedido
    const v2 = new Visor3D(canvasFalso());
    const e = v2.montar(malla(2, 4, 6), { camaraInicial: { fov: 10 }, caja: caja.clone() });
    const dist10 = (e.diagonal / 2) / Math.tan(THREE.MathUtils.degToRad(10) / 2);
    expect(v2.camara.position.distanceTo(e.centro)).toBeCloseTo(dist10, 6);
    expect(v2.camara.fov).toBe(10);
  });

  it('caja vacía o degenerada: sin NaN ni Infinity', () => {
    const v = new Visor3D(canvasFalso(), { caja: new THREE.Box3(), camaraInicial: { fov: 30 } });
    expect(Number.isFinite(v.camara.fov)).toBe(true);
    expect(Number.isFinite(v.camara.position.x)).toBe(true);
    expect(Number.isFinite(v.camara.position.y)).toBe(true);
    expect(Number.isFinite(v.camara.position.z)).toBe(true);
    expect(v.camara.fov).toBe(30);
  });

  it('montar acepta camaraInicial', () => {
    const v = new Visor3D(canvasFalso());
    v.montar(malla(2, 2, 2), { camaraInicial: { posicion: [1, 2, 3], objetivo: [0, 0, 0], fov: 45 } });
    expect(v.camara.position.x).toBeCloseTo(1, 10);
    expect(v.camara.position.y).toBeCloseTo(2, 10);
    expect(v.camara.position.z).toBeCloseTo(3, 10);
    expect(v.camara.fov).toBe(45);
  });
});

describe('fondo', () => {
  function uniformeFondo(v: Visor3D): THREE.Vector3 {
    // salida es privado en el fuente (el portal lo accede tras borrar los tipos): cast para la prueba.
    const mat = (v as unknown as { salida: { material: THREE.Material } }).salida.material as THREE.ShaderMaterial;
    return mat.uniforms.fondo.value as THREE.Vector3;
  }

  it('fondo por número: no muta FONDO ni afecta a otra instancia', () => {
    const a = new Visor3D(canvasFalso(), { fondo: 0xff0000 });
    expect(uniformeFondo(a).x).toBeCloseTo(1, 6);
    expect(uniformeFondo(a).y).toBeCloseTo(0, 6);
    expect(uniformeFondo(a).z).toBeCloseTo(0, 6);
    expect(FONDO.getHex()).toBe(0xfbf7ec); // la constante global queda intacta
    const b = new Visor3D(canvasFalso());
    expect(uniformeFondo(b).x).toBeCloseTo(0.984, 2);
    expect(uniformeFondo(b).y).toBeCloseTo(0.969, 2);
    expect(uniformeFondo(b).z).toBeCloseTo(0.925, 2);
  });

  it('fondo por cadena hex y por THREE.Color (en sRGB de presentación)', () => {
    const a = new Visor3D(canvasFalso(), { fondo: '#00ff80' });
    expect(uniformeFondo(a).y).toBeCloseTo(1, 6);
    expect(uniformeFondo(a).z).toBeCloseTo(128 / 255, 6);
    const b = new Visor3D(canvasFalso(), { fondo: new THREE.Color(0x0000ff) });
    expect(uniformeFondo(b).z).toBeCloseTo(1, 6);
    // ida y vuelta con el marfil por omisión: la constante FONDO (lineal) da el uniforme histórico
    const c = new Visor3D(canvasFalso(), { fondo: FONDO.clone() });
    expect(uniformeFondo(c).x).toBeCloseTo(0.9843, 3);
    expect(uniformeFondo(c).y).toBeCloseTo(0.9686, 3);
    expect(uniformeFondo(c).z).toBeCloseTo(0.9255, 3);
  });
});

describe('montaje genérico: cualquier Object3D y casos límite', () => {
  it('acepta líneas y puntos (no solo mallas), con caja y diagonal genéricas', () => {
    const v = new Visor3D(canvasFalso());
    const geoLinea = new THREE.BufferGeometry();
    geoLinea.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 2, 0, 0]), 3));
    const geoPunto = new THREE.BufferGeometry();
    geoPunto.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 3, 4]), 3));
    const grupo = new THREE.Group();
    grupo.add(new THREE.LineSegments(geoLinea, new THREE.LineBasicMaterial()));
    grupo.add(new THREE.Points(geoPunto, new THREE.PointsMaterial()));
    const e = v.montar(grupo);
    expect(e.caja.min.toArray()).toEqual([0, 0, 0]);
    expect(e.caja.max.toArray()).toEqual([2, 3, 4]);
    expect(e.diagonal).toBeCloseTo(Math.sqrt(4 + 9 + 16), 10);
    expect(Number.isFinite(e.centro.x + e.centro.y + e.centro.z)).toBe(true);
  });

  it('objeto vacío: caja vacía, tamaño cero y diagonal 0, sin NaN ni Infinity', () => {
    const v = new Visor3D(canvasFalso());
    const e = v.montar(new THREE.Group());
    expect(e.caja.isEmpty()).toBe(true);
    expect(e.tamano.length()).toBe(0);
    expect(e.centro.length()).toBe(0);
    expect(e.diagonal).toBe(0);
    expect(Number.isFinite(e.diagonal)).toBe(true);
    expect(Number.isFinite(v.diagonal)).toBe(true);
    // y luego puede montar un objeto real sin heredar la caja vacía
    const e2 = v.montar(malla(3, 3, 3));
    expect(e2.diagonal).toBeCloseTo(Math.sqrt(27), 10);
  });

  it('geometría con NaN: la caja se descarta y no hay NaN ni Infinity', () => {
    const v = new Visor3D(canvasFalso());
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([NaN, 0, 0, 1, 0, 0]), 3));
    const e = v.montar(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
    expect(Number.isFinite(e.diagonal)).toBe(true);
    expect(Number.isFinite(e.centro.x + e.centro.y + e.centro.z)).toBe(true);
    const trio = v.scene.getObjectByName('__trio');
    expect(Number.isFinite(trio!.position.x + trio!.position.y + trio!.position.z)).toBe(true);
  });

  it('caja envolvente dada por quien monta: se usa en lugar de la calculada', () => {
    const v = new Visor3D(canvasFalso());
    const caja = new THREE.Box3(new THREE.Vector3(-5, -5, -5), new THREE.Vector3(5, 5, 5));
    const e = v.montar(malla(1, 1, 1), { caja });
    expect(e.caja).toBe(caja);
    expect(e.diagonal).toBeCloseTo(Math.sqrt(300), 10);
    v.setEjes(true);
    const trio = v.scene.getObjectByName('__trio')!;
    expect(trio.position.length()).toBeCloseTo(0, 10); // centro de la caja dada
  });

  it('liberar: false conserva el objeto anterior en memoria (lo saca de la escena sin liberarlo)', () => {
    const v = new Visor3D(canvasFalso());
    const primero = malla(1, 1, 1);
    const segundo = malla(2, 2, 2);
    const espiaPrimero = vi.spyOn(primero.geometry, 'dispose');
    const espiaSegundo = vi.spyOn(segundo.geometry, 'dispose');
    v.montar(primero);
    v.montar(segundo, { liberar: false });
    expect(espiaPrimero).not.toHaveBeenCalled();
    expect(primero.parent).toBeNull(); // fuera de la escena, pero sin liberar
    // y el montaje siguiente (por omisión liberar: true) sí libera al anterior
    v.montar(malla(3, 3, 3));
    expect(espiaSegundo).toHaveBeenCalled();
    expect(espiaPrimero).not.toHaveBeenCalled(); // el anterior sigue en memoria
  });

  it('liberar también libera las geometrías, materiales y texturas de líneas y puntos', () => {
    const v = new Visor3D(canvasFalso());
    const geoLinea = new THREE.BufferGeometry();
    geoLinea.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 2, 0, 0]), 3));
    const geoPunto = new THREE.BufferGeometry();
    geoPunto.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 3, 4]), 3));
    const grupo = new THREE.Group();
    const matLinea = new THREE.LineBasicMaterial();
    const matPunto = new THREE.PointsMaterial();
    grupo.add(new THREE.LineSegments(geoLinea, matLinea));
    grupo.add(new THREE.Points(geoPunto, matPunto));
    const espiaGeoLinea = vi.spyOn(geoLinea, 'dispose');
    const espiaGeoPunto = vi.spyOn(geoPunto, 'dispose');
    const espiaMatLinea = vi.spyOn(matLinea, 'dispose');
    const espiaMatPunto = vi.spyOn(matPunto, 'dispose');
    v.montar(grupo);
    v.montar(malla(1, 1, 1));
    expect(espiaGeoLinea).toHaveBeenCalled();
    expect(espiaGeoPunto).toHaveBeenCalled();
    expect(espiaMatLinea).toHaveBeenCalled();
    expect(espiaMatPunto).toHaveBeenCalled();
    expect(grupo.parent).toBeNull();
  });

  it('montar informa el encuadre completo', () => {
    const v = new Visor3D(canvasFalso());
    const grupo = new THREE.Group();
    const pieza = malla(1, 1, 1);
    pieza.position.set(2, 0, 0);
    grupo.add(pieza);
    const e = v.montar(grupo);
    expect(e.centro.x).toBeCloseTo(2, 10);
    expect(e.tamano.x).toBeCloseTo(1, 10);
    expect(e.caja.min.x).toBeCloseTo(1.5, 10);
    expect(e.caja.max.x).toBeCloseTo(2.5, 10);
  });
});
