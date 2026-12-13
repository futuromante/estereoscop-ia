// Controles compartidos de los ejes de referencia y montaje del grupo con la malla.

import { crearEjes } from './ejes.js';

/** Estado compartido por las pestañas «Fórmulas» y «Lugares». */
export const estadoEjes = { mostrar: true, forma: 'pecera', nivel: 1 };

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

  const botonMostrar = document.createElement('button');
  botonMostrar.type = 'button';
  botonMostrar.textContent = leerTexto(ctx, 'ejes.mostrar');
  botonMostrar.setAttribute('aria-pressed', String(estadoEjes.mostrar));
  botonMostrar.addEventListener('click', () => {
    estadoEjes.mostrar = !estadoEjes.mostrar;
    botonMostrar.setAttribute('aria-pressed', String(estadoEjes.mostrar));
    avisar();
  });

  const botonForma = document.createElement('button');
  botonForma.type = 'button';
  function nombreForma() {
    return estadoEjes.forma === 'interior'
      ? leerTexto(ctx, 'ejes.interior')
      : leerTexto(ctx, 'ejes.pecera');
  }
  function pintarForma() {
    const nombre = nombreForma();
    botonForma.textContent = nombre;
    botonForma.setAttribute('aria-pressed', String(estadoEjes.forma === 'interior'));
    botonForma.setAttribute('aria-label', leerTexto(ctx, 'ejes.forma') + ': ' + nombre);
  }
  pintarForma();
  botonForma.addEventListener('click', () => {
    estadoEjes.forma = estadoEjes.forma === 'interior' ? 'pecera' : 'interior';
    pintarForma();
    avisar();
  });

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
  const sincronizar = () => {
    estadoEjes.nivel = Math.min(4, Math.max(1, Math.round(Number(entrada.value) || 1)));
    entrada.value = String(estadoEjes.nivel);
    salida.textContent = nombreNivel(ctx, estadoEjes.nivel);
    avisar();
  };
  entrada.addEventListener('input', sincronizar);
  etiqueta.append(texto, entrada, salida);

  caja.append(botonMostrar, botonForma, etiqueta);
  return caja;
}

/** Luminancia aproximada del fondo de la página (0 a 1); 1 si no se puede leer. */
function luminanciaFondo() {
  if (typeof document === 'undefined' || !document.body) return 1;
  const fondo = getComputedStyle(document.body).backgroundColor || '';
  const partes = /rgba?\(([^)]+)\)/.exec(fondo);
  if (!partes) return 1;
  const canales = partes[1].split(/[,\s/]+/).map(Number);
  const [r, g, b] = [canales[0] || 0, canales[1] || 0, canales[2] || 0].map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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

  const oscuro = luminanciaFondo() < 0.5;
  ejes = crearEjes(THREE, {
    caja: new THREE.Box3().setFromObject(malla),
    rango: opciones.rango || grupo.userData.rango,
    forma: estadoEjes.forma,
    nivel: estadoEjes.nivel,
    rotulos: opciones.rotulos,
    unidades: opciones.unidades,
    factor: opciones.factor,
    nota: opciones.nota,
    idioma: opciones.idioma,
    color: oscuro ? 0xb9b2a3 : 0x6d665a,
    colorTexto: oscuro ? '#cfc8b8' : '#6d665a'
  });
  grupo.add(ejes);
  return grupo;
}
