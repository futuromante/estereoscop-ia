// cargadores.ts — parseo de los formatos de las fuentes federadas a objetos de three.js.
// Los decodificadores Draco se importan como URL para que Vite los copie al build.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import dracoJS from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWASM from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import type { Formato } from './resultado';

/** Único GLTFLoader del módulo: se crea perezosamente la primera vez y se reutiliza después. */
let cargadorGLTF: GLTFLoader | null = null;

/** GLTFLoader con Draco (WASM) y Meshopt listos para parsear modelos sin red. */
export function crearCargadorGLTF(): GLTFLoader {
  if (!cargadorGLTF) {
    const draco = new DRACOLoader();
    draco.setDecoderPath({ js: dracoJS, wasm: dracoWASM });
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    cargadorGLTF = loader;
  }
  return cargadorGLTF;
}

/** Parsea un archivo ya descargado según su formato declarado en el resultado normalizado. */
export async function cargarModelo3D(buf: ArrayBuffer, formato: Formato): Promise<THREE.Object3D> {
  switch (formato) {
    case 'glb':
    case 'gltf': {
      const gltf = await crearCargadorGLTF().parseAsync(buf, '');
      gltf.scene.userData.animaciones = gltf.animations?.length ?? 0;
      return gltf.scene;
    }
    case 'obj':
      return new OBJLoader().parse(new TextDecoder('utf-8').decode(buf));
    case 'stl': {
      const geometria = new STLLoader().parse(buf);
      // Muchos STL traen normales de faceta en cero: recalcular siempre para que no se vean negros.
      geometria.deleteAttribute('normal');
      geometria.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({
        color: 0xb8b0a0,
        roughness: 0.6,
        vertexColors: Boolean(geometria.getAttribute('color')),
      });
      return new THREE.Mesh(geometria, material);
    }
    case 'ply': {
      const geometria = new PLYLoader().parse(buf);
      // Nube de puntos sin caras: no hay índices que armen triángulos; se muestra como Points.
      if (!geometria.index) {
        return new THREE.Points(geometria, new THREE.PointsMaterial({ color: 0xb8b0a0, size: 0.01 }));
      }
      return new THREE.Mesh(geometria, new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.6 }));
    }
    case '3ds':
      return new TDSLoader().parse(buf, '');
    case 'ldraw':
      throw new Error('LDraw todavía no: requiere biblioteca de piezas (F3)');
    default:
      throw new Error(`Formato no soportado: ${formato}`);
  }
}

const LUMINANCIA = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function aLineal(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Promedio 16×16 de una textura; en Node (sin DOM) no se puede leer y vale null. */
function promedioMapa(map: unknown, cache: Map<string, [number, number, number] | null>): [number, number, number] | null {
  const textura = map as { uuid?: string; image?: CanvasImageSource } | null | undefined;
  if (!textura) return null;
  const clave = textura.uuid ?? 'sin-uuid';
  if (cache.has(clave)) return cache.get(clave)!;
  let promedio: [number, number, number] | null = null;
  try {
    if (typeof document !== 'undefined' && textura.image) {
      const lienzo = document.createElement('canvas');
      lienzo.width = 16;
      lienzo.height = 16;
      const contexto = lienzo.getContext('2d', { willReadFrequently: true });
      if (contexto) {
        contexto.drawImage(textura.image, 0, 0, 16, 16);
        const datos = contexto.getImageData(0, 0, 16, 16).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < datos.length; i += 4) {
          r += aLineal(datos[i] / 255);
          g += aLineal(datos[i + 1] / 255);
          b += aLineal(datos[i + 2] / 255);
          n++;
        }
        if (n > 0) promedio = [r / n, g / n, b / n];
      }
    }
  } catch {
    promedio = null;
  }
  cache.set(clave, promedio);
  return promedio;
}

function luminanciaMaterial(material: unknown, cache: Map<string, [number, number, number] | null>): number | null {
  const mat = material as { color?: { r?: number; g?: number; b?: number }; map?: unknown } | null | undefined;
  const color = mat?.color;
  if (!color || typeof color.r !== 'number' || typeof color.g !== 'number' || typeof color.b !== 'number') return null;
  let [r, g, b] = [color.r, color.g, color.b];
  const mapa = promedioMapa(mat?.map, cache);
  if (mapa) [r, g, b] = [r * mapa[0], g * mapa[1], b * mapa[2]];
  return LUMINANCIA(r, g, b);
}

/** Promedio del atributo `color` de la geometría, para mallas que no traen color de material. */
function promedioAtributoColor(geometria: THREE.BufferGeometry): number | null {
  const atributo = geometria.getAttribute('color');
  if (!atributo || !atributo.count) return null;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < atributo.count; i++) {
    r += atributo.getX(i);
    g += atributo.itemSize > 1 ? atributo.getY(i) : 0;
    b += atributo.itemSize > 2 ? atributo.getZ(i) : 0;
  }
  return LUMINANCIA(r / atributo.count, g / atributo.count, b / atributo.count);
}

function triangulosDe(geometria: THREE.BufferGeometry): number {
  if (geometria.index?.count) return Math.floor(geometria.index.count / 3);
  const posiciones = geometria.getAttribute('position');
  return posiciones ? Math.floor(posiciones.count / 3) : 0;
}

/**
 * Albedo medio (0–1) del modelo, ponderado por triángulos: color del material por el promedio
 * de su textura (leída en un canvas de 16×16) o, sin color de material, el atributo `color`.
 * En Node no hay canvas: devuelve solo el color del material.
 */
export function albedoMedio(obj: THREE.Object3D): number {
  let suma = 0;
  let peso = 0;
  const cache = new Map<string, [number, number, number] | null>();
  obj.traverse((o) => {
    const malla = o as THREE.Mesh;
    if (!malla?.geometry) return;
    const pesoMalla = triangulosDe(malla.geometry) || (malla.geometry.getAttribute('position')?.count ?? 0);
    if (pesoMalla <= 0) return;
    const materiales = Array.isArray(malla.material) ? malla.material : [malla.material];
    const luminancias = materiales
      .map((m) => luminanciaMaterial(m, cache))
      .filter((l): l is number => l !== null);
    let luminancia = luminancias.length ? luminancias.reduce((a, b) => a + b, 0) / luminancias.length : null;
    if (luminancia === null) luminancia = promedioAtributoColor(malla.geometry);
    if (luminancia === null || !Number.isFinite(luminancia)) return;
    suma += luminancia * pesoMalla;
    peso += pesoMalla;
  });
  return peso > 0 ? Math.min(1, Math.max(0, suma / peso)) : 0.5;
}

/**
 * Deja el modelo centrado en el origen y con el lado mayor midiendo 1. Para que la escala no
 * desplace el centro, el objeto se envuelve en un Group nuevo: se le resta al hijo el centro
 * ya rotado (coordenadas del mundo) y la escala se aplica al Group. El tamaño devuelto es el
 * de la caja ya normalizada.
 */
export function normalizar(obj: THREE.Object3D, orientacion: 'y_arriba' | 'z_arriba' | null): { grupo: THREE.Group; tamano: [number, number, number] } {
  if (orientacion === 'z_arriba') obj.rotateX(-Math.PI / 2); // z_arriba (STL/3DS) → y_arriba (glTF)
  obj.updateMatrixWorld(true);
  const caja = new THREE.Box3().setFromObject(obj);
  if (caja.isEmpty()) throw new Error('Caja vacía o no finita');

  const centro = caja.getCenter(new THREE.Vector3());
  const size = caja.getSize(new THREE.Vector3());
  const ladoMayor = Math.max(size.x, size.y, size.z);
  const finito = [centro.x, centro.y, centro.z, size.x, size.y, size.z].every(Number.isFinite);
  if (!finito || ladoMayor <= 0) throw new Error('Caja vacía o no finita');

  const escala = 1 / ladoMayor;
  const grupo = new THREE.Group();
  grupo.add(obj);
  obj.position.sub(centro); // el Group todavía es identidad: centro y posición comparten el mundo
  grupo.scale.setScalar(escala);
  grupo.updateMatrixWorld(true);

  return { grupo, tamano: [size.x * escala, size.y * escala, size.z * escala] };
}
