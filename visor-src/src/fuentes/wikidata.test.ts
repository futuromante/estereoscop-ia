import { describe, expect, it } from 'vitest';
import { buscarEnWikidata, variantesDeTitulo } from './wikidata';

const respuesta = (search: unknown[]) => (async () => new Response(JSON.stringify({ search }), { status: 200 })) as unknown as typeof fetch;

describe('wikidata', () => {
  it('arma variantes del título', () => {
    expect(variantesDeTitulo('Bell X-1 (Glamorous Glennis)')).toEqual(['Bell X-1 (Glamorous Glennis)', 'Bell X-1']);
    expect(variantesDeTitulo('Bennu - OSIRIS-REx')).toEqual(['Bennu - OSIRIS-REx', 'Bennu']);
  });
  it('acepta solo coincidencia exacta con descripción en castellano', async () => {
    const e = { id: 'Q223365', label: 'X-1', aliases: ['Bell X-1'], match: { text: 'Bell X-1' },
      display: { label: { value: 'X-1', language: 'es' }, description: { value: 'avión que alcanzó por primera vez la barrera del sonido', language: 'es' } } };
    expect(await buscarEnWikidata(respuesta([e]), 'Bell X-1')).toEqual({ id: 'Q223365', etiqueta: 'X-1', descripcion: 'avión que alcanzó por primera vez la barrera del sonido', url: 'https://www.wikidata.org/wiki/Q223365' });
    expect(await buscarEnWikidata(respuesta([{ ...e, match: { text: 'Bell X-14' }, aliases: [], label: 'Bell X-14' }]), 'Bell X-1')).toBeNull();
    expect(await buscarEnWikidata(respuesta([{ ...e, display: { description: { value: 'airplane', language: 'en' } } }]), 'Bell X-1')).toBeNull();
  });
});
