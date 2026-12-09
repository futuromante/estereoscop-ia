// Pantalla del editor: enlaza al editor incluido en editor/index.html (CONSTELACIÓN, P1.2).

export async function montar(el, ctx) {
  const seccion = document.createElement('section');
  seccion.className = 'aviso-obra';

  const titulo = document.createElement('h1');
  titulo.textContent = ctx.t('nav.editor');

  const boton = document.createElement('p');
  const enlaceEditor = document.createElement('a');
  enlaceEditor.className = 'boton boton--grande';
  enlaceEditor.href = 'editor/index.html';
  enlaceEditor.textContent = ctx.t('editor.abrir');
  boton.append(enlaceEditor);

  const volver = document.createElement('p');
  const enlace = document.createElement('a');
  enlace.href = '#/portal';
  enlace.textContent = ctx.t('editor.volver');
  volver.append(enlace);

  seccion.append(titulo, boton, volver);
  el.replaceChildren(seccion);
}
