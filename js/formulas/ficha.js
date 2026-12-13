// Carga y validación de fichas formula3d/1 y de su catálogo.

export const TIPOS = ['explicita', 'densidad', 'parametrica'];

const DOMINIOS = {
  explicita: ['x', 'y'],
  densidad: ['x', 'y'],
  parametrica: ['u', 'v']
};

const EXPRESIONES = {
  explicita: ['z'],
  densidad: ['z'],
  parametrica: ['x', 'y', 'z']
};

function fallo(origen, mensaje) {
  return new Error(origen + ': ' + mensaje);
}

function numero(valor, donde, origen) {
  const n = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(n)) throw fallo(origen, donde + ' debe ser un número');
  return n;
}

function esObjeto(valor) {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function textoLocalizado(valor, donde, origen) {
  if (!esObjeto(valor)) throw fallo(origen, donde + ' debe ser un objeto con «es» y/o «en»');
  const claves = ['es', 'en'].filter((clave) => Object.prototype.hasOwnProperty.call(valor, clave));
  if (!claves.length) throw fallo(origen, donde + ' debe tener «es» y/o «en»');
  for (const clave of claves) {
    if (typeof valor[clave] !== 'string') throw fallo(origen, donde + '.' + clave + ' debe ser un texto');
  }
}

function listaEnlaces(valor, donde, origen) {
  if (!Array.isArray(valor)) throw fallo(origen, donde + ' debe ser una lista');
  valor.forEach((entrada, i) => {
    const etiqueta = donde + '[' + i + ']';
    if (!esObjeto(entrada)) throw fallo(origen, etiqueta + ' debe ser un objeto con texto y url');
    if (typeof entrada.texto !== 'string' || !entrada.texto.trim()) {
      throw fallo(origen, etiqueta + '.texto debe ser un texto');
    }
    if (typeof entrada.url !== 'string' || !/^https?:\/\//i.test(entrada.url.trim())) {
      throw fallo(origen, etiqueta + '.url debe empezar con https:// o http://');
    }
  });
}

/** Valida una ficha ya parseada. Devuelve la misma ficha o lanza un error explicativo. */
export function validarFicha(datos, origen = 'la ficha') {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw fallo(origen, 'se esperaba un objeto JSON');
  }
  if (datos.esquema !== 'formula3d/1') {
    throw fallo(origen, 'esquema «' + (datos.esquema || '?') + '»; se esperaba «formula3d/1»');
  }
  if (!TIPOS.includes(datos.tipo)) {
    throw fallo(origen, 'tipo «' + (datos.tipo || '?') + '» desconocido');
  }
  if (typeof datos.id !== 'string' || !datos.id.trim()) {
    throw fallo(origen, 'falta el id');
  }
  if (typeof datos.latex !== 'string' || !datos.latex.trim()) {
    throw fallo(origen, 'falta el LaTeX de la ecuación');
  }

  if (!datos.parametros || typeof datos.parametros !== 'object' || Array.isArray(datos.parametros)) {
    throw fallo(origen, 'faltan los parámetros');
  }
  for (const [nombre, parametro] of Object.entries(datos.parametros)) {
    if (!parametro || typeof parametro !== 'object' || Array.isArray(parametro)) {
      throw fallo(origen, 'el parámetro «' + nombre + '» debe ser un objeto');
    }
    const min = numero(parametro.min, 'min de «' + nombre + '»', origen);
    const max = numero(parametro.max, 'max de «' + nombre + '»', origen);
    const paso = numero(parametro.paso, 'paso de «' + nombre + '»', origen);
    const valor = numero(parametro.valor, 'valor de «' + nombre + '»', origen);
    if (min > max) {
      throw fallo(origen, 'en «' + nombre + '», min (' + min + ') no puede superar a max (' + max + ')');
    }
    if (paso <= 0) {
      throw fallo(origen, 'el paso de «' + nombre + '» debe ser mayor que 0');
    }
    if (valor < min || valor > max) {
      throw fallo(origen, 'el valor inicial de «' + nombre + '» (' + valor + ') queda fuera de [' + min + ', ' + max + ']');
    }
  }

  if (!datos.dominio || typeof datos.dominio !== 'object' || Array.isArray(datos.dominio)) {
    throw fallo(origen, 'falta el dominio');
  }
  for (const eje of DOMINIOS[datos.tipo]) {
    const rango = datos.dominio[eje];
    if (!Array.isArray(rango) || rango.length !== 2) {
      throw fallo(origen, 'el dominio «' + eje + '» debe ser [mínimo, máximo]');
    }
    const desde = numero(rango[0], 'el mínimo del dominio «' + eje + '»', origen);
    const hasta = numero(rango[1], 'el máximo del dominio «' + eje + '»', origen);
    if (desde >= hasta) {
      throw fallo(origen, 'el dominio «' + eje + '» debe crecer: [' + desde + ', ' + hasta + ']');
    }
  }

  if (!datos.expr || typeof datos.expr !== 'object' || Array.isArray(datos.expr)) {
    throw fallo(origen, 'faltan las expresiones');
  }
  for (const clave of EXPRESIONES[datos.tipo]) {
    if (typeof datos.expr[clave] !== 'string' || !datos.expr[clave].trim()) {
      throw fallo(origen, 'falta la expresión «' + clave + '»');
    }
  }

  if (!Array.isArray(datos.resolucion) || datos.resolucion.length !== 2) {
    throw fallo(origen, 'la resolución debe ser [ancho, alto]');
  }
  datos.resolucion.forEach((valor, i) => {
    if (!Number.isInteger(valor) || valor < 2) {
      throw fallo(origen, 'la resolución debe tener enteros ≥ 2 (posición ' + (i + 1) + ')');
    }
  });

  // Campos opcionales de la ficha extendida.
  if (datos.aspecto !== undefined && datos.aspecto !== 'cuadrado') {
    throw fallo(origen, '«aspecto», si está presente, debe ser «cuadrado»');
  }
  if (datos.ejes !== undefined) {
    if (!esObjeto(datos.ejes)) throw fallo(origen, '«ejes» debe ser un objeto de textos (x, y, z)');
    for (const [eje, texto] of Object.entries(datos.ejes)) {
      if (typeof texto !== 'string') throw fallo(origen, 'el eje «' + eje + '» debe ser un texto');
    }
  }
  if (datos.rotulos_ejes !== undefined) {
    if (!esObjeto(datos.rotulos_ejes)) {
      throw fallo(origen, '«rotulos_ejes» debe ser un objeto con las claves x, y y/o z');
    }
    for (const [eje, rotulo] of Object.entries(datos.rotulos_ejes)) {
      if (!['x', 'y', 'z'].includes(eje)) {
        throw fallo(origen, '«rotulos_ejes» sólo admite las claves x, y y z; sobra «' + eje + '»');
      }
      if (!esObjeto(rotulo)) {
        throw fallo(origen, 'el rótulo «' + eje + '» de «rotulos_ejes» debe ser un objeto con «nombre»');
      }
      if (typeof rotulo.nombre !== 'string' || !rotulo.nombre.trim()) {
        throw fallo(origen, 'el «nombre» del rótulo «' + eje + '» de «rotulos_ejes» debe ser un texto no vacío');
      }
      if (rotulo.unidad !== undefined && typeof rotulo.unidad !== 'string') {
        throw fallo(origen, 'la «unidad» del rótulo «' + eje + '» de «rotulos_ejes» debe ser un texto');
      }
    }
  }
  if (datos.historia !== undefined) textoLocalizado(datos.historia, '«historia»', origen);
  if (datos.propuesta_visualizacion !== undefined) {
    textoLocalizado(datos.propuesta_visualizacion, '«propuesta_visualizacion»', origen);
  }
  for (const campo of ['fuentes', 'historia_fuentes', 'enlaces']) {
    if (datos[campo] !== undefined) listaEnlaces(datos[campo], '«' + campo + '»', origen);
  }

  return datos;
}

/** Carga un catálogo formulas-catalogo/1. */
export async function cargarCatalogo(url = 'formulas/catalogo.json') {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error('No se pudo cargar ' + url + ' (HTTP ' + respuesta.status + ')');
  let datos;
  try {
    datos = await respuesta.json();
  } catch (_) {
    throw new Error(url + ': el JSON no es válido');
  }
  if (!datos || datos.esquema !== 'formulas-catalogo/1' || !Array.isArray(datos.fichas)) {
    throw new Error(url + ': se esperaba un catálogo formulas-catalogo/1 con fichas');
  }
  if (datos.disciplinas !== undefined) {
    if (!esObjeto(datos.disciplinas)) throw new Error(url + ': «disciplinas» debe ser un objeto');
    for (const [id, nombre] of Object.entries(datos.disciplinas)) {
      textoLocalizado(nombre, 'la disciplina «' + id + '»', url);
    }
  }
  datos.fichas.forEach((ficha, i) => {
    if (!ficha || typeof ficha.id !== 'string' || typeof ficha.archivo !== 'string') {
      throw new Error(url + ': la entrada ' + (i + 1) + ' necesita id y archivo');
    }
  });
  return datos;
}

/** Carga y valida una ficha formula3d/1 desde su archivo JSON. */
export async function cargarFicha(archivo) {
  const respuesta = await fetch(archivo);
  if (!respuesta.ok) throw new Error('No se pudo cargar ' + archivo + ' (HTTP ' + respuesta.status + ')');
  let datos;
  try {
    datos = await respuesta.json();
  } catch (_) {
    throw new Error(archivo + ': el JSON no es válido');
  }
  return validarFicha(datos, archivo);
}
