// pegatinas.js — Rebordes de color y letras flotantes por cuadrito del educubo (Pasos 2 y 3).
// Para cada facelet del estado (estado-cubo.js) dibuja DOS capas sobre la cara del cubito, ambas
// separables: el cuadrito con su marco perimetral en el color del facelet, y la letra de ese color
// flotando apenas por delante del reborde. El botón «Letras» oculta SOLO la capa de letras: los
// rebordes de color quedan visibles (no se vuelve al solo alambre), también después de girar el
// cubo, porque cada capa viaja pegada a su cubito en la escena de piezas rígidas (cubitos.js):
// la malla de letra lleva userData.esLetra = true y la escena apaga solo esas mallas. Cada capa es
// una CanvasTexture de alta resolución cacheada por (color|tema) los rebordes y por
// (letra|color|tema) las letras: a lo sumo 6 texturas de reborde y 12 de letra por tema, nunca una
// por pegatina, y no se desechan al reconstruir el cubo. Prácticas de legibilidad del Taller de
// poesía visual y de <estereo-vista>: tipografía bold que aprovecha el interior del reborde (grande
// para leerla en un celular), halo opuesto al color del glifo (contraste de luminancia en anaglifo)
// y alphaTest en lugar de transparencia difusa (sin semitransparencia que baila entre ojos).

import { estadoResuelto, pegatinasDeEstado } from './estado-cubo.js';

const LADO_TEXTURA = 256;
// Cuánto flota cada capa por delante de la cara del cubito, en celdas. La letra va por delante del
// reborde: planos separados sin z-fighting, y los dos ojos ven las mismas capas al mismo fondo.
const FLOTACION_REBORDE = 0.03;
const FLOTACION_LETRA = 0.05;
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

// Texturas y materiales compartidos: se crean una vez por sesión del navegador y no se desechan al
// reconstruir el cubo (el mismo criterio de texturasLetras). Los mapas viven por (color|tema) y
// (letra|color|tema): el estado mezclado reutiliza siempre las mismas texturas cacheadas.
const texturasReborde = new Map();
const texturasLetra = new Map();
const materialesReborde = new Map();
const materialesLetra = new Map();

function lienzoTextura(L) {
  const lienzo = document.createElement('canvas');
  lienzo.width = L;
  lienzo.height = L;
  const ctx = lienzo.getContext('2d');
  ctx.clearRect(0, 0, L, L);
  return ctx;
}

function texturaDe(THREE, ctx) {
  const textura = new THREE.CanvasTexture(ctx.canvas);
  if (THREE.SRGBColorSpace !== undefined) textura.colorSpace = THREE.SRGBColorSpace;
  textura.minFilter = THREE.LinearFilter;
  textura.magFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.needsUpdate = true;
  return textura;
}

/** Textura SOLO del reborde: marco perimetral del cuadrito en el color del facelet, interior vacío. */
function texturaReborde(THREE, color, tema) {
  const clave = color + '|' + tema;
  const guardada = texturasReborde.get(clave);
  if (guardada) return guardada;

  const L = LADO_TEXTURA;
  const ctx = lienzoTextura(L);
  const borde = 16;
  ctx.strokeStyle = color;
  ctx.lineWidth = borde * 2;
  ctx.strokeRect(borde, borde, L - borde * 2, L - borde * 2);

  const textura = texturaDe(THREE, ctx);
  texturasReborde.set(clave, textura);
  return textura;
}

/** Textura SOLO de la letra: el glifo del color con halo de alto contraste, resto transparente.
 *  La letra ocupa bien el interior del reborde (el anillo deja libre el 75 % central del lienzo). */
function texturaLetra(THREE, letra, color, tema) {
  const clave = letra + '|' + color + '|' + tema;
  const guardada = texturasLetra.get(clave);
  if (guardada) return guardada;

  const L = LADO_TEXTURA;
  const ctx = lienzoTextura(L);
  // Halo de alto contraste opuesto al color del glifo (legible sobre fondo claro y oscuro, y también
  // en anaglifo rojo-cian: el halo aporta contraste de luminancia en ambos ojos).
  const halo = tema === 'oscuro' ? '#f4f0e6' : '#26231e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 190px sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = halo;
  ctx.lineWidth = 32;
  ctx.strokeText(letra, L / 2, L / 2 + 8);
  ctx.fillStyle = color;
  ctx.fillText(letra, L / 2, L / 2 + 8);

  const textura = texturaDe(THREE, ctx);
  texturasLetra.set(clave, textura);
  return textura;
}

function materialDe(THREE, textura) {
  // alphaTest con depthWrite: los píxeles del halo no llegan a mezclar transparencia, así los dos
  // ojos ven exactamente los mismos píxeles (cero parpadeo entre ojo izquierdo y derecho).
  return new THREE.MeshBasicMaterial({
    map: textura,
    transparent: true,
    alphaTest: 0.35,
    depthWrite: true,
    side: THREE.FrontSide,
    toneMapped: false
  });
}

function materialReborde(THREE, color, tema) {
  const clave = color + '|' + tema;
  const guardada = materialesReborde.get(clave);
  if (guardada) return guardada;
  const material = materialDe(THREE, texturaReborde(THREE, color, tema));
  materialesReborde.set(clave, material);
  return material;
}

function materialLetra(THREE, letra, color, tema) {
  const clave = letra + '|' + color + '|' + tema;
  const guardada = materialesLetra.get(clave);
  if (guardada) return guardada;
  const material = materialDe(THREE, texturaLetra(THREE, letra, color, tema));
  materialesLetra.set(clave, material);
  return material;
}

/** Orienta y ubica una malla de cuadrito suelta sobre la cara de su pegatina: rotación de la cara,
 *  posición con la flotación dada (el plano de la cara del cubito está a 0,5 celdas) y escala. */
function colocar(mesh, pegatina, flotacion) {
  const rot = ROTACIONES_CARA[pegatina.cara];
  mesh.rotation.set(rot.x, rot.y, 0);
  mesh.position.set(
    pegatina.cubito.x + pegatina.normal.x * flotacion,
    pegatina.cubito.y + pegatina.normal.y * flotacion,
    pegatina.cubito.z + pegatina.normal.z * flotacion
  );
  mesh.scale.setScalar(LADO_CUADRITO);
}

/** Un cuadrito individual de una pegatina del estado, para la escena de piezas rígidas: grupo con
 *  las DOS capas separables, el reborde de color (siempre visible) y la letra flotante marcada con
 *  userData.esLetra = true (la que apaga el botón «Letras»). La rotación y la posición quedan en el
 *  grupo (cubitos.js lo pasa a coordenadas locales de su pieza sin tocar las capas) y la letra se
 *  corre apenas por delante del reborde con un offset local en Z. La geometría del plano puede
 *  pasarse compartida (la escena comparte una sola); si no, se crea acá. El tema vacío resuelve el
 *  tema efectivo del sitio. */
export function crearCuadrito(THREE, pegatina, tema, planoCompartido) {
  const temaResuelto = tema || temaEfectivo();
  const plano = planoCompartido || new THREE.PlaneGeometry(1, 1);
  const cuadrito = new THREE.Group();
  cuadrito.name = '__cuadrito';
  // Rotación y posición en el grupo (sin escala: la escala del cuadrito va en las capas, así el
  // offset Z de la letra queda en celdas y no se multiplica por el lado del cuadrito).
  const rot = ROTACIONES_CARA[pegatina.cara];
  cuadrito.rotation.set(rot.x, rot.y, 0);
  cuadrito.position.set(
    pegatina.cubito.x + pegatina.normal.x * (0.5 + FLOTACION_REBORDE),
    pegatina.cubito.y + pegatina.normal.y * (0.5 + FLOTACION_REBORDE),
    pegatina.cubito.z + pegatina.normal.z * (0.5 + FLOTACION_REBORDE)
  );

  const reborde = new THREE.Mesh(plano, materialReborde(THREE, pegatina.color, temaResuelto));
  reborde.scale.setScalar(LADO_CUADRITO);
  cuadrito.add(reborde);

  // La letra flota apenas por delante del reborde: el grupo ya está orientado a la cara, alcanza
  // con correrla sobre el Z local (diferencia de flotación, sin z-fighting entre las dos capas).
  const letra = new THREE.Mesh(plano, materialLetra(THREE, pegatina.letra, pegatina.color, temaResuelto));
  letra.scale.setScalar(LADO_CUADRITO);
  letra.position.z = FLOTACION_LETRA - FLOTACION_REBORDE;
  letra.userData.esLetra = true; // capa separable: el botón «Letras» apaga solo esta
  cuadrito.add(letra);

  cuadrito.userData.liberar = () => {
    if (!planoCompartido) plano.dispose();
    cuadrito.clear();
  };
  return cuadrito;
}

/** Grupo three.js con los rebordes y las letras de cada facelet del estado (3×3 por omisión).
 *  Dos subgrupos separables en grupo.userData: «rebordes» (siempre visibles) y «letras» (la que
 *  apaga el botón «Letras»). Escena suelta del Paso 2: la pestaña del cubo usa las piezas rígidas
 *  de cubitos.js, que montan el mismo cuadrito de dos capas con crearCuadrito. */
export function crearPegatinasCubo(THREE, opciones = {}) {
  const n = Number(opciones.n) === 2 ? 2 : 3;
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const tema = temaEfectivo();
  const estado = typeof opciones.estado === 'string' ? opciones.estado : estadoResuelto(n);
  const pegatinas = pegatinasDeEstado(estado, { idioma });

  const grupo = new THREE.Group();
  grupo.name = '__pegatinas-cubo';
  const subRebordes = new THREE.Group();
  subRebordes.name = '__rebordes-cubo';
  const subLetras = new THREE.Group();
  subLetras.name = '__letras-cubo';
  // Una sola geometría de plano por capa: las 54 pegatinas la comparten y liberar() la desecha una vez.
  const planoReborde = new THREE.PlaneGeometry(1, 1);
  const planoLetra = new THREE.PlaneGeometry(1, 1);

  for (const pegatina of pegatinas) {
    const cuadrito = new THREE.Mesh(planoReborde, materialReborde(THREE, pegatina.color, tema));
    colocar(cuadrito, pegatina, 0.5 + FLOTACION_REBORDE);
    subRebordes.add(cuadrito);

    const letrita = new THREE.Mesh(planoLetra, materialLetra(THREE, pegatina.letra, pegatina.color, tema));
    colocar(letrita, pegatina, 0.5 + FLOTACION_LETRA);
    letrita.userData.esLetra = true; // misma marca de capa separable que en crearCuadrito
    subLetras.add(letrita);
  }

  grupo.add(subRebordes, subLetras);
  grupo.userData.rebordes = subRebordes;
  grupo.userData.letras = subLetras;
  grupo.userData.liberar = () => {
    planoReborde.dispose(); // las texturas y materiales del caché siguen vivos para la próxima reconstrucción
    planoLetra.dispose();
    grupo.clear();
  };
  return grupo;
}
