// Montaje three.js del educubo de alambre: cubitos con aristas nítidas (EdgesGeometry compartida
// sobre un BoxGeometry) y ejes X/Y/Z con puntas y letras. La geometría pura (centros, dimensiones,
// aristas y clasificación de los cubitos) vive en geometria-alambre.js, transpilada de
// visor-src/src/cubo/geometria-alambre.ts.

import { construirGeometria } from './geometria-alambre.js';

const COLOR_ALAMBRE = 0x0097a7; // el acento del sitio: el alambre se distingue sobre el fondo marfil
const COLOR_EJES = 0xb4b2aa; // los grises del «trío cartesiano» del editor
const COLOR_LETRAS = '#8E8B82';

/** Grupo three.js con el cubo N×N×N de alambre (sin el núcleo central). */
export function crearCuboAlambre(THREE, opciones = {}) {
  const geo = construirGeometria(Number(opciones.n) === 2 ? 2 : 3, { gap: opciones.gap });
  const grupo = new THREE.Group();
  grupo.name = '__cubo-alambre';

  // Malla invisible del tamaño del cubo completo: le da al motor los puntos con los que mide la
  // profundidad estéreo (LineSegments no es malla y no entra en el rango de profundidad; sin esta
  // caja, parametrosEstereo no tendría zCercano ni zLejano).
  const cajaMalla = new THREE.Mesh(
    new THREE.BoxGeometry(geo.lado, geo.lado, geo.lado),
    new THREE.MeshBasicMaterial()
  );
  cajaMalla.visible = false;
  grupo.add(cajaMalla);

  // Un solo BoxGeometry para todos los cubitos: EdgesGeometry se calcula una vez y cada cubito es
  // un LineSegments posicionado en su centro y escalado a su lado (con el hueco de la retícula).
  const cajaCubito = new THREE.BoxGeometry(1, 1, 1);
  const aristasCubito = new THREE.EdgesGeometry(cajaCubito);
  const materialAlambre = new THREE.LineBasicMaterial({ color: COLOR_ALAMBRE });
  for (const cubito of geo.cubitos) {
    const lineas = new THREE.LineSegments(aristasCubito, materialAlambre);
    lineas.position.set(cubito.centro.x, cubito.centro.y, cubito.centro.z);
    lineas.scale.setScalar(geo.ladoCubito);
    grupo.add(lineas);
  }

  grupo.userData.liberar = () => {
    cajaMalla.geometry.dispose();
    cajaMalla.material.dispose();
    cajaCubito.dispose();
    aristasCubito.dispose();
    materialAlambre.dispose();
  };
  return grupo;
}

// Letras X/Y/Z como Sprite con CanvasTexture, cacheadas por carácter.
const texturasLetras = new Map();
function texturaDeLetra(THREE, letra) {
  if (texturasLetras.has(letra)) return texturasLetras.get(letra);
  const lienzo = document.createElement('canvas');
  lienzo.width = 64;
  lienzo.height = 64;
  const ctx = lienzo.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = COLOR_LETRAS;
  ctx.font = '600 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letra, 32, 34);
  const textura = new THREE.CanvasTexture(lienzo);
  if (THREE.SRGBColorSpace !== undefined) textura.colorSpace = THREE.SRGBColorSpace;
  textura.minFilter = THREE.LinearFilter;
  textura.magFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.needsUpdate = true;
  texturasLetras.set(letra, textura);
  return textura;
}

/** Grupo con los ejes X/Y/Z centrados en el origen: líneas, puntas y letras. */
export function crearEjesCubo(THREE, opciones = {}) {
  const lado = Math.max(2, Number(opciones.lado) || 3);
  const largo = (lado / 2) * 1.35; // más largos que el cubo, sin taparlo
  const grupo = new THREE.Group();
  grupo.name = '__ejes-cubo';

  const puntos = [];
  for (const eje of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    puntos.push(-eje[0] * largo, -eje[1] * largo, -eje[2] * largo, eje[0] * largo, eje[1] * largo, eje[2] * largo);
  }
  const geometriaLineas = new THREE.BufferGeometry();
  geometriaLineas.setAttribute('position', new THREE.BufferAttribute(new Float32Array(puntos), 3));
  const materialLineas = new THREE.LineBasicMaterial({ color: COLOR_EJES, transparent: true, opacity: 0.55, depthWrite: false });
  grupo.add(new THREE.LineSegments(geometriaLineas, materialLineas));

  const radioPunta = lado * 0.006;
  const altoPunta = lado * 0.045;
  const geometriaPunta = new THREE.ConeGeometry(radioPunta, altoPunta, 12);
  const materialPunta = new THREE.MeshBasicMaterial({ color: COLOR_EJES, transparent: true, opacity: 0.55, depthWrite: false });
  const materiales = new Set([materialLineas, materialPunta]);
  const geometrias = new Set([geometriaLineas, geometriaPunta]);
  const tamanoLetra = lado * 0.14;

  for (const [letra, eje] of [['X', [1, 0, 0]], ['Y', [0, 1, 0]], ['Z', [0, 0, 1]]]) {
    const punta = new THREE.Mesh(geometriaPunta, materialPunta);
    punta.position.set(eje[0] * largo, eje[1] * largo, eje[2] * largo);
    if (eje[0]) punta.rotation.z = -Math.PI / 2;
    else if (eje[2]) punta.rotation.x = Math.PI / 2;
    grupo.add(punta);

    const materialLetra = new THREE.SpriteMaterial({
      map: texturaDeLetra(THREE, letra),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false
    });
    materiales.add(materialLetra);
    const sprite = new THREE.Sprite(materialLetra);
    sprite.scale.set(tamanoLetra, tamanoLetra, 1);
    sprite.position.set(
      eje[0] * (largo + tamanoLetra * 0.6),
      eje[1] * (largo + tamanoLetra * 0.6),
      eje[2] * (largo + tamanoLetra * 0.6)
    );
    grupo.add(sprite);
  }

  grupo.userData.liberar = () => {
    for (const g of geometrias) g.dispose();
    for (const m of materiales) m.dispose();
    grupo.clear();
  };
  return grupo;
}
