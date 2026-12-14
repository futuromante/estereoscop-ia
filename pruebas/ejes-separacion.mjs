// Comprueba que letras, títulos y último rótulo numérico de cada eje no se amontonen.
// Uso: node pruebas/ejes-separacion.mjs
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = dirname(fileURLToPath(import.meta.url));
// ejes.js es ESM pero el repo no declara "type": "module": se importa por data URL.
const fuente = readFileSync(resolve(base, '../js/relieve/ejes.js'), 'utf8');
const { crearEjes } = await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'));

// --- Stub mínimo de THREE (sin WebGL ni red) --------------------------------
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  copy(v) { return this.set(v.x, v.y, v.z); }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}
class Box3 {
  constructor(min, max) {
    this.min = min || new Vector3(Infinity, Infinity, Infinity);
    this.max = max || new Vector3(-Infinity, -Infinity, -Infinity);
  }
  clone() { return new Box3(this.min.clone(), this.max.clone()); }
  expandByVector(v) {
    this.min.x -= v.x; this.min.y -= v.y; this.min.z -= v.z;
    this.max.x += v.x; this.max.y += v.y; this.max.z += v.z;
    return this;
  }
  getSize(t) { return t.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
}
class Objeto3D {
  constructor() {
    this.children = [];
    this.userData = {};
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.rotation = { x: 0, y: 0, z: 0 };
  }
  add(o) { this.children.push(o); }
  clear() { this.children = []; }
}
class Group extends Objeto3D {}
class Mesh extends Objeto3D {
  constructor(geometria, material) { super(); this.geometry = geometria; this.material = material; }
}
class LineSegments extends Mesh {}
class Sprite extends Objeto3D {
  constructor(material) { super(); this.material = material; }
}
class Material { constructor(p = {}) { Object.assign(this, p); } dispose() {} }
class LineBasicMaterial extends Material {}
class MeshBasicMaterial extends Material {}
class SpriteMaterial extends Material {}
class BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
class BufferGeometry { setAttribute() {} dispose() {} }
class ConeGeometry { constructor() {} dispose() {} }
class CanvasTexture { constructor(canvas) { this.image = canvas; } dispose() {} }

const THREE = {
  Vector3, Box3, Group, Mesh, LineSegments, Sprite,
  LineBasicMaterial, MeshBasicMaterial, SpriteMaterial,
  BufferAttribute, BufferGeometry, ConeGeometry, CanvasTexture,
  SRGBColorSpace: 'srgb', LinearFilter: 1
};

// Canvas falso: guarda el último texto dibujado para poder identificar cada sprite.
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw new Error('Se esperaba un canvas, llegó ' + tag);
    const canvas = {
      width: 0,
      height: 0,
      texto: '',
      getContext() {
        return {
          font: '', fillStyle: '', textAlign: '', textBaseline: '',
          measureText(t) { return { width: String(t).length * 32 }; },
          fillText(t) { canvas.texto = String(t); }
        };
      }
    };
    return canvas;
  }
};

// --- Extracción de posiciones ----------------------------------------------
// crearEjes emite, por eje, los rótulos numéricos, luego la letra y luego el título.
function extraerAnotaciones(grupo) {
  const sprites = grupo.children
    .filter((o) => o instanceof Sprite)
    .map((o) => ({ texto: o.material.map.image.texto, posicion: o.position.clone() }));
  const salida = [];
  let numeros = [];
  for (let i = 0; i < sprites.length; i++) {
    const sprite = sprites[i];
    if (/^[XYZ]$/.test(sprite.texto)) {
      const titulo = sprites[i + 1];
      const ultimo = numeros.length ? numeros[numeros.length - 1] : null;
      if (!titulo || !titulo.texto.startsWith('Titulo') || !ultimo) {
        throw new Error('Orden de rótulos inesperado en ' + sprite.texto);
      }
      salida.push({
        eje: sprite.texto.toLowerCase(),
        puntos: [
          { nombre: 'letra', posicion: sprite.posicion },
          { nombre: 'titulo', posicion: titulo.posicion },
          { nombre: 'ultimo', posicion: ultimo.posicion }
        ]
      });
      numeros = [];
    } else if (/^-?[\d.,]+$/.test(sprite.texto)) {
      numeros.push(sprite);
    }
  }
  if (salida.length !== 3) throw new Error('Faltan anotaciones: ' + salida.length);
  return salida;
}

function verificar(nombre, caja, rango, forma) {
  const grupo = crearEjes(THREE, {
    caja, rango, forma, nivel: 1, idioma: 'es',
    rotulos: { x: { nombre: 'TituloX' }, y: { nombre: 'TituloY' }, z: { nombre: 'TituloZ' } }
  });
  const anotaciones = extraerAnotaciones(grupo);
  const tamanoBase = caja.getSize(new Vector3());
  const escala = forma === 'pecera' ? 1.06 : 1;
  const mayor = Math.max(tamanoBase.x, tamanoBase.y, tamanoBase.z) * escala;
  const altoRotulo = mayor * 0.026;
  const umbral = altoRotulo * 1.5;

  let minima = Infinity;
  let pareja = '';
  const puntos = anotaciones.flatMap((a) => a.puntos.map((p) => ({ ...p, eje: a.eje })));
  for (let i = 0; i < puntos.length; i++) {
    for (let j = i + 1; j < puntos.length; j++) {
      const d = puntos[i].posicion.distanceTo(puntos[j].posicion);
      if (d < minima) {
        minima = d;
        pareja = puntos[i].eje + '.' + puntos[i].nombre + ' ↔ ' + puntos[j].eje + '.' + puntos[j].nombre;
      }
    }
  }
  const ok = minima >= umbral;
  console.log(
    (ok ? 'OK  ' : 'FAIL') + ' ' + nombre + ' [' + forma + ']: ' +
    'mínima ' + (minima / altoRotulo).toFixed(2) + ' alturas de rótulo (' + pareja + ')'
  );
  return ok;
}

const casos = [
  {
    nombre: 'toro',
    caja: new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)),
    rango: { x: [-1, 1], y: [-1, 1], z: [-1, 1] }
  },
  {
    nombre: 'terreno ancho y bajo',
    caja: new Box3(new Vector3(-5000, -40, -2500), new Vector3(5000, 40, 2500)),
    rango: { x: [0, 10000], y: [0, 5000], z: [-40, 40] }
  }
];

let todoBien = true;
for (const caso of casos) {
  for (const forma of ['pecera', 'interior']) {
    todoBien = verificar(caso.nombre, caso.caja, caso.rango, forma) && todoBien;
  }
}
if (!todoBien) process.exitCode = 1;
