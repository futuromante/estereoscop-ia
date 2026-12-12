// Pestaña «Fórmulas».

export async function montar(el, ctx) {
  const articulo = document.createElement('article');
  articulo.className = 'texto texto--margen';
  const aviso = document.createElement('p');
  aviso.textContent = ctx.t('formulas.preparacion');
  articulo.append(aviso);
  el.replaceChildren(articulo);
  return { desmontar() {} };
}
