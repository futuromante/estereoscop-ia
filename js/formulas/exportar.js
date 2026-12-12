// Exportación de una ficha a scripts equivalentes de Julia (GLMakie) y R (rgl).

function numero(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? String(n) : '0';
}

function tituloDe(ficha) {
  const titulo = ficha.titulo;
  if (titulo && typeof titulo === 'object') return titulo.es || titulo.en || ficha.id;
  return titulo || ficha.id;
}

/** Traduce la sintaxis de math.js a la común de Julia y R sin tocar los operadores válidos. */
function traducir(expresion) {
  return String(expresion)
    .replace(/\*\*/g, '^')
    .replace(/\bln\s*\(/g, 'log(');
}

function usaErf(ficha) {
  return Object.keys(ficha.expr || {}).some((clave) => /\berf\s*\(/.test(String(ficha.expr[clave])));
}

/** Reemplaza erf(argumento) por su equivalente con pnorm, respetando los paréntesis. */
function traducirErfR(expresion) {
  const texto = String(expresion);
  let salida = '';
  let i = 0;
  while (i < texto.length) {
    if (texto.startsWith('erf', i) && !/[A-Za-z0-9_]/.test(i ? texto[i - 1] : '')) {
      let j = i + 3;
      while (j < texto.length && /\s/.test(texto[j])) j++;
      if (texto[j] === '(') {
        let nivel = 0;
        let k = j;
        for (; k < texto.length; k++) {
          if (texto[k] === '(') nivel++;
          else if (texto[k] === ')' && --nivel === 0) break;
        }
        if (nivel === 0 && k < texto.length) {
          const argumento = traducirErfR(texto.slice(j + 1, k));
          salida += '(2*pnorm((' + argumento + ')*sqrt(2))-1)';
          i = k + 1;
          continue;
        }
      }
    }
    salida += texto[i];
    i++;
  }
  return salida;
}

/** En R, outer() vectoriza: erf pasa a pnorm y max/min a pmax/pmin. */
function traducirR(expresion) {
  return traducirErfR(traducir(expresion))
    .replace(/\bmax\s*\(/g, 'pmax(')
    .replace(/\bmin\s*\(/g, 'pmin(');
}

function parametros(ficha, valores, operador) {
  return Object.keys(ficha.parametros)
    .map((nombre) => nombre + ' ' + operador + ' ' + numero(valores[nombre]))
    .join('\n');
}

function julia(ficha, valores) {
  const titulo = tituloDe(ficha);
  const lineas = ['# ' + titulo, 'using GLMakie'];
  if (usaErf(ficha)) lineas.push('using SpecialFunctions');
  lineas.push('', parametros(ficha, valores, '='), '');
  const [a, b] = ficha.dominio.u ? ficha.dominio.u : ficha.dominio.x;
  const [c, d] = ficha.dominio.v ? ficha.dominio.v : ficha.dominio.y;
  const [n, m] = ficha.resolucion;
  const u = ficha.tipo === 'parametrica' ? 'u' : 'x';
  const v = ficha.tipo === 'parametrica' ? 'v' : 'y';

  if (ficha.tipo === 'parametrica') {
    lineas.push(
      'us = range(' + numero(a) + ', ' + numero(b) + '; length = ' + n + ')',
      'vs = range(' + numero(c) + ', ' + numero(d) + '; length = ' + m + ')',
      'x = [' + traducir(ficha.expr.x) + ' for u in us, v in vs]',
      'y = [' + traducir(ficha.expr.y) + ' for u in us, v in vs]',
      'z = [' + traducir(ficha.expr.z) + ' for u in us, v in vs]'
    );
  } else {
    lineas.push(
      'xs = range(' + numero(a) + ', ' + numero(b) + '; length = ' + n + ')',
      'ys = range(' + numero(c) + ', ' + numero(d) + '; length = ' + m + ')',
      'z = [' + traducir(ficha.expr.z) + ' for ' + u + ' in xs, ' + v + ' in ys]'
    );
  }

  lineas.push(
    '',
    'fig = Figure()',
    'ax = Axis3(fig[1, 1]; xlabel = "' + u + '", ylabel = "' + v + '", zlabel = "z", title = "' + titulo.replace(/"/g, '\\"') + '")',
    ficha.tipo === 'parametrica'
      ? 'surface!(ax, x, y, z; colormap = :viridis)'
      : 'surface!(ax, xs, ys, z; colormap = :viridis)',
    'display(fig)'
  );
  return lineas.join('\n') + '\n';
}

function r(ficha, valores) {
  const titulo = tituloDe(ficha);
  const lineas = ['# ' + titulo, 'library(rgl)', '', parametros(ficha, valores, '<-'), ''];
  const [a, b] = ficha.dominio.u ? ficha.dominio.u : ficha.dominio.x;
  const [c, d] = ficha.dominio.v ? ficha.dominio.v : ficha.dominio.y;
  const [n, m] = ficha.resolucion;

  if (ficha.tipo === 'parametrica') {
    lineas.push(
      'u <- seq(' + numero(a) + ', ' + numero(b) + ', length.out = ' + n + ')',
      'v <- seq(' + numero(c) + ', ' + numero(d) + ', length.out = ' + m + ')',
      'x <- outer(u, v, function(u, v) ' + traducirR(ficha.expr.x) + ')',
      'y <- outer(u, v, function(u, v) ' + traducirR(ficha.expr.y) + ')',
      'z <- outer(u, v, function(u, v) ' + traducirR(ficha.expr.z) + ')'
    );
  } else {
    lineas.push(
      'x <- seq(' + numero(a) + ', ' + numero(b) + ', length.out = ' + n + ')',
      'y <- seq(' + numero(c) + ', ' + numero(d) + ', length.out = ' + m + ')',
      'z <- outer(x, y, function(x, y) ' + traducirR(ficha.expr.z) + ')'
    );
  }

  lineas.push(
    '',
    'col <- hcl.colors(100, "viridis")[cut(z, 100)]',
    ficha.tipo === 'parametrica'
      ? 'persp3d(x, y, z, col = col, aspect = c(1, 1, 1), xlab = "u", ylab = "v", zlab = "z")'
      : 'persp3d(x, y, z, col = col, aspect = c(1, 1, 1), xlab = "x", ylab = "y", zlab = "z")'
  );
  return lineas.join('\n') + '\n';
}

export function exportarJulia(ficha, valores) {
  return julia(ficha, valores || {});
}

export function exportarR(ficha, valores) {
  return r(ficha, valores || {});
}
