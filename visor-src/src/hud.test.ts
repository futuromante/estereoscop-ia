// hud.test.ts — Pruebas Vitest (entorno node) para hud.ts (fase C, tanda 2): el botón y el panel
// «Ajustes» del HUD (que el dibujo duplica en cada ojo), con Ventana + Relieve + Restablecer para
// objetos 3D y Corrimiento horizontal + Corrimiento vertical + Restablecer para fotos; el encuadre
// del panel (dentro de W − 2·m y sin pisar la banda de crédito, en escritorio 600×800 y en celular
// angosto 360×700); los toques sobre deslizadores (tocar y sobreInterfaz, con el corrimiento del
// ojo); y el mapeo puro valorDeDeslizadorEnX de la X tocada o arrastrada al valor acotado del riel.
import { describe, expect, it } from 'vitest';
import { armarDisposicion, corrimiento, dibujar, elementoBajoPuntero, profundidadesHud, PROFUNDIDAD, rectangulosElementosHud, tocar, sobreInterfaz, valorDeDeslizadorEnX, xRelativaAlOjo, type Disposicion, type EstadoHud, type Item } from './hud';
import { calcularOpacidadesHud, OPACIDAD_ATENUADA, OPACIDAD_COMPLETA } from './transparencia-hud';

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
    expect(deslizadores.map((s) => s.accion)).toEqual(['deslizar:ventana', 'deslizar:relieve', 'deslizar:salida']);
    const ventana = deslizadores[0], relieve = deslizadores[1], salida = deslizadores[2];
    expect(ventana.min).toBe(0); expect(ventana.max).toBe(1); expect(ventana.valor).toBe(0.5);
    expect(relieve.min).toBe(0); expect(relieve.max).toBe(1.5); expect(relieve.valor).toBe(1);
    expect(salida.min).toBe(0); expect(salida.max).toBe(1); expect(salida.valor).toBe(0);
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
    expect(acciones).toEqual(['ajuste:ventana:-0.1', 'ajuste:ventana:0.1', 'ajuste:relieve:-0.1', 'ajuste:relieve:0.1', 'ajuste:salida:-0.05', 'ajuste:salida:0.05']);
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
    // el paso es 0,5 %: las etiquetas de corrimiento llevan 1 decimal (con coma)
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '+2,0 %')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '−3,0 %')).toBe(true);
    expect(d.items.some((i) => i.texto === '+2 %')).toBe(false);
    expect(d.items.some((i) => i.texto === '−3 %')).toBe(false);
  });

  it('las etiquetas de corrimiento muestran 1 decimal: +0,5 %, −1,0 % y 0,0 % (nunca redondeadas a entero)', () => {
    const armar = (h: number, v: number): Item[] =>
      armarDisposicion(estadoBase(600, 800, {
        esFoto: true,
        paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
        ajustesEstado: { ventana: 0, relieve: 1, corrimientoH: h, corrimientoV: v },
      }), medirFalsa).items;
    expect(armar(0.005, 0).some((i) => i.texto === '+0,5 %')).toBe(true);
    expect(armar(-0.01, 0).some((i) => i.texto === '−1,0 %')).toBe(true);
    expect(armar(0, 0.025).some((i) => i.texto === '+2,5 %')).toBe(true);
    expect(armar(0, 0).some((i) => i.texto === '0,0 %')).toBe(true);
    // con ventana y relieve siguen enteras (la regla del decimal es solo del corrimiento de fotos)
    const objeto3D = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
      ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
    }), medirFalsa).items;
    expect(objeto3D.some((i) => i.texto === '50 %')).toBe(true);
    expect(objeto3D.some((i) => i.texto === '+0,0 %')).toBe(false);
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
    expect(d.items.filter((i) => i.tipo === 'deslizador').length).toBe(3);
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

  it('cada botón FUERA de paneles sale con su acción como id y su rect exacto, cada panel con su id, y nada de más', () => {
    const elementos = rectangulosElementosHud(d);
    const botonesSueltos = d.items.filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && Boolean(i.accion) && !i.panel);
    const paneles = d.items.filter((i) => i.tipo === 'panel' && i.id);
    const botonesInternos = d.items.filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && Boolean(i.accion) && Boolean(i.panel));
    expect(botonesSueltos.length).toBeGreaterThan(0);
    expect(paneles.length).toBeGreaterThan(0);
    expect(botonesInternos.length).toBeGreaterThan(0); // los deslizadores del panel de ajustes traen − y +
    const panelesAtenuables = paneles.filter((p) => p.id !== 'panel:opciones'); // «Ajustes» nunca se atenúa
    for (const b of botonesSueltos) {
      const el = elementos.find((e) => e.id === b.accion);
      expect(el, `falta el botón ${b.accion}`).toBeTruthy();
      expect(el!.rect).toEqual({ x: b.x, y: b.y, w: b.w, h: b.h });
    }
    for (const p of panelesAtenuables) {
      const el = elementos.find((e) => e.id === p.id);
      expect(el, `falta el panel ${p.id}`).toBeTruthy();
      expect(el!.rect).toEqual({ x: p.x, y: p.y, w: p.w, h: p.h });
    }
    expect(elementos.length).toBe(botonesSueltos.length + panelesAtenuables.length);
    // los botones internos de un panel NO llevan entrada propia: comparten la opacidad de su panel
    for (const b of botonesInternos) {
      expect(elementos.some((e) => e.id === b.accion), `el botón interno ${b.accion} no debería tener entrada propia`).toBe(false);
      expect(b.panel).toBe('panel:opciones');
    }
  });

  it('los ids de todos los elementos son únicos (el mapa de opacidades se indexa por id)', () => {
    const ids = rectangulosElementosHud(d).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('la banda de crédito sale con su id, pero panel:opciones NO (siempre opaco, nunca atenuado)', () => {
    const elementos = rectangulosElementosHud(d);
    expect(elementos.some((e) => e.id === 'panel:credito')).toBe(true);
    expect(elementos.some((e) => e.id === 'panel:opciones'), 'el panel «Ajustes» está excluido de la atenuación').toBe(false);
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

  it('un botón interno del panel devuelve el id del panel (todo el panel recupera opacidad); uno suelto, su acción', () => {
    const restablecer = botonDe(d, 'ajustes:restablecer');
    expect(restablecer.panel).toBe('panel:opciones'); // es interno del panel «Ajustes»
    expect(elementoBajoPuntero(d, restablecer.x + restablecer.w / 2, restablecer.y + restablecer.h / 2, 0)).toBe('panel:opciones');
    const exportar = botonDe(d, 'exportar');
    expect(exportar.panel).toBeUndefined(); // suelto, en la botonera superior
    expect(elementoBajoPuntero(d, exportar.x + exportar.w / 2, exportar.y + exportar.h / 2, 0)).toBe('exportar');
  });

  it('devuelve el id del panel al apuntar sobre cualquier texto, deslizador o botón interno', () => {
    const desl = d.items.find((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador')!;
    expect(desl.panel).toBe('panel:opciones');
    expect(elementoBajoPuntero(d, desl.x + desl.w / 2, desl.y + desl.h / 2, 0)).toBe('panel:opciones');
    const etq = d.items.find((i) => i.tipo === 'texto' && i.panel === 'panel:opciones')!;
    expect(elementoBajoPuntero(d, etq.x + 1, etq.y + etq.h / 2, 0)).toBe('panel:opciones');
    const bInt = d.items.find((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && i.accion === 'ajuste:ventana:0.1')!;
    expect(elementoBajoPuntero(d, bInt.x + bInt.w / 2, bInt.y + bInt.h / 2, 0)).toBe('panel:opciones');
    // y en la lista de objetos, un botón y un texto internos devuelven panel:lista
    const dl = armarDisposicion(estadoBase(600, 800, { paneles: { objetos: true, ficha: false, imprimir: false, ajustes: false } }), medirFalsa);
    const bLista = dl.items.find((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && i.accion === 'objeto:bennu')!;
    expect(elementoBajoPuntero(dl, bLista.x + 2, bLista.y + bLista.h / 2, 0)).toBe('panel:lista');
    const titulo = dl.items.find((i) => i.tipo === 'texto' && i.panel === 'panel:lista')!;
    expect(elementoBajoPuntero(dl, titulo.x + 1, titulo.y + titulo.h / 2, 0)).toBe('panel:lista');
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
    expect(saves).toBe(6); // 3 niveles + panel + texto + botón (cada elemento se dibuja entre save/restore)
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

  it('aplica la misma opacidad al panel entero: fondo, textos, deslizador y botones internos de cada panel', () => {
    const dAjustes = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
      ajustesEstado: { ventana: 0.5, relieve: 1, corrimientoH: 0, corrimientoV: 0 },
    }), medirFalsa);
    const internos = dAjustes.items.filter((i) => i.panel === 'panel:opciones');
    expect(internos.some((i) => i.tipo === 'texto')).toBe(true);
    expect(internos.some((i) => i.tipo === 'deslizador')).toBe(true);
    expect(internos.some((i) => i.tipo === 'boton')).toBe(true);
    const ctx = contextoFalso();
    dibujar(ctx, dAjustes, 0, 1, { 'panel:opciones': 0.3, 'panel:credito': 0.6 });
    // panel «Ajustes» + todo su contenido dibujan con 0,3; la banda de crédito y el suyo con 0,6
    expect(ctx.alphas.filter((a) => a === 0.3).length).toBe(internos.length + 1);
    const credito = dAjustes.items.filter((i) => i.panel === 'panel:credito');
    expect(ctx.alphas.filter((a) => a === 0.6).length).toBe(credito.length + 1);
    // y los botones internos ignoran su acción como clave: no existe opacidad propia por botón interno
    const ctx2 = contextoFalso();
    dibujar(ctx2, dAjustes, 0, 1, { 'ajuste:ventana:0.1': 0.9, 'panel:opciones': 0.3 });
    expect(ctx2.alphas.filter((a) => a === 0.9).length).toBe(0);
    expect(ctx2.alphas.filter((a) => a === 0.3).length).toBe(internos.length + 1);
  });
});

describe('xRelativaAlOjo (arrastre del deslizador sin saltar de ojo)', () => {
  it('en mitad izquierda o vista única la X es clientX − rectLeft; en la derecha se resta ew', () => {
    expect(xRelativaAlOjo(500, 100, 400, 'izq')).toBe(400);
    expect(xRelativaAlOjo(500, 100, 400, 'unica')).toBe(400);
    expect(xRelativaAlOjo(500, 100, 400, 'der')).toBe(0);
  });

  it('si el puntero cruza la mitad durante el arrastre, la referencia queda en la mitad original (y el riel satura)', () => {
    // Pantalla de 800 con mitades de 400. El riel de la vista de cada ojo ocupa x 0..400 (d.ancho = ew).
    const riel: Item = { tipo: 'deslizador', x: 0, y: 0, w: 400, h: 20, nivel: 'etiqueta', min: 0, max: 1, valor: 0.5, tam: 12, accion: 'deslizar:ventana' };
    // Arrastre empezado en la mitad izquierda ('izq'): el puntero avanza hasta la mitad derecha
    // (clientX 650 > ew 400), pero la X se sigue calculando contra la mitad original…
    const xIzq = xRelativaAlOjo(650, 0, 400, 'izq');
    expect(xIzq).toBe(650);
    // …y valorDeDeslizadorEnX satura en el extremo del riel (máximo), sin saltar al otro ojo.
    // Con la reevaluación vieja (ubicar por evento) habría dado ≈ 0,63: un salto a mitad de riel.
    expect(valorDeDeslizadorEnX(riel, xIzq, 1, 400)).toBe(1);
    // Arrastre empezado en la mitad derecha ('der'): el puntero cruza hacia la izquierda
    // (clientX −50 < 0 → −450 respecto de la mitad derecha) y el valor satura en el mínimo.
    const xDer = xRelativaAlOjo(-50, 0, 400, 'der');
    expect(xDer).toBe(-450);
    expect(valorDeDeslizadorEnX(riel, xDer, 1, 400)).toBe(0);
    // En vista única no cambia nada: la X es la cruda.
    expect(xRelativaAlOjo(650, 0, 800, 'unica')).toBe(650);
  });
});

describe('panel «Ajustes» siempre opaco (excluido de la atenuación, fase C tanda 5)', () => {
  const abiertos = { objetos: false, ficha: false, imprimir: false, ajustes: true };

  it('rectangulosElementosHud no trae panel:opciones aunque el panel esté abierto, y sí los demás elementos', () => {
    for (const esFoto of [false, true]) {
      const d = armarDisposicion(estadoBase(600, 720, { esFoto, paneles: abiertos }), medirFalsa);
      const ids = rectangulosElementosHud(d).map((e) => e.id);
      expect(ids).toContain('panel:credito');
      expect(ids).toContain('exportar'); // botonera superior: sigue atenuable
      expect(ids).toContain('ejes');
      expect(ids, 'el panel «Ajustes» queda fuera del mapa: dibujar() lo deja en opacidad 1').not.toContain('panel:opciones');
    }
  });

  it('con cobertura debajo, calcularOpacidadesHud atenúa los demás paneles pero no trae clave para panel:opciones', () => {
    const d = armarDisposicion(estadoBase(600, 720, { paneles: abiertos }), medirFalsa);
    const panel = panelDeAjustes(d.items);
    const banda = bandaDeCredito(d.items);
    const cobertura = {
      tipo: 'puntos' as const,
      puntosPorOjo: [
        [{ x: panel.x + panel.w / 2, y: panel.y + panel.h / 2 }, { x: banda.x + banda.w / 2, y: banda.y + banda.h / 2 }],
        [],
      ],
    };
    const opac = calcularOpacidadesHud(rectangulosElementosHud(d), cobertura, { esMono: false });
    expect(opac['panel:opciones']).toBeUndefined(); // sin clave → dibujar() usa ?? 1: siempre opaco
    expect(opac['panel:credito']).toBe(OPACIDAD_ATENUADA); // el resto sí se atenúa
    for (const b of d.items.filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && Boolean(i.accion) && !i.panel)) {
      expect(opac[b.accion!]).toBe(cubierto(cobertura, b) ? OPACIDAD_ATENUADA : OPACIDAD_COMPLETA);
    }
  });

  function cubierto(cobertura: { tipo: 'puntos'; puntosPorOjo: { x: number; y: number }[][] }, b: Item): boolean {
    return cobertura.puntosPorOjo.some((puntos) => puntos.some((p) =>
      p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h));
  }
});

describe('rótulos «más cerca» y «más lejos» del corrimiento horizontal', () => {
  const abiertos = { objetos: false, ficha: false, imprimir: false, ajustes: true };

  const rotulosDe = (items: Item[]): { cerca: Item; lejos: Item; riel: Item } => {
    const cerca = items.find((i) => i.texto === 'más cerca');
    const lejos = items.find((i) => i.texto === 'más lejos');
    expect(cerca, 'falta el rótulo «más cerca»').toBeTruthy();
    expect(lejos, 'falta el rótulo «más lejos»').toBeTruthy();
    const riel = items.find((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador' && i.accion === 'deslizar:corrimientoH');
    expect(riel, 'falta el riel de corrimientoH').toBeTruthy();
    return { cerca: cerca!, lejos: lejos!, riel: riel! };
  };

  const superponen = (a: Item, b: Item): boolean =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it('existen con panel:opciones, pegados a los extremos del riel: «más cerca» a la izquierda (negativo), «más lejos» a la derecha (positivo)', () => {
    const d = armarDisposicion(estadoBase(600, 720, { esFoto: true, paneles: abiertos }), medirFalsa);
    const { cerca, lejos, riel } = rotulosDe(d.items);
    expect(cerca.panel).toBe('panel:opciones');
    expect(lejos.panel).toBe('panel:opciones');
    expect(cerca.x).toBeCloseTo(riel.x); // alineado al extremo izquierdo del riel (min = −0,08)
    expect(lejos.x + lejos.w).toBeCloseTo(riel.x + riel.w); // alineado al extremo derecho (max = +0,08)
    expect(cerca.x).toBeLessThan(lejos.x);
    // debajo del riel (no encima ni adentro de su fila)
    expect(cerca.y).toBeGreaterThanOrEqual(riel.y + riel.h);
    expect(lejos.y).toBeGreaterThanOrEqual(riel.y + riel.h);
  });

  it('en escritorio (600×720) y celular vertical (195×844) no se superponen con el riel, los botones −/+, la fila siguiente ni entre sí', () => {
    for (const [ancho, alto] of [[600, 720], [195, 844]] as const) {
      const d = armarDisposicion(estadoBase(ancho, alto, { esFoto: true, paneles: abiertos }), medirFalsa);
      const { cerca, lejos, riel } = rotulosDe(d.items);
      const menos = d.items.find((i) => i.tipo === 'boton' && i.accion === 'ajuste:corrimientoH:-0.005')!;
      const mas = d.items.find((i) => i.tipo === 'boton' && i.accion === 'ajuste:corrimientoH:0.005')!;
      expect(menos && mas, 'faltan los botones −/+ de corrimientoH').toBeTruthy();
      // contra el riel (área de toque incluida) y los botones −/+
      expect(superponen(cerca, riel), `ojo ${ancho}×${alto}: rótulo cerca vs riel`).toBe(false);
      expect(superponen(lejos, riel), `ojo ${ancho}×${alto}: rótulo lejos vs riel`).toBe(false);
      expect(superponen(cerca, menos), `ojo ${ancho}×${alto}: rótulo cerca vs −`).toBe(false);
      expect(superponen(cerca, mas), `ojo ${ancho}×${alto}: rótulo cerca vs +`).toBe(false);
      expect(superponen(lejos, menos), `ojo ${ancho}×${alto}: rótulo lejos vs −`).toBe(false);
      expect(superponen(lejos, mas), `ojo ${ancho}×${alto}: rótulo lejos vs +`).toBe(false);
      // contra la etiqueta del deslizador siguiente («Corrimiento vertical» / «Vertical»)
      const etqV = d.items.find((i) => i.tipo === 'texto' && (i.texto === 'Corrimiento vertical' || i.texto === 'Vertical'));
      expect(etqV, 'falta la etiqueta del deslizador vertical').toBeTruthy();
      const abajo = Math.max(cerca.y + cerca.h, lejos.y + lejos.h);
      expect(etqV!.y, `ojo ${ancho}×${alto}: la fila siguiente arranca debajo de los rótulos`).toBeGreaterThanOrEqual(abajo);
      // y los dos rótulos tampoco se pisan entre sí
      expect(superponen(cerca, lejos), `ojo ${ancho}×${alto}: los rótulos se pisan`).toBe(false);
      // con el rótulo «Restablecer» tampoco
      const restablecer = d.items.find((i) => i.accion === 'ajustes:restablecer')!;
      expect(superponen(cerca, restablecer), `ojo ${ancho}×${alto}: rótulo cerca vs Restablecer`).toBe(false);
      expect(superponen(lejos, restablecer), `ojo ${ancho}×${alto}: rótulo lejos vs Restablecer`).toBe(false);
    }
  });

  it('en objetos 3D no aparecen rótulos (solo en el panel «Ajustes de foto»)', () => {
    const d = armarDisposicion(estadoBase(600, 720, { esFoto: false, paneles: abiertos }), medirFalsa);
    expect(d.items.some((i) => i.texto === 'más cerca')).toBe(false);
    expect(d.items.some((i) => i.texto === 'más lejos')).toBe(false);
  });
});

describe('control «Salir de la pantalla» en el HUD', () => {
  it('con salida === 0 no se dibuja el marco y la disparidad del HUD es idéntica a hoy', () => {
    const d = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    expect(d.items.some((i) => i.tipo === 'marco')).toBe(false);
    expect(d.profundidades).toEqual(PROFUNDIDAD);
    expect(profundidadesHud(0, -0.05)).toEqual(PROFUNDIDAD);
  });

  it('con salida > 0 dibuja un marco a paralaje cero y adelanta el HUD por delante del frente con tope', () => {
    const d = armarDisposicion(estadoBase(600, 800, {
      salida: 0.75, dFrenteHud: -0.008,
      ajustesEstado: { ventana: 0, relieve: 1, salida: 0.75, corrimientoH: 0, corrimientoV: 0 },
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    const marco = d.items.find((i) => i.tipo === 'marco');
    expect(marco?.nivel).toBe('etiqueta');
    expect(corrimiento('etiqueta', 1, d.ancho, d.profundidades)).toBe(0); // paralaje cero
    expect(d.profundidades!.valor).toBeLessThan(-0.008); // por delante del frente del objeto
    expect(d.profundidades!.valor).toBeGreaterThanOrEqual(-0.012); // tope de confort
    expect(d.profundidades!.titulo).toBeLessThanOrEqual(-0.012);
    // marco dentro del lienzo y debajo de los paneles (no tapa ni el objeto ni el HUD)
    expect(marco!.x).toBeGreaterThanOrEqual(0);
    expect(marco!.x + marco!.w).toBeLessThanOrEqual(d.ancho);
    const panel = d.items.find((i) => i.id === 'panel:opciones');
    expect(d.items.indexOf(marco!)).toBeLessThan(d.items.indexOf(panel!));
  });

  it('los 3 presets y la barra fina (0 a 1, paso 0,05) están en el panel y marcan el activo', () => {
    const d = armarDisposicion(estadoBase(600, 800, {
      ajustesEstado: { ventana: 0, relieve: 1, salida: 0.75, corrimientoH: 0, corrimientoV: 0 },
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === 'Salir de la pantalla')).toBe(true);
    const presets = d.items.filter((i) => i.tipo === 'boton' && i.accion?.startsWith('salida:'));
    expect(presets.map((p) => [p.texto, p.accion])).toEqual([
      ['Detrás', 'salida:0'], ['En el vidrio', 'salida:0.25'], ['Sale', 'salida:0.75'],
    ]);
    expect(presets.map((p) => Boolean(p.activo))).toEqual([false, false, true]);
    const salida = d.items.find((i) => i.tipo === 'deslizador' && i.accion === 'deslizar:salida')!;
    expect(salida.min).toBe(0); expect(salida.max).toBe(1); expect(salida.valor).toBe(0.75);
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto === '75 %')).toBe(true);
    // los presets y el riel no pisan la banda de crédito
    const banda = bandaDeCredito(d.items);
    expect(presets.every((p) => p.y + p.h <= banda.y)).toBe(true);
    expect(salida.y + salida.h).toBeLessThanOrEqual(banda.y);
  });
});

describe('botón «Salir de la pantalla» en la botonera (visible en la vista inicial)', () => {
  it('está en la barra junto a «Ajustes», antes de «Exportar», con marcado según el panel esté abierto', () => {
    const cerrado = armarDisposicion(estadoBase(600, 800), medirFalsa);
    const boton = cerrado.items.find((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && i.accion === 'panel:salir');
    expect(boton?.texto).toBe('Salir de la pantalla');
    expect(boton?.marcado).toBe(false);
    const orden = cerrado.items
      .filter((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton')
      .map((i) => i.accion ?? '');
    expect(orden.indexOf('panel:salir')).toBeGreaterThan(orden.indexOf('panel:imprimir'));
    expect(orden.indexOf('panel:salir')).toBeLessThan(orden.indexOf('panel:ajustes'));
    expect(orden.indexOf('panel:ajustes')).toBeLessThan(orden.indexOf('exportar'));
    // Alterna el panel «Ajustes», igual que «Ajustes»: con el panel abierto, marcado.
    const abierto = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    expect(abierto.items.find((i) => i.accion === 'panel:salir')?.marcado).toBe(true);
    expect(abierto.items.find((i) => i.accion === 'panel:ajustes')?.marcado).toBe(true);
  });

  it('está presente con el panel cerrado (la vista inicial ya lo muestra) y en todos los modos', () => {
    for (const modo of ['mono', 'cruzado', 'paralelo', 'rojo-cian', 'verde-magenta'] as const) {
      const d = armarDisposicion(estadoBase(600, 800, { modo }), medirFalsa);
      expect(d.items.some((i) => i.tipo === 'boton' && i.accion === 'panel:salir'), `modo ${modo}`).toBe(true);
    }
  });

  it('en celular angosto (W < 520) se abrevia «↗ Sale» (no «Salir», que se lee como salir del visor)', () => {
    const d = armarDisposicion(estadoBase(195, 707), medirFalsa); // tamaño real: mitad de 390 en modo doble
    const boton = d.items.find((i): i is Item & { tipo: 'boton' } => i.tipo === 'boton' && i.accion === 'panel:salir');
    expect(boton?.texto).toBe('↗ Sale');
    expect(boton?.texto).not.toBe('Salir');
  });

  it('no aparece en fotos estéreo: su panel «Ajustes» no tiene salida', () => {
    const d = armarDisposicion(estadoBase(600, 800, { esFoto: true }), medirFalsa);
    expect(d.items.some((i) => i.accion === 'panel:salir')).toBe(false);
    expect(d.items.some((i) => i.accion === 'panel:ajustes')).toBe(true); // «Ajustes» sigue
  });

  it('el panel «Ajustes» abierto deja el botón «Salir de la pantalla» visible (con los presets ahí)', () => {
    const d = armarDisposicion(estadoBase(600, 800, {
      paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    }), medirFalsa);
    expect(d.items.some((i) => i.tipo === 'boton' && i.accion === 'panel:salir')).toBe(true);
    expect(d.items.some((i) => i.tipo === 'boton' && i.accion === 'salida:0.75')).toBe(true);
  });
});

// Crédito REAL del objeto por defecto del visor (Estereoscopio A. Mattey, NMAAHC): la banda
// mide ~295 px de alto en el medio ojo de 195 px. En celular la ficha HTML es una hoja inferior
// de ~137 px, así que el HUD no ve 390×844 sino: modo doble 195×707 (mitad de ojo × escena) y
// mono/anaglifo 390×707. Los tests de la primera pasada usaban 390×844 (viewport entero) y por
// eso no reproducían la página real. Compartido por las pruebas de tamaños reales de esta página.
const creditoReal = {
  texto: 'Estereoscopio, A. Mattey (París, 1905–1920). National Museum of African American History and Culture, ' +
    'Smithsonian Institution, n.º 2017.111.16. Donación de Alan Laird. Modelo 3D: Smithsonian Open Access, CC0 1.0. ' +
    'https://nmaahc.si.edu/object/nmaahc_2017.111.16 — Copia reducida.',
  avisos: [
    'No figura el autor del escaneo, y objectRights dice «No Known Copyright Restrictions».',
    'El CC0 cubre solo el copyright del modelo digital y no autoriza a usar sus logos ni marcas.',
  ],
  nota: null,
};
const ajustesAbiertos = { objetos: false, ficha: false, imprimir: false, ajustes: true } as const;
const ajustesCerrados = { objetos: false, ficha: false, imprimir: false, ajustes: false } as const;
const estadoCelular = (ancho: number, alto: number, abierto = true) => estadoBase(ancho, alto, {
  paneles: abierto ? ajustesAbiertos : ajustesCerrados,
  ajustesEstado: { ventana: 0, relieve: 1, salida: 0, corrimientoH: 0, corrimientoV: 0 },
  credito: creditoReal,
});

describe('panel «Ajustes» sin pisar la banda de crédito (tamaños reales de la página)', () => {
  const superponen = (a: Item, b: Item): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  /** El panel queda entero visible (dentro del lienzo y sin que la banda lo tape), con el
   *  contenido completo; y ningún elemento flotante (Ejes) entra en el panel. */
  const verificar = (ancho: number, alto: number): void => {
    const d = armarDisposicion(estadoCelular(ancho, alto), medirFalsa);
    const panel = panelDeAjustes(d.items);
    const banda = d.items.find((i) => i.tipo === 'panel' && i.id === 'panel:credito');
    expect(panel.y).toBeGreaterThanOrEqual(0);
    if (banda) {
      expect(panel.y + panel.h, `${ancho}×${alto}: el panel no debería pisar la banda de crédito`).toBeLessThanOrEqual(banda.y);
    } else {
      expect(panel.y + panel.h, `${ancho}×${alto}: el panel no debería salir del lienzo`).toBeLessThanOrEqual(alto);
    }
    // el contenido del control sigue completo: los 3 presets, la barra fina y «Restablecer»
    expect(d.items.filter((i) => i.tipo === 'boton' && i.accion?.startsWith('salida:')).map((p) => p.accion))
      .toEqual(['salida:0', 'salida:0.25', 'salida:0.75']);
    expect(d.items.some((i) => i.accion === 'deslizar:salida')).toBe(true);
    expect(d.items.some((i) => i.accion === 'ajustes:restablecer')).toBe(true);
    // «Restablecer» y el «+» de la barra Salida (los puntos señalados por la revisión) quedan
    // dentro del panel y del lienzo, y sin ningún botón flotante encima (el «Ejes» flotante
    // antes caía dentro del panel en 195×707).
    const rest = d.items.find((i) => i.accion === 'ajustes:restablecer')!;
    expect(rest.y + rest.h).toBeLessThanOrEqual(panel.y + panel.h);
    const mas = d.items.find((i) => i.accion === 'ajuste:salida:0.05')!;
    expect(mas.x).toBeLessThanOrEqual(panel.x + panel.w);
    const ejes = d.items.filter((i) => i.accion === 'ejes');
    for (const e of ejes) expect(superponen(e, panel), `${ancho}×${alto}: «Ejes» no debería entrar en el panel`).toBe(false);
  };

  it('en celular con panel abierto (doble 195×707 y único 390×707) el panel queda entero visible sin que el crédito lo tape', () => {
    verificar(195, 707); // cruzado/paralelo: el HUD se arma por ojo, con la ficha como hoja inferior
    verificar(390, 707); // mono/anaglifo: ancho completo, misma escena
  });

  it('con el panel abierto en celular doble el botón flotante «Ejes» se omite (no entra entre panel y banda)', () => {
    const cerrado = armarDisposicion(estadoCelular(195, 707, false), medirFalsa);
    const d = armarDisposicion(estadoCelular(195, 707, true), medirFalsa);
    const banda = d.items.find((i) => i.tipo === 'panel' && i.id === 'panel:credito');
    const panel = panelDeAjustes(d.items);
    const fs = d.fs;
    const hEjes = Math.round(Math.round(fs * 2.1) * 0.85), g = Math.round(fs * 0.45);
    const hueco = (banda ? banda.y : d.alto) - (panel.y + panel.h);
    if (hueco < hEjes + 2 * g) {
      expect(d.items.some((i) => i.accion === 'ejes'), `hueco ${hueco} < ${hEjes + 2 * g}: «Ejes» debería omitirse`).toBe(false);
    } else {
      const ejes = d.items.find((i) => i.accion === 'ejes');
      expect(ejes && !superponen(ejes, panel)).toBe(true);
    }
    // sin panel abierto, «Ejes» vuelve (el hueco es suyo)
    expect(cerrado.items.some((i) => i.accion === 'ejes')).toBe(true);
  });

  it('en escritorio (600×800) con panel abierto, «Ejes» queda visible y fuera del panel', () => {
    const d = armarDisposicion(estadoCelular(600, 800, true), medirFalsa);
    const panel = panelDeAjustes(d.items);
    const ejes = d.items.find((i) => i.accion === 'ejes');
    expect(ejes, 'en escritorio hay lugar: «Ejes» sigue visible').toBeTruthy();
    expect(superponen(ejes!, panel)).toBe(false);
  });

  it('en ventana muy baja (800×210, celular apaisado) el panel se compacta (sugerencia afuera, altos menores) y queda dentro del lienzo', () => {
    // El panel compacto al máximo (5.ª densidad, escala 0,85 + sugerencia afuera) entra en el
    // lienzo desde ~205 px de alto con fs=10 (con margen limpio, desde ~225 px). Por debajo
    // (p. ej. 800×200) queda cortado ~5 px: límite documentado de ventanas mínimas.
    const d = armarDisposicion(estadoCelular(800, 210), medirFalsa);
    // la sugerencia se sacrificó para liberar su renglón (el último recurso del pinch)
    expect(d.items.some((i) => i.tipo === 'texto' && i.texto?.startsWith('Cruzá la mirada'))).toBe(false);
    const panel = panelDeAjustes(d.items);
    expect(panel.y + panel.h, 'el panel completo debe quedar dentro del lienzo').toBeLessThanOrEqual(210);
    // con las altas reducidas, los controles siguen completos
    expect(d.items.filter((i) => i.tipo === 'boton' && i.accion?.startsWith('salida:')).length).toBe(3);
    expect(d.items.some((i) => i.accion === 'ajustes:restablecer')).toBe(true);
  });

  it('la banda de crédito nunca se superpone con el panel cuando está visible', () => {
    for (const [ancho, alto] of [[195, 707], [390, 707], [600, 800]] as const) {
      const d = armarDisposicion(estadoCelular(ancho, alto), medirFalsa);
      const banda = d.items.find((i) => i.tipo === 'panel' && i.id === 'panel:credito');
      if (!banda) continue; // se escondió: no hay nada que solapar
      const panel = panelDeAjustes(d.items);
      expect(superponen(panel, banda), `${ancho}×${alto}`).toBe(false);
    }
  });
});

describe('el aviso transitorio (e.aviso) no tapa los paneles abiertos', () => {
  const superponen = (a: Item, b: Item): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const TEXTO_AVISO = 'No se pudo cargar el modelo: red caída.';
  const avisoEstado = (ancho: number, alto: number, paneles: EstadoHud['paneles']): EstadoHud =>
    estadoBase(ancho, alto, {
      paneles,
      ajustesEstado: { ventana: 0, relieve: 1, salida: 0, corrimientoH: 0, corrimientoV: 0 },
      aviso: TEXTO_AVISO,
      credito: creditoReal,
    });
  const panelAviso = (items: Item[]): Item | undefined =>
    items.find((i) => i.tipo === 'panel' && i.id === 'panel:aviso');
  const panelId = (items: Item[], id: string): Item | undefined =>
    items.find((i) => i.tipo === 'panel' && i.id === id);

  it('con «Ajustes» abierto en 195×707 (página real, aviso activo) el panel reserva la fila: el aviso no pisa el panel ni «Restablecer»', () => {
    const d = armarDisposicion(avisoEstado(195, 707, ajustesAbiertos), medirFalsa);
    const aviso = panelAviso(d.items);
    expect(aviso, 'con aviso activo el aviso se dibuja (la fila quedó reservada)').toBeTruthy();
    const panel = panelId(d.items, 'panel:opciones')!;
    expect(superponen(aviso!, panel), 'el aviso no debería pisar el panel «Ajustes»').toBe(false);
    const rest = d.items.find((i) => i.accion === 'ajustes:restablecer')!;
    expect(superponen(aviso!, rest), 'el aviso no debería pisar «Restablecer»').toBe(false);
    // el panel sigue con el contenido completo (3 presets, barra fina y «Restablecer»)
    expect(d.items.filter((i) => i.accion?.startsWith('salida:')).map((p) => p.accion))
      .toEqual(['salida:0', 'salida:0.25', 'salida:0.75']);
    expect(d.items.some((i) => i.accion === 'deslizar:salida')).toBe(true);
    expect(panel.y + panel.h).toBeLessThanOrEqual(707);
  });

  it('con «Objetos» abierto la lista también reserva la fila del aviso (195×707)', () => {
    const d = armarDisposicion(avisoEstado(195, 707, { objetos: true, ficha: false, imprimir: false, ajustes: false }), medirFalsa);
    const aviso = panelAviso(d.items)!;
    const lista = panelId(d.items, 'panel:lista')!;
    expect(superponen(aviso, lista), 'el aviso no debería pisar la lista de objetos').toBe(false);
  });

  it('sin panel abierto no cambia nada: el aviso queda justo sobre la banda de crédito', () => {
    const d = armarDisposicion(avisoEstado(195, 707, ajustesCerrados), medirFalsa);
    const aviso = panelAviso(d.items)!;
    const banda = panelId(d.items, 'panel:credito');
    expect(banda, 'sin panel abierto la banda de crédito sigue visible').toBeTruthy();
    expect(aviso.y + aviso.h).toBeLessThanOrEqual(banda!.y);
    expect(superponen(aviso, banda!)).toBe(false);
  });

  it('en ventana extrema (195×243, canvas de ~390×380) el panel desborda igual y el aviso se omite en vez de taparlo', () => {
    const d = armarDisposicion(avisoEstado(195, 243, ajustesAbiertos), medirFalsa);
    // El panel no entra ni compactado (límite documentado de alturas mínimas): no hay fila libre
    // ni abajo (panel desbordado) ni bajo la botonera (el panel la cubre): el aviso no se dibuja.
    expect(panelAviso(d.items), 'sin lugar libre, el aviso se omite (el panel abierto manda)').toBeUndefined();
    const panel = panelId(d.items, 'panel:opciones')!;
    expect(panel.y).toBeLessThan(243); // el panel arranca adentro (queda cortado por abajo: límite)
  });

  it('en escritorio ancho el aviso vive en otra columna: no se reserva fila y el panel conserva su densidad holgada', () => {
    const sinAviso = armarDisposicion(estadoBase(800, 400, {
      paneles: ajustesAbiertos,
      ajustesEstado: { ventana: 0, relieve: 1, salida: 0, corrimientoH: 0, corrimientoV: 0 },
    }), medirFalsa);
    const conAviso = armarDisposicion(avisoEstado(800, 400, ajustesAbiertos), medirFalsa);
    const panelSin = panelId(sinAviso.items, 'panel:opciones')!;
    const panelCon = panelId(conAviso.items, 'panel:opciones')!;
    expect(panelCon.h, 'sin reserva: el panel conserva exactamente la densidad de siempre').toBe(panelSin.h);
    const aviso = panelAviso(conAviso.items)!;
    expect(aviso.x, 'el aviso queda a la derecha del panel, sin tocarlo').toBeGreaterThanOrEqual(panelCon.x + panelCon.w);
    expect(superponen(aviso, panelCon)).toBe(false);
  });
});

describe('panel «Ajustes» con mitad de ojo angosta y escena baja (densidad compacta en varias filas)', () => {
  it('«Restablecer» y los 3 presets quedan dentro del lienzo en los tamaños reales (doble y único)', () => {
    // 195×365 es la escena real de una ventana de ~390×500 en cruzado (ficha como hoja inferior):
    // con las densidades «inline» descartadas por ancho, antes quedaba cortado por abajo.
    for (const [ancho, alto] of [[422, 316], [370, 261], [195, 365], [195, 707], [390, 707]] as const) {
      const d = armarDisposicion(estadoCelular(ancho, alto), medirFalsa);
      const panel = panelDeAjustes(d.items);
      expect(panel.y, `${ancho}×${alto}`).toBeGreaterThanOrEqual(0);
      expect(panel.y + panel.h, `${ancho}×${alto}: el panel no debería salir del lienzo`).toBeLessThanOrEqual(alto);
      const rest = d.items.find((i) => i.accion === 'ajustes:restablecer');
      expect(rest, `${ancho}×${alto}: falta «Restablecer»`).toBeTruthy();
      expect(rest!.y + rest!.h, `${ancho}×${alto}: «Restablecer» dentro del lienzo`).toBeLessThanOrEqual(alto);
      const presets = d.items.filter((i) => i.accion?.startsWith('salida:'));
      expect(presets.map((p) => p.accion), `${ancho}×${alto}: presets completos`)
        .toEqual(['salida:0', 'salida:0.25', 'salida:0.75']);
      expect(presets.every((p) => p.y + p.h <= alto), `${ancho}×${alto}: presets dentro del lienzo`).toBe(true);
    }
  });

  it('en 195×365 el panel entra completo con la densidad en dos filas (etiqueta en fila propia, riel debajo)', () => {
    const d = armarDisposicion(estadoCelular(195, 365), medirFalsa);
    const panel = panelDeAjustes(d.items);
    expect(panel.y + panel.h).toBeLessThanOrEqual(365);
    // dos filas: la etiqueta «Ventana» no comparte la fila del riel (a diferencia de las «inline»)
    const etq = d.items.find((i) => i.tipo === 'texto' && i.texto === 'Ventana');
    const riel = d.items.find((i): i is Item & { tipo: 'deslizador' } => i.tipo === 'deslizador' && i.accion === 'deslizar:ventana');
    expect(riel, 'la barra de «Ventana» debería estar').toBeTruthy();
    // y los botones − y + flanquean el riel en la fila de abajo, debajo de la etiqueta
    const menos = d.items.find((i) => i.accion === 'ajuste:ventana:-0.1')!;
    const mas = d.items.find((i) => i.accion === 'ajuste:ventana:0.1')!;
    expect(menos.y, 'la fila del riel arranca debajo de la etiqueta').toBeGreaterThanOrEqual(etq!.y + etq!.h);
    expect(mas.y).toBe(menos.y);
    // el riel queda centrado en esa fila (su rectángulo desborda g/2 para el área de toque)
    expect(riel!.y + riel!.h / 2).toBe(menos.y + menos.h / 2);
  });
});
