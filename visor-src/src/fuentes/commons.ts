// commons.ts — Wikimedia Commons: modelos 3D (STL) y fotos estéreo reales (anaglifos y tarjetas estereoscópicas).
// API de MediaWiki con origin=* (CORS abierto) y archivos en upload.wikimedia.org (ACAO *). Sin clave.
// La licencia sale de extmetadata (LicenseShortName / License / UsageTerms) de cada archivo; la compuerta decide.

import type { Adaptador, Fetch } from './adaptador';
import { formatoDeRuta, leerJson } from './adaptador';
import { ESQUEMA_RESULTADO, type ResultadoNormalizado } from './resultado';

const API = 'https://commons.wikimedia.org/w/api.php';
const AVISO = 'Wikimedia Commons no respalda este visor ni este uso.';
type Obj = Record<string, any>;

/** Texto plano de un campo de extmetadata (viene con HTML). */
function texto(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const nombres: Record<string, string> = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  const t = x.replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => nombres[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ').trim();
  return t || null;
}

/** «cc-by-sa-4.0» → «CC-BY-SA-4.0»; «cc0» → «CC0-1.0»; «pd» → null (lo resuelve el texto «Public domain»). */
export function spdxDeCommons(codigo: string | null): string | null {
  if (!codigo) return null;
  const c = codigo.trim().toLowerCase();
  if (c === 'cc0') return 'CC0-1.0';
  const m = /^cc-(by(?:-nc)?(?:-sa|-nd)?)-(\d\.\d)$/.exec(c);
  if (m) return `CC-${m[1].toUpperCase()}-${m[2]}`;
  return null;
}

function tituloLegible(t: string): string {
  return t.replace(/^File:/, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
}

export interface OpcionesCommons {
  fetch: Fetch;
  ahora?: () => Date;
}

function resultadoDe(pagina: Obj, ahora: () => Date, tipo: 'modelo' | 'foto_estereo', forma?: 'anaglifo_rojo_cian' | 'tarjeta'): ResultadoNormalizado | null {
  const ii = Array.isArray(pagina?.imageinfo) ? pagina.imageinfo[0] : null;
  if (!ii || typeof ii.url !== 'string' || typeof pagina.title !== 'string') return null;
  const em: Obj = ii.extmetadata ?? {};
  const corto = texto(em.LicenseShortName?.value);
  const codigo = texto(em.License?.value);
  const uso = texto(em.UsageTerms?.value);
  const url = ii.url.split('?')[0];
  const formato = tipo === 'modelo' ? formatoDeRuta(url) : null;
  if (tipo === 'modelo' && !formato) return null;
  const autor = texto(em.Artist?.value);
  return {
    esquema: ESQUEMA_RESULTADO,
    nivel: 'resuelto',
    fuente: tipo === 'modelo' ? 'commons-3d' : 'commons-fotos',
    id: pagina.title,
    titulo: tituloLegible(pagina.title),
    autor: autor && !/^unknown author/i.test(autor) ? autor.slice(0, 200) : null,
    licencia: {
      spdx: spdxDeCommons(codigo),
      texto_original: [corto, uso].filter(Boolean).join(' · ') || 'sin licencia declarada',
      url: texto(em.LicenseUrl?.value),
      verificada: true,
      origen: 'extmetadata de Wikimedia Commons',
    },
    url_origen: typeof ii.descriptionurl === 'string' ? ii.descriptionurl : `https://commons.wikimedia.org/wiki/${encodeURIComponent(pagina.title)}`,
    url_archivo: url,
    formato,
    tamano_bytes: typeof ii.size === 'number' ? ii.size : null,
    orientacion: tipo === 'modelo' ? 'z_arriba' : null,
    miniatura: typeof ii.thumburl === 'string' ? ii.thumburl : null,
    pedagogico: {
      descripcion: texto(em.ImageDescription?.value)?.slice(0, 600) ?? null,
      fecha: texto(em.DateTimeOriginal?.value)?.slice(0, 40) ?? null,
      institucion: texto(em.Credit?.value)?.slice(0, 160) ?? null,
    },
    avisos: [AVISO],
    consultado: ahora().toISOString(),
    ...(tipo === 'foto_estereo' ? { tipo, foto: { forma: forma ?? 'tarjeta' } } : { tipo }),
  };
}

async function buscarEnCommons(fetch: Fetch, filtro: string, consulta: string, limite: number, senal?: AbortSignal): Promise<Obj[]> {
  const q = `${consulta.trim()} ${filtro}`.trim();
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: String(limite), gsrsearch: q,
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '320',
    iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|UsageTerms|Artist|ImageDescription|DateTimeOriginal|Credit',
  });
  const datos = await leerJson<Obj>(fetch, `${API}?${params}`, { senal });
  const paginas = Object.values(datos?.query?.pages ?? {}) as Obj[];
  return paginas.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

function adaptador(id: string, nombre: string, op: OpcionesCommons, buscar: (consulta: string, limite: number, senal?: AbortSignal) => Promise<ResultadoNormalizado[]>): Adaptador {
  const vistos = new Map<string, ResultadoNormalizado>();
  return {
    id, nombre,
    async buscar(consulta, o = {}) {
      if (!consulta.trim()) return [];
      const rs = await buscar(consulta, Math.min(o.limite ?? 12, 30), o.senal);
      for (const r of rs) { vistos.delete(r.id); vistos.set(r.id, r); }
      while (vistos.size > 200) vistos.delete(vistos.keys().next().value as string);
      return rs;
    },
    async resolver(idRes, o = {}) {
      const previo = vistos.get(idRes);
      if (previo) return previo;
      // Enlace directo sin búsqueda previa: se pide el archivo por título.
      const params = new URLSearchParams({
        action: 'query', format: 'json', origin: '*', titles: idRes, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '320',
        iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|UsageTerms|Artist|ImageDescription|DateTimeOriginal|Credit',
      });
      const datos = await leerJson<Obj>(op.fetch, `${API}?${params}`, { senal: o.senal });
      const pagina = Object.values(datos?.query?.pages ?? {})[0] as Obj | undefined;
      const r = pagina ? resultadoDe(pagina, op.ahora ?? (() => new Date()), id === 'commons-3d' ? 'modelo' : 'foto_estereo', /anaglyph|anaglifo|3d /i.test(idRes) ? 'anaglifo_rojo_cian' : 'tarjeta') : null;
      if (!r) throw new Error(`No se encontró «${idRes}» en Wikimedia Commons.`);
      return r;
    },
  };
}

/** Modelos 3D de Commons (STL; filetype:3d). */
export function crearAdaptadorCommons3D(op: OpcionesCommons): Adaptador {
  const ahora = op.ahora ?? (() => new Date());
  return adaptador('commons-3d', 'Wikimedia Commons 3D', op, async (consulta, limite, senal) =>
    (await buscarEnCommons(op.fetch, 'filetype:3d', consulta, limite, senal))
      .map((p) => resultadoDe(p, ahora, 'modelo'))
      .filter((r): r is ResultadoNormalizado => r !== null));
}

/** Fotos estéreo reales de Commons: anaglifos (rojo/cian) y tarjetas estereoscópicas (dos fotos en una imagen). */
export function crearAdaptadorCommonsFotos(op: OpcionesCommons): Adaptador {
  const ahora = op.ahora ?? (() => new Date());
  return adaptador('commons-fotos', 'Fotos estéreo (Commons)', op, async (consulta, limite, senal) => {
    const mitad = Math.max(1, Math.ceil(limite / 2));
    const [anaglifos, tarjetas] = await Promise.all([
      buscarEnCommons(op.fetch, 'filetype:bitmap deepcat:Anaglyphs', consulta, mitad, senal),
      buscarEnCommons(op.fetch, 'filetype:bitmap deepcat:Stereo_cards', consulta, mitad, senal),
    ]);
    const salida: ResultadoNormalizado[] = [];
    for (let i = 0; i < Math.max(anaglifos.length, tarjetas.length); i++) {
      const a = anaglifos[i] ? resultadoDe(anaglifos[i], ahora, 'foto_estereo', 'anaglifo_rojo_cian') : null;
      const t = tarjetas[i] ? resultadoDe(tarjetas[i], ahora, 'foto_estereo', 'tarjeta') : null;
      if (a) salida.push(a); if (t) salida.push(t);
    }
    return salida;
  });
}
