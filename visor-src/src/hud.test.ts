// hud.test.ts — Pruebas Vitest (entorno node) para hud.ts (fase C, tanda 2): el botón y el panel
// «Ajustes» del HUD (que el dibujo duplica en cada ojo), con Ventana + Relieve + Restablecer para
// objetos 3D y Corrimiento horizontal + Corrimiento vertical + Restablecer para fotos; el encuadre
// del panel (dentro de W − 2·m y sin pisar la banda de crédito, en escritorio 600×800 y en celular
// angosto 360×700); los toques sobre deslizadores (tocar y sobreInterfaz, con el corrimiento del
// ojo); y el mapeo puro valorDeDeslizadorEnX de la X tocada o arrastrada al valor acotado del riel.
import { describe, expect, it } from 'vitest';
import { armarDisposicion, corrimiento, dibujar, elementoBajoPuntero, PROFUNDIDAD, rectangulosElementosHud, tocar, sobreInterfaz, valorDeDeslizadorEnX, type Disposicion, type EstadoHud, type Item } from './hud';

/** Medición determinista sin DOM: ancho proporcional a la cantidad de caracteres. */
const medirFalsa = (t: string): number => t.length * 6.2;

const MODOS = [
  { id: 'mono', nombre: 'Mono', corto: 'Mono' },
  { id: 'cruzado', nombre: 'Cruzado', corto: 'Cruz.' },
  { id: 'paralelo', nombre: 'Paralelo', corto: 'Paral.' },
  { id: 'rojo-cian', nombre: 'Rojo/cian', corto: 'R/C' },
  { id: 'verde-magenta', nombre: 'Verde/magenta', corto: 'V/M' },
];

function estadoBase(ancho: number, alto: number, extra: Partial<EstadoHud> = {}): EstadoHud {
  return {
    ancho, alto,
    modo: 'cruzado',
    modos: MODOS,
    titulo: '101955 Bennu',
    filas: [],
    indice: 0,
    objetos: [{ id: 'bennu', titulo: '101955 Bennu' }],
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: false },
    paginaLista: 0,
    impresion: { modo: 'cruzado', tamano: 'pantalla', tamanos: [{ id: 'pantalla', nombre: 'Pantalla' }], ocupado: false },
    aviso: '', sugerencia: 'Cruzá la mirada: el ojo derecho mira la mitad izquierda.',
    credito: {
      texto: 'Fotografía: Ada Lovelace, Charles Babbage. Licencia Creative Commons Atribución 4.0 Internacional.',
      avisos: ['Esta obra es una reproducción digital de un fondo de acceso público.'],
      nota: null,
    },
    ...extra,
  };
}

/** El panel de ajustes de una disposición: el panel (rectángulo) que contiene a los deslizadores. */
function panelDeAjustes(items: Item[]): Item {
  const desl = items.find((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador');
  expect(desl, 'la disposición debería tener deslizadores').toBeTruthy();
  const panel = items.find((i) => i.tipo === 'panel' &&
    i.x <= desl!.x && i.x + i.w >= desl!.x + desl!.w && i.y <= desl!.y && i.y + i.h >= desl!.y + desl!.h);
  expect(panel, 'los deslizadores deberían caer dentro de un panel').toBeTruthy();
  return panel!;
}

/** La banda de crédito de una disposición: el panel que contiene al rótulo «CRÉDITO». */
function bandaDeCredito(items: Item[]): Item {
  const rotulo = items.find((i) => i.tipo === 'texto' && i.texto === 'CRÉDITO');
  expect(rotulo, 'la banda de crédito debería estar visible').toBeTruthy();
  const banda = items.find((i) => i.tipo === 'panel' && i.y <= rotulo!.y && i.y + i.h >= rotulo!.y);
  expect(banda).toBeTruthy();
  return banda!;
}

describe('botón «Ajustes» en la barra', () => {
  it('está junto a Imprimir y Exportar, con marcado según el panel esté abierto o cerrado', () => {
    const cerrado = armarDisposicion(estadoBase(600, 800), medirFalsa);
    const boton = cerrado.items.find((i) => i.tipo === 'boton' && i.accion === 'panel:ajustes');
    expect(boton?.texto).toBe('Ajustes');
    expect(boton?.marcado).toBe(false);
    // orden en la barra: … Ficha, Imprimir, Ajustes, Exportar …
    const orden = cerrado.items
      .filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton')
      .map((i) => i.accion ?? '');
    expect(orden.indexOf('panel:imprimir')).toBeLessThan(orden.indexOf('panel:ajustes'));
    expect(orden.indexOf('panel:ajustes')).toBeLessThan(orden.indexOf('exportar'));
    const abierto = armarDisposicion(estadoBase(600, 800, { paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true } }), medirFalsa);
    const marcado = abierto.items.find((i) => i.tipo === 'boton' && i.accion === 'panel:ajustes');
    expect(marcado?.marcado).toBe(true);
  });

  it('con el panel abierto la banda de crédito sigue visible (se respeta igual que Objetos e Imprimir)', () => {
    const abiertaConAjustes = bandaDeCredito(armarDisposicion(estadoBase(600, 800, { paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true } }), medirFalsa).items);
    expect(abiertaConAjustes).toBeTruthy();
  });
});

describe('panel «Ajustes» para objetos 3D', () => {
  const d = armarDisposicion(estadoBase(600, 800, {
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
  }), medirFalsa);

  it('título «Ajustes estéreo» y sin rótulos de foto', () => {
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Ajustes estéreo')).toBe(true);
    expect(d.items.some((i) => i.texto === 'Corrimiento horizontal' || i.texto === 'Horizontal')).toBe(false);
  });

  it('deslizadores Ventana (0 a 1) y Relieve (0 a 1,5) con el valor actual y nivel «valor»', () => {
    const deslizadores = d.items.filter((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador');
    expect(deslizadores.map((s) => s.accion)).toEqual(['deslizar:ventana', 'deslizar:relieve']);
    const ventana = deslizadores[0], relieve = deslizadores[1];
    expect(ventana.min).toBe(0); expect(ventana.max).toBe(1); expect(ventana.valor).toBe(0.5);
    expect(relieve.min).toBe(0); expect(relieve.max).toBe(1.5); expect(relieve.valor).toBe(1);
    expect(deslizadores.every((s) => s.nivel === 'valor')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Ventana')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Relieve')).toBe(true);
    // textos del valor actual: 50 % y 100 %
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '50 %')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '100 %')).toBe(true);
  });

  it('con ventana en 0 muestra «0 % (detrás)»', () => {
    const cero = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
      ajustesEstado: { ventana: 0, relieve: 1.5, corrimientoH: 0, corrimientoV: 0 },
    }), medirFalsa);
    expect(cero.items.some((i) => i.tipo === 'texto' && i.texto === '0 % (detrás)')).toBe(true);
    expect(cero.items.some((i) => i.tipo === 'texto' && i.texto === '150 %')).toBe(true);
  });

  it('botones − y + con las acciones exactas de cada campo, y «Restablecer»', () => {
    const acciones = d.items.filter((i) => i.tipo === 'boton' && i.accion?.startsWith('ajuste:')).map((i) => i.accion);
    expect(acciones).toEqual(['ajuste:ventana:-0.1', 'ajuste:ventana:0.1', 'ajuste:relieve:-0.1', 'ajuste:relieve:0.1']);
    const restablecer = d.items.find((i) => i.accion === 'ajustes:restablecer');
    expect(restablecer?.texto).toBe('Restablecer');
    expect(restablecer?.tipo).toBe('boton');
  });
});

describe('panel «Ajustes» para fotos estéreo', () => {
  const d = armarDisposicion(estadoBase(600, 800, {
    esFoto: true,
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    ajustesEstado: { ventana: 0, relieve: 1, corrimientoH: 0.02, corrimientoV: -0.03 },
  }), medirFalsa);

  it('título «Ajustes de foto» y sin rótulos de objetos 3D', () => {
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Ajustes de foto')).toBe(true);
    expect(d.items.some((i) => i.texto === 'Ventana')).toBe(false);
    expect(d.items.some((i) => i.texto === 'Relieve')).toBe(false);
  });

  it('deslizadores de corrimiento horizontal (±8 %) y vertical (±5 %) con valores con signo', () => {
    const deslizadores = d.items.filter((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador');
    expect(deslizadores.map((s) => s.accion)).toEqual(['deslizar:corrimientoH', 'deslizar:corrimientoV']);
    const h = deslizadores[0], v = deslizadores[1];
    expect(h.min).toBe(-0.08); expect(h.max).toBe(0.08); expect(h.valor).toBe(0.02);
    expect(v.min).toBe(-0.05); expect(v.max).toBe(0.05); expect(v.valor).toBe(-0.03);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Corrimiento horizontal')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Corrimiento vertical')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '+2 %')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '−3 %')).toBe(true);
  });

  it('botones − y + con las acciones exactas de cada corrimiento, y «Restablecer»', () => {
    const acciones = d.items.filter((i) => i.tipo === 'boton' && i.accion?.startsWith('ajuste:')).map((i) => i.accion);
    expect(acciones).toEqual(['ajuste:corrimientoH:-0.005', 'ajuste:corrimientoH:0.005', 'ajuste:corrimientoV:-0.005', 'ajuste:corrimientoV:0.005']);
    expect(d.items.some((i) => i.accion === 'ajustes:restablecer' && i.texto === 'Restablecer')).toBe(true);
  });

  it('en celular angosto (W < 520) las etiquetas se acortan a «Horizontal» y «Vertical»', () => {
    const angosto = armarDisposicion(estadoBase(360, 700, {
      esFoto: true,
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    expect(angosto.items.some((i) => i.tipo === 'texto' && i.texto === 'Horizontal')).toBe(true);
    expect(angosto.items.some((i) => i.tipo === 'texto' && i.texto === 'Vertical')).toBe(true);
    expect(angosto.items.some((i) => i.texto === 'Corrimiento horizontal')).toBe(false);
    expect(angosto.items.some((i) => i.texto === 'Corrimiento vertical')).toBe(false);
  });
});

describe('encuadre del panel «Ajustes»', () => {
  const ajustesEstado = { ventana: 0.4, relieve: 1.2, corrimientoH: 0.03, corrimientoV: -0.02 };
  const panelesAbiertos = { objetos: false, ficha: false, imprimir: false, ajustes: true };

  it('cabe en W − 2·m y sin pisar la banda de crédito, en escritorio (600×800) y celular angosto (360×700)', () => {
    for (const [ancho, alto] of [[600, 800], [360, 700]] as const) {
      for (const esFoto of [false, true]) {
        const d = armarDisposicion(estadoBase(ancho, alto, { esFoto, paneles: panelesAbiertos, ajustesEstado }), medirFalsa);
        const panel = panelDeAjustes(d.items);
        const banda = bandaDeCredito(d.items);
        // el crédito ocupa exactamente el ancho útil (W − 2·m): el panel entra adentro
        expect(panel.x).toBeGreaterThanOrEqual(banda.x);
        expect(panel.x + panel.w).toBeLessThanOrEqual(banda.x + banda.w);
        // y termina antes de la banda: no la pisa
        expect(panel.y + panel.h).toBeLessThanOrEqual(banda.y);
        expect(panel.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('con el crédito muy alto (tope del 42 % del alto) el panel se compacta en vez de pisarlo', () => {
    const d = armarDisposicion(estadoBase(360, 700, {
      paneles: panelesAbiertos,
      ajustesEstado,
      credito: {
        texto: 'Fotografía: Ada Lovelace, Charles Babbage, Grace Hopper, Alan Turing y Margaret Hamilton. ' +
          'Licencia Creative Commons Atribución-CompartirIgual 4.0 Internacional. ' +
          'Reproducción digital de una placa del archivo de acceso público del observatorio.',
        avisos: ['Reproducción digital sin fines comerciales.', 'La marca del archivo no cubre esta reproducción digital.'],
        nota: 'Recorte y procesamiento del par estéreo por el visor.',
      },
    }), medirFalsa);
    const panel = panelDeAjustes(d.items);
    const banda = bandaDeCredito(d.items);
    expect(panel.x + panel.w).toBeLessThanOrEqual(banda.x + banda.w);
    expect(panel.y + panel.h).toBeLessThanOrEqual(banda.y);
    // y los deslizadores siguen ahí (compactados, no eliminados)
    expect(d.items.filter((i) => i.tipo === 'deslizador').length).toBe(2);
    expect(d.items.some((i) => i.accion === 'ajustes:restablecer')).toBe(true);
  });
});

describe('toques sobre deslizadores', () => {
  const d = armarDisposicion(estadoBase(600, 800, {
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
  }), medirFalsa);
  const desl = d.items.find((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador')!;

  it('tocar devuelve el deslizador (como a los botones) y sobreInterfaz lo considera interfaz', () => {
    const hit = tocar(d, desl.x + desl.w / 2, desl.y + desl.h / 2, 0);
    expect(hit?.accion).toBe(desl.accion);
    expect(sobreInterfaz(d, desl.x + desl.w / 2, desl.y + desl.h / 2, 0)).toBe(true);
  });

  it('tocar respeta el corrimiento del ojo (la X se toca donde el ítem fue dibujado)', () => {
    for (const ojo of [-1, 1] as const) {
      const dx = corrimiento(desl.nivel, ojo, d.ancho);
      const hit = tocar(d, desl.x + desl.w / 2 + dx, desl.y + desl.h / 2, ojo);
      expect(hit?.accion).toBe(desl.accion);
    }
  });
});

describe('valorDeDeslizadorEnX', () => {
  // tam 12 → radio de manija rm = 9; el riel útil va de x+9 a x+w−9
  const item: Item = { tipo: 'deslizador', x: 100, y: 40, w: 200, h: 30, nivel: 'valor', min: 0, max: 1, valor: 0.3, tam: 12, accion: 'deslizar:ventana' };

  it('mapea extremos, centro y fuera de rango (acotado a [min, max])', () => {
    expect(valorDeDeslizadorEnX(item, 109, 0, 1000)).toBeCloseTo(0); // x + rm: manija en el mínimo
    expect(valorDeDeslizadorEnX(item, 291, 0, 1000)).toBeCloseTo(1); // x + w − rm: manija en el máximo
    expect(valorDeDeslizadorEnX(item, 200, 0, 1000)).toBeCloseTo(0.5); // centro del riel
    expect(valorDeDeslizadorEnX(item, 0, 0, 1000)).toBe(0); // fuera por la izquierda → acotado
    expect(valorDeDeslizadorEnX(item, 1000, 0, 1000)).toBe(1); // fuera por la derecha → acotado
  });

  it('compensa el corrimiento del ojo (nivel «valor», d = −0,0036 del ancho)', () => {
    const ancho = 1000;
    const dxIzq = corrimiento('valor', -1, ancho);
    const dxDer = corrimiento('valor', 1, ancho);
    expect(dxDer).toBe(-1.8);
    expect(dxDer).toBe(-dxIzq);
    // el toque ocurre donde el ítem fue dibujado para ese ojo (x + dx)
    expect(valorDeDeslizadorEnX(item, 109 + dxDer, 1, ancho)).toBeCloseTo(0);
    expect(valorDeDeslizadorEnX(item, 291 + dxDer, 1, ancho)).toBeCloseTo(1);
    expect(valorDeDeslizadorEnX(item, 200 + dxIzq, -1, ancho)).toBeCloseTo(0.5);
  });

  it('en un riel con negativos (±8 %) el centro del riel vale 0 y los extremos los topes', () => {
    const foto: Item = { ...item, min: -0.08, max: 0.08, valor: 0, accion: 'deslizar:corrimientoH' };
    expect(valorDeDeslizadorEnX(foto, 200, 0, 1000)).toBeCloseTo(0);
    expect(valorDeDeslizadorEnX(foto, 109, 0, 1000)).toBeCloseTo(-0.08);
    expect(valorDeDeslizadorEnX(foto, 291, 0, 1000)).toBeCloseTo(0.08);
    expect(valorDeDeslizadorEnX(foto, 109 + 91, 0, 1000)).toBeCloseTo(0); // mitad del riel útil
  });

  it('sin tam definido usa la misma manija que el dibujo (rm = 9) y valores no finitos no rompen', () => {
    const sinTam: Item = { ...item, tam: undefined };
    expect(valorDeDeslizadorEnX(sinTam, 109, 0, 1000)).toBeCloseTo(0);
    expect(valorDeDeslizadorEnX(sinTam, 291, 0, 1000)).toBeCloseTo(1);
    const raro: Item = { ...item, min: Number.NaN, max: Number.NaN };
    expect(Number.isFinite(valorDeDeslizadorEnX(raro, 200, 0, 1000))).toBe(true);
  });
});

describe('PROFUNDIDAD intacta (tanda 4)', () => {
  it('mantiene los niveles exactos de siempre: etiqueta 0, valor −0,0036 y título −0,0071', () => {
    expect(PROFUNDIDAD).toEqual({ etiqueta: 0, valor: -0.0036, titulo: -0.0071 });
  });
});

describe('rectangulosElementosHud (tanda 4)', () => {
  const d = armarDisposicion(estadoBase(600, 800, {
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
  }), medirFalsa);

  it('cada botón sale con su acción como id y su rect exacto, cada panel con su id, y nada de más', () => {
    const elementos = rectangulosElementosHud(d);
    const botones = d.items.filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && Boolean(i.accion));
    const paneles = d.items.filter((i) => i.tipo === 'panel' && i.id);
    expect(botones.length).toBeGreaterThan(0);
    expect(paneles.length).toBeGreaterThan(0);
    for (const b of botones) {
      const el = elementos.find((e) => e.id === b.accion);
      expect(el, `falta el botón ${b.accion}`).toBeTruthy();
      expect(el!.rect).toEqual({ x: b.x, y: b.y, w: b.w, h: b.h });
    }
    for (const p of paneles) {
      const el = elementos.find((e) => e.id === p.id);
      expect(el, `falta el panel ${p.id}`).toBeTruthy();
      expect(el!.rect).toEqual({ x: p.x, y: p.y, w: p.w, h: p.h });
    }
    expect(elementos.length).toBe(botones.length + paneles.length);
  });

  it('los ids de todos los elementos son únicos (el mapa de opacidades se indexa por id)', () => {
    const ids = rectangulosElementosHud(d).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('los paneles presentes salen con su id: banda de crédito y panel «Ajustes» abierto', () => {
    const elementos = rectangulosElementosHud(d);
    expect(elementos.some((e) => e.id === 'panel:credito')).toBe(true);
    const ajustes = elementos.find((e) => e.id === 'panel:opciones');
    expect(ajustes, 'panel de ajustes').toBeTruthy();
    const panel = panelDeAjustes(d.items);
    expect(ajustes!.rect).toEqual({ x: panel.x, y: panel.y, w: panel.w, h: panel.h });
  });

  it('con «Objetos» o «Imprimir» abiertos salen sus ids, y con aviso el suyo', () => {
    const objetos = rectangulosElementosHud(armarDisposicion(estadoBase(600, 800, { paneles: { objetos: true, ficha: false, imprimir: false, ajustes: false } }), medirFalsa));
    expect(objetos.some((e) => e.id === 'panel:lista')).toBe(true);
    const impresion = rectangulosElementosHud(armarDisposicion(estadoBase(600, 800, { paneles: { objetos: false, ficha: false, imprimir: true, ajustes: false } }), medirFalsa));
    expect(impresion.some((e) => e.id === 'panel:impresion')).toBe(true);
    const conAviso = rectangulosElementosHud(armarDisposicion(estadoBase(600, 800, { aviso: 'No se pudo cargar.' }), medirFalsa));
    expect(conAviso.some((e) => e.id === 'panel:aviso')).toBe(true);
  });
});

describe('elementoBajoPuntero (tanda 4)', () => {
  const d = armarDisposicion(estadoBase(600, 800, {
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
  }), medirFalsa);
  const botonDe = (disp: Disposicion, accion: string): Item & { tipo: 'boton' } => {
    const b = disp.items.find((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && i.accion === accion);
    expect(b, `falta el botón ${accion}`).toBeTruthy();
    return b!;
  };

  it('devuelve la acción del botón bajo el punto, y null afuera de todo', () => {
    const exportar = botonDe(d, 'exportar');
    expect(elementoBajoPuntero(d, exportar.x + exportar.w / 2, exportar.y + exportar.h / 2, 0)).toBe('exportar');
    expect(elementoBajoPuntero(d, d.ancho - 1, 1, 0)).toBe(null); // esquina superior derecha, sin elementos
    expect(elementoBajoPuntero(d, -1, exportar.y + 1, 0)).toBe(null);
  });

  it('devuelve el panel abierto cuando el punto cae en su fondo (no sobre un botón)', () => {
    const panel = panelDeAjustes(d.items);
    const xFondo = panel.x + 2; // entre el borde del panel y su relleno: no pisa botones ni deslizadores
    const yFondo = panel.y + panel.h / 2;
    expect(elementoBajoPuntero(d, xFondo, yFondo, 0)).toBe('panel:opciones');
    expect(elementoBajoPuntero(d, panel.x + panel.w + 10, yFondo, 0)).toBe(null);
  });

  it('prioriza el botón sobre el panel que lo contiene (los botones se dibujan encima)', () => {
    const restablecer = botonDe(d, 'ajustes:restablecer');
    expect(elementoBajoPuntero(d, restablecer.x + restablecer.w / 2, restablecer.y + restablecer.h / 2, 0)).toBe('ajustes:restablecer');
  });

  it('la banda de crédito se identifica como panel:credito', () => {
    const banda = bandaDeCredito(d.items);
    expect(elementoBajoPuntero(d, banda.x + 2, banda.y + 2, 0)).toBe('panel:credito');
  });

  it('compensa el corrimiento del ojo: el punto pega donde el botón fue dibujado en ese ojo', () => {
    const exportar = botonDe(d, 'exportar'); // el último de la barra: su alrededor está vacío
    const dx = corrimiento('valor', 1, d.ancho);
    expect(dx).toBeLessThan(0); // el ojo derecho dibuja los botones corridos a la izquierda
    expect(elementoBajoPuntero(d, exportar.x - 0.5, exportar.y + exportar.h / 2, 1)).toBe('exportar');
    expect(elementoBajoPuntero(d, exportar.x - 0.5, exportar.y + exportar.h / 2, 0)).toBe(null);
    expect(elementoBajoPuntero(d, exportar.x + exportar.w + 0.5, exportar.y + exportar.h / 2, -1)).toBe('exportar');
    expect(elementoBajoPuntero(d, exportar.x + exportar.w + 0.5, exportar.y + exportar.h / 2, 0)).toBe(null);
  });
});

describe('dibujar con opacidades (tanda 4)', () => {
  type Llamada = { m: string; a: unknown[] };
  /** Contexto de canvas mínimo: registra llamadas y los valores asignados a globalAlpha. */
  const contextoFalso = (): CanvasRenderingContext2D & { llamadas: Llamada[]; alphas: number[] } => {
    const llamadas: Llamada[] = [];
    const alphas: number[] = [];
    let alpha = 1;
    const base: Record<string, unknown> = {
      llamadas, alphas,
      font: '', textBaseline: '', textAlign: '', fillStyle: '', strokeStyle: '', lineWidth: 0,
      setTransform: (...a: unknown[]) => { llamadas.push({ m: 'setTransform', a }); },
      clearRect: (...a: unknown[]) => { llamadas.push({ m: 'clearRect', a }); },
      save: () => { llamadas.push({ m: 'save', a: [] }); },
      restore: () => { llamadas.push({ m: 'restore', a: [] }); },
      translate: (...a: unknown[]) => { llamadas.push({ m: 'translate', a }); },
      beginPath: () => { llamadas.push({ m: 'beginPath', a: [] }); },
      moveTo: (...a: unknown[]) => { llamadas.push({ m: 'moveTo', a }); },
      arcTo: (...a: unknown[]) => { llamadas.push({ m: 'arcTo', a }); },
      closePath: () => { llamadas.push({ m: 'closePath', a: [] }); },
      fill: () => { llamadas.push({ m: 'fill', a: [] }); },
      stroke: () => { llamadas.push({ m: 'stroke', a: [] }); },
      fillText: (...a: unknown[]) => { llamadas.push({ m: 'fillText', a }); },
      fillRect: (...a: unknown[]) => { llamadas.push({ m: 'fillRect', a }); },
      arc: (...a: unknown[]) => { llamadas.push({ m: 'arc', a }); },
    };
    Object.defineProperty(base, 'globalAlpha', { get: () => alpha, set: (v: number) => { alpha = v; alphas.push(v); } });
    return base as unknown as CanvasRenderingContext2D & { llamadas: Llamada[]; alphas: number[] };
  };
  const disp: Disposicion = {
    ancho: 600, alto: 800, fs: 15,
    items: [
      { tipo: 'panel', id: 'panel:credito', x: 10, y: 700, w: 580, h: 90, nivel: 'etiqueta' },
      { tipo: 'texto', x: 22, y: 712, w: 100, h: 20, nivel: 'etiqueta', texto: 'CRÉDITO' },
      { tipo: 'boton', x: 500, y: 21, w: 74, h: 31, nivel: 'valor', texto: 'Exportar', accion: 'exportar' },
    ],
  };

  it('aplica la opacidad del mapa al panel y al botón (y deja el texto sin tocar)', () => {
    const ctx = contextoFalso();
    dibujar(ctx, disp, 0, 1, { 'exportar': 0.5, 'panel:credito': 0.25 });
    expect(ctx.alphas).toEqual([0.25, 0.5]); // primero el nivel etiqueta (panel), después valor (botón)
    // el estado queda balanceado: los save/restore del nivel y de cada elemento emparejados
    const saves = ctx.llamadas.filter((l) => l.m === 'save').length;
    const restores = ctx.llamadas.filter((l) => l.m === 'restore').length;
    expect(saves).toBe(restores);
    expect(saves).toBe(5); // 3 niveles + panel + botón
  });

  it('sin opacidades (o sin la clave del elemento) todo se dibuja en 1', () => {
    const sinMapa = contextoFalso();
    dibujar(sinMapa, disp, 0, 1);
    expect(sinMapa.alphas).toEqual([1, 1]);
    const sinClave = contextoFalso();
    dibujar(sinClave, disp, 0, 1, { 'otro': 0.1 });
    expect(sinClave.alphas).toEqual([1, 1]);
  });

  it('con el mapa compartido, ambos ojos reciben exactamente el mismo objeto de opacidades', () => {
    // dibujar no altera el mapa: el mismo objeto sirve para el ojo −1 y el 1 (mismo valor garantizado)
    const opacidades = { 'exportar': 0.5, 'panel:credito': 0.25 };
    const izq = contextoFalso();
    const der = contextoFalso();
    dibujar(izq, disp, -1, 1, opacidades);
    dibujar(der, disp, 1, 1, opacidades);
    expect(izq.alphas).toEqual(der.alphas);
  });
});
