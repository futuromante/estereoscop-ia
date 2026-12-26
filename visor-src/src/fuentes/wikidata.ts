// wikidata.ts — descripción breve en castellano para la ficha, tomada de Wikidata (sin IA).
// Solo se acepta una entidad cuyo nombre o alias coincide exactamente con el título (sin mayúsculas ni tildes),
// y solo si la descripción está en castellano; si no, no se muestra nada.

import type { Fetch } from './adaptador';
import { normalizarFrase } from './ranking';

export interface DatoWikidata { id: string; etiqueta: string; descripcion: string; url: string }

const API = 'https://www.wikidata.org/w/api.php';

/** Variantes del título que vale la pena preguntar: entero y sin lo que va entre paréntesis o después de « - », «: » o «, ». */
export function variantesDeTitulo(titulo: string): string[] {
  const limpio = titulo.replace(/\s+/g, ' ').trim();
  const v = [limpio, limpio.replace(/\s*\([^)]*\)\s*/g, ' ').trim(), limpio.split(/\s+[-–—]\s+|:\s+|,\s+/)[0].trim()];
  return [...new Set(v.filter((x) => x.length >= 3))].slice(0, 3);
}

export async function buscarEnWikidata(fetch: Fetch, titulo: string, senal?: AbortSignal): Promise<DatoWikidata | null> {
  for (const variante of variantesDeTitulo(titulo)) {
    const params = new URLSearchParams({ action: 'wbsearchentities', search: variante, language: 'en', uselang: 'es', limit: '5', format: 'json', origin: '*' });
    let datos: { search?: Array<Record<string, any>> };
    try {
      const r = await fetch(`${API}?${params}`, { signal: senal });
      if (!r.ok) continue;
      datos = await r.json();
    } catch { continue; }
    const buscado = normalizarFrase(variante);
    for (const e of datos.search ?? []) {
      const nombres = [e.match?.text, e.label, ...(Array.isArray(e.aliases) ? e.aliases : [])].filter((x): x is string => typeof x === 'string');
      if (!nombres.some((n) => normalizarFrase(n) === buscado)) continue;
      const desc = e.display?.description;
      if (!desc || desc.language !== 'es' || typeof desc.value !== 'string' || !desc.value.trim()) continue;
      const etiqueta = e.display?.label?.language === 'es' ? String(e.display.label.value) : String(e.label ?? variante);
      return { id: String(e.id), etiqueta, descripcion: desc.value.trim(), url: `https://www.wikidata.org/wiki/${e.id}` };
    }
  }
  return null;
}
