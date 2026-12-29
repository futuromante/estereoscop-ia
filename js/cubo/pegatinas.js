// pegatinas.js — Letras flotantes y reborde de color por cuadrito del educubo (Paso 2 de 3).
// Para cada facelet del estado (estado-cubo.js) dibuja un cuadrito con su marco perimetral en el
// color de la cara y la letra de ese color flotando apenas por delante de la cara del cubito, para
// que se lea en estéreo sin z-fighting ni parpadeo entre ojos. La textura (reborde + letra con halo
// de alto contraste, legible también en anaglifo) es una CanvasTexture de alta resolución cacheada
// por (letra, color, tema): a lo sumo 12 texturas, nunca una por pegatina. Prácticas de legibilidad
// del Taller de poesía visual y de <estereo-vista>: tipografía bold, halo opuesto al color del
// glifo y alphaTest en lugar de transparencia difusa (sin semitransparencia que baila entre ojos).

import { estadoResuelto, pegatinasDeEstado } from './estado-cubo.js';

const LADO_TEXTURA = 256;
const MARGEN_FLOTACION = 0.05; // cuánto flota la letra por delante de la cara del cubito, en celdas
const LADO_CUADRITO = 0.9; // lado del cuadrito con reborde, en celdas (dentro del alambre del cubito)

// Rotación que orienta el plano (su normal local +Z) hacia la normal saliente de cada cara,
// con la letra derecha para el observador: arriba del mundo en F/B/L/R, -Z en U y +Z en D.
const ROTACIONES_CARA = [
  { x: -Math.PI / 2, y: 0 }, // 0 U (+Y)
  { x: Math.PI / 2, y: 0 }, //  1 D (−Y)
  { x: 0, y: 0 }, //            2 F (+Z)
  { x: 0, y: Math.PI }, //      3 B (−Z)
  { x: 0, y: -Math.PI / 2 }, // 4 L (−X)
  { x: 0, y: Math.PI / 2 } //   5 R (+X)
];

/** Tema efectivo del sitio: el declarado, o el resuelto de «auto» con prefers-color-scheme. */
function temaEfectivo() {
  const declarado = document.documentElement && document.documentElement.dataset
    ? document.documentElement.dataset.tema
    : '';
  if (declarado === 'claro' || declarado === 'oscuro') return declarado;
  const oscuro = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  return oscuro ? 'oscuro' : 'claro';
}

// Texturas y materiales compartidos por (letra, color, tema): se crean una vez por sesión del
// navegador y no se desechan al reconstruir el cubo (el mismo criterio de texturasLetras).
const texturas = new Map();
const materiales = new Map();

function texturaPegatina(THREE, letra, color, tema) {
  const clave = letra + '|' + color + '|' + tema;
  const guardada = texturas.get(clave);
  if (guardada) return guardada;

  const L = LADO_TEXTURA;
  const lienzo = document.createElement('canvas');
  lienzo.width = L;
  lienzo.height = L;
  const ctx = lienzo.getContext('2d');
  ctx.clearRect(0, 0, L, L);

  // Reborde: marco perimetral del cuadrito, en el color de la cara.
  const borde = 16;
  ctx.strokeStyle = color;
  ctx.lineWidth = borde * 2;
  ctx.strokeRect(borde, borde, L - borde * 2, L - borde * 2);

  // Letra del color, con halo de alto contraste opuesto (legible sobre fondo claro y oscuro,
  // y también en anaglifo rojo-cian: el halo aporta contraste de luminancia en ambos ojos).
  const halo = tema === 'oscuro' ? '#f4f0e6' : '#26231e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 148px sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = halo;
  ctx.lineWidth = 30;
  ctx.strokeText(letra, L / 2, L / 2 + 6);
  ctx.fillStyle = color;
  ctx.fillText(letra, L / 2, L / 2 + 6);

  const textura = new THREE.CanvasTexture(lienzo);
  if (THREE.SRGBColorSpace !== undefined) textura.colorSpace = THREE.SRGBColorSpace;
  textura.minFilter = THREE.LinearFilter;
  textura.magFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.needsUpdate = true;
  texturas.set(clave, textura);
  return textura;
}

function materialPegatina(THREE, letra, color, tema) {
  const clave = letra + '|' + color + '|' + tema;
  const guardada = materiales.get(clave);
  if (guardada) return guardada;
  // alphaTest con depthWrite: los píxeles del halo no llegan a mezclar transparencia, así los dos
  // ojos ven exactamente los mismos píxeles (cero parpadeo entre ojo izquierdo y derecho).
  const material = new THREE.MeshBasicMaterial({
    map: texturaPegatina(THREE, letra, color, tema),
    transparent: true,
    alphaTest: 0.35,
    depthWrite: true,
    side: THREE.FrontSide,
    toneMapped: false
  });
  materiales.set(clave, material);
  return material;
}

/** Un cuadrito individual (reborde + letra) para una pegatina del estado. La geometría del plano
 *  puede pasarse compartida (opciones de la escena de piezas rígidas); si no, se crea acá. El tema
 *  vacío resuelve el tema efectivo del sitio. */
export function crearCuadrito(THREE, pegatina, tema, planoCompartido) {
  const material = materialPegatina(THREE, pegatina.letra, pegatina.color, tema || temaEfectivo());
  const cuadrito = new THREE.Mesh(planoCompartido || new THREE.PlaneGeometry(1, 1), material);
  const rot = ROTACIONES_CARA[pegatina.cara];
  cuadrito.rotation.set(rot.x, rot.y, 0);
  const flotacion = 0.5 + MARGEN_FLOTACION;
  cuadrito.position.set(
    pegatina.cubito.x + pegatina.normal.x * flotacion,
    pegatina.cubito.y + pegatina.normal.y * flotacion,
    pegatina.cubito.z + pegatina.normal.z * flotacion
  );
  cuadrito.scale.setScalar(LADO_CUADRITO);
  return cuadrito;
}

/** Grupo three.js con el reborde y la letra de cada facelet del estado (3×3 por omisión). */
export function crearPegatinasCubo(THREE, opciones = {}) {
  const n = Number(opciones.n) === 2 ? 2 : 3;
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const tema = temaEfectivo();
  const estado = typeof opciones.estado === 'string' ? opciones.estado : estadoResuelto(n);
  const pegatinas = pegatinasDeEstado(estado, { idioma });

  const grupo = new THREE.Group();
  grupo.name = '__pegatinas-cubo';
  const plano = new THREE.PlaneGeometry(1, 1);

  for (const pegatina of pegatinas) {
    grupo.add(crearCuadrito(THREE, pegatina, tema, plano));
  }

  grupo.userData.liberar = () => {
    plano.dispose(); // las texturas y materiales del caché siguen vivos para la próxima reconstrucción
    grupo.clear();
  };
  return grupo;
}
