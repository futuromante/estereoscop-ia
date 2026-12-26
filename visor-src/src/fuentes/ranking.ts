// ranking.ts — orden de los resultados de la búsqueda federada, igual para todas las fuentes.
// Frase completa antes que palabras sueltas, palabra entera antes que subcadena, el título pesa más que el resto,
// y un diccionario mínimo castellano ↔ inglés para que «cráneo» encuentre «skull» y viceversa.

/** Minúsculas, sin tildes, sin etiquetas HTML y con todo lo que no sea letra o número convertido en un espacio. */
export function normalizarFrase(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokens(s: string | null | undefined): string[] {
  const n = normalizarFrase(s);
  return n ? n.split(' ') : [];
}

/** Pares castellano → inglés (sin tildes). Se usan en los dos sentidos. */
const PARES: [string, string[]][] = [
  ['craneo', ['skull']], ['calavera', ['skull']], ['mamut', ['mammoth']], ['cohete', ['rocket']],
  ['avion', ['airplane', 'aircraft', 'plane']], ['transbordador', ['shuttle']], ['telescopio', ['telescope']],
  ['luna', ['moon']], ['marte', ['mars']], ['tierra', ['earth']], ['sol', ['sun']], ['saturno', ['saturn']],
  ['satelite', ['satellite']], ['sonda', ['probe']], ['estacion', ['station']], ['espacial', ['space']],
  ['casco', ['helmet']], ['traje', ['suit']], ['meteorito', ['meteorite']], ['mascara', ['mask']],
  ['dinosaurio', ['dinosaur']], ['ballena', ['whale']], ['campana', ['bell']], ['esqueleto', ['skeleton']],
  ['diente', ['tooth']], ['mandibula', ['mandible', 'jaw']], ['estereoscopio', ['stereoscope']],
  ['nebulosa', ['nebula']], ['galaxia', ['galaxy']], ['cometa', ['comet']], ['asteroide', ['asteroid']],
  ['valle', ['valley']], ['valles', ['valleys']], ['crater', ['crater']], ['volcan', ['volcano']],
  ['montana', ['mountain']], ['modulo', ['module']], ['lunar', ['lunar']], ['vehiculo', ['rover', 'vehicle']],
  ['escotilla', ['hatch']], ['tripulacion', ['crew']], ['mando', ['command']], ['fosil', ['fossil']],
  ['tortuga', ['turtle']], ['pajaro', ['bird']], ['pez', ['fish']], ['oro', ['gold']], ['joya', ['jewel', 'jewelry']],
];
const SINONIMOS = new Map<string, Set<string>>();
for (const [es, ens] of PARES) {
  for (const en of ens) {
    if (es === en) continue;
    (SINONIMOS.get(es) ?? SINONIMOS.set(es, new Set()).get(es)!).add(en);
    (SINONIMOS.get(en) ?? SINONIMOS.set(en, new Set()).get(en)!).add(es);
  }
}
export function sinonimos(token: string): string[] {
  return [...(SINONIMOS.get(token) ?? [])];
}

/** Consulta para fuentes en inglés: cada palabra castellana del diccionario se reemplaza por su primer equivalente. */
export function consultaParaFuente(consulta: string): string {
  const t = tokens(consulta);
  const ingles = new Map(PARES.map(([es, ens]) => [es, ens[0]]));
  const salida = t.map((x) => ingles.get(x) ?? x);
  return salida.join(' ') === t.join(' ') ? consulta.trim() : salida.join(' ');
}

const PESO = {
  tituloIgual: 200, fraseEnTitulo: 120, todasEnTitulo: 40,
  palabraTitulo: 12, subcadenaTitulo: 2, palabraOtro: 4, subcadenaOtro: 0.5, sinonimo: 0.8,
};

function puntosCampo(campo: string[], campoFrase: string, t: string, palabra: number, subcadena: number): number {
  if (campo.includes(t)) return palabra;
  if (t.length >= 3 && campoFrase.includes(t)) return subcadena; // subcadena penalizada (y nunca para «x» o «1»)
  return 0;
}

/** Puntaje de un resultado para una consulta (más alto, mejor). `otros` son textos secundarios (id, ruta, descripción). */
export function puntaje(consulta: string, titulo: string | null | undefined, otros: (string | null | undefined)[] = []): number {
  const q = tokens(consulta); if (q.length === 0) return 0;
  const qFrase = q.join(' ');
  const tit = tokens(titulo), titFrase = tit.join(' ');
  const resto = tokens(otros.join(' ')), restoFrase = resto.join(' ');
  let p = 0;
  if (titFrase === qFrase) p += PESO.tituloIgual;
  else if ((' ' + titFrase + ' ').includes(' ' + qFrase + ' ')) p += PESO.fraseEnTitulo;
  let enTitulo = 0, cortos = 0, largos = 0;
  const hayLargos = q.some((t) => t.length >= 3);
  for (const t of q) {
    const directo = puntosCampo(tit, titFrase, t, PESO.palabraTitulo, PESO.subcadenaTitulo);
    let mejor = directo;
    if (directo < PESO.palabraTitulo) for (const s of sinonimos(t)) mejor = Math.max(mejor, PESO.sinonimo * puntosCampo(tit, titFrase, s, PESO.palabraTitulo, PESO.subcadenaTitulo));
    if (mejor >= PESO.palabraTitulo * PESO.sinonimo) enTitulo++;
    let otro = puntosCampo(resto, restoFrase, t, PESO.palabraOtro, PESO.subcadenaOtro);
    for (const s of sinonimos(t)) otro = Math.max(otro, PESO.sinonimo * puntosCampo(resto, restoFrase, s, PESO.palabraOtro, PESO.subcadenaOtro));
    if (hayLargos && t.length < 3) cortos += mejor + otro; else { largos += mejor + otro; p += mejor + otro; }
  }
  // Fichas cortas («1», «x») solo suman si coincide también alguna palabra larga: así «bell x-1» no trae «Tempel 1».
  if (largos > 0) p += cortos;
  if (enTitulo === q.length) p += PESO.todasEnTitulo;
  return p;
}

/** Orden estable por puntaje descendente; a igual puntaje se respeta el orden que traía cada fuente. */
export function ordenarPorPuntaje<T>(items: T[], consulta: string, titulo: (x: T) => string | null | undefined, otros: (x: T) => (string | null | undefined)[] = () => []): T[] {
  return items.map((x, i) => ({ x, i, p: puntaje(consulta, titulo(x), otros(x)) }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((y) => y.x);
}
