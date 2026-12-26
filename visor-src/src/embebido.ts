// Solo para la versión de un archivo (HTML autocontenido): catálogo y modelos van adentro del HTML.
// El catálogo no comercial viene de un módulo virtual y es solo una lista de PUNTEROS (texto): ningún archivo no comercial entra al build.
// En el build «solo libre» es un catálogo vacío.
import cat from '../../visor/catalogo/catalogo.json';
import catNC from 'virtual:catalogo-nc';
import modelos from 'virtual:modelos';
export const catalogo = cat;
export const catalogoNC = catNC;
export function modelo(archivo: string): ArrayBuffer {
  const b64 = (modelos as Record<string, string>)[archivo];
  if (!b64) throw new Error('Modelo no embebido: ' + archivo);
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
