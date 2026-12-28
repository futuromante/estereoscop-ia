// transparencia-hud.test.ts — Pruebas Vitest (entorno node) para transparencia-hud.ts (fase C,
// tanda 4): las primitivas puras puntoEnRect, rectsSeSuperponen y proyectarCajaARect2D, y el mapa
// único de opacidades calcularOpacidadesHud: atenuación cuando el objeto (puntos por ojo) o la foto
// (rectángulos por ojo) queda debajo de un botón o panel en alguno de los ojos, recuperación con
// hover/toque (activosIds) y modo mono sin atenuación.
import { describe, expect, it } from 'vitest';
import {
  OPACIDAD_COMPLETA, OPACIDAD_ATENUADA, puntoEnRect, rectsSeSuperponen, proyectarCajaARect2D,
  calcularOpacidadesHud, type CoberturaHud, type ElementoHudRect, type Punto2D, type Rect2D,
} from './transparencia-hud';
import { armarDisposicion, rectangulosElementosHud, type EstadoHud } from './hud';

describe('puntoEnRect', () => {
  const r: Rect2D = { x: 10, y: 20, w: 100, h: 50 };

  it('true dentro y en los bordes (límites incluidos), false afuera', () => {
    expect(puntoEnRect({ x: 60, y: 45 }, r)).toBe(true); // centro
    expect(puntoEnRect({ x: 10, y: 20 }, r)).toBe(true); // esquina superior izquierda
    expect(puntoEnRect({ x: 110, y: 70 }, r)).toBe(true); // esquina inferior derecha
    expect(puntoEnRect({ x: 10, y: 45 }, r)).toBe(true); // borde izquierdo
    expect(puntoEnRect({ x: 60, y: 70 }, r)).toBe(true); // borde inferior
    expect(puntoEnRect({ x: 9.999, y: 45 }, r)).toBe(false);
    expect(puntoEnRect({ x: 110.001, y: 45 }, r)).toBe(false);
    expect(puntoEnRect({ x: 60, y: 19.999 }, r)).toBe(false);
    expect(puntoEnRect({ x: 60, y: 70.001 }, r)).toBe(false);
  });
});

describe('rectsSeSuperponen', () => {
  const a: Rect2D = { x: 0, y: 0, w: 100, h: 50 };

  it('true con área positiva, incluso si uno contiene al otro', () => {
    expect(rectsSeSuperponen(a, { x: 50, y: 25, w: 100, h: 25 })).toBe(true); // pisa la esquina
    expect(rectsSeSuperponen(a, { x: 10, y: 10, w: 20, h: 20 })).toBe(true); // contenido dentro
    expect(rectsSeSuperponen({ x: -10, y: -10, w: 200, h: 100 }, a)).toBe(true); // contiene a a
  });

  it('false si solo se tocan los bordes (sin área) o si están disjuntos', () => {
    expect(rectsSeSuperponen(a, { x: 100, y: 0, w: 10, h: 10 })).toBe(false); // bordes que se tocan en x
    expect(rectsSeSuperponen(a, { x: 0, y: 50, w: 10, h: 10 })).toBe(false); // bordes que se tocan en y
    expect(rectsSeSuperponen(a, { x: 200, y: 200, w: 10, h: 10 })).toBe(false);
    expect(rectsSeSuperponen(a, { x: -50, y: 200, w: 10, h: 10 })).toBe(false);
  });
});

describe('proyectarCajaARect2D', () => {
  const W = 800, H = 600;

  it('sin esquinas devuelve null', () => {
    expect(proyectarCajaARect2D([], W, H)).toBe(null);
  });

  it('envuelve el mínimo rectángulo de las esquinas cuando todo está adentro', () => {
    const esquinas: Punto2D[] = [{ x: 100, y: 50 }, { x: 300, y: 50 }, { x: 300, y: 200 }, { x: 100, y: 200 }];
    expect(proyectarCajaARect2D(esquinas, W, H)).toEqual({ x: 100, y: 50, w: 200, h: 150 });
    // desordenadas o repetidas: el envolvente es el mismo
    const revuelta = [esquinas[2], esquinas[0], esquinas[0], esquinas[3], esquinas[1]];
    expect(proyectarCajaARect2D(revuelta, W, H)).toEqual({ x: 100, y: 50, w: 200, h: 150 });
  });

  it('recorta a la vista lo que se sale (la caja puede quedar parcialmente afuera)', () => {
    const izquierda: Punto2D[] = [{ x: -50, y: 10 }, { x: 30, y: 40 }];
    expect(proyectarCajaARect2D(izquierda, W, H)).toEqual({ x: 0, y: 10, w: 30, h: 30 });
    const abajoDerecha: Punto2D[] = [{ x: 700, y: 500 }, { x: 900, y: 700 }];
    expect(proyectarCajaARect2D(abajoDerecha, W, H)).toEqual({ x: 700, y: 500, w: 100, h: 100 });
    const gigante: Punto2D[] = [{ x: -100, y: -100 }, { x: 1000, y: 800 }];
    expect(proyectarCajaARect2D(gigante, W, H)).toEqual({ x: 0, y: 0, w: W, h: H });
  });

  it('devuelve null si el recorte queda con ancho o alto ≤ 0 (todo afuera de la vista)', () => {
    expect(proyectarCajaARect2D([{ x: -30, y: 10 }, { x: -5, y: 40 }], W, H)).toBe(null); // todo a la izquierda
    expect(proyectarCajaARect2D([{ x: 10, y: 700 }, { x: 40, y: 900 }], W, H)).toBe(null); // todo abajo
    expect(proyectarCajaARect2D([{ x: 10, y: 10 }], W, H)).toBe(null); // un punto: ancho y alto 0
    expect(proyectarCajaARect2D([{ x: 10, y: 10 }, { x: 10, y: 60 }], W, H)).toBe(null); // vertical: ancho 0
  });
});

describe('calcularOpacidadesHud con puntos de objeto 3D (estéreo)', () => {
  const elementos: ElementoHudRect[] = [
    { id: 'exportar', rect: { x: 500, y: 10, w: 80, h: 30 } },
    { id: 'panel:lista', rect: { x: 10, y: 120, w: 300, h: 200 } },
    { id: 'ejes', rect: { x: 700, y: 500, w: 60, h: 24 } },
  ];

  it('el botón cubierto en alguno de los ojos queda atenuado, y el despejado queda en 1', () => {
    const izquierda: Punto2D[] = [{ x: 510, y: 20 }]; // cae dentro de «exportar»
    const derecha: Punto2D[] = [{ x: 100, y: 400 }]; // no toca a ningún elemento
    const r = calcularOpacidadesHud(elementos, { tipo: 'puntos', puntosPorOjo: [izquierda, derecha] }, { esMono: false });
    expect(r['exportar']).toBe(OPACIDAD_ATENUADA);
    expect(r['panel:lista']).toBe(OPACIDAD_COMPLETA);
    expect(r['ejes']).toBe(OPACIDAD_COMPLETA);
  });

  it('cubierto solo en el ojo derecho también se atenúa (alguno de los ojos alcanza)', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'puntos', puntosPorOjo: [[], [{ x: 700, y: 510 }]] }, { esMono: false });
    expect(r['ejes']).toBe(OPACIDAD_ATENUADA);
    expect(r['exportar']).toBe(OPACIDAD_COMPLETA);
  });

  it('el mapa es uno solo compartido por los dos ojos: cada id aparece una única vez y con el mismo valor', () => {
    // ojo izquierdo cubre a «exportar», ojo derecho cubre a «panel:lista»: un solo mapa, mismo valor
    const r = calcularOpacidadesHud(elementos, { tipo: 'puntos', puntosPorOjo: [[{ x: 510, y: 20 }], [{ x: 20, y: 200 }]] }, { esMono: false });
    expect(Object.keys(r).sort()).toEqual(['ejes', 'exportar', 'panel:lista']);
    expect(r['exportar']).toBe(OPACIDAD_ATENUADA);
    expect(r['panel:lista']).toBe(OPACIDAD_ATENUADA);
    expect(r['exportar']).toBe(r['panel:lista']); // el mismo valor se dibuja en los dos ojos
  });

  it('un punto en el borde del rect cuenta como cubierto (límites incluidos)', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'puntos', puntosPorOjo: [[{ x: 500, y: 40 }], []] }, { esMono: false });
    expect(r['exportar']).toBe(OPACIDAD_ATENUADA);
  });

  it('sin cobertura (ojos con listas vacías) todo queda en 1', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'puntos', puntosPorOjo: [[], []] }, { esMono: false });
    expect(Object.values(r).every((o) => o === OPACIDAD_COMPLETA)).toBe(true);
  });
});

describe('calcularOpacidadesHud con rectángulos de foto estéreo', () => {
  const elementos: ElementoHudRect[] = [
    { id: 'panel:credito', rect: { x: 10, y: 400, w: 580, h: 90 } },
    { id: 'mover', rect: { x: 200, y: 10, w: 70, h: 30 } },
  ];

  it('el elemento superpuesto con el rect de la foto queda atenuado, el despejado en 1', () => {
    const fotoIzq: Rect2D = { x: 0, y: 300, w: 400, h: 250 };
    const r = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [fotoIzq, null] }, { esMono: false });
    expect(r['panel:credito']).toBe(OPACIDAD_ATENUADA);
    expect(r['mover']).toBe(OPACIDAD_COMPLETA);
  });

  it('un rect nulo en un ojo no cubre nada, pero la superposición en el otro ojo sí', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [null, { x: 190, y: 5, w: 50, h: 20 }] }, { esMono: false });
    expect(r['mover']).toBe(OPACIDAD_ATENUADA);
    expect(r['panel:credito']).toBe(OPACIDAD_COMPLETA);
  });

  it('el borde de la foto que apenas toca al elemento no lo atenúa (se pide área positiva)', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [{ x: 0, y: 490, w: 400, h: 50 }, null] }, { esMono: false });
    expect(r['panel:credito']).toBe(OPACIDAD_COMPLETA); // toca en y=490, sin superposición
  });

  it('sin foto (rects nulos en los dos ojos) todo queda en 1', () => {
    const r = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [null, null] }, { esMono: false });
    expect(Object.values(r).every((o) => o === OPACIDAD_COMPLETA)).toBe(true);
  });
});

describe('calcularOpacidadesHud: hover/toque y mono', () => {
  const elementos: ElementoHudRect[] = [
    { id: 'exportar', rect: { x: 500, y: 10, w: 80, h: 30 } },
    { id: 'panel:opciones', rect: { x: 10, y: 120, w: 300, h: 200 } },
  ];
  const cobertura = { tipo: 'puntos' as const, puntosPorOjo: [[{ x: 510, y: 20 }, { x: 50, y: 200 }] as const, [] as const] };

  it('el elemento activo (hover o toque) recupera 1 aun estando cubierto', () => {
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: false, activosIds: new Set(['exportar']) });
    expect(r['exportar']).toBe(OPACIDAD_COMPLETA);
    expect(r['panel:opciones']).toBe(OPACIDAD_ATENUADA); // el resto sigue atenuado
    // un id activo que no es el de un elemento cubierto no cambia a los demás
    const otro = calcularOpacidadesHud(elementos, cobertura, { esMono: false, activosIds: new Set(['exportar', 'panel:lista']) });
    expect(otro['exportar']).toBe(OPACIDAD_COMPLETA);
    expect(otro['panel:opciones']).toBe(OPACIDAD_ATENUADA);
  });

  it('varios activos a la vez (set con más de un id) recuperan todos', () => {
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: false, activosIds: new Set(['exportar', 'panel:opciones']) });
    expect(r['exportar']).toBe(OPACIDAD_COMPLETA);
    expect(r['panel:opciones']).toBe(OPACIDAD_COMPLETA);
  });

  it('en mono todo queda en 1 aunque haya cobertura debajo', () => {
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: true });
    expect(Object.values(r).every((o) => o === OPACIDAD_COMPLETA)).toBe(true);
  });

  it('en mono el elemento activo tampoco cambia el resultado (siempre 1)', () => {
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: true, activosIds: new Set(['exportar']) });
    expect(Object.values(r).every((o) => o === OPACIDAD_COMPLETA)).toBe(true);
  });

  it('la opacidad atenuada se puede ajustar (opacidadAtenuada) y el valor por omisión es 0,65', () => {
    expect(OPACIDAD_ATENUADA).toBe(0.65);
    expect(OPACIDAD_COMPLETA).toBe(1);
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: false, opacidadAtenuada: 0.5 });
    expect(r['panel:opciones']).toBe(0.5);
    expect(r['exportar']).toBe(0.5); // los dos están cubiertos por esta cobertura
  });
});

describe('opacidad 0,65 (tanda 5): mismo valor en ambos ojos y recuperación con hover/toque', () => {
  it('OPACIDAD_ATENUADA es exactamente 0,65 y OPACIDAD_COMPLETA es 1', () => {
    expect(OPACIDAD_ATENUADA).toBe(0.65);
    expect(OPACIDAD_COMPLETA).toBe(1);
  });

  it('cubierto en alguno de los ojos → 0,65; el mapa es único: mismo valor para los dos ojos', () => {
    const elementos: ElementoHudRect[] = [
      { id: 'panel:credito', rect: { x: 10, y: 400, w: 580, h: 90 } },
      { id: 'ejes', rect: { x: 100, y: 500, w: 60, h: 24 } },
    ];
    const fotoIzq: Rect2D = { x: 0, y: 300, w: 400, h: 250 };
    const fotoDer: Rect2D = { x: 0, y: 300, w: 400, h: 250 };
    const r = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [fotoIzq, fotoDer] }, { esMono: false });
    expect(r['panel:credito']).toBe(0.65);
    expect(r['ejes']).toBe(0.65); // cubierto en los dos ojos: un solo mapa, un solo valor
    expect(r['panel:credito']).toBe(r['ejes']);
    // cubierto solo en el ojo derecho → el mismo 0,65 (no un valor por ojo)
    const soloDer = calcularOpacidadesHud(elementos, { tipo: 'rectangulos', rectsPorOjo: [null, fotoDer] }, { esMono: false });
    expect(soloDer['panel:credito']).toBe(0.65);
  });

  it('con hover o toque el elemento vuelve a 1 aunque siga cubierto', () => {
    const elementos: ElementoHudRect[] = [{ id: 'ejes', rect: { x: 100, y: 500, w: 60, h: 24 } }];
    const cobertura = { tipo: 'puntos' as const, puntosPorOjo: [[{ x: 120, y: 510 }], [{ x: 120, y: 510 }]] };
    const r = calcularOpacidadesHud(elementos, cobertura, { esMono: false });
    expect(r['ejes']).toBe(0.65);
    const conHover = calcularOpacidadesHud(elementos, cobertura, { esMono: false, activosIds: new Set(['ejes']) });
    expect(conHover['ejes']).toBe(OPACIDAD_COMPLETA);
  });
});

describe('integración con hud.ts: panel:opciones queda fuera del mapa y siempre se dibuja opaco', () => {
  /** Estado mínimo con el panel «Ajustes» abierto (espejo del helper de hud.test.ts). */
  const estado = (ancho: number, alto: number, esFoto: boolean): EstadoHud => ({
    ancho, alto,
    modo: 'cruzado',
    modos: [{ id: 'cruzado', nombre: 'Cruzado', corto: 'Cruz.' }],
    titulo: '101955 Bennu',
    filas: [],
    indice: 0,
    objetos: [{ id: 'bennu', titulo: '101955 Bennu' }],
    paneles: { objetos: false, ficha: false, imprimir: false, ajustes: true },
    paginaLista: 0,
    impresion: { modo: 'cruzado', tamano: 'pantalla', tamanos: [{ id: 'pantalla', nombre: 'Pantalla' }], ocupado: false },
    aviso: '', sugerencia: '',
    esFoto,
    credito: { texto: 'Fotografía: Ada Lovelace. Licencia CC BY 4.0.', avisos: [], nota: null },
  });
  const medir = (t: string): number => t.length * 6.2;

  it('aun con cobertura sobre el panel «Ajustes», el mapa no trae panel:opciones (dibujo en 1) y el resto se atenúa a 0,65', () => {
    for (const esFoto of [false, true]) {
      const d = armarDisposicion(estado(600, 720, esFoto), medir);
      const ajustes = d.items.find((i) => i.tipo === 'panel' && i.id === 'panel:opciones');
      expect(ajustes, 'panel «Ajustes» abierto').toBeTruthy();
      const banda = d.items.find((i) => i.tipo === 'panel' && i.id === 'panel:credito');
      expect(banda, 'banda de crédito').toBeTruthy();
      // cobertura que pisa el panel «Ajustes» y también la banda de crédito
      const punto: Punto2D = { x: ajustes!.x + ajustes!.w / 2, y: ajustes!.y + ajustes!.h / 2 };
      const puntoBanda: Punto2D = { x: banda!.x + banda!.w / 2, y: banda!.y + banda!.h / 2 };
      const cobertura: CoberturaHud = { tipo: 'puntos', puntosPorOjo: [[punto, puntoBanda], [punto, puntoBanda]] };
      const r = calcularOpacidadesHud(rectangulosElementosHud(d), cobertura, { esMono: false });
      expect(r['panel:opciones']).toBeUndefined(); // sin clave → dibujar() aplica ?? 1: opaco siempre
      expect(r['panel:credito']).toBe(0.65); // los demás paneles sí se atenúan
      // los botones de la botonera superior están despejados (los puntos no los pisan): quedan en 1
      expect(r['exportar']).toBe(OPACIDAD_COMPLETA);
      // y el mapa solo trae valores válidos: atenuada o completa
      expect(Object.values(r).every((o) => o === 0.65 || o === OPACIDAD_COMPLETA)).toBe(true);
    }
  });
});
