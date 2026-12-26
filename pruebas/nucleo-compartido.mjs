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
// emitir). Todo lo demás —identificadores, números, literales de texto,
// operadores, puntuación y estructura— se compara sin rebajar nada.
function quitarCabecera(codigo) {
  const lineas = codigo.split('\n');
  return lineas.length && /^\/\/ Transpilado\b/.test(lineas[0])
    ? lineas.slice(1).join('\n')
    : codigo;
}

function tokenizar(codigo) {
  const tokens = [];
  let i = 0;
  while (i < codigo.length) {
    const c = codigo[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && codigo[i + 1] === '/') {
      i += 2;
      while (i < codigo.length && codigo[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && codigo[i + 1] === '*') {
      i += 2;
      while (i < codigo.length && !(codigo[i] === '*' && codigo[i + 1] === '/')) i++;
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
      tokens.push(codigo.slice(i, j));
      i = j;
      continue;
    }
    if (/[A-Za-z0-9_$]/.test(c)) {
      let j = i + 1;
      while (j < codigo.length && /[A-Za-z0-9_$]/.test(codigo[j])) j++;
      tokens.push(codigo.slice(i, j));
      i = j;
      continue;
    }
    tokens.push(c);
    i++;
  }
  return tokens.filter((t, k) =>
    !(t === ',' && (tokens[k + 1] === ')' || tokens[k + 1] === ']' || tokens[k + 1] === '}'))
  );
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

// 1) Esquema local: siempre se valida, esté o no disponible el visor fuente.
let textoEsquema = null;
try {
  textoEsquema = readFileSync(rutaEsquema, 'utf8');
  comprobar('datos/esquemas/resultado.schema.json se puede leer', true);
} catch {
  comprobar('datos/esquemas/resultado.schema.json se puede leer', false, 'falta el archivo');
}

if (textoEsquema !== null) {
  let esquema = null;
  try {
    esquema = JSON.parse(textoEsquema);
    comprobar('datos/esquemas/resultado.schema.json es JSON válido', true);
  } catch (error) {
    comprobar('datos/esquemas/resultado.schema.json es JSON válido', false, error.message);
  }
  if (esquema !== null) {
    comprobar('declara "$schema"', typeof esquema.$schema === 'string' && esquema.$schema.length > 0);
    comprobar('properties.esquema.const es "estereoscop-ia/resultado@1"',
      esquema.properties?.esquema?.const === 'estereoscop-ia/resultado@1',
      'valor encontrado: ' + JSON.stringify(esquema.properties?.esquema?.const));
  }
}

// 2) Origen del visor fuente.
const explicita = Object.prototype.hasOwnProperty.call(process.env, 'VISOR_SRC_DIR');
const visorSrc = explicita
  ? process.env.VISOR_SRC_DIR
  : '/workspace/visor-estereo-f1-liviano/visor/src';
const hayDirectorio = Boolean(visorSrc) && existsSync(visorSrc) && statSync(visorSrc).isDirectory();

if (!hayDirectorio) {
  if (explicita) {
    comprobar('VISOR_SRC_DIR existe', false, 'no se encontró el directorio ' + JSON.stringify(visorSrc));
  } else {
    console.log('AVISO no está disponible ' + visorSrc +
      ': se omiten las comparaciones con el visor fuente (entorno aislado).');
  }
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
        let iguales = a.length === b.length;
        let k = 0;
        while (iguales && k < a.length) {
          if (a[k] !== b[k]) {
            iguales = false;
            break;
          }
          k++;
        }
        comprobar('js/estereo/' + nombre + '.js ≡ ' + nombre + '.ts (' + metodo + ')',
          iguales,
          iguales ? '' : 'divergencia en el token ' + k + ': portal ' +
            JSON.stringify(a[k]) + ' vs fuente ' + JSON.stringify(b[k]));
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
