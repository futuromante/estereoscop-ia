// Controles compartidos de los ejes de referencia y montaje del grupo con la malla.

import { crearEjes } from './ejes.js';

/** Estado compartido por las pestañas «Fórmulas» y «Lugares». */
export const estadoEjes = { estado: 'pecera', mostrar: true, forma: 'pecera', nivel: 1 };

const ORDEN_ESTADOS = ['pecera', 'interior', 'ocultos'];
const CLAVES_NIVEL = ['ejes.n1', 'ejes.n2', 'ejes.n3', 'ejes.n4'];

function leerTexto(ctx, clave) {
  if (ctx && typeof ctx.t === 'function') return ctx.t(clave);
  return clave;
}

function nombreNivel(ctx, nivel) {
  const n = Math.min(4, Math.max(1, Math.round(Number(nivel) || 1)));
  return leerTexto(ctx, CLAVES_NIVEL[n - 1]);
}

/** Construye el bloque de controles; cada cambio actualiza estadoEjes y avisa. */
export function crearControlesEjes(ctx, alCambiar) {
  const avisar = typeof alCambiar === 'function' ? alCambiar : () => {};

  const caja = document.createElement('div');
  caja.className = 'ejes-controles lugares-botones';
  caja.setAttribute('role', 'group');
  caja.setAttribute('aria-label', leerTexto(ctx, 'ejes.titulo'));

  const boton = document.createElement('button');
  boton.type = 'button';

  const etiqueta = document.createElement('label');
  etiqueta.className = 'ejes-nivel';
  const texto = document.createElement('span');
  texto.textContent = leerTexto(ctx, 'ejes.densidad');
  const entrada = document.createElement('input');
  entrada.type = 'range';
  entrada.min = '1';
  entrada.max = '4';
  entrada.step = '1';
  entrada.value = String(estadoEjes.nivel);
  const salida = document.createElement('output');
  salida.textContent = nombreNivel(ctx, estadoEjes.nivel);

  function nombreEstado() {
    return leerTexto(ctx, 'ejes.estado.' + estadoEjes.estado);
  }
  function conEstado(clave) {
    return leerTexto(ctx, clave).replace('{estado}', nombreEstado());
  }
  function pintar() {
    boton.textContent = conEstado('ejes.boton');
    boton.setAttribute('aria-label', conEstado('ejes.boton.aria'));
    boton.setAttribute('aria-pressed', String(estadoEjes.estado !== 'ocultos'));
    entrada.disabled = estadoEjes.estado === 'ocultos';
  }
  pintar();

  boton.addEventListener('click', () => {
    const indice = ORDEN_ESTADOS.indexOf(estadoEjes.estado);
    estadoEjes.estado = ORDEN_ESTADOS[(indice + 1) % ORDEN_ESTADOS.length];
    estadoEjes.mostrar = estadoEjes.estado !== 'ocultos';
    if (estadoEjes.mostrar) estadoEjes.forma = estadoEjes.estado;
    pintar();
    avisar();
  });

  const sincronizar = () => {
    estadoEjes.nivel = Math.min(4, Math.max(1, Math.round(Number(entrada.value) || 1)));
    entrada.value = String(estadoEjes.nivel);
    salida.textContent = nombreNivel(ctx, estadoEjes.nivel);
    avisar();
  };
  entrada.addEventListener('input', sincronizar);
  etiqueta.append(texto, entrada, salida);

  caja.append(boton, etiqueta);
  return caja;
}

/** Grupo con la malla y, si estadoEjes.mostrar, sus ejes; copia el userData de la malla. */
export function envolverConEjes(THREE, malla, opciones = {}) {
  const grupo = new THREE.Group();
  if (!malla) return grupo;
  grupo.add(malla);
  grupo.userData = { ...(malla.userData || {}) };
  let ejes = null;
  grupo.userData.liberar = () => {
    if (ejes && ejes.userData && typeof ejes.userData.liberar === 'function') ejes.userData.liberar();
  };

  if (!estadoEjes.mostrar) return grupo;

  ejes = crearEjes(THREE, {
    caja: new THREE.Box3().setFromObject(malla),
    rango: opciones.rango || grupo.userData.rango,
    forma: estadoEjes.forma,
    nivel: estadoEjes.nivel,
    rotulos: opciones.rotulos,
    unidades: opciones.unidades,
    factor: opciones.factor,
    nota: opciones.nota,
    idioma: opciones.idioma
  });
  grupo.add(ejes);
  return grupo;
}
