// Superficie paramétrica r(u, v) con color viridis por la coordenada z.

import { compilarExpresiones, crearScope, evaluarNumero } from '../expr.js';

const VIRIDIS = [
  [0, 0x440154], [0.25, 0x3b528b], [0.5, 0x21918c], [0.75, 0x5ec962], [1, 0xfde725]
];

function mostrarColor(tonos, fraccion, color) {
  let j = 1;
  while (j < tonos.length - 1 && fraccion > tonos[j][0]) j++;
  const [t0, c0] = tonos[j - 1];
  const [t1, c1] = tonos[j];
  const p = t1 > t0 ? Math.min(1, Math.max(0, (fraccion - t0) / (t1 - t0))) : 0;
  color.setRGB(
    c0.r + (c1.r - c0.r) * p,
    c0.g + (c1.g - c0.g) * p,
    c0.b + (c1.b - c0.b) * p
  );
}

function finito(valor) {
  return Number.isFinite(valor) ? valor : 0;
}

export function construir(THREE, ficha, valores, { resolucionFactor = 1 } = {}) {
  const filas = Math.max(2, Math.round(ficha.resolucion[0] * resolucionFactor));
  const columnas = Math.max(2, Math.round(ficha.resolucion[1] * resolucionFactor));
  const [u0, u1] = ficha.dominio.u;
  const [v0, v1] = ficha.dominio.v;

  const compiladas = compilarExpresiones(ficha.expr);
  const scope = crearScope();
  Object.assign(scope, valores);

  const total = filas * columnas;
  const posiciones = new Float32Array(total * 3);
  const zs = new Float32Array(total);
  let min = Infinity;
  let max = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let k = 0;
  for (let i = 0; i < filas; i++) {
    scope.u = u0 + (u1 - u0) * i / (filas - 1);
    for (let j = 0; j < columnas; j++) {
      scope.v = v0 + (v1 - v0) * j / (columnas - 1);
      const x = finito(evaluarNumero(compiladas.x, scope));
      const y = finito(evaluarNumero(compiladas.y, scope));
      const z = finito(evaluarNumero(compiladas.z, scope));
      // math.js usa z como altura: en three.js la altura es el eje Y.
      posiciones[k * 3] = x;
      posiciones[k * 3 + 1] = z;
      posiciones[k * 3 + 2] = y;
      zs[k] = z;
      if (z < min) min = z;
      if (z > max) max = z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      k++;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) min = max = 0;
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) minX = maxX = 0;
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) minY = maxY = 0;

  const rango = max - min;
  const tonos = VIRIDIS.map(([t, hex]) => [t, new THREE.Color(hex)]);
  const color = new THREE.Color();
  const colores = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    mostrarColor(tonos, rango > 0 ? (zs[i] - min) / rango : 0.5, color);
    colores[i * 3] = color.r;
    colores[i * 3 + 1] = color.g;
    colores[i * 3 + 2] = color.b;
  }

  const indices = new Uint32Array((filas - 1) * (columnas - 1) * 6);
  let n = 0;
  for (let i = 0; i < filas - 1; i++) {
    for (let j = 0; j < columnas - 1; j++) {
      const a = i * columnas + j;
      const b = a + 1;
      const c = a + columnas;
      const d = c + 1;
      indices[n++] = a; indices[n++] = c; indices[n++] = b;
      indices[n++] = b; indices[n++] = c; indices[n++] = d;
    }
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(posiciones, 3));
  geometria.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  geometria.setIndex(new THREE.BufferAttribute(indices, 1));

  // Lado mayor = 1 y centro en el origen, sin deformar proporciones.
  geometria.computeBoundingBox();
  const caja = geometria.boundingBox;
  const centro = caja.getCenter(new THREE.Vector3());
  const tam = caja.getSize(new THREE.Vector3());
  const mayor = Math.max(tam.x, tam.y, tam.z, 1e-9);
  geometria.translate(-centro.x, -centro.y, -centro.z);
  geometria.scale(1 / mayor, 1 / mayor, 1 / mayor);
  geometria.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, side: THREE.DoubleSide
  });
  const malla = new THREE.Mesh(geometria, material);
  malla.userData = {
    min,
    max,
    rango: { x: [minX, maxX], y: [minY, maxY], z: [min, max] }
  };
  return malla;
}
