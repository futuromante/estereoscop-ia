// cubitos.js — Escena del educubo como piezas rígidas (Paso 3 de 3).
// Cada cubito (26 en 3×3, 8 en 2×2) es un THREE.Group rígido que agrupa su alambre y sus pegatinas
// (1 para centros de cara, 2 para aristas, 3 para vértices): durante cualquier giro las letras y
// los rebordes de cada arista/vértice rotan JUNTOS como una sola pieza, nunca separados. Cada
// cuadrito (pegatinas.js) trae DOS capas separables, el reborde de color y la letra flotante con
// userData.esLetra = true: el botón «Letras» apaga solo las letras y los rebordes quedan visibles
// incluso después de girar el cubo. La geometría pura vive en geometria-alambre.js y
// estado-cubo.js; los giros animados en giros-cubo.js.
//
// Cada pieza lleva en userData: { home: posición inicial en la retícula, pos: posición actual,
// orient: matriz de rotación entera (3×3, fila-major) }. El controlador de giros (giros-cubo.js)
// actualiza pos/orient con aritmética entera exacta y asienta la pieza con esos valores: sin
// acumulación de error de punto flotante y sin salto al terminar la animación.

import { construirGeometria } from './geometria-alambre.js';
import { estadoResuelto, pegatinasDeEstado } from './estado-cubo.js';
import { crearCuadrito } from './pegatinas.js';

const COLOR_ALAMBRE = 0x0097a7; // el acento del sitio, igual que en escena-alambre.js

/** Grupo three.js con el educubo de piezas rígidas: una pieza (THREE.Group) por cubito.
 *  Cada pieza agrupa su alambre y sus cuadritos (reborde + letra) según el estado dado. */
export function crearCubitosCubo(THREE, opciones = {}) {
  const n = Number(opciones.n) === 2 ? 2 : 3;
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const estado = typeof opciones.estado === 'string' ? opciones.estado : estadoResuelto(n);
  const geo = construirGeometria(n, { gap: opciones.gap });
  const grupo = new THREE.Group();
  grupo.name = '__cubitos-rigidos';

  // Malla invisible del tamaño del cubo completo: le da al motor los puntos con los que mide la
  // profundidad estéreo (igual que en escena-alambre.js; la caja no se mueve con los giros porque
  // el cubo completo ocupa siempre el mismo lugar).
  const cajaMalla = new THREE.Mesh(
    new THREE.BoxGeometry(geo.lado, geo.lado, geo.lado),
    new THREE.MeshBasicMaterial()
  );
  cajaMalla.visible = false;
  grupo.add(cajaMalla);

  // Un solo BoxGeometry/EdgesGeometry/plano y un solo material de alambre para todas las piezas.
  const cajaCubito = new THREE.BoxGeometry(1, 1, 1);
  const aristasCubito = new THREE.EdgesGeometry(cajaCubito);
  const materialAlambre = new THREE.LineBasicMaterial({ color: COLOR_ALAMBRE });
  const plano = new THREE.PlaneGeometry(1, 1);

  // Pegatinas del estado, agrupadas por cubito (clave «x,y,z» en unidades de celda).
  const pegatinasPorCubito = new Map();
  for (const pegatina of pegatinasDeEstado(estado, { idioma })) {
    const clave = pegatina.cubito.x + ',' + pegatina.cubito.y + ',' + pegatina.cubito.z;
    if (!pegatinasPorCubito.has(clave)) pegatinasPorCubito.set(clave, []);
    pegatinasPorCubito.get(clave).push(pegatina);
  }

  const cuadritos = [];
  for (const cubito of geo.cubitos) {
    const pieza = new THREE.Group();
    pieza.name = 'cubito';
    pieza.position.set(cubito.centro.x, cubito.centro.y, cubito.centro.z);

    const alambre = new THREE.LineSegments(aristasCubito, materialAlambre);
    alambre.scale.setScalar(geo.ladoCubito);
    pieza.add(alambre);

    const clave = cubito.centro.x + ',' + cubito.centro.y + ',' + cubito.centro.z;
    for (const pegatina of pegatinasPorCubito.get(clave) || []) {
      const cuadrito = crearCuadrito(THREE, pegatina, '', plano);
      // La pieza está en el centro del cubito: el cuadrito pasa a coordenadas locales de la pieza
      // (queda pegado a la cara del cubito, flotando apenas por delante, igual que en pegatinas.js).
      cuadrito.position.set(
        cuadrito.position.x - cubito.centro.x,
        cuadrito.position.y - cubito.centro.y,
        cuadrito.position.z - cubito.centro.z
      );
      cuadritos.push(cuadrito);
      pieza.add(cuadrito);
    }

    pieza.userData.home = { x: cubito.centro.x, y: cubito.centro.y, z: cubito.centro.z };
    pieza.userData.pos = { x: cubito.centro.x, y: cubito.centro.y, z: cubito.centro.z };
    pieza.userData.orient = [1, 0, 0, 0, 1, 0, 0, 0, 1]; // identidad (fila-major)
    grupo.add(pieza);
  }

  grupo.userData.cuadritos = cuadritos; // para inspeccionar los cuadritos montados en la escena
  // El botón «Letras» apaga SOLO la capa de letra de cada cuadrito (userData.esLetra): los rebordes
  // de color siguen visibles, incluso después de girar el cubo, porque cada capa viaja con su pieza.
  grupo.userData.fijarLetras = (visibles) => {
    for (const cuadrito of cuadritos) {
      for (const capa of cuadrito.children) {
        if (capa.userData && capa.userData.esLetra) capa.visible = visibles;
      }
    }
  };

  grupo.userData.liberar = () => {
    cajaMalla.geometry.dispose();
    cajaMalla.material.dispose();
    cajaCubito.dispose();
    aristasCubito.dispose();
    materialAlambre.dispose();
    plano.dispose(); // las texturas y materiales del caché siguen vivos para la próxima reconstrucción
    grupo.clear();
  };
  return grupo;
}
