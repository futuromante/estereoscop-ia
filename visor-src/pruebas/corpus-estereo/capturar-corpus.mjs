#!/usr/bin/env node
// capturar-corpus.mjs — Captura el visor compilado decidendo sobre el corpus estéreo (fase A).
// Todo local, sin red: el build se sirve con un servidor HTTP estático mínimo y los pedidos a
// Commons (api.php e imagen) se interceptan con page.route respondiendo con los datos del
// manifiesto y los archivos del corpus. Cualquier otro pedido externo se aborta.
//
// Uso (desde visor-src, con node 24):
//   node pruebas/corpus-estereo/capturar-corpus.mjs --salida <dir> [--build <dir>] [--solo id1,id2] [--conjunto ajuste|prueba] [--sin-compilar]
//
// - Compila el visor con `npx vite build --outDir <dir temporal> --emptyOutDir` (nunca la salida
//   por omisión, que escribe en ../visor). Con --sin-compilar reusa el directorio de --build.
// - Abre cada caso por enlace directo `#r=commons-fotos~<título>` y deja que el visor decida:
//   acepta si algún texto dibujado en canvas contiene «se cortó automáticamente»; rechaza si
//   contiene «No parece un par estéreo»; «el anaglifo se separó» cuenta como fallo
//   (acepta_como_anaglifo); si no aparece nada en 20 s, «sin_decision».
// - Mide ms_decision, la visibilidad del rescate tras un rechazo y el IoU del corte del visor
//   frente a lo esperado (aviso de recorte si queda por debajo de UMBRAL_IOU_AVISO).
// - Captura la página completa en modo paralelo y cruzado, compone hojas de contacto con sharp
//   (6 casos por hoja, 2 columnas x 3 filas) y escribe resultados.json fuera del repo.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
// Node 24 importa .ts directamente (recorte-manual.ts solo tiene import type).
import { aGris, cortarTarjeta } from '../../src/fuentes/par-estereo.ts';
import { recorteInicial } from '../../src/recorte-manual.ts';

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

const dirScript = path.dirname(fileURLToPath(import.meta.url)); // visor-src/pruebas/corpus-estereo
const dirVisorSrc = path.resolve(dirScript, '..', '..'); // visor-src
const dirRaiz = path.resolve(dirScript, '..', '..', '..'); // raíz del repo
const dirCorpus = dirScript; // el manifiesto vive junto a este script

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

function ayuda() {
  console.log(`Uso: node pruebas/corpus-estereo/capturar-corpus.mjs --salida <dir> [opciones]

Obligatoria:
  --salida <dir>          Directorio de salida (fuera del repo).
Opcionales:
  --build <dir>           Directorio del build del visor (por omisión uno temporal de os.tmpdir()).
  --solo <ids>            Solo estos casos, separados por coma (p. ej. ce-001,ce-002).
  --conjunto <nombre>     Solo un conjunto: ajuste | prueba.
  --sin-compilar          Reusar el build del directorio dado con --build (no compila).
  --ayuda, -h             Esta ayuda.`);
  process.exit(0);
}

const args = process.argv.slice(2);
let salida = null;
let build = null;
let solo = null;
let conjunto = null;
let sinCompilar = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--salida') { salida = args[++i]; }
  else if (args[i] === '--build') { build = args[++i]; }
  else if (args[i] === '--solo') { solo = args[++i]; }
  else if (args[i] === '--conjunto') { conjunto = args[++i]; }
  else if (args[i] === '--sin-compilar') { sinCompilar = true; }
  else if (args[i] === '--ayuda' || args[i] === '-h') { ayuda(); }
  else { console.error(`ERROR: argumento desconocido «${args[i]}» (usá --ayuda).`); process.exit(2); }
}

if (!salida) { console.error('ERROR: --salida es obligatorio (un directorio fuera del repo).'); process.exit(2); }
if (conjunto && conjunto !== 'ajuste' && conjunto !== 'prueba') {
  console.error(`ERROR: --conjunto debe ser «ajuste» o «prueba» (recibí «${conjunto}»).`);
  process.exit(2);
}

const dirSalida = path.resolve(process.cwd(), salida);
if (dirSalida === dirRaiz || dirSalida.startsWith(dirRaiz + path.sep)) {
  console.error(`ERROR: la salida (${dirSalida}) está dentro del repo (${dirRaiz}); elegí un directorio de afuera.`);
  process.exit(2);
}

// El build: el que dieron, o uno temporal que este script crea y borra al final.
const buildDado = Boolean(build);
const dirBuild = buildDado ? path.resolve(process.cwd(), build) : fs.mkdtempSync(path.join(os.tmpdir(), 'visor-build-corpus-'));

if (dirBuild === dirRaiz || dirBuild.startsWith(dirRaiz + path.sep)) {
  console.error(`ERROR: el directorio de build (${dirBuild}) está dentro del repo; usá uno temporal de afuera.`);
  process.exit(2);
}

if (sinCompilar && !buildDado) {
  console.error('ERROR: --sin-compilar necesita un directorio de build con --build.');
  process.exit(2);
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const MS_ENTRE_SONDAS = 200;
const TIEMPO_DECISION_MS = 20000;

/** Normaliza un título de Commons para compararlo aunque venga con guiones bajos o espacios raros. */
function normalizarTitulo(t) {
  return String(t).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Formato «NN,3 %» del puntaje, como lo escribe el visor. */
function porcentajeLegible(p) {
  return p == null ? null : `${p.toFixed(1).replace('.', ',')} %`;
}

/** Escapa un texto para meterlo en un SVG. */
function escaparXml(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------
// Servidor HTTP estático mínimo sobre el directorio compilado
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm', '.md': 'text/markdown', '.txt': 'text/plain', '.ico': 'image/x-icon',
};

function servirEstatico(dirBase) {
  return new Promise((resolver, rechazar) => {
    const servidor = http.createServer((req, res) => {
      try {
        const cruda = (req.url ?? '/').split('?')[0].split('#')[0];
        let relativo = decodeURIComponent(cruda);
        if (relativo.endsWith('/')) relativo += 'index.html';
        const archivo = path.normalize(path.join(dirBase, relativo));
        // Nunca servir algo que quede fuera del directorio compilado.
        if (archivo !== dirBase && !archivo.startsWith(dirBase + path.sep)) {
          res.statusCode = 403; res.end(); return;
        }
        const datos = fs.readFileSync(archivo);
        res.setHeader('Content-Type', MIME[path.extname(archivo).toLowerCase()] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(datos);
      } catch {
        res.statusCode = 404; res.end('no encontrado');
      }
    });
    servidor.on('error', rechazar);
    servidor.listen(0, '127.0.0.1', () => {
      const puerto = servidor.address().port;
      resolver({ servidor, puerto, base: `http://127.0.0.1:${puerto}/` });
    });
  });
}

// ---------------------------------------------------------------------------
// Compilación del visor
// ---------------------------------------------------------------------------

function compilar(dirDestino) {
  console.log(`Compilando el visor con vite build --outDir ${dirDestino} …`);
  try {
    execFileSync('npx', ['vite', 'build', '--outDir', dirDestino, '--emptyOutDir'], {
      cwd: dirVisorSrc,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
  } catch (err) {
    if (err.stdout) console.error(err.stdout);
    if (err.stderr) console.error(err.stderr);
    throw new Error('Falló el build del visor.');
  }
  if (!fs.existsSync(path.join(dirDestino, 'index.html'))) {
    throw new Error(`El build no dejó index.html en ${dirDestino}.`);
  }
  console.log('Build listo.');
}

// ---------------------------------------------------------------------------
// Navegador (Chrome del sistema, con WebGL; si swiftshader no anda, sin esos flags)
// ---------------------------------------------------------------------------

const RUTA_CHROME = process.env.CHROME || '/usr/bin/google-chrome';

async function lanzarNavegador() {
  if (!fs.existsSync(RUTA_CHROME)) {
    throw new Error(`No se encontró Google Chrome en ${RUTA_CHROME} (usá la variable CHROME para otra ruta).`);
  }
  const variantes = [
    { nombre: 'con swiftshader', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] },
    { nombre: 'sin flags de GPU', args: [] },
  ];
  for (const variante of variantes) {
    const navegador = await chromium.launch({
      executablePath: RUTA_CHROME,
      headless: true,
      args: [...variante.args, '--no-first-run', '--disable-extensions'],
    });
    try {
      const pagina = await navegador.newPage();
      const tieneWebgl = await pagina.evaluate(() => {
        const c = document.createElement('canvas');
        return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
      });
      await pagina.close();
      if (tieneWebgl) {
        console.log(`Chrome lanzado ${variante.nombre}: ${RUTA_CHROME}`);
        return navegador;
      }
      console.error(`AVISO: ${variante.nombre} no da contexto WebGL; pruebo la otra variante.`);
    } catch (err) {
      console.error(`AVISO: falló la prueba WebGL ${variante.nombre}: ${err.message}`);
    }
    await navegador.close().catch(() => {});
  }
  throw new Error('No se pudo lanzar Chrome con WebGL (probé con y sin swiftshader).');
}

// ---------------------------------------------------------------------------
// Interceptación de red: Commons y el archivo del corpus, todo local
// ---------------------------------------------------------------------------

function crearManejadorRutas(casosPorTitulo, casosPorId, dirCorpus) {
  const ACAO = { 'Access-Control-Allow-Origin': '*' };
  return async (ruta) => {
    const url = new URL(ruta.request().url());
    const host = url.hostname;

    // La API de Commons que consulta el visor al resolver el enlace directo.
    if (host === 'commons.wikimedia.org' && url.pathname === '/w/api.php') {
      // Verificación acotada de pertenencia a deepcat:Anaglyphs (list=search): el corpus son
      // tarjetas/dorsos/postales, ninguno pertenece a deepcat:Anaglyphs.
      if (url.searchParams.get('list') === 'search') {
        await ruta.fulfill({ status: 200, contentType: 'application/json', headers: ACAO, body: JSON.stringify({ query: { search: [] } }) });
        return;
      }
      let titulos = url.searchParams.get('titles') ?? '';
      // Si vinieran varios títulos separados por «|», el primero es el que nos interesa.
      let caso = casosPorTitulo.get(normalizarTitulo(titulos));
      if (!caso && titulos.includes('|')) caso = casosPorTitulo.get(normalizarTitulo(titulos.split('|')[0]));
      if (!caso) {
        await ruta.fulfill({ status: 404, contentType: 'application/json', headers: ACAO, body: JSON.stringify({ query: { pages: {} } }) });
        return;
      }
      let tamano = 0;
      try { tamano = fs.statSync(path.join(dirCorpus, caso.archivo)).size; } catch { /* el tamaño es informativo */ }
      const cuerpo = {
        query: {
          pages: {
            '1': {
              pageid: 1,
              title: caso.titulo,
              // El visor aplica un filtro de metadatos por categorías: se simulan las reales del caso.
              categories: (caso.categorias_commons ?? []).map((c) => ({ ns: 14, title: c.startsWith('Category:') ? c : `Category:${c}` })),
              imageinfo: [{
                url: `https://corpus.local/${caso.id}.jpg`,
                descriptionurl: caso.fuente,
                size: tamano,
                mime: 'image/jpeg',
                width: caso.ancho,
                height: caso.alto,
                extmetadata: {
                  LicenseShortName: { value: caso.licencia },
                  Artist: { value: caso.autor },
                },
              }],
            },
          },
        },
      };
      await ruta.fulfill({ status: 200, contentType: 'application/json', headers: ACAO, body: JSON.stringify(cuerpo) });
      return;
    }

    // La imagen del corpus, servida como si viniera de Commons.
    if (host === 'corpus.local') {
      const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      const caso = casosPorId.get(id.replace(/\.[^.]+$/, ''));
      if (!caso) {
        await ruta.fulfill({ status: 404, contentType: 'text/plain', body: 'caso no encontrado' });
        return;
      }
      const datos = fs.readFileSync(path.join(dirCorpus, caso.archivo));
      await ruta.fulfill({ status: 200, contentType: 'image/jpeg', headers: ACAO, body: datos });
      return;
    }

    // Cualquier otro host externo: abortado (sin red).
    if (host !== '127.0.0.1' && host !== 'localhost') {
      await ruta.abort();
      return;
    }
    // Pedidos al servidor local del build: siguen su curso.
    await ruta.fallback();
  };
}

/** Init script: envuelve fillText/strokeText para guardar en window.__textos todo lo dibujado en canvas. */
const INICIO_TEXTOS = `
window.__textos = [];
(() => {
  const guardar = (original) => function (...a) {
    try { if (typeof a[0] === 'string' && window.__textos.length < 20000) window.__textos.push(a[0]); } catch {}
    return original.apply(this, a);
  };
  CanvasRenderingContext2D.prototype.fillText = guardar(CanvasRenderingContext2D.prototype.fillText);
  CanvasRenderingContext2D.prototype.strokeText = guardar(CanvasRenderingContext2D.prototype.strokeText);
})();
`;

/** Espera a que window.__visor.listo sea true. */
async function esperarVisorListo(pagina) {
  await pagina.waitForFunction(() => Boolean(window.__visor && window.__visor.listo === true), null, { timeout: 30000 });
}

/** Sondea window.__textos hasta que el visor decida (o se agote el tiempo). Devuelve también
 *  ms_decision: milisegundos desde que entró el sondeo (visor ya listo) hasta la decisión. */
async function esperarDecision(pagina) {
  const t0 = Date.now();
  for (;;) {
    const textos = await pagina.evaluate(() => window.__textos ?? []);
    const acepta = textos.find((t) => t.includes('se cortó automáticamente'));
    if (acepta) return { decision: 'acepta', texto: acepta, textos, ms_decision: Date.now() - t0 };
    const rechaza = textos.find((t) => t.includes('No parece un par estéreo'));
    if (rechaza) return { decision: 'rechaza', texto: rechaza, textos, ms_decision: Date.now() - t0 };
    // Si el corte queda bajo el umbral pero la imagen tiene colores de anaglifo, el visor la abre como anaglifo.
    const anaglifo = textos.find((t) => t.includes('el anaglifo se separó'));
    if (anaglifo) return { decision: 'acepta_como_anaglifo', texto: anaglifo, textos, ms_decision: Date.now() - t0 };
    if (Date.now() - t0 > TIEMPO_DECISION_MS) return { decision: 'sin_decision', texto: null, textos, ms_decision: Date.now() - t0 };
    await new Promise((r) => setTimeout(r, MS_ENTRE_SONDAS));
  }
}

/** ¿Quedó visible en el DOM el botón (o la barra) de rescate con texto «Recorte manual» tras un rechazo? */
async function rescateVisible(pagina) {
  try {
    return await pagina.evaluate(() => {
      for (const el of document.querySelectorAll('#rescate-recorte, .rescate-btn, button')) {
        if ((el.textContent ?? '').trim() !== 'Recorte manual') continue;
        if (el.getClientRects().length === 0) continue;
        const e = window.getComputedStyle(el);
        if (e.display !== 'none' && e.visibility !== 'hidden') return true;
      }
      return false;
    });
  } catch {
    return false;
  }
}

/** Doble requestAnimationFrame más una espera fija, para que el visor termine de dibujar. */
async function esperarFrames(pagina, ms = 300) {
  await pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await pagina.waitForTimeout(ms);
}

/** Extrae el porcentaje NN de un texto del visor («coincidencia 46,3 %»). */
function puntajeDe(texto) {
  if (!texto) return null;
  const m = /(\d+(?:[\.,]\d+)?)\s*%/.exec(texto);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

// ---------------------------------------------------------------------------
// IoU del recorte del visor frente a lo esperado (aviso de recorte)
// ---------------------------------------------------------------------------

/** Bajo este IoU medio, la celda de la hoja de contacto se marca con aviso de recorte. */
const UMBRAL_IOU_AVISO = 0.75;
const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);

/** IoU entre dos rectángulos {x,y,w,h}. 0 si falta alguno o es inválido (igual que evaluar-corpus.mjs). */
function iouRects(a, b) {
  const valido = (r) => r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;
  if (!valido(a) || !valido(b)) return 0;
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Recalcula el corte automático del visor sobre la imagen del corpus (sharp → RGBA crudo → gris,
 *  con recorteInicial como reemplazo si cortarTarjeta no encuentra tarjeta) y compara contra los
 *  recortes esperados del manifiesto. Solo aplica a positivos: si no, null. */
async function medirIou(caso) {
  if (!(caso.etiqueta === 'aceptar' && caso.recortes_esperados)) return null;
  try {
    const { data, info } = await sharp(path.join(dirCorpus, caso.archivo))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const g = aGris(data, info.width, info.height);
    const corte = cortarTarjeta(g, info.width, info.height) ?? recorteInicial(info.width, info.height, null);
    const iouIzq = iouRects(corte.izq, caso.recortes_esperados.izq ?? null);
    const iouDer = iouRects(corte.der, caso.recortes_esperados.der ?? null);
    const iouMedio = r4((iouIzq + iouDer) / 2);
    return {
      iou_izq: r4(iouIzq),
      iou_der: r4(iouDer),
      iou_medio: iouMedio,
      aviso_recorte: iouMedio < UMBRAL_IOU_AVISO,
    };
  } catch (err) {
    console.error(`AVISO: no pude medir el IoU de recorte de ${caso.id}: ${err.message}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Hojas de contacto (sharp)
// ---------------------------------------------------------------------------

const ANCHO_MINIATURA = 300;
const ALTO_MINIATURA = 200;
const ALTO_ROTULO = 36;
const MARGEN = 8;
const POR_HOJA = 6; // 2 columnas x 3 filas

/** SVG con el rótulo de una celda: id, conjunto, etiqueta esperada, decisión y puntaje del visor.
 *  Fondos: rojo (#f6d8d8) si no coincide (fallo de decisión o abierto como anaglifo), ámbar
 *  (#fff0c2) si coincide pero el recorte difiere del esperado (IoU bajo), verde (#d8efd8) si
 *  coincide sin aviso, gris (#e8e8e8) si no hay comparación. */
function svgRotulo(c) {
  const fondo = c.coincide === false ? '#f6d8d8'
    : c.coincide === true && c.aviso_recorte === true ? '#fff0c2'
    : c.coincide === true ? '#d8efd8'
    : '#e8e8e8';
  const puntaje = (porcentajeLegible(c.puntaje_visor) ?? '—') + (c.puntaje_origen === 'linea_base' ? ', de la evaluación' : '');
  const decision = c.decision_visor === 'sin_decision' ? 'sin decisión'
    : c.decision_visor === 'acepta_como_anaglifo' ? 'abre como anaglifo · FALLO'
    : c.decision_visor;
  const coincide = c.coincide === true ? '· coincide' : c.coincide === false ? '· NO coincide' : '· sin comparación';
  const aviso = c.aviso_recorte === true ? ` · ⚠ recorte (IoU ${c.iou_medio.toFixed(2).replace('.', ',')})` : '';
  const linea1 = `${c.id} · ${c.conjunto} · esperada: ${c.etiqueta}`;
  const linea2 = `visor: ${decision} (${puntaje}) ${coincide}${aviso}`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${2 * ANCHO_MINIATURA + MARGEN}" height="${ALTO_ROTULO}">
  <rect x="0" y="0" width="100%" height="100%" fill="${fondo}"/>
  <text x="6" y="14" font-family="DejaVu Sans, sans-serif" font-size="12" font-weight="bold" fill="#111">${escaparXml(linea1)}</text>
  <text x="6" y="30" font-family="DejaVu Sans, sans-serif" font-size="12" fill="#333">${escaparXml(linea2)}</text>
</svg>`);
}

/** Compone una hoja de contacto con hasta 6 casos (2 columnas x 3 filas). */
async function armarHoja(casosHoja, rutaSalida) {
  const celdaW = MARGEN + ANCHO_MINIATURA + MARGEN + ANCHO_MINIATURA + MARGEN;
  const celdaH = MARGEN + ALTO_ROTULO + MARGEN + ALTO_MINIATURA + MARGEN;
  const columnas = 2;
  const filas = Math.ceil(POR_HOJA / columnas);
  const ancho = columnas * celdaW + MARGEN;
  const alto = filas * celdaH + MARGEN;
  const capas = [];
  for (let i = 0; i < casosHoja.length; i++) {
    const c = casosHoja[i];
    const col = i % columnas;
    const fila = Math.floor(i / columnas);
    const x = MARGEN + col * celdaW;
    const y = MARGEN + fila * celdaH;
    capas.push({ input: svgRotulo(c), left: x + MARGEN, top: y + MARGEN });
    for (const [modo, dx] of [['paralelo', 0], ['cruzado', MARGEN + ANCHO_MINIATURA]]) {
      // c.capturas guarda rutas relativas al directorio de salida.
      const rutaCaptura = c.capturas?.[modo] ? path.join(dirSalida, c.capturas[modo]) : null;
      if (!rutaCaptura || !fs.existsSync(rutaCaptura)) continue;
      const { data, info } = await sharp(rutaCaptura)
        .resize({ width: ANCHO_MINIATURA, height: ALTO_MINIATURA, fit: 'inside' })
        .png()
        .toBuffer({ resolveWithObject: true });
      capas.push({
        input: data,
        left: x + MARGEN + dx + Math.round((ANCHO_MINIATURA - info.width) / 2),
        top: y + MARGEN + ALTO_ROTULO + MARGEN + Math.round((ALTO_MINIATURA - info.height) / 2),
      });
    }
  }
  await sharp({ create: { width: ancho, height: alto, channels: 3, background: { r: 250, g: 250, b: 250 } } })
    .composite(capas)
    .png()
    .toFile(rutaSalida);
}

// ---------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------

async function main() {
  const manifiesto = JSON.parse(fs.readFileSync(path.join(dirCorpus, 'manifiesto.json'), 'utf8'));

  // Filtros: --solo (ids) y --conjunto.
  const idsSolo = solo ? new Set(solo.split(',').map((s) => s.trim()).filter(Boolean)) : null;
  const casos = manifiesto.casos.filter((c) => {
    if (idsSolo && !idsSolo.has(c.id)) return false;
    if (conjunto && c.conjunto !== conjunto) return false;
    return true;
  });
  if (!casos.length) { console.error('ERROR: ningún caso pasa los filtros indicados.'); process.exit(2); }
  const faltantes = idsSolo ? [...idsSolo].filter((id) => !manifiesto.casos.some((c) => c.id === id)) : [];
  if (faltantes.length) console.error(`AVISO: ids de --solo que no están en el manifiesto: ${faltantes.join(', ')}`);

  // Línea base (evaluación offline) opcional: confianza y decisión por caso.
  let basePorId = new Map();
  const rutaBase = path.join(dirCorpus, 'linea-base.json');
  if (fs.existsSync(rutaBase)) {
    try {
      const base = JSON.parse(fs.readFileSync(rutaBase, 'utf8'));
      basePorId = new Map((base.casos ?? []).map((c) => [c.id, { confianza: c.confianza, decision: c.decision }]));
      console.log(`Línea base cargada (${basePorId.size} casos).`);
    } catch (err) {
      console.error(`AVISO: no pude leer linea-base.json (${err.message}); sigo sin ella.`);
    }
  }

  // Build y servidor estático.
  if (sinCompilar) {
    if (!fs.existsSync(path.join(dirBuild, 'index.html'))) {
      throw new Error(`--sin-compilar: el directorio de build ${dirBuild} no tiene index.html.`);
    }
    console.log(`Reusando el build en ${dirBuild}.`);
  } else {
    compilar(dirBuild);
  }
  const { servidor, base } = await servirEstatico(dirBuild);
  console.log(`Visor servido en ${base}`);

  // Salida.
  const dirCapturas = path.join(dirSalida, 'capturas');
  const dirHojas = path.join(dirSalida, 'hojas');
  fs.mkdirSync(dirCapturas, { recursive: true });
  fs.mkdirSync(dirHojas, { recursive: true });

  const navegador = await lanzarNavegador();
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  await pagina.addInitScript(INICIO_TEXTOS);

  const casosPorTitulo = new Map(casos.map((c) => [normalizarTitulo(c.titulo), c]));
  const casosPorId = new Map(casos.map((c) => [c.id, c]));
  await pagina.route('**/*', crearManejadorRutas(casosPorTitulo, casosPorId, dirCorpus));

  // Errores de página y de consola: se recolectan por caso.
  let errores = [];
  pagina.on('pageerror', (err) => { if (errores.length < 20) errores.push(`pageerror: ${err.message}`); });
  pagina.on('console', (msg) => { if (msg.type() === 'error' && errores.length < 20) errores.push(`console: ${msg.text()}`); });

  // Carga inicial sin hash: el visor queda listo antes de navegar a cada caso.
  await pagina.goto(base, { waitUntil: 'load', timeout: 30000 });
  await esperarVisorListo(pagina);
  console.log(`Visor listo. Procesando ${casos.length} casos…\n`);

  const resultados = [];
  const t0 = Date.now();

  for (let i = 0; i < casos.length; i++) {
    const caso = casos[i];
    errores = [];
    const tCaso = Date.now();

    // Cada caso arranca de cero: navegar al hash nuevo y recargar.
    const url = `${base}#r=${encodeURIComponent('commons-fotos')}~${encodeURIComponent(caso.titulo)}`;
    await pagina.goto(url, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await pagina.reload({ waitUntil: 'load', timeout: 30000 });
    try {
      await esperarVisorListo(pagina);
    } catch {
      errores.push('pageerror: el visor no llegó a estar listo (window.__visor.listo en 30 s)');
    }

    // Decisión del visor según los textos dibujados en canvas.
    let veredicto = await esperarDecision(pagina);
    // Un caso sin decisión puede deberse a una carga lenta: se reintenta una vez recargando.
    if (veredicto.decision === 'sin_decision') {
      await pagina.reload({ waitUntil: 'load', timeout: 60000 }).catch(() => {});
      await esperarVisorListo(pagina).catch(() => {});
      veredicto = await esperarDecision(pagina);
      errores.push('reintento por falta de decisión');
    }
    const textosRelevantes = veredicto.textos
      .filter((t) => t.includes('se cortó automáticamente') || t.includes('No parece un par estéreo') || t.includes('el anaglifo se separó'))
      .slice(0, 5);

    // Al rechazar: ¿quedó visible la barra de rescate con el botón «Recorte manual»?
    const rescate = veredicto.decision === 'rechaza' ? await rescateVisible(pagina) : false;

    // Aviso de recorte: IoU del corte del visor frente a lo esperado (solo positivos aceptados).
    const iou = veredicto.decision === 'acepta' && caso.etiqueta === 'aceptar' && caso.recortes_esperados
      ? await medirIou(caso)
      : null;

    // El aviso «Abriendo el enlace directo…» dura 4 s y taparía parte de la vista: se espera a que se borre.
    await pagina.waitForTimeout(4300);

    // Capturas de la página completa en ambos modos (también en los rechazados).
    const capturas = {};
    for (const modo of ['paralelo', 'cruzado']) {
      const archivo = path.join(dirCapturas, `${caso.id}-${modo}.png`);
      try {
        await pagina.evaluate((m) => window.__visor.modo(m), modo);
        await esperarFrames(pagina);
        await pagina.screenshot({ path: archivo, fullPage: true });
        capturas[modo] = path.relative(dirSalida, archivo);
      } catch (err) {
        errores.push(`captura ${modo}: ${err.message}`);
      }
    }

    const base_ = basePorId.get(caso.id) ?? null;
    const resultado = {
      id: caso.id,
      conjunto: caso.conjunto,
      etiqueta: caso.etiqueta,
      decision_visor: veredicto.decision,
      puntaje_visor: puntajeDe(veredicto.texto) ?? (base_ && base_.confianza != null ? Math.round(base_.confianza * 1000) / 10 : null),
      puntaje_origen: puntajeDe(veredicto.texto) != null ? 'visor' : (base_ && base_.confianza != null ? 'linea_base' : null),
      textos_relevantes: textosRelevantes,
      capturas,
      // Abrir un estéreo como anaglifo nunca es una coincidencia: siempre cuenta como fallo.
      coincide: veredicto.decision === 'acepta' ? caso.etiqueta === 'aceptar'
        : veredicto.decision === 'rechaza' ? caso.etiqueta === 'rechazar'
        : veredicto.decision === 'acepta_como_anaglifo' ? false
        : null,
      iou_izq: iou?.iou_izq ?? null,
      iou_der: iou?.iou_der ?? null,
      iou_medio: iou?.iou_medio ?? null,
      aviso_recorte: iou ? iou.aviso_recorte : null,
      ms_decision: veredicto.ms_decision ?? null,
      rescate_visible: rescate,
      linea_base: base_,
      errores,
    };
    resultados.push(resultado);

    const ms = ((Date.now() - tCaso) / 1000).toFixed(1);
    const puntajeTxt = porcentajeLegible(resultado.puntaje_visor) ?? '—';
    const coincidencia = resultado.coincide == null ? 's/c' : resultado.coincide ? '✓' : '✗';
    const avisoTxt = resultado.aviso_recorte === true ? ` ⚠ recorte IoU ${resultado.iou_medio.toFixed(2).replace('.', ',')}` : '';
    console.log(`[${i + 1}/${casos.length}] ${caso.id} (${caso.conjunto}) esperada=${caso.etiqueta} visor=${veredicto.decision} (${puntajeTxt}) ${coincidencia}${avisoTxt} — decisión en ${veredicto.ms_decision} ms — ${ms} s`);
  }

  await navegador.close();

  // Hojas de contacto: 6 casos por hoja, numeradas por conjunto.
  const porConjunto = new Map();
  for (const r of resultados) {
    if (!porConjunto.has(r.conjunto)) porConjunto.set(r.conjunto, []);
    porConjunto.get(r.conjunto).push(r);
  }
  let hojasGeneradas = 0;
  for (const [nombreConjunto, lista] of porConjunto) {
    for (let i = 0; i < lista.length; i += POR_HOJA) {
      const numero = String(Math.floor(i / POR_HOJA) + 1).padStart(2, '0');
      const rutaHoja = path.join(dirHojas, `hoja-${nombreConjunto}-${numero}.png`);
      try {
        await armarHoja(lista.slice(i, i + POR_HOJA), rutaHoja);
        hojasGeneradas++;
      } catch (err) {
        console.error(`AVISO: no pude componer ${path.basename(rutaHoja)}: ${err.message}`);
      }
    }
  }

  // Resumen y resultados.json.
  const aceptados = resultados.filter((r) => r.decision_visor === 'acepta').length;
  const rechazados = resultados.filter((r) => r.decision_visor === 'rechaza').length;
  const sinDecision = resultados.filter((r) => r.decision_visor === 'sin_decision').length;
  const abiertosComoAnaglifo = resultados.filter((r) => r.decision_visor === 'acepta_como_anaglifo').length;
  const coincidencias = resultados.filter((r) => r.coincide === true).length;
  const avisosRecorte = resultados.filter((r) => r.aviso_recorte === true).length;
  const rechazosConRescate = resultados.filter((r) => r.decision_visor === 'rechaza' && r.rescate_visible).length;

  const contenido = {
    generado: new Date().toISOString(),
    total: resultados.length,
    resumen: {
      casos: resultados.length,
      aceptados_por_visor: aceptados,
      rechazados_por_visor: rechazados,
      abiertos_como_anaglifo: abiertosComoAnaglifo,
      sin_decision: sinDecision,
      coincidencias_con_etiqueta: coincidencias,
      avisos_recorte: avisosRecorte,
      rechazos_con_rescate: rechazosConRescate,
      hojas_generadas: hojasGeneradas,
    },
    casos: resultados,
  };
  const rutaResultados = path.join(dirSalida, 'resultados.json');
  fs.writeFileSync(rutaResultados, JSON.stringify(contenido, null, 2) + '\n');

  const segundos = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`\nResumen: ${resultados.length} casos en ${segundos} s — visor aceptó ${aceptados}, rechazó ${rechazados}, abrió como anaglifo ${abiertosComoAnaglifo} (fallo), sin decisión ${sinDecision}.`);
  console.log(`Coincidencias con la etiqueta: ${coincidencias}/${resultados.length}. Avisos de recorte (IoU medio < ${UMBRAL_IOU_AVISO}): ${avisosRecorte}. Rescate visible tras rechazo: ${rechazosConRescate}/${rechazados}.`);
  console.log(`Hojas de contacto: ${hojasGeneradas}. Salida en ${dirSalida} (resultados.json, capturas/, hojas/).`);

  servidor.close();
}

main()
  .catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    // Borrar el directorio temporal de build solo si lo creó este script (no con --build).
    if (!buildDado) {
      fs.rmSync(dirBuild, { recursive: true, force: true });
    }
  });
