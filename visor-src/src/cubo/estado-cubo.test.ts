// estado-cubo.test.ts — Pruebas Vitest (entorno node) para estado-cubo.ts: el estado resuelto en
// notación castellana (3×3 y 2×2), la validación del string de estado, las 54 pegatinas con
// posiciones únicas y normales unitarias, la correspondencia de esquinas/aristas/centros con la
// convención de coordenadas verificada con GNU APL 2.0, y la traducción de letras es/en.
import { describe, expect, it } from 'vitest';
import {
  COLORES_CARAS,
  ESTADO_RESUELTO_2,
  ESTADO_RESUELTO_3,
  LETRAS_EN,
  LETRAS_ES,
  estadoResuelto,
  letraEnIdioma,
  pegatinasDeEstado,
  validarEstado,
  type Pegatina,
} from './estado-cubo';

const clave = (p: { x: number; y: number; z: number }) => `${p.x},${p.y},${p.z}`;
const pegsEn = (pegs: Pegatina[], cubito: [number, number, number]) =>
  pegs.filter((p) => p.cubito.x === cubito[0] && p.cubito.y === cubito[1] && p.cubito.z === cubito[2]);
const pegDe = (pegs: Pegatina[], cara: number, fila: number, col: number): Pegatina => {
  const p = pegs.find((q) => q.cara === cara && q.fila === fila && q.col === col);
  if (!p) throw new Error(`no hay pegatina en cara ${cara} fila ${fila} col ${col}`);
  return p;
};

describe('estados resueltos en notación castellana', () => {
  it('el estado resuelto 3×3 tiene 54 facelets, 9 por color, en el orden U D F B L R', () => {
    expect(ESTADO_RESUELTO_3).toHaveLength(54);
    expect(estadoResuelto(3)).toBe(ESTADO_RESUELTO_3);
    expect(ESTADO_RESUELTO_3).toBe('BBBBBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVVZZZZZZZZZ');
    const trozos = ESTADO_RESUELTO_3.match(/.{9}/g) ?? [];
    expect(trozos).toEqual(['BBBBBBBBB', 'AAAAAAAAA', 'RRRRRRRRR', 'NNNNNNNNN', 'VVVVVVVVV', 'ZZZZZZZZZ']);
  });

  it('el estado resuelto 2×2 tiene 24 facelets, 4 por color', () => {
    expect(ESTADO_RESUELTO_2).toHaveLength(24);
    expect(estadoResuelto(2)).toBe(ESTADO_RESUELTO_2);
    expect(ESTADO_RESUELTO_2).toBe('BBBBAAAARRRRNNNNVVVVZZZZ');
  });

  it('estadoResuelto rechaza otros lados', () => {
    expect(() => estadoResuelto(4)).toThrow(/N debe ser 2 o 3/);
    expect(() => estadoResuelto(Number.NaN)).toThrow(/N debe ser 2 o 3/);
  });

  it('valida los dos estados resueltos y reporta su lado', () => {
    expect(validarEstado(ESTADO_RESUELTO_3)).toEqual({ ok: true, n: 3 });
    expect(validarEstado(ESTADO_RESUELTO_2)).toEqual({ ok: true, n: 2 });
  });
});

describe('validación de strings de estado', () => {
  it('rechaza largos que no son 24 ni 54', () => {
    expect(validarEstado('')).toMatchObject({ ok: false });
    expect(validarEstado('BBBBB')).toMatchObject({ ok: false });
    expect(validarEstado('B'.repeat(53))).toMatchObject({ ok: false });
    expect(validarEstado('B'.repeat(55))).toMatchObject({ ok: false });
  });

  it('rechaza letras fuera de la notación castellana', () => {
    expect(validarEstado('W'.repeat(54))).toMatchObject({ ok: false });
    expect(validarEstado('BBBBBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVZZZZZZZZZZ')).toMatchObject({ ok: false });
  });

  it('rechaza conteos por color que no son N·N', () => {
    const mal3 = 'BBBBBBBBBAAAAAAAAARRRRRRRRRNNNNNNNNNVVVVVVVVZ' + 'ZZZZZZZZZ';
    expect(mal3).toHaveLength(54); // 8 V y 10 Z: largo bien, conteo mal
    expect(validarEstado(mal3)).toMatchObject({ ok: false });
    expect(validarEstado('BBBAAAARRRNNNNVVZZZZ')).toMatchObject({ ok: false }); // 2×2 con conteos mal
  });
});

describe('traducción de letras es/en', () => {
  it('mapea las seis letras castellanas a las inglesas en el mismo orden', () => {
    expect(LETRAS_ES).toEqual(['B', 'A', 'R', 'N', 'V', 'Z']);
    expect(LETRAS_EN).toEqual(['W', 'Y', 'R', 'O', 'G', 'B']);
    for (let i = 0; i < 6; i++) {
      expect(letraEnIdioma(LETRAS_ES[i], 'en')).toBe(LETRAS_EN[i]);
      expect(letraEnIdioma(LETRAS_ES[i], 'es')).toBe(LETRAS_ES[i]);
      expect(letraEnIdioma(LETRAS_ES[i])).toBe(LETRAS_ES[i]); // es por omisión
    }
  });

  it('rechaza letras desconocidas', () => {
    expect(() => letraEnIdioma('Q')).toThrow(/desconocida/);
  });
});

describe('pegatinas del estado resuelto 3×3', () => {
  const pegs = pegatinasDeEstado(ESTADO_RESUELTO_3);

  it('devuelve exactamente 54 pegatinas, 9 por cara y por color', () => {
    expect(pegs).toHaveLength(54);
    for (let cara = 0; cara < 6; cara++) {
      expect(pegs.filter((p) => p.cara === cara)).toHaveLength(9);
    }
    for (let i = 0; i < 6; i++) {
      expect(pegs.filter((p) => p.letra === LETRAS_ES[i])).toHaveLength(9);
    }
  });

  it('cada cara usa su letra, su color y el nombre de cara correctos', () => {
    const nombres = ['U', 'D', 'F', 'B', 'L', 'R'];
    for (let cara = 0; cara < 6; cara++) {
      const deLaCara = pegs.filter((p) => p.cara === cara);
      for (const p of deLaCara) {
        expect(p.caraNombre).toBe(nombres[cara]);
        expect(p.letra).toBe(LETRAS_ES[cara]);
        expect(p.color).toBe(COLORES_CARAS[cara]);
      }
    }
  });

  it('las filas y columnas van de 0 a 2, una pegatina por par (fila, col) en cada cara', () => {
    for (let cara = 0; cara < 6; cara++) {
      const claves = new Set(
        pegs.filter((p) => p.cara === cara).map((p) => `${p.fila},${p.col}`),
      );
      expect(claves.size).toBe(9);
      for (const p of pegs.filter((q) => q.cara === cara)) {
        expect(p.fila).toBeGreaterThanOrEqual(0);
        expect(p.fila).toBeLessThanOrEqual(2);
        expect(p.col).toBeGreaterThanOrEqual(0);
        expect(p.col).toBeLessThanOrEqual(2);
      }
    }
  });

  it('cada cara tiene su normal saliente unitaria correcta', () => {
    const normales = [
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
      { x: -1, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ];
    for (const p of pegs) {
      expect(p.normal).toEqual(normales[p.cara]);
      const largo = Math.hypot(p.normal.x, p.normal.y, p.normal.z);
      expect(largo).toBeCloseTo(1, 12);
    }
  });

  it('los cubitos están en la retícula {−1, 0, 1}³ y las posiciones son únicas', () => {
    const cubitos = new Set(pegs.map((p) => clave(p.cubito)));
    expect(cubitos.size).toBeLessThanOrEqual(26); // los cubitos con pegatina: los de la superficie
    const posiciones = new Set(pegs.map((p) => clave(p.posicion)));
    expect(posiciones.size).toBe(54); // ninguna pegatina comparte posición con otra
    for (const p of pegs) {
      for (const v of [p.cubito.x, p.cubito.y, p.cubito.z]) {
        expect([-1, 0, 1]).toContain(v);
      }
      // la posición es la cara del cubito: cubito + normal × ½
      expect(p.posicion.x).toBeCloseTo(p.cubito.x + p.normal.x * 0.5, 12);
      expect(p.posicion.y).toBeCloseTo(p.cubito.y + p.normal.y * 0.5, 12);
      expect(p.posicion.z).toBeCloseTo(p.cubito.z + p.normal.z * 0.5, 12);
    }
  });

  it('la orientación tiene dos tangentes unitarias ortogonales a la normal', () => {
    for (const p of pegs) {
      for (const t of [p.orientacion.derecha, p.orientacion.arriba]) {
        expect(Math.hypot(t.x, t.y, t.z)).toBeCloseTo(1, 12);
        expect(t.x * p.normal.x + t.y * p.normal.y + t.z * p.normal.z).toBeCloseTo(0, 12);
      }
    }
  });

  it('UFR es el cubito (1, 1, 1) con las caras U[2,2], F[0,2] y R[0,0]', () => {
    const delVertice = pegsEn(pegs, [1, 1, 1]);
    expect(delVertice).toHaveLength(3);
    const u = pegDe(pegs, 0, 2, 2);
    const f = pegDe(pegs, 2, 0, 2);
    const r = pegDe(pegs, 5, 0, 0);
    for (const p of [u, f, r]) {
      expect(p.cubito).toEqual({ x: 1, y: 1, z: 1 });
      expect(delVertice).toContain(p);
    }
  });

  it('la esquina opuesta DBL es el cubito (−1, −1, −1) con D[2,0], B[2,2] y L[2,0]', () => {
    const delVertice = pegsEn(pegs, [-1, -1, -1]);
    expect(delVertice).toHaveLength(3);
    for (const p of [pegDe(pegs, 1, 2, 0), pegDe(pegs, 3, 2, 2), pegDe(pegs, 4, 2, 0)]) {
      expect(p.cubito).toEqual({ x: -1, y: -1, z: -1 });
      expect(delVertice).toContain(p);
    }
  });

  it('la arista UF es el cubito (0, 1, 1) con U[2,1] y F[0,1]', () => {
    const deLaArista = pegsEn(pegs, [0, 1, 1]);
    expect(deLaArista).toHaveLength(2);
    for (const p of [pegDe(pegs, 0, 2, 1), pegDe(pegs, 2, 0, 1)]) {
      expect(p.cubito).toEqual({ x: 0, y: 1, z: 1 });
      expect(deLaArista).toContain(p);
    }
  });

  it('los centros de cara son los únicos cubitos con una sola pegatina', () => {
    const porCubito = new Map<string, Pegatina[]>();
    for (const p of pegs) {
      const k = clave(p.cubito);
      if (!porCubito.has(k)) porCubito.set(k, []);
      porCubito.get(k)!.push(p);
    }
    const conUna = [...porCubito.entries()].filter(([, v]) => v.length === 1);
    expect(conUna).toHaveLength(6);
    for (const [k, v] of conUna) {
      expect(v[0].fila).toBe(1);
      expect(v[0].col).toBe(1);
      expect(k).toBe(`${v[0].cubito.x},${v[0].cubito.y},${v[0].cubito.z}`);
    }
  });

  it('respeta la convención de filas y columnas de cada cara', () => {
    // U: fila 0 atrás (z=−1), fila 2 frente (z=+1); col 0 izq (x=−1), col 2 der (x=+1)
    expect(pegDe(pegs, 0, 0, 0).cubito).toEqual({ x: -1, y: 1, z: -1 });
    expect(pegDe(pegs, 0, 2, 2).cubito).toEqual({ x: 1, y: 1, z: 1 });
    // D: fila 0 frente (z=+1), fila 2 atrás (z=−1); col 0 izq (x=−1)
    expect(pegDe(pegs, 1, 0, 0).cubito).toEqual({ x: -1, y: -1, z: 1 });
    expect(pegDe(pegs, 1, 2, 2).cubito).toEqual({ x: 1, y: -1, z: -1 });
    // F: fila 0 arriba (y=+1), fila 2 abajo (y=−1); col 0 izq (x=−1)
    expect(pegDe(pegs, 2, 0, 0).cubito).toEqual({ x: -1, y: 1, z: 1 });
    expect(pegDe(pegs, 2, 2, 2).cubito).toEqual({ x: 1, y: -1, z: 1 });
    // B: fila 0 arriba (y=+1); col 0 der (x=+1), col 2 izq (x=−1)
    expect(pegDe(pegs, 3, 0, 0).cubito).toEqual({ x: 1, y: 1, z: -1 });
    expect(pegDe(pegs, 3, 2, 2).cubito).toEqual({ x: -1, y: -1, z: -1 });
    // L: fila 0 arriba (y=+1); col 0 atrás (z=−1), col 2 frente (z=+1)
    expect(pegDe(pegs, 4, 0, 0).cubito).toEqual({ x: -1, y: 1, z: -1 });
    expect(pegDe(pegs, 4, 2, 2).cubito).toEqual({ x: -1, y: -1, z: 1 });
    // R: fila 0 arriba (y=+1); col 0 frente (z=+1), col 2 atrás (z=−1)
    expect(pegDe(pegs, 5, 0, 0).cubito).toEqual({ x: 1, y: 1, z: 1 });
    expect(pegDe(pegs, 5, 2, 2).cubito).toEqual({ x: 1, y: -1, z: -1 });
  });

  it('traduce las letras al inglés si se pide, sin tocar el estado', () => {
    const en = pegatinasDeEstado(ESTADO_RESUELTO_3, { idioma: 'en' });
    expect(en).toHaveLength(54);
    expect(en.filter((p) => p.letra === 'W')).toHaveLength(9); // cara U (B → W)
    expect(en.filter((p) => p.letra === 'Y')).toHaveLength(9); // cara D (A → Y)
    expect(en.filter((p) => p.letra === 'O')).toHaveLength(9); // cara B (N → O)
    expect(en.filter((p) => p.letra === 'G')).toHaveLength(9); // cara L (V → G)
    expect(en[0].color).toBe(pegs[0].color);
    expect(en[0].posicion).toEqual(pegs[0].posicion);
  });

  it('rechaza un estado inválido', () => {
    expect(() => pegatinasDeEstado('XXXXX')).toThrow(/inválido/);
    expect(() => pegatinasDeEstado('B'.repeat(54))).toThrow(/inválido/);
  });
});

describe('pegatinas de un estado mezclado', () => {
  // Estados reales de un 3×3 girado: tras aplicar R al resuelto, y tras aplicar R y U.
  const MEZCLA_R = 'BBRBBRBBRAANAANAANRRARRARRABNNBNNBNNVVVVVVVVVZZZZZZZZZ';
  const MEZCLA_RU = 'BBBBBBRRRAANAANAANZZZRRARRAVVVBNNBNNRRAVVVVVVBNNZZZZZZ';

  it('valida los estados mezclados tras R y tras R y U', () => {
    expect(validarEstado(MEZCLA_R)).toEqual({ ok: true, n: 3 });
    expect(validarEstado(MEZCLA_RU)).toEqual({ ok: true, n: 3 });
  });

  it('cada pegatina toma la letra y el color exactos de su carácter del estado, no de la cara', () => {
    for (const mezcla of [MEZCLA_R, MEZCLA_RU]) {
      const pegs = pegatinasDeEstado(mezcla);
      expect(pegs).toHaveLength(54);
      // el orden es cara por cara y fila por fila: la pegatina i corresponde al carácter i
      for (let i = 0; i < 54; i++) {
        expect(pegs[i].letra).toBe(mezcla[i]);
        expect(pegs[i].color).toBe(COLORES_CARAS[(LETRAS_ES as readonly string[]).indexOf(mezcla[i])]);
      }
      // con la mezcla, los seis colores están repartidos por las caras (no uno por cara fija)
      expect(new Set(pegs.map((p) => p.letra))).toEqual(new Set(LETRAS_ES));
    }
  });

  it('en inglés traduce el carácter de cada pegatina del estado mezclado, con el mismo color', () => {
    const pegs = pegatinasDeEstado(MEZCLA_RU, { idioma: 'en' });
    expect(pegs).toHaveLength(54);
    for (let i = 0; i < 54; i++) {
      expect(pegs[i].letra).toBe(letraEnIdioma(MEZCLA_RU[i], 'en'));
      expect(pegs[i].color).toBe(COLORES_CARAS[(LETRAS_ES as readonly string[]).indexOf(MEZCLA_RU[i])]);
    }
    // y cubre los seis colores: la mezcla llegó a cada cara
    expect(new Set(pegs.map((p) => p.letra))).toEqual(new Set(LETRAS_EN));
  });
});

describe('pegatinas del estado resuelto 2×2', () => {
  const pegs = pegatinasDeEstado(ESTADO_RESUELTO_2);

  it('devuelve 24 pegatinas, 4 por cara, todas en cubitos de {±0,5}³', () => {
    expect(pegs).toHaveLength(24);
    for (let cara = 0; cara < 6; cara++) {
      expect(pegs.filter((p) => p.cara === cara)).toHaveLength(4);
    }
    for (const p of pegs) {
      for (const v of [p.cubito.x, p.cubito.y, p.cubito.z]) {
        expect([-0.5, 0.5]).toContain(v);
      }
      expect(p.posicion.x).toBeCloseTo(p.cubito.x + p.normal.x * 0.5, 12);
      expect(p.posicion.y).toBeCloseTo(p.cubito.y + p.normal.y * 0.5, 12);
      expect(p.posicion.z).toBeCloseTo(p.cubito.z + p.normal.z * 0.5, 12);
    }
  });

  it('cada cubito del 2×2 es una esquina con tres pegatinas y las posiciones son únicas', () => {
    const posiciones = new Set(pegs.map((p) => clave(p.posicion)));
    expect(posiciones.size).toBe(24);
    for (const x of [-0.5, 0.5]) {
      for (const y of [-0.5, 0.5]) {
        for (const z of [-0.5, 0.5]) {
          expect(pegsEn(pegs, [x, y, z])).toHaveLength(3);
        }
      }
    }
  });

  it('respeta la misma convención de caras que el 3×3', () => {
    // U: fila 0 atrás (z=−0,5), col 0 izq (x=−0,5)
    expect(pegDe(pegs, 0, 0, 0).cubito).toEqual({ x: -0.5, y: 0.5, z: -0.5 });
    // D: fila 0 frente (z=+0,5)
    expect(pegDe(pegs, 1, 0, 0).cubito).toEqual({ x: -0.5, y: -0.5, z: 0.5 });
    // F: fila 0 arriba (y=+0,5), col 0 izq (x=−0,5)
    expect(pegDe(pegs, 2, 0, 0).cubito).toEqual({ x: -0.5, y: 0.5, z: 0.5 });
    // B: col 0 der (x=+0,5)
    expect(pegDe(pegs, 3, 0, 0).cubito).toEqual({ x: 0.5, y: 0.5, z: -0.5 });
    // L: col 0 atrás (z=−0,5)
    expect(pegDe(pegs, 4, 0, 0).cubito).toEqual({ x: -0.5, y: 0.5, z: -0.5 });
    // R: col 0 frente (z=+0,5)
    expect(pegDe(pegs, 5, 0, 0).cubito).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
  });
});
