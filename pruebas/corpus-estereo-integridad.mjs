#!/usr/bin/env node
// corpus-estereo-integridad.mjs — Chequeos de integridad del corpus estéreo (fase A). Sin red.
//
// Uso: node pruebas/corpus-estereo-integridad.mjs
//
// Estilo de las otras pruebas: imprime «OK   nombre» o «FAIL nombre: detalle» por chequeo y
// termina con código 1 si hubo algún fallo.
//
// Chequea (todo local, sin red):
// - manifiesto.json existe y es JSON válido; ids únicos con formato ce-NNN; archivos existen;
// - sha256 de cada imagen y referencia coincide con el manifiesto;
// - dimensiones declaradas = reales (leyendo la cabecera JPEG, sin dependencias);
// - etiqueta en {aceptar, rechazar}; conjunto en {ajuste, prueba}; motivo, autor, fuente (URL
//   https de commons), licencia y categorias_commons presentes;
// - licencia clasificada como 'libre' por clasificarLicencia del visor (importado tal cual, .ts);
// - positivos con recortes_esperados {izq, der} dentro de la imagen, w/h positivos y sin
//   superposición horizontal entre las dos vistas; negativos con recortes_esperados null;
// - sin títulos repetidos entre casos, ni entre casos y referencias;
// - ambos conjuntos con positivos y negativos;
// - ningún archivo del corpus supera 2 MB y el total de corpus-estereo queda por debajo de 10 MB
//   (MB = 1024 × 1024);
// - cantidad total de casos entre 180 y 220.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
// Clasificador real de licencias del visor (Node 24 importa .ts directamente).
import { clasificarLicencia } from '../visor-src/src/licencias.ts';

const dirScript = path.dirname(fileURLToPath(import.meta.url)); // pruebas/
const dirRaiz = path.resolve(dirScript, '..'); // raíz del repo
const dirCorpus = path.join(dirRaiz, 'visor-src', 'pruebas', 'corpus-estereo');
const MB = 1024 * 1024;
const MAX_ARCHIVO = 2 * MB;
const MAX_TOTAL = 10 * MB;
const CANT_MIN = 180;
const CANT_MAX = 220;

// --- infraestructura de reporte --------------------------------------------

let fallos = 0;
const ok = (nombre, detalle = '') => console.log(`OK   ${nombre}${detalle ? `: ${detalle}` : ''}`);
const fail = (nombre, detalle) => { fallos++; console.log(`FAIL ${nombre}: ${detalle}`); };

// --- utilidades -------------------------------------------------------------

/** sha256 hex de un archivo. */
function sha256(ruta) {
  return crypto.createHash('sha256').update(fs.readFileSync(ruta)).digest('hex');
}

/** Dimensiones de un JPEG leyendo la cabecera (marcadores SOF), sin dependencias. */
function dimensionesJpeg(ruta) {
  const buf = fs.readFileSync(ruta);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 < buf.length) {
    // Ante basura entre marcadores, avanzar byte a byte hasta reencontrar 0xFF.
    if (buf[i] !== 0xff) { i++; continue; }
    const marcador = buf[i + 1];
    if (marcador === 0xff) { i++; continue; } // relleno antes del marcador real
    // Marcadores sin longitud asociada.
    if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd9)) { i += 2; continue; }
    if (i + 4 > buf.length) break;
    const largo = buf.readUInt16BE(i + 2);
    // SOF0..SOF15 salvo DHT (C4), JPG (C8) y DAC (CC) traen alto y ancho.
    if (marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc) {
      if (i + 9 > buf.length) return null;
      return { alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) };
    }
    i += 2 + largo;
  }
  return null;
}

const texto = (v) => typeof v === 'string' && v.trim().length > 0;

/** Rectángulo válido y completamente dentro de la imagen. */
function rectEnImagen(r, ancho, alto) {
  return !!r
    && [r.x, r.y, r.w, r.h].every(Number.isFinite)
    && r.w > 0 && r.h > 0
    && r.x >= 0 && r.y >= 0
    && r.x + r.w <= ancho && r.y + r.h <= alto;
}

// --- chequeos ----------------------------------------------------------------

function chequearManifiesto() {
  const ruta = path.join(dirCorpus, 'manifiesto.json');
  if (!fs.existsSync(ruta)) {
    fail('manifiesto', 'no existe corpus-estereo/manifiesto.json');
    return null;
  }
  let manifiesto;
  try {
    manifiesto = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch (err) {
    fail('manifiesto', `JSON inválido: ${err.message}`);
    return null;
  }
  if (!Array.isArray(manifiesto.casos)) {
    fail('manifiesto', 'falta el array «casos»');
    return null;
  }
  ok('manifiesto', `${manifiesto.casos.length} casos, ${(manifiesto.referencias ?? []).length} referencias`);
  return manifiesto;
}

function chequearIds(casos, referencias) {
  const vistos = new Map(); // id → primera vez que apareció
  let duplicados = 0, malFormados = 0;
  for (const c of casos) {
    if (vistos.has(c.id)) { duplicados++; fail('ids', `id repetido: ${c.id}`); }
    else vistos.set(c.id, c);
    if (!/^ce-\d{3}$/.test(c.id)) { malFormados++; fail('ids', `id con formato inesperado (se espera ce-NNN): ${c.id}`); }
  }
  const idsRef = new Set();
  for (const r of referencias) {
    if (idsRef.has(r.id)) { duplicados++; fail('ids', `id de referencia repetido: ${r.id}`); }
    idsRef.add(r.id);
  }
  if (duplicados === 0 && malFormados === 0) ok('ids', `${casos.length} casos con id ce-NNN único`);
}

function chequearArchivos(items, nombreGrupo) {
  let faltantes = 0;
  for (const it of items) {
    const ruta = path.join(dirCorpus, it.archivo);
    if (!fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) {
      faltantes++;
      fail('archivos', `${nombreGrupo} ${it.id}: no existe ${it.archivo}`);
    }
  }
  if (faltantes === 0) ok('archivos', `${items.length} archivos de ${nombreGrupo} presentes`);
}

function chequearSha256(items, nombreGrupo) {
  let desviados = 0;
  for (const it of items) {
    const ruta = path.join(dirCorpus, it.archivo);
    if (!fs.existsSync(ruta)) continue; // ya lo reportó «archivos»
    const real = sha256(ruta);
    if (real !== it.sha256) {
      desviados++;
      fail('sha256', `${nombreGrupo} ${it.id}: declarado ${it.sha256}, real ${real}`);
    }
  }
  if (desviados === 0) ok('sha256', `${items.length} ${nombreGrupo} coinciden con el manifiesto`);
}

function chequearDimensiones(items, nombreGrupo) {
  let desviados = 0;
  for (const it of items) {
    const ruta = path.join(dirCorpus, it.archivo);
    if (!fs.existsSync(ruta)) continue; // ya lo reportó «archivos»
    const real = dimensionesJpeg(ruta);
    if (!real) { desviados++; fail('dimensiones', `${nombreGrupo} ${it.id}: cabecera JPEG ilegible`); continue; }
    if (real.ancho !== it.ancho || real.alto !== it.alto) {
      desviados++;
      fail('dimensiones', `${nombreGrupo} ${it.id}: declarado ${it.ancho}x${it.alto}, real ${real.ancho}x${real.alto}`);
    }
  }
  if (desviados === 0) ok('dimensiones', `${items.length} ${nombreGrupo} con las dimensiones declaradas`);
}

function chequearCampos(casos) {
  let problemas = 0;
  for (const c of casos) {
    if (c.etiqueta !== 'aceptar' && c.etiqueta !== 'rechazar') { problemas++; fail('campos', `${c.id}: etiqueta inválida «${c.etiqueta}»`); }
    if (c.conjunto !== 'ajuste' && c.conjunto !== 'prueba') { problemas++; fail('campos', `${c.id}: conjunto inválido «${c.conjunto}»`); }
    for (const campo of ['motivo', 'autor', 'licencia']) {
      if (!texto(c[campo])) { problemas++; fail('campos', `${c.id}: falta o está vacío «${campo}»`); }
    }
    if (!texto(c.fuente) || !c.fuente.startsWith('https://commons.wikimedia.org/')) {
      problemas++;
      fail('campos', `${c.id}: «fuente» debe ser una URL https de Wikimedia Commons`);
    }
    if (!Array.isArray(c.categorias_commons) || c.categorias_commons.length === 0) {
      problemas++;
      fail('campos', `${c.id}: «categorias_commons» vacía o no es una lista`);
    }
  }
  if (problemas === 0) ok('campos', `${casos.length} casos con etiqueta, conjunto, motivo, autor, fuente, licencia y categorías`);
}

function chequearLicencias(casos, referencias) {
  let problemas = 0;
  for (const c of casos) {
    if (clasificarLicencia(c.licencia) !== 'libre') { problemas++; fail('licencias', `caso ${c.id}: licencia «${c.licencia}» no clasifica como libre`); }
  }
  for (const r of referencias) {
    if (clasificarLicencia(r.licencia) !== 'libre') { problemas++; fail('licencias', `referencia ${r.id}: licencia «${r.licencia}» no clasifica como libre`); }
  }
  if (problemas === 0) ok('licencias', `${casos.length} casos y ${referencias.length} referencias con licencia libre`);
}

function chequearRecortes(casos) {
  let problemas = 0;
  for (const c of casos) {
    if (c.etiqueta === 'rechazar') {
      if (c.recortes_esperados !== null) { problemas++; fail('recortes', `${c.id}: negativo con recortes_esperados distinto de null`); }
      continue;
    }
    const re = c.recortes_esperados;
    if (!re || !re.izq || !re.der) { problemas++; fail('recortes', `${c.id}: positivo sin recortes_esperados {izq, der}`); continue; }
    for (const vista of ['izq', 'der']) {
      if (!rectEnImagen(re[vista], c.ancho, c.alto)) {
        problemas++;
        fail('recortes', `${c.id}: recorte «${vista}» (${JSON.stringify(re[vista])}) inválido o fuera de la imagen ${c.ancho}x${c.alto}`);
      }
    }
    // Sin superposición horizontal: los intervalos en x de izq y der no pueden solaparse.
    if (rectEnImagen(re.izq, c.ancho, c.alto) && rectEnImagen(re.der, c.ancho, c.alto)) {
      const solape = Math.min(re.izq.x + re.izq.w, re.der.x + re.der.w) - Math.max(re.izq.x, re.der.x);
      if (solape > 0) { problemas++; fail('recortes', `${c.id}: izq y der se superponen ${solape} px en horizontal`); }
    }
  }
  if (problemas === 0) ok('recortes', `${casos.length} casos: recortes esperados coherentes con la etiqueta`);
}

function chequearTitulos(casos, referencias) {
  const titulosCasos = new Map();
  let problemas = 0;
  for (const c of casos) {
    if (titulosCasos.has(c.titulo)) { problemas++; fail('titulos', `título repetido entre casos (${titulosCasos.get(c.titulo)} y ${c.id}): ${c.titulo}`); }
    else titulosCasos.set(c.titulo, c.id);
  }
  const titulosRefs = new Set(referencias.map((r) => r.titulo));
  for (const [titulo, id] of titulosCasos) {
    if (titulosRefs.has(titulo)) { problemas++; fail('titulos', `título repetido entre caso ${id} y referencias: ${titulo}`); }
  }
  if (problemas === 0) ok('titulos', `${titulosCasos.size} títulos de casos únicos y sin choque con referencias`);
}

function chequearConjuntos(casos) {
  let problemas = 0;
  for (const conjunto of ['ajuste', 'prueba']) {
    const delConjunto = casos.filter((c) => c.conjunto === conjunto);
    const positivos = delConjunto.filter((c) => c.etiqueta === 'aceptar').length;
    const negativos = delConjunto.filter((c) => c.etiqueta === 'rechazar').length;
    if (positivos === 0 || negativos === 0) {
      problemas++;
      fail('conjuntos', `«${conjunto}» sin ${positivos === 0 ? 'positivos' : 'negativos'} (${positivos} aceptar / ${negativos} rechazar)`);
    }
  }
  if (problemas === 0) ok('conjuntos', '«ajuste» y «prueba» tienen positivos y negativos');
}

function chequearTamanios() {
  const archivos = [];
  const recorrer = (dir) => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      const ruta = path.join(dir, entrada.name);
      if (entrada.isDirectory()) recorrer(ruta);
      else if (entrada.isFile()) archivos.push(ruta);
    }
  };
  recorrer(dirCorpus);
  let problemas = 0;
  let total = 0;
  for (const ruta of archivos) {
    const tamanio = fs.statSync(ruta).size;
    total += tamanio;
    if (tamanio > MAX_ARCHIVO) {
      problemas++;
      fail('tamanios', `${path.relative(dirRaiz, ruta)} pesa ${(tamanio / MB).toFixed(2)} MB (> 2 MB)`);
    }
  }
  if (total >= MAX_TOTAL) {
    problemas++;
    fail('tamanios', `el total de corpus-estereo pesa ${(total / MB).toFixed(2)} MB (>= 10 MB)`);
  }
  if (problemas === 0) ok('tamanios', `${archivos.length} archivos, total ${(total / MB).toFixed(2)} MB (< 10 MB), ninguno supera 2 MB`);
}

function chequearCantidad(casos) {
  if (casos.length < CANT_MIN || casos.length > CANT_MAX) {
    fail('cantidad', `${casos.length} casos fuera del rango esperado (${CANT_MIN}–${CANT_MAX})`);
  } else {
    ok('cantidad', `${casos.length} casos (rango ${CANT_MIN}–${CANT_MAX})`);
  }
}

// --- principal ----------------------------------------------------------------

function main() {
  const manifiesto = chequearManifiesto();
  if (!manifiesto) {
    process.exitCode = 1;
    return;
  }
  const casos = manifiesto.casos;
  const referencias = Array.isArray(manifiesto.referencias) ? manifiesto.referencias : [];

  chequearIds(casos, referencias);
  chequearArchivos(casos, 'casos');
  chequearArchivos(referencias, 'referencias');
  chequearSha256(casos, 'casos');
  chequearSha256(referencias, 'referencias');
  chequearDimensiones(casos, 'casos');
  chequearDimensiones(referencias, 'referencias');
  chequearCampos(casos);
  chequearLicencias(casos, referencias);
  chequearRecortes(casos);
  chequearTitulos(casos, referencias);
  chequearConjuntos(casos);
  chequearTamanios();
  chequearCantidad(casos);

  if (fallos > 0) {
    console.log(`\n${fallos} fallo(s) de integridad.`);
    process.exitCode = 1;
  } else {
    console.log('\nCorpus íntegro.');
  }
}

main();
