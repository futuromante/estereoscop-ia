// Visor estéreo interactivo (F1): catálogo, órbita y zoom en vivo, modos estéreo con interfaz en estéreo, impresión y exportación.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cargarCatalogo, cargarModelo, completarCamara, urlLicencia, pieImpresion, combinarCatalogos, guardarMostrarNC, leerMostrarNC, etiquetaUso, type Catalogo, type Objeto, type LuzVisor } from './catalogo';
import { Visor3D, type Ojos } from './escena';
import { ajustarOjosCatalogo, aplicarSalidaOjosCatalogo } from './ojos-catalogo';
import { ControladorModo, esVisor } from './modo';
import { parametrosEstereo, parametrosSalida, estimarVistaFisica, rangoProfundidad, rangoVisible, bordeConParalaje, factorEncuadreBorde, medianaProfundidadVisible, limitarSalida, SUAVIZADO_SALIDA_MS, fovVerticalGrados, tanHAjustado, fovVerticalDesdeTanH, distanciaVistaInicial, distanciaMinimaLibre, distanciaSuperficie, type AjustesObjeto3D } from './camara';
import { AJUSTES_FOTO_INICIAL, camposAjustesVista, cerrarAjustesPorFicha, limitarAjustesFoto, type AjustesFoto } from './ajustes';
import { DUBOIS_ROJO_CIAN, DUBOIS_VERDE_MAGENTA } from './anaglifo';
import { armarDisposicion, dibujar, tocar, sobreInterfaz, corrimiento, valorDeDeslizadorEnX, xRelativaAlOjo, rectangulosElementosHud, elementoBajoPuntero, FUENTE, type Disposicion, type EstadoHud, type FilaFicha, type Ojo } from './hud';
import { calcularOpacidadesHud, proyectarCajaARect2D, type CoberturaHud, type Punto2D, type Rect2D } from './transparencia-hud';
import { acotarObjetivoPaneo, configurarInteraccion, esTeclaPaneo, pasoPaneo, type Vec3 } from './paneo';
import { puedeAcoplarCostado, esHojaInferior, acotarAlto, acotarAncho, leerFicha, guardarFicha, ALTO_LINEA, ojoDeCopia, desplazamientoTexteo, type EstadoFicha } from './ficha';
import { imprimir, TAMANOS, desplazamientoImpresionFoto, type Modo, type Tamano, type ResultadoImpresion } from './imprimir';
import { albedoMedio, cargarModelo3D, normalizar } from './fuentes/cargadores';
import { admitido, evaluarLicencia, type Veredicto } from './fuentes/compuerta';
import { camaraAutomatica, esPlano, esTerreno } from './fuentes/encuadre';
import { nivelar, recortarBase } from './fuentes/base-terreno';
import { resultadoAObjeto } from './fuentes/externo';
import { correspondeWikidata, reconstruirObjetoFoto } from './foto-objeto';
import { buscarEnWikidata } from './fuentes/wikidata';
import { crearFederacion, enlaceDirecto, idCanonico, leerEnlace } from './fuentes/federacion';
import { aGris, cortarTarjeta, pareceAnaglifo, separarAnaglifo, type Rect } from './fuentes/par-estereo';
import { validarParLocal } from './fuentes/validacion-local';
import { tieneVerificacionAnaglifoPendiente } from './fuentes/commons';
import { normalizarPar, recorteInicial, paresIguales, type ParRecorte } from './recorte-manual';
import { abrirModalRecorte } from './recorte-ui';
import { montarBuscador } from './fuentes/buscador';
import type { Adaptador } from './fuentes/adaptador';
import type { Parte, ResultadoNormalizado } from './fuentes/resultado';
import './estilo.css';

const MODOS: { id: Modo; nombre: string; corto: string }[] = [
  { id: 'mono', nombre: 'Mono', corto: 'Mono' },
  { id: 'cruzado', nombre: 'Cruzado', corto: 'Cruz.' },
  { id: 'paralelo', nombre: 'Paralelo', corto: 'Paral.' },
  { id: 'rojo-cian', nombre: 'Rojo/cian', corto: 'R/C' },
  { id: 'verde-magenta', nombre: 'Verde/magenta', corto: 'V/M' },
];
const SUGERENCIA: Record<Modo, string> = {
  mono: 'Arrastrá para girar · rueda o pellizco para acercar · E: ejes',
  cruzado: 'Cruzá la mirada: el ojo derecho mira la mitad izquierda. · E: ejes',
  paralelo: 'Mirada paralela: cada ojo mira su mitad (o usá un visor). · E: ejes',
  anaglifo: 'Anteojos de anaglifo (el visor usa la variante que pidas). · E: ejes',
  'rojo-cian': 'Anteojos rojo/cian: rojo en el ojo izquierdo. · E: ejes',
  'verde-magenta': 'Anteojos verde/magenta: verde en el ojo izquierdo. · E: ejes',
};
const fmt = (n: number, d = 1): string => n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#lienzo')!;
const v = new Visor3D(canvas);
v.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
/** MSAA del destino HDR en anaglifo. 4 es el valor histórico (igual que el par lateral). Se puede bajar porque cada ojo del anaglifo se renderiza a resolución completa. */
let muestrasAnaglifo = 0;
const camara = v.camara;

let catalogo: Catalogo; let indice = 0; let obj: Objeto;
type FormaFoto = 'anaglifo_rojo_cian' | 'tarjeta';
interface FotoAbierta {
  base: HTMLCanvasElement;
  r: ResultadoNormalizado;
  veredicto: Veredicto;
  bytes: number;
  corteAuto: ParRecorte | null;
  parActual: ParRecorte;
  formaOriginal: FormaFoto;
  confianzaAuto: number | null;
  W: number;
  H: number;
}
interface FotoRechazada {
  r: ResultadoNormalizado;
  veredicto: Veredicto;
  base: HTMLCanvasElement;
  W: number;
  H: number;
  bytes: number;
  corteAuto: null;
  mensaje: string;
}
/** Foto estéreo actualmente abierta en la escena (para el recorte manual). */
let fotoActual: FotoAbierta | null = null;
/** Última foto rechazada por el corte automático, rescatable con recorte manual. */
let fotoRechazada: FotoRechazada | null = null;
let modalRecorte: ReturnType<typeof abrirModalRecorte> | null = null;
/** Grupo de los dos planos de la foto montada, para liberar sus recursos al reemplazarlo. */
let grupoFotoActual: THREE.Group | null = null;
/** Catálogos crudos y estado del interruptor de piezas no comerciales (por defecto se muestran). */
let crudos: { libre: Catalogo; nc: Catalogo | null } = { libre: { version: '', objetos: [] }, nc: null };
let hayNC = 0; let mostrarNC = true;
const SOLO_LIBRE = import.meta.env.VITE_SOLO_LIBRE === '1';
/** Modo de exhibición a través del controlador único (capa 2). El visor no persiste el modo en
 *  localStorage: lee solo ?modo= de la URL (por omisión 'cruzado'), como siempre; la separación
 *  ocular y la convergencia calculadas por el motor se multiplican por los factores del controlador (1 = sin cambio). */
const modoUrl = q.get('modo');
const modoCtl = new ControladorModo({ persistir: false, almacenamiento: null, inicial: esVisor(modoUrl) ? modoUrl : 'cruzado' });
const paneles = { objetos: false, ficha: true, imprimir: false, ajustes: false };
/** Ajustes de la fase C para fotos estéreo: corrimiento del par (por foto, nunca se arrastra a la
 *  siguiente). Los ajustes de los objetos 3D (ventana y relieve) viven en modoCtl (ControladorModo,
 *  su estado único), igual que los factores de exhibición que se derivan de ellos. */
let ajustesFoto: AjustesFoto = { ...AJUSTES_FOTO_INICIAL };
const fichaEst: EstadoFicha = leerFicha(window.innerHeight || 800, window.innerWidth || 1200);
let paginaLista = 0, aviso = '', avisoHasta = 0;
const impresion: { modo: Modo; tamano: Tamano; ocupado: boolean } = { modo: modoCtl.modo, tamano: 'pantalla', ocupado: false };
let ojos: Ojos = { base: 0, convergencia: 1, tanH: 18 / 85, aspecto: 1.4, cerca: 0.1, lejos: 100 };
/** Suavizado exponencial (~180 ms) del VALOR DE CONTROL «Salir de la pantalla» y de la razón
 *  normalizada uMed de la mediana en (0, 1) (0 = frente, 1 = fondo). El suavizado vive en el
 *  CONTROL, NO en (base, 1/C): cada cuadro evalúa parametrosSalida sobre el rango del cuadro, así
 *  girar, acercar o alejar NUNCA deja la convergencia delante del objeto (C < zCercano), nunca
 *  excede el tope frontal y el encuadre (factor y ventana flotante) y el HUD salen del mismo
 *  resultado renderizado. Cambiar preset o mover la barra es suave (~180 ms) y el factor de
 *  encuadre se aplica SOLO a los ojos derivados de render (nunca a camara.position,
 *  controles.target ni controles.maxDistance), así al volver a salida = 0 la distancia y el zoom
 *  del usuario quedan exactamente intactos y el factor nunca se acumula. */
interface ControlSalidaSuave { salida: number; uMed: number | null; uMedValida: boolean }
let suaveControlSalida: ControlSalidaSuave | null = null;
let ultimoSuavizadoControl = 0;
let transicionSalidaActiva = false;
let dFrenteActual = 0;
let encuadreBordes = { factor: 1, ventanaFlotante: 0 };
/** Mediana de profundidad observada en el último recálculo del render (la misma que usa la
 *  pantalla): la reusan la impresión y la exportación vía ojosCatalogo() para coincidir. */
let zMedianaActual: number | null = null;

/** Suaviza el control hacia su objetivo y la razón uMed de la mediana con un exponencial de
 *  constante SUAVIZADO_SALIDA_MS (≈ 63 % en 180 ms); al converger fija el objetivo exacto.
 *  Si este cuadro no hubo mediana observable se conserva la última suavizada. Devuelve el
 *  control y la uMed con los que este cuadro debe evaluar parametrosSalida. */
function suavizarControlSalida(salidaObjetivo: number, uMedObjetivo: number | null): { salida: number; uMed: number | null } {
  const ahora = performance.now();
  const dt = Math.max(0, ahora - ultimoSuavizadoControl);
  ultimoSuavizadoControl = ahora;
  if (suaveControlSalida === null) {
    // Primer cuadro con salida > 0: el control nace en el objetivo, sin retraso.
    suaveControlSalida = { salida: salidaObjetivo, uMed: uMedObjetivo, uMedValida: uMedObjetivo !== null };
    transicionSalidaActiva = false;
    return { salida: salidaObjetivo, uMed: uMedObjetivo };
  }
  const previa = suaveControlSalida;
  const alpha = dt > 0 ? 1 - Math.exp(-dt / SUAVIZADO_SALIDA_MS) : 0;
  let salidaNueva = previa.salida + (salidaObjetivo - previa.salida) * alpha;
  if (Math.abs(salidaNueva - salidaObjetivo) <= 1e-6) salidaNueva = salidaObjetivo;
  let uMedNueva: number | null;
  if (uMedObjetivo !== null) {
    if (previa.uMedValida && previa.uMed !== null) {
      uMedNueva = previa.uMed + (uMedObjetivo - previa.uMed) * alpha;
      if (Math.abs(uMedNueva - uMedObjetivo) <= 1e-6) uMedNueva = uMedObjetivo;
    } else {
      uMedNueva = uMedObjetivo;
    }
  } else {
    uMedNueva = previa.uMedValida ? previa.uMed : null; // sin mediana observable: se conserva la última
  }
  suaveControlSalida = { salida: salidaNueva, uMed: uMedNueva, uMedValida: uMedNueva !== null };
  transicionSalidaActiva = salidaNueva !== salidaObjetivo || (uMedObjetivo !== null && uMedNueva !== uMedObjetivo);
  return { salida: salidaNueva, uMed: uMedNueva };
}

let rango = { zCercano: 1, zLejano: 2 };
let rangoCompleto = { zCercano: 1, zLejano: 2 };
let colocando = false;
let modoMover = false;
let objetivoBase = new THREE.Vector3();
let halfExtentsCaja = new THREE.Vector3();
let sucio = true, hudSucio = true, ultimoHud = 0, cargando = true, girando = false, secuencia = 0;
/** Solo versión web: lo instala el módulo de precarga. En unarchivo se elimina con el define de Vite. */
type ManejadorModelo = (o: Objeto, visor: Visor3D) => Promise<ArrayBuffer>;
let manejarCache: ManejadorModelo | null = null;
/** Solo versión web: pedidos hechos antes de instalar la precarga, para no repetirlos en la cola. */
let yaDescargados: Set<string> | undefined;

/** Tope de descarga para abrir una fuente ajena en línea, según el dispositivo: 25 MB en teléfonos o con ≤ 4 GB de memoria, 60 MB en el resto. */
const TOPE_EXTERNO_BYTES = ((): number => {
  const memoria = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const movil = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return (movil || (memoria !== undefined && memoria <= 4) ? 25 : 60) * 1024 * 1024;
})();
const TEXTO_TOPE = `Demasiado grande para la vista en línea en este dispositivo (tope ${Math.round(TOPE_EXTERNO_BYTES / 1048576)} MB).`;
/** Factores de las unidades que informan algunas fuentes a metros (escala del modelo). */
const FACTORES_UNIDAD: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };
/** Todas las fuentes salen del módulo único de federación. */
const adaptadoresFuentes: Adaptador[] = crearFederacion(fetch.bind(window));

export interface MedidaApertura {
  ms: number;
  bytes: number;
  triangulos: number;
  caja: { min: number[]; max: number[] };
  dentroDeVista: boolean;
  albedo: number;
  exageracion: number | null;
  baseRecortada: boolean;
}

// Lienzos de la interfaz por ojo (−1, 0, 1)
const huds = new Map<Ojo, { c: HTMLCanvasElement; t: THREE.CanvasTexture }>();
for (const ojo of [-1, 0, 1] as Ojo[]) {
  const c = document.createElement('canvas');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.premultiplyAlpha = false;
  huds.set(ojo, { c, t });
}
const medidor = document.createElement('canvas').getContext('2d')!;
const medir = (t: string, tam: number, negrita = false): number => { medidor.font = `${negrita ? '600 ' : ''}${tam}px ${FUENTE}`; return medidor.measureText(t).width; };
let disp: Disposicion;

// Toques del HUD sobre el canvas. Los escuchas se registran ANTES de crear OrbitControls: en el
// mismo elemento los oyentes corren en orden de registro, y así el HUD puede frenar la órbita con
// stopImmediatePropagation antes de que el control la empiece (botones, paneles y deslizadores).
/** Deslizador en arrastre: la acción del ítem ('deslizar:<campo>'), la mitad de la pantalla donde
 *  empezó el gesto ('izq' | 'der' en modos dobles, 'unica' en mono y anaglifo) y el ojo de esa
 *  mitad. La mitad y el ojo quedan fijados en el pointerdown: si el puntero cruza la mitad de la
 *  pantalla durante el arrastre, el valor no salta al ojo de la otra mitad (satura en el riel). */
let arrastrandoDeslizador: { accion: string; mitad: 'izq' | 'der' | 'unica'; ojo: Ojo } | null = null;
// Tanda 4: transparencia del HUD cuando el objeto 3D o la foto queda debajo de botones y paneles.
// `hudActivoId` es el botón o panel bajo el puntero (mouse) o el último toque (táctil: se mantiene
// activo 1500 ms o hasta otro toque) y recupera opacidad 1. `opacidadesHud` es el mapa único que se
// pasa a dibujar() para los dos ojos; `coberturaHud` cachea lo que cubre al HUD por ojo.
let hudActivoId: string | null = null;
let hudActivoHasta = 0; // performance.now() hasta el que un toque táctil mantiene su elemento activo (0 = sin temporizador)
let opacidadesHud: Record<string, number> = {};
let coberturaHud: CoberturaHud | null = null;
const COBERTURA_VACIA: CoberturaHud = { tipo: 'puntos', puntosPorOjo: [[], []] };

/** Marca el elemento activo del HUD (hover con mouse o toque). Solo marca hudSucio cuando cambió:
 *  mover el puntero dentro del mismo elemento no recalcula ni redibuja nada. */
function marcarHudActivo(id: string | null, tactil = false): void {
  const cambio = hudActivoId !== id;
  hudActivoId = id;
  hudActivoHasta = id && tactil ? performance.now() + 1500 : 0;
  if (cambio) hudSucio = true;
}
canvas.addEventListener('pointerdown', (ev) => {
  if (!disp) return;
  const p = ubicar(ev);
  const it = tocar(disp, p.x, p.y, p.ojo);
  if (it?.tipo === 'deslizador' && it.accion) {
    ev.stopImmediatePropagation(); ev.preventDefault();
    // Mitad y ojo fijados al empezar el gesto: el arrastre no cambia de ojo aunque el puntero
    // cruce la mitad de la pantalla (el valor solo satura en el extremo del riel).
    const r = canvas.getBoundingClientRect();
    const { ew } = tam(); const doble = modoCtl.modo === 'cruzado' || modoCtl.modo === 'paralelo';
    const xVista = ev.clientX - r.left;
    arrastrandoDeslizador = { accion: it.accion, mitad: doble ? (xVista >= ew ? 'der' : 'izq') : 'unica', ojo: p.ojo };
    marcarHudActivo(elementoBajoPuntero(disp, p.x, p.y, p.ojo), ev.pointerType === 'touch'); // el panel del deslizador vuelve a opacidad 1
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* sin captura: igual funciona dentro del lienzo */ }
    deslizarA(ev);
    return;
  }
  if (it?.accion) {
    ev.stopImmediatePropagation(); ev.preventDefault();
    // El id activo sale de elementoBajoPuntero: un botón interno de un panel marca al panel entero
    // (los botones internos no llevan opacidad propia); uno suelto, su acción.
    marcarHudActivo(elementoBajoPuntero(disp, p.x, p.y, p.ojo), ev.pointerType === 'touch'); // toque: el elemento queda legible 1500 ms
    void accion(it.accion);
    return;
  }
  if (sobreInterfaz(disp, p.x, p.y, p.ojo)) {
    ev.stopImmediatePropagation(); ev.preventDefault();
    marcarHudActivo(elementoBajoPuntero(disp, p.x, p.y, p.ojo), ev.pointerType === 'touch');
  }
}, { capture: true });
canvas.addEventListener('pointermove', (ev) => {
  if (!disp) return;
  if (arrastrandoDeslizador) { deslizarA(ev); return; }
  const p = ubicar(ev);
  if (ev.pointerType !== 'touch') marcarHudActivo(elementoBajoPuntero(disp, p.x, p.y, p.ojo)); // mouse o lápiz: hover al vuelo
  if (tocar(disp, p.x, p.y, p.ojo)) canvas.style.cursor = 'pointer';
  else canvas.style.cursor = (Boolean(obj?.externo?.foto) || modoMover) ? 'move' : 'grab';
}, { capture: true });
canvas.addEventListener('pointerleave', (ev) => {
  if (ev.pointerType !== 'touch') marcarHudActivo(null); // el toque táctil conserva su temporizador aunque el dedo levante
});
const soltarDeslizador = (ev: PointerEvent): void => {
  if (!arrastrandoDeslizador) return;
  arrastrandoDeslizador = null;
  try { canvas.releasePointerCapture(ev.pointerId); } catch { /* la captura ya se soltó sola */ }
  sucio = true; hudSucio = true;
};
canvas.addEventListener('pointerup', soltarDeslizador, { capture: true });
canvas.addEventListener('pointercancel', soltarDeslizador, { capture: true });
/** Aplica al estado el valor del deslizador activo para la X del evento, siempre relativa a la
 *  mitad y al ojo donde empezó el arrastre: si el puntero cruza la mitad de la pantalla en modo
 *  doble, `xRelativaAlOjo` sigue calculando contra la mitad original y el valor solo satura en el
 *  extremo del riel (mínimo o máximo), sin saltar al otro extremo. */
function deslizarA(ev: PointerEvent): void {
  const arrastre = arrastrandoDeslizador;
  if (!arrastre || !disp) return;
  const it = disp.items.find((i) => i.tipo === 'deslizador' && i.accion === arrastre.accion);
  if (!it) { arrastrandoDeslizador = null; return; }
  const r = canvas.getBoundingClientRect();
  const xOjo = xRelativaAlOjo(ev.clientX, r.left, tam().ew, arrastre.mitad);
  // Las mismas profundidades activas que usa el dibujo y el hit-test: el riel visible y el valor
  // calculado al arrastrar coinciden en todos los modos.
  fijarAjuste(arrastre.accion.split(':')[1] ?? '', valorDeDeslizadorEnX(it, xOjo, arrastre.ojo, disp.ancho, disp.profundidades));
}

const controles = new OrbitControls(camara, canvas);
controles.enableDamping = q.get('prueba') !== '1'; controles.dampingFactor = 0.12; controles.screenSpacePanning = true;
controles.addEventListener('change', () => {
  if (!colocando) {
    noEntrarEnElObjeto();
    aplicarLimitePaneo();
  }
  sucio = true;
});
controles.addEventListener('start', () => { girando = true; });
controles.addEventListener('end', () => { girando = false; sucio = true; hudSucio = true; });
aplicarModoInteraccion();

function ventana(): { W: number; H: number } {
  const vv = window.visualViewport;
  return { W: Math.max(1, Math.round(vv?.width ?? window.innerWidth)), H: Math.max(1, Math.round(vv?.height ?? window.innerHeight)) };
}

function medidaEscena(): { W: number; H: number } {
  const caja = document.getElementById('escena')!.getBoundingClientRect();
  return { W: Math.max(1, Math.round(caja.width)), H: Math.max(1, Math.round(caja.height)) };
}

function ajustarLienzo(): void {
  const { W, H } = medidaEscena();
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  v.renderer.setSize(W, H, false);
}

function tam(): { W: number; H: number; doble: boolean; ew: number } {
  const { W, H } = medidaEscena(); const modo = modoCtl.modo; const doble = modo === 'cruzado' || modo === 'paralelo';
  return { W, H, doble, ew: doble ? Math.floor(W / 2) : W };
}

function colocarEnEjeBlender(distancia: number, posicionExacta?: [number, number, number] | number[]): void {
  const cb = obj.camara_blender, c = cb.centro;
  camara.up.set(0, 1, 0);
  const adelante = new THREE.Vector3().fromArray(c.adelante);
  const objetivo = new THREE.Vector3().fromArray(c.posicion).addScaledVector(adelante, cb.distancia);
  if (posicionExacta) camara.position.fromArray(posicionExacta);
  else camara.position.copy(objetivo).addScaledVector(adelante, -distancia);
  controles.target.copy(objetivo); objetivoBase.copy(objetivo); camara.lookAt(objetivo);
  colocando = true; // las colocaciones programáticas (vista Blender, inicial) no pasan por el freno de superficie
  controles.minDistance = distanciaMinimaLibre(v.diagonal);
  controles.maxDistance = Math.max(cb.distancia * 6, distancia * 2);
  controles.update(); colocando = false; sucio = true; hudSucio = true;
}

/** Encuadre del render de Blender (botón «Vista Blender», impresión y exportación no cambian). */
function vistaBlender(): void {
  colocarEnEjeBlender(obj.camara_blender.distancia, obj.camara_blender.centro.posicion);
}

/** Primera vista: el objeto se ve a un tercio del tamaño del encuadre de Blender (cámara 3× más lejos). */
function vistaInicial(): void {
  colocarEnEjeBlender(distanciaVistaInicial(obj.camara_blender.distancia));
}

function tanHCatalogo(): number {
  const cb = obj.camara_blender;
  return cb.sensor_mm / 2 / cb.lente_mm;
}

/** Ojos con el tanH fijo del catálogo (impresión y exportación a Blender: no cambian con la ventana).
 *  Con los mismos ajustes de la fase C que la pantalla: en objetos 3D la base y la convergencia
 *  llevan los factores de relieve y ventana; en fotos el par se maneja como siempre (base 0). */
function ojosCatalogo(): Ojos {
  const { H, ew, doble } = tam(); const cb = obj.camara_blender;
  const tanH = tanHCatalogo(), aspecto = ew / H;
  const reglas = { disparidadMax: cb.disparidad_max_fraccion_ancho, margenVentana: cb.margen_ventana };
  const salida = limitarSalida(modoCtl.salida);
  // El ancho CSS es el del LIENZO COMPLETO (en paralelo/cruzado, el de los dos ojos): el mismo
  // dato que usa la pantalla, para que impresión y exportación coincidan con el Visor.
  const vistaFisica = estimarVistaFisica({ anchoCss: canvas.clientWidth || (doble ? ew * 2 : ew), altoCss: H, dpr: v.renderer.getPixelRatio(), modo: modoCtl.modo });
  const p = salida > 0 && !obj.externo?.foto
    ? parametrosSalida(rangoCompleto.zCercano, rangoCompleto.zLejano, tanH, salida, vistaFisica, reglas, zMedianaActual)
    : parametrosEstereo(rangoCompleto.zCercano, rangoCompleto.zLejano, tanH, reglas);
  const baseOjos = { base: p.base, convergencia: p.convergencia, tanH, aspecto, cerca: Math.min(v.diagonal * 0.02, rangoCompleto.zCercano * 0.5), lejos: rangoCompleto.zLejano + v.diagonal * 4 };
  // Con salida > 0 manda parametrosSalida sobre el rango completo; con salida === 0 se conservan
  // exactamente los factores de ventana y relieve de siempre (impresión y exportación idénticas).
  const conSalida = aplicarSalidaOjosCatalogo(baseOjos, salida, p);
  const fact = salida > 0 && !obj.externo?.foto
    ? { separacion: 1, convergencia: 1 }
    : modoCtl.factoresObjeto(rangoCompleto.zCercano, rangoCompleto.zLejano, p.convergencia);
  return ajustarOjosCatalogo(conSalida, Boolean(obj.externo?.foto), camara.position.distanceTo(controles.target), fact);
}

/** Factor de encuadre suavizado y franja de ventana flotante vigentes (solo derivados de render). */
let factorEncuadreActual = 1;
let ventanaFlotanteActual = 0;

function actualizarEstereo(): void {
  const { H, ew, doble } = tam(); const cb = obj.camara_blender;
  const aspecto = ew / H;
  const [rw, rh] = cb.resolucion_por_vista_px;
  const tanH = tanHAjustado(tanHCatalogo(), rw / rh, aspecto);
  const reglas = { disparidadMax: cb.disparidad_max_fraccion_ancho, margenVentana: cb.margen_ventana };
  const salida = limitarSalida(modoCtl.salida);
  // El ancho CSS es el del LIENZO COMPLETO (en paralelo/cruzado, el de los dos ojos): `ew` es el
  // ancho de UN ojo y estimarVistaFisica vuelve a dividirlo por 2 en paralelo/cruzado (igual que
  // hace Educubo con el ancho completo de su contenedor).
  const vistaFisica = estimarVistaFisica({ anchoCss: canvas.clientWidth || (doble ? ew * 2 : ew), altoCss: H, dpr: v.renderer.getPixelRatio(), modo: modoCtl.modo });
  camara.updateMatrixWorld();
  const adelante = new THREE.Vector3(); camara.getWorldDirection(adelante);
  const derecha = new THREE.Vector3().setFromMatrixColumn(camara.matrixWorld, 0).normalize();
  const arriba = new THREE.Vector3().setFromMatrixColumn(camara.matrixWorld, 1).normalize();
  const camPos = camara.position.toArray() as [number, number, number];
  const adelanteA = adelante.toArray() as [number, number, number];
  const derechaA = derecha.toArray() as [number, number, number];
  const arribaA = arriba.toArray() as [number, number, number];
  const puntos = girando ? v.muestra : v.puntos;
  // Impresión y exportación siguen con el rango completo, como antes del zoom libre.
  rangoCompleto = rangoProfundidad(puntos, camPos, adelanteA, v.diagonal * 1e-3);
  // Solo cuentan los puntos que se ven: con el zoom libre la cámara puede quedar con parte del objeto al costado.
  rango = rangoVisible(puntos, camPos, adelanteA, derechaA, arribaA, tanH, tanH / aspecto, v.diagonal * 1e-3);

  let pBase: number;
  if (salida > 0 && !obj.externo?.foto) {
    // Anti-reset: se suaviza el VALOR DE CONTROL (y la razón uMed de la mediana) y parametrosSalida
    // se evalúa SIEMPRE sobre el rango visible ACTUAL de este cuadro, así girar, acercar o alejar
    // nunca deja la convergencia delante del objeto ni excede el tope frontal, y el encuadre
    // (factor y ventana flotante) y el HUD salen del mismo resultado renderizado. Con salida > 0
    // manda salida: ventana y relieve quedan respetados en el estado y se aplican íntegramente al
    // volver a salida === 0.
    const tanV = tanH / aspecto;
    const zMediana = medianaProfundidadVisible(puntos, camPos, adelanteA, derechaA, arribaA, tanH, tanV, v.diagonal * 1e-3);
    zMedianaActual = zMediana;
    // Razón normalizada de la mediana en (0, 1): 0 = frente, 1 = fondo. Se suaviza para que la
    // mediana no salte al girar; sin mediana observable se conserva la última. La uMed es relativa
    // al rango de CADA cuadro, así al reconstruirla sigue al rango actual.
    const invCercR = 1 / rango.zCercano;
    const invLejR = 1 / Math.max(rango.zLejano, rango.zCercano * 1.05);
    let uMed: number | null = null;
    if (zMediana !== null) {
      const u = (invCercR - 1 / zMediana) / (invCercR - invLejR);
      if (u > 0 && u < 1) uMed = u;
    }
    const { salida: salidaSuave, uMed: uMedSuave } = suavizarControlSalida(salida, uMed);
    const zMedSuavizada = uMedSuave !== null ? 1 / (invCercR - uMedSuave * (invCercR - invLejR)) : null;
    const par = parametrosSalida(rango.zCercano, rango.zLejano, tanH, salidaSuave, vistaFisica, reglas, zMedSuavizada);
    const bk = par.base * par.k, invC = 1 / par.convergencia;
    const paso = Math.max(1, Math.ceil(puntos.length / 3 / 4000));
    let maxBorde = 0;
    for (let i = 0; i + 2 < puntos.length; i += 3 * paso) {
      const x = puntos[i] - camPos[0], y = puntos[i + 1] - camPos[1], z = puntos[i + 2] - camPos[2];
      const prof = x * adelanteA[0] + y * adelanteA[1] + z * adelanteA[2];
      if (prof <= 0) continue;
      const lx = x * derechaA[0] + y * derechaA[1] + z * derechaA[2];
      const ly = x * arribaA[0] + y * arribaA[1] + z * arribaA[2];
      // Margen holgado (1,6): no se descartan puntos cerca del borde, que son justamente los que
      // definen la violación de ventana con paralaje negativa.
      if (Math.abs(lx) > prof * tanH * 1.6 || Math.abs(ly) > prof * tanV * 1.6) continue;
      const b = bordeConParalaje(lx, prof, bk * (invC - 1 / prof), tanH);
      if (b > maxBorde) maxBorde = b;
    }
    // El factor y la ventana flotante salen del MISMO par renderizado: con el control suavizado,
    // mover la barra o cambiar de preset los mueve suaves, y un giro o zoom los mantiene
    // alineados con el render (sin suavizado extra que los desincronice del frustum).
    encuadreBordes = factorEncuadreBorde(maxBorde);
    pBase = par.base;
    factorEncuadreActual = encuadreBordes.factor;
    ventanaFlotanteActual = encuadreBordes.ventanaFlotante;
    dFrenteActual = par.dFrente ?? 0;
    ojos = { base: par.base, convergencia: par.convergencia, tanH, aspecto, cerca: Math.min(v.diagonal * 0.02, rango.zCercano * 0.5), lejos: rango.zLejano + v.diagonal * 4 };
  } else {
    const p = parametrosEstereo(rango.zCercano, rango.zLejano, tanH, reglas);
    pBase = p.base;
    // Ajustes viejos (ventana y relieve) como factores de exhibición: con los neutros son (1, 1)
    // y el resultado es 100 % idéntico al anterior. En fotos no aplican.
    if (!obj.externo?.foto) modoCtl.aplicarAjustesObjeto(rango.zCercano, rango.zLejano, p.convergencia);
    ojos = { base: p.base * modoCtl.separacion, convergencia: p.convergencia * modoCtl.convergencia, tanH, aspecto, cerca: Math.min(v.diagonal * 0.02, rango.zCercano * 0.5), lejos: rango.zLejano + v.diagonal * 4 };
    // Al volver a salida === 0 se restaura exactamente el estado del usuario, sin factor acumulado.
    suaveControlSalida = null; ultimoSuavizadoControl = 0; transicionSalidaActiva = false;
    zMedianaActual = null;
    factorEncuadreActual = 1; ventanaFlotanteActual = 0; encuadreBordes = { factor: 1, ventanaFlotante: 0 };
    dFrenteActual = 0;
  }
  // Fotos estéreo reales: la disparidad ya está en las fotos; las cámaras no se separan y no se gira.
  aplicarModoInteraccion();
  if (obj.externo?.foto) { ojos.base = 0; ojos.convergencia = camara.position.distanceTo(controles.target); aplicarCorrimientoFoto(); }
  // La base ya sale del rango de profundidad (disparidad ≤ tope): al acercarse se achica sola. Acá solo se mide cuánto.
  const dist = camara.position.distanceTo(controles.target);
  if (dist < cb.distancia * 0.98 && !obj.externo?.foto) {
    const ref = controles.target.clone().addScaledVector(adelante, -cb.distancia);
    const rRef = rangoVisible(puntos, ref.toArray() as [number, number, number], adelanteA, derechaA, arribaA, tanH, tanH / aspecto, v.diagonal * 1e-3);
    const pRef = parametrosEstereo(rRef.zCercano, rRef.zLejano, tanH, reglas);
    // Relativa a la distancia: acercarse «achicando al observador» en proporción da 100 %; lo que baja de ahí es reducción extra.
    escalaObservador = pRef.base > 0 && dist > 0 ? Math.min(1, (pBase / dist) / (pRef.base / cb.distancia)) : 1;
  } else escalaObservador = 1;
  camara.aspect = aspecto; camara.fov = fovVerticalDesdeTanH(tanH, aspecto); camara.near = ojos.cerca; camara.far = ojos.lejos; camara.updateProjectionMatrix();
}

/** Corre los dos planos de la foto montada según los ajustes de corrimiento del par (simétrico: cada
 *  ojo la mitad, hacia afuera; con ajustes neutros los planos quedan exactamente donde estaban). Por
 *  omisión centra los planos en (0, 0) cuando el modo de pantalla es mono (su única vista es el ojo
 *  0, que ve la capa 1, y un corrimiento activo correría la foto entera); al salir de mono hacia
 *  cualquier modo estéreo vuelve el corrimiento guardado en ajustesFoto. La impresión pasa el mono
 *  explícito. Idempotente: actualizarEstereo lo llama en cada recálculo. Sin foto montada no hace
 *  nada. */
function aplicarCorrimientoFoto(mono: boolean = modoCtl.modo === 'mono'): void {
  const grupo = grupoFotoActual;
  if (!grupo) return;
  const planos: THREE.Mesh[] = [];
  grupo.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) planos.push(m); });
  if (planos.length !== 2) return;
  for (const plano of planos) {
    // Capa 1 = ojo izquierdo (máscara 2), capa 2 = ojo derecho (máscara 4): lo monta aplicarFotoEnEscena.
    const ojo: -1 | 0 | 1 = (plano.layers.mask & 2) !== 0 ? -1 : (plano.layers.mask & 4) !== 0 ? 1 : 0;
    // El ancho del desplazamiento es el del plano montado (el recorte manual puede cambiar el aspecto).
    const ancho = (plano.geometry as THREE.PlaneGeometry).parameters.width;
    const d = desplazamientoImpresionFoto(ojo, ajustesFoto, ancho, mono);
    plano.position.x = d.dx;
    plano.position.y = d.dy;
  }
}

/** Fija un ajuste por nombre de campo (ventana, relieve, salida, corrimientoH, corrimientoV),
 *  acotado con su limitador; en fotos corre los planos al momento. Usado por los deslizadores del
 *  HUD y por «accion». Los ajustes de objetos 3D (ventana, relieve, salida) viven en modoCtl. */
function fijarAjuste(campo: string, valor: number): void {
  if (campo === 'ventana') modoCtl.setVentana(valor);
  else if (campo === 'relieve') modoCtl.setRelieve(valor);
  else if (campo === 'salida') modoCtl.setSalida(valor);
  else if (campo === 'corrimientoH') { ajustesFoto = limitarAjustesFoto({ ...ajustesFoto, corrimientoH: valor }); aplicarCorrimientoFoto(); }
  else if (campo === 'corrimientoV') { ajustesFoto = limitarAjustesFoto({ ...ajustesFoto, corrimientoV: valor }); aplicarCorrimientoFoto(); }
  else return;
  sucio = true; hudSucio = true;
}

/** Al acercarse, la cámara se frena antes de la superficie (cilindro de puntos sobre el eje de mirada), con un margen chico. */
function noEntrarEnElObjeto(): void {
  if (!v.modelo) return;
  const d = camara.position.clone().sub(controles.target); const dist = d.length(); if (!(dist > 0)) return;
  d.divideScalar(dist);
  const puntos = v.muestra.length ? v.muestra : v.puntos;
  const s = distanciaSuperficie(puntos, controles.target.toArray() as [number, number, number], d.toArray() as [number, number, number], v.diagonal * 0.03);
  const limite = Math.max(distanciaMinimaLibre(v.diagonal), s + v.diagonal * 0.02);
  if (dist < limite) camara.position.copy(controles.target).addScaledVector(d, limite);
}

/** Configura OrbitControls según el tipo de pieza (foto o 3D) y el modo «Mover». */
function aplicarModoInteraccion(): void {
  const cfg = configurarInteraccion(Boolean(obj?.externo?.foto), modoMover);
  controles.enableRotate = cfg.enableRotate;
  controles.enablePan = cfg.enablePan;
  controles.mouseButtons = {
    LEFT: cfg.mouseLeft === 'pan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: cfg.mouseRight === 'pan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
  };
  controles.touches = {
    ONE: cfg.touchOne === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
    TWO: cfg.touchTwo === 'dolly-pan' ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE,
  };
}

/** Guarda los semiejes de la caja del modelo actual para acotar el paneo. */
function actualizarCajaModelo(): void {
  if (!v.modelo) { halfExtentsCaja.set(0, 0, 0); return; }
  const caja = new THREE.Box3().setFromObject(v.modelo);
  if (caja.isEmpty()) { halfExtentsCaja.set(0, 0, 0); return; }
  const tamano = caja.getSize(new THREE.Vector3());
  halfExtentsCaja.set(tamano.x / 2, tamano.y / 2, tamano.z / 2);
}

/** Bases y semiejes visibles de la cámara actual, para acotar y desplazar el paneo. */
function datosPaneo(): { derecha: Vec3; arriba: Vec3; adelante: Vec3; distancia: number; visX: number; visY: number } | null {
  if (!obj || !v.modelo) return null;
  camara.updateMatrixWorld();
  const derecha = new THREE.Vector3().setFromMatrixColumn(camara.matrixWorld, 0).normalize();
  const arriba = new THREE.Vector3().setFromMatrixColumn(camara.matrixWorld, 1).normalize();
  const adelante = new THREE.Vector3(); camara.getWorldDirection(adelante);
  const distancia = camara.position.distanceTo(controles.target);
  const aspecto = Math.max(camara.aspect || 1, 1e-6);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camara.fov * 0.5));
  const tanH = tanV * aspecto;
  return {
    derecha: derecha.toArray() as Vec3,
    arriba: arriba.toArray() as Vec3,
    adelante: adelante.toArray() as Vec3,
    distancia,
    visX: distancia * tanH,
    visY: distancia * (tanH / aspecto),
  };
}

/** Corrige target y posición de cámara con el mismo delta para no salir del límite de paneo. */
function aplicarLimitePaneo(): void {
  const d = datosPaneo();
  if (!d) return;
  const r = acotarObjetivoPaneo(
    objetivoBase.toArray() as Vec3,
    controles.target.toArray() as Vec3,
    halfExtentsCaja.toArray() as Vec3,
    d.derecha, d.arriba, d.adelante,
    d.distancia, d.visX, d.visY,
  );
  const [dx, dy, dz] = r.delta;
  if (dx === 0 && dy === 0 && dz === 0) return;
  controles.target.x += dx; controles.target.y += dy; controles.target.z += dz;
  camara.position.x += dx; camara.position.y += dy; camara.position.z += dz;
}

/** Paneo con Shift + flechas: mueve cámara y objetivo y vuelve a aplicar el límite. */
function panearConTeclado(tecla: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): void {
  const d = datosPaneo();
  if (!d) return;
  const paso = pasoPaneo(tecla, d.derecha, d.arriba, d.visX, d.visY);
  camara.position.x += paso[0]; camara.position.y += paso[1]; camara.position.z += paso[2];
  controles.target.x += paso[0]; controles.target.y += paso[1]; controles.target.z += paso[2];
  aplicarLimitePaneo();
  controles.update();
  sucio = true; hudSucio = true;
}

/** Escala del observador: base/distancia actual respecto de la que tendría a la distancia de Blender en la misma dirección (1 = sin reducir). */
let escalaObservador = 1;

function vistaActual(): { az: number; el: number; dist: number; esBlender: boolean } {
  const d = camara.position.clone().sub(controles.target); const dist = d.length();
  const az = THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z)), el = THREE.MathUtils.radToDeg(Math.asin(d.y / dist));
  const pb = new THREE.Vector3().fromArray(obj.camara_blender.centro.posicion);
  return { az, el, dist, esBlender: pb.distanceTo(camara.position) < obj.camara_blender.distancia * 1e-3 };
}

function filasFicha(): FilaFicha[] {
  const va = vistaActual(), cb = obj.camara_blender;
  const luces = obj.luz?.luces?.map((l) => l.nombre).join(' + ') || 'sin datos';
  const uso = etiquetaUso(obj);
  const externo = obj.externo;
  const filas: FilaFicha[] = [
    ...(uso ? [{ etiqueta: 'USO', valor: uso, nivelValor: 'titulo' as const }] : []),
    ...(obj.puntero ? [{ etiqueta: 'ORIGEN', valor: 'En vivo desde la fuente (' + obj.puntero.adaptador + '); este visor no guarda copia', enlace: obj.puntero.url_origen, nivelValor: 'etiqueta' as const, envolver: true }] : []),
    { etiqueta: 'OBJETO', valor: obj.objeto ?? obj.titulo },
    { etiqueta: 'AUTOR', valor: obj.autor },
    ...(externo?.institucion ? [{ etiqueta: 'INSTITUCIÓN', valor: externo.institucion }] : []),
    ...(externo?.fecha ? [{ etiqueta: 'FECHA', valor: externo.fecha }] : []),
    ...(externo?.wikidata ? [{ etiqueta: 'WIKIDATA', valor: `${externo.wikidata.etiqueta}: ${externo.wikidata.descripcion} (${externo.wikidata.id})`, enlace: externo.wikidata.url, nivelValor: 'etiqueta' as const, envolver: true }] : []),
    ...(externo?.animaciones ? [{ etiqueta: 'ANIMACIÓN', valor: `Trae ${externo.animaciones} clip${externo.animaciones === 1 ? '' : 's'} de animación (el visor no los reproduce).`, nivelValor: 'etiqueta' as const, envolver: true }] : []),
    ...(externo?.descripcion ? [{ etiqueta: 'DESCRIPCIÓN', valor: externo.descripcion, nivelValor: 'etiqueta' as const, envolver: true }] : []),
    { etiqueta: 'LICENCIA', valor: obj.licencia.nombre, enlace: obj.licencia.urls?.[0] },
    { etiqueta: 'CRÉDITO', valor: obj.atribucion.texto, nivelValor: 'etiqueta', envolver: true },
  ];
  if (obj.atribucion.nota) filas.push({ etiqueta: 'NOTA', valor: obj.atribucion.nota, nivelValor: 'etiqueta', envolver: true });
  for (const a of obj.atribucion.avisos_marca ?? []) filas.push({ etiqueta: 'AVISO', valor: a, nivelValor: 'etiqueta', envolver: true });
  filas.push(
    { etiqueta: 'VISTA', valor: `Azim. ${fmt(Math.round(va.az) + 0, 0)}° · elev. ${fmt(Math.round(va.el) + 0, 0)}° · ${cb.lente_mm} mm${va.esBlender ? ' (vista Blender)' : ''}` },
    externo?.foto ? { etiqueta: 'ESTÉREO', valor: 'Foto estéreo real: la profundidad viene de las dos tomas originales (el visor no separa cámaras).' } : { etiqueta: 'ESTÉREO', valor: `base ${fmt((100 * ojos.base) / va.dist, 2)} % de la dist. · disparidad 0 a ${fmt(cb.disparidad_max_fraccion_ancho * 100, 1)} %${textoEscala() ? ' · ' + textoEscala() : ''}` },
    { etiqueta: 'LUZ', valor: obj.luz?.visor?.descripcion ?? `${luces} (aproximación WebGL del render)` },
    externo
      ? { etiqueta: 'FUENTE', valor: `${obj.fuente.proveedor} · ver en la fuente`, enlace: obj.fuente.pagina ?? obj.fuente.url_original }
      : { etiqueta: 'FUENTE', valor: `${obj.fuente.proveedor} · bajar original`, enlace: obj.fuente.url_original },
  );
  return filas;
}

function textoEscala(): string {
  const pct = escalaObservador * 100;
  if (pct >= 95) return '';
  const texto = pct < 1 ? fmt(Math.max(0.1, Math.floor(pct * 10) / 10), 1) : String(Math.floor(pct));
  return `separación de ojos al ${texto} % (escala del observador reducida)`;
}

function estadoHud(ancho: number, alto: number): EstadoHud {
  const { doble, ew } = tam(); const modo = modoCtl.modo;
  let sug = SUGERENCIA[modo];
  if (obj.externo?.foto) sug = sug.replace(/Arrastrá para girar · /, 'Arrastrá para mover · ');
  else if (modoMover) sug = sug.replace('Arrastrá para girar', 'Arrastrá para desplazar');
  if (doble && ew < 330) sug = 'Girá el teléfono: el par pide horizontal.';
  else if (textoEscala()) sug = `${sug} · ${textoEscala()}`;
  return {
    ancho, alto, modo, modos: MODOS, titulo: obj.tarjeta?.titulo ?? obj.titulo, filas: filasFicha(), indice,
    etiquetaObjeto: obj.externo ? 'Fuente ajena' : undefined,
    objetos: catalogo.objetos.map((o) => ({ id: o.id, titulo: o.titulo })), paneles, fichaExpandida: fichaEst.expandida, paginaLista,
    impresion: { modo: impresion.modo, tamano: impresion.tamano, tamanos: (Object.keys(TAMANOS) as Tamano[]).map((k) => ({ id: k, nombre: TAMANOS[k].nombre })), ocupado: impresion.ocupado },
    aviso: Date.now() < avisoHasta ? aviso : '', sugerencia: cargando ? 'Cargando el modelo…' : sug,
    ejes: v.ejesVisibles,
    esFoto: Boolean(obj.externo?.foto), modoMover,
    ajustesEstado: { ventana: modoCtl.ventana, relieve: modoCtl.relieve, salida: modoCtl.salida, corrimientoH: ajustesFoto.corrimientoH, corrimientoV: ajustesFoto.corrimientoV },
    salida: modoCtl.salida,
    dFrenteHud: dFrenteActual,
    credito: { texto: obj.atribucion.texto, avisos: obj.atribucion.avisos_marca ?? [], nota: obj.atribucion.nota, etiqueta: etiquetaUso(obj) },
    nc: { hay: hayNC, mostrar: mostrarNC },
  };
}

/** Tanda 4: cobertura del HUD por ojo — lo que se dibuja detrás de la interfaz. En objetos 3D
 *  proyecta una muestra liviana de v.muestra con la cámara de cada ojo (−1 y 1) y la baja a
 *  coordenadas de vista (0..ew × 0..H): x = (ndc.x·0,5 + 0,5)·ew, y = (−ndc.y·0,5 + 0,5)·H,
 *  descartando los puntos fuera del rango de profundidad (ndc.z fuera de −1..1). En fotos estéreo
 *  (obj.externo?.foto con grupo montado) usa el rectángulo de los planos por ojo. En mono no se
 *  calcula: calcularOpacidadesHud devuelve 1 para todo y proyectar sería trabajo al viento. */
function calcularCoberturaHud(ojosVista: Ojos): CoberturaHud {
  const { H, ew } = tam();
  const grupo = grupoFotoActual;
  if (obj?.externo?.foto && grupo) {
    grupo.updateMatrixWorld(true); // el corrimiento de los ajustes movió los planos: matrices al día
    return { tipo: 'rectangulos', rectsPorOjo: [rectFotoEnVista(grupo, -1, ojosVista, ew, H), rectFotoEnVista(grupo, 1, ojosVista, ew, H)] };
  }
  const muestra = v.muestra;
  const n = muestra.length / 3;
  const paso = Math.max(1, Math.ceil(n / 1000)); // muestra liviana: la cobertura solo decide opacidades
  const puntosPorOjo: Punto2D[][] = [];
  const p = new THREE.Vector3();
  for (const ojo of [-1, 1] as const) {
    const cam = v.camaraOjo(ojo, ojosVista); // ojoCam es una instancia compartida: proyectar este ojo antes de pedir el otro
    cam.updateMatrixWorld();
    const proy: Punto2D[] = [];
    for (let i = 0; i < n; i += paso) {
      p.set(muestra[i * 3], muestra[i * 3 + 1], muestra[i * 3 + 2]).project(cam);
      if (p.z < -1 || p.z > 1) continue;
      proy.push({ x: (p.x * 0.5 + 0.5) * ew, y: (-p.y * 0.5 + 0.5) * H });
    }
    puntosPorOjo.push(proy);
  }
  return { tipo: 'puntos', puntosPorOjo };
}

/** Rectángulo en coordenadas de vista del plano de la foto para un ojo (capa 1 = ojo −1, capa 2 = ojo 1):
 *  sus 4 esquinas locales (±ancho/2, ±alto/2, 0) van a mundo con localToWorld, se proyectan con la
 *  cámara del ojo y quedan envueltas por proyectarCajaARect2D (null si el plano no está en esa vista). */
function rectFotoEnVista(grupo: THREE.Group, ojo: -1 | 1, ojosVista: Ojos, ew: number, H: number): Rect2D | null {
  const planos: THREE.Mesh[] = [];
  grupo.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) planos.push(m); });
  const plano = planos.find((m) => (ojo === -1 ? m.layers.mask & 2 : m.layers.mask & 4) !== 0);
  if (!plano) return null;
  const geo = plano.geometry as THREE.PlaneGeometry;
  const ancho = geo.parameters.width, alto = geo.parameters.height;
  const cam = v.camaraOjo(ojo, ojosVista);
  cam.updateMatrixWorld();
  const esquinas: Punto2D[] = [];
  const p = new THREE.Vector3();
  for (const [lx, ly] of [[-ancho / 2, -alto / 2], [ancho / 2, -alto / 2], [ancho / 2, alto / 2], [-ancho / 2, alto / 2]] as const) {
    p.set(lx, ly, 0);
    plano.localToWorld(p);
    p.project(cam);
    if (p.z < -1 || p.z > 1) continue;
    esquinas.push({ x: (p.x * 0.5 + 0.5) * ew, y: (-p.y * 0.5 + 0.5) * H });
  }
  return proyectarCajaARect2D(esquinas, ew, H);
}

/** Recalcula la cobertura del contenido detrás del HUD (mono: vacía, todo queda opaco). */
/** Ojos derivados para el render: el factor de encuadre abre el tanH del frustum de cada ojo sin
 *  tocar la cámara del usuario ni acumularse entre cuadros. */
function ojosConEncuadre(): Ojos {
  return factorEncuadreActual === 1 ? ojos : { ...ojos, tanH: ojos.tanH * factorEncuadreActual };
}

function actualizarCoberturaHud(): void {
  coberturaHud = modoCtl.modo === 'mono' ? COBERTURA_VACIA : calcularCoberturaHud(ojosConEncuadre());
}

/** Opacidades actuales del HUD con la cobertura cacheada y el elemento activo de este momento. */
function calcularOpacidadesHudActuales(d: Disposicion): Record<string, number> {
  return calcularOpacidadesHud(rectangulosElementosHud(d), coberturaHud ?? COBERTURA_VACIA, {
    esMono: modoCtl.modo === 'mono',
    activosIds: hudActivoId ? new Set([hudActivoId]) : undefined,
  });
}

/** ¿Los dos mapas de opacidad tienen exactamente las mismas claves y valores? */
function mismasOpacidades(a: Record<string, number>, b: Record<string, number>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k]);
}

function redibujarHud(): void {
  const { H, ew } = tam(); const dpr = v.renderer.getPixelRatio();
  disp = armarDisposicion(estadoHud(ew, H), medir);
  // Tanda 4: cobertura y opacidades al día justo antes de dibujar, con un único mapa para los dos ojos.
  actualizarCoberturaHud();
  opacidadesHud = calcularOpacidadesHudActuales(disp);
  const ojosHud: Ojo[] = modoCtl.modo === 'mono' ? [0] : [-1, 1];
  for (const ojo of ojosHud) {
    const h = huds.get(ojo)!; const w = Math.round(ew * dpr), hh = Math.round(H * dpr);
    if (h.c.width !== w || h.c.height !== hh) { h.c.width = w; h.c.height = hh; h.t.dispose(); }
    dibujar(h.c.getContext('2d')!, disp, ojo, dpr, opacidadesHud); h.t.needsUpdate = true;
  }
  hudSucio = false; ultimoHud = performance.now(); sucio = true;
}

/** Ventana flotante en los modos dobles: franja opaca del color de fondo en el borde del ojo
 *  correspondiente cuando, aun con el encuadre máximo (1,45), una parte con d < 0 toca el borde
 *  lateral. La ventana flota DELANTE (disparidad negativa): el ojo IZQUIERDO recorta su borde
 *  IZQUIERDO y el DERECHO su borde DERECHO. En paralelo el ojo izquierdo es la mitad izquierda
 *  (franja en el borde exterior izquierdo del lienzo) y el derecho la mitad derecha (borde
 *  exterior derecho); en cruzado están cruzados: el ojo izquierdo se dibuja en la mitad derecha
 *  (franja pegada al centro, borde izquierdo de esa mitad) y el derecho en la mitad izquierda
 *  (franja pegada al centro, borde derecho de esa mitad). En anaglifo el recorte va POR OJO dentro
 *  de cada pasada de render (ver recortarFranjaOjo). Es una máscara a paralaje cero sobre el
 *  lienzo final, sin tapar el objeto ni el HUD interior. */
function dibujarVentanaFlotante(r: THREE.WebGLRenderer, W: number, H: number, ew: number, doble: boolean, modo: Modo): void {
  if (!(modoCtl.salida > 0) || !(ventanaFlotanteActual > 0) || modo === 'mono' || !doble) return;
  const w = Math.max(1, Math.round(ventanaFlotanteActual * ew));
  const rects: [number, number, number, number][] = modo === 'paralelo'
    ? [[0, 0, w, H], [W - w, 0, w, H]]
    : [[ew - w, 0, w, H], [ew, 0, w, H]];
  r.setClearColor(0xfbf7ec, 1);
  r.setScissorTest(true);
  for (const [x, y, w, h] of rects) {
    r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.clear(true, false, false);
  }
  r.setScissorTest(false);
  r.setViewport(0, 0, W, H);
}

/** Ventana flotante por ojo en anaglifo: dentro del render target de UN ojo borra con el color de
 *  fondo la franja del borde correspondiente (ojo izquierdo: su borde izquierdo; ojo derecho: su
 *  borde derecho), antes de mezclar. Así la máscara a paralaje cero es por ojo y no tapa a los
 *  dos ojos juntos después de la mezcla. */
function recortarFranjaOjo(rt: THREE.WebGLRenderTarget, ojo: -1 | 1, W: number, H: number, franja: number): void {
  const r = v.renderer;
  const w = Math.max(1, Math.round(franja * W));
  r.setRenderTarget(rt);
  r.setViewport(0, 0, W, H);
  r.setClearColor(0xfbf7ec, 1);
  r.setScissorTest(true);
  if (ojo === -1) r.setScissor(0, 0, w, H);
  else r.setScissor(W - w, 0, w, H);
  r.clear(true, false, false);
  r.setScissorTest(false);
  r.setRenderTarget(null);
}

function render(): void {
  const { W, H, doble, ew } = tam(); const dpr = v.renderer.getPixelRatio();
  const modo = modoCtl.modo;
  const ojosRender = ojosConEncuadre();
  const r = v.renderer; r.setRenderTarget(null); r.setViewport(0, 0, W, H); r.setClearColor(0xfbf7ec, 1); r.clear();
  if (!v.modelo) return;
  if (modo === 'mono') {
    v.renderOjo(v.camaraOjo(0, ojosRender), null, Math.round(W * dpr), Math.round(H * dpr), huds.get(0)!.t, [0, 0, W, H]);
  } else if (doble) {
    const orden: Ojo[] = modo === 'cruzado' ? [1, -1] : [-1, 1];
    orden.forEach((ojo, i) => v.renderOjo(v.camaraOjo(ojo, ojosRender), null, Math.round(ew * dpr), Math.round(H * dpr), huds.get(ojo)!.t, [i * ew, 0, ew, H]));
  } else {
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    const a = v.rt('ojoIzq', w, h, false), b = v.rt('ojoDer', w, h, false);
    v.renderOjo(v.camaraOjo(-1, ojosRender), a, w, h, huds.get(-1)!.t, undefined, muestrasAnaglifo, 'escena-anaglifo');
    // Ventana flotante POR OJO: el ojo izquierdo recorta su franja en su borde izquierdo y el
    // derecho la suya en su borde derecho, dentro de cada render target y antes de mezclar.
    if (modoCtl.salida > 0 && ventanaFlotanteActual > 0) recortarFranjaOjo(a, -1, W, H, ventanaFlotanteActual);
    v.renderOjo(v.camaraOjo(1, ojosRender), b, w, h, huds.get(1)!.t, undefined, muestrasAnaglifo, 'escena-anaglifo');
    if (modoCtl.salida > 0 && ventanaFlotanteActual > 0) recortarFranjaOjo(b, 1, W, H, ventanaFlotanteActual);
    const m = modo === 'rojo-cian' ? DUBOIS_ROJO_CIAN : DUBOIS_VERDE_MAGENTA;
    v.mezclar(a.texture, b.texture, m.izquierda as number[][], m.derecha as number[][], null, [0, 0, W, H]);
  }
  dibujarVentanaFlotante(r, W, H, ew, doble, modo);
}

let medico: { hasta: number; tiempos: number[]; girar: boolean } | null = null;

function bucle(): void {
  requestAnimationFrame(bucle);
  if (medico && performance.now() < medico.hasta) {
    if (medico.girar) {
      const off = camara.position.clone().sub(controles.target);
      const s = new THREE.Spherical().setFromVector3(off);
      s.theta += THREE.MathUtils.degToRad(0.4);
      camara.position.copy(controles.target).add(new THREE.Vector3().setFromSpherical(s));
      camara.lookAt(controles.target);
    }
    sucio = true;
  }
  if (controles.update()) sucio = true;
  if (!obj || !v.modelo) return;
  if (sucio) actualizarEstereo();
  if (aviso && Date.now() > avisoHasta) { aviso = ''; hudSucio = true; }
  // Tanda 4: el toque táctil activo expira a su tiempo, y en cada cuadro donde cambió la cámara o el
  // HUD se recalculan las opacidades: si alguna cambió respecto del cuadro anterior, el HUD se marca
  // sucio y se redibuja. Así orbitar o hacer zoom actualiza la transparencia, que antes quedaba
  // congelada porque girar pone sucio pero no hudSucio. El redibujo periódico de siempre (textos que
  // cambian al girar) se conserva: acá se agregan disparadores, no se quita ninguno.
  if (hudActivoHasta && performance.now() > hudActivoHasta) { hudActivoId = null; hudActivoHasta = 0; hudSucio = true; }
  if ((sucio || hudSucio) && disp) {
    if (sucio || !coberturaHud) actualizarCoberturaHud();
    const nuevas = calcularOpacidadesHudActuales(disp);
    if (!mismasOpacidades(nuevas, opacidadesHud)) { opacidadesHud = nuevas; hudSucio = true; }
  }
  if (transicionSalidaActiva) hudSucio = true; // la disparidad del HUD sigue al frente del objeto
  if (hudSucio || (sucio && performance.now() - ultimoHud > 250)) redibujarHud();
  if (sucio) {
    const t0 = performance.now();
    render();
    if (medico) {
      const gl = v.renderer.getContext();
      gl.finish();
      medico.tiempos.push(performance.now() - t0);
    }
    // Render bajo demanda mientras haya transición; al converger queda fijado el valor exacto.
    sucio = transicionSalidaActiva;
  }
}

function avisar(t: string, ms = 4000): void { aviso = t; avisoHasta = Date.now() + ms; hudSucio = true; }

async function elegir(i: number): Promise<void> {
  cerrarModalRecorte();
  const n = catalogo.objetos.length; const nuevo = catalogo.objetos[(i + n) % n];
  const sec = ++secuencia; cargando = true; hudSucio = true;
  try {
    if (import.meta.env.VITE_UN_ARCHIVO !== '1' && !manejarCache) (yaDescargados ??= new Set()).add(nuevo.id);
    const buf = await (import.meta.env.VITE_UN_ARCHIVO !== '1' && manejarCache ? manejarCache(nuevo, v) : cargarModelo(nuevo));
    if (sec !== secuencia) return; // llegó otro pedido mientras se bajaba este
    await v.cargar(buf, nuevo.luz?.visor);
    if (sec !== secuencia) return;
    grupoFotoActual = null; fotoActual = null; limpiarRechazo();
    if (nuevo.puntero) completarCamara(nuevo, v.puntos); // pieza en vivo: sin render de Blender, la cámara sale de su geometría
    indice = (i + n) % n; obj = nuevo;
    modoMover = false; aplicarModoInteraccion();
  } catch (e) { cargando = false; avisar('No se pudo cargar el modelo: ' + String((e as Error).message ?? e), 6000); return; }
  actualizarCajaModelo();
  cargando = false; vistaInicial(); actualizarEstereo(); actualizarInterfaz(); redibujarHud();
  const u = new URL(location.href); u.searchParams.set('objeto', obj.id); u.searchParams.set('modo', modoCtl.modo); u.hash = ''; history.replaceState(null, '', u);
}

/** Completa un resultado de búsqueda con su contraparte resuelta (archivos y licencia confirmados). */
async function resolverSiEsBusqueda(r: ResultadoNormalizado): Promise<ResultadoNormalizado> {
  if (r.nivel !== 'busqueda') return r;
  const adaptador = adaptadoresFuentes.find((a) => a.id === r.fuente);
  if (!adaptador) throw new Error(`Fuente desconocida: ${r.fuente}`);
  return adaptador.resolver(r.id);
}

/** Agrega a la ficha la descripción en castellano de Wikidata cuando el título coincide exactamente (sin IA). */
function completarConWikidata(r: ResultadoNormalizado): void {
  const destino = { obj, foto: fotoActual };
  buscarEnWikidata(fetch.bind(window), r.titulo).then((d) => {
    if (!d || !correspondeWikidata(destino, { obj, foto: fotoActual }) || !obj.externo) return;
    obj.externo.wikidata = d;
    actualizarInterfaz();
    hudSucio = true; sucio = true;
  }).catch(() => undefined);
}

/** Lienzo con un recorte de una imagen (o una imagen RGBA ya armada). */
function lienzoDe(fuente: CanvasImageSource | ImageData, rect?: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const c = document.createElement('canvas');
  if (fuente instanceof ImageData) { c.width = fuente.width; c.height = fuente.height; c.getContext('2d')!.putImageData(fuente, 0, 0); return c; }
  c.width = rect!.w; c.height = rect!.h;
  c.getContext('2d')!.drawImage(fuente, rect!.x, rect!.y, rect!.w, rect!.h, 0, 0, rect!.w, rect!.h);
  return c;
}

/** Libera geometrías, materiales y texturas de un grupo de planos de foto. */
function liberarGrupoFoto(grupo: THREE.Group): void {
  grupo.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const materiales = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of materiales) {
      for (const k of Object.keys(mat)) {
        const t = (mat as unknown as Record<string, unknown>)[k] as THREE.Texture | undefined;
        if (t && t.isTexture) t.dispose();
      }
      mat.dispose();
    }
  });
}

/** Monta en la escena los dos planos de una foto estéreo (capa 1 = ojo izquierdo, capa 2 = ojo derecho).
 *  Reutilizado por la apertura normal y por el recorte manual; libera el grupo de foto anterior si existe. */
function aplicarFotoEnEscena(izq: HTMLCanvasElement, der: HTMLCanvasElement, luz?: LuzVisor): { grupo: THREE.Group; aspecto: number; tamano: [number, number, number] } {
  if (grupoFotoActual) {
    // Si sigue montado como modelo actual, ponerModelo lo libera al reemplazarlo; si no, lo liberamos acá.
    if (grupoFotoActual !== v.modelo) liberarGrupoFoto(grupoFotoActual);
    grupoFotoActual = null;
  }
  const aspecto = izq.width / izq.height;
  const grupo = new THREE.Group();
  for (const [lienzo, capa] of [[izq, 1], [der, 2]] as [HTMLCanvasElement, number][]) {
    const tex = new THREE.CanvasTexture(lienzo); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(aspecto, 1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    plano.layers.set(capa); grupo.add(plano);
  }
  grupoFotoActual = grupo;
  v.ponerModelo(grupo, luz);
  return { grupo, aspecto, tamano: [aspecto, 1, 0.001] };
}

/** Oculta la barra HTML de rescate de una foto rechazada. */
function ocultarRescate(): void {
  document.getElementById('rescate-recorte')?.remove();
}

function limpiarRechazo(): void {
  fotoRechazada = null;
  ocultarRescate();
}

/** Muestra una barra discreta para rescatar por recorte manual una foto rechazada por el corte automático.
 *  Con `reintentar` agrega además un botón primario para volver a verificar el recurso en su fuente. */
function mostrarRescate(mensaje: string, opciones?: { reintentar?: () => Promise<void> }): void {
  ocultarRescate();
  const barra = document.createElement('div');
  barra.id = 'rescate-recorte';
  barra.setAttribute('role', 'region');
  barra.setAttribute('aria-label', 'Rescate de foto rechazada');
  const texto = document.createElement('p');
  texto.textContent = mensaje;
  const acciones = document.createElement('div');
  acciones.className = 'rescate-acciones';
  const bManual = document.createElement('button');
  bManual.type = 'button'; bManual.className = opciones?.reintentar ? 'rescate-btn' : 'rescate-btn primario'; bManual.textContent = 'Recorte manual';
  const bCerrar = document.createElement('button');
  bCerrar.type = 'button'; bCerrar.className = 'rescate-btn'; bCerrar.textContent = 'Cerrar';
  bManual.addEventListener('click', () => abrirRecorteRescate());
  bCerrar.addEventListener('click', () => limpiarRechazo());
  if (opciones?.reintentar) {
    const bReintentar = document.createElement('button');
    bReintentar.type = 'button'; bReintentar.className = 'rescate-btn primario'; bReintentar.textContent = 'Reintentar';
    bReintentar.addEventListener('click', () => {
      bReintentar.disabled = true;
      void opciones.reintentar!().finally(() => { bReintentar.disabled = false; });
    });
    acciones.append(bReintentar);
  }
  acciones.append(bManual, bCerrar);
  barra.append(texto, acciones);
  document.body.append(barra);
}

/** Cierra inmediatamente el modal de recorte abierto, si lo hay. */
function cerrarModalRecorte(): void {
  const m = modalRecorte;
  if (!m) return;
  modalRecorte = null;
  m.cerrar();
}

/** Restaura la separación original del anaglifo rojo/cian (sin recorte manual). */
function restaurarAnaglifoOriginal(f: FotoAbierta): void {
  if (fotoActual !== f || f.formaOriginal !== 'anaglifo_rojo_cian') return;
  const ctx = f.base.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const datos = ctx.getImageData(0, 0, f.W, f.H).data;
  const s = separarAnaglifo(datos, f.W, f.H);
  const izq = lienzoDe(new ImageData(s.izq as Uint8ClampedArray<ArrayBuffer>, f.W, f.H));
  const der = lienzoDe(new ImageData(s.der as Uint8ClampedArray<ArrayBuffer>, f.W, f.H));
  f.parActual = recorteInicial(f.W, f.H, f.corteAuto);
  const { tamano } = aplicarFotoEnEscena(izq, der, obj.luz?.visor);
  obj = reconstruirObjetoFoto(obj, f.r, f.veredicto, tamano, { forma: 'anaglifo_rojo_cian', confianza: null, manual: false });
  obj.camara_blender = camaraAutomatica(tamano, { azimutGrados: 0, elevacionGrados: 0, margen: 1.02 });
  actualizarCajaModelo();
  vistaBlender(); actualizarEstereo(); actualizarInterfaz();
  avisar('Se restauró la separación del anaglifo original.');
  redibujarHud();
  sucio = true; hudSucio = true;
}

/** Aplica un recorte manual a la foto abierta y actualiza la escena. */
function aplicarRecorteManual(f: FotoAbierta, par: ParRecorte): void {
  if (fotoActual !== f) return;
  const parN = normalizarPar(par, f.W, f.H);
  const esAutomatico = f.formaOriginal === 'tarjeta' && f.corteAuto !== null && paresIguales(parN, f.corteAuto);
  f.parActual = parN;
  const izq = lienzoDe(f.base, parN.izq);
  const der = lienzoDe(f.base, parN.der);
  const { tamano } = aplicarFotoEnEscena(izq, der, obj.luz?.visor);
  obj = reconstruirObjetoFoto(obj, f.r, f.veredicto, tamano, esAutomatico
    ? { forma: 'tarjeta', confianza: f.confianzaAuto, manual: false }
    : { forma: 'tarjeta', confianza: null, manual: true });
  obj.camara_blender = camaraAutomatica(tamano, { azimutGrados: 0, elevacionGrados: 0, margen: 1.02 });
  actualizarCajaModelo();
  vistaBlender(); actualizarEstereo(); actualizarInterfaz();
  avisar(esAutomatico ? 'Se usa el corte automático.' : 'Recorte manual aplicado.');
  redibujarHud();
  sucio = true; hudSucio = true;
}

function abrirRecorteActual(): void {
  if (!fotoActual || modalRecorte) return;
  const f = fotoActual;
  let m: ReturnType<typeof abrirModalRecorte>;
  const esAnaglifo = f.formaOriginal === 'anaglifo_rojo_cian';
  m = abrirModalRecorte({
    base: f.base,
    inicial: f.parActual,
    corteAuto: f.corteAuto,
    titulo: 'Recorte manual',
    onVolverAutomatico: esAnaglifo ? () => { restaurarAnaglifoOriginal(f); } : undefined,
    avisoAnaglifo: esAnaglifo,
    onAplicar: (par) => { aplicarRecorteManual(f, par); },
    onCerrar: () => { if (modalRecorte === m) modalRecorte = null; },
  });
  modalRecorte = m;
}

/** Carga en la escena una foto previamente rechazada, usando el recorte manual elegido. */
function aplicarRecorteRescate(f: FotoRechazada, par: ParRecorte): void {
  if (fotoRechazada !== f) return;
  const parN = normalizarPar(par, f.W, f.H);
  const izq = lienzoDe(f.base, parN.izq);
  const der = lienzoDe(f.base, parN.der);
  const aspecto = izq.width / izq.height;
  const tamano: [number, number, number] = [aspecto, 1, 0.001];
  obj = resultadoAObjeto(f.r, f.veredicto, tamano, { foto: { forma: 'tarjeta', confianza: null, manual: true } });
  obj.camara_blender = camaraAutomatica(tamano, { azimutGrados: 0, elevacionGrados: 0, margen: 1.02 });
  modoMover = false; aplicarModoInteraccion();
  // Foto rescatada montada de verdad (era una rechazada y ahora abre con recorte manual): los
  // ajustes de corrimiento empiezan neutros, igual que en cualquier foto nueva.
  ajustesFoto = { ...AJUSTES_FOTO_INICIAL };
  aplicarFotoEnEscena(izq, der, obj.luz?.visor);
  actualizarCajaModelo();
  vistaBlender(); actualizarEstereo(); actualizarInterfaz();
  fotoActual = {
    base: f.base, r: f.r, veredicto: f.veredicto, bytes: f.bytes,
    corteAuto: null, parActual: parN, formaOriginal: 'tarjeta', confianzaAuto: null, W: f.W, H: f.H,
  };
  fotoRechazada = null;
  ocultarRescate();
  cargando = false; sucio = true; hudSucio = true;
  history.replaceState(null, '', enlaceDirecto(location.href, f.r));
  completarConWikidata(f.r);
  avisar('Recorte manual aplicado.');
  redibujarHud();
}

function abrirRecorteRescate(): void {
  const f = fotoRechazada;
  if (!f || modalRecorte) return;
  let m: ReturnType<typeof abrirModalRecorte>;
  m = abrirModalRecorte({
    base: f.base,
    inicial: recorteInicial(f.W, f.H, null),
    corteAuto: null,
    titulo: 'Recorte manual',
    onAplicar: (par) => { aplicarRecorteRescate(f, par); },
    onCerrar: () => { if (modalRecorte === m) modalRecorte = null; },
  });
  modalRecorte = m;
}

/** Foto estéreo real: baja la imagen, arma las dos vistas (anaglifo separado o tarjeta cortada) y las pone una por ojo. */
async function abrirFoto(r: ResultadoNormalizado, veredicto: Veredicto, t0: number): Promise<MedidaApertura> {
  cerrarModalRecorte();
  if (!r.url_archivo) throw new Error('La fuente no informó la imagen.');
  if ((r.tamano_bytes ?? 0) > TOPE_EXTERNO_BYTES) { avisar(TEXTO_TOPE, 7000); throw new Error(TEXTO_TOPE); }
  const sec = ++secuencia; cargando = true; hudSucio = true;
  // Los ajustes de corrimiento son por foto: se reinician recién cuando la foto nueva se monta de
  // verdad en la escena (más abajo). Si abrir falla, los ajustes de la foto actual quedan intactos.
  try {
    const resp = await fetch(r.url_archivo);
    if (!resp.ok) throw new Error(`No pude bajar la imagen de la fuente (${resp.status}).`);
    const blob = await resp.blob();
    if (blob.size > TOPE_EXTERNO_BYTES) throw new Error(TEXTO_TOPE);
    const bmp = await createImageBitmap(blob);
    let W: number, H: number, base: HTMLCanvasElement, ctx: CanvasRenderingContext2D;
    try {
      if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
      const escala = Math.min(1, 2400 / bmp.width);
      W = Math.max(2, Math.round(bmp.width * escala)); H = Math.max(2, Math.round(bmp.height * escala));
      base = document.createElement('canvas'); base.width = W; base.height = H;
      ctx = base.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(bmp, 0, 0, W, H);
    } finally { bmp.close(); }
    const datos = ctx.getImageData(0, 0, W, H).data;
    const pista = r.foto?.forma;
    // Gris en diferido: solo se calcula si hace falta (anaglifo nunca lo usa).
    let grisCache: Float32Array | null = null;
    const gris = (): Float32Array => (grisCache ??= aGris(datos, W, H));
    /** Tarjeta confirmada: corte automático si hay par lado a lado; mitad y mitad si no. */
    const parTarjeta = (): { izq: HTMLCanvasElement; der: HTMLCanvasElement; corteAuto: ParRecorte | null; confianza: number | null } => {
      const corte = cortarTarjeta(gris(), W, H);
      if (corte) return {
        izq: lienzoDe(base, corte.izq), der: lienzoDe(base, corte.der),
        corteAuto: { izq: { ...corte.izq }, der: { ...corte.der } }, confianza: corte.confianza,
      };
      const ini = recorteInicial(W, H, null);
      return { izq: lienzoDe(base, ini.izq), der: lienzoDe(base, ini.der), corteAuto: null, confianza: null };
    };
    const rechazar = (inliers: number): never => {
      const mensaje = `No parece un par estéreo (${inliers} coincidencias locales consistentes): no se abre.`;
      fotoRechazada = { r, veredicto, base, W, H, bytes: blob.size, corteAuto: null, mensaje };
      mostrarRescate(mensaje);
      throw new Error(mensaje);
    };
    /** Fallback ante verificación deepcat fallida: aviso con botón de reintento, sin rechazo normal. */
    const pedirReverificacion = (): never => {
      const mensaje = 'No se pudo verificar si la imagen es un anaglifo en Commons. Podés reintentar la verificación.';
      fotoRechazada = { r, veredicto, base, W, H, bytes: blob.size, corteAuto: null, mensaje };
      mostrarRescate(mensaje, { reintentar: () => reintentarVerificacion(r, mensaje) });
      throw new Error(mensaje);
    };
    /** Decide la forma de la foto (anaglifo o tarjeta) y arma las dos vistas, o rechaza. */
    const decidir = (): { izq: HTMLCanvasElement; der: HTMLCanvasElement; forma: FormaFoto; corteAuto: ParRecorte | null; confianza: number | null } => {
      // La fuente ya sabe la forma: anaglifo directo; tarjeta pasa por la validación local antes de cortar.
      if (pista === 'anaglifo_rojo_cian') {
        const s = separarAnaglifo(datos, W, H);
        return {
          izq: lienzoDe(new ImageData(s.izq as Uint8ClampedArray<ArrayBuffer>, W, H)),
          der: lienzoDe(new ImageData(s.der as Uint8ClampedArray<ArrayBuffer>, W, H)),
          forma: 'anaglifo_rojo_cian', corteAuto: null, confianza: null,
        };
      }
      const val = validarParLocal(gris(), W, H);
      if (pista === 'tarjeta') {
        // Si la verificación deepcat falló en la fuente, la tarjeta confirmada se abre igual;
        // la rechazada no se trata como anaglifo ni se muestra el rechazo normal: se ofrece
        // reintentar la verificación (además del rescate por recorte manual).
        if (!val.aceptar) {
          if (tieneVerificacionAnaglifoPendiente(r)) return pedirReverificacion();
          return rechazar(val.inliers);
        }
        return { ...parTarjeta(), forma: 'tarjeta' };
      }
      // Sin pista: primero la validación local (tarjeta); si no, colores de anaglifo; si no, rechazo.
      if (val.aceptar) return { ...parTarjeta(), forma: 'tarjeta' };
      if (pareceAnaglifo(datos, W, H, 0.97)) {
        const s = separarAnaglifo(datos, W, H);
        return {
          izq: lienzoDe(new ImageData(s.izq as Uint8ClampedArray<ArrayBuffer>, W, H)),
          der: lienzoDe(new ImageData(s.der as Uint8ClampedArray<ArrayBuffer>, W, H)),
          forma: 'anaglifo_rojo_cian', corteAuto: null, confianza: null,
        };
      }
      return rechazar(val.inliers);
    };
    const { izq, der, forma, corteAuto, confianza } = decidir();
    const aspecto = izq.width / izq.height;
    const tamano: [number, number, number] = [aspecto, 1, 0.001];
    const nuevaFoto: FotoAbierta = {
      base, r, veredicto, bytes: blob.size, corteAuto,
      parActual: recorteInicial(W, H, corteAuto),
      formaOriginal: forma, confianzaAuto: confianza, W, H,
    };
    obj = resultadoAObjeto(r, veredicto, tamano, { foto: { forma, confianza } });
    obj.camara_blender = camaraAutomatica(tamano, { azimutGrados: 0, elevacionGrados: 0, margen: 1.02 });
    modoMover = false; aplicarModoInteraccion();
    // Foto nueva montada de verdad (ya validada y con los planos armados): los ajustes de
    // corrimiento empiezan neutros; una foto nueva nunca arrastra los de la anterior.
    ajustesFoto = { ...AJUSTES_FOTO_INICIAL };
    aplicarFotoEnEscena(izq, der, obj.luz?.visor);
    // La foto actual, la escena y el objeto se actualizan juntos, antes de esperar cuadros:
    // así nunca quedan desincronizados si otro pedido o el modal intervienen.
    fotoActual = nuevaFoto;
    fotoRechazada = null; ocultarRescate();
    actualizarCajaModelo();
    vistaBlender(); actualizarEstereo(); actualizarInterfaz(); redibujarHud();
    await new Promise<void>((listo) => requestAnimationFrame(() => requestAnimationFrame(() => listo())));
    if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
    cargando = false; hudSucio = true;
    history.replaceState(null, '', enlaceDirecto(location.href, r)); completarConWikidata(r);
    return { ms: performance.now() - t0, bytes: blob.size, triangulos: 4, caja: { min: [-aspecto / 2, -0.5, 0], max: [aspecto / 2, 0.5, 0] }, dentroDeVista: true, albedo: 1, exageracion: null, baseRecortada: false };
  } catch (e) {
    if (sec === secuencia) { cargando = false; avisar(String((e as Error).message ?? e), 7000); }
    throw e;
  }
}

/** Reintenta la verificación deepcat de una foto marcada con verificacion_pendiente: vuelve a
 *  resolver el mismo recurso con su adaptador y lo abre. Si la resolución falla (p. ej. HTTP 429
 *  o un error de red) avisa y restaura la barra con el botón Reintentar, para poder volver a
 *  probar; abrirExterno/abrirFoto ya muestran sus propios avisos y barras (de reverificación,
 *  rechazo o licencia), así que no se duplican acá. */
async function reintentarVerificacion(r: ResultadoNormalizado, mensajeOriginal: string): Promise<void> {
  ocultarRescate();
  const secInicio = secuencia; // para detectar si mientras tanto el usuario abrió otra cosa
  let resuelto: ResultadoNormalizado;
  try {
    const adaptador = adaptadoresFuentes.find((a) => a.id === r.fuente);
    if (!adaptador) throw new Error(`Fuente desconocida: ${r.fuente}`);
    resuelto = await adaptador.resolver(r.id);
  } catch (e) {
    // Falló la resolución: avisar y restaurar la barra de rescate con el reintento, pero solo
    // si la búsqueda sigue siendo la actual (el usuario no abrió otra cosa mientras tanto).
    if (secuencia === secInicio) {
      avisar(`No se pudo reintentar la verificación: ${String((e as Error).message ?? e)}`, 7000);
      mostrarRescate(mensajeOriginal, { reintentar: () => reintentarVerificacion(r, mensajeOriginal) });
    }
    return;
  }
  if (secuencia !== secInicio) return; // el usuario abrió otra cosa: no tocar la escena ni la barra
  try {
    await abrirExterno(resuelto);
  } catch {
    // abrirExterno/abrirFoto ya muestran su propio aviso y barra (de reverificación, rechazo o
    // licencia); repetir el aviso acá lo duplicaría.
  }
}

/** Abre una pieza de fuente ajena: resolución, compuerta, descarga de partes, normalización, escena y medición. */
async function abrirExterno(r: ResultadoNormalizado): Promise<MedidaApertura> {
  cerrarModalRecorte();
  const t0 = performance.now();
  r = await resolverSiEsBusqueda(r);
  const veredicto = evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial });
  if (!admitido(veredicto)) {
    const msg = `No se puede mostrar: ${veredicto.motivo}.`;
    avisar(msg, 7000);
    throw new Error(msg);
  }
  if (r.tipo === 'foto_estereo') return abrirFoto(r, veredicto, t0);

  const partes: Parte[] = r.partes?.length
    ? r.partes
    : (r.url_archivo && r.formato ? [{ url: r.url_archivo, formato: r.formato, bytes: r.tamano_bytes }] : []);
  if (partes.length === 0) {
    const msg = 'La fuente no informó un archivo para este modelo.';
    avisar(msg, 7000);
    throw new Error(msg);
  }
  const conocidos = partes.reduce((a, p) => a + (p.bytes ?? 0), 0);
  if (conocidos > TOPE_EXTERNO_BYTES) {
    const msg = TEXTO_TOPE;
    avisar(msg, 7000);
    throw new Error(msg);
  }

  const sec = ++secuencia; cargando = true; hudSucio = true;
  try {
    const crudo = new THREE.Group();
    let bytes = 0, animaciones = 0;
    for (const parte of partes) {
      const resp = await fetch(parte.url);
      if (!resp.ok) throw new Error(`No pude bajar el archivo de la fuente (${resp.status}).`);
      const buf = await resp.arrayBuffer();
      bytes += buf.byteLength;
      if (bytes > TOPE_EXTERNO_BYTES) throw new Error(TEXTO_TOPE);
      if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
      const modelo = await cargarModelo3D(buf, parte.formato);
      animaciones += Number(modelo.userData.animaciones ?? 0);
      const factor = parte.unidades ? (FACTORES_UNIDAD[parte.unidades] ?? 1) : 1;
      if (factor !== 1) modelo.scale.multiplyScalar(factor);
      if (parte.traslacion) modelo.position.fromArray(parte.traslacion.map((n) => n * factor));
      if (parte.rotacion) modelo.quaternion.fromArray(parte.rotacion);
      crudo.add(modelo);
      if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
    }

    // Terrenos para imprimir (STL): fuera la base maciza, así el relieve no se ve como un bloque.
    let baseRecortada = false;
    let pendienteQuitada: number | undefined;
    if (esTerreno(r.titulo) && partes.length > 0 && partes.every((p) => p.formato === 'stl')) {
      crudo.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        const pos = g.getAttribute('position'); if (!pos) return;
        const rec = recortarBase(pos.array as Float32Array);
        if (g !== m.geometry) g.dispose();
        if (!rec) return;
        const niv = nivelar(rec.posiciones, rec.eje);
        if (niv) pendienteQuitada = Math.max(pendienteQuitada ?? 0, niv.pendienteGrados);
        const nueva = new THREE.BufferGeometry();
        nueva.setAttribute('position', new THREE.BufferAttribute(rec.posiciones, 3));
        nueva.computeVertexNormals();
        m.geometry.dispose(); m.geometry = nueva; baseRecortada = true;
      });
    }
    const cajaCruda = new THREE.Box3().setFromObject(crudo);
    const tamanoCrudo = cajaCruda.getSize(new THREE.Vector3());
    const medidas: [number, number, number] = [tamanoCrudo.x, tamanoCrudo.y, tamanoCrudo.z];
    const plano = esPlano(medidas);
    let exageracion: number | undefined;
    if (plano && esTerreno(r.titulo)) {
      const mayor = Math.max(...medidas);
      const menor = Math.min(...medidas);
      if (menor > 0 && mayor > 0) {
        // Sin la base, los relieves muy chatos (Valles Marineris B) piden más: tope ×10 en vez de ×4.
        exageracion = Math.min(baseRecortada ? 10 : 4, 0.15 / (menor / mayor));
        if (exageracion > 1) {
          if (medidas[0] <= medidas[1] && medidas[0] <= medidas[2]) crudo.scale.x *= exageracion;
          else if (medidas[1] <= medidas[2]) crudo.scale.y *= exageracion;
          else crudo.scale.z *= exageracion;
        } else {
          exageracion = undefined;
        }
      }
    }
    const albedo = albedoMedio(crudo);
    const { grupo, tamano } = normalizar(crudo, r.orientacion);
    if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
    grupoFotoActual = null; fotoActual = null; limpiarRechazo();
    obj = resultadoAObjeto(r, veredicto, tamano, { albedo, exageracion, baseRecortada, pendienteQuitada, animaciones });
    r.animaciones = animaciones;
    history.replaceState(null, '', enlaceDirecto(location.href, r)); completarConWikidata(r);
    if (plano) obj.camara_blender = camaraAutomatica(tamano, { elevacionGrados: 40 });
    modoMover = false; aplicarModoInteraccion();
    v.ponerModelo(grupo, obj.luz?.visor);
    actualizarCajaModelo();
    vistaInicial(); actualizarEstereo(); actualizarInterfaz(); redibujarHud();
    // Dos cuadros: el pedido no se da por abierto hasta que hay algo dibujado.
    await new Promise<void>((listo) => requestAnimationFrame(() => requestAnimationFrame(() => listo())));
    if (sec !== secuencia) throw new Error('Pedido descartado por otro más reciente.');
    cargando = false;
    hudSucio = true; // el último redibujo ocurrió con «Cargando el modelo…» todavía vigente

    const caja = new THREE.Box3().setFromObject(v.modelo!);
    let triangulos = 0;
    v.modelo?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      triangulos += Math.floor((g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3);
    });

    const cam = v.camaraOjo(0, ojos);
    let dentroDeVista = true;
    for (const x of [caja.min.x, caja.max.x]) for (const y of [caja.min.y, caja.max.y]) for (const z of [caja.min.z, caja.max.z]) {
      const q = new THREE.Vector3(x, y, z).project(cam);
      if (q.x < -1 || q.x > 1 || q.y < -1 || q.y > 1) dentroDeVista = false;
    }

    return {
      ms: performance.now() - t0,
      bytes,
      triangulos,
      caja: { min: caja.min.toArray(), max: caja.max.toArray() },
      dentroDeVista,
      albedo,
      exageracion: exageracion ?? null,
      baseRecortada,
    };
  } catch (e) {
    if (sec === secuencia) {
      cargando = false;
      avisar(String((e as Error).message ?? e), 6000);
    }
    throw e;
  }
}

function bajar(nombre: string, blob: Blob): void {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

function exportarVista(): Record<string, unknown> {
  actualizarEstereo(); const cb = obj.camara_blender; const ad = new THREE.Vector3(); camara.getWorldDirection(ad);
  const o = ojosCatalogo();
  const aspecto = Math.min(Math.max(o.aspecto, 0.5), 2.5);
  return {
    formato: 'estereoscop-ia/vista@1', objeto: obj.id, modo: modoCtl.modo, generado: new Date().toISOString(),
    marco: 'glTF (Y arriba), mismas unidades que el GLB del catálogo; Blender (x, y, z) = glTF (x, −z, y)',
    posicion: camara.position.toArray(), objetivo: controles.target.toArray(), arriba: [0, 1, 0], adelante: ad.toArray(),
    lente_mm: cb.lente_mm, sensor_mm: cb.sensor_mm, ajuste_sensor: 'HORIZONTAL', aspecto,
    fov_horizontal_grados: THREE.MathUtils.radToDeg(2 * Math.atan(o.tanH)), fov_vertical_grados: fovVerticalGrados(cb.lente_mm, cb.sensor_mm, aspecto),
    eyeSep: o.base, focus: o.convergencia, z_cercano: rango.zCercano, z_lejano: rango.zLejano,
    disparidad_max: cb.disparidad_max_fraccion_ancho, margen_ventana: cb.margen_ventana,
    resolucion_por_vista: [1400, Math.round(1400 / aspecto)], autor: obj.autor, licencia: obj.licencia.nombre,
    // Campo nuevo de la fase C: los ajustes que la vista tiene aplicados (ventana y relieve en 3D,
    // corrimiento del par en fotos). Todos los campos anteriores quedan igual: eyeSep y focus ya
    // reflejan los factores porque salen de ojosCatalogo().
    ajustes: camposAjustesVista(Boolean(obj.externo?.foto), modoCtl.ajustesObjeto, ajustesFoto),
  };
}

async function generar(modoI: Modo = impresion.modo, tamano: Tamano = impresion.tamano): Promise<ResultadoImpresion> {
  impresion.ocupado = true; redibujarHud(); render();
  try {
    actualizarEstereo();
    const va = vistaActual();
    const placa = {
      titulo: obj.tarjeta?.titulo ?? obj.titulo,
      filas: filasFicha().filter((f) => !['FUENTE', 'CRÉDITO', 'NOTA', 'AVISO'].includes(f.etiqueta)).map((f) => ({ ...f, enlace: undefined })),
      pie: pieImpresion(obj, va.esBlender ? '' : 'Vista elegida en el visor.'),
    };
    // Fotos: antes de renderizar los mosaicos los planos ya tienen el corrimiento (dx, dy) exacto
    // (actualizarEstereo lo aplica); acá se vuelve a fijar, centrado si la impresión es mono porque
    // su única vista es el ojo 0, que ve la capa 1 (ojo izquierdo). Al terminar se restaura el
    // corrimiento de pantalla (idempotente: con ajustes (0, 0) nada cambia).
    const esFoto = Boolean(obj.externo?.foto);
    if (esFoto) aplicarCorrimientoFoto(modoI === 'mono');
    try {
      return await imprimir(v, obj, modoI, tamano, ojosCatalogo(), placa, obj.camara_blender.disparidad_max_fraccion_ancho);
    } finally { if (esFoto) aplicarCorrimientoFoto(); }
  } finally { impresion.ocupado = false; sucio = true; hudSucio = true; }
}
async function accion(a: string): Promise<void> {
  const [k, val] = a.split(/:(.*)/s);
  if (k === 'modo') {
    // El visor solo acepta sus cinco modos (mono, cruzado, paralelo, rojo-cian, verde-magenta):
    // los valores del portal (por ejemplo 'anaglifo') no se aceptan ni por la URL ni por acá.
    if (!esVisor(val)) { console.warn('Modo de visor inválido:', val); }
    else { modoCtl.fijar(val); impresion.modo = modoCtl.modo; if (obj?.externo?.foto) aplicarCorrimientoFoto(); // mono: centra la foto; estéreo: vuelve el corrimiento guardado
      const u = new URL(location.href); u.searchParams.set('modo', modoCtl.modo); history.replaceState(null, '', u); }
  }
  else if (k === 'anterior') await elegir(indice - 1);
  else if (k === 'siguiente') await elegir(indice + 1);
  else if (k === 'objeto') { paneles.objetos = false; paneles.ficha = true; cerrarAjustesPorFicha(paneles); refrescarClaseAjustes(); const i = catalogo.objetos.findIndex((o) => o.id === val); if (i < 0) avisar('Objeto no encontrado.'); else await elegir(i); }
  else if (k === 'panel') {
    const p = val as keyof typeof paneles | 'expandir' | 'salir';
    if (p === 'ficha') {
      const mostrar = !paneles.ficha;
      paneles.objetos = false; paneles.imprimir = false; paneles.ficha = mostrar;
      if (mostrar) fichaEst.expandida = false;
      cerrarAjustesPorFicha(paneles); refrescarClaseAjustes(); // abrir la ficha cierra Ajustes
    } else if (p === 'expandir') {
      if (!paneles.ficha) { paneles.objetos = false; paneles.imprimir = false; paneles.ficha = true; fichaEst.expandida = true; }
      else fichaEst.expandida = !fichaEst.expandida;
      if (fichaEst.expandida) { paneles.objetos = false; paneles.imprimir = false; paneles.ficha = true; }
      cerrarAjustesPorFicha(paneles); refrescarClaseAjustes(); // expandir la ficha cierra Ajustes
    } else if (p === 'salir') {
      // Botón «Salir de la pantalla»: alterna el panel «Ajustes» (ahí viven los presets
      // Detrás / En el vidrio / Sale y la barra fina), igual que el botón «Ajustes»; queda
      // marcado mientras el panel está abierto.
      const nuevo = !paneles.ajustes;
      paneles.objetos = false; paneles.imprimir = false; paneles.ficha = false; paneles.ajustes = nuevo;
      if (!nuevo) paneles.ficha = true;
      refrescarClaseAjustes();
    } else {
      const nuevo = !paneles[p];
      paneles.objetos = false; paneles.imprimir = false; paneles.ajustes = false; paneles.ficha = false;
      paneles[p] = nuevo;
      if (!nuevo) paneles.ficha = true;
      refrescarClaseAjustes();
    }
  } else if (k === 'acoplar') {
    const { W, H } = ventana();
    if (!puedeAcoplarCostado(W, H)) { fichaEst.lugar = 'abajo'; }
    else if (fichaEst.lugar === 'costado') fichaEst.lugar = 'abajo';
    else { fichaEst.lugar = 'costado'; fichaEst.expandida = true; paneles.objetos = false; paneles.imprimir = false; paneles.ficha = true; cerrarAjustesPorFicha(paneles); refrescarClaseAjustes(); } // acoplar al costado expande la ficha: cierra Ajustes
    guardarFicha(fichaEst);
  }
  else if (k === 'nc') {
    if (val === 'alternar') {
      mostrarNC = !mostrarNC; guardarMostrarNC(mostrarNC);
      const antes = obj?.id;
      const c = combinarCatalogos(crudos.libre, crudos.nc, mostrarNC, SOLO_LIBRE); catalogo = c.catalogo;
      paginaLista = 0;
      const i = catalogo.objetos.findIndex((o) => o.id === antes);
      if (i >= 0) indice = i; else if (catalogo.objetos.length) await elegir(0);
      avisar(mostrarNC ? 'Se muestran las piezas no comerciales.' : 'Piezas no comerciales ocultas.');
    }
  }
  else if (k === 'pagina') paginaLista = Math.max(0, paginaLista + Number(val));
  else if (k === 'mover') {
    if (!obj?.externo?.foto) {
      modoMover = !modoMover;
      aplicarModoInteraccion();
      avisar(modoMover ? 'Modo mover: arrastrá para desplazar.' : 'Modo girar: arrastrá para rotar.');
    }
  }
  else if (k === 'reiniciar') { vistaBlender(); avisar('Volviste a la vista del render de Blender.'); }
  else if (k === 'recorte') { abrirRecorteActual(); }
  else if (k === 'salida') {
    // Presets «Detrás» / «En el vidrio» / «Sale» del panel «Ajustes».
    if (val !== undefined && val !== '' && Number.isFinite(Number(val))) fijarAjuste('salida', limitarSalida(Number(val)));
  }
  else if (k === 'ejes') { const visibles = v.setEjes(!v.ejesVisibles); avisar(visibles ? 'Ejes visibles' : 'Ejes ocultos', 1800); }
  else if (k === 'exportar') { const j = exportarVista(); bajar(`vista_${obj.id}.json`, new Blob([JSON.stringify(j, null, 1)], { type: 'application/json' })); avisar(`Vista exportada: vista_${obj.id}.json`); }
  else if (k === 'imodo') impresion.modo = val as Modo;
  else if (k === 'itam') impresion.tamano = val as Tamano;
  else if (k === 'generar') {
    try { const r = await generar(); r.canvas.toBlob((b) => b && bajar(`estereo_${obj.id}_${r.disposicion.modo}_${impresion.tamano}.png`, b), 'image/png'); avisar('PNG listo: se descargó.'); }
    catch (e) { avisar(String((e as Error).message ?? e), 6000); }
  } else if (k === 'ajuste') {
    // Botones −/+ del panel «Ajustes»: delta fijo sumado al valor actual, acotado por el limitador.
    const [campo, crudo] = (val ?? '').split(':');
    const delta = Number(crudo);
    if (Number.isFinite(delta)) {
      const actual = campo === 'ventana' ? modoCtl.ventana
        : campo === 'relieve' ? modoCtl.relieve
        : campo === 'salida' ? modoCtl.salida
        : campo === 'corrimientoH' ? ajustesFoto.corrimientoH
        : campo === 'corrimientoV' ? ajustesFoto.corrimientoV : NaN;
      if (Number.isFinite(actual)) fijarAjuste(campo, actual + delta);
    }
  } else if (k === 'ajustes' && val === 'restablecer') {
    // «Restablecer» vuelve SOLO los ajustes: no toca el modo ni el zoom (nunca modoCtl.reset()).
    if (obj?.externo?.foto) ajustesFoto = { ...AJUSTES_FOTO_INICIAL };
    else modoCtl.restablecerAjustes(); // ventana 0, relieve 1 y factores (1, 1): vive en modoCtl
    aplicarCorrimientoFoto();
  } else if (k === 'abrir') window.open(val, '_blank', 'noopener');
  hudSucio = true; sucio = true;
}

// Toques: se busca a qué mitad y a qué ojo corresponde, y se compensa el corrimiento del nivel de cada elemento.
function ubicar(ev: PointerEvent): { x: number; y: number; ojo: Ojo } {
  const r = canvas.getBoundingClientRect(); const { doble, ew } = tam(); const modo = modoCtl.modo;
  let x = ev.clientX - r.left; const y = ev.clientY - r.top; let ojo: Ojo = 0;
  if (doble) { const der = x >= ew; if (der) x -= ew; ojo = modo === 'cruzado' ? (der ? -1 : 1) : (der ? 1 : -1); }
  else if (modo !== 'mono') ojo = 0; // anaglifo: el punto medio entre los dos ojos
  return { x, y, ojo };
}
// Los escuchas de pointerdown/move/up del HUD están registrados antes de crear OrbitControls
// (se ve arriba, junto a arrastrandoDeslizador y deslizarA): el orden de registro decide quién corre primero.
window.addEventListener('keydown', (ev) => {
  if (modalRecorte) return;
  const t = ev.target as HTMLElement | null;
  if (t?.isContentEditable || t?.closest('#ficha, #barra, button, a, input, textarea, select, [contenteditable]')) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.shiftKey && esTeclaPaneo(ev.key)) {
    ev.preventDefault();
    panearConTeclado(ev.key);
    return;
  }
  if (ev.repeat) return;
  if (!ev.shiftKey && ev.key === 'ArrowRight') void accion('siguiente');
  if (!ev.shiftKey && ev.key === 'ArrowLeft') void accion('anterior');
  if (ev.key === 'e' || ev.key === 'E') void accion('ejes');
});
function alCambiarTamano(): void { aplicarFicha(); sucio = true; hudSucio = true; }
window.addEventListener('resize', alCambiarTamano);
window.visualViewport?.addEventListener('resize', alCambiarTamano);
window.visualViewport?.addEventListener('scroll', alCambiarTamano);

// Ganchos para pruebas automáticas (Playwright)
declare global { interface Window { __visor?: unknown } }
window.__visor = {
  listo: false,
  modo: (m: Modo) => accion('modo:' + m),
  ejes: (valor?: boolean): boolean => { if (valor !== undefined) { v.setEjes(valor); hudSucio = true; sucio = true; } return v.ejesVisibles; },
  /** Ajustes de la fase C (ventana/relieve y corrimiento de fotos): lectura y control limpios para
   *  la fase E (ejes) y las pruebas automatizadas, sin duplicar el estado del visor. Los ajustes de
   *  objetos 3D se leen y escriben por modoCtl (estado único del controlador de modos). */
  ajustes: {
    obtener: (): { objeto: AjustesObjeto3D; foto: AjustesFoto } => ({ objeto: modoCtl.ajustesObjeto, foto: { ...ajustesFoto } }),
    fijarObjeto: (parcial: Partial<AjustesObjeto3D>): AjustesObjeto3D => {
      const acotado = modoCtl.setAjustesObjeto(parcial);
      sucio = true; hudSucio = true;
      return acotado;
    },
    /** Control «Salir de la pantalla»: leer y fijar (0 = Detrás, 0,25 = En el vidrio, 0,75 = Sale, 1 = tope). */
    salida: (valor?: number): number => {
      if (valor !== undefined) fijarAjuste('salida', valor);
      return modoCtl.salida;
    },
    fijarFoto: (parcial: Partial<AjustesFoto>): AjustesFoto => {
      ajustesFoto = limitarAjustesFoto({ ...ajustesFoto, ...parcial });
      aplicarCorrimientoFoto();
      sucio = true; hudSucio = true;
      return { ...ajustesFoto };
    },
    restablecer: (): void => {
      modoCtl.restablecerAjustes(); // ventana y relieve de objetos 3D en neutro (viven en modoCtl)
      ajustesFoto = { ...AJUSTES_FOTO_INICIAL };
      aplicarCorrimientoFoto();
      sucio = true; hudSucio = true;
    },
  },
  accion,
  elegir: async (id: string) => { const i = catalogo.objetos.findIndex((o) => o.id === id); if (i < 0) throw new Error('Objeto no encontrado: ' + id); await elegir(i); },
  estadoInteraccion: () => ({
    esFoto: Boolean(obj?.externo?.foto),
    modoMover,
    objetivo: controles.target.toArray(),
    objetivoBase: objetivoBase.toArray(),
    posicion: camara.position.toArray(),
    enableRotate: controles.enableRotate,
    mouseLeft: controles.mouseButtons.LEFT,
    touchOne: controles.touches.ONE,
  }),
  estereo: () => ({ ...ojos, ...rango, escalaObservador, vista: vistaActual(), distanciaBlender: obj.camara_blender.distancia, minDistance: controles.minDistance, maxDistance: controles.maxDistance, salida: modoCtl.salida, dFrente: dFrenteActual, factorEncuadre: factorEncuadreActual, ventanaFlotante: ventanaFlotanteActual }),
  hud: () => ({ disp, niveles: Object.fromEntries(['etiqueta', 'valor', 'titulo'].map((n) => [n, corrimiento(n as 'valor', 1, disp?.ancho ?? 0) * 2])) }),
  /** Tanda 4: opacidades actuales del HUD (mapa único compartido por los dos ojos). */
  opacidadesHud: () => ({ ...opacidadesHud }),
  exportar: () => exportarVista(),
  imprimir: async (m: Modo, t: Tamano) => { const r = await generar(m, t); return { png: r.canvas.toDataURL('image/png'), disposicion: r.disposicion }; },
  orbitar: (dAz: number, dEl: number, factor = 1) => {
    const off = camara.position.clone().sub(controles.target); const s = new THREE.Spherical().setFromVector3(off);
    s.theta += THREE.MathUtils.degToRad(dAz); s.phi -= THREE.MathUtils.degToRad(dEl); s.radius *= factor;
    camara.position.copy(controles.target).add(new THREE.Vector3().setFromSpherical(s)); camara.lookAt(controles.target); controles.update(); sucio = true; hudSucio = true;
  },
  fijarVista: (j: { posicion: number[]; objetivo: number[] }) => {
    camara.position.fromArray(j.posicion); controles.target.fromArray(j.objetivo); camara.lookAt(controles.target); controles.update(); sucio = true; hudSucio = true;
  },
  renderizar: () => { actualizarEstereo(); actualizarInterfaz(); redibujarHud(); render(); },
  catalogoNC: (mostrar?: boolean, extra?: unknown) => {
    // Para pruebas: permite inyectar un catálogo no comercial de prueba y alternar el interruptor.
    if (extra) { crudos = { libre: crudos.libre, nc: extra as Catalogo }; }
    if (typeof mostrar === 'boolean') mostrarNC = mostrar;
    const c = combinarCatalogos(crudos.libre, crudos.nc, mostrarNC, SOLO_LIBRE); catalogo = c.catalogo; hayNC = c.hayNC;
    hudSucio = true; sucio = true;
    return { n: catalogo.objetos.length, hayNC, mostrarNC, descartados: c.descartados, ids: catalogo.objetos.map((o) => o.id) };
  },
  muestrasAnaglifo: (n?: number) => {
    if (n !== undefined) { muestrasAnaglifo = n; sucio = true; }
    return muestrasAnaglifo;
  },
  ocultarFicha: () => { paneles.ficha = false; aplicarFicha(); },
  recorte: () => ({
    disponible: Boolean(fotoActual),
    rescatable: Boolean(fotoRechazada),
    abierto: Boolean(modalRecorte),
    par: fotoActual ? fotoActual.parActual : null,
    corteAuto: fotoActual ? fotoActual.corteAuto : null,
    manual: Boolean(obj?.externo?.foto?.manual),
  }),
  medir: (ms = 3000, girar = true) => {
    const gl = v.renderer.getContext() as WebGLRenderingContext;
    const buf = new Uint8Array(4);
    const girarUnPaso = (): void => {
      const off = camara.position.clone().sub(controles.target);
      const s = new THREE.Spherical().setFromVector3(off);
      s.theta += THREE.MathUtils.degToRad(0.4);
      camara.position.copy(controles.target).add(new THREE.Vector3().setFromSpherical(s));
      camara.lookAt(controles.target);
      controles.update();
      actualizarEstereo();
    };
    const unFrame = (): void => {
      if (girar) girarUnPaso();
      render();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    };
    for (let i = 0; i < 8; i++) unFrame(); // calentamiento
    const tiempos: number[] = [];
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const a = performance.now();
      unFrame();
      tiempos.push(performance.now() - a);
    }
    const elapsed = performance.now() - t0;
    const n = tiempos.length;
    const orden = [...tiempos].sort((a, b) => a - b);
    const pct = (p: number) => orden.length ? orden[Math.min(orden.length - 1, Math.floor((p / 100) * orden.length))] : 0;
    const suma = tiempos.reduce((a, b) => a + b, 0);
    sucio = true; hudSucio = true;
    return {
      modo: modoCtl.modo, muestrasAnaglifo,
      dpr: v.renderer.getPixelRatio(),
      lienzo: { css: medidaEscena(), buf: [Math.round(medidaEscena().W * v.renderer.getPixelRatio()), Math.round(medidaEscena().H * v.renderer.getPixelRatio())] },
      ms: Math.round(elapsed), n,
      fps: n ? n / (elapsed / 1000) : 0,
      frameMs: n ? { medio: suma / n, mediana: pct(50), p95: pct(95), min: orden[0], max: orden[orden.length - 1] } : null,
      gl: { vendor: gl.getParameter(gl.VENDOR), renderer: gl.getParameter(gl.RENDERER) },
      drawCalls: v.renderer.info.render.calls,
      muestra: Array.from(buf),
    };
  },
  ficha: (s?: Partial<EstadoFicha>) => {
    if (s) {
      if (s.expandida !== undefined) fichaEst.expandida = s.expandida;
      if (s.lugar) fichaEst.lugar = s.lugar;
      if (typeof s.alto === 'number') fichaEst.alto = s.alto;
      if (typeof s.ancho === 'number') fichaEst.ancho = s.ancho;
      paneles.objetos = false; paneles.imprimir = false; paneles.ficha = true; cerrarAjustesPorFicha(paneles); // el gancho abre la ficha: cierra Ajustes (actualizarInterfaz refresca la clase)
      actualizarInterfaz();
    }
    const vnt = ventana();
    return { ...fichaEst, puedeCostado: puedeAcoplarCostado(vnt.W, vnt.H), hoja: esHojaInferior(vnt.W, vnt.H), escena: medidaEscena() };
  },
  f0: {
    buscar: async (fuente: string, consulta: string): Promise<ResultadoNormalizado[]> => {
      const id = fuente === 'nasa' ? 'nasa-3d-resources' : idCanonico(fuente);
      const adaptador = adaptadoresFuentes.find((a) => a.id === id);
      if (!adaptador) throw new Error(`Fuente desconocida: ${fuente}`);
      return adaptador.buscar(consulta);
    },
    evaluar: (r: ResultadoNormalizado): Veredicto => evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial }),
    resolver: (r: ResultadoNormalizado): Promise<ResultadoNormalizado> => resolverSiEsBusqueda(r),
    abrir: (r: ResultadoNormalizado): Promise<MedidaApertura> => abrirExterno(r),
    modo: (m: string): void => { void accion('modo:' + m); },
  },
};


function el<T extends HTMLElement>(sel: string, raiz: ParentNode = document): T { return raiz.querySelector(sel) as T; }

function plantillaCopia(): string {
  return `<div class="ficha-cabecera">
    <button type="button" class="manija" aria-label="Ajustar el tamaño de la ficha" aria-expanded="false">
      <span class="manija-trazo" aria-hidden="true"></span>
    </button>
    <button type="button" class="acoplar chip" hidden>Al costado</button>
  </div>
  <div class="tarjeta-ento">
    <button type="button" class="ficha-resumen" aria-expanded="false">
      <strong class="ficha-titulo niv-titulo"></strong>
      <span class="ficha-licencia niv-valor"></span>
    </button>
    <div class="ficha-cuerpo" hidden></div>
  </div>`;
}

function aplicarFicha(): void {
  const { W, H } = ventana();
  if (fichaEst.lugar === 'costado' && !puedeAcoplarCostado(W, H)) fichaEst.lugar = 'abajo';
  const aside = el<HTMLElement>('#ficha');
  const cuerpo = el('#cuerpo');
  if (!paneles.ficha) {
    aside.hidden = true;
    cuerpo.className = 'abajo';
    aside.classList.remove('par');
    ajustarLienzo();
    sucio = true; hudSucio = true;
    return;
  }
  aside.hidden = false;
  const lugar = fichaEst.expandida && fichaEst.lugar === 'costado' && puedeAcoplarCostado(W, H) ? 'costado' : 'abajo';
  cuerpo.className = lugar;
  aside.classList.toggle('colapsada', !fichaEst.expandida);
  aside.classList.toggle('hoja', esHojaInferior(W, H));
  const par = (modoCtl.modo === 'cruzado' || modoCtl.modo === 'paralelo') && lugar === 'abajo';
  aside.classList.toggle('par', par);
  aside.style.width = ''; aside.style.height = ''; aside.style.flexBasis = '';
  if (lugar === 'costado') {
    const w = acotarAncho(fichaEst.ancho, W);
    aside.style.width = `${w}px`; aside.style.flexBasis = `${w}px`;
  } else if (fichaEst.expandida) {
    aside.style.height = `${acotarAlto(fichaEst.alto, H)}px`;
  }
  for (const copia of aside.querySelectorAll<HTMLElement>('.ficha-copia')) {
    const esB = copia.dataset.copia === 'b';
    copia.hidden = !!(esB && !par);
    copia.querySelector('.manija')?.setAttribute('aria-expanded', String(fichaEst.expandida));
    copia.querySelector('.ficha-resumen')?.setAttribute('aria-expanded', String(fichaEst.expandida));
    const cuerpoF = copia.querySelector<HTMLElement>('.ficha-cuerpo');
    if (cuerpoF) cuerpoF.hidden = !fichaEst.expandida;
    const acoplar = copia.querySelector<HTMLButtonElement>('.acoplar');
    if (acoplar) {
      acoplar.hidden = !puedeAcoplarCostado(W, H);
      acoplar.textContent = lugar === 'costado' ? 'Abajo' : 'Al costado';
    }
  }
  ajustarLienzo();
  aplicarTexteo();
  sucio = true; hudSucio = true;
}

function marcarNivel(nodo: HTMLElement, nivel: 'titulo' | 'valor' | 'etiqueta', texto: string): void {
  nodo.classList.add('niv-' + nivel);
  nodo.setAttribute('data-texto', texto);
}

function renderFilas(caja: HTMLElement): void {
  caja.replaceChildren();
  const titulo = obj.tarjeta?.titulo ?? obj.titulo;
  const h = document.createElement('h2'); h.textContent = titulo; marcarNivel(h, 'titulo', titulo); caja.append(h);
  const apiladas = new Set(['CRÉDITO', 'NOTA', 'AVISO', 'DESCRIPCIÓN']);
  for (const f of filasFicha()) {
    const div = document.createElement('div');
    div.className = 'fila-dato' + (apiladas.has(f.etiqueta) ? ' apilada' : '');
    const et = document.createElement('p'); et.className = 'etq'; et.textContent = f.etiqueta; marcarNivel(et, 'etiqueta', f.etiqueta);
    const textoVal = f.valor + (f.enlace ? ' ↗' : '');
    const val = document.createElement(f.enlace ? 'a' : 'p') as HTMLAnchorElement;
    val.className = 'val'; val.textContent = textoVal; marcarNivel(val, f.nivelValor ?? 'valor', textoVal);
    if (f.enlace) { val.href = f.enlace; val.target = '_blank'; val.rel = 'noopener'; }
    div.append(et, val); caja.append(div);
  }
}

function rellenarCopia(copia: HTMLElement): void {
  const titulo = obj.tarjeta?.titulo ?? obj.titulo;
  const tit = copia.querySelector<HTMLElement>('.ficha-titulo');
  const lic = copia.querySelector<HTMLElement>('.ficha-licencia');
  if (tit) { tit.textContent = titulo; marcarNivel(tit, 'titulo', titulo); }
  if (lic) { const txt = etiquetaUso(obj) || obj.licencia.nombre; lic.textContent = txt; marcarNivel(lic, 'valor', txt); }
  const caja = copia.querySelector<HTMLElement>('.ficha-cuerpo');
  if (caja) renderFilas(caja);
}

function aplicarTexteo(): void {
  const aside = document.getElementById('ficha');
  if (!aside) return;
  const modo = modoCtl.modo;
  const anaglifo = modo === 'rojo-cian' || modo === 'verde-magenta';
  const { doble, ew } = tam();
  aside.classList.toggle('texteo-mono', modo === 'mono');
  aside.classList.toggle('texteo-par', doble);
  aside.classList.toggle('texteo-anaglifo', anaglifo);
  aside.classList.toggle('rojo-cian', modo === 'rojo-cian');
  aside.classList.toggle('verde-magenta', modo === 'verde-magenta');
  for (const copia of aside.querySelectorAll<HTMLElement>('.ficha-copia')) {
    const ancho = doble ? Math.max(1, Math.round(copia.getBoundingClientRect().width) || ew) : ew;
    if (anaglifo) {
      copia.style.setProperty('--dx-titulo-izq', `${desplazamientoTexteo('titulo', -1, ancho)}px`);
      copia.style.setProperty('--dx-titulo-der', `${desplazamientoTexteo('titulo', 1, ancho)}px`);
      copia.style.setProperty('--dx-valor-izq', `${desplazamientoTexteo('valor', -1, ancho)}px`);
      copia.style.setProperty('--dx-valor-der', `${desplazamientoTexteo('valor', 1, ancho)}px`);
      copia.style.setProperty('--dx-etiqueta-izq', '0px');
      copia.style.setProperty('--dx-etiqueta-der', '0px');
    } else {
      const ojo = ojoDeCopia(modo, (copia.dataset.copia === 'b' ? 'b' : 'a'));
      copia.style.setProperty('--dx-titulo', `${desplazamientoTexteo('titulo', ojo, ancho)}px`);
      copia.style.setProperty('--dx-valor', `${desplazamientoTexteo('valor', ojo, ancho)}px`);
      copia.style.setProperty('--dx-etiqueta', `${desplazamientoTexteo('etiqueta', ojo, ancho)}px`);
    }
  }
}

function refrescarClaseAjustes(): void {
  // Pestaña «Fuentes ajenas»: oculta solo mientras el panel «Ajustes» del HUD esté abierto
  // (ahí es donde chocan); con el panel cerrado vuelve intacta a su posición original.
  document.body.classList.toggle('panel-ajustes-abierto', Boolean(paneles.ajustes));
}

function actualizarInterfaz(): void {
  if (!obj) return;
  for (const copia of document.querySelectorAll<HTMLElement>('.ficha-copia')) rellenarCopia(copia);
  refrescarClaseAjustes();
  aplicarFicha();
}

function montarManija(manija: HTMLElement): void {
  let arrastre = false, ini = 0, iniTam = 0, puntero = -1;
  const lugarEfectivo = (): 'abajo' | 'costado' => el('#cuerpo').classList.contains('costado') ? 'costado' : 'abajo';
  manija.addEventListener('pointerdown', (ev) => {
    ev.preventDefault(); manija.setPointerCapture(ev.pointerId);
    arrastre = false; puntero = ev.pointerId;
    const lugar = lugarEfectivo();
    ini = lugar === 'costado' ? ev.clientX : ev.clientY;
    iniTam = lugar === 'costado' ? (fichaEst.ancho || el('#ficha').getBoundingClientRect().width) : (fichaEst.expandida ? fichaEst.alto : ALTO_LINEA);
  });
  manija.addEventListener('pointermove', (ev) => {
    if (puntero !== ev.pointerId) return;
    const lugar = lugarEfectivo();
    const delta = ini - (lugar === 'costado' ? ev.clientX : ev.clientY);
    if (!arrastre && Math.abs(delta) < 5) return;
    arrastre = true;
    if (!fichaEst.expandida) fichaEst.expandida = true;
    paneles.objetos = false; paneles.imprimir = false; paneles.ficha = true; cerrarAjustesPorFicha(paneles); // arrastrar el tirador expande la ficha: cierra Ajustes
    const vnt = ventana();
    if (lugar === 'costado') fichaEst.ancho = acotarAncho(iniTam + delta, vnt.W);
    else fichaEst.alto = acotarAlto(iniTam + delta, vnt.H);
    aplicarFicha(); actualizarInterfaz();
  });
  const soltar = (ev: PointerEvent): void => {
    if (puntero !== ev.pointerId) return;
    puntero = -1;
    if (!arrastre) void accion('panel:expandir');
    else guardarFicha(fichaEst);
  };
  manija.addEventListener('pointerup', soltar);
  manija.addEventListener('pointercancel', soltar);
  manija.addEventListener('keydown', (ev) => {
    const vnt = ventana();
    const lugar = lugarEfectivo();
    const paso = ev.shiftKey ? 48 : 16;
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); void accion('panel:expandir'); return; }
    if (ev.key === 'Home') { ev.preventDefault(); if (lugar === 'costado') fichaEst.ancho = acotarAncho(0, vnt.W); else { fichaEst.expandida = true; fichaEst.alto = ALTO_LINEA; } guardarFicha(fichaEst); actualizarInterfaz(); return; }
    if (ev.key === 'End') { ev.preventDefault(); fichaEst.expandida = true; if (lugar === 'costado') fichaEst.ancho = acotarAncho(1e9, vnt.W); else fichaEst.alto = acotarAlto(1e9, vnt.H); guardarFicha(fichaEst); actualizarInterfaz(); return; }
    const teclas = lugar === 'costado' ? { mas: 'ArrowLeft', menos: 'ArrowRight' } : { mas: 'ArrowUp', menos: 'ArrowDown' };
    if (ev.key === teclas.mas || ev.key === teclas.menos) {
      ev.preventDefault(); fichaEst.expandida = true; paneles.ficha = true; paneles.objetos = false; paneles.imprimir = false; cerrarAjustesPorFicha(paneles); // teclado sobre el tirador expande la ficha: cierra Ajustes
      const sig = ev.key === teclas.mas ? paso : -paso;
      if (lugar === 'costado') fichaEst.ancho = acotarAncho(fichaEst.ancho + sig, vnt.W);
      else fichaEst.alto = acotarAlto(fichaEst.alto + sig, vnt.H);
      guardarFicha(fichaEst); actualizarInterfaz();
    }
  });
}

function montarInterfaz(): void {
  for (const copia of document.querySelectorAll<HTMLElement>('.ficha-copia')) {
    if (!copia.querySelector('.ficha-cabecera')) copia.innerHTML = plantillaCopia();
    const manija = copia.querySelector<HTMLElement>('.manija');
    if (manija) montarManija(manija);
    copia.querySelector('.ficha-resumen')?.addEventListener('click', () => { void accion('panel:expandir'); });
    copia.querySelector('.acoplar')?.addEventListener('click', () => { void accion('acoplar'); });
  }
  new ResizeObserver(() => { ajustarLienzo(); sucio = true; hudSucio = true; }).observe(el('#escena'));
}

async function iniciar(): Promise<void> {
  montarInterfaz();
  montarBuscador({ adaptadores: adaptadoresFuentes, abrir: abrirExterno, fetch: (u, i) => fetch(u, i) });
  aplicarFicha();
  const cc = await cargarCatalogo();
  catalogo = cc.catalogo; crudos = { libre: cc.libre, nc: cc.nc }; hayNC = cc.hayNC; mostrarNC = !SOLO_LIBRE && leerMostrarNC();
  if (!catalogo.objetos.length) throw new Error('El catálogo no tiene objetos con autor y licencia.');
  const pedido = catalogo.objetos.findIndex((o) => o.id === q.get('objeto'));
  obj = catalogo.objetos[Math.max(0, pedido)];
  bucle();
  const enlace = leerEnlace(location.hash);
  await elegir(Math.max(0, pedido));
  (window.__visor as { listo: boolean }).listo = true;
  if (import.meta.env.VITE_UN_ARCHIVO !== '1') {
    void import('./precarga').then((m) => m.conectar({
      visor: v,
      ponerManejador: (fn: ManejadorModelo | null) => { manejarCache = fn; },
      catalogo: () => catalogo,
      actual: () => obj?.id ?? '',
      girando: () => girando,
      yaDescargados: () => yaDescargados ?? null,
    }));
  }
  // Enlace directo a un resultado de fuente ajena (#r=fuente~id): se resuelve y se abre con la misma compuerta.
  if (enlace) {
    const adaptador = adaptadoresFuentes.find((a) => a.id === enlace.fuente);
    if (!adaptador) avisar(`El enlace pide una fuente desconocida (${enlace.fuente}).`, 7000);
    else {
      avisar('Abriendo el enlace directo…', 4000);
      try { await abrirExterno(await adaptador.resolver(enlace.id)); } catch (e) { avisar('No se pudo abrir el enlace: ' + String((e as Error).message ?? e), 8000); }
    }
  }
}
iniciar().catch((e) => { const p = document.createElement('p'); p.className = 'error'; p.textContent = `No se pudo abrir el visor: ${String(e?.message ?? e)}`; document.body.append(p); console.error(e); });
