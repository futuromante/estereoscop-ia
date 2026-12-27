#!/usr/bin/env node
// evaluar-corpus.mjs — Evalúa el corte automático de tarjetas estereoscópicas (cortarTarjeta,
// umbral 0,35) contra el corpus anotado en corpus-estereo/. Todo local, sin red.
//
// Uso (desde visor-src):
//   node pruebas/corpus-estereo/evaluar-corpus.mjs [--salida archivo.json] [--detalle]
//
// - Importa cortarTarjeta y aGris REALES del visor (ruta relativa a este script, no al cwd).
// - Decodifica cada imagen con sharp a RGBA crudo (ensureAlpha + raw), sin reescalar.
// - Acepta si confianza >= umbral (0,35, tomado del manifiesto).
// - Por conjunto («ajuste», «prueba») y total: VP/FP/FN/VN (positivo = aceptar), precisión,
//   recall, exactitud y F1.
// - IoU entre el recorte predicho y el esperado (izq y der) para cada positivo: IoU medio sobre
//   todos los positivos del conjunto, IoU medio solo sobre los aceptados, y cuántos positivos
//   tienen IoU medio >= 0,5 y >= 0,75. Si no hay corte predicho válido, IoU 0.
// - Referencias: resolución usada, confianza (4 decimales), puntaje del diagnóstico y diferencia.
//   La que excede los 2400 px de ancho (met-dp700228) también se evalúa reescalada como hace el
//   visor: sharp resize a ancho máximo 2400 con kernel lanczos3.
// - Imprime un resumen legible y, con --salida, escribe un JSON con todo. Sin --salida no
//   escribe nada en el repo.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
// Funciones reales del visor (Node 24 importa .ts directamente, sin compilar).
import { aGris, cortarTarjeta } from '../../src/fuentes/par-estereo.ts';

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

/** Matriz de confusión y métricas de una lista de casos ya evaluados. Positivo = aceptar. */
function metricas(casos) {
  let VP = 0, FP = 0, FN = 0, VN = 0;
  for (const c of casos) {
    const acepta = c.decision === 'aceptar';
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
  return { VP, FP, FN, VN, total, precision, recall, exactitud, f1 };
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
  let corte = null;
  try {
    const img = await imagenAGris(ruta);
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

  return {
    id: caso.id,
    conjunto: caso.conjunto,
    etiqueta: caso.etiqueta,
    confianza: r4(confianza),
    decision,
    iou_izq: iouIzq == null ? null : r4(iouIzq),
    iou_der: iouDer == null ? null : r4(iouDer),
    iou_medio: iouMedio == null ? null : r4(iouMedio),
    recortes_predichos: corte ? { izq: corte.izq, der: corte.der } : null,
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
    // Si la imagen supera el ancho que usa el visor, también la confianza reescalada (lanczos3).
    reescalada: null,
  };
  if (ref.ancho > 2400) {
    const esc = await imagenAGrisReescalada(ruta, 2400);
    const corteEsc = cortarTarjeta(esc.g, esc.w, esc.h);
    fila.reescalada = {
      resolucion: `${esc.w}x${esc.h}`,
      confianza: r4(corteEsc.confianza),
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

function imprimirResumen(umbral, casos, resumen, referencias) {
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
  console.log('Referencias:');
  for (const r of referencias) {
    const diag = r.puntaje_diagnostico == null ? '(sin dato)' : num(r.puntaje_diagnostico);
    const dif = r.diferencia == null ? '—' : `${r.diferencia >= 0 ? '+' : ''}${r.diferencia.toFixed(4)}`;
    console.log(`  ${r.id.padEnd(14)} ${r.resolucion.padEnd(10)} confianza ${num(r.confianza)}  diagnóstico ${diag}  diferencia ${dif}`);
    if (r.reescalada) {
      console.log(`    reescalada a ${r.reescalada.resolucion} (ancho máx. 2400, lanczos3): confianza ${num(r.reescalada.confianza)}`);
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

  // Resúmenes por conjunto y total.
  const porConjunto = (c) => casos.filter((x) => x.conjunto === c);
  const resumen = {
    ajuste: { metricas: metricas(porConjunto('ajuste')), iou: resumenIou(porConjunto('ajuste')) },
    prueba: { metricas: metricas(porConjunto('prueba')), iou: resumenIou(porConjunto('prueba')) },
    total: { metricas: metricas(casos), iou: resumenIou(casos) },
  };

  imprimirResumen(umbral, casos, resumen, referencias);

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
