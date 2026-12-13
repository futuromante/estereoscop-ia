// Barra de acciones comunes al pie de los visores de «Fórmulas» y «Lugares».

function leerTexto(ctx, clave) {
  if (ctx && typeof ctx.t === 'function') return ctx.t(clave);
  return clave;
}

function vistaActual(obtenerVista) {
  try {
    return typeof obtenerVista === 'function' ? obtenerVista() : null;
  } catch (_) {
    return null;
  }
}

function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre + '.png';
  enlace.style.display = 'none';
  document.body.append(enlace);
  enlace.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    enlace.remove();
  }, 2000);
}

/** Crea la barra con la ayuda de gestos y los botones de vista inicial, imagen e impresión. */
export function crearBarraVista(ctx, obtenerVista, nombreBase) {
  const barra = document.createElement('div');
  barra.className = 'vista-barra lugares-botones';
  barra.setAttribute('role', 'group');

  const ayuda = document.createElement('p');
  ayuda.className = 'vista-ayuda';
  ayuda.textContent = leerTexto(ctx, 'vista.ayuda');

  const botonInicial = document.createElement('button');
  botonInicial.type = 'button';
  botonInicial.textContent = leerTexto(ctx, 'vista.inicial');
  botonInicial.addEventListener('click', () => {
    const vista = vistaActual(obtenerVista);
    if (vista && typeof vista.reiniciarVista === 'function') vista.reiniciarVista();
  });

  const botonGuardar = document.createElement('button');
  botonGuardar.type = 'button';
  botonGuardar.textContent = leerTexto(ctx, 'vista.guardar');
  botonGuardar.addEventListener('click', async () => {
    const vista = vistaActual(obtenerVista);
    if (!vista || typeof vista.capturarPNG !== 'function') return;
    const blob = await vista.capturarPNG();
    if (blob) descargar(blob, nombreBase);
  });

  const botonImprimir = document.createElement('button');
  botonImprimir.type = 'button';
  botonImprimir.textContent = leerTexto(ctx, 'vista.imprimir');
  botonImprimir.addEventListener('click', () => window.print());

  barra.append(ayuda, botonInicial, botonGuardar, botonImprimir);
  return barra;
}
