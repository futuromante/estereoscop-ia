// Idioma y textos de interfaz (castellano rioplatense / inglés).

const CLAVE = 'estereoscopia-idioma';

export const IDIOMAS = ['es', 'en'];

const TEXTOS = {
  es: {
    titulo: 'estereoscopIA',
    saltar: 'Saltar al contenido',
    'nav.portal': 'Portal',
    'nav.acercamiento': 'Mi acercamiento a la estereoscopía',
    'nav.historia': 'Historia',
    'nav.visores': 'Visores y soportes',
    'nav.lugares': 'Lugares',
    'nav.formulas': 'Fórmulas',
    'nav.visor': 'Visor 3D',
    'nav.editor': 'Editor',
    'nav.como': 'Cómo se hizo',
    'nav.porque': 'Por qué',
    'nav.biblio': 'Bibliografía',
    'modo.etiqueta': 'Modo estéreo',
    'modo.mono': 'Plano',
    'modo.paralelo': 'Paralelo',
    'modo.cruzado': 'Cruzado',
    'modo.anaglifo': 'Anaglifo',
    'modo.ayuda.mono': 'Una sola imagen: lo ves como una foto cualquiera.',
    'modo.ayuda.paralelo': 'Mirá «a través» de la pantalla: el ojo izquierdo a la imagen izquierda.',
    'modo.ayuda.cruzado': 'Cruzá la vista hasta que las dos imágenes se junten en una tercera del medio.',
    'modo.ayuda.anaglifo': 'Lentes rojo-cian: rojo en el ojo izquierdo.',
    'tema.auto': '◐ auto',
    'tema.claro': '☀ claro',
    'tema.oscuro': '☾ oscuro',
    pie: 'Código MIT · Contenidos propios previos CC BY 4.0 · Textos propios nuevos CC BY-SA 4.0 · Cada objeto 3D conserva su licencia, indicada en su ficha. Iniciativa personal; no es una publicación oficial del IRI-UNLP.',
    'pie.contacto': 'Contacto: seguí al desarrollador en X o escribile por mensaje privado: ',
    'pie.declaracionIa': 'Declaración de uso de IA',
    cargando: 'Cargando…',
    error: 'Uy, no se pudo cargar esta sección.',
    'traduccion.pendiente': 'Traducción pendiente: se muestra el texto en castellano.',
    borrador: 'BORRADOR',
    'visor.titulo': 'Visor 3D',
    'visor.abrir': 'Abrir el visor',
    'visor.nota': 'Un solo archivo de ~31 MB: tarda en abrir la primera vez.',
    'visor.hecho': 'Hecho',
    'visor.falta': 'Falta',
    'visor.que': 'Qué',
    'visor.medido': 'Medido',
    'visor.esperado': 'Esperado',
    'editor.texto': 'El editor de poemas-objeto en estéreo (CONSTELACIÓN, P1.2) todavía no está listo. Cuando lo esté, se abre desde acá.',
    'editor.volver': 'Volver al portal',
    'editor.abrir': 'Abrir el editor',
    'biblio.formato': 'Formato: CSL-JSON en datos/bibliografia.json; estilo APA 7.',
    'portal.como-veo': '¿Cómo veo esto?',
    'portal.fuente': 'Fuente',
    'galeria.etiqueta': 'Las 25 familias de soportes',
    'galeria.esquema': 'esquema, no es una foto',
    'ficha.esquema': 'Esquema, no es una foto.',
    'ficha.original': 'ver la imagen original',
    'ficha.copiar-enlace': 'Copiar enlace',
    'ficha.enlace-copiado': 'Enlace copiado',
    'esquema.alt': 'Esquema de',
    'lugares.titulo3d': 'Lugares en 3D',
    'lugares.exageracion': 'Exageración vertical',
    'lugares.cargando': 'Cargando relieve…',
    'lugares.error': 'No se pudo cargar el relieve.',
    'lugares.altMin': 'Altura mínima',
    'lugares.altMax': 'Altura máxima',
    'lugares.area': 'Área',
    'lugares.celda': 'Celda',
    'lugares.cuerpo': 'Cuerpo',
    'lugares.sistema': 'Sistema',
    'lugares.relieve': 'Relieve',
    'lugares.desnivel': 'de desnivel en',
    'lugares.fuentes': 'Fuentes',
    'lugares.ficha': 'Ficha',
    'lugares.codigo': 'Código',
    'lugares.datos': 'Datos',
    'formulas.titulo': 'Fórmulas',
    'formulas.todas': '← Todas las fórmulas',
    'formulas.parametros': 'Parámetros',
    'formulas.fuente': 'Fuente',
    'formulas.ficha': 'Ficha',
    'formulas.codigo': 'Código',
    'formulas.exportarJulia': 'Exportar a Julia',
    'formulas.exportarR': 'Exportar a R',
    'formulas.copiar': 'Copiar',
    'formulas.copiado': 'Copiado',
    'formulas.listaVacia': 'Todavía no hay fórmulas publicadas.',
    'formulas.noEncontrada': 'No se encontró esa fórmula en el catálogo.',
    'formulas.error': 'No se pudo cargar la fórmula.',
    'formulas.historia': 'Historia',
    'formulas.ejes': 'Ejes',
    'formulas.propuesta': 'Propuesta de visualización',
    'formulas.fuentes': 'Fuentes',
    'formulas.historiaFuentes': 'Fuentes de esta historia',
    'formulas.seguirLeyendo': 'Para seguir leyendo',
    'formulas.sinHistoria': 'Esta ficha todavía no tiene historia.',
    'formulas.disciplina.prueba': 'Prueba',
    'ejes.titulo': 'Ejes de referencia',
    'ejes.boton': 'Ejes: {estado}',
    'ejes.boton.aria': 'Ejes de coordenadas: {estado}, cambiar',
    'ejes.estado.pecera': 'Pecera',
    'ejes.estado.interior': 'Interior',
    'ejes.estado.ocultos': 'Ocultos',
    'ejes.densidad': 'Densidad de marcas',
    'ejes.n1': '1-5-10',
    'ejes.n2': '1-2-3-4-5',
    'ejes.n3': 'de a medio',
    'ejes.n4': 'milimétrica',
    'vista.ayuda': 'Arrastrá para girar · rueda o pellizco para acercar',
    'vista.inicial': 'Vista inicial',
    'vista.guardar': 'Guardar imagen',
    'vista.imprimir': 'Imprimir'
  },
  en: {
    titulo: 'estereoscopIA',
    saltar: 'Skip to content',
    'nav.portal': 'Home',
    'nav.acercamiento': 'How I came to stereoscopy',
    'nav.historia': 'History',
    'nav.visores': 'Viewers and mounts',
    'nav.lugares': 'Places',
    'nav.formulas': 'Formulas',
    'nav.visor': '3D viewer',
    'nav.editor': 'Editor',
    'nav.como': 'How it was made',
    'nav.porque': 'Why',
    'nav.biblio': 'References',
    'modo.etiqueta': 'Stereo mode',
    'modo.mono': 'Flat',
    'modo.paralelo': 'Parallel',
    'modo.cruzado': 'Cross-eyed',
    'modo.anaglifo': 'Anaglyph',
    'modo.ayuda.mono': 'A single image: just like a regular photo.',
    'modo.ayuda.paralelo': 'Look «through» the screen: left eye to the left image.',
    'modo.ayuda.cruzado': 'Cross your eyes until the two images merge into a third one in the middle.',
    'modo.ayuda.anaglifo': 'Red-cyan glasses: red over the left eye.',
    'tema.auto': '◐ auto',
    'tema.claro': '☀ light',
    'tema.oscuro': '☾ dark',
    pie: 'MIT code · Previous own contents CC BY 4.0 · New own texts CC BY-SA 4.0 · Every 3D object keeps its own license, shown in its caption. A personal project; not an official publication of IRI-UNLP.',
    'pie.contacto': 'Contact: follow the developer on X or send a direct message: ',
    'pie.declaracionIa': 'AI use disclosure',
    cargando: 'Loading…',
    error: 'Sorry, this section could not be loaded.',
    'traduccion.pendiente': 'Translation pending: showing the Spanish text.',
    borrador: 'DRAFT',
    'visor.titulo': '3D viewer',
    'visor.abrir': 'Open the viewer',
    'visor.nota': 'A single ~31 MB file: it takes a while to open the first time.',
    'visor.hecho': 'Done',
    'visor.falta': 'Missing',
    'visor.que': 'What',
    'visor.medido': 'Measured',
    'visor.esperado': 'Expected',
    'editor.texto': 'The stereo poem-object editor (CONSTELACIÓN, P1.2) is not ready yet. When it is, it will open from here.',
    'editor.volver': 'Back to home',
    'editor.abrir': 'Open the editor',
    'biblio.formato': 'Format: CSL-JSON in datos/bibliografia.json; APA 7 style.',
    'portal.como-veo': 'How do I see this?',
    'portal.fuente': 'Source',
    'galeria.etiqueta': 'The 25 mount families',
    'galeria.esquema': 'diagram, not a photo',
    'ficha.esquema': 'Diagram, not a photo.',
    'ficha.original': 'view the original image',
    'ficha.copiar-enlace': 'Copy link',
    'ficha.enlace-copiado': 'Link copied',
    'esquema.alt': 'Diagram of',
    'lugares.titulo3d': 'Places in 3D',
    'lugares.exageracion': 'Vertical exaggeration',
    'lugares.cargando': 'Loading terrain…',
    'lugares.error': 'The terrain could not be loaded.',
    'lugares.altMin': 'Min height',
    'lugares.altMax': 'Max height',
    'lugares.area': 'Area',
    'lugares.celda': 'Cell',
    'lugares.cuerpo': 'Body',
    'lugares.sistema': 'System',
    'lugares.relieve': 'Relief',
    'lugares.desnivel': 'of drop over',
    'lugares.fuentes': 'Sources',
    'lugares.ficha': 'Sheet',
    'lugares.codigo': 'Code',
    'lugares.datos': 'Data',
    'formulas.titulo': 'Formulas',
    'formulas.todas': '← All formulas',
    'formulas.parametros': 'Parameters',
    'formulas.fuente': 'Source',
    'formulas.ficha': 'Sheet',
    'formulas.codigo': 'Code',
    'formulas.exportarJulia': 'Export to Julia',
    'formulas.exportarR': 'Export to R',
    'formulas.copiar': 'Copy',
    'formulas.copiado': 'Copied',
    'formulas.listaVacia': 'No formulas have been published yet.',
    'formulas.noEncontrada': 'That formula was not found in the catalogue.',
    'formulas.error': 'The formula could not be loaded.',
    'formulas.historia': 'History',
    'formulas.ejes': 'Axes',
    'formulas.propuesta': 'Visualization proposal',
    'formulas.fuentes': 'Sources',
    'formulas.historiaFuentes': 'Sources for this history',
    'formulas.seguirLeyendo': 'Further reading',
    'formulas.sinHistoria': 'This formula has no history yet.',
    'formulas.disciplina.prueba': 'Test',
    'ejes.titulo': 'Reference axes',
    'ejes.boton': 'Axes: {estado}',
    'ejes.boton.aria': 'Coordinate axes: {estado}, change',
    'ejes.estado.pecera': 'Box',
    'ejes.estado.interior': 'Inside',
    'ejes.estado.ocultos': 'Hidden',
    'ejes.densidad': 'Tick density',
    'ejes.n1': '1-5-10',
    'ejes.n2': '1-2-3-4-5',
    'ejes.n3': 'half steps',
    'ejes.n4': 'millimetric',
    'vista.ayuda': 'Drag to rotate · wheel or pinch to zoom',
    'vista.inicial': 'Reset view',
    'vista.guardar': 'Save image',
    'vista.imprimir': 'Print'
  }
};

export function idioma() {
  try {
    const guardado = localStorage.getItem(CLAVE);
    return IDIOMAS.includes(guardado) ? guardado : 'es';
  } catch (_) {
    return 'es';
  }
}

export function fijarIdioma(l) {
  const elegido = IDIOMAS.includes(l) ? l : 'es';
  try {
    localStorage.setItem(CLAVE, elegido);
  } catch (_) {
    // Sin almacenamiento: igual se aplica al documento.
  }
  document.documentElement.lang = elegido;
  return elegido;
}

export function t(clave) {
  const actual = idioma();
  if (Object.prototype.hasOwnProperty.call(TEXTOS[actual] || {}, clave)) return TEXTOS[actual][clave];
  if (Object.prototype.hasOwnProperty.call(TEXTOS.es, clave)) return TEXTOS.es[clave];
  return clave;
}

// Baja el texto en el idioma actual; si no está, usa el castellano y avisa.
export async function cargarTexto(nombre) {
  const actual = idioma();
  let respuesta = await fetch('contenido/' + actual + '/' + nombre + '.md');
  if (!respuesta.ok) {
    if (actual !== 'es') {
      respuesta = await fetch('contenido/es/' + nombre + '.md');
      if (!respuesta.ok) throw new Error('No se pudo cargar contenido/' + nombre + '.md');
      return { texto: await respuesta.text(), pendiente: true };
    }
    throw new Error('No se pudo cargar contenido/' + nombre + '.md');
  }
  return { texto: await respuesta.text(), pendiente: false };
}
