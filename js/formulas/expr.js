// Expresiones math.js: se compilan una vez y se evalúan con un scope reutilizado.

import { compile } from 'mathjs';

/** Compila cada expresión del objeto { nombre: texto } una sola vez. */
export function compilarExpresiones(expr) {
  const compiladas = {};
  for (const [clave, texto] of Object.entries(expr || {})) {
    compiladas[clave] = compile(String(texto));
  }
  return compiladas;
}

/** Scope vacío para reutilizar en todos los puntos de una rejilla. */
export function crearScope() {
  return {};
}

/** Evalúa una expresión compilada contra el scope ya cargado y devuelve un número. */
export function evaluarNumero(compilada, scope) {
  const salida = compilada.evaluate(scope);
  return typeof salida === 'number' ? salida : Number(salida);
}
