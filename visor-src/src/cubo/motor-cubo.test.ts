// motor-cubo.test.ts — Pruebas Vitest (entorno node) del motor puro de giros del educubo (Paso 3).
// Todo el motor se verifica contra los fixtures generados y ejecutados con GNU APL 2.0
// (commit f2c3e0c882eeaf2c53f4cc1a001768fb5c63e083 de estudiochapunov/apl-educubo): los 12 giros
// básicos sobre el cubo resuelto y sobre 54 pegatinas únicas, FlipX2, las secuencias y la
// coherencia 3D de parametrosAnimacionGiro con aplicarGiro.
import { describe, expect, it } from 'vitest';
import fixtures from './__fixtures__/gnu-apl-fixtures.json';
import {
  ESTADO_RESUELTO_3,
  ESTADO_RESUELTO_2,
  pegatinasDeEstado,
  type Pegatina,
} from './estado-cubo';
import {
  GIROS,
  aplicarFlipX2,
  aplicarGiro,
  aplicarSecuencia,
  comandoAplDeGiro,
  conservarPiezas,
  contarColores,
  esGiro,
  extraerPiezas,
  giroDesdeTecla,
  inversoDeGiro,
  parametrosAnimacionGiro,
} from './motor-cubo';

const moves3 = fixtures.moves3 as Record<string, string>;
const movesU54 = fixtures.movesU54 as Record<string, string>;
const sequences3 = fixtures.sequences3 as Record<string, string>;
const sequencesU54 = fixtures.sequencesU54 as Record<string, string>;
const flipX2 = fixtures.flipX2 as Record<string, string>;
const aplCommands = fixtures.aplCommands as Record<string, string>;

/** Estado 3×3 con 54 símbolos únicos (el u54Init del fixture). */
const U54 = fixtures.u54Init;
/** Estado 2×2 con 24 símbolos únicos, armado con el mismo criterio que u54Init. */
const U24 = 'ABCDEFGHIJKLMNOPQRSTUVWX';

const cerca = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < 1e-9;

/** Comando APL del fixture: la parte antes del primer ⍝ (el comando corto del TUI). */
const cortoAplDe = (comando: string) => comando.split('⍝')[0].trim();
/** Comando APL del fixture: el nombre de la función de giro (Mover…) que muestra el HUD,
 *  primer token después del segundo ⍝ (la forma es c←'R' Aplicar c ⍝ sec←… ⍝ MoverR … ⍝ comentario). */
const nombreAplDe = (comando: string) => comando.split('⍝')[2].trim().split(/\s+/)[0];
/** El nombre de la función que el motor muestra en el HUD: lo que va antes del primer «:». */
const nombreHudDe = (detalle: string) => detalle.slice(0, detalle.indexOf(':'));

/** Rotación 3D independiente (implementada acá, no importada del motor) para la prueba de coherencia. */
function rotar3D(p: { x: number; y: number; z: number }, eje: 'x' | 'y' | 'z', anguloRad: number) {
  const cuartos = Math.round(anguloRad / (Math.PI / 2)); // ±1 = ±90°, ±2 = 180°
  const v = [p.x, p.y, p.z];
  const e = eje === 'x' ? 0 : eje === 'y' ? 1 : 2;
  const aplicar = (w: number[]) => {
    const [a, b, c] = w;
    if (cuartos === 2 || cuartos === -2) {
      return e === 0 ? [a, -b, -c] : e === 1 ? [-a, b, -c] : [-a, -b, c];
    }
    const s = cuartos > 0 ? 1 : -1;
    if (e === 0) return [a, s === 1 ? -c : c, s === 1 ? b : -b];
    if (e === 1) return [s === 1 ? c : -c, b, s === 1 ? -a : a];
    return [s === 1 ? -b : b, s === 1 ? a : -a, c];
  };
  const r = aplicar(v);
  return { x: r[0], y: r[1], z: r[2] };
}

const indiceDe = (p: Pegatina) => (p.cara * 3 + p.fila) * 3 + p.col;

describe('fixtures de GNU APL 2.0', () => {
  it('el fixture está verificado con GNU APL y trae las partes esperadas', () => {
    expect(fixtures.verificadoConGnuApl).toBe(true);
    expect(fixtures.convenciones.tensor).toEqual([6, 3, 3]);
    expect(fixtures.convenciones.caras).toEqual(['U', 'D', 'F', 'B', 'L', 'R']);
    expect(Object.keys(moves3).sort()).toEqual([...GIROS].sort());
    expect(Object.keys(movesU54).sort()).toEqual([...GIROS].sort());
    expect(U54).toHaveLength(54);
    expect(new Set(U54).size).toBe(54); // 54 pegatinas únicas
    // El fixture corregido trae los 12 comandos APL reales de educubo.apl, con las claves
    // exactamente los 12 giros (la prueba de contenido está en «comando APL equivalente»).
    expect(Object.keys(aplCommands).sort()).toEqual([...GIROS].sort());
  });
});

describe('los 12 giros básicos coinciden con GNU APL 2.0', () => {
  it('sobre el cubo resuelto 3×3 (moves3), carácter a carácter', () => {
    for (const giro of GIROS) {
      expect(aplicarGiro(ESTADO_RESUELTO_3, giro)).toBe(moves3[giro]);
    }
  });

  it('sobre 54 pegatinas únicas (movesU54), carácter a carácter', () => {
    for (const giro of GIROS) {
      expect(aplicarGiro(U54, giro)).toBe(movesU54[giro]);
    }
  });
});

describe('FlipX2 y secuencias coinciden con GNU APL 2.0', () => {
  it('FlipX2 sobre el resuelto 3×3 (c3) y sobre 54 únicas (u54)', () => {
    expect(aplicarFlipX2(ESTADO_RESUELTO_3)).toBe(flipX2.c3);
    expect(aplicarFlipX2(U54)).toBe(flipX2.u54);
  });

  it('las secuencias sobre el resuelto (RUru, RUFBLD, RUFBLDru)', () => {
    expect(aplicarSecuencia(ESTADO_RESUELTO_3, 'RUru')).toBe(sequences3.RUru);
    expect(aplicarSecuencia(ESTADO_RESUELTO_3, 'RUFBLD')).toBe(sequences3.RUFBLD);
    expect(aplicarSecuencia(ESTADO_RESUELTO_3, 'RUFBLDru')).toBe(sequences3.RUFBLDru);
  });

  it('la secuencia sobre 54 únicas (RUFBLD)', () => {
    expect(aplicarSecuencia(U54, 'RUFBLD')).toBe(sequencesU54.RUFBLD);
  });
});

describe('propiedades algebraicas de los giros', () => {
  const estados = [ESTADO_RESUELTO_3, U54];

  it('cada giro ×4 es la identidad (sobre solved3 y u54Init)', () => {
    for (const estado of estados) {
      for (const giro of GIROS) {
        let actual = estado;
        for (let i = 0; i < 4; i++) actual = aplicarGiro(actual, giro);
        expect(actual).toBe(estado);
      }
    }
  });

  it('cada giro + su inverso es la identidad (sobre solved3 y u54Init)', () => {
    for (const estado of estados) {
      for (const giro of GIROS) {
        const inverso = inversoDeGiro(giro);
        expect(inversoDeGiro(inverso)).toBe(giro);
        expect(aplicarGiro(aplicarGiro(estado, giro), inverso)).toBe(estado);
        expect(aplicarSecuencia(estado, giro + inverso)).toBe(estado);
      }
    }
  });

  it('FlipX2 es su propio inverso y R⁴ equivale a FlipX2 sobre la capa derecha… no: es identidad', () => {
    expect(inversoDeGiro('X')).toBe('X');
    expect(aplicarFlipX2(aplicarFlipX2(ESTADO_RESUELTO_3))).toBe(ESTADO_RESUELTO_3);
    expect(aplicarFlipX2(aplicarFlipX2(U54))).toBe(U54);
  });

  it('rechaza giros y caracteres desconocidos', () => {
    expect(esGiro('R')).toBe(true);
    expect(esGiro('X')).toBe(true);
    expect(esGiro('M')).toBe(false);
    expect(esGiro('x')).toBe(false); // FlipX2 es solo con mayúscula
    expect(() => aplicarGiro(ESTADO_RESUELTO_3, 'M' as never)).toThrow(/desconocido/);
    expect(() => aplicarSecuencia(ESTADO_RESUELTO_3, 'RUxm')).toThrow(/no es un giro/);
    expect(() => aplicarGiro('BBB', 'R')).toThrow(/facelets/);
  });
});

describe('conteo de colores', () => {
  it('queda constante en 9 por color tras cada giro', () => {
    let actual = ESTADO_RESUELTO_3;
    for (const giro of GIROS) {
      actual = aplicarGiro(actual, giro);
      const conteo = contarColores(actual);
      for (const letra of ['B', 'A', 'R', 'N', 'V', 'Z']) expect(conteo[letra]).toBe(9);
    }
  });

  it('queda constante tras secuencias largas y tras FlipX2', () => {
    for (const secuencia of ['RUru', 'RUFBLD', 'RUFBLDru', 'RUFBLDRUFBLDRUFBLDru']) {
      const final = aplicarSecuencia(ESTADO_RESUELTO_3, secuencia);
      for (const [letra, cuenta] of Object.entries(contarColores(final))) {
        expect(cuenta).toBe(9);
        void letra;
      }
    }
    for (const [letra, cuenta] of Object.entries(contarColores(aplicarFlipX2(ESTADO_RESUELTO_3)))) {
      expect(cuenta).toBe(9);
      void letra;
    }
  });

  it('rechaza estados inválidos', () => {
    expect(() => contarColores(U54)).toThrow(/inválido/);
    expect(() => contarColores('BBB')).toThrow(/inválido/);
  });
});

describe('integridad de piezas rígidas', () => {
  it('extraerPiezas del resuelto 3×3: 6 centros de 1 letra, 12 aristas de 2 y 8 vértices de 3', () => {
    const piezas = extraerPiezas(ESTADO_RESUELTO_3);
    expect(piezas.centros).toHaveLength(6);
    expect(piezas.aristas).toHaveLength(12);
    expect(piezas.vertices).toHaveLength(8);
    for (const c of piezas.centros) expect(c).toHaveLength(1);
    for (const a of piezas.aristas) expect(a).toHaveLength(2);
    for (const v of piezas.vertices) expect(v).toHaveLength(3);
    // cada pieza del resuelto tiene letras todas distintas y no se repite entre piezas
    const todas = [...piezas.centros, ...piezas.aristas, ...piezas.vertices].map((p) => p.join(''));
    expect(new Set(todas).size).toBe(26);
    for (const p of [...piezas.centros, ...piezas.aristas, ...piezas.vertices]) {
      expect(new Set(p).size).toBe(p.length);
    }
  });

  it('conservarPiezas da true tras cada giro y tras secuencias largas', () => {
    let actual = ESTADO_RESUELTO_3;
    expect(conservarPiezas(actual)).toBe(true);
    for (const giro of GIROS) {
      actual = aplicarGiro(actual, giro);
      expect(conservarPiezas(actual)).toBe(true);
    }
    for (const secuencia of ['RUru', 'RUFBLD', 'RUFBLDru', 'RUFBLDRUFBLDRUFBLDru']) {
      expect(conservarPiezas(aplicarSecuencia(ESTADO_RESUELTO_3, secuencia))).toBe(true);
    }
    expect(conservarPiezas(aplicarFlipX2(ESTADO_RESUELTO_3))).toBe(true);
  });

  it('detecta una pieza separada (dos facelets intercambiados de cubitos distintos)', () => {
    // intercambia la pegatina U[0,0] (centro de cubito vértice ULB) con U[0,1] (arista UB):
    const roto =
      'BBABBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVVZZZZZZZZZ';
    expect(roto).toHaveLength(54);
    expect(conservarPiezas(roto)).toBe(false);
  });

  it('el 2×2 conserva sus 8 vértices y no tiene centros ni aristas', () => {
    const piezas = extraerPiezas(ESTADO_RESUELTO_2);
    expect(piezas.centros).toHaveLength(0);
    expect(piezas.aristas).toHaveLength(0);
    expect(piezas.vertices).toHaveLength(8);
    expect(conservarPiezas(ESTADO_RESUELTO_2)).toBe(true);
    let actual = ESTADO_RESUELTO_2;
    for (const giro of GIROS) {
      actual = aplicarGiro(actual, giro, 2);
      expect(conservarPiezas(actual)).toBe(true);
    }
  });
});

describe('coherencia 3D de parametrosAnimacionGiro', () => {
  const pegs = pegatinasDeEstado(ESTADO_RESUELTO_3);

  it('cada giro declara eje, capa ±1 y ángulo de 90° (FlipX2: todo el cubo, 180°)', () => {
    const esperados: Record<string, { eje: string; capa: number }> = {
      R: { eje: 'x', capa: 1 }, r: { eje: 'x', capa: 1 },
      L: { eje: 'x', capa: -1 }, l: { eje: 'x', capa: -1 },
      U: { eje: 'y', capa: 1 }, u: { eje: 'y', capa: 1 },
      D: { eje: 'y', capa: -1 }, d: { eje: 'y', capa: -1 },
      F: { eje: 'z', capa: 1 }, f: { eje: 'z', capa: 1 },
      B: { eje: 'z', capa: -1 }, b: { eje: 'z', capa: -1 },
    };
    for (const giro of GIROS) {
      const p = parametrosAnimacionGiro(giro);
      expect(p.eje).toBe(esperados[giro].eje);
      expect(p.capa).toBe(esperados[giro].capa);
      expect(Math.abs(p.anguloRad)).toBeCloseTo(Math.PI / 2, 12);
    }
    const x = parametrosAnimacionGiro('X');
    expect(x).toEqual({ eje: 'x', capa: 0, anguloRad: Math.PI });
  });

  it('el signo del ángulo es inverso entre un giro y su inverso', () => {
    for (const giro of GIROS) {
      const a = parametrosAnimacionGiro(giro).anguloRad;
      const b = parametrosAnimacionGiro(inversoDeGiro(giro)).anguloRad;
      expect(a).toBeCloseTo(-b, 12);
    }
  });

  it('rotar las posiciones y normales de la capa produce exactamente el estado de aplicarGiro (u54Init)', () => {
    for (const giro of GIROS) {
      const { eje, capa, anguloRad } = parametrosAnimacionGiro(giro);
      const salida = U54.split('');
      let movidos = 0;
      for (const p of pegs) {
        const coord = eje === 'x' ? p.cubito.x : eje === 'y' ? p.cubito.y : p.cubito.z;
        if (coord !== capa) continue;
        const cubito2 = rotar3D(p.cubito, eje, anguloRad);
        const normal2 = rotar3D(p.normal, eje, anguloRad);
        const destino = pegs.find((q) => cerca(q.cubito, cubito2) && cerca(q.normal, normal2));
        expect(destino).toBeDefined();
        salida[indiceDe(destino!)] = U54[indiceDe(p)];
        movidos++;
      }
      expect(movidos).toBeGreaterThan(0);
      expect(salida.join('')).toBe(aplicarGiro(U54, giro));
    }
  });

  it('FlipX2 (180° sobre X de todo el cubo) también coincide', () => {
    const { eje, capa, anguloRad } = parametrosAnimacionGiro('X');
    const salida = U54.split('');
    for (const p of pegs) {
      const cubito2 = rotar3D(p.cubito, eje, anguloRad);
      const normal2 = rotar3D(p.normal, eje, anguloRad);
      const destino = pegs.find((q) => cerca(q.cubito, cubito2) && cerca(q.normal, normal2));
      expect(destino).toBeDefined();
      salida[indiceDe(destino!)] = U54[indiceDe(p)];
    }
    expect(salida.join('')).toBe(aplicarFlipX2(U54));
    expect(capa).toBe(0);
  });
});

describe('mapeo de teclas del modo interactivo de apl-educubo', () => {
  it('las 12 teclas válidas mapean a los 12 giros, con «e» = D′', () => {
    expect(giroDesdeTecla('R')).toBe('R');
    expect(giroDesdeTecla('r')).toBe('r');
    expect(giroDesdeTecla('L')).toBe('L');
    expect(giroDesdeTecla('l')).toBe('l');
    expect(giroDesdeTecla('U')).toBe('U');
    expect(giroDesdeTecla('u')).toBe('u');
    expect(giroDesdeTecla('D')).toBe('D');
    expect(giroDesdeTecla('e')).toBe('d'); // en la TUI «d» gira la cámara: la tecla es «e»
    expect(giroDesdeTecla('F')).toBe('F');
    expect(giroDesdeTecla('f')).toBe('f');
    expect(giroDesdeTecla('B')).toBe('B');
    expect(giroDesdeTecla('b')).toBe('b');
  });

  it('rechaza las teclas no asignadas (incluida «d», que gira la cámara)', () => {
    for (const tecla of ['d', 'x', 'X', 'm', 'M', 'e shift', ' ', '']) {
      expect(giroDesdeTecla(tecla)).toBeNull();
    }
    expect(giroDesdeTecla('E')).toBeNull(); // solo minúscula
  });

  it('todas las teclas válidas producen giros que el motor acepta', () => {
    for (const tecla of ['R', 'r', 'L', 'l', 'U', 'u', 'D', 'e', 'F', 'f', 'B', 'b']) {
      const giro = giroDesdeTecla(tecla);
      expect(giro).not.toBeNull();
      expect(aplicarGiro(ESTADO_RESUELTO_3, giro!)).toHaveLength(54);
    }
  });
});

describe('comando APL equivalente', () => {
  it('formato c←\'R\' Aplicar c y detalle con los nombres reales de educubo.apl', () => {
    const r = comandoAplDeGiro('R');
    expect(r.corto).toBe("c←'R' Aplicar c");
    expect(r.detalle).toMatch(/^MoverR: /);
    const ru = comandoAplDeGiro('r');
    expect(ru.corto).toBe("c←'r' Aplicar c");
    expect(ru.detalle).toMatch(/^MoverRp: /);
    // Los otros cinco inversos también usan el nombre real con «p», no «Moverl» ni similares:
    expect(nombreHudDe(comandoAplDeGiro('l').detalle)).toBe('MoverLp');
    expect(nombreHudDe(comandoAplDeGiro('u').detalle)).toBe('MoverUp');
    expect(nombreHudDe(comandoAplDeGiro('d').detalle)).toBe('MoverDp');
    expect(nombreHudDe(comandoAplDeGiro('f').detalle)).toBe('MoverFp');
    expect(nombreHudDe(comandoAplDeGiro('b').detalle)).toBe('MoverBp');
    const x = comandoAplDeGiro('X');
    expect(x.corto).toBe("c←'X' Aplicar c");
    expect(x.detalle).toMatch(/^MoverX: /); // FlipX2 existe en educubo.apl, pero su comando textual (c←'X' Aplicar c, MoverX) no está entre los 12 de aplCommands del fixture
  });

  it('las claves de aplCommands son exactamente los 12 giros, con el corto y el nombre del HUD del fixture', () => {
    expect(Object.keys(aplCommands).sort()).toEqual([...GIROS].sort());
    for (const giro of GIROS) {
      const comando = comandoAplDeGiro(giro);
      expect(comando.corto).toBe(cortoAplDe(aplCommands[giro]));
      expect(nombreHudDe(comando.detalle)).toBe(nombreAplDe(aplCommands[giro]));
    }
  });

  it('las teclas del TUI, incluida «e» = d, producen el comando del fixture', () => {
    const teclas = fixtures.convenciones.teclasInteractivas as Record<string, string>;
    for (const [tecla, giroEsperado] of Object.entries(teclas)) {
      if (tecla === 'nota') continue;
      expect(giroDesdeTecla(tecla)).toBe(giroEsperado); // incluye «e» → d
      const comando = comandoAplDeGiro(giroDesdeTecla(tecla)!);
      const delFixture = aplCommands[giroEsperado];
      expect(comando.corto).toBe(cortoAplDe(delFixture));
      expect(nombreHudDe(comando.detalle)).toBe(nombreAplDe(delFixture));
    }
  });

  it('los 13 giros tienen comando y detalle no vacíos y deterministas', () => {
    for (const giro of [...GIROS, 'X'] as const) {
      const a = comandoAplDeGiro(giro);
      const b = comandoAplDeGiro(giro);
      expect(a).toEqual(b);
      expect(a.corto.length).toBeGreaterThan(0);
      expect(a.detalle.length).toBeGreaterThan(a.corto.length);
    }
    expect(() => comandoAplDeGiro('M' as never)).toThrow(/desconocido/);
  });
});

describe('controlador de giros js/cubo/giros-cubo.js (espejo del motor)', () => {
  it('al encolar cada tecla del TUI el HUD recibe el corto y el nombre del fixture (incluida «e» = d)', async () => {
    // @ts-expect-error el espejo js/ no tiene declaraciones de tipos: se verifica en runtime acá.
    const { crearControladorGiros } = await import('../../../js/cubo/giros-cubo.js');
    const capturados: Array<{ comando: { corto: string; detalle: string } | null; giro: string }> = [];
    // Escena mínima sin piezas: aplicarLogico corre igual y solo informa el comando por alAplicar.
    const grupo = { children: [] as unknown[], add() {}, attach() {}, remove() {} };
    // Sin animación real: un único tic de rAF que completa el giro (ease-out llega a k = 1).
    const raf = globalThis.requestAnimationFrame;
    const caf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = ((paso: (t: number) => void) => {
      paso(performance.now() + 999);
      return 0;
    }) as typeof raf;
    globalThis.cancelAnimationFrame = () => {};
    try {
      const controlador = crearControladorGiros({
        THREE: {
          Group: class {
            rotation: Record<string, number> = {};
            attach() {}
          },
        },
        redibujar: () => {},
        alAplicar: (datos: { comando: { corto: string; detalle: string } | null; giro: string }) =>
          capturados.push(datos),
      });
      controlador.fijarEscena(grupo as never, 3, ESTADO_RESUELTO_3);
      const teclas = fixtures.convenciones.teclasInteractivas as Record<string, string>;
      for (const [tecla, giroEsperado] of Object.entries(teclas)) {
        if (tecla === 'nota') continue;
        controlador.encolarGiro(giroDesdeTecla(tecla)!);
        const datos = capturados.at(-1)!;
        expect(datos.giro).toBe(giroEsperado);
        const delFixture = aplCommands[giroEsperado];
        expect(datos.comando?.corto).toBe(cortoAplDe(delFixture));
        expect(nombreHudDe(datos.comando?.detalle ?? '')).toBe(nombreAplDe(delFixture));
      }
    } finally {
      globalThis.requestAnimationFrame = raf;
      globalThis.cancelAnimationFrame = caf;
    }
  });
});

describe('soporte 2×2 del motor', () => {
  it('los 12 giros ×4 son identidad también con 24 símbolos únicos', () => {
    for (const giro of GIROS) {
      let actual = U24;
      for (let i = 0; i < 4; i++) actual = aplicarGiro(actual, giro, 2);
      expect(actual).toBe(U24);
    }
  });

  it('giro + inverso = identidad y el resultado permuta todos los facelets', () => {
    for (const giro of GIROS) {
      const movido = aplicarGiro(U24, giro, 2);
      expect(movido).not.toBe(U24); // ningún giro deja el 2×2 igual
      expect(new Set(movido).size).toBe(24);
      expect(aplicarGiro(movido, inversoDeGiro(giro), 2)).toBe(U24);
    }
  });

  it('FlipX2 sobre 2×2 es su propio inverso', () => {
    const x = aplicarFlipX2(U24, 2);
    expect(x).not.toBe(U24);
    expect(aplicarFlipX2(x, 2)).toBe(U24);
  });
});
