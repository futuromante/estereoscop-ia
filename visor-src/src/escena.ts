// Escena three.js y canal de render por ojo: escena (lineal, HDR) → tono AgX + sRGB + fondo marfil + interfaz → salida.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { frustumOjo, matrizProyeccion, subFrustum, type Frustum } from './camara';
import { aColumnas } from './anaglifo';
import type { LuzVisor } from './catalogo';

export const FONDO = new THREE.Color(0xfbf7ec); // en sRGB (no se convierte)

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const SRGB = `
vec3 aSrgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
vec3 aLineal(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }`;

/** Pasada de salida: la escena con tono AgX y sRGB sobre el fondo marfil, y la interfaz encima (ya en sRGB). */
function materialSalida(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { tEscena: { value: null }, tHud: { value: null }, usarHud: { value: 0 }, fondo: { value: new THREE.Vector3(0.984, 0.969, 0.925) } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tEscena; uniform sampler2D tHud; uniform float usarHud; uniform vec3 fondo; varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      ${SRGB}
      void main(){
        vec4 e = texture2D(tEscena, vUv);
        vec3 c = e.a > 0.0 ? aSrgb(AgXToneMapping(e.rgb / max(e.a, 1e-4))) : fondo;
        c = mix(fondo, c, clamp(e.a, 0.0, 1.0));
        if (usarHud > 0.5) { vec4 h = texture2D(tHud, vUv); c = mix(c, h.rgb, h.a); }
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}
/** Anaglifo: matrices de Dubois aplicadas en RGB lineal, resultado en sRGB. */
function materialAnaglifo(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { tIzq: { value: null }, tDer: { value: null }, mIzq: { value: new THREE.Matrix3() }, mDer: { value: new THREE.Matrix3() } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tIzq; uniform sampler2D tDer; uniform mat3 mIzq; uniform mat3 mDer; varying vec2 vUv;
      ${SRGB}
      void main(){
        vec3 l = aLineal(texture2D(tIzq, vUv).rgb); vec3 r = aLineal(texture2D(tDer, vUv).rgb);
        gl_FragColor = vec4(aSrgb(mIzq * l + mDer * r), 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}
/** Copia sin conversión (los datos ya están en sRGB). */
function materialCopia(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: null } }, vertexShader: VERT,
    fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }',
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}

export interface Ojos { base: number; convergencia: number; tanH: number; aspecto: number; cerca: number; lejos: number }

type EjeTrio = 'x' | 'y' | 'z';
interface PartesTrio {
  varilla: THREE.Mesh;
  tramos: THREE.Mesh[];
  punta: THREE.Mesh;
  letra: THREE.Sprite;
  matVarilla: THREE.MeshBasicMaterial;
}

export class Visor3D {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camara = new THREE.PerspectiveCamera(20, 1.4, 0.1, 1000);
  modelo: THREE.Object3D | null = null;
  puntos = new Float32Array(0);
  muestra = new Float32Array(0);
  diagonal = 1;
  /** Trío cartesiano de consulta (nunca raycastable), oculto por defecto. */
  private trio: THREE.Group | null = null;
  private trioPartes = new Map<EjeTrio, PartesTrio>();
  private salida = new FullScreenQuad(materialSalida());
  private anaglifo = new FullScreenQuad(materialAnaglifo());
  private copia = new FullScreenQuad(materialCopia());
  private rts = new Map<string, THREE.WebGLRenderTarget>();
  private ojoCam = new THREE.PerspectiveCamera();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = false;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d0c0, 1.2));
    const clave = new THREE.DirectionalLight(0xffffff, 2.5); clave.name = 'clave'; this.scene.add(clave);
    const relleno = new THREE.DirectionalLight(0xffffff, 0.8); relleno.name = 'relleno'; this.scene.add(relleno);
  }

  /** Letra del trío: Sprite con CanvasTexture (sin dependencias de fuentes externas). */
  private crearLetraTrio(caracter: string): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = '#ffffff'; ctx.font = '600 52px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(caracter, 32, 34);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0x8E8B82, transparent: true, opacity: 0.9, depthWrite: false });
    return new THREE.Sprite(mat);
  }

  /** Crea una sola vez las piezas del trío. Ninguna es raycastable: solo se mira. */
  private crearTrio(): void {
    if (this.trio) this.liberarTrio();
    const trio = new THREE.Group(); trio.name = '__trio'; trio.visible = false;
    const geoVarilla = new THREE.CylinderGeometry(1, 1, 1, 8);
    const geoPunta = new THREE.ConeGeometry(1, 1, 10);
    const matInterior = new THREE.MeshBasicMaterial({ color: 0xB4B2AA, transparent: true, opacity: 0.22, depthWrite: false });
    for (const e of ['x', 'y', 'z'] as EjeTrio[]) {
      const matVarilla = new THREE.MeshBasicMaterial({ color: 0xB4B2AA, transparent: true, opacity: 0.55, depthWrite: false });
      const varilla = new THREE.Mesh(geoVarilla, e === 'z' ? matVarilla : matInterior);
      const punta = new THREE.Mesh(geoPunta, matVarilla);
      const letra = this.crearLetraTrio(e.toUpperCase());
      const tramos: THREE.Mesh[] = [];
      if (e !== 'z') for (let i = 0; i < 2; i++) tramos.push(new THREE.Mesh(geoVarilla, matVarilla));
      for (const pieza of [varilla, punta, letra, ...tramos]) {
        pieza.renderOrder = -0.5;
        pieza.frustumCulled = false;
        pieza.raycast = () => {};
        trio.add(pieza);
      }
      this.trioPartes.set(e, { varilla, tramos, punta, letra, matVarilla });
    }
    this.trio = trio; this.scene.add(trio);
  }

  /** Libera geometrías, materiales y texturas del trío si se llega a reemplazar. */
  private liberarTrio(): void {
    if (!this.trio) return;
    this.scene.remove(this.trio);
    const materiales = new Set<THREE.Material>();
    this.trio.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
      if (m.material) for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) materiales.add(mat);
    });
    for (const mat of materiales) {
      const mapa = (mat as THREE.SpriteMaterial).map;
      if (mapa) mapa.dispose();
      mat.dispose();
    }
    this.trioPartes.clear(); this.trio = null;
  }

  /** Recoloca y escala el trío a la caja del objeto mostrado; no altera su visibilidad. */
  private actualizarTrio(caja: THREE.Box3, diagonal: number): void {
    if (!this.trio) this.crearTrio();
    const trio = this.trio!;
    const centro = caja.getCenter(new THREE.Vector3()), size = caja.getSize(new THREE.Vector3());
    const hx = (size.x / 2) * 1.15, hy = (size.y / 2) * 1.15, hz = (size.z / 2) * 1.15;
    const grosor = Math.max(diagonal * 0.0035, 1e-6);
    const radioPunta = grosor * 2.7, largoPunta = grosor * 8;
    const letraTam = Math.max(diagonal * 0.12, largoPunta);
    trio.position.copy(centro);
    const colocar = (p: PartesTrio, mitad: number, eje: EjeTrio): void => {
      if (eje === 'x') {
        p.varilla.position.set(0, 0, 0); p.varilla.rotation.set(0, 0, -Math.PI / 2); p.varilla.scale.set(grosor, size.x, grosor);
        p.punta.position.set(hx, 0, 0); p.punta.rotation.set(0, 0, -Math.PI / 2);
        p.letra.position.set(hx + letraTam * 0.55, 0, 0);
      } else if (eje === 'y') {
        p.varilla.position.set(0, 0, 0); p.varilla.rotation.set(0, 0, 0); p.varilla.scale.set(grosor, size.y, grosor);
        p.punta.position.set(0, hy, 0); p.punta.rotation.set(0, 0, 0);
        p.letra.position.set(0, hy + letraTam * 0.55, 0);
      } else {
        // Z: varilla entera (sin tramo tenue), punta y letra hacia el frente (+Z).
        p.varilla.position.set(0, 0, 0); p.varilla.rotation.set(Math.PI / 2, 0, 0); p.varilla.scale.set(grosor, 2 * hz, grosor);
        p.punta.position.set(0, 0, hz); p.punta.rotation.set(Math.PI / 2, 0, 0);
        // Corrida hacia arriba de la pieza (como en el editor) para no tapar las letras de frente.
        p.letra.position.set(letraTam * 0.6, size.y / 2 + letraTam * 0.6, hz);
      }
      p.punta.scale.set(radioPunta, largoPunta, radioPunta);
      p.letra.scale.set(letraTam, letraTam, 1);
      if (eje !== 'z') {
        const largo = mitad * 0.15, medio = size[eje] / 2 + largo / 2;
        p.tramos.forEach((t, i) => {
          t.scale.set(grosor, largo, grosor);
          const signo = i === 0 ? 1 : -1;
          if (eje === 'x') { t.position.set(signo * medio, 0, 0); t.rotation.set(0, 0, -Math.PI / 2); }
          else { t.position.set(0, signo * medio, 0); t.rotation.set(0, 0, 0); }
        });
      }
    };
    colocar(this.trioPartes.get('x')!, size.x / 2, 'x');
    colocar(this.trioPartes.get('y')!, size.y / 2, 'y');
    colocar(this.trioPartes.get('z')!, size.z / 2, 'z');
  }

  /** Estado del trío (botón, tecla E y API de pruebas comparten esta acción). */
  get ejesVisibles(): boolean { return !!this.trio?.visible; }
  setEjes(valor: boolean): boolean {
    if (!this.trio) this.crearTrio();
    this.trio!.visible = valor;
    return this.trio!.visible;
  }

  private entornoEstudio: THREE.Texture | null = null;
  private luzBase = { hemisferio: 1.2, clave: 2.5, relleno: 0.8 };

  /** Luz de la pieza: por defecto la de siempre (hemisferio + clave + relleno); una pieza puede pedir entorno de estudio (metales). */
  aplicarLuz(l?: LuzVisor): void {
    const hemi = this.scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight | undefined;
    if (hemi) hemi.intensity = l?.hemisferio ?? this.luzBase.hemisferio;
    const clave = this.scene.getObjectByName('clave') as THREE.DirectionalLight | undefined; if (clave) clave.intensity = l?.clave ?? this.luzBase.clave;
    const relleno = this.scene.getObjectByName('relleno') as THREE.DirectionalLight | undefined; if (relleno) relleno.intensity = l?.relleno ?? this.luzBase.relleno;
    if (l?.entorno === 'estudio') {
      if (!this.entornoEstudio) {
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.entornoEstudio = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
      }
      this.scene.environment = this.entornoEstudio; this.scene.environmentIntensity = l.intensidad_entorno ?? 1;
    } else { this.scene.environment = null; this.scene.environmentIntensity = 1; }
  }

  async cargar(buf: ArrayBuffer, luz?: LuzVisor): Promise<void> {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(buf, '');
    this.ponerModelo(gltf.scene, luz);
  }

  /** Pone en escena un modelo ya parseado (catálogo propio o fuente ajena) y recalcula luces y muestras. */
  ponerModelo(modelo: THREE.Object3D, luz?: LuzVisor): void {
    this.aplicarLuz(luz);
    if (this.modelo) {
      // liberar geometría, materiales y texturas del modelo anterior (si no, la GPU acumula memoria en cada cambio)
      this.scene.remove(this.modelo);
      this.modelo.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose();
        for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as unknown as Record<string, unknown>[]) {
          for (const k of Object.keys(mat)) { const t = mat[k] as THREE.Texture | undefined; if (t && (t as THREE.Texture).isTexture) t.dispose(); }
          (mat as unknown as THREE.Material).dispose();
        }
      });
    }
    this.modelo = modelo; this.scene.add(this.modelo); this.modelo.updateMatrixWorld(true);
    if (luz?.metal) this.modelo.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshPhysicalMaterial[]) {
        mat.metalness = 1; mat.roughness *= luz.rugosidad_factor ?? 1; mat.color.multiplyScalar(luz.color_factor ?? 1); if (luz.color_tinte) mat.color.multiply(new THREE.Color().setRGB(...luz.color_tinte, THREE.LinearSRGBColorSpace));
        if (mat.isMeshPhysicalMaterial) { mat.ior = 1.5; mat.specularIntensity = 1; mat.specularColor.setRGB(1, 1, 1); mat.specularColorMap = null; mat.specularIntensityMap = null; }
        mat.needsUpdate = true;
      }
    });
    const pts: number[] = []; const v = new THREE.Vector3();
    this.modelo.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); }
    });
    this.puntos = new Float32Array(pts);
    // muestra liviana (≤ 40 000 puntos) para recalcular la profundidad mientras se gira; el valor exacto se toma al soltar
    const paso = Math.max(1, Math.ceil(this.puntos.length / 3 / 40000)); const mu: number[] = [];
    for (let i = 0; i < this.puntos.length; i += 3 * paso) mu.push(this.puntos[i], this.puntos[i + 1], this.puntos[i + 2]);
    this.muestra = new Float32Array(mu);
    const caja = new THREE.Box3().setFromObject(this.modelo);
    this.diagonal = caja.getSize(new THREE.Vector3()).length();
    this.actualizarTrio(caja, this.diagonal);
    // Luces en tamaños de objeto (Blender (x,y,z) → glTF (x,z,−y)), como en F0.
    this.scene.getObjectByName('clave')!.position.set(-0.9, 2.3, 1.1).multiplyScalar(this.diagonal);
    this.scene.getObjectByName('relleno')!.position.set(1.3, 0.7, 0.6).multiplyScalar(this.diagonal);
  }

  rt(nombre: string, w: number, h: number, hdr: boolean, muestras = 4): THREE.WebGLRenderTarget {
    let t = this.rts.get(nombre);
    const pedidas = hdr ? muestras : 0;
    if (!t || t.width !== w || t.height !== h || t.samples !== pedidas) {
      t?.dispose();
      t = new THREE.WebGLRenderTarget(w, h, hdr ? { type: THREE.HalfFloatType, samples: pedidas } : { type: THREE.UnsignedByteType });
      t.texture.colorSpace = THREE.NoColorSpace;
      this.rts.set(nombre, t);
    }
    return t;
  }

  /** Cámara de un ojo (−1, 0, 1) con frustum off-axis; opcionalmente solo un mosaico. */
  camaraOjo(ojo: -1 | 0 | 1, o: Ojos, mosaico?: { W: number; H: number; x: number; y: number; w: number; h: number }): THREE.PerspectiveCamera {
    const c = this.ojoCam; this.camara.updateMatrixWorld();
    c.position.copy(this.camara.position); c.quaternion.copy(this.camara.quaternion);
    // Capa 0: todo; capa 1: solo ojo izquierdo (y mono); capa 2: solo ojo derecho (fotos estéreo reales).
    c.layers.set(0); c.layers.enable(ojo === 1 ? 2 : 1);
    const der = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camara.quaternion);
    c.position.addScaledVector(der, (ojo * o.base) / 2); c.updateMatrixWorld(true);
    let f: Frustum = frustumOjo(ojo, o.base, o.convergencia, o.tanH, o.aspecto, o.cerca, o.lejos);
    if (mosaico) f = subFrustum(f, mosaico.W, mosaico.H, mosaico.x, mosaico.y, mosaico.w, mosaico.h);
    c.projectionMatrix.fromArray(matrizProyeccion(f)); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.near = o.cerca; c.far = o.lejos;
    return c;
  }

  /** Renderiza un ojo a un destino de 8 bits (sRGB) con la interfaz encima.
   *  muestras: MSAA del destino HDR intermedio (4 por defecto). El anaglifo puede pedir menos
   *  porque cada ojo va a resolución completa, a diferencia del par lateral (cada ojo a mitad de ancho). */
  renderOjo(cam: THREE.Camera, destino: THREE.WebGLRenderTarget | null, wpx: number, hpx: number, hud: THREE.Texture | null, vista?: [number, number, number, number], muestras = 4, rtNombre = 'escena'): void {
    const r = this.renderer;
    const esc = this.rt(rtNombre, wpx, hpx, true, muestras);
    r.setRenderTarget(esc); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam);
    const mat = this.salida.material as THREE.ShaderMaterial;
    mat.uniforms.tEscena.value = esc.texture; mat.uniforms.tHud.value = hud; mat.uniforms.usarHud.value = hud ? 1 : 0;
    r.setRenderTarget(destino);
    if (destino === null && vista) { r.setViewport(...vista); r.setScissor(...vista); r.setScissorTest(true); }
    this.salida.render(r);
    r.setScissorTest(false);
  }

  /** Mezcla dos ojos (texturas sRGB) en anaglifo, a pantalla o a un destino. */
  mezclar(izq: THREE.Texture, der: THREE.Texture, mi: number[][], md: number[][], destino: THREE.WebGLRenderTarget | null, vista?: [number, number, number, number]): void {
    const mat = this.anaglifo.material as THREE.ShaderMaterial;
    mat.uniforms.tIzq.value = izq; mat.uniforms.tDer.value = der;
    (mat.uniforms.mIzq.value as THREE.Matrix3).fromArray(aColumnas(mi)); (mat.uniforms.mDer.value as THREE.Matrix3).fromArray(aColumnas(md));
    const r = this.renderer; r.setRenderTarget(destino);
    if (destino === null && vista) { r.setViewport(...vista); r.setScissor(...vista); r.setScissorTest(true); }
    this.anaglifo.render(r); r.setScissorTest(false);
  }

  copiar(t: THREE.Texture, vista: [number, number, number, number]): void {
    (this.copia.material as THREE.ShaderMaterial).uniforms.t.value = t;
    const r = this.renderer; r.setRenderTarget(null); r.setViewport(...vista); r.setScissor(...vista); r.setScissorTest(true);
    this.copia.render(r); r.setScissorTest(false);
  }

  /** Lee un destino de 8 bits a RGBA con el origen arriba-izquierda. */
  leer(t: THREE.WebGLRenderTarget): Uint8ClampedArray {
    const w = t.width, h = t.height, buf = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(t, 0, 0, w, h, buf);
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return out;
  }
}
