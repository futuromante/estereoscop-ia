// sbn.ts — PDS Small Bodies Node: formas de asteroides y cometas (OBJ derivados) en sbn.psi.edu.
// El índice es el JS de la página (app.Data.js, ACAO *): se lee como texto y se extraen los datos con expresiones,
// sin evaluar código ajeno. Solo entran los OBJ servidos desde sbn.psi.edu (CORS abierto); los de otros
// servidores del PDS o de JAXA no dan CORS y quedan afuera.

import type { Adaptador, Fetch } from './adaptador';
import { initConSenal } from './adaptador';
import { ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';
import { puntaje } from './ranking';

const URL_INDICE = 'https://sbn.psi.edu/pds/shape-models/js/app.Data.js';
const BASE = 'https://sbn.psi.edu/pds/';
const PAGINA = 'https://sbn.psi.edu/pds/shape-models/';
const LICENCIA = {
  spdx: 'LicenseRef-NASA-PD',
  texto_original: 'Public domain: datos del Planetary Data System (NASA). Citar el conjunto de datos.',
  url: 'https://pds.nasa.gov/datastandards/about/',
  verificada: true,
  origen: 'política de datos del PDS',
};

export interface EntradaSbn { cuerpo: string; tipo: string | null; conjunto: string | null; enlace_conjunto: string | null; obj: string; vista_previa: string | null }

/** Extrae (cuerpo, conjunto, OBJ derivado, vista previa) del índice JS de la página de formas del SBN. */
export function leerIndiceSbn(js: string): EntradaSbn[] {
  const fichas = [...js.matchAll(/\b(name|type|link|downloadLink|path)\s*:\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => ({ k: m[1], v: m[2].replace(/\\'/g, "'") }));
  const salida: EntradaSbn[] = [];
  let cuerpo = '', tipo: string | null = null, conjunto: string | null = null, enlace: string | null = null;
  let pendiente: EntradaSbn | null = null;
  for (let i = 0; i < fichas.length; i++) {
    const { k, v } = fichas[i];
    if (k === 'name') {
      const sig = fichas[i + 1];
      if (sig?.k === 'type') { cuerpo = v; tipo = sig.v; conjunto = null; enlace = null; i++; }
      else { conjunto = v; enlace = sig?.k === 'link' ? sig.v : null; }
      pendiente = null;
    } else if (k === 'downloadLink' && /\.obj$/i.test(v)) {
      const url = /^https?:/i.test(v) ? v : BASE + v.replace(/^\/+/, '');
      if (!url.startsWith('https://sbn.psi.edu/')) continue;
      pendiente = { cuerpo, tipo, conjunto, enlace_conjunto: enlace, obj: url, vista_previa: null };
      salida.push(pendiente);
    } else if (k === 'path' && /\.(png|jpe?g)$/i.test(v)) {
      for (let j = salida.length - 1; j >= 0 && salida[j].conjunto === conjunto && salida[j].cuerpo === cuerpo; j--) {
        if (!salida[j].vista_previa) salida[j].vista_previa = /^https?:/i.test(v) ? v : BASE + v.replace(/^\/+/, '');
      }
    }
  }
  return salida;
}

export function crearAdaptadorSbn({ fetch, ahora = () => new Date() }: { fetch: Fetch; ahora?: () => Date }): Adaptador {
  let indice: Promise<EntradaSbn[]> | null = null;
  function cargar(senal?: AbortSignal): Promise<EntradaSbn[]> {
    if (!indice) {
      indice = (async () => {
        const init = initConSenal(senal);
        let resp: Response;
        try { resp = init ? await fetch(URL_INDICE, init) : await fetch(URL_INDICE); } catch { throw new Error('No se pudo consultar el índice del SBN: falló la conexión.'); }
        if (!resp.ok) throw new Error(`El índice del SBN respondió con estado ${resp.status}.`);
        return leerIndiceSbn(await resp.text());
      })().catch((e) => { indice = null; throw e; });
    }
    return indice;
  }
  const aResultado = (e: EntradaSbn): ResultadoNormalizado => ({
    esquema: ESQUEMA_RESULTADO,
    nivel: 'resuelto',
    fuente: 'pds-sbn',
    id: e.obj.slice(BASE.length),
    titulo: e.conjunto ? `${e.cuerpo} — ${e.conjunto}` : e.cuerpo,
    autor: 'NASA Planetary Data System, Small Bodies Node',
    licencia: { ...LICENCIA },
    url_origen: e.enlace_conjunto ?? PAGINA,
    url_archivo: e.obj,
    formato: 'obj',
    tamano_bytes: null,
    orientacion: null,
    miniatura: e.vista_previa,
    pedagogico: { descripcion: e.tipo ? `Modelo de forma (${e.tipo === 'comet' ? 'cometa' : e.tipo === 'asteroid' ? 'asteroide' : e.tipo}).` : null, fecha: null, institucion: 'PDS Small Bodies Node' },
    avisos: ['La NASA y el PDS no respaldan este visor ni este uso.'],
    tipo: 'modelo',
    consultado: ahora().toISOString(),
  });
  return {
    id: 'pds-sbn',
    nombre: 'PDS Small Bodies Node',
    async buscar(consulta, op = {}) {
      if (!consulta.trim()) return [];
      const todos = (await cargar(op.senal)).map(aResultado);
      const conPuntos = todos.map((r) => ({ r, p: puntaje(consulta, r.titulo, [r.pedagogico.descripcion]) })).filter((x) => x.p > 0);
      conPuntos.sort((a, b) => b.p - a.p);
      const rs = conPuntos.map((x) => x.r);
      return op.limite === undefined ? rs : rs.slice(0, op.limite);
    },
    async resolver(id, op = {}) {
      const r = (await cargar(op.senal)).map(aResultado).find((x) => x.id === id);
      if (!r) throw new Error(`No se encontró «${id}» en el índice del SBN.`);
      return r;
    },
  };
}
