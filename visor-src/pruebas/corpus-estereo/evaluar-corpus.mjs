#!/usr/bin/env node
// evaluar-corpus.mjs — Evalúa el corte automático de tarjetas estereoscópicas (cortarTarjeta,
// umbral 0,35) contra el corpus anotado en corpus-estereo/ (línea de base) y, además, la decisión
// nueva de la fase B: filtro de metadatos + validación local + decisión combinada. Todo local, sin red.
//
// Uso (desde visor-src):
//   node pruebas/corpus-estereo/evaluar-corpus.mjs [--salida archivo.json] [--detalle]
//
// - Importa cortarTarjeta, aGris y la compuerta de validación local REALES del visor (ruta
//   relativa a este script, no al cwd). Los .ts del visor importan vecinos sin extensión
//   ('./filtro-metadatos'): un hook liviano con module.registerHooks reintenta con '.ts' y el
//   import dinámico (después de registrar el hook) deja a Node 24 ejecutar todo sin bundler.
// - Decodifica cada imagen con sharp a RGBA crudo (ensureAlpha + raw), sin reescalar, una sola
//   vez: la línea de base y la decisión nueva usan la misma imagen ya decodificada a gris.
// - Línea de base: acepta si confianza >= umbral (0,35, tomado del manifiesto).
// - Decisión nueva por caso: evaluarFiltroMetadatos(categorias del manifiesto + dimensiones),
//   validarParLocal(gris) y decidirTarjetaEstereo(gris, metadatos).
// - Por conjunto («ajuste», «prueba») y total: VP/FP/FN/VN (positivo = aceptar), precisión,
//   recall, exactitud y F1; en la decisión nueva también cuántos dorsos quedaron aceptados.
// - IoU entre el recorte predicho y el esperado (izq y der) para cada positivo: IoU medio sobre
//   todos los positivos del conjunto, IoU medio solo sobre los aceptados, y cuántos positivos
//   tienen IoU medio >= 0,5 y >= 0,75. Si no hay corte predicho válido, IoU 0.
// - Referencias: resolución usada, confianza (4 decimales), puntaje del diagnóstico y diferencia,
//   más el veredicto de la validación local (aceptar, inliers, celdas, separación). La que excede
//   los 2400 px de ancho (met-dp700228) también se evalúa reescalada como hace el visor: sharp
//   resize a ancho máximo 2400 con kernel lanczos3.
// - Imprime un resumen legible y, con --salida, escribe un JSON con todo. Sin --salida no
//   escribe nada en el repo.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import sharp from 'sharp';
// Funciones reales del visor (Node 24 importa .ts directamente, sin compilar).
import { aGris, cortarTarjeta } from '../../src/fuentes/par-estereo.ts';

// ---------------------------------------------------------------------------
// Hook de resolución de .ts sin extensión (antes de importar validacion-local)
// ---------------------------------------------------------------------------

// validacion-local.ts importa a su vez './filtro-metadatos', sin extensión, y la resolución por
// omisión de Node no agrega '.ts'. Este hook liviano reintenta con '.ts' cuando falla un import
// relativo sin extensión desde un módulo .ts; el resto de las resoluciones quedan como eran.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      const relativoSinExtension = (specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier);
      if (relativoSinExtension && (context.parentURL ?? '').endsWith('.ts')) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

// Después de registrar el hook: filtro de metadatos, validación local y decisión combinada
// del visor. El import es dinámico para que el hook ya esté activo cuando se resuelvan
// los imports internos de validacion-local.ts.
const { evaluarFiltroMetadatos } = await import('../../src/fuentes/filtro-metadatos.ts');
const { validarParLocal, decidirTarjetaEstereo, UMBRAL_INLIERS_LOCAL } =
  await import('../../src/fuentes/validacion-local.ts');

// ---------------------------------------------------------------------------
// Rutas y argumentos
// ---------------------------------------------------------------------------

const dirScript = path.dirname(fileURLToPath(import.meta.url)); // visor-src/pruebas/corpus-estereo
const dirRaiz = path.resolve(dirScript, '..', '..', '..'); // raíz del repo
const dirCorpus = dirScript; // el manifiesto vive junto a este script

const args = process.argv.slice(2);
let salida = null;
let detalle = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--salida') {
    salida = args[i + 1];
    if (!salida) {
      console.error('ERROR: --salida necesita un archivo.json como valor.');
      process.exit(2);
    }
    i++;
  } else if (args[i] === '--detalle') {
    detalle = true;
  } else if (args[i] === '--ayuda' || args[i] === '-h') {
    console.log('Uso: node pruebas/corpus-estereo/evaluar-corpus.mjs [--salida archivo.json] [--detalle]');
    process.exit(0);
  }
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);
const num = (v, dec = 4) => (v == null ? '—' : v.toFixed(dec));
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)} %`);

/** Decodifica una imagen a gris (Float32Array) + dimensiones, con sharp, sin reescalar. */
async function imagenAGris(ruta) {
  const { data, info } = await sharp(ruta).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { g: aGris(data, info.width, info.height), w: info.width, h: info.height };
}

/** Igual que imagenAGris pero reescalando a un ancho máximo, como hace el visor. */
async function imagenAGrisReescalada(ruta, anchoMaximo) {
  const { data, info } = await sharp(ruta)
    .resize({ width: anchoMaximo, kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { g: aGris(data, info.width, info.height), w: info.width, h: info.height };
}

/** IoU entre dos rectángulos {x,y,w,h}. 0 si falta alguno o es inválido. */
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

/** Categorías del corpus que son dorsos (de tarjeta o de estuche): alimenta dorsos_aceptados. */
const CATEGORIAS_DORSO = new Set(['dorso', 'dorso_estuche']);

/** Matriz de confusión y métricas de una lista de casos ya evaluados. Positivo = aceptar.
 *  `elegir` indica de qué caso tomar la decisión (por omisión, la de la línea de base); con
 *  `conDorsos` agrega cuántos dorsos del conjunto quedaron aceptados. */
function metricas(casos, elegir = (c) => c.decision, conDorsos = false) {
  let VP = 0, FP = 0, FN = 0, VN = 0;
  for (const c of casos) {
    const acepta = elegir(c) === 'aceptar';
    const esperado = c.etiqueta === 'aceptar';
    if (esperado && acepta) VP++;
    else if (!esperado && acepta) FP++;
    else if (esperado && !acepta) FN++;
    else VN++;
  }
  const total = casos.length;
  const precision = VP + FP > 0 ? VP / (VP + FP) : null;
  const recall = VP + FN > 0 ? VP / (VP + FN) : null;
  const exactitud = total > 0 ? (VP + VN) / total : null;
  const f1 = precision != null && recall != null && precision + recall > 0
    ? (2 * precision * recall) / (precision + recall)
    : null;
  const r = { VP, FP, FN, VN, total, precision, recall, exactitud, f1 };
  if (conDorsos) r.dorsos_aceptados = casos.filter((c) => CATEGORIAS_DORSO.has(c.categoria) && elegir(c) === 'aceptar').length;
  return r;
}

/** Resumen compacto de una decisión de la fase B, para el JSON por caso. */
function decisionCaso(res) {
  if (!res) return { decision: 'rechazar', motivo: 'sin_evaluacion' };
  const r = { decision: res.aceptar ? 'aceptar' : 'rechazar', motivo: res.motivo ?? null };
  if (typeof res.inliers === 'number') r.inliers = res.inliers;
  if (typeof res.celdas === 'number') r.celdas = res.celdas;
  if (res.separacion !== undefined) r.separacion = r4(res.separacion);
  return r;
}

/** Veredicto de la validación local de una referencia, para el JSON: aceptar, inliers, celdas, separación. */
function validacionReferencia(v) {
  return { aceptar: v.aceptar, inliers: v.inliers, celdas: v.celdas, separacion: r4(v.separacion) };
}

/** Veredicto de la validación local de una referencia, para la salida legible. */
function veredictoValidacion(v) {
  if (!v) return 'sin dato';
  return `${v.aceptar ? 'acepta' : 'rechaza'} (inliers ${v.inliers}, celdas ${v.celdas}, separación ${num(v.separacion)})`;
}

/** Agregados de IoU para los positivos de un conjunto. */
function resumenIou(casos) {
  const positivos = casos.filter((c) => c.etiqueta === 'aceptar');
  const aceptados = positivos.filter((c) => c.decision === 'aceptar');
  const promedio = (lista) => (lista.length
    ? lista.reduce((s, c) => s + c.iou_medio, 0) / lista.length
    : null);
  const r = {
    positivos: positivos.length,
    iou_medio_todos: promedio(positivos),
    iou_medio_aceptados: promedio(aceptados),
    con_iou_medio_ge_05: positivos.filter((c) => c.iou_medio >= 0.5).length,
    con_iou_medio_ge_075: positivos.filter((c) => c.iou_medio >= 0.75).length,
  };
  return r;
}

// ---------------------------------------------------------------------------
// Evaluación de casos
// ---------------------------------------------------------------------------

async function evaluarCaso(caso, umbral) {
  const ruta = path.join(dirCorpus, caso.archivo);
  let img = null, corte = null;
  try {
    img = await imagenAGris(ruta);
    corte = cortarTarjeta(img.g, img.w, img.h);
  } catch (err) {
    console.error(`AVISO: no se pudo procesar ${caso.id} (${caso.archivo}): ${err.message}`);
  }
  const confianza = corte ? corte.confianza : null;
  const decision = confianza != null && confianza >= umbral ? 'aceptar' : 'rechazar';

  // IoU solo tiene sentido para los positivos (los negativos no traen recortes esperados).
  let iouIzq = null, iouDer = null, iouMedio = null;
  if (caso.etiqueta === 'aceptar' && caso.recortes_esperados) {
    iouIzq = iouRects(corte?.izq ?? null, caso.recortes_esperados.izq ?? null);
    iouDer = iouRects(corte?.der ?? null, caso.recortes_esperados.der ?? null);
    iouMedio = (iouIzq + iouDer) / 2;
  }

  // Fase B, sobre la misma imagen ya decodificada a gris (sin decodificar dos veces):
  // filtro de metadatos, validación local y decisión combinada.
  const meta = img ? { categorias: caso.categorias_commons ?? [], ancho: img.w, alto: img.h } : null;
  let filtro = null, validacion = null, combinado = null;
  if (img && meta) {
    try {
      filtro = evaluarFiltroMetadatos(meta);
      validacion = validarParLocal(img.g, img.w, img.h);
      combinado = decidirTarjetaEstereo(img.g, img.w, img.h, meta);
    } catch (err) {
      console.error(`AVISO: la decisión nueva falló para ${caso.id}: ${err.message}`);
    }
  }

  return {
    id: caso.id,
    conjunto: caso.conjunto,
    etiqueta: caso.etiqueta,
    categoria: caso.categoria,
    confianza: r4(confianza),
    decision,
    iou_izq: iouIzq == null ? null : r4(iouIzq),
    iou_der: iouDer == null ? null : r4(iouDer),
    iou_medio: iouMedio == null ? null : r4(iouMedio),
    recortes_predichos: corte ? { izq: corte.izq, der: corte.der } : null,
    filtro_metadatos: decisionCaso(filtro),
    validacion_local: decisionCaso(validacion),
    combinado: decisionCaso(combinado),
  };
}

// ---------------------------------------------------------------------------
// Referencias
// ---------------------------------------------------------------------------

async function evaluarReferencia(ref) {
  const ruta = path.join(dirCorpus, ref.archivo);
  const img = await imagenAGris(ruta);
  const corte = cortarTarjeta(img.g, img.w, img.h);
  const fila = {
    id: ref.id,
    archivo: ref.archivo,
    resolucion: `${img.w}x${img.h}`,
    confianza: r4(corte.confianza),
    puntaje_diagnostico: ref.puntaje_diagnostico,
    // Diferencia con signo: positiva si el corte actual puntúa más alto que el diagnóstico.
    diferencia: ref.puntaje_diagnostico == null ? null : r4(corte.confianza - ref.puntaje_diagnostico),
    // Fase B: veredicto de la validación local sobre la misma imagen.
    validacion_local: validacionReferencia(validarParLocal(img.g, img.w, img.h)),
    // Si la imagen supera el ancho que usa el visor, también la confianza reescalada (lanczos3).
    reescalada: null,
  };
  if (ref.ancho > 2400) {
    const esc = await imagenAGrisReescalada(ruta, 2400);
    const corteEsc = cortarTarjeta(esc.g, esc.w, esc.h);
    fila.reescalada = {
      resolucion: `${esc.w}x${esc.h}`,
      confianza: r4(corteEsc.confianza),
      validacion_local: validacionReferencia(validarParLocal(esc.g, esc.w, esc.h)),
    };
  }
  return fila;
}

// ---------------------------------------------------------------------------
// Salida legible
// ---------------------------------------------------------------------------

function lineaMetricas(nombre, m) {
  return `${nombre.padEnd(8)} VP ${String(m.VP).padStart(3)}  FP ${String(m.FP).padStart(3)}  FN ${String(m.FN).padStart(3)}  VN ${String(m.VN).padStart(3)}  |  precisión ${pct(m.precision)}  recall ${pct(m.recall)}  exactitud ${pct(m.exactitud)}  F1 ${num(m.f1, 3)}`;
}

function lineaIou(nombre, r) {
  const cnt = `IoU ≥ 0,5: ${r.con_iou_medio_ge_05}/${r.positivos}  ≥ 0,75: ${r.con_iou_medio_ge_075}/${r.positivos}`;
  return `${nombre.padEnd(8)} positivos ${String(r.positivos).padStart(3)}  IoU medio todos ${num(r.iou_medio_todos)}  solo aceptados ${num(r.iou_medio_aceptados)}  |  ${cnt}`;
}

/** Igual que lineaMetricas, agregando cuántos dorsos quedaron aceptados (decisión nueva). */
function lineaMetricasNueva(nombre, m) {
  return `${lineaMetricas(nombre, m)}  |  dorsos aceptados ${m.dorsos_aceptados}`;
}

function imprimirResumen(umbral, casos, resumen, nuevaDecision, referencias) {
  console.log(`Corpus estéreo (fase A) — ${casos.length} casos + ${referencias.length} referencias — umbral ${umbral}`);
  console.log('');
  console.log('Matriz de confusión (positivo = aceptar):');
  console.log('  ' + lineaMetricas('ajuste', resumen.ajuste.metricas));
  console.log('  ' + lineaMetricas('prueba', resumen.prueba.metricas));
  console.log('  ' + lineaMetricas('total', resumen.total.metricas));
  console.log('');
  console.log('IoU de recortes (positivos):');
  console.log('  ' + lineaIou('ajuste', resumen.ajuste.iou));
  console.log('  ' + lineaIou('prueba', resumen.prueba.iou));
  console.log('  ' + lineaIou('total', resumen.total.iou));
  console.log('');
  console.log(`Nueva decisión (umbral de inliers ${nuevaDecision.umbral_inliers}):`);
  for (const [titulo, clave] of [
    ['Filtro de metadatos', 'filtro_metadatos'],
    ['Validación local', 'validacion_local'],
    ['Combinado (filtro + validación)', 'combinado'],
  ]) {
    console.log(`  ${titulo}:`);
    console.log('    ' + lineaMetricasNueva('ajuste', nuevaDecision[clave].ajuste));
    console.log('    ' + lineaMetricasNueva('prueba', nuevaDecision[clave].prueba));
    console.log('    ' + lineaMetricasNueva('total', nuevaDecision[clave].total));
  }
  console.log('');
  console.log('Referencias:');
  for (const r of referencias) {
    const diag = r.puntaje_diagnostico == null ? '(sin dato)' : num(r.puntaje_diagnostico);
    const dif = r.diferencia == null ? '—' : `${r.diferencia >= 0 ? '+' : ''}${r.diferencia.toFixed(4)}`;
    console.log(`  ${r.id.padEnd(14)} ${r.resolucion.padEnd(10)} confianza ${num(r.confianza)}  diagnóstico ${diag}  diferencia ${dif}`);
    console.log(`    validación local: ${veredictoValidacion(r.validacion_local)}`);
    if (r.reescalada) {
      console.log(`    reescalada a ${r.reescalada.resolucion} (ancho máx. 2400, lanczos3): confianza ${num(r.reescalada.confianza)}`);
      console.log(`    validación local reescalada: ${veredictoValidacion(r.reescalada.validacion_local)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------

async function main() {
  const manifiesto = JSON.parse(fs.readFileSync(path.join(dirCorpus, 'manifiesto.json'), 'utf8'));
  const umbral = manifiesto.umbral ?? 0.35;

  const casos = [];
  for (const caso of manifiesto.casos) casos.push(await evaluarCaso(caso, umbral));

  const referencias = [];
  for (const ref of manifiesto.referencias ?? []) referencias.push(await evaluarReferencia(ref));

  // Resúmenes por conjunto y total (línea de base, intacta).
  const porConjunto = (c) => casos.filter((x) => x.conjunto === c);
  const resumen = {
    ajuste: { metricas: metricas(porConjunto('ajuste')), iou: resumenIou(porConjunto('ajuste')) },
    prueba: { metricas: metricas(porConjunto('prueba')), iou: resumenIou(porConjunto('prueba')) },
    total: { metricas: metricas(casos), iou: resumenIou(casos) },
  };

  // Fase B: las mismas métricas (más dorsos aceptados) para el filtro de metadatos, la
  // validación local y la decisión combinada, cada una con ajuste, prueba y total.
  const nuevaDecision = { umbral_inliers: UMBRAL_INLIERS_LOCAL };
  for (const [clave, elegir] of Object.entries({
    filtro_metadatos: (c) => c.filtro_metadatos.decision,
    validacion_local: (c) => c.validacion_local.decision,
    combinado: (c) => c.combinado.decision,
  })) {
    nuevaDecision[clave] = {
      ajuste: metricas(porConjunto('ajuste'), elegir, true),
      prueba: metricas(porConjunto('prueba'), elegir, true),
      total: metricas(casos, elegir, true),
    };
  }

  imprimirResumen(umbral, casos, resumen, nuevaDecision, referencias);

  if (detalle) {
    console.log('');
    console.log('Detalle por caso:');
    for (const c of casos) {
      const iouTxt = c.iou_medio == null
        ? 'IoU —'
        : `IoU izq ${num(c.iou_izq)} der ${num(c.iou_der)} medio ${num(c.iou_medio)}`;
      console.log(`  ${c.id}  ${c.conjunto.padEnd(6)} esperado=${c.etiqueta.padEnd(7)} confianza ${num(c.confianza)} → ${c.decision.padEnd(7)} ${iouTxt}`);
    }
  }

  if (salida) {
    const contenido = {
      generado: new Date().toISOString(),
      umbral,
      resumen,
      nueva_decision: nuevaDecision,
      referencias,
      casos,
    };
    const rutaSalida = path.resolve(process.cwd(), salida);
    fs.writeFileSync(rutaSalida, JSON.stringify(contenido, null, 2) + '\n');
    console.log(`\nJSON completo escrito en ${rutaSalida}`);
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
