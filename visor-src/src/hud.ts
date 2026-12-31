// Interfaz dibujada en un canvas por ojo: cada elemento tiene un nivel de profundidad estéreo.
// Mismos niveles que las tarjetas impresas: título −0,71 %, valores −0,36 %, etiquetas 0 (plano de la pantalla).
// d = x_der − x_izq como fracción del ancho de la vista; negativo = delante de la ventana.

import { puntoEnRect, type ElementoHudRect } from './transparencia-hud';

export type Nivel = 'etiqueta' | 'valor' | 'titulo';
export const PROFUNDIDAD: Record<Nivel, number> = { etiqueta: 0, valor: -0.0036, titulo: -0.0071 };
const ORDEN: Nivel[] = ['etiqueta', 'valor', 'titulo']; // de atrás hacia adelante

/** Disparidad del HUD cuando el objeto sale del vidrio. Con salida === 0 — o con el frente del
 *  objeto en el vidrio o detrás de él (dFrente ≥ 0) — se mantienen los niveles históricos
 *  (−0,36 % y −0,71 %) sin ningún cambio. Con el frente DELANTE del vidrio (dFrente < 0) los
 *  valores y los títulos quedan POR DELANTE del frente renderizado (0,3 % delante de dFrente, y
 *  el título 0,3 % delante del valor), con topes de confort de −4,5 % (valores) y −5 % (títulos),
 *  así no quedan atrapados detrás del objeto cuando éste sobresale del vidrio. */
export function profundidadesHud(salida = 0, dFrente = 0): Record<Nivel, number> {
  if (!(salida > 0) || !(Number.isFinite(dFrente) && dFrente < 0)) return { ...PROFUNDIDAD };
  const valor = Math.max(-0.045, Math.min(-0.006, dFrente - 0.003));
  const titulo = Math.max(-0.05, valor - 0.003);
  return { etiqueta: 0, valor, titulo };
}

export const COLOR = {
  fondo: '#fbf7ec', panel: 'rgba(251,247,236,0.97)', borde: '#d8cfbd', texto: '#25221d',
  tenue: '#6d665a', acento: '#1d5f8a', sobreAcento: '#ffffff',
};
export const FUENTE = '"Helvetica Neue", Helvetica, Arial, "DejaVu Sans", sans-serif';

export type Ojo = -1 | 0 | 1;

export interface Item {
  tipo: 'panel' | 'texto' | 'boton' | 'enlace' | 'deslizador' | 'marco';
  x: number; y: number; w: number; h: number;
  nivel: Nivel;
  texto?: string;
  tam?: number;
  negrita?: boolean;
  color?: string;
  activo?: boolean;
  primario?: boolean;
  marcado?: boolean; // panel abierto: borde y texto de acento, sin relleno (el relleno queda para el modo activo)
  alinear?: 'izq' | 'centro';
  accion?: string;
  id?: string;
  /** Solo ítems contenidos en un panel: el id del panel dueño. El panel y todo su contenido
   *  (textos, enlaces, deslizadores y botones internos) comparten una única opacidad, así que los
   *  botones internos no llevan entrada propia en rectangulosElementosHud ni en el mapa. */
  panel?: string;
  /** Solo deslizadores: rango válido del riel y valor actual (el dibujo y valorDeDeslizadorEnX los usan). */
  min?: number;
  max?: number;
  valor?: number;
}
export interface Disposicion { ancho: number; alto: number; fs: number; items: Item[]; profundidades?: Record<Nivel, number> }

/** Corrimiento horizontal (px) de un nivel para un ojo: x_izq = x0 − d·W/2, x_der = x0 + d·W/2.
 *  `profundidades` permite adelantar el HUD cuando salida > 0; por omisión usa PROFUNDIDAD. */
export function corrimiento(nivel: Nivel, ojo: Ojo, ancho: number, profundidades: Record<Nivel, number> = PROFUNDIDAD): number {
  return (ojo * profundidades[nivel] * ancho) / 2;
}

/** Mitad de la pantalla en modos dobles (cruzado/paralelo): 'izq' o 'der'; 'unica' en mono y anaglifo. */
export type MitadPantalla = 'izq' | 'der' | 'unica';

/** X relativa a la mitad donde empezó el arrastre de un deslizador, en coordenadas del ojo de esa
 *  mitad. En 'der' se resta el ancho de la media vista (ew): la mitad derecha arranca en ew. Puro:
 *  la usa deslizarA para que, si el puntero cruza la mitad de la pantalla durante el arrastre, el
 *  valor siga calculándose contra la mitad original (y sature en el extremo del riel) en vez de
 *  saltar al ojo de la otra mitad. */
export function xRelativaAlOjo(clientX: number, rectLeft: number, ew: number, mitad: MitadPantalla): number {
  return mitad === 'der' ? clientX - rectLeft - ew : clientX - rectLeft;
}

export interface FilaFicha { etiqueta: string; valor: string; enlace?: string; nivelValor?: Nivel; envolver?: boolean }
export interface EstadoHud {
  ancho: number; alto: number;
  modo: string;
  modos: { id: string; nombre: string; corto: string }[];
  titulo: string;
  /** Texto del botón de objetos cuando la pieza abierta no es del catálogo (p. ej. «Fuente ajena»). */
  etiquetaObjeto?: string;
  filas: FilaFicha[];
  indice: number;
  objetos: { id: string; titulo: string }[];
  paneles: { objetos: boolean; ficha: boolean; imprimir: boolean; ajustes?: boolean };
  fichaExpandida?: boolean; // si la ficha HTML está expandida, la banda de crédito del canvas se oculta
  /** Estado de los ajustes de la fase C que muestra el panel «Ajustes» (neutro si falta). */
  ajustesEstado?: { ventana: number; relieve: number; salida?: number; corrimientoH: number; corrimientoV: number };
  /** Valor del control «Salir de la pantalla»: con > 0 se dibuja el marco a paralaje cero y se
   *  adelanta la disparidad del HUD (dFrenteHud = disparidad del frente del objeto, negativa). */
  salida?: number;
  dFrenteHud?: number;
  paginaLista: number;
  impresion: { modo: string; tamano: string; tamanos: { id: string; nombre: string }[]; ocupado: boolean };
  aviso: string;
  sugerencia: string;
  /** Trío cartesiano de consulta visible (botón «Ejes» resaltado). */
  ejes?: boolean;
  /** Pieza de foto estéreo: el paneo es directo y no se muestra el botón «Mover». */
  esFoto?: boolean;
  /** Modo «Mover» activo en objetos 3D (botón resaltado). */
  modoMover?: boolean;
  credito: { texto: string; avisos: string[]; nota: string | null; etiqueta?: string };
  /** Piezas no comerciales: cuántas hay en el build y si se muestran. El interruptor aparece solo si hay. */
  nc?: { hay: number; mostrar: boolean };
}

type Medir = (t: string, tam: number, negrita?: boolean) => number;

function recortar(medir: Medir, t: string, max: number, tam: number, negrita = false): string {
  if (medir(t, tam, negrita) <= max) return t;
  let a = 0, b = t.length;
  while (a < b) { const m = (a + b + 1) >> 1; if (medir(t.slice(0, m) + '…', tam, negrita) <= max) a = m; else b = m - 1; }
  return t.slice(0, a).trimEnd() + '…';
}
function trozosLargos(medir: Medir, p: string, max: number, tam: number, negrita: boolean): string[] {
  if (medir(p, tam, negrita) <= max) return [p];
  const out: string[] = []; let cur = '';
  for (const ch of p) {
    if (medir(cur + ch, tam, negrita) <= max || !cur) cur += ch;
    else { out.push(cur); cur = ch; }
  }
  if (cur) out.push(cur);
  return out;
}
function partir(medir: Medir, t: string, max: number, tam: number, negrita: boolean, lineas: number): string[] {
  const palabras = t.split(/\s+/); const out: string[] = []; let cur = '';
  for (const p of palabras) {
    const partes = trozosLargos(medir, p, max, tam, negrita);
    for (const parte of partes) {
      const prueba = cur ? cur + ' ' + parte : parte;
      if (medir(prueba, tam, negrita) <= max || !cur) cur = prueba;
      else { out.push(cur); cur = parte; }
    }
  }
  if (cur) out.push(cur);
  if (out.length > lineas) { const resto = out.slice(lineas - 1).join(' '); out.length = lineas - 1; out.push(recortar(medir, resto, max, tam, negrita)); }
  return out.map((l) => recortar(medir, l, max, tam, negrita));
}

export function armarDisposicion(e: EstadoHud, medir: Medir): Disposicion {
  const W = e.ancho, H = e.alto;
  const profundidades = profundidadesHud(e.salida ?? 0, e.dFrenteHud);
  const fs = Math.max(10, Math.min(15, Math.round(Math.min(W / 36, H / 28))));
  const m = Math.max(Math.round(fs * 1.4), Math.ceil(W * 0.02)); // margen: lejos del borde, sin violar la ventana
  const bh = Math.round(fs * 2.1), pad = Math.round(fs * 0.8), g = Math.round(fs * 0.45);
  const items: Item[] = [];
  const angosto = W < 520;

  // Barra en flujo (se parte en renglones si no entra)
  let x = m, y = m;
  const boton = (texto: string, accion: string, opc: Partial<Item> = {}): void => {
    const tam = opc.tam ?? fs;
    const w = Math.round(medir(texto, tam, opc.negrita) + pad * 2);
    if (x + w > W - m && x > m) { x = m; y += bh + g; }
    items.push({ tipo: 'boton', x, y, w, h: bh, nivel: 'valor', texto, tam, accion, ...opc });
    x += w + g;
  };
  for (const md of e.modos) boton(angosto ? md.corto : md.nombre, 'modo:' + md.id, { activo: md.id === e.modo });
  x = m; y += bh + g;
  boton('‹', 'anterior'); boton(angosto ? 'Objetos' : (e.etiquetaObjeto ?? `Objeto ${e.indice + 1} de ${e.objetos.length}`), 'panel:objetos', { marcado: e.paneles.objetos }); boton('›', 'siguiente');
  boton(angosto ? 'Vista' : 'Vista Blender', 'reiniciar');
  if (e.esFoto) boton('Recorte', 'recorte');
  if (!e.esFoto) boton('Mover', 'mover', { marcado: Boolean(e.modoMover) });
  boton('Ficha', 'panel:ficha', { marcado: e.paneles.ficha });
  boton('Imprimir', 'panel:imprimir', { marcado: e.paneles.imprimir });
  // «Salir de la pantalla» visible en la botonera desde la vista inicial (solo objetos 3D: en
  // fotos el panel «Ajustes» no tiene salida). Alterna el panel «Ajustes» (ahí viven los
  // presets Detrás / En el vidrio / Sale y la barra fina), igual que el botón «Ajustes»: queda
  // marcado mientras el panel está abierto. En celular se abrevia «↗ Sale»: «Salir» solo se
  // prestaba a leerse como «salir del visor», y el nombre completo no entra en un renglón.
  if (!e.esFoto) boton(angosto ? '↗ Sale' : 'Salir de la pantalla', 'panel:salir', { marcado: Boolean(e.paneles.ajustes) });
  boton('Ajustes', 'panel:ajustes', { marcado: Boolean(e.paneles.ajustes) });
  boton('Exportar', 'exportar');
  const yTop = y + bh + g * 2;

  // La sugerencia se guarda aparte: si con el panel «Ajustes» abierto ni aun escondiendo la banda
  // y compactando el panel entra en el lienzo (ventana muy baja), se quita para liberar un renglón.
  const itSugerencia: Item | null = e.sugerencia
    ? { tipo: 'texto', x: m, y: yTop, w: W - 2 * m, h: fs * 1.4, nivel: 'etiqueta', texto: recortar(medir, e.sugerencia, W - 2 * m, fs * 0.85), tam: fs * 0.85, color: COLOR.tenue }
    : null;
  if (itSugerencia) items.push(itSugerencia);
  let yPanel = yTop + (itSugerencia ? fs * 1.8 : 0);

  // Crédito completo siempre visible, junto al objeto, al nivel 0 (plano de la pantalla).
  const iwCred = W - 2 * m - 2 * pad;
  let tc = Math.max(11, Math.round(fs * 0.88));
  let ta = Math.max(10, Math.round(fs * 0.76));
  const rhC = () => Math.round(tc * 1.35);
  const etiquetaUso = e.credito.etiqueta ?? '';
  const envolverCredito = (): { textos: string[]; avisos: string[]; notas: string[]; h: number } => {
    const textos = partir(medir, e.credito.texto, iwCred, tc, false, 40);
    const avisos = (e.credito.avisos ?? []).flatMap((a) => partir(medir, a, iwCred, ta, false, 12));
    const notas = e.credito.nota ? partir(medir, e.credito.nota, iwCred, ta, false, 12) : [];
    const h = pad * 2 + fs * 1.15 + (etiquetaUso ? rhC() : 0) + textos.length * rhC() + (avisos.length + notas.length) * Math.round(ta * 1.35) + (avisos.length || notas.length ? fs * 0.3 : 0);
    return { textos, avisos, notas, h };
  };
  let cred = envolverCredito();
  if (cred.h > H * 0.42 && tc > 10) { tc = 10; ta = 10; cred = envolverCredito(); }
  // Con la ficha HTML expandida el crédito completo vive ahí: la banda se oculta para no repetirlo.
  // Si está oculta o colapsada (solo título y licencia), la banda sigue visible. Con el panel
  // «Ajustes» abierto la banda se respeta igual que con «Objetos» e «Imprimir» (si el panel no
  // entra ni compactado, más abajo se esconde la banda: el crédito completo vive en la ficha).
  let banda = !e.paneles.ficha || !e.fichaExpandida || e.paneles.objetos || e.paneles.imprimir || e.paneles.ajustes;
  let hCred = banda ? cred.h : 0;
  let yCred = H - m - hCred;
  let suelo = banda ? yCred - g : H - m; // los paneles no pisan el crédito

  // Marco de referencia a paralaje cero (nivel «etiqueta», d = 0: idéntica posición en ambos ojos).
  // Solo con salida > 0: da contra qué comparar la salida del objeto, sin tapar el objeto ni el HUD
  // (se dibuja antes que los paneles y botones, que quedan encima).
  if ((e.salida ?? 0) > 0) {
    const mMarco = Math.max(3, Math.round(m * 0.55));
    items.push({ tipo: 'marco', x: mMarco, y: mMarco, w: W - 2 * mMarco, h: H - 2 * mMarco, nivel: 'etiqueta', color: 'rgba(109,102,90,0.65)' });
  }
  // La banda de crédito se dibuja después de los paneles (los cubre si algún día se solaparan) y
  // se agrega al final: el panel «Ajustes» puede escondérsela (ver más abajo) una vez elegido.
  const ponerCredito = (): void => {
    if (!banda) return;
    items.push({ tipo: 'panel', id: 'panel:credito', x: m, y: yCred, w: W - 2 * m, h: hCred, nivel: 'etiqueta' });
    let yC = yCred + pad;
    items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: fs * 1.1, nivel: 'etiqueta', texto: 'CRÉDITO', tam: Math.max(10, fs * 0.72), color: COLOR.tenue, panel: 'panel:credito' });
    yC += fs * 1.15;
    if (etiquetaUso) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: rhC(), nivel: 'etiqueta', texto: etiquetaUso, tam: tc, negrita: true, color: COLOR.acento, panel: 'panel:credito' }); yC += rhC(); }
    for (const l of cred.textos) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: rhC(), nivel: 'etiqueta', texto: l, tam: tc, color: COLOR.texto, panel: 'panel:credito' }); yC += rhC(); }
    yC += fs * 0.15;
    for (const l of cred.notas) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: Math.round(ta * 1.35), nivel: 'etiqueta', texto: l, tam: ta, color: COLOR.tenue, panel: 'panel:credito' }); yC += Math.round(ta * 1.35); }
    for (const l of cred.avisos) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: Math.round(ta * 1.35), nivel: 'etiqueta', texto: l, tam: ta, color: COLOR.tenue, panel: 'panel:credito' }); yC += Math.round(ta * 1.35); }
  };

  // Aviso transitorio (e.aviso): se dibuja abajo a la derecha, justo sobre la banda de crédito.
  // Se mide una sola vez acá: los paneles abiertos que pueden llegar a esa fila (los de ancho
  // completo, pw = W − 2·m) le reservan su alto (reservaAviso) para que el aviso nunca los tape.
  const textoAviso = e.aviso ? recortar(medir, e.aviso, W - 2 * m - 2 * pad, fs * 0.9) : '';
  const wAviso = textoAviso ? Math.round(medir(textoAviso, fs * 0.9)) + pad * 2 : 0;
  const pw = Math.min(W - 2 * m, Math.round(fs * (angosto ? 28 : 31)));
  const reservaAviso = textoAviso && pw > W - 2 * m - wAviso ? bh + g : 0;
  if (e.paneles.objetos) {
    const rh = Math.round(fs * 2.0), cab = Math.round(fs * 2.4);
    const filaNC = (e.nc?.hay ?? 0) > 0;
    const disp = suelo - yPanel - cab - pad * 2 - (filaNC ? rh + g : 0) - reservaAviso;
    const porPag = Math.max(1, Math.floor((disp - rh - g) / (rh + 2)));
    const paginas = Math.max(1, Math.ceil(e.objetos.length / porPag));
    const pag = Math.min(e.paginaLista, paginas - 1);
    const vis = e.objetos.slice(pag * porPag, pag * porPag + porPag);
    const ph = cab + vis.length * (rh + 2) + (paginas > 1 ? rh + g : 0) + (filaNC ? rh + g : 0) + pad * 2;
    items.push({ tipo: 'panel', id: 'panel:lista', x: m, y: yPanel, w: pw, h: ph, nivel: 'etiqueta' });
    items.push({ tipo: 'texto', x: m + pad, y: yPanel + pad, w: pw - 2 * pad, h: cab, nivel: 'titulo', texto: `Objetos del catálogo (${e.objetos.length})`, tam: fs * 1.15, negrita: true, panel: 'panel:lista' });
    vis.forEach((o, i) => {
      const yy = yPanel + pad + cab + i * (rh + 2);
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: pw - 2 * pad, h: rh, nivel: 'valor', texto: recortar(medir, o.titulo, pw - 4 * pad, fs), tam: fs, accion: 'objeto:' + o.id, activo: o.id === e.objetos[e.indice]?.id, alinear: 'izq', panel: 'panel:lista' });
    });
    if (filaNC) {
      const yy = yPanel + ph - pad - rh;
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: pw - 2 * pad, h: rh, nivel: 'valor', texto: e.nc!.mostrar ? `Piezas no comerciales: se muestran (${e.nc!.hay}) · tocá para ocultar` : `Piezas no comerciales: ocultas (${e.nc!.hay}) · tocá para mostrar`, tam: fs * 0.9, accion: 'nc:alternar', activo: e.nc!.mostrar, alinear: 'izq', panel: 'panel:lista' });
    }
    if (paginas > 1) {
      const yy = yPanel + pad + cab + vis.length * (rh + 2) + g;
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: Math.round(pw / 2 - pad - g / 2), h: rh, nivel: 'valor', texto: '▲ Anteriores', tam: fs * 0.9, accion: 'pagina:-1', panel: 'panel:lista' });
      items.push({ tipo: 'boton', x: m + pw / 2 + g / 2, y: yy, w: Math.round(pw / 2 - pad - g / 2), h: rh, nivel: 'valor', texto: `▼ Siguientes (${pag + 1}/${paginas})`, tam: fs * 0.9, accion: 'pagina:1', panel: 'panel:lista' });
    }
  } else if (e.paneles.imprimir) {
    const ph0 = yPanel; let yy = ph0 + pad; const iw = pw - 2 * pad; const sub: Item[] = [];
    sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 2, nivel: 'titulo', texto: 'Imprimir la vista actual', tam: fs * 1.15, negrita: true, panel: 'panel:impresion' }); yy += fs * 2.2;
    const fila = (etq: string, ops: { t: string; a: string; act: boolean }[]): void => {
      sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 1.3, nivel: 'etiqueta', texto: etq, tam: Math.max(11, fs * 0.8), color: COLOR.tenue, panel: 'panel:impresion' }); yy += fs * 1.4;
      let xx = m + pad;
      for (const o of ops) {
        const w = Math.round(medir(o.t, fs * 0.92) + pad * 1.6);
        if (xx + w > m + pw - pad && xx > m + pad) { xx = m + pad; yy += bh + g; }
        sub.push({ tipo: 'boton', x: xx, y: yy, w, h: bh, nivel: 'valor', texto: o.t, tam: fs * 0.92, accion: o.a, activo: o.act, panel: 'panel:impresion' }); xx += w + g;
      }
      yy += bh + g * 2;
    };
    fila('MODO', e.modos.map((md) => ({ t: angosto ? md.corto : md.nombre, a: 'imodo:' + md.id, act: md.id === e.impresion.modo })));
    fila('TAMAÑO', e.impresion.tamanos.map((t) => ({ t: t.nombre, a: 'itam:' + t.id, act: t.id === e.impresion.tamano })));
    const tg = e.impresion.ocupado ? 'Generando…' : 'Generar PNG';
    sub.push({ tipo: 'boton', x: m + pad, y: yy, w: Math.round(medir(tg, fs, true) + pad * 2.4), h: bh, nivel: 'valor', texto: tg, accion: e.impresion.ocupado ? undefined : 'generar', primario: true, negrita: true, panel: 'panel:impresion' }); yy += bh + g;
    sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 1.3, nivel: 'etiqueta', texto: recortar(medir, 'Incluye la ficha y el crédito completo (autor, licencia y avisos de marca) al pie.', iw, fs * 0.8), tam: fs * 0.8, color: COLOR.tenue, panel: 'panel:impresion' }); yy += fs * 1.4;
    items.push({ tipo: 'panel', id: 'panel:impresion', x: m, y: ph0, w: pw, h: yy - ph0 + pad, nivel: 'etiqueta' }, ...sub);
  } else if (e.paneles.ajustes) {
    // Panel «Ajustes»: deslizadores que el HUD dibuja duplicados en cada ojo. En objetos 3D controla
    // ventana, relieve y «Salir de la pantalla» (presets + barra fina); en fotos estéreo, el
    // corrimiento horizontal y vertical del par.
    const ae = e.ajustesEstado ?? { ventana: 0, relieve: 1, salida: 0, corrimientoH: 0, corrimientoV: 0 };
    const salidaActual = ae.salida ?? e.salida ?? 0;
    const esFotoA = Boolean(e.esFoto);
    const iw = pw - 2 * pad;
    const deslizadores = esFotoA
      ? [
          { etq: angosto ? 'Horizontal' : 'Corrimiento horizontal', campo: 'corrimientoH', min: -0.08, max: 0.08, paso: 0.005, valor: ae.corrimientoH },
          { etq: angosto ? 'Vertical' : 'Corrimiento vertical', campo: 'corrimientoV', min: -0.05, max: 0.05, paso: 0.005, valor: ae.corrimientoV },
        ]
      : [
          { etq: 'Ventana', campo: 'ventana', min: 0, max: 1, paso: 0.1, valor: ae.ventana },
          { etq: 'Relieve', campo: 'relieve', min: 0, max: 1.5, paso: 0.1, valor: ae.relieve },
          { etq: 'Salida', campo: 'salida', min: 0, max: 1, paso: 0.05, valor: salidaActual },
        ];
    const txtValor = (campo: string, v: number): string => {
      const pct = Math.round(v * 100);
      if (campo === 'ventana') return pct <= 0 ? '0 % (detrás)' : `${pct} %`;
      if (campo === 'relieve' || campo === 'salida') return `${pct} %`;
      // Corrimiento de fotos: el paso es 0,5 %, así que las etiquetas llevan 1 decimal (con coma).
      const r = Math.round(v * 1000) / 10; // 1 decimal exacto, sin caer en −0
      const t = r.toFixed(1).replace('.', ',');
      if (r > 0) return `+${t} %`;
      if (r < 0) return `−${t.replace('-', '')} %`;
      return '0,0 %';
    };
    // El panel no pisa la banda de crédito (suelo) ni se sale del ancho: se prueban densidades de
    // más holgada a más compacta y se usa la primera que entra (la última mete etiqueta y valor en
    // la fila del riel, para los casos con el crédito muy alto y el HUD muy chico). Cuando hay
    // aviso activo y el panel llega a su fila (ancho completo), esa fila va reservada: el panel
    // se compacta antes que dejar que el aviso lo tape.
    const dispMax = Math.max(0, suelo - yPanel - reservaAviso);
    type Densidad = { hCab: number; mTit: number; gap: number; inline: boolean; hSec: number; escala: number };
    const densidades: Densidad[] = [
      { hCab: fs * 1.45, mTit: fs * 1.9, gap: g * 2.5, inline: false, hSec: fs * 1.6, escala: 1 },
      { hCab: fs * 1.25, mTit: fs * 1.6, gap: g * 1.7, inline: false, hSec: fs * 1.35, escala: 1 },
      { hCab: 0, mTit: fs * 1.6, gap: g * 1.2, inline: true, hSec: fs * 1.25, escala: 1 },
      { hCab: 0, mTit: fs * 1.25, gap: g * 0.6, inline: true, hSec: fs * 1.1, escala: 1 },
      // En dos filas por deslizador (rótulo+valor, después − riel +) con altos ×0,85: a diferencia
      // de las «inline» no pide ancho para la fila completa, así que funciona en mitades de ojo
      // angostas (p. ej. 195 px en cruzado) donde las «inline» se descartan; entra donde la 2.ª
      // (también en dos filas, pero holgada) ya no.
      { hCab: fs * 1.15, mTit: fs * 1.1, gap: g * 0.5, inline: false, hSec: fs, escala: 0.85 },
      // Última: ventana muy baja (celular apaisado, ventanas de ~250 px): además del riel en la
      // fila de la etiqueta, se reducen los altos de los deslizadores, presets y «Restablecer».
      { hCab: 0, mTit: fs * 1.1, gap: g * 0.4, inline: true, hSec: fs, escala: 0.85 },
    ];
    // Las densidades «inline» meten etiqueta, −, riel, + y valor en una fila: si el ancho del
    // panel no alcanza (mitades de ojo angostas en celular), la fila se pisa y el riel
    // desaparece. Se descartan antes: mejor una densidad más alta pero realizable.
    const entraEnAncho = (d: Densidad): boolean => {
      if (!d.inline) return true;
      const wB = Math.max(14, Math.round(bh * d.escala));
      const tamE = Math.max(10, fs * 0.8);
      const wEtqMax = Math.max(...deslizadores.map((dz) => Math.round(medir(dz.etq, tamE))));
      const wTxtMax = Math.max(...deslizadores.map((dz) => Math.round(medir(txtValor(dz.campo, dz.valor), fs * 0.9))));
      return wEtqMax + wTxtMax + 3 * wB + 4 * g <= iw; // etiqueta + [−] + riel mín. + [+] + valor
    };
    const armar = (d: Densidad): { sub: Item[]; ph: number } => {
      const sub: Item[] = [];
      let yy = yPanel + pad;
      sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 1.6, nivel: 'titulo', texto: esFotoA ? 'Ajustes de foto' : 'Ajustes estéreo', tam: fs * 1.15, negrita: true });
      yy += d.mTit;
      const wB = Math.max(14, Math.round(bh * d.escala)); // alto de fila: botones −/+ y «Restablecer»
      const riel: { izq: number; der: number } = { izq: 0, der: 0 }; // extremos del riel, para los rótulos
      for (const dz of deslizadores) {
        // Sección «Salir de la pantalla»: tres presets + barra fina, solo en objetos 3D.
        if (dz.campo === 'salida') {
          sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: d.hSec, nivel: 'etiqueta', texto: 'Salir de la pantalla', tam: Math.max(10, fs * 0.82), negrita: true, color: COLOR.acento });
          yy += d.hSec;
          const presets = [{ t: 'Detrás', v: 0 }, { t: 'En el vidrio', v: 0.25 }, { t: 'Sale', v: 0.75 }];
          const tamP = Math.max(9, fs * 0.8);
          const anchos = presets.map((p) => Math.ceil(medir(p.t, tamP) + pad * 1.1));
          const totalP = anchos.reduce((a, b) => a + b, 0) + 2 * g;
          const escP = totalP > iw ? iw / totalP : 1;
          const hP = Math.round(wB * 0.85);
          let xx = m + pad;
          presets.forEach((p, i) => {
            const w = Math.floor(anchos[i] * escP);
            sub.push({ tipo: 'boton', x: xx, y: yy, w, h: hP, nivel: 'valor', texto: p.t, tam: tamP * Math.min(1, escP), accion: 'salida:' + String(p.v), activo: Math.abs(salidaActual - p.v) < 1e-6 });
            xx += w + g;
          });
          yy += hP + d.gap * 0.8;
        }
        const txt = txtValor(dz.campo, dz.valor);
        const wTxt = Math.round(medir(txt, fs * 0.9));
        const fina = dz.campo === 'salida'; // barra fina (riel y manija más chicos)
        const hDesl = fina ? Math.round(wB * 0.72) : wB;
        const tamDesl = fina ? fs * 0.75 : fs;
        if (d.inline) {
          const tamE = Math.max(10, fs * 0.8);
          const wEtq = Math.round(medir(dz.etq, tamE));
          const xMenos = m + pad + wEtq + g;
          const xMas = m + pad + iw - wTxt - g - wB;
          const xRiel = xMenos + wB + g;
          const wRiel = xMas - g - xRiel;
          riel.izq = xRiel; riel.der = xRiel + Math.max(0, wRiel);
          sub.push({ tipo: 'texto', x: m + pad, y: yy, w: wEtq, h: wB, nivel: 'etiqueta', texto: dz.etq, tam: tamE, color: COLOR.tenue });
          sub.push({ tipo: 'texto', x: m + pad + iw - wTxt, y: yy, w: wTxt, h: wB, nivel: 'valor', texto: txt, tam: fs * 0.9, color: COLOR.acento });
          sub.push({ tipo: 'boton', x: xMenos, y: yy, w: wB, h: wB, nivel: 'valor', texto: '−', accion: `ajuste:${dz.campo}:${-dz.paso}` });
          sub.push({ tipo: 'boton', x: xMas, y: yy, w: wB, h: wB, nivel: 'valor', texto: '+', accion: `ajuste:${dz.campo}:${dz.paso}` });
          if (wRiel > wB) sub.push({ tipo: 'deslizador', x: xRiel, y: yy + (wB - hDesl) / 2, w: wRiel, h: hDesl, nivel: 'valor', min: dz.min, max: dz.max, valor: dz.valor, tam: tamDesl, accion: 'deslizar:' + dz.campo });
        } else {
          sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: d.hCab, nivel: 'etiqueta', texto: dz.etq, tam: Math.max(11, fs * 0.8), color: COLOR.tenue });
          sub.push({ tipo: 'texto', x: m + pad + iw - wTxt, y: yy, w: wTxt, h: d.hCab, nivel: 'valor', texto: txt, tam: fs * 0.9, color: COLOR.acento });
          yy += d.hCab + fs * 0.1;
          sub.push({ tipo: 'boton', x: m + pad, y: yy, w: wB, h: wB, nivel: 'valor', texto: '−', accion: `ajuste:${dz.campo}:${-dz.paso}` });
          sub.push({ tipo: 'boton', x: m + pw - pad - wB, y: yy, w: wB, h: wB, nivel: 'valor', texto: '+', accion: `ajuste:${dz.campo}:${dz.paso}` });
          // Riel entre los dos botones, con área de toque que desborda un poco la fila.
          sub.push({ tipo: 'deslizador', x: m + pad + wB + g, y: yy - g / 2 + (wB - hDesl) / 2, w: pw - 2 * (pad + wB + g), h: hDesl + g, nivel: 'valor', min: dz.min, max: dz.max, valor: dz.valor, tam: tamDesl, accion: 'deslizar:' + dz.campo });
          riel.izq = m + pad + wB + g; riel.der = m + pw - pad - wB - g;
        }
        yy += wB + d.gap; // ya por debajo del área de toque del riel (que desborda g/2 la fila)
        // Rótulos del corrimiento horizontal (solo fotos): «más cerca» al extremo izquierdo del
        // riel (signo negativo, min = −0,08) y «más lejos» al derecho (signo positivo, max = +0,08).
        // Van en una fila propia debajo del riel, con espacio reservado (yy avanzado), así no pisan
        // el riel, los botones −/+ ni la etiqueta del deslizador siguiente. Comparten la opacidad
        // del panel (panel:opciones, que nunca se atenúa) vía el mapeo final de este armar().
        if (dz.campo === 'corrimientoH') {
          const tamR = Math.max(9, fs * 0.75);
          const hR = Math.round(tamR * 1.4);
          const wCerca = Math.ceil(medir('más cerca', tamR));
          const wLejos = Math.ceil(medir('más lejos', tamR));
          let xCerca = riel.izq;
          let xLejos = riel.der - wLejos;
          if (xLejos < xCerca + wCerca + g) {
            // Riel (o medición) que no alcanza para los dos rótulos sin pisarse: se pegan a los
            // bordes internos del panel, que siempre tienen ancho de sobra.
            xCerca = m + pad;
            xLejos = m + pw - pad - wLejos;
          }
          sub.push({ tipo: 'texto', x: xCerca, y: yy, w: wCerca, h: hR, nivel: 'etiqueta', texto: 'más cerca', tam: tamR, color: COLOR.tenue });
          sub.push({ tipo: 'texto', x: xLejos, y: yy, w: wLejos, h: hR, nivel: 'etiqueta', texto: 'más lejos', tam: tamR, color: COLOR.tenue });
          yy += hR + d.gap; // espacio reservado: la fila siguiente arranca más abajo
        }
      }
      sub.push({ tipo: 'boton', x: m + pad, y: yy, w: iw, h: wB, nivel: 'valor', texto: 'Restablecer', accion: 'ajustes:restablecer' });
      yy += wB + pad;
      return { sub, ph: yy - yPanel };
    };
    const elegirDensidad = (disp: number): { sub: Item[]; ph: number } => {
      for (const d of densidades) {
        if (!entraEnAncho(d)) continue;
        const prueba = armar(d);
        if (prueba.ph <= disp) return prueba;
      }
      const factibles = densidades.filter(entraEnAncho);
      return armar(factibles.length ? factibles[factibles.length - 1] : densidades[densidades.length - 1]);
    };
    let elegida = elegirDensidad(dispMax);
    // Último recurso (en celular, con el crédito muy alto, el panel compactado igual pisa la
    // banda): se esconde la banda de crédito (el crédito completo vive en la ficha HTML) y se
    // reevalúan las densidades con todo el alto disponible, para que el panel quede entero visible.
    if (elegida.ph > dispMax && banda) {
      banda = false; hCred = 0; yCred = H - m; suelo = H - m;
      elegida = elegirDensidad(Math.max(0, suelo - yPanel - reservaAviso));
    }
    // Últimísimo recurso (ventana muy baja, p. ej. celular apaisado en ~250 px de alto): se quita
    // la sugerencia del HUD (libera un renglón) y se reevalúan las densidades. Si aun así el
    // panel no entra, queda cortado por abajo: es el límite documentado de alturas mínimas.
    if (elegida.ph > Math.max(0, suelo - yPanel - reservaAviso) && itSugerencia) {
      const k = items.indexOf(itSugerencia);
      if (k >= 0) items.splice(k, 1);
      yPanel = yTop;
      elegida = elegirDensidad(Math.max(0, suelo - yPanel - reservaAviso));
    }
    items.push({ tipo: 'panel', id: 'panel:opciones', x: m, y: yPanel, w: pw, h: elegida.ph, nivel: 'etiqueta' }, ...elegida.sub.map((s) => ({ ...s, panel: 'panel:opciones' } as Item)));
  }
  ponerCredito();
  if (textoAviso) {
    // El aviso va abajo a la derecha, justo sobre la banda de crédito (o del borde). Los paneles
    // abiertos que llegan a esa fila le reservaron el alto (reservaAviso); si aun así alguno la
    // ocupó (ventana extrema, panel desbordado), el aviso sube a la fila libre bajo la botonera —
    // libre porque en ese mismo caso se quitó la sugerencia — y si ahí tampoco cabe sin tapar el
    // panel, se omite: el panel abierto manda sobre un aviso transitorio.
    const xAv = W - m - wAviso;
    const chocaPanel = (y: number): boolean =>
      items.some((p) => p.tipo === 'panel' && p.id && p.id !== 'panel:credito' &&
        xAv + wAviso > p.x && xAv < p.x + p.w && y < p.y + p.h && y + bh > p.y);
    let yAv = Math.max(yPanel, yCred - g - bh);
    if (chocaPanel(yAv)) {
      const sugerenciaViva = Boolean(itSugerencia && items.includes(itSugerencia));
      yAv = !sugerenciaViva && !chocaPanel(yTop) ? yTop : -1;
    }
    if (yAv >= 0) {
      items.push({ tipo: 'panel', id: 'panel:aviso', x: xAv, y: yAv, w: wAviso, h: bh, nivel: 'etiqueta' });
      items.push({ tipo: 'texto', x: xAv + pad, y: yAv, w: wAviso - 2 * pad, h: bh, nivel: 'valor', texto: textoAviso, tam: fs * 0.9, color: COLOR.acento, panel: 'panel:aviso' });
    }
  }
  // Botón «Ejes»: esquina inferior derecha, fuera de la botonera, por encima del renglón del
  // aviso (que se dibuja justo sobre la banda de crédito). No puede pisar paneles abiertos
  // (Objetos, Imprimir, Ajustes, aviso): antes flotaba a altura fija sobre la banda y quedaba
  // metido dentro del panel «Ajustes» (tapaba «Restablecer» y el «+» de la barra Salida en
  // celular). Si pisara alguno, baja debajo del panel más bajo; si tampoco hay lugar entre ese
  // panel y la banda (o el borde), se omite: el eje E del teclado sigue disponible.
  const tamEjes = Math.max(10, Math.round(fs * 0.85));
  const wEjes = Math.round(medir('Ejes', tamEjes) + pad * 1.7);
  const hEjes = Math.round(bh * 0.85);
  const xEjes = W - m - wEjes;
  const baseEjes = Math.max(yPanel, yCred - 2 * g - bh - hEjes);
  const panEjes = items.filter((p) => p.tipo === 'panel' && p.id !== 'panel:credito' && p.id &&
    xEjes + wEjes > p.x && xEjes < p.x + p.w && baseEjes < p.y + p.h && baseEjes + hEjes > p.y);
  const yEjes = panEjes.length ? panEjes.reduce((mx, p) => Math.max(mx, p.y + p.h + g), baseEjes) : baseEjes;
  if (yEjes + hEjes <= (banda ? yCred - g : H - m)) {
    items.push({ tipo: 'boton', x: xEjes, y: yEjes, w: wEjes, h: hEjes, nivel: 'etiqueta', texto: 'Ejes', tam: tamEjes, accion: 'ejes', activo: e.ejes });
  }
  return { ancho: W, alto: H, fs, items, profundidades };
}

function redondeado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Dibuja la interfaz para un ojo (−1 izq., 1 der., 0 sin estéreo). `opacidades` (tanda 4) trae la
 *  opacidad de cada botón (por su acción) y de cada panel abierto (por su id) cuando el objeto 3D o
 *  la foto queda debajo: es un único mapa para los dos ojos, así ambos se dibujan con el mismo valor.
 *  La opacidad solo afecta el dibujo: tocar() y sobreInterfaz() no cambian, todo sigue clicable. */
export function dibujar(ctx: CanvasRenderingContext2D, d: Disposicion, ojo: Ojo, escala: number, opacidades?: Readonly<Record<string, number>>): void {
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.clearRect(0, 0, d.ancho, d.alto);
  ctx.textBaseline = 'middle';
  for (const nivel of ORDEN) {
    const dx = corrimiento(nivel, ojo, d.ancho, d.profundidades);
    ctx.save(); ctx.translate(dx, 0);
    for (const it of d.items) {
      if (it.nivel !== nivel) continue;
      // Clave de opacidad (tanda 4): todo el contenido de un panel comparte la opacidad del panel
      // (por su id); los botones sueltos usan su acción; el resto no lleva clave propia.
      const opKey = it.panel ?? (it.tipo === 'panel' ? it.id : it.tipo === 'boton' ? it.accion : undefined);
      ctx.save();
      if (opKey) ctx.globalAlpha = opacidades?.[opKey] ?? 1;
      const tam = it.tam ?? d.fs;
      ctx.font = `${it.negrita ? '600 ' : ''}${tam}px ${FUENTE}`;
      if (it.tipo === 'panel') {
        ctx.fillStyle = COLOR.panel; redondeado(ctx, it.x, it.y, it.w, it.h, d.fs * 0.6); ctx.fill();
        ctx.strokeStyle = COLOR.borde; ctx.lineWidth = 1; ctx.stroke();
      } else if (it.tipo === 'marco') {
        // Marco de referencia a paralaje cero (idéntica posición en ambos ojos).
        ctx.strokeStyle = it.color ?? COLOR.borde; ctx.lineWidth = 1;
        ctx.strokeRect(it.x + 0.5, it.y + 0.5, Math.max(0, it.w - 1), Math.max(0, it.h - 1));
      } else if (it.tipo === 'boton') {
        const lleno = it.activo || it.primario;
        redondeado(ctx, it.x, it.y, it.w, it.h, it.h / 2);
        ctx.fillStyle = lleno ? COLOR.acento : 'rgba(251,247,236,0.97)'; ctx.fill();
        ctx.strokeStyle = lleno || it.marcado ? COLOR.acento : COLOR.borde; ctx.lineWidth = it.marcado ? 1.8 : 1.2; ctx.stroke();
        ctx.fillStyle = lleno ? COLOR.sobreAcento : it.marcado ? COLOR.acento : COLOR.texto;
        const izq = it.alinear === 'izq';
        ctx.textAlign = izq ? 'left' : 'center';
        ctx.fillText(it.texto ?? '', izq ? it.x + d.fs * 0.8 : it.x + it.w / 2, it.y + it.h / 2 + 0.5);
      } else if (it.tipo === 'deslizador') {
        // Riel horizontal limpio con tramo relleno hasta la manija (desde el centro 0 si el riel
        // incluye negativos) y manija circular de acento, con el mismo mapeo que valorDeDeslizadorEnX.
        const tamS = it.tam ?? 12;
        const rm = Math.max(8, Math.round(tamS * 0.75)); // radio de la manija
        const hR = Math.max(4, Math.round(tamS * 0.3)); // grosor del riel
        const min = it.min ?? 0, max = it.max ?? 1, valor = it.valor ?? min;
        const cy = it.y + it.h / 2;
        const span = Math.max(0, it.w - 2 * rm);
        const fraccion = (v: number): number => (max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0);
        const cx = it.x + rm + fraccion(valor) * span;
        const c0 = it.x + rm + fraccion(0) * span;
        redondeado(ctx, it.x, cy - hR / 2, it.w, hR, hR / 2);
        ctx.fillStyle = COLOR.borde; ctx.fill();
        const inicio = min < 0 ? c0 : it.x; // con min ≥ 0 el tramo arranca en el principio del riel
        const a = Math.min(cx, inicio), b = Math.max(cx, inicio);
        if (b - a >= 1) { redondeado(ctx, a, cy - hR / 2, b - a, hR, hR / 2); ctx.fillStyle = COLOR.acento; ctx.fill(); }
        ctx.beginPath(); ctx.arc(cx, cy, rm, 0, Math.PI * 2);
        ctx.fillStyle = COLOR.acento; ctx.fill();
        ctx.strokeStyle = COLOR.sobreAcento; ctx.lineWidth = Math.max(1.5, tamS * 0.14); ctx.stroke();
      } else {
        ctx.textAlign = 'left';
        ctx.fillStyle = it.tipo === 'enlace' ? COLOR.acento : it.color ?? COLOR.texto;
        ctx.fillText(it.texto ?? '', it.x, it.y + it.h / 2);
        if (it.tipo === 'enlace') { ctx.fillRect(it.x, it.y + it.h / 2 + tam * 0.6, it.w - 2, 1); }
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

/** Qué elemento accionable cae bajo el punto (coordenadas del ojo), considerando el corrimiento de su
 *  nivel. Los deslizadores se seleccionan igual que los botones (compensando el corrimiento del ojo);
 *  el valor para la X tocada lo resuelve valorDeDeslizadorEnX. */
export function tocar(d: Disposicion, x: number, y: number, ojo: Ojo): Item | null {
  for (const nivel of [...ORDEN].reverse()) {
    const dx = corrimiento(nivel, ojo, d.ancho, d.profundidades);
    for (let i = d.items.length - 1; i >= 0; i--) {
      const it = d.items[i];
      if (it.nivel !== nivel || !it.accion) continue;
      if (x - dx >= it.x && x - dx <= it.x + it.w && y >= it.y && y <= it.y + it.h) return it;
    }
  }
  return null;
}
/** Valor de un deslizador para una X tocada o arrastrada (coordenadas del ojo), acotado a [min, max].
 *  Puro: compensa el corrimiento estéreo del nivel del ítem y usa el mismo mapeo que el dibujo
 *  (la manija viaja insetada por su radio dentro de los extremos del riel). */
export function valorDeDeslizadorEnX(item: Item, xOjo: number, ojo: Ojo, anchoOjo: number, profundidades?: Record<Nivel, number>): number {
  const minBruto = item.min ?? 0;
  const maxBruto = item.max ?? 1;
  const min = Number.isFinite(minBruto) ? minBruto : 0;
  const max = Number.isFinite(maxBruto) ? maxBruto : 1;
  const dx = corrimiento(item.nivel, ojo, anchoOjo, profundidades);
  const tam = item.tam ?? 12;
  const rm = Math.max(8, Math.round(tam * 0.75)); // radio de la manija: el mismo cálculo que en dibujar()
  const span = item.w - 2 * rm;
  const t = span > 0 ? (xOjo - dx - (item.x + rm)) / span : 0;
  const tc = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  return min + tc * (max - min);
}

/** ¿El punto cae sobre algún panel, botón, enlace o deslizador? (para no girar el modelo al tocar la interfaz) */
export function sobreInterfaz(d: Disposicion, x: number, y: number, ojo: Ojo): boolean {
  return d.items.some((it) => (it.tipo === 'panel' || it.tipo === 'boton' || it.tipo === 'enlace' || it.tipo === 'deslizador') &&
    x - corrimiento(it.nivel, ojo, d.ancho, d.profundidades) >= it.x && x - corrimiento(it.nivel, ojo, d.ancho, d.profundidades) <= it.x + it.w && y >= it.y && y <= it.y + it.h);
}

/** Rectángulos de los elementos atenuables del HUD (tanda 4), en coordenadas de vista base
 *  (0..d.ancho × 0..d.alto, sin el corrimiento estéreo, que mueve cada elemento menos de un 0,2 %
 *  del ancho). Cada panel abierto sale con su id y cada botón FUERA de paneles con su acción como
 *  id: son las mismas claves que dibujar() busca en el mapa de opacidades. Los botones internos de
 *  un panel no llevan entrada propia: comparten la opacidad de su panel (clave `panel`).
 *  El panel «Ajustes» (panel:opciones) se excluye a propósito: nunca se atenúa — queda siempre
 *  opaco (opacidad 1) mientras está abierto, incluso con el objeto 3D o la foto debajo — porque es
 *  la superficie de control activa: si el usuario está moviendo un deslizador, todo su contenido
 *  (fondo, borde, textos y botones) debe seguir legible. La atenuación sigue intacta para el resto
 *  (botonera superior, panel:credito, panel:lista, panel:impresion, panel:aviso y ejes). */
export function rectangulosElementosHud(d: Disposicion): ElementoHudRect[] {
  const out: ElementoHudRect[] = [];
  for (const it of d.items) {
    if (it.tipo === 'panel' && it.id && it.id !== 'panel:opciones') out.push({ id: it.id, rect: { x: it.x, y: it.y, w: it.w, h: it.h } });
    else if (it.tipo === 'boton' && it.accion && !it.panel) out.push({ id: it.accion, rect: { x: it.x, y: it.y, w: it.w, h: it.h } });
  }
  return out;
}

/** Elemento del HUD bajo el punto (coordenadas de vista), para el hover y el toque de la tanda 4:
 *  el id del panel que contiene el punto (incluidos sus textos, enlaces, deslizadores y botones
 *  internos: todo el panel entero recupera opacidad 1), la acción del botón fuera de paneles, o
 *  null si afuera. Como tocar(), compensa el corrimiento del ojo y revisa de atrás hacia adelante
 *  (los botones se dibujan encima del fondo de su panel). No decide el toque real (eso lo hace
 *  tocar()): solo marca qué elemento recupera opacidad 1. */
export function elementoBajoPuntero(d: Disposicion, xVista: number, yVista: number, ojo: Ojo = 0): string | null {
  const contiene = (it: Item): boolean =>
    puntoEnRect({ x: xVista - corrimiento(it.nivel, ojo, d.ancho, d.profundidades), y: yVista }, { x: it.x, y: it.y, w: it.w, h: it.h });
  for (let i = d.items.length - 1; i >= 0; i--) {
    const it = d.items[i];
    if (!contiene(it)) continue;
    if (it.panel) return it.panel; // cualquier ítem dentro de un panel: el panel entero
    if (it.tipo === 'boton' && it.accion) return it.accion; // botón suelto (botonera superior, ejes)
    if (it.tipo === 'panel' && it.id) return it.id; // fondo del panel
  }
  return null;
}
