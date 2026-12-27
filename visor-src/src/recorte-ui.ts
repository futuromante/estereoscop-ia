// Modal interactivo de recorte manual de fotos estéreo (mouse y táctil vía Pointer Events).
import { moverRect, redimensionarRect, intercambiarLados, recorteInicial, type ParRecorte, type LadoRecorte, type AsaRecorte } from './recorte-manual';

export interface OpcionesModalRecorte {
  base: HTMLCanvasElement;
  inicial: ParRecorte;
  corteAuto: ParRecorte | null;
  titulo?: string;
  /** Acción alternativa de «Volver al corte automático» cuando no hay corteAuto (p. ej. anaglifo original). */
  onVolverAutomatico?: () => void;
  /** Muestra la nota de que la foto se abrió como anaglifo y que aplicar dos rectángulos la trata como par lateral. */
  avisoAnaglifo?: boolean;
  onAplicar: (par: ParRecorte) => void;
  onCerrar?: () => void;
}

export interface ModalRecorteAbierto { cerrar: () => void }

const COLOR_IZQ = '#1b5e8a';
const COLOR_DER = '#b85d19';
const RADIO_TOQUE = 15; // radio en píxeles de pantalla: hit target de 30 px de diámetro (≥ 22 px)
const LADO_ASA = 12; // lado visual del asa en píxeles de pantalla
const FUENTE_UI = '"Helvetica Neue", Helvetica, Arial, "DejaVu Sans", sans-serif';

function copiarPar(par: ParRecorte): ParRecorte {
  return { izq: { ...par.izq }, der: { ...par.der } };
}

function redondeado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function abrirModalRecorte(opts: OpcionesModalRecorte): ModalRecorteAbierto {
  const { base, corteAuto } = opts;
  const W = Math.max(1, base.width);
  const H = Math.max(1, base.height);
  let par = copiarPar(opts.inicial);
  let ladoActivo: LadoRecorte = 'izq';
  let cerrado = false;
  const otroLado = (lado: LadoRecorte): LadoRecorte => (lado === 'izq' ? 'der' : 'izq');

  const focoPrevio = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const overlay = document.createElement('div');
  overlay.className = 'recorte-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const idTitulo = 'recorte-titulo-' + Math.random().toString(36).slice(2, 8);
  overlay.setAttribute('aria-labelledby', idTitulo);

  const dialogo = document.createElement('div');
  dialogo.className = 'recorte-dialogo';
  dialogo.tabIndex = -1;

  const cabecera = document.createElement('div');
  cabecera.className = 'recorte-cabecera';
  const titulo = document.createElement('h2');
  titulo.id = idTitulo;
  titulo.textContent = opts.titulo ?? 'Recorte manual';
  const ayuda = document.createElement('p');
  ayuda.className = 'recorte-ayuda';
  ayuda.textContent = 'Arrastrá cada rectángulo o sus esquinas para ajustar las dos vistas.';
  const selectorLados = document.createElement('div');
  selectorLados.className = 'recorte-lados';
  selectorLados.setAttribute('role', 'group');
  selectorLados.setAttribute('aria-label', 'Rectángulo activo');
  const btnLadoIzq = document.createElement('button');
  btnLadoIzq.type = 'button';
  btnLadoIzq.className = 'recorte-btn';
  btnLadoIzq.textContent = 'Izquierda';
  btnLadoIzq.setAttribute('aria-pressed', 'true');
  const btnLadoDer = document.createElement('button');
  btnLadoDer.type = 'button';
  btnLadoDer.className = 'recorte-btn';
  btnLadoDer.textContent = 'Derecha';
  btnLadoDer.setAttribute('aria-pressed', 'false');
  selectorLados.append(btnLadoIzq, btnLadoDer);
  cabecera.append(titulo, ayuda, selectorLados);
  if (opts.avisoAnaglifo) {
    const aviso = document.createElement('p');
    aviso.className = 'recorte-ayuda recorte-aviso';
    aviso.setAttribute('role', 'note');
    aviso.textContent = 'Esta foto se abrió como anaglifo rojo/cian. Aplicar dos rectángulos la tratará como un par lado a lado.';
    cabecera.append(aviso);
  }

  const info = document.createElement('p');
  info.className = 'recorte-tamano';
  info.setAttribute('aria-live', 'polite');

  const area = document.createElement('div');
  area.className = 'recorte-area';
  const marco = document.createElement('div');
  marco.className = 'recorte-marco';

  const lienzoBase = document.createElement('canvas');
  lienzoBase.className = 'recorte-base';
  lienzoBase.setAttribute('aria-hidden', 'true');
  const lienzoOverlay = document.createElement('canvas');
  lienzoOverlay.className = 'recorte-overlay';
  lienzoOverlay.setAttribute('aria-label', 'Rectángulos de recorte izquierdo y derecho');
  lienzoOverlay.style.touchAction = 'none';
  marco.append(lienzoBase, lienzoOverlay);
  area.append(marco);

  const acciones = document.createElement('div');
  acciones.className = 'recorte-acciones';

  const btnIntercambiar = document.createElement('button');
  btnIntercambiar.type = 'button';
  btnIntercambiar.className = 'recorte-btn';
  btnIntercambiar.textContent = 'Intercambiar izquierda/derecha';

  const btnAuto = document.createElement('button');
  btnAuto.type = 'button';
  btnAuto.className = 'recorte-btn';
  btnAuto.textContent = 'Volver al corte automático';
  btnAuto.disabled = corteAuto === null && !opts.onVolverAutomatico;

  const btnCerrar = document.createElement('button');
  btnCerrar.type = 'button';
  btnCerrar.className = 'recorte-btn';
  btnCerrar.textContent = 'Cerrar';

  const btnAplicar = document.createElement('button');
  btnAplicar.type = 'button';
  btnAplicar.className = 'recorte-btn primario';
  btnAplicar.textContent = 'Aplicar';

  acciones.append(btnIntercambiar, btnAuto, btnCerrar, btnAplicar);
  dialogo.append(cabecera, info, area, acciones);
  overlay.append(dialogo);

  let cw = 0, ch = 0, dpr = 1;

  const actualizarTexto = (): void => {
    info.textContent = `${par.izq.w} × ${par.izq.h} px · tamaño bloqueado`;
  };

  const aCss = (r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } => ({
    x: (r.x / W) * cw,
    y: (r.y / H) * ch,
    w: (r.w / W) * cw,
    h: (r.h / H) * ch,
  });

  const dibujarBase = (): void => {
    const ctx = lienzoBase.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lienzoBase.width, lienzoBase.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base, 0, 0, base.width, base.height, 0, 0, lienzoBase.width, lienzoBase.height);
  };

  const dibujarOverlay = (): void => {
    const ctx = lienzoOverlay.getContext('2d');
    if (!ctx || cw <= 0 || ch <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    // Oscurece suavemente lo que queda fuera de los recortes para destacar las dos vistas.
    ctx.fillStyle = 'rgba(42, 36, 29, 0.30)';
    ctx.fillRect(0, 0, cw, ch);
    for (const lado of ['izq', 'der'] as const) {
      const rc = aCss(par[lado]);
      ctx.clearRect(rc.x, rc.y, rc.w, rc.h);
    }

    const lados: { lado: LadoRecorte; color: string; etiqueta: string }[] = [
      { lado: 'izq', color: COLOR_IZQ, etiqueta: 'Izq.' },
      { lado: 'der', color: COLOR_DER, etiqueta: 'Der.' },
    ];
    // El lado activo se dibuja último para que quede al frente cuando ambos se superponen.
    const orden = [otroLado(ladoActivo), ladoActivo]
      .map((lado) => lados.find((l) => l.lado === lado)!);
    for (const { lado, color, etiqueta } of orden) {
      const rc = aCss(par[lado]);
      ctx.fillStyle = color + '26';
      ctx.fillRect(rc.x, rc.y, rc.w, rc.h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(rc.x + 1.5, rc.y + 1.5, Math.max(0, rc.w - 3), Math.max(0, rc.h - 3));

      // Etiqueta visible dentro del rectángulo.
      ctx.font = `600 12px ${FUENTE_UI}`;
      const tw = ctx.measureText(etiqueta).width;
      const lw = tw + 12, lh = 20;
      let lx = rc.x + 6, ly = rc.y + 6;
      if (lx + lw > cw - 2) lx = Math.max(2, cw - lw - 2);
      if (ly + lh > ch - 2) ly = Math.max(2, ch - lh - 2);
      ctx.fillStyle = color;
      redondeado(ctx, lx, ly, lw, lh, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(etiqueta, lx + 6, ly + lh / 2 + 0.5);

      // Cuatro asas en las esquinas.
      const esquinas: [number, number][] = [
        [rc.x, rc.y], [rc.x + rc.w, rc.y], [rc.x, rc.y + rc.h], [rc.x + rc.w, rc.y + rc.h],
      ];
      for (const [hx, hy] of esquinas) {
        const s = LADO_ASA;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(hx - s / 2, hy - s / 2, s, s);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(hx - s / 2, hy - s / 2, s, s);
      }
    }
  };

  const redibujar = (): void => {
    actualizarTexto();
    dibujarOverlay();
  };

  const actualizarBotonesLado = (): void => {
    btnLadoIzq.setAttribute('aria-pressed', String(ladoActivo === 'izq'));
    btnLadoDer.setAttribute('aria-pressed', String(ladoActivo === 'der'));
  };

  const elegirLadoActivo = (lado: LadoRecorte): void => {
    ladoActivo = lado;
    actualizarBotonesLado();
    dibujarOverlay();
  };

  const ajustar = (): void => {
    if (cerrado) return;
    const aw = area.clientWidth, ah = area.clientHeight;
    if (aw <= 0) return;
    // En móvil el diálogo tiene alto automático: el área puede depender del contenido (o medir 0),
    // así que el alto máximo se calcula desde la ventana menos la cabecera, la info, las acciones y márgenes.
    const enMovil = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 520px)').matches;
    // Piso operable: si la ventana es más baja que cabecera + info + acciones + márgenes,
    // el diálogo hace scroll (overflow-y: auto) en vez de colapsar el lienzo a 1 px.
    const ahVentana = Math.max(140, (window.visualViewport?.height ?? window.innerHeight) -
      cabecera.offsetHeight - info.offsetHeight - acciones.offsetHeight - 64);
    const ahDisponible = enMovil ? ahVentana : ah;
    if (ahDisponible <= 0) return;
    const escala = Math.min(aw / W, ahDisponible / H);
    cw = Math.max(1, Math.floor(W * escala));
    ch = Math.max(1, Math.floor(H * escala));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    marco.style.width = `${cw}px`;
    marco.style.height = `${ch}px`;
    for (const c of [lienzoBase, lienzoOverlay]) {
      c.style.width = `${cw}px`;
      c.style.height = `${ch}px`;
      c.width = Math.max(1, Math.round(cw * dpr));
      c.height = Math.max(1, Math.round(ch * dpr));
    }
    dibujarBase();
    dibujarOverlay();
  };

  interface Arrastre {
    tipo: 'mover' | 'redimensionar';
    lado: LadoRecorte;
    asa?: AsaRecorte;
    puntero: number;
    inicioImagenX: number;
    inicioImagenY: number;
    parInicial: ParRecorte;
  }
  let arrastre: Arrastre | null = null;

  const puntoImagen = (ev: PointerEvent): { x: number; y: number } => {
    const rc = lienzoOverlay.getBoundingClientRect();
    const x = rc.width > 0 ? ((ev.clientX - rc.left) / rc.width) * W : 0;
    const y = rc.height > 0 ? ((ev.clientY - rc.top) / rc.height) * H : 0;
    return { x, y };
  };

  const buscarAsa = (p: { x: number; y: number }): { lado: LadoRecorte; asa: AsaRecorte } | null => {
    const rc = lienzoOverlay.getBoundingClientRect();
    if (rc.width <= 0 || rc.height <= 0) return null;
    const sx = rc.width / W, sy = rc.height / H;
    // El lado activo se prueba primero: si los rectángulos coinciden, sus asas siguen siendo accesibles.
    for (const lado of [ladoActivo, otroLado(ladoActivo)]) {
      const r = par[lado];
      const esquinas: [AsaRecorte, number, number][] = [
        ['nw', r.x, r.y],
        ['ne', r.x + r.w, r.y],
        ['sw', r.x, r.y + r.h],
        ['se', r.x + r.w, r.y + r.h],
      ];
      let mejor: { lado: LadoRecorte; asa: AsaRecorte } | null = null;
      let mejorDist = RADIO_TOQUE;
      for (const [asa, cx, cy] of esquinas) {
        const d = Math.hypot((p.x - cx) * sx, (p.y - cy) * sy);
        if (d <= mejorDist) { mejorDist = d; mejor = { lado, asa }; }
      }
      if (mejor) return mejor;
    }
    return null;
  };

  const ladoEn = (p: { x: number; y: number }): LadoRecorte | null => {
    for (const lado of [ladoActivo, otroLado(ladoActivo)]) {
      const r = par[lado];
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return lado;
    }
    return null;
  };

  const actualizarCursor = (p: { x: number; y: number }): void => {
    if (arrastre) return;
    const asa = buscarAsa(p);
    if (asa) {
      const diagonal = asa.asa === 'nw' || asa.asa === 'se';
      lienzoOverlay.style.cursor = diagonal ? 'nwse-resize' : 'nesw-resize';
      return;
    }
    lienzoOverlay.style.cursor = ladoEn(p) ? 'move' : 'default';
  };

  const onPointerDown = (ev: PointerEvent): void => {
    if (arrastre) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const p = puntoImagen(ev);
    const asa = buscarAsa(p);
    let lado: LadoRecorte | null = null;
    let tipo: 'mover' | 'redimensionar' = 'mover';
    if (asa) {
      lado = asa.lado;
      tipo = 'redimensionar';
    } else {
      lado = ladoEn(p);
    }
    if (!lado) return;
    ev.preventDefault();
    if (lado !== ladoActivo) elegirLadoActivo(lado);
    arrastre = {
      tipo,
      lado,
      asa: asa?.asa,
      puntero: ev.pointerId,
      inicioImagenX: p.x,
      inicioImagenY: p.y,
      parInicial: copiarPar(par),
    };
    try { lienzoOverlay.setPointerCapture(ev.pointerId); } catch { /* puntero sintético o cancelado */ }
    actualizarCursor(p);
  };

  const onPointerMove = (ev: PointerEvent): void => {
    const p = puntoImagen(ev);
    if (!arrastre) { actualizarCursor(p); return; }
    if (ev.pointerId !== arrastre.puntero) return;
    ev.preventDefault();
    const dx = p.x - arrastre.inicioImagenX;
    const dy = p.y - arrastre.inicioImagenY;
    if (arrastre.tipo === 'mover') {
      par = moverRect(arrastre.parInicial, arrastre.lado, dx, dy, W, H);
    } else {
      par = redimensionarRect(arrastre.parInicial, arrastre.lado, arrastre.asa!, dx, dy, W, H);
    }
    redibujar();
  };

  const soltarPuntero = (ev: PointerEvent): void => {
    if (!arrastre || ev.pointerId !== arrastre.puntero) return;
    arrastre = null;
    try { lienzoOverlay.releasePointerCapture(ev.pointerId); } catch { /* ya liberado */ }
    actualizarCursor(puntoImagen(ev));
  };

  lienzoOverlay.addEventListener('pointerdown', onPointerDown);
  lienzoOverlay.addEventListener('pointermove', onPointerMove);
  lienzoOverlay.addEventListener('pointerup', soltarPuntero);
  lienzoOverlay.addEventListener('pointercancel', soltarPuntero);
  lienzoOverlay.addEventListener('pointerleave', (ev) => {
    if (!arrastre) actualizarCursor(puntoImagen(ev));
  });

  const enfocables = (): HTMLElement[] => {
    const selector = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    return Array.from(dialogo.querySelectorAll<HTMLElement>(selector))
      .filter((el) => !el.hidden && el.getAttribute('aria-hidden') !== 'true');
  };

  const cerrar = (): void => {
    if (cerrado) return;
    cerrado = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    ro?.disconnect();
    window.removeEventListener('resize', ajustar);
    window.removeEventListener('keydown', onKeyWindow, true);
    overlay.remove();
    if (focoPrevio && document.contains(focoPrevio)) {
      try { focoPrevio.focus(); } catch { /* sin foco */ }
    }
    opts.onCerrar?.();
  };

  const onKeyWindow = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cerrar();
      return;
    }
    if (ev.key === 'Tab') {
      const lista = enfocables();
      if (lista.length === 0) {
        ev.preventDefault();
        try { dialogo.focus({ preventScroll: true }); } catch { /* sin foco */ }
        return;
      }
      const actual = document.activeElement;
      const indice = actual instanceof HTMLElement ? lista.indexOf(actual) : -1;
      if (ev.shiftKey) {
        if (indice <= 0) {
          ev.preventDefault();
          lista[lista.length - 1].focus();
        }
      } else if (indice < 0 || indice === lista.length - 1) {
        ev.preventDefault();
        lista[0].focus();
      }
    }
  };
  // En captura para manejar Escape y atrapar Tab antes de que otros listeners del documento reaccionen.
  window.addEventListener('keydown', onKeyWindow, true);

  overlay.addEventListener('keydown', (ev) => {
    // Los atajos del visor (flechas, E, etc.) no deben actuar con el modal abierto.
    ev.stopPropagation();
  });

  btnLadoIzq.addEventListener('click', () => elegirLadoActivo('izq'));
  btnLadoDer.addEventListener('click', () => elegirLadoActivo('der'));
  btnIntercambiar.addEventListener('click', () => {
    par = intercambiarLados(par);
    redibujar();
  });
  btnAuto.addEventListener('click', () => {
    if (corteAuto !== null) {
      par = recorteInicial(W, H, corteAuto);
      redibujar();
      return;
    }
    if (!opts.onVolverAutomatico) return;
    opts.onVolverAutomatico();
    cerrar();
  });
  btnAplicar.addEventListener('click', () => {
    const aplicado = copiarPar(par);
    opts.onAplicar(aplicado);
    cerrar();
  });
  btnCerrar.addEventListener('click', cerrar);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => ajustar()) : null;
  let rafId: number | null = requestAnimationFrame(() => {
    rafId = null;
    ajustar();
    try { dialogo.focus({ preventScroll: true }); } catch { /* sin foco */ }
  });

  document.body.append(overlay);
  ro?.observe(area);
  window.addEventListener('resize', ajustar);
  ajustar();
  actualizarTexto();
  actualizarBotonesLado();
  try { dialogo.focus({ preventScroll: true }); } catch { /* sin foco */ }

  return { cerrar };
}
