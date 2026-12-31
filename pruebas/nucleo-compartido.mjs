// Comprueba que el núcleo estereoscópico compartido del portal coincide con el
// TypeScript del visor fuente y valida el esquema del resultado normalizado.
// Uso: node pruebas/nucleo-compartido.mjs
// VISOR_SRC_DIR apunta al directorio del fuente TypeScript del visor; por omisión
// usa visor-src/src de este mismo repositorio, resuelto desde la ubicación del
// script (independiente del directorio actual).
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
// tokens: se descarta esa cabecera, se eliminan comentarios y espacios, y la
// única coma que se ignora es la final que cierra una lista real de argumentos,
// parámetros, arreglos u objetos (el compilador TypeScript puede quitarla al
// emitir). La coma se ignora solo si el paréntesis, corchete o llave abierto es
// una lista (no una cabecera de if/for/while/switch, no un paréntesis de
// agrupación —solo una llamada, una llamada opcional o los parámetros de una
// función flecha admiten coma final—, no un bloque, y no un acceso por índice:
// un corchete abierto después de una expresión completa como «puntos[» es
// índice, igual que «a?.[»), y cierra justo después de un elemento (no de un
// operador, como en la inválida «f(a +, )»), de modo que arreglos con huecos
// como «[,]» o «[,,]» no se confunden con «[]» y una coma final dentro de un
// acceso por índice («puntos[i,]», «a?.[i,]», sintaxis inválida) o en un
// paréntesis de agrupación («(180 / Math.PI,)», sintaxis inválida) hace fallar
// la prueba siempre; en cambio, los parámetros de una función flecha sí
// admiten coma final («(a, b,) => ...»).
// Los saltos de línea se descartan, salvo cuando provocan inserción automática
// de punto y coma: entonces se emite el token centinela FIN_DE_LINEA donde el
// salto cambia el resultado: después de return, throw, break, continue, yield o
// await (producciones restringidas: un «return» seguido de salto de línea antes
// del valor se convierte en «return;»), antes de un «++» o «--» que puede ser
// postfijo, y en general entre dos tokens donde el anterior puede terminar una
// sentencia (identificador, número, literal, ), ], }, ++, --, etc.; excepto el )
// que cierra una cabecera de if/for/while/switch/catch/with) y el siguiente puede
// empezarla (incluido «\», inicio de escape Unicode, o un token que empieza con
// «.») — pero no cuando la expresión continúa: después de un identificador, un
// literal, ) o ], un salto antes de «(», «[», «.» o «?.» sigue la llamada, el
// acceso por índice o el acceso a la propiedad («Math» + salto + «.PI» es el
// mismo «Math.PI») y no aplica ASI, así que no inserta centinela; tampoco antes
// de un «;» explícito,
// porque el punto y coma termina la sentencia igual («return s\n;» ≡ «return
// s;»), mientras que un «return» seguido de salto de línea antes del valor
// sigue produciendo el centinela. Los saltos dentro de comentarios, cadenas y
// literales de plantilla no separan tokens, y un comentario de bloque, una
// cadena con comillas o una plantilla sin cerrar se reportan como error y hacen
// fallar la comparación de forma controlada. Así, un «return» seguido
// de salto de línea antes del valor (que JavaScript convierte en «return;») no
// pasa inadvertido; tampoco se confunden «return .5;» y «return» + salto de
// línea + «.5;», porque «.» seguido de dígitos que no continúa una expresión se
// tokeniza como un único literal numérico y un token que empieza con «.» puede
// empezar una sentencia, y un salto entre un identificador y el «(» de su llamada
// (que no cambia el AST) no produce un falso positivo. Todo lo demás —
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
// Después de una expresión completa (identificador, literal, ) o ]), un salto
// de línea antes de «(», «[», «.» o «?.» continúa la llamada, el acceso por
// índice o el acceso a la propiedad: no hay ASI ni cambio de AST, así que no se
// emite el centinela de fin de línea. Un literal numérico como «.5» después de
// return sigue fallando: return es palabra restringida y siempre emite centinela.
const CONTINUA_EXPRESION = new Set(['(', '[', '.', '?.']);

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
// Un token anterior después del cual «(», «[», «.» o «?.» continúan la
// expresión (llamada, acceso por índice o acceso a la propiedad) en vez de
// empezar algo nuevo.
// Excluye «}» (tras una llave, un «(» o «[» en posición de sentencia cambia el
// AST por ASI) y a las palabras restringidas (return, throw, ...).
function sigueExpresion(t) {
  if (esLiteral(t) || t === ')' || t === ']') return true;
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

// «errores» acumula descripciones de construcciones sin cerrar (comentario de
// bloque, cadena con comillas simples o dobles, literal de plantilla) que hacen
// inválido el módulo: la comparación debe fallar de forma controlada si las hay,
// porque un «/*» sin «*/» o una comilla sin par tragan el resto del archivo y
// podrían dejar token streams idénticos.
function tokenizar(codigo, errores = []) {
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
      let cerrado = false;
      while (i < codigo.length) {
        if (codigo[i] === '*' && codigo[i + 1] === '/') {
          i += 2;
          cerrado = true;
          break;
        }
        if (esSalto(codigo[i])) saltoAntes = true;
        i++;
      }
      if (!cerrado) errores.push('comentario de bloque sin cerrar');
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      let cerrada = false;
      while (j < codigo.length) {
        if (codigo[j] === '\\') { j += 2; continue; }
        // Una cadena con comillas no puede contener un salto sin escape: si
        // llega al fin de la línea, quedó abierta. La plantilla (`` ` ``) sí
        // admite saltos y solo queda sin cerrar al llegar al fin del archivo.
        if (c !== '`' && esSalto(codigo[j])) break;
        if (codigo[j] === c) { j++; cerrada = true; break; }
        j++;
      }
      if (!cerrada) {
        errores.push('cadena sin cerrar (' +
          (c === '`' ? 'plantilla' : 'comillas ' + (c === "'" ? 'simples' : 'dobles')) + ')');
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

  // Clasifica cada paréntesis, corchete y llave abierto para saber si es una
  // lista (argumentos, parámetros, arreglo u objeto) y puede tolerar la coma
  // final que el compilador quita al emitir, o no lo es (cabecera de control,
  // paréntesis de agrupación, acceso por índice, bloque) y su coma final —si la
  // hubiera, inválida— debe verse y hacer fallar la prueba.
  const tokens = [];
  const aperturas = []; // { abre, cierra, lista }
  // Devuelve true si el paréntesis abierto en crudos[k] es la lista de
  // parámetros de una función flecha: se cierra y el siguiente token es «=>».
  // Los parámetros de flecha admiten coma final, a diferencia de los
  // paréntesis de agrupación («(a, b,) => ...» pasa; «(a, b,) + c» no).
  function sigueFlecha(crudos, k) {
    let profundidad = 0;
    for (let j = k; j < crudos.length; j++) {
      const t = crudos[j].texto;
      if (t === '(' || t === '[' || t === '{') profundidad++;
      else if (t === ')' || t === ']' || t === '}') {
        profundidad--;
        if (profundidad === 0) return crudos[j + 1]?.texto === '=>';
      }
    }
    return false;
  }
  let anterior = null;
  let anteriorEsCierreControl = false;
  for (let k = 0; k < crudos.length; k++) {
    const { texto, saltoAntes: huboSalto } = crudos[k];
    if (texto === '(') {
      // Un paréntesis es lista solo si abre una llamada (el token anterior
      // puede ser el nombre invocado, también después de «?.») o los
      // parámetros de una función flecha; si no, es de agrupación y su coma
      // final —inválida— no se ignora. Las cabeceras de if/for/while/switch/
      // catch/with tampoco admiten coma final.
      const esLlamada = !CABECERAS.has(anterior) && (anterior === '?.' ||
        sigueExpresion(anterior));
      // Se recuerda por separado si este «(» abre una cabecera de control
      // (if/for/while/switch/catch/with): su «)» no puede terminar una
      // sentencia, aunque el paréntesis tampoco sea lista.
      aperturas.push({ abre: '(', cierra: ')',
        lista: esLlamada || sigueFlecha(crudos, k),
        cabecera: CABECERAS.has(anterior) });
    } else if (texto === '[') {
      // Corchete abierto después de una expresión completa (o de «?.», como en
      // el acceso opcional «a?.[i]»): acceso por índice, no arreglo; su coma
      // final («puntos[i,]», «a?.[i,]») es inválida y no se ignora.
      aperturas.push({ abre: '[', cierra: ']',
        lista: !terminaExpresion(anterior) && anterior !== '?.' });
    } else if (texto === '{') {
      // Llave después de una expresión completa abre un bloque, no un objeto.
      aperturas.push({ abre: '{', cierra: '}', lista: !terminaExpresion(anterior) });
    }
    const tope = aperturas[aperturas.length - 1];
    const esCierre = (texto === ')' || texto === ']' || texto === '}') &&
      tope !== undefined && tope.cierra === texto;
    const esCierreControl = texto === ')' && esCierre && tope.cabecera;
    if (esCierre) aperturas.pop();
    // Un «;» explícito termina la sentencia igual: moverlo a la línea siguiente
    // (ASI no inserta nada antes de un punto y coma) no cambia el AST, así que
    // no se emite el centinela antes de él.
    if (huboSalto && texto !== ';' && anterior !== null && puedeEmpezar(texto) &&
        (RESTRINGIDAS.has(anterior) || puedeTerminar(anterior, anteriorEsCierreControl)) &&
        !(CONTINUA_EXPRESION.has(texto) && sigueExpresion(anterior))) {
      tokens.push(FIN_DE_LINEA);
    }
    // Solo se ignora la coma final de una lista real después de un elemento:
    // «[,]» y «[,,]» son arreglos con huecos y no equivalen a «[]», después de
    // un operador («f(a +, )», inválido) no hay elemento que cerrar, y dentro
    // de un acceso por índice («puntos[i,]», «a?.[i,]»), una cabecera de
    // control o un paréntesis de agrupación la coma final es inválida y se
    // compara tal cual.
    if (texto === ',' && tope !== undefined && tope.lista &&
        anterior !== tope.abre && anterior !== ',' && terminaExpresion(anterior) &&
        crudos[k + 1]?.texto === tope.cierra) {
      continue;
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
      tsc, '--ignoreConfig', '--target', 'es2022', '--module', 'esnext', '--noCheck',
      '--skipLibCheck', '--rootDir', srcDir, '--outDir', temporario,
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

const pares = ['anaglifo', 'camara', 'escena', 'modo'];

// Tabla explícita y estricta de correspondencias de especificadores de importación entre el
// TypeScript fuente (visor-src/src/) y el JavaScript del portal (js/estereo/). Cada módulo declara
// la lista completa de especificadores que pueden aparecer en una declaración real de import o
// export (la forma «... from 'especificador'» y la importación de efectos secundarios «import 'x'»),
// con su especificador en el portal. Al comparar, se reemplaza el especificador del fuente por el
// del portal SOLO en esas posiciones reales (nunca en cualquier cadena del archivo) y, además, se
// comprueba que no aparezca en el fuente ningún especificador que no esté en la tabla, ni en el
// portal ninguno que no la declare: cualquier otra diferencia entre archivos hace fallar la prueba.
//
// Notas:
// - 'three' se resuelve igual en ambos lados (en el portal lo resuelve el importmap del sitio a
//   ./vendor/three/build/three.module.js), así que la correspondencia es idéntica y queda declarada.
// - Los addons de three.js cambian de «three/examples/jsm/...» a «../../vendor/three/examples/jsm/...».
// - Los módulos locales del fuente van sin extensión («./camara») y en el portal con «.js».
// - Las importaciones que solo traen tipos (por ejemplo «import type { LuzVisor } from './catalogo'»
//   en escena.ts) se eliminan al emitir: no aparecen en los tokens, así que no necesitan fila.
// - Las importaciones dinámicas (import('x')) no están presentes en estos módulos: si alguien
//   agregara una con rutas distintas, la comparación fallaría (no se normalizan).
// - Un «from» fuera de una declaración de import/export no se toma por un import: no se reescribe
//   ni obliga a declarar nada (por ejemplo, la llamada con plantilla etiquetada obj.from`./x`).
const TABLA_IMPORTS = {
  anaglifo: [],
  camara: [],
  escena: [
    ['three', 'three'],
    ['three/examples/jsm/loaders/GLTFLoader.js', '../../vendor/three/examples/jsm/loaders/GLTFLoader.js'],
    ['three/examples/jsm/libs/meshopt_decoder.module.js', '../../vendor/three/examples/jsm/libs/meshopt_decoder.module.js'],
    ['three/examples/jsm/postprocessing/Pass.js', '../../vendor/three/examples/jsm/postprocessing/Pass.js'],
    ['three/examples/jsm/environments/RoomEnvironment.js', '../../vendor/three/examples/jsm/environments/RoomEnvironment.js'],
    ['./camara', './camara.js'],
    ['./anaglifo', './anaglifo.js'],
  ],
  modo: [
    ['./camara', './camara.js'],
  ],
};

// Un token de cadena empieza y termina con la misma comilla (el tokenizador no parte las cadenas).
function esCadena(t) {
  return typeof t === 'string' && t.length >= 2 &&
    ((t[0] === "'" && t.endsWith("'")) || (t[0] === '"' && t.endsWith('"')) || (t[0] === '`' && t.endsWith('`')));
}

// Especificadores de import/export reales en una secuencia de tokens: el literal que sigue a «from»
// dentro de una declaración real de import o export con cláusula from (incluido «export * from») y
// el literal que sigue a «import» directamente (importación de efectos secundarios «import 'x'»).
// El contexto importa: se busca cada palabra clave «import» o «export» y, entre ella y un «from»
// seguido de literal solo puede haber nombres, llaves de la lista de importación, comas, «*» y «as»
// (en particular, «;», «=» o un paréntesis cortan la cláusula). Así, un «from» en otro contexto no
// se toma por una cláusula de importación: ni el «from» de un acceso a propiedad (obj.from), ni una
// llamada válida con plantilla etiquetada como obj.from`./camara`, ni import.meta. Devuelve { indice, especificador }.
const DENTRO_DE_CLAUSULA = new Set([',', '{', '}', '*', 'as']);
function especificadoresImport(tokens) {
  const lista = [];
  for (let i = 0; i < tokens.length; i++) {
    const clave = tokens[i];
    if (clave !== 'import' && clave !== 'export') continue;
    let j = i + 1;
    if (clave === 'import' && esCadena(tokens[j])) {
      lista.push({ indice: j, especificador: tokens[j].slice(1, -1) });
      continue;
    }
    while (j < tokens.length) {
      const t = tokens[j];
      if (t === 'from' && esCadena(tokens[j + 1])) {
        lista.push({ indice: j + 1, especificador: tokens[j + 1].slice(1, -1) });
        break;
      }
      // Un «from» sin literal a continuación es un nombre importado («import { from } from 'x'»):
      // la cláusula puede seguir; cualquier otro token ajeno a la cláusula la corta.
      if (t === ';' || !(DENTRO_DE_CLAUSULA.has(t) || esIdentificador(t))) break;
      j++;
    }
  }
  return lista;
}
const rutaEsquema = resolve(raiz, 'datos/esquemas/resultado.schema.json');
// Copiado de visor-src/src/fuentes/resultado.schema.json.
const REQUERIDOS_ESQUEMA = [
  'esquema', 'nivel', 'fuente', 'id', 'titulo', 'autor', 'licencia',
  'url_origen', 'url_archivo', 'formato', 'tamano_bytes', 'orientacion',
  'miniatura', 'pedagogico', 'consultado'
];

// Tipos JSON Schema válidos como valor de la palabra clave «type».
const TIPOS_SCHEMA = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']);
// Claves cuyo valor es un objeto {nombre: subesquema}.
const CLAVES_MAPA_SCHEMA = ['properties', 'patternProperties', 'dependentSchemas',
  '$defs', 'definitions'];
// Claves cuyo valor es un único subesquema (objeto o booleano). En JSON Schema
// 2020-12 ninguna de ellas admite un arreglo (a diferencia de «items» en
// draft-07): items, additionalProperties, unevaluatedProperties,
// unevaluatedItems, contains, propertyNames, not, if, then, else y
// contentSchema.
const CLAVES_SUBESQUEMA = ['items', 'additionalProperties',
  'unevaluatedProperties', 'unevaluatedItems', 'contains', 'propertyNames',
  'not', 'if', 'then', 'else', 'contentSchema'];
// Claves cuyo valor es un arreglo no vacío de subesquemas (las únicas que lo
// admiten en 2020-12).
const CLAVES_LISTA_SCHEMA = ['prefixItems', 'allOf', 'anyOf', 'oneOf'];

function esObjetoPlano(valor) {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

// Resuelve una referencia local «#...» (JSON Pointer, RFC 6901) dentro del
// mismo esquema: percent-decodifica el fragmento URI, resuelve los escapes
// «~1» («/») y «~0» («~») y recorre usando solo claves propias
// (Object.hasOwn) en objetos e índices decimales sin ceros a la izquierda en
// arreglos. Devuelve el valor apuntado, o undefined y acumula un problema si
// la referencia es malformada o no se resuelve: entonces la prueba falla de
// forma controlada. No intenta resolver referencias externas.
function resolverRefLocal(raiz, fragmento, ruta, problemas) {
  let puntero;
  try {
    puntero = decodeURIComponent(fragmento);
  } catch {
    problemas.push(ruta + '.$ref tiene un fragmento con un escape de porcentaje malformado: ' +
      JSON.stringify('#' + fragmento));
    return undefined;
  }
  if (puntero === '') return raiz;
  if (!puntero.startsWith('/')) {
    problemas.push(ruta + '.$ref no es un JSON Pointer local válido: ' + JSON.stringify('#' + puntero));
    return undefined;
  }
  let actual = raiz;
  const partes = puntero.split('/').slice(1)
    .map((parte) => parte.replace(/~1/g, '/').replace(/~0/g, '~'));
  for (let i = 0; i < partes.length; i++) {
    const parte = partes[i];
    if (esObjetoPlano(actual)) {
      if (!Object.hasOwn(actual, parte)) {
        problemas.push(ruta + '.$ref no se resuelve: la clave ' + JSON.stringify(parte) +
          ' no es una clave propia en el paso ' + i + ' de ' + JSON.stringify('#' + puntero));
        return undefined;
      }
      actual = actual[parte];
    } else if (Array.isArray(actual)) {
      if (!/^(0|[1-9][0-9]*)$/.test(parte) || Number(parte) >= actual.length) {
        problemas.push(ruta + '.$ref no se resuelve: el índice ' + JSON.stringify(parte) +
          ' no existe en el paso ' + i + ' de ' + JSON.stringify('#' + puntero));
        return undefined;
      }
      actual = actual[Number(parte)];
    } else {
      problemas.push(ruta + '.$ref no se resuelve: el paso ' + i +
        ' de ' + JSON.stringify('#' + puntero) +
        ' atraviesa un valor que no es objeto ni arreglo: ' + JSON.stringify(actual));
      return undefined;
    }
  }
  if (actual !== true && actual !== false && !esObjetoPlano(actual)) {
    problemas.push(ruta + '.$ref resuelve a un valor que no es un esquema válido (objeto o booleano): ' +
      JSON.stringify(actual));
    return undefined;
  }
  return actual;
}

// Recorre el esquema en profundidad (la raíz y todos los subesquemas) sin lanzar
// excepciones ante valores malformados: acumula descripciones de los problemas
// encontrados. Los valores booleanos true y false son esquemas válidos (hojas).
// Las claves de subesquema único (items, not, if, then, else, ...) deben ser un
// objeto o un booleano; prefixItems, allOf, anyOf y oneOf deben ser arreglos no
// vacíos de esquemas. Los mapas de subesquemas ($defs, definitions,
// patternProperties y dependentSchemas, además de properties) deben ser objetos
// planos si existen:
// otro valor se marca como problema y no se ignora. No se confunden los datos
// de const, enum, default ni examples con subesquemas (no se recurre en ellos),
// y un nombre de propiedad llamado «type» es solo una clave de «properties»: la
// palabra clave «type» se lee únicamente como clave directa de cada objeto de
// esquema.
function validarEsquemaRecursivo(esquema, ruta, problemas, raiz = esquema) {
  if (esquema === true || esquema === false) return;
  if (!esObjetoPlano(esquema)) {
    problemas.push(ruta + ' no es un objeto de esquema: ' + JSON.stringify(esquema));
    return;
  }
  // «$ref»: si existe debe ser una cadena; si es local (empieza por «#») debe
  // resolverse dentro del mismo esquema y apuntar a un esquema válido. Las
  // referencias externas no se resuelven (solo se exige la cadena).
  if (Object.hasOwn(esquema, '$ref')) {
    const r = esquema.$ref;
    if (typeof r !== 'string' || r === '') {
      problemas.push(ruta + '.$ref no es una cadena no vacía: ' + JSON.stringify(r));
    } else if (r.startsWith('#')) {
      resolverRefLocal(raiz, r.slice(1), ruta, problemas);
    }
  }
  if (Object.hasOwn(esquema, 'type')) {
    const t = esquema.type;
    const ok = typeof t === 'string'
      ? TIPOS_SCHEMA.has(t)
      : Array.isArray(t) && t.length > 0 &&
        t.every((valor) => typeof valor === 'string' && TIPOS_SCHEMA.has(valor)) &&
        new Set(t).size === t.length;
    if (!ok) {
      problemas.push(ruta + '.type no es un tipo JSON Schema válido ni un arreglo no vacío de tipos válidos y únicos: ' +
        JSON.stringify(t));
    }
  }
  let properties = null;
  if (Object.hasOwn(esquema, 'properties')) {
    if (esObjetoPlano(esquema.properties)) {
      properties = esquema.properties;
    } else {
      problemas.push(ruta + '.properties no es un objeto: ' + JSON.stringify(esquema.properties));
    }
  }
  if (Object.hasOwn(esquema, 'required')) {
    const r = esquema.required;
    if (!Array.isArray(r) || !r.every((campo) => typeof campo === 'string') ||
        new Set(r).size !== r.length) {
      problemas.push(ruta + '.required no es un arreglo de cadenas únicas: ' + JSON.stringify(r));
    } else if (properties !== null) {
      for (const campo of r) {
        if (!Object.hasOwn(properties, campo)) {
          problemas.push(ruta + '.required exige ' + JSON.stringify(campo) +
            ', que no es una clave propia de ' + ruta + '.properties');
        }
      }
    }
  }
  for (const clave of CLAVES_MAPA_SCHEMA) {
    if (!Object.hasOwn(esquema, clave)) continue;
    // «properties» ya se comprueba arriba (con su propio mensaje); los demás
    // mapas de subesquemas también deben ser objetos planos: si existen con
    // otro valor, es un problema y no se ignoran.
    if (!esObjetoPlano(esquema[clave])) {
      if (clave !== 'properties') {
        problemas.push(ruta + '.' + clave + ' no es un objeto: ' +
          JSON.stringify(esquema[clave]));
      }
      continue;
    }
    for (const [nombre, subesquema] of Object.entries(esquema[clave])) {
      validarEsquemaRecursivo(subesquema, ruta + '.' + clave + '.' + nombre, problemas, raiz);
    }
  }
  for (const clave of CLAVES_SUBESQUEMA) {
    if (!Object.hasOwn(esquema, clave)) continue;
    const valor = esquema[clave];
    if (Array.isArray(valor)) {
      problemas.push(ruta + '.' + clave +
        ' es un arreglo: debe ser un único esquema (objeto o booleano) en JSON Schema 2020-12');
      continue;
    }
    validarEsquemaRecursivo(valor, ruta + '.' + clave, problemas, raiz);
  }
  for (const clave of CLAVES_LISTA_SCHEMA) {
    if (!Object.hasOwn(esquema, clave)) continue;
    if (!Array.isArray(esquema[clave]) || esquema[clave].length === 0) {
      problemas.push(ruta + '.' + clave +
        ' debe ser un arreglo no vacío de esquemas: ' + JSON.stringify(esquema[clave]));
      continue;
    }
    esquema[clave].forEach((subesquema, i) =>
      validarEsquemaRecursivo(subesquema, ruta + '.' + clave + '[' + i + ']', problemas, raiz));
  }
}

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
    const propertiesEsObjeto = esObjeto && esObjetoPlano(esquema.properties);
    comprobar('"properties" es un objeto', propertiesEsObjeto);
    comprobar('"type", si existe, es "object" o un arreglo que lo contiene',
      !esObjeto || !Object.prototype.hasOwnProperty.call(esquema, 'type') ||
      esquema.type === 'object' ||
      (Array.isArray(esquema.type) && esquema.type.includes('object')),
      'valor encontrado: ' + JSON.stringify(esObjeto ? esquema.type : undefined));
    comprobar('cada valor de "properties" es un objeto',
      !propertiesEsObjeto || Object.values(esquema.properties).every(esObjetoPlano));
    // Validación local en profundidad: la raíz y todos los subesquemas.
    const problemasEsquema = [];
    validarEsquemaRecursivo(esquema, 'esquema', problemasEsquema);
    comprobar('validación local en profundidad: "type", "properties" y "required" válidos en la raíz y en todos los subesquemas',
      problemasEsquema.length === 0, problemasEsquema.join('; '));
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

// 2) Origen del visor fuente: por omisión, visor-src/src dentro de este mismo
// repositorio (resuelto desde la ubicación del script, independiente del
// directorio actual); la variable de entorno VISOR_SRC_DIR lo sobrescribe.
const explicita = Object.prototype.hasOwnProperty.call(process.env, 'VISOR_SRC_DIR');
const visorSrc = explicita
  ? process.env.VISOR_SRC_DIR
  : resolve(raiz, 'visor-src/src');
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
        const erroresPortal = [];
        const erroresFuente = [];
        const a = tokenizar(quitarCabecera(portal), erroresPortal);
        const b = tokenizar(transpilados[nombre + '.ts'], erroresFuente);
        const errores = [
          ...erroresPortal.map((e) => nombre + '.js: ' + e),
          ...erroresFuente.map((e) => nombre + '.ts: ' + e)
        ];
        comprobar('js/estereo/' + nombre + '.js y ' + nombre +
          '.ts sin comentarios de bloque, cadenas ni plantillas sin cerrar',
          errores.length === 0, errores.join('; '));

        // Correspondencia estricta de especificadores de importación: todos los que aparecen en
        // posiciones reales de import/export deben estar declarados en la tabla (en el fuente con
        // su valor, en el portal con el suyo). Un especificador desconocido hace fallar la prueba.
        const tabla = TABLA_IMPORTS[nombre];
        if (!Array.isArray(tabla)) {
          comprobar('tabla de correspondencias de importación de ' + nombre, false,
            'falta la fila del módulo en TABLA_IMPORTS');
          continue;
        }
        const mapaFuente = new Map(tabla);
        const mapaPortal = new Map(tabla.map(([fuente, portalEs]) => [portalEs, fuente]));
        const importsFuente = especificadoresImport(b);
        const importsPortal = especificadoresImport(a);
        const sinTablaFuente = importsFuente.filter((e) => !mapaFuente.has(e.especificador));
        comprobar('todos los especificadores de import/export de ' + nombre + '.ts están en la tabla',
          sinTablaFuente.length === 0,
          sinTablaFuente.map((e) => JSON.stringify(e.especificador)).join(', '));
        const sinTablaPortal = importsPortal.filter((e) => !mapaPortal.has(e.especificador));
        comprobar('todos los especificadores de import/export de js/estereo/' + nombre + '.js están en la tabla',
          sinTablaPortal.length === 0,
          sinTablaPortal.map((e) => JSON.stringify(e.especificador)).join(', '));
        // Normalización solo de especificadores reales: el resto de las cadenas se compara tal cual.
        const bNorm = b.slice();
        for (const e of importsFuente) {
          if (mapaFuente.has(e.especificador)) bNorm[e.indice] = "'" + mapaFuente.get(e.especificador) + "'";
        }

        let k = 0;
        while (k < a.length && k < bNorm.length && a[k] === bNorm[k]) k++;
        // Con un comentario o cadena sin cerrar la comparación no es confiable
        // (el resto del archivo puede quedar invisible al tokenizador): falla.
        const iguales = errores.length === 0 && a.length === bNorm.length && k === a.length;
        const detalle = errores.length > 0
          ? errores.join('; ')
          : k < Math.min(a.length, bNorm.length)
            ? 'divergencia en el token ' + k + ': portal ' + JSON.stringify(a[k]) +
              ' vs fuente ' + JSON.stringify(bNorm[k])
            : 'distinta cantidad de tokens: portal ' + a.length + ' vs fuente ' + bNorm.length;
        comprobar('js/estereo/' + nombre + '.js ≡ ' + nombre +
          '.ts (' + metodo + ', especificadores normalizados según la tabla)',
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
