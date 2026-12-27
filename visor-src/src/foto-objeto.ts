// foto-objeto.ts — reconstrucción de la pieza al recortar o restaurar una foto estéreo,
// conservando datos que no dependen del recorte (como la descripción de Wikidata).
import type { Objeto } from './catalogo';
import type { Veredicto } from './fuentes/compuerta';
import { resultadoAObjeto, type ExtraExterno } from './fuentes/externo';
import type { ResultadoNormalizado } from './fuentes/resultado';

/** Reconstruye un objeto de foto con el nuevo recorte, conservando la respuesta de Wikidata ya obtenida. */
export function reconstruirObjetoFoto(
  anterior: Objeto,
  r: ResultadoNormalizado,
  veredicto: Veredicto,
  tamano: [number, number, number],
  foto: NonNullable<ExtraExterno['foto']>,
): Objeto {
  const nuevo = resultadoAObjeto(r, veredicto, tamano, { foto });
  if (anterior.externo?.wikidata) nuevo.externo.wikidata = anterior.externo.wikidata;
  return nuevo;
}

/** Indica si una respuesta pendiente de Wikidata corresponde al objeto o la foto que sigue abierta. */
export function correspondeWikidata(
  destino: { obj: Objeto; foto: object | null },
  actual: { obj: Objeto; foto: object | null },
): boolean {
  if (destino.foto !== null) return actual.foto === destino.foto;
  return actual.obj === destino.obj;
}
