import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

// El catálogo único vive en ../visor/catalogo/ (respecto de visor-src/): es el mismo directorio
// que publica GitHub Pages, así que no se duplica acá ni se copia sobre sí mismo.
const CATALOGO = fileURLToPath(new URL('../visor/catalogo/', import.meta.url));
const RAIZ_CATALOGO = resolve(CATALOGO);
// Directorio de salida del build normal: el sitio publicado en visor/.
const VISOR = fileURLToPath(new URL('../visor/', import.meta.url));

// Módulos virtuales (solo para el HTML de un archivo): los GLB del catálogo en base64 y el catálogo no comercial.
// El catálogo no comercial son punteros (solo texto): ningún archivo no comercial entra al build. En el build «solo libre» es un catálogo vacío.
function modelosEmbebidos(_soloLibre: boolean) {
  const id = 'virtual:modelos';
  return {
    name: 'modelos-embebidos',
    resolveId: (x: string) => (x === id ? '\0' + id : null),
    load: (x: string) => {
      if (x !== '\0' + id) return null;
      const m: Record<string, string> = {};
      // Solo catalogo/modelos (copias libres). Las piezas no comerciales no tienen archivos: son punteros a la fuente.
      for (const c of ['modelos']) {
        if (!existsSync(CATALOGO + c)) continue;
        for (const f of readdirSync(CATALOGO + c).filter((f) => f.endsWith('.glb'))) m[`${c}/${f}`] = readFileSync(`${CATALOGO}${c}/${f}`).toString('base64');
      }
      return 'export default ' + JSON.stringify(m) + ';';
    },
  };
}
function catalogoNoComercial(soloLibre: boolean) {
  const id = 'virtual:catalogo-nc';
  return {
    name: 'catalogo-no-comercial',
    resolveId: (x: string) => (x === id ? '\0' + id : null),
    load: (x: string) => {
      if (x !== '\0' + id) return null;
      const ruta = CATALOGO + 'catalogo-nc.json';
      const vacio = { version: 'vacio', objetos: [] };
      return 'export default ' + JSON.stringify(soloLibre || !existsSync(ruta) ? vacio : JSON.parse(readFileSync(ruta, 'utf8'))) + ';';
    },
  };
}

const MIME_CATALOGO: Record<string, string> = {
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.md': 'text/markdown',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

// Sirve /catalogo/... desde ../visor/catalogo/ en el servidor de desarrollo y en el preview.
// Protección: se trabaja sobre la URL cruda (sin normalización de segmentos «..» ni «%2e», que
// `new URL` sí aplica) y se rechazan segmentos «..», bytes nulos y cualquier ruta resuelta fuera
// de RAIZ_CATALOGO, de modo que el servidor solo expone ese directorio.
function manipuladorCatalogo(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void): void {
  const cruda = (req.url ?? '/').split('?')[0];
  if (!cruda.startsWith('/catalogo/')) { next(); return; }
  let relativo: string;
  try { relativo = decodeURIComponent(cruda.slice('/catalogo/'.length)); } catch { res.statusCode = 400; res.end(); return; }
  if (relativo === '') { res.statusCode = 404; res.end(); return; }
  if (relativo.includes('\0') || relativo.split(/[\\/]/).includes('..')) { res.statusCode = 403; res.end(); return; }
  const archivo = resolve(RAIZ_CATALOGO, relativo);
  if (archivo !== RAIZ_CATALOGO && !archivo.startsWith(RAIZ_CATALOGO + sep)) { res.statusCode = 403; res.end(); return; }
  let datos: Buffer;
  try {
    datos = readFileSync(archivo);
    if (!statSync(archivo).isFile()) throw new Error('no es un archivo regular');
  } catch { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', MIME_CATALOGO[extname(archivo).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(datos);
}

// Middleware para dev y preview: se registra antes de los middlewares internos de Vite,
// así que /catalogo/... no cae en el servidor estático ni en el fallback del HTML.
function servirCatalogo(): Plugin {
  return {
    name: 'servir-catalogo',
    configureServer(servidor) { servidor.middlewares.use(manipuladorCatalogo); },
    configurePreviewServer(servidor) { servidor.middlewares.use(manipuladorCatalogo); },
  };
}

// En el build normal la salida es ../visor, donde el catálogo ya está: no se copia sobre sí mismo.
// Si la salida se redirige a otro directorio (por ejemplo npx vite build --outDir /tmp/prueba-build-visor),
// se copia el catálogo adentro para que esa salida sea autocontenida. En los modos «unarchivo» el catálogo
// va embebido en el HTML, así que no se copia nada.
function copiarCatalogo(): Plugin {
  let config: ResolvedConfig | null = null;
  return {
    name: 'copiar-catalogo',
    configResolved(c: ResolvedConfig) { config = c; },
    closeBundle() {
      if (!config) return;
      const salida = resolve(config.build.outDir);
      if (salida === resolve(VISOR)) return;
      cpSync(CATALOGO, join(salida, 'catalogo'), { recursive: true });
    },
  };
}

// Modo normal: compila directo hacia ../visor con emptyOutDir: false (preserva visor/catalogo/ con sus
// modelos y los archivos ya publicados; el catálogo se sirve desde ahí). En desarrollo y preview el
// plugin «servir-catalogo» expone /catalogo/... desde ../visor/catalogo/.
// Modo «unarchivo»: un solo HTML con catálogo y modelos adentro (para abrir sin servidor), salida en dist-unarchivo/.
// Modo «unarchivo-libre»: lo mismo, pero solo con el catálogo libre (CC0, dominio público, CC BY, CC BY-SA), salida en dist-unarchivo-libre/.
export default defineConfig(({ mode }) => {
  const soloLibre = mode === 'unarchivo-libre';
  const unArchivo = mode === 'unarchivo' || soloLibre;
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    publicDir: false, // el catálogo no vive en public/: está en ../visor/catalogo/ y lo sirven el plugin y el build
    define: unArchivo ? { 'import.meta.env.VITE_UN_ARCHIVO': JSON.stringify('1'), 'import.meta.env.VITE_SOLO_LIBRE': JSON.stringify(soloLibre ? '1' : '0') } : {},
    plugins: unArchivo ? [modelosEmbebidos(soloLibre), catalogoNoComercial(soloLibre), viteSingleFile()] : [modelosEmbebidos(false), catalogoNoComercial(false), servirCatalogo(), copiarCatalogo()],
    build: {
      outDir: soloLibre ? 'dist-unarchivo-libre' : unArchivo ? 'dist-unarchivo' : '../visor',
      emptyOutDir: unArchivo, // el build normal nunca borra ../visor (ahí vive el catálogo y lo ya publicado)
      assetsInlineLimit: unArchivo ? 100_000_000 : 4096,
      chunkSizeWarningLimit: 30000,
    },
    server: { port: 5199, fs: { allow: ['..'] } },
    test: { include: ['src/**/*.test.ts'], environment: 'node' },
  };
});
