// Lector de STL (estereolitografía) sin dependencias: devuelve una geometría de three.js.
// Binario: 80 bytes de cabecera, un uint32 con la cantidad de triángulos y 50 bytes por triángulo.
// ASCII: se detecta cuando el tamaño no cuadra y el archivo arranca con «solid».

function textoBytes(bytes) {
  if (typeof TextDecoder === 'function') return new TextDecoder().decode(bytes);
  let salida = '';
  for (let i = 0; i < bytes.length; i++) salida += String.fromCharCode(bytes[i]);
  return salida;
}

function geometriaDesde(posiciones, THREE) {
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
  geometria.computeVertexNormals();
  geometria.center();
  return geometria;
}

function leerBinario(vista, cantidad, THREE) {
  const posiciones = new Float32Array(cantidad * 9);
  let p = 0;
  for (let triangulo = 0; triangulo < cantidad; triangulo++) {
    // Los primeros 12 bytes del triángulo son la normal; siguen los tres vértices.
    let offset = 84 + triangulo * 50 + 12;
    for (let i = 0; i < 9; i++) {
      posiciones[p++] = vista.getFloat32(offset, true);
      offset += 4;
    }
  }
  return geometriaDesde(posiciones, THREE);
}

function leerAscii(bytes, THREE) {
  const posiciones = [];
  for (const crudo of textoBytes(bytes).split(/\r?\n/)) {
    const partes = crudo.trim().split(/\s+/);
    if (partes[0].toLowerCase() !== 'vertex' || partes.length < 4) continue;
    const x = Number(partes[1]);
    const y = Number(partes[2]);
    const z = Number(partes[3]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) posiciones.push(x, y, z);
  }
  if (!posiciones.length) throw new Error('stl.sin_vertices');
  return geometriaDesde(posiciones, THREE);
}

/**
 * Lee un STL binario o ASCII y devuelve un THREE.BufferGeometry con normales
 * calculadas y el centro en el origen.
 * @param {ArrayBuffer} arrayBuffer contenido del archivo
 * @param {object} THREE módulo three.js (inyectado, sin import directo)
 */
export function leerStl(arrayBuffer, THREE) {
  const buffer = arrayBuffer instanceof ArrayBuffer ? arrayBuffer : arrayBuffer.buffer;
  const bytes = new Uint8Array(buffer);
  const vista = new DataView(buffer);
  const cantidad = bytes.length >= 84 ? vista.getUint32(80, true) : 0;
  const empiezaSolid = bytes.length >= 5 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]) === 'solid';

  if (empiezaSolid && bytes.length !== 84 + 50 * cantidad) return leerAscii(bytes, THREE);
  if (bytes.length < 84 || bytes.length !== 84 + 50 * cantidad) {
    throw new Error('stl.formato_no_reconocido');
  }
  return leerBinario(vista, cantidad, THREE);
}
