// Comprueba que el núcleo estereoscópico compartido del portal coincide con el
// TypeScript del visor fuente y valida el esquema del resultado normalizado.
// Uso: node pruebas/nucleo-compartido.mjs
// VISOR_SRC_DIR apunta a visor/src del repositorio fuente del visor; por omisión
// usa /workspace/visor-estereo-f1-liviano/visor/src.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(base, '..');

let total = 0;
let fallos = 0;
function comprobar(nombre, condicion, detalle = '') {
  total++;
  if (condicion) {
    console.log('OK   ' + nombre);
  } else {
    console.log('FAIL ' + nombre + (detalle ? ': ' + detalle : ''));
    fallos++;
  }
}

// El portal recibe JavaScript transpilado: el TypeScript se queda sin anotaciones
// de tipo, con espacios donde había tipos, sin interfaces ni alias exportados, y
// con una línea de cabecera propia («// Transpilado ...»). Por eso la comparación
// no puede ser byte a byte. Se normalizan ambas versiones a una secuencia de
// tokens: se descarta esa cabecera, se eliminan comentarios y espacios, y se
// ignoran las comas finales antes de ), ] o } (el compilador puede quitarlas al
// emitir) solo cuando la coma viene después de un elemento, no cuando abre un
// hueco de arreglo como «[,]» o «[,,]». Los saltos de línea se descartan, salvo
// cuando pueden provocar inserción automática de punto y coma: entonces se emite
// el token centinela FIN_DE_LINEA entre dos tokens donde el anterior puede
// terminar una sentencia (identificador, número, literal, ), ], }, ++, --, etc.;
// excepto el ) de una cabecera de if/for/while/switch/catch/with) y el siguiente
// puede empezarla, o donde el anterior es return, throw, break, continue, yield o
// await. Los saltos dentro de comentarios, cadenas y literales de plantilla no
// separan tokens. Así, un «return» seguido de salto de línea antes del valor (que
// JavaScript convierte en «return;») no pasa inadvertido; tampoco se confunden
// «return .5;» y «return» + salto de línea + «.5;», porque «.» seguido de dígitos
// que no continúa una expresión se tokeniza como un único literal numérico y un
// token que empieza con «.» puede empezar una sentencia. Todo lo demás —
// identificadores, números, literales de texto, operadores, puntuación y
// estructura— se compara sin rebajar nada. Tres normalizaciones conservadoras se
// aplican solo a tokens individuales: los operadores de varios caracteres se unen
// cuando sus caracteres son contiguos (sin espacio ni comentario entre ellos), de
// modo que «+=» no se confunde con «+ =»; los escapes Unicode dentro de un
// identificador se decodifican a su carácter (salvo si forman una palabra clave),
// de modo que «\u0073» y «s» se comparan igual como el mismo identificador; y un
// literal numérico que empieza por «.» recibe el «0» inicial («.01» ≡ «0.01»),
// sin alterar otros formatos numéricos.
function quitarCabecera(codigo) {
  const lineas = codigo.split('\n');
  return lineas.length && /^\/\/ Transpilado\b/.test(lineas[0])
    ? lineas.slice(1).join('\n')
    : codigo;
}

const FIN_DE_LINEA = '<SALTO_DE_LINEA>';
const CABECERAS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const RESTRINGIDAS = new Set(['return', 'throw', 'break', 'continue', 'yield', 'await']);
const NO_TERMINAN = new Set([...CABECERAS, 'else', 'do', 'try', 'finally', 'const', 'let', 'var',
  'function', 'class', 'import', 'export', 'new', 'typeof', 'void', 'delete', 'case', 'default',
  'extends', 'in', 'instanceof', 'of', 'as', 'from', ...RESTRINGIDAS]);
const NO_INICIAN = new Set(['else', 'catch', 'finally', 'in', 'of']);
const ABIERTOS = new Set(['[', '(', '{']);

// Secuencias de escape Unicode admitidas en identificadores: «\uXXXX» o «\u{...}».
const RE_ESCAPE_ID = '\\\\u(?:[0-9a-fA-F]{4}|\\{[0-9a-fA-F]+\\})';
const RE_INICIO_ID = new RegExp(`(?:[A-Za-z_$]|${RE_ESCAPE_ID})`, 'y');
const RE_PARTE_ID = new RegExp(`(?:[A-Za-z0-9_$]|${RE_ESCAPE_ID})`, 'y');
const RE_ESCAPE_ID_GLOBAL = new RegExp(RE_ESCAPE_ID, 'g');
const PALABRAS_CLAVE = new Set([...NO_TERMINAN, ...NO_INICIAN,
  'true', 'false', 'null', 'this', 'super', 'debugger', 'enum', 'implements',
  'interface', 'package', 'private', 'protected', 'public', 'static', 'get', 'set']);

// Operadores y puntuación de varios caracteres de JavaScript, de más largo a más
// corto para que «>>>=» no se parta en «>>» + «>=», ni «+=» en «+» + «=».
const OPERADORES_MULTI = [
  '>>>=',
  '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '...',
  '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '**', '<<', '>>',
  '=>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
];

function esSalto(c) {
  return c === '\n' || c === '\r' || c === '\u2028' || c === '\u2029';
}
function esIdentificador(t) {
  return new RegExp(`^(?:[A-Za-z_$]|${RE_ESCAPE_ID})(?:[A-Za-z0-9_$]|${RE_ESCAPE_ID})*$`).test(t);
}
function esLiteral(t) {
  return /^([0-9]|\.[0-9]|'|"|`)/.test(t);
}
// Un escape que deletrea una palabra clave no equivale a la palabra clave:
// «\u0072eturn» es un identificador, no la instrucción «return».
function normalizarIdentificador(t) {
  if (!t.includes('\\')) return t;
  const plano = t.replace(RE_ESCAPE_ID_GLOBAL, (esc) => {
    const valor = parseInt(esc[2] === '{' ? esc.slice(3, -1) : esc.slice(2), 16);
    return esc[2] === '{'
      ? (valor <= 0x10ffff ? String.fromCodePoint(valor) : esc)
      : String.fromCharCode(valor);
  });
  return esIdentificador(plano) && !PALABRAS_CLAVE.has(plano) ? plano : t;
}
function terminaExpresion(t) {
  if (esLiteral(t) || t === '++' || t === '--') return true;
  if (t === ')' || t === ']' || t === '}') return true;
  return esIdentificador(t) && !NO_TERMINAN.has(t);
}
function puedeTerminar(t, esCierreDeCabecera) {
  if (RESTRINGIDAS.has(t) || esLiteral(t) || t === '++' || t === '--') return true;
  if (t === ')' || t === ']' || t === '}') return !esCierreDeCabecera;
  return esIdentificador(t) && !NO_TERMINAN.has(t);
}
function puedeEmpezar(t) {
  if (NO_INICIAN.has(t)) return false;
  // «\» inicia un escape Unicode de identificador; puede empezar una sentencia.
  if (esIdentificador(t) || esLiteral(t) || t.startsWith('.') || t.startsWith('\\')) return true;
  return ['(', '[', '{', '+', '-', '++', '--', '!', '~', '/', ';'].includes(t);
}
// Devuelve el índice siguiente a un literal numérico de JavaScript que empieza
// en i (decimal, hexadecimal, octal, binario, exponente o BigInt), para no
// partir «0.01» en «0», «.» y «01» ni confundirlo con «.01».
function finNumero(codigo, i) {
  let j = i;
  if (codigo[j] === '0' && /[xXoObB]/.test(codigo[j + 1] ?? '')) {
    const base = codigo[i + 1].toLowerCase();
    const cifras = base === 'x' ? /[0-9a-fA-F_]/ : base === 'o' ? /[0-7_]/ : /[01_]/;
    j += 2;
    while (j < codigo.length && cifras.test(codigo[j])) j++;
    if (codigo[j] === 'n') j++;
    return j;
  }
  while (j < codigo.length && /[0-9_]/.test(codigo[j])) j++;
  if (codigo[j] === '.' && /[0-9]/.test(codigo[j + 1] ?? '')) {
    j++;
    while (j < codigo.length && /[0-9_]/.test(codigo[j])) j++;
  }
  if (/[eE]/.test(codigo[j] ?? '') &&
      /^[+-]?[0-9]/.test(codigo.slice(j + 1))) {
    j += /^[+-]/.test(codigo.slice(j + 1)) ? 2 : 1;
    while (j < codigo.length && /[0-9_]/.test(codigo[j])) j++;
  }
  if (codigo[j] === 'n' && !codigo.slice(i, j).includes('.')) j++;
  return j;
}

function tokenizar(codigo) {
  const crudos = [];
  let i = 0;
  let saltoAntes = false;
  while (i < codigo.length) {
    const c = codigo[i];
    if (esSalto(c)) {
      saltoAntes = true;
      i += c === '\r' && codigo[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && codigo[i + 1] === '/') {
      i += 2;
      while (i < codigo.length && !esSalto(codigo[i])) i++;
      continue;
    }
    if (c === '/' && codigo[i + 1] === '*') {
      i += 2;
      while (i < codigo.length && !(codigo[i] === '*' && codigo[i + 1] === '/')) {
        if (esSalto(codigo[i])) saltoAntes = true;
        i++;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < codigo.length) {
        if (codigo[j] === '\\') { j += 2; continue; }
        if (codigo[j] === c) { j++; break; }
        j++;
      }
      crudos.push({ texto: codigo.slice(i, j), saltoAntes });
      saltoAntes = false;
      i = j;
      continue;
    }
    RE_INICIO_ID.lastIndex = i;
    const inicioId = RE_INICIO_ID.exec(codigo);
    if (inicioId) {
      RE_PARTE_ID.lastIndex = RE_INICIO_ID.lastIndex;
      let j = RE_PARTE_ID.lastIndex;
      while (RE_PARTE_ID.exec(codigo)) j = RE_PARTE_ID.lastIndex;
      crudos.push({ texto: normalizarIdentificador(codigo.slice(i, j)), saltoAntes });
      saltoAntes = false;
      i = j;
      continue;
    }
    const anteriorCrudo = crudos[crudos.length - 1]?.texto;
    if (/[0-9]/.test(c)) {
      const j = finNumero(codigo, i);
      crudos.push({ texto: codigo.slice(i, j), saltoAntes });
      saltoAntes = false;
      i = j;
      continue;
    }
    if (c === '.' && /[0-9]/.test(codigo[i + 1] ?? '') &&
        anteriorCrudo !== '.' && !terminaExpresion(anteriorCrudo)) {
      const j = finNumero(codigo, i);
      // «.01» y «0.01» son el mismo literal numérico; anteponer el «0» evita un
      // falso positivo conservador sin tocar otros formatos (hex, exponentes...).
      crudos.push({ texto: '0' + codigo.slice(i, j), saltoAntes });
      saltoAntes = false;
      i = j;
      continue;
    }
    // «?.» no se reconoce como encadenamiento opcional si le sigue un dígito
    // (en ese caso es el operador condicional «?» seguido del literal «.01»).
    const multi = OPERADORES_MULTI.find((op) => codigo.startsWith(op, i) &&
      !(op === '?.' && /[0-9]/.test(codigo[i + 2] ?? '')));
    if (multi) {
      crudos.push({ texto: multi, saltoAntes });
      saltoAntes = false;
      i += multi.length;
      continue;
    }
    crudos.push({ texto: c, saltoAntes });
    saltoAntes = false;
    i++;
  }

  // Solo se ignora una coma si realmente cierra una lista después de un elemento:
  // «[,]» y «[,,]» son arreglos con huecos y no equivalen a «[]».
  const filtrados = crudos.filter((tok, k) =>
    !(tok.texto === ',' && k > 0 &&
      !ABIERTOS.has(crudos[k - 1].texto) && crudos[k - 1].texto !== ',' &&
      (crudos[k + 1]?.texto === ')' || crudos[k + 1]?.texto === ']' ||
       crudos[k + 1]?.texto === '}'))
  );

  const tokens = [];
  const aperturas = [];
  let anterior = null;
  let anteriorEsCierreControl = false;
  for (const { texto, saltoAntes: huboSalto } of filtrados) {
    if (texto === '(') aperturas.push(CABECERAS.has(anterior));
    const esCierreControl = texto === ')' ? aperturas.pop() === true : false;
    if (huboSalto && anterior !== null && puedeEmpezar(texto) &&
        (RESTRINGIDAS.has(anterior) || puedeTerminar(anterior, anteriorEsCierreControl))) {
      tokens.push(FIN_DE_LINEA);
    }
    tokens.push(texto);
    anterior = texto;
    anteriorEsCierreControl = esCierreControl;
  }
  return tokens;
}

// Preferimos el compilador TypeScript del repositorio fuente, resuelto subiendo
// desde VISOR_SRC_DIR, porque borra tipos, `import type`, interfaces y alias con
// exactitud. Se invoca en modo de emisión sin chequeo de tipos, en un directorio
// temporal. Si no hay compilador, se recurre a stripTypeScriptTypes de Node
// (modo «strip», que deja espacios donde estaban los tipos, igual que el .js del
// portal). Si falta también eso, no se puede comparar y la prueba falla.
function buscarTsc(srcDir) {
  let dir = resolve(srcDir);
  while (true) {
    for (const rel of ['node_modules/typescript/bin/tsc', 'node_modules/typescript/lib/tsc.js']) {
      const ruta = join(dir, rel);
      if (existsSync(ruta)) return ruta;
    }
    const padre = dirname(dir);
    if (padre === dir) return null;
    dir = padre;
  }
}

function transpilarConTsc(tsc, srcDir, archivos) {
  const temporario = mkdtempSync(join(tmpdir(), 'nucleo-compartido-'));
  try {
    execFileSync(process.execPath, [
      tsc, '--target', 'es2022', '--module', 'esnext', '--noCheck',
      '--skipLibCheck', '--outDir', temporario,
      ...archivos.map((archivo) => join(srcDir, archivo))
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return Object.fromEntries(archivos.map((archivo) => [
      archivo,
      readFileSync(join(temporario, archivo.replace(/\.ts$/, '.js')), 'utf8')
    ]));
  } finally {
    rmSync(temporario, { recursive: true, force: true });
  }
}

const pares = ['anaglifo', 'camara'];
const rutaEsquema = resolve(raiz, 'datos/esquemas/resultado.schema.json');
// Copiados de /workspace/visor-estereo-f1-liviano/visor/src/fuentes/resultado.schema.json.
const REQUERIDOS_ESQUEMA = [
  'esquema', 'nivel', 'fuente', 'id', 'titulo', 'autor', 'licencia',
  'url_origen', 'url_archivo', 'formato', 'tamano_bytes', 'orientacion',
  'miniatura', 'pedagogico', 'consultado'
];

// 1) Esquema local: siempre se valida, esté o no disponible el visor fuente.
let textoEsquema = null;
try {
  textoEsquema = readFileSync(rutaEsquema, 'utf8');
  comprobar('datos/esquemas/resultado.schema.json se puede leer', true);
} catch {
  comprobar('datos/esquemas/resultado.schema.json se puede leer', false, 'falta el archivo');
}

if (textoEsquema !== null) {
  let esquema;
  let parseOk = false;
  try {
    esquema = JSON.parse(textoEsquema);
    parseOk = true;
    comprobar('datos/esquemas/resultado.schema.json es JSON válido', true);
  } catch (error) {
    comprobar('datos/esquemas/resultado.schema.json es JSON válido', false, error.message);
  }
  if (parseOk) {
    const esObjeto = esquema !== null && typeof esquema === 'object' && !Array.isArray(esquema);
    comprobar('la raíz del esquema es un objeto JSON', esObjeto);
    const propertiesEsObjeto = esObjeto && esquema.properties !== null &&
      typeof esquema.properties === 'object' && !Array.isArray(esquema.properties);
    comprobar('"properties" es un objeto', propertiesEsObjeto);
    comprobar('"type", si existe, es "object" o un arreglo que lo contiene',
      !esObjeto || !Object.prototype.hasOwnProperty.call(esquema, 'type') ||
      esquema.type === 'object' ||
      (Array.isArray(esquema.type) && esquema.type.includes('object')),
      'valor encontrado: ' + JSON.stringify(esObjeto ? esquema.type : undefined));
    comprobar('cada valor de "properties" es un objeto',
      !propertiesEsObjeto || Object.values(esquema.properties).every((valor) =>
        valor !== null && typeof valor === 'object' && !Array.isArray(valor)));
    comprobar('"required", si existe, es un arreglo',
      !esObjeto || !Object.prototype.hasOwnProperty.call(esquema, 'required') ||
      Array.isArray(esquema.required));
    const required = esObjeto ? esquema.required : undefined;
    const requiredOk = Array.isArray(required) &&
      required.every((campo) => typeof campo === 'string') &&
      required.length === REQUERIDOS_ESQUEMA.length &&
      new Set(required).size === required.length &&
      REQUERIDOS_ESQUEMA.every((campo) => required.includes(campo));
    comprobar('"required" contiene exactamente los 15 campos obligatorios del visor fuente (en cualquier orden)',
      requiredOk, 'encontrado: ' + JSON.stringify(required));
    comprobar('declara "$schema"',
      esObjeto && typeof esquema.$schema === 'string' && esquema.$schema.length > 0);
    comprobar('properties.esquema.const es "estereoscop-ia/resultado@1"',
      esObjeto && esquema.properties?.esquema?.const === 'estereoscop-ia/resultado@1',
      'valor encontrado: ' + JSON.stringify(esObjeto ? esquema.properties?.esquema?.const : esquema));
  }
}

// 2) Origen del visor fuente.
const explicita = Object.prototype.hasOwnProperty.call(process.env, 'VISOR_SRC_DIR');
const visorSrc = explicita
  ? process.env.VISOR_SRC_DIR
  : '/workspace/visor-estereo-f1-liviano/visor/src';
const hayDirectorio = Boolean(visorSrc) && existsSync(visorSrc) && statSync(visorSrc).isDirectory();

if (!hayDirectorio) {
  console.log(explicita
    ? 'AVISO VISOR_SRC_DIR no apunta a un directorio existente (' + JSON.stringify(visorSrc) +
      '): se omiten las comparaciones con el visor fuente.'
    : 'AVISO no está disponible ' + visorSrc +
      ': se omiten las comparaciones con el visor fuente (entorno aislado).');
} else {
  const requeridos = [
    ...pares.map((nombre) => nombre + '.ts'),
    'fuentes/resultado.schema.json'
  ];
  const faltan = requeridos.filter((archivo) => !existsSync(join(visorSrc, archivo)));
  comprobar('archivos requeridos en VISOR_SRC_DIR', faltan.length === 0, faltan.join(', '));

  if (faltan.length === 0) {
    const esquemaFuente = readFileSync(join(visorSrc, 'fuentes/resultado.schema.json'));
    const esquemaLocal = readFileSync(rutaEsquema);
    comprobar('resultado.schema.json coincide byte a byte con el visor fuente',
      esquemaLocal.equals(esquemaFuente));

    const tsc = buscarTsc(visorSrc);
    const modulo = await import('node:module');
    const usarTsc = Boolean(tsc);
    const usarStrip = !usarTsc && typeof modulo.stripTypeScriptTypes === 'function';

    if (!usarTsc && !usarStrip) {
      comprobar('método de borrado de tipos disponible', false,
        'no se encontró node_modules/typescript ni stripTypeScriptTypes de Node');
    } else {
      const metodo = usarTsc ? 'compilador TypeScript' : 'stripTypeScriptTypes de Node';
      const transpilados = usarTsc
        ? transpilarConTsc(tsc, visorSrc, pares.map((nombre) => nombre + '.ts'))
        : Object.fromEntries(pares.map((nombre) => [
          nombre + '.ts',
          modulo.stripTypeScriptTypes(
            readFileSync(join(visorSrc, nombre + '.ts'), 'utf8'),
            { mode: 'strip' }
          )
        ]));

      for (const nombre of pares) {
        const portal = readFileSync(resolve(raiz, 'js/estereo', nombre + '.js'), 'utf8');
        const a = tokenizar(quitarCabecera(portal));
        const b = tokenizar(transpilados[nombre + '.ts']);
        let k = 0;
        while (k < a.length && k < b.length && a[k] === b[k]) k++;
        const iguales = a.length === b.length && k === a.length;
        const detalle = k < Math.min(a.length, b.length)
          ? 'divergencia en el token ' + k + ': portal ' + JSON.stringify(a[k]) +
            ' vs fuente ' + JSON.stringify(b[k])
          : 'distinta cantidad de tokens: portal ' + a.length + ' vs fuente ' + b.length;
        comprobar('js/estereo/' + nombre + '.js ≡ ' + nombre + '.ts (' + metodo + ')',
          iguales, iguales ? '' : detalle);
      }
    }
  }
}

if (fallos) {
  console.log('FAIL ' + fallos + ' de ' + total + ' pruebas');
  process.exitCode = 1;
} else {
  console.log('OK ' + total + ' pruebas');
}
