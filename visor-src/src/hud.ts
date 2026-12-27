// Interfaz dibujada en un canvas por ojo: cada elemento tiene un nivel de profundidad estéreo.
// Mismos niveles que las tarjetas impresas: título −0,71 %, valores −0,36 %, etiquetas 0 (plano de la pantalla).
// d = x_der − x_izq como fracción del ancho de la vista; negativo = delante de la ventana.

export type Nivel = 'etiqueta' | 'valor' | 'titulo';
export const PROFUNDIDAD: Record<Nivel, number> = { etiqueta: 0, valor: -0.0036, titulo: -0.0071 };
const ORDEN: Nivel[] = ['etiqueta', 'valor', 'titulo']; // de atrás hacia adelante

export const COLOR = {
  fondo: '#fbf7ec', panel: 'rgba(251,247,236,0.97)', borde: '#d8cfbd', texto: '#25221d',
  tenue: '#6d665a', acento: '#1d5f8a', sobreAcento: '#ffffff',
};
export const FUENTE = '"Helvetica Neue", Helvetica, Arial, "DejaVu Sans", sans-serif';

export type Ojo = -1 | 0 | 1;

export interface Item {
  tipo: 'panel' | 'texto' | 'boton' | 'enlace';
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
}
export interface Disposicion { ancho: number; alto: number; fs: number; items: Item[] }

/** Corrimiento horizontal (px) de un nivel para un ojo: x_izq = x0 − d·W/2, x_der = x0 + d·W/2. */
export function corrimiento(nivel: Nivel, ojo: Ojo, ancho: number): number {
  return (ojo * PROFUNDIDAD[nivel] * ancho) / 2;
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
  paneles: { objetos: boolean; ficha: boolean; imprimir: boolean };
  fichaExpandida?: boolean; // si la ficha HTML está expandida, la banda de crédito del canvas se oculta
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
  boton('Exportar', 'exportar');
  const yTop = y + bh + g * 2;

  if (e.sugerencia) items.push({ tipo: 'texto', x: m, y: yTop, w: W - 2 * m, h: fs * 1.4, nivel: 'etiqueta', texto: recortar(medir, e.sugerencia, W - 2 * m, fs * 0.85), tam: fs * 0.85, color: COLOR.tenue });
  const yPanel = yTop + (e.sugerencia ? fs * 1.8 : 0);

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
  // Si está oculta o colapsada (solo título y licencia), la banda sigue visible.
  const banda = !e.paneles.ficha || !e.fichaExpandida || e.paneles.objetos || e.paneles.imprimir;
  const hCred = banda ? cred.h : 0;
  const yCred = H - m - hCred;
  const suelo = banda ? yCred - g : H - m; // los paneles no pisan el crédito

  if (banda) items.push({ tipo: 'panel', x: m, y: yCred, w: W - 2 * m, h: hCred, nivel: 'etiqueta' });
  let yC = yCred + pad;
  if (banda) {
    items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: fs * 1.1, nivel: 'etiqueta', texto: 'CRÉDITO', tam: Math.max(10, fs * 0.72), color: COLOR.tenue });
    yC += fs * 1.15;
    if (etiquetaUso) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: rhC(), nivel: 'etiqueta', texto: etiquetaUso, tam: tc, negrita: true, color: COLOR.acento }); yC += rhC(); }
    for (const l of cred.textos) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: rhC(), nivel: 'etiqueta', texto: l, tam: tc, color: COLOR.texto }); yC += rhC(); }
    yC += fs * 0.15;
    for (const l of cred.notas) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: Math.round(ta * 1.35), nivel: 'etiqueta', texto: l, tam: ta, color: COLOR.tenue }); yC += Math.round(ta * 1.35); }
    for (const l of cred.avisos) { items.push({ tipo: 'texto', x: m + pad, y: yC, w: iwCred, h: Math.round(ta * 1.35), nivel: 'etiqueta', texto: l, tam: ta, color: COLOR.tenue }); yC += Math.round(ta * 1.35); }
  }

  const pw = Math.min(W - 2 * m, Math.round(fs * (angosto ? 28 : 31)));
  if (e.paneles.objetos) {
    const rh = Math.round(fs * 2.0), cab = Math.round(fs * 2.4);
    const filaNC = (e.nc?.hay ?? 0) > 0;
    const disp = suelo - yPanel - cab - pad * 2 - (filaNC ? rh + g : 0);
    const porPag = Math.max(1, Math.floor((disp - rh - g) / (rh + 2)));
    const paginas = Math.max(1, Math.ceil(e.objetos.length / porPag));
    const pag = Math.min(e.paginaLista, paginas - 1);
    const vis = e.objetos.slice(pag * porPag, pag * porPag + porPag);
    const ph = cab + vis.length * (rh + 2) + (paginas > 1 ? rh + g : 0) + (filaNC ? rh + g : 0) + pad * 2;
    items.push({ tipo: 'panel', x: m, y: yPanel, w: pw, h: ph, nivel: 'etiqueta' });
    items.push({ tipo: 'texto', x: m + pad, y: yPanel + pad, w: pw - 2 * pad, h: cab, nivel: 'titulo', texto: `Objetos del catálogo (${e.objetos.length})`, tam: fs * 1.15, negrita: true });
    vis.forEach((o, i) => {
      const yy = yPanel + pad + cab + i * (rh + 2);
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: pw - 2 * pad, h: rh, nivel: 'valor', texto: recortar(medir, o.titulo, pw - 4 * pad, fs), tam: fs, accion: 'objeto:' + o.id, activo: o.id === e.objetos[e.indice]?.id, alinear: 'izq' });
    });
    if (filaNC) {
      const yy = yPanel + ph - pad - rh;
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: pw - 2 * pad, h: rh, nivel: 'valor', texto: e.nc!.mostrar ? `Piezas no comerciales: se muestran (${e.nc!.hay}) · tocá para ocultar` : `Piezas no comerciales: ocultas (${e.nc!.hay}) · tocá para mostrar`, tam: fs * 0.9, accion: 'nc:alternar', activo: e.nc!.mostrar, alinear: 'izq' });
    }
    if (paginas > 1) {
      const yy = yPanel + pad + cab + vis.length * (rh + 2) + g;
      items.push({ tipo: 'boton', x: m + pad, y: yy, w: Math.round(pw / 2 - pad - g / 2), h: rh, nivel: 'valor', texto: '▲ Anteriores', tam: fs * 0.9, accion: 'pagina:-1' });
      items.push({ tipo: 'boton', x: m + pw / 2 + g / 2, y: yy, w: Math.round(pw / 2 - pad - g / 2), h: rh, nivel: 'valor', texto: `▼ Siguientes (${pag + 1}/${paginas})`, tam: fs * 0.9, accion: 'pagina:1' });
    }
  } else if (e.paneles.imprimir) {
    const ph0 = yPanel; let yy = ph0 + pad; const iw = pw - 2 * pad; const sub: Item[] = [];
    sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 2, nivel: 'titulo', texto: 'Imprimir la vista actual', tam: fs * 1.15, negrita: true }); yy += fs * 2.2;
    const fila = (etq: string, ops: { t: string; a: string; act: boolean }[]): void => {
      sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 1.3, nivel: 'etiqueta', texto: etq, tam: Math.max(11, fs * 0.8), color: COLOR.tenue }); yy += fs * 1.4;
      let xx = m + pad;
      for (const o of ops) {
        const w = Math.round(medir(o.t, fs * 0.92) + pad * 1.6);
        if (xx + w > m + pw - pad && xx > m + pad) { xx = m + pad; yy += bh + g; }
        sub.push({ tipo: 'boton', x: xx, y: yy, w, h: bh, nivel: 'valor', texto: o.t, tam: fs * 0.92, accion: o.a, activo: o.act }); xx += w + g;
      }
      yy += bh + g * 2;
    };
    fila('MODO', e.modos.map((md) => ({ t: angosto ? md.corto : md.nombre, a: 'imodo:' + md.id, act: md.id === e.impresion.modo })));
    fila('TAMAÑO', e.impresion.tamanos.map((t) => ({ t: t.nombre, a: 'itam:' + t.id, act: t.id === e.impresion.tamano })));
    const tg = e.impresion.ocupado ? 'Generando…' : 'Generar PNG';
    sub.push({ tipo: 'boton', x: m + pad, y: yy, w: Math.round(medir(tg, fs, true) + pad * 2.4), h: bh, nivel: 'valor', texto: tg, accion: e.impresion.ocupado ? undefined : 'generar', primario: true, negrita: true }); yy += bh + g;
    sub.push({ tipo: 'texto', x: m + pad, y: yy, w: iw, h: fs * 1.3, nivel: 'etiqueta', texto: recortar(medir, 'Incluye la ficha y el crédito completo (autor, licencia y avisos de marca) al pie.', iw, fs * 0.8), tam: fs * 0.8, color: COLOR.tenue }); yy += fs * 1.4;
    items.push({ tipo: 'panel', x: m, y: ph0, w: pw, h: yy - ph0 + pad, nivel: 'etiqueta' }, ...sub);
  }
  if (e.aviso) {
    const t = recortar(medir, e.aviso, W - 2 * m - 2 * pad, fs * 0.9);
    const w = medir(t, fs * 0.9) + pad * 2;
    const yAv = Math.max(yPanel, yCred - g - bh);
    items.push({ tipo: 'panel', x: W - m - w, y: yAv, w, h: bh, nivel: 'etiqueta' });
    items.push({ tipo: 'texto', x: W - m - w + pad, y: yAv, w: w - 2 * pad, h: bh, nivel: 'valor', texto: t, tam: fs * 0.9, color: COLOR.acento });
  }
  // Botón «Ejes»: esquina inferior derecha, fuera de la botonera, por encima del
  // renglón del aviso (que se dibuja justo sobre la banda de crédito).
  const tamEjes = Math.max(10, Math.round(fs * 0.85));
  const wEjes = Math.round(medir('Ejes', tamEjes) + pad * 1.7);
  const hEjes = Math.round(bh * 0.85);
  const yEjes = Math.max(yPanel, yCred - 2 * g - bh - hEjes);
  items.push({ tipo: 'boton', x: W - m - wEjes, y: yEjes, w: wEjes, h: hEjes, nivel: 'etiqueta', texto: 'Ejes', tam: tamEjes, accion: 'ejes', activo: e.ejes });
  return { ancho: W, alto: H, fs, items };
}

function redondeado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Dibuja la interfaz para un ojo (−1 izq., 1 der., 0 sin estéreo). */
export function dibujar(ctx: CanvasRenderingContext2D, d: Disposicion, ojo: Ojo, escala: number): void {
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.clearRect(0, 0, d.ancho, d.alto);
  ctx.textBaseline = 'middle';
  for (const nivel of ORDEN) {
    const dx = corrimiento(nivel, ojo, d.ancho);
    ctx.save(); ctx.translate(dx, 0);
    for (const it of d.items) {
      if (it.nivel !== nivel) continue;
      const tam = it.tam ?? d.fs;
      ctx.font = `${it.negrita ? '600 ' : ''}${tam}px ${FUENTE}`;
      if (it.tipo === 'panel') {
        ctx.fillStyle = COLOR.panel; redondeado(ctx, it.x, it.y, it.w, it.h, d.fs * 0.6); ctx.fill();
        ctx.strokeStyle = COLOR.borde; ctx.lineWidth = 1; ctx.stroke();
      } else if (it.tipo === 'boton') {
        const lleno = it.activo || it.primario;
        redondeado(ctx, it.x, it.y, it.w, it.h, it.h / 2);
        ctx.fillStyle = lleno ? COLOR.acento : 'rgba(251,247,236,0.97)'; ctx.fill();
        ctx.strokeStyle = lleno || it.marcado ? COLOR.acento : COLOR.borde; ctx.lineWidth = it.marcado ? 1.8 : 1.2; ctx.stroke();
        ctx.fillStyle = lleno ? COLOR.sobreAcento : it.marcado ? COLOR.acento : COLOR.texto;
        const izq = it.alinear === 'izq';
        ctx.textAlign = izq ? 'left' : 'center';
        ctx.fillText(it.texto ?? '', izq ? it.x + d.fs * 0.8 : it.x + it.w / 2, it.y + it.h / 2 + 0.5);
      } else {
        ctx.textAlign = 'left';
        ctx.fillStyle = it.tipo === 'enlace' ? COLOR.acento : it.color ?? COLOR.texto;
        ctx.fillText(it.texto ?? '', it.x, it.y + it.h / 2);
        if (it.tipo === 'enlace') { ctx.fillRect(it.x, it.y + it.h / 2 + tam * 0.6, it.w - 2, 1); }
      }
    }
    ctx.restore();
  }
}

/** Qué elemento accionable cae bajo el punto (coordenadas del ojo), considerando el corrimiento de su nivel. */
export function tocar(d: Disposicion, x: number, y: number, ojo: Ojo): Item | null {
  for (const nivel of [...ORDEN].reverse()) {
    const dx = corrimiento(nivel, ojo, d.ancho);
    for (let i = d.items.length - 1; i >= 0; i--) {
      const it = d.items[i];
      if (it.nivel !== nivel || !it.accion) continue;
      if (x - dx >= it.x && x - dx <= it.x + it.w && y >= it.y && y <= it.y + it.h) return it;
    }
  }
  return null;
}
/** ¿El punto cae sobre algún panel o botón? (para no girar el modelo al tocar la interfaz) */
export function sobreInterfaz(d: Disposicion, x: number, y: number, ojo: Ojo): boolean {
  return d.items.some((it) => (it.tipo === 'panel' || it.tipo === 'boton' || it.tipo === 'enlace') &&
    x - corrimiento(it.nivel, ojo, d.ancho) >= it.x && x - corrimiento(it.nivel, ojo, d.ancho) <= it.x + it.w && y >= it.y && y <= it.y + it.h);
}
