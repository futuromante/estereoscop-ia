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

/** Intensidades parciales de las luces por omisión (hemisferio + clave + relleno) y/o luces personalizadas.
 *  Las intensidades faltantes conservan el valor del visor (1,2 / 2,5 / 0,8). Si se dan luces personalizadas,
 *  no se crean las de omisión (y si el constructor las había creado, se retiran de la escena): ponerModelo
 *  y montar siguen funcionando (no exigen que existan 'clave' ni 'relleno') y solo tocan las luces por
 *  omisión, nunca las personalizadas ni las luces que traiga el contenido. */
export interface OpcionesLuces {
  hemisferio?: number;
  clave?: number;
  relleno?: number;
  personalizadas?: THREE.Light[];
}

/** Cámara inicial: posición, y objetivo o dirección de mirada, orientación (arriba), fov y planos de recorte.
 *  Lo que falta conserva el valor por omisión (posición (0,0,0), fov 20, aspecto 1,4, cerca 0,1, lejos 1000). */
export interface CamaraInicial {
  posicion?: ArrayLike<number>;
  /** Punto al que mira la cámara (prioritario sobre direccion). */
  objetivo?: ArrayLike<number>;
  /** Dirección de mirada; sin posicion se mira desde el origen hacia posicion+direccion. */
  direccion?: ArrayLike<number>;
  /** Vector arriba de la cámara. */
  arriba?: ArrayLike<number>;
  fov?: number;
  cerca?: number;
  lejos?: number;
}

/** Opciones de creación de la escena. Sin opciones (new Visor3D(canvas)) el comportamiento es exactamente el de siempre. */
export interface OpcionesEscena {
  /** trío cartesiano: undefined = comportamiento histórico del visor (se crea al montar un modelo, oculto);
   *  true = se crea al montar y se muestra de entrada; false = no se crea al montar (setEjes(true) puede crearlo). */
  trioCartesiano?: boolean;
  luces?: OpcionesLuces;
  camaraInicial?: CamaraInicial;
  /** Fondo de la pasada de salida en sRGB (no muta la constante global FONDO ni afecta a otras instancias). */
  fondo?: string | number | THREE.Color;
  /** Caja envolvente del contenido inicial: si camaraInicial no da posición ni objetivo, se encuadra esta caja. */
  caja?: THREE.Box3;
}

/** Opciones del montaje genérico. */
export interface OpcionesMontaje {
  luces?: OpcionesLuces;
  camaraInicial?: CamaraInicial;
  /** Caja envolvente dada por quien monta (en lugar de calcularla del objeto). */
  caja?: THREE.Box3;
  /** Por omisión true: libera geometría, materiales y texturas del objeto anterior. false lo conserva en memoria
   *  (lo saca de la escena) para que las herramientas puedan reutilizar sus grupos. */
  liberar?: boolean;
}

/** Información de encuadre que devuelve montar. */
export interface Encuadre {
  caja: THREE.Box3;
  centro: THREE.Vector3;
  tamano: THREE.Vector3;
  diagonal: number;
}

/** Caja envolvente utilizable: si la caja falta, está vacía o trae coordenadas no finitas (geometría con NaN),
 *  devuelve una caja vacía (tamaño cero, centro en el origen) para que ningún cálculo produzca NaN ni Infinity. */
function cajaSegura(caja: THREE.Box3 | null | undefined): THREE.Box3 {
  if (!caja || caja.isEmpty()) return new THREE.Box3();
  const { min, max } = caja;
  if (![min.x, min.y, min.z, max.x, max.y, max.z].every((n) => Number.isFinite(n))) return new THREE.Box3();
  return caja;
}

function aVector(a: ArrayLike<number> | undefined): THREE.Vector3 | null {
  if (!a || a.length < 3) return null;
  const x = a[0], y = a[1], z = a[2];
  if (![x, y, z].every((n) => Number.isFinite(n))) return null;
  return new THREE.Vector3(x, y, z);
}

/** Componentes sRGB del fondo pedido. Los números y las cadenas se leen como hex (#rrggbb);
 *  THREE.Color está en el espacio de trabajo de three (lineal) y se convierte a sRGB. */
function fondoAVector(valor: string | number | THREE.Color): THREE.Vector3 | null {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    return new THREE.Vector3(((valor >> 16) & 255) / 255, ((valor >> 8) & 255) / 255, (valor & 255) / 255);
  }
  if (typeof valor === 'string') {
    const c = String(valor).trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return null;
    const hex = parseInt(c, 16);
    return new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
  }
  const srgb = valor.clone().convertLinearToSRGB();
  return new THREE.Vector3(srgb.r, srgb.g, srgb.b);
}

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
  /** Modo del trío pedido al crear la escena (undefined = comportamiento histórico del visor). */
  private trioModo: boolean | undefined;
  /** Última caja y diagonal con las que se montó un objeto: sirven para recolocar el trío si setEjes lo crea después. */
  private cajaTrio: THREE.Box3 | null = null;
  private diagonalTrio = 1;
  /** Luces personalizadas pedidas por opciones (del constructor o de un montaje). */
  private lucesPersonalizadas: THREE.Light[] | null = null;
  private salida = new FullScreenQuad(materialSalida());
  private anaglifo = new FullScreenQuad(materialAnaglifo());
  private copia = new FullScreenQuad(materialCopia());
  private rts = new Map<string, THREE.WebGLRenderTarget>();
  private ojoCam = new THREE.PerspectiveCamera();

  constructor(canvas: HTMLCanvasElement, opciones?: OpcionesEscena) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = false;
    const luces = opciones?.luces;
    if (luces?.personalizadas && luces.personalizadas.length) {
      this.ponerLucesPersonalizadas(luces.personalizadas);
    } else {
      const hemisferio = new THREE.HemisphereLight(0xffffff, 0xd8d0c0, 1.2);
      const clave = new THREE.DirectionalLight(0xffffff, 2.5); clave.name = 'clave';
      const relleno = new THREE.DirectionalLight(0xffffff, 0.8); relleno.name = 'relleno';
      this.scene.add(hemisferio, clave, relleno);
      this.lucesOmision = { hemisferio, clave, relleno };
    }
    // Las intensidades por opciones persisten en el montaje de objetos (hasta que un montaje indique otras).
    if (luces?.hemisferio !== undefined) this.luzBase.hemisferio = luces.hemisferio;
    if (luces?.clave !== undefined) this.luzBase.clave = luces.clave;
    if (luces?.relleno !== undefined) this.luzBase.relleno = luces.relleno;
    this.aplicarLuz();
    this.trioModo = opciones?.trioCartesiano;
    if (opciones?.fondo !== undefined) this.aplicarFondo(opciones.fondo);
    this.aplicarCamaraInicial(opciones?.camaraInicial, opciones?.caja);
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
      const material = mat as THREE.SpriteMaterial;
      const mapa = material.map;
      if (mapa) mapa.dispose();
      mat.dispose();
    }
    this.trioPartes.clear(); this.trio = null;
  }

  /** Recoloca y escala el trío a la caja del objeto mostrado; no altera su visibilidad.
   *  Con trioCartesiano: false el trío no se crea al montar (queda apuntada la caja para setEjes),
   *  pero si ya existe (por ejemplo lo creó setEjes), sí se recoloca con la caja nueva. */
  private actualizarTrio(caja: THREE.Box3, diagonal: number): void {
    this.cajaTrio = caja.clone(); this.diagonalTrio = diagonal;
    if (!this.trio) {
      if (this.trioModo === false) return;
      this.crearTrio();
      // Con trioCartesiano: true el trío arranca visible; en el resto de los casos, oculto (como siempre).
      if (this.trioModo === true) this.trio!.visible = true;
    }
    this.posicionarTrio(caja, diagonal);
  }

  /** Coloca y escala el trío ya creado a la caja dada. */
  private posicionarTrio(caja: THREE.Box3, diagonal: number): void {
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

  /** Estado del trío (botón, tecla E y API de pruebas comparten esta acción). Si el trío no existe
   *  (por ejemplo con trioCartesiano: false), se crea y se recoloca con la última caja montada. */
  get ejesVisibles(): boolean { return !!this.trio?.visible; }
  setEjes(valor: boolean): boolean {
    if (!this.trio) {
      this.crearTrio();
      if (this.cajaTrio) this.posicionarTrio(this.cajaTrio, this.diagonalTrio);
    }
    this.trio!.visible = valor;
    return this.trio!.visible;
  }

  private entornoEstudio: THREE.Texture | null = null;
  private luzBase = { hemisferio: 1.2, clave: 2.5, relleno: 0.8 };
  /** Luces por omisión del visor (hemisferio + clave + relleno), guardadas por referencia: las
   *  intensidades y posiciones se aplican solo a estas, sin buscarlas por tipo o nombre en toda
   *  la escena (así no se toca una luz personalizada ni una luz del contenido llamada 'clave' o
   *  'relleno'). Es null si se creó el visor con luces personalizadas o si estas las reemplazaron. */
  private lucesOmision: { hemisferio: THREE.HemisphereLight; clave: THREE.DirectionalLight; relleno: THREE.DirectionalLight } | null = null;

  /** Luces personalizadas: reemplazan a las pedidas por el constructor o por un montaje anterior
   *  (se quitan de la escena sin liberarlas, porque pueden pertenecer a quien las creó). Las luces
   *  por omisión, si existían, salen de la escena en el mismo momento: no quedan activas debajo de
   *  las personalizadas, y a partir de ahí aplicarLuz no vuelve a tocarlas. */
  private ponerLucesPersonalizadas(nuevas: THREE.Light[]): void {
    if (this.lucesPersonalizadas) for (const l of this.lucesPersonalizadas) this.scene.remove(l);
    if (this.lucesOmision) {
      this.scene.remove(this.lucesOmision.hemisferio, this.lucesOmision.clave, this.lucesOmision.relleno);
      this.lucesOmision = null;
    }
    this.lucesPersonalizadas = [...nuevas];
    for (const l of this.lucesPersonalizadas) if (l) this.scene.add(l);
  }

  /** Fondo de la pasada de salida (uniforme `fondo`, en sRGB). No muta la constante global FONDO
   *  ni afecta a otras instancias: cada Visor3D tiene su propio material de salida. */
  aplicarFondo(valor: string | number | THREE.Color): void {
    const v = fondoAVector(valor);
    if (!v) return;
    const mat = this.salida.material as THREE.ShaderMaterial;
    mat.uniforms.fondo.value.copy(v);
  }

  /** Cámara inicial: aplica posición, mirada (objetivo o dirección), arriba, fov y planos de recorte.
   *  Sin posición y sin objetivo pero con caja envolvente finita, encuadra esa caja mirando al centro
   *  desde la orientación actual de la cámara (con o sin resto de opciones de cámara). */
  private aplicarCamaraInicial(c: CamaraInicial | undefined, caja: THREE.Box3 | null | undefined): void {
    if (!c && !caja) return;
    const c2: CamaraInicial = c ?? {};
    const cam = this.camara;
    const p = aVector(c2.posicion);
    const objetivo = aVector(c2.objetivo);
    const dir = aVector(c2.direccion);
    const arriba = aVector(c2.arriba);
    if (arriba) cam.up.copy(arriba);
    if (p) cam.position.copy(p);
    // El fov pedido rige también para el encuadre automático: se aplica antes de calcular la
    // distancia a la caja (antes se usaba el fov anterior y un fov chico podía recortar el objeto).
    if (c2.fov !== undefined && Number.isFinite(c2.fov) && c2.fov > 0) cam.fov = c2.fov;
    let mira: THREE.Vector3 | null = objetivo;
    if (!mira && dir) mira = (p ? p.clone() : new THREE.Vector3()).add(dir);
    // Solo se encuadra una caja finita y no vacía (cajaSegura devuelve otra instancia si la caja no sirve).
    const cajaUtil = caja && cajaSegura(caja) === caja ? caja : null;
    if (!mira && !p && cajaUtil) {
      const centro = cajaUtil.getCenter(new THREE.Vector3());
      const diagonal = cajaUtil.getSize(new THREE.Vector3()).length() || 1;
      const adelante = new THREE.Vector3();
      cam.getWorldDirection(adelante);
      const tanMitad = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      const dist = (diagonal / 2) / (tanMitad > 1e-6 ? tanMitad : 1e-6);
      cam.position.copy(centro).addScaledVector(adelante, -dist);
      mira = centro;
    }
    if (mira) cam.lookAt(mira);
    if (c2.cerca !== undefined && Number.isFinite(c2.cerca) && c2.cerca > 0) cam.near = c2.cerca;
    if (c2.lejos !== undefined && Number.isFinite(c2.lejos) && c2.lejos > 0) cam.far = c2.lejos;
    cam.updateProjectionMatrix();
  }

  /** Luz de la pieza: por defecto la de siempre (hemisferio + clave + relleno); una pieza puede pedir entorno de estudio (metales).
   *  Las intensidades se aplican solo a las luces por omisión, por referencia: si hay luces
   *  personalizadas (o el contenido trae una luz de hemisferio o llamada 'clave' o 'relleno'),
   *  no se les cambia la intensidad. Sin luces de omisión (personalizadas), no se toca nada. */
  aplicarLuz(l?: LuzVisor): void {
    const omision = this.lucesOmision;
    if (omision) {
      omision.hemisferio.intensity = l?.hemisferio ?? this.luzBase.hemisferio;
      omision.clave.intensity = l?.clave ?? this.luzBase.clave;
      omision.relleno.intensity = l?.relleno ?? this.luzBase.relleno;
    }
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
    this.montarInterno(modelo, luz, true, null);
  }

  /** API genérica de montaje (capa 1): acepta cualquier THREE.Object3D/THREE.Group (mallas, líneas, puntos)
   *  con caja envolvente opcional, luces y cámara iniciales, y devuelve la información de encuadre.
   *  Los objetos vacíos o degenerados se montan sin producir NaN ni Infinity (caja vacía, diagonal 0). */
  montar(objeto: THREE.Object3D, opciones: OpcionesMontaje = {}): Encuadre {
    const l = opciones.luces;
    if (l?.personalizadas && l.personalizadas.length) this.ponerLucesPersonalizadas(l.personalizadas);
    const luz = l && (l.hemisferio !== undefined || l.clave !== undefined || l.relleno !== undefined)
      ? { hemisferio: l.hemisferio, clave: l.clave, relleno: l.relleno }
      : undefined;
    const res = this.montarInterno(objeto, luz, opciones.liberar !== false, opciones.caja ?? null);
    if (opciones.camaraInicial || opciones.caja) this.aplicarCamaraInicial(opciones.camaraInicial, res.caja);
    return res;
  }

  /** Núcleo compartido de ponerModelo y montar. Si `cajaDada` viene, se usa en lugar de la calculada. */
  private montarInterno(modelo: THREE.Object3D, luz: LuzVisor | undefined, liberarAnterior: boolean, cajaDada: THREE.Box3 | null): Encuadre {
    this.aplicarLuz(luz);
    if (this.modelo) {
      // liberar geometría, materiales y texturas del modelo anterior (si no, la GPU acumula memoria en cada cambio).
      // Cualquier objeto con geometría o material se libera (mallas, líneas y puntos: montar los admite todos).
      this.scene.remove(this.modelo);
      if (liberarAnterior) {
        this.modelo.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const materiales = m.material === undefined ? [] : Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of materiales as unknown as Record<string, unknown>[]) {
            for (const k of Object.keys(mat)) { const t = mat[k] as THREE.Texture | undefined; if (t && t.isTexture) t.dispose(); }
            const material = mat as unknown as THREE.Material;
            material.dispose();
          }
        });
      }
    }
    this.modelo = modelo; this.scene.add(this.modelo); this.modelo.updateMatrixWorld(true);
    if (luz?.metal) this.modelo.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const materiales = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of materiales as THREE.MeshPhysicalMaterial[]) {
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
    const caja = cajaSegura(cajaDada ?? new THREE.Box3().setFromObject(this.modelo));
    const tamano = caja.getSize(new THREE.Vector3());
    const diagonal = tamano.length();
    this.diagonal = diagonal;
    this.actualizarTrio(caja, diagonal);
    // Luces en tamaños de objeto (Blender (x,y,z) → glTF (x,z,−y)), como en F0. Solo las de omisión,
    // por referencia: las personalizadas y las del contenido (aunque se llamen 'clave' o 'relleno') no se mueven.
    if (this.lucesOmision) {
      this.lucesOmision.clave.position.set(-0.9, 2.3, 1.1).multiplyScalar(diagonal);
      this.lucesOmision.relleno.position.set(1.3, 0.7, 0.6).multiplyScalar(diagonal);
    }
    return { caja, centro: caja.getCenter(new THREE.Vector3()), tamano, diagonal };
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
    const mIzq = mat.uniforms.mIzq.value as THREE.Matrix3;
    const mDer = mat.uniforms.mDer.value as THREE.Matrix3;
    mIzq.fromArray(aColumnas(mi)); mDer.fromArray(aColumnas(md));
    const r = this.renderer; r.setRenderTarget(destino);
    if (destino === null && vista) { r.setViewport(...vista); r.setScissor(...vista); r.setScissorTest(true); }
    this.anaglifo.render(r); r.setScissorTest(false);
  }

  copiar(t: THREE.Texture, vista: [number, number, number, number]): void {
    const mat = this.copia.material as THREE.ShaderMaterial;
    mat.uniforms.t.value = t;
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
