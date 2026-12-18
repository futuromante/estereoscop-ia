// Motor común de mapas de altura: decodificación, teselas y mallas de relieve.

const VUELTA_M = 40075016.686;
const TESELA_PX = 256;

export function decodificarTerrarium(imageData) {
  const datos = imageData.data;
  const alturas = new Float32Array(imageData.width * imageData.height);
  for (let i = 0, p = 0; i < alturas.length; i++, p += 4) {
    alturas[i] = datos[p] * 256 + datos[p + 1] + datos[p + 2] / 256 - 32768;
  }
  return alturas;
}

export async function cargarImagen(url, conCabeceras = false) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('HTTP ' + resp.status + ' al cargar ' + url);
  const cabeceras = conCabeceras ? resp.headers : null;
  const blob = await resp.blob();
  const bitmap = await createImageBitmap(blob);
  const ancho = bitmap.width;
  const alto = bitmap.height;
  const lienzo = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(ancho, alto)
    : Object.assign(document.createElement('canvas'), { width: ancho, height: alto });
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  if (typeof bitmap.close === 'function') bitmap.close();
  const imagen = ctx.getImageData(0, 0, ancho, alto);
  return conCabeceras ? { imagen, cabeceras } : imagen;
}

function xMercator(lon, z) {
  return (lon + 180) / 360 * 2 ** z;
}

function yMercator(lat, z) {
  const φ = lat * Math.PI / 180;
  return (1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2 * 2 ** z;
}

function bilineal(mosaico, ancho, alto, x, y) {
  const sx = Math.min(ancho - 1, Math.max(0, x));
  const sy = Math.min(alto - 1, Math.max(0, y));
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(ancho - 1, x0 + 1);
  const y1 = Math.min(alto - 1, y0 + 1);
  const fx = sx - x0;
  const fy = sy - y0;
  const arriba = mosaico[y0 * ancho + x0] * (1 - fx) + mosaico[y0 * ancho + x1] * fx;
  const abajo = mosaico[y1 * ancho + x0] * (1 - fx) + mosaico[y1 * ancho + x1] * fx;
  return arriba * (1 - fy) + abajo * fy;
}

function extremos(alturas) {
  let min = Infinity;
  let max = -Infinity;
  for (const h of alturas) {
    if (h < min) min = h;
    if (h > max) max = h;
  }
  return { min, max };
}

async function cargarTeselas(ficha) {
  const [oeste, sur, este, norte] = ficha.bbox;
  const z = ficha.datos.z;
  const xO = xMercator(oeste, z);
  const xE = xMercator(este, z);
  const yN = yMercator(norte, z);
  const yS = yMercator(sur, z);
  const x0 = Math.floor(xO);
  const y0 = Math.floor(yN);
  const columnas = Math.floor(xE) - x0 + 1;
  const filas = Math.floor(yS) - y0 + 1;

  const nombreCabecera = ficha.datos.cabecera_fuentes || 'x-amz-meta-x-imagery-sources';
  const fuentesTeselas = new Set();
  const tareas = [];
  for (let y = y0; y < y0 + filas; y++) {
    for (let x = x0; x < x0 + columnas; x++) {
      const url = ficha.datos.url
        .replace('{z}', z).replace('{x}', x).replace('{y}', y);
      tareas.push(cargarImagen(url, true).then(({ imagen, cabeceras }) => {
        const bruto = cabeceras && cabeceras.get(nombreCabecera);
        if (bruto) {
          for (const parte of String(bruto).split(',')) {
            const valor = parte.trim();
            if (valor) fuentesTeselas.add(valor);
          }
        }
        return decodificarTerrarium(imagen);
      }));
    }
  }
  const teselas = await Promise.all(tareas);

  const anchoMosaico = columnas * TESELA_PX;
  const altoMosaico = filas * TESELA_PX;
  const mosaico = new Float32Array(anchoMosaico * altoMosaico);
  teselas.forEach((alturas, k) => {
    const tx = (k % columnas) * TESELA_PX;
    const ty = Math.floor(k / columnas) * TESELA_PX;
    for (let fila = 0; fila < TESELA_PX; fila++) {
      mosaico.set(alturas.subarray(fila * TESELA_PX, (fila + 1) * TESELA_PX),
        (ty + fila) * anchoMosaico + tx);
    }
  });

  const px0 = (xO - x0) * TESELA_PX;
  const px1 = (xE - x0) * TESELA_PX;
  const py0 = (yN - y0) * TESELA_PX;
  const py1 = (yS - y0) * TESELA_PX;
  const anchoRecorte = px1 - px0;
  const altoRecorte = py1 - py0;
  const grillaMax = Number(ficha.datos.grilla_max) || 512;
  const ancho = anchoRecorte >= altoRecorte
    ? grillaMax
    : Math.max(1, Math.round(grillaMax * anchoRecorte / altoRecorte));
  const alto = anchoRecorte >= altoRecorte
    ? Math.max(1, Math.round(grillaMax * altoRecorte / anchoRecorte))
    : grillaMax;

  const alturas = new Float32Array(ancho * alto);
  for (let fila = 0; fila < alto; fila++) {
    const sy = py0 + (fila + 0.5) * altoRecorte / alto - 0.5;
    for (let col = 0; col < ancho; col++) {
      const sx = px0 + (col + 0.5) * anchoRecorte / ancho - 0.5;
      alturas[fila * ancho + col] = bilineal(mosaico, anchoMosaico, altoMosaico, sx, sy);
    }
  }

  const latCentro = (sur + norte) / 2 * Math.PI / 180;
  const mPorPx = VUELTA_M * Math.cos(latCentro) / (TESELA_PX * 2 ** z);
  return {
    alturas, ancho, alto,
    celdaX: mPorPx * anchoRecorte / ancho,
    celdaY: mPorPx * altoRecorte / alto,
    fuentesTeselas: [...fuentesTeselas],
    ...extremos(alturas)
  };
}

export async function cargarLugar(ficha) {
  if (ficha.datos.tipo === 'terrarium-local') {
    const imagen = await cargarImagen(ficha.datos.url);
    const alturas = decodificarTerrarium(imagen);
    const celda = Number(ficha.datos.celda_m);
    return {
      alturas, ancho: imagen.width, alto: imagen.height,
      celdaX: celda, celdaY: celda,
      ...extremos(alturas)
    };
  }
  if (ficha.datos.tipo === 'terrarium-teselas') return cargarTeselas(ficha);
  throw new Error('Tipo de datos desconocido: ' + ficha.datos.tipo);
}

const RAMPAS = {
  hipsometrica: [
    [0, 0x2e6f32], [0.3, 0x86a94f], [0.5, 0xc7aa57], [0.75, 0x8a5a34], [1, 0xffffff]
  ],
  viridis: [
    [0, 0x440154], [0.25, 0x3b528b], [0.5, 0x21918c], [0.75, 0x5ec962], [1, 0xfde725]
  ],
  marte: [
    [0, 0x5a2e1c], [0.33, 0xa0522d], [0.66, 0xc98a5a], [1, 0xe8c9a0]
  ]
};

/** Paradas [[t, 0xRRGGBB], ...] de una rampa, para la barra de alturas. */
export function coloresRampa(nombre) {
  const tonos = RAMPAS[nombre] || RAMPAS.hipsometrica;
  return tonos.map(([t, color]) => [t, color]);
}

function mostrarColor(tonos, f, color) {
  let j = 1;
  while (j < tonos.length - 1 && f > tonos[j][0]) j++;
  const [t0, c0] = tonos[j - 1];
  const [t1, c1] = tonos[j];
  const p = t1 > t0 ? Math.min(1, Math.max(0, (f - t0) / (t1 - t0))) : 0;
  color.setRGB(
    c0.r + (c1.r - c0.r) * p,
    c0.g + (c1.g - c0.g) * p,
    c0.b + (c1.b - c0.b) * p
  );
}

export function mallaDesdeGrilla(THREE, grilla, opciones = {}) {
  const { exageracion = 1, rampa = 'hipsometrica' } = opciones;
  const { alturas, ancho, alto, celdaX, celdaY, min, max } = grilla;
  const anchoM = ancho * celdaX;
  const altoM = alto * celdaY;
  const escala = 1 / Math.max(anchoM, altoM, 1e-9);
  const medio = (min + max) / 2;
  const rango = max - min;
  const tonos = (RAMPAS[rampa] || RAMPAS.hipsometrica).map(([t, hex]) => [t, new THREE.Color(hex)]);
  const color = new THREE.Color();

  const posiciones = new Float32Array(ancho * alto * 3);
  const colores = new Float32Array(ancho * alto * 3);
  for (let fila = 0; fila < alto; fila++) {
    for (let col = 0; col < ancho; col++) {
      const i = fila * ancho + col;
      const h = alturas[i];
      posiciones[i * 3] = (col / Math.max(1, ancho - 1) - 0.5) * anchoM * escala;
      posiciones[i * 3 + 1] = (h - medio) * escala * exageracion;
      posiciones[i * 3 + 2] = (fila / Math.max(1, alto - 1) - 0.5) * altoM * escala;
      mostrarColor(tonos, rango > 0 ? (h - min) / rango : 0.5, color);
      colores[i * 3] = color.r;
      colores[i * 3 + 1] = color.g;
      colores[i * 3 + 2] = color.b;
    }
  }

  const indices = new Uint32Array(Math.max(0, ancho - 1) * Math.max(0, alto - 1) * 6);
  let n = 0;
  for (let fila = 0; fila < alto - 1; fila++) {
    for (let col = 0; col < ancho - 1; col++) {
      const a = fila * ancho + col;
      const b = a + 1;
      const c = a + ancho;
      const d = c + 1;
      indices[n++] = a; indices[n++] = c; indices[n++] = b;
      indices[n++] = b; indices[n++] = c; indices[n++] = d;
    }
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(posiciones, 3));
  geometria.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  geometria.setIndex(new THREE.BufferAttribute(indices, 1));
  geometria.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, side: THREE.DoubleSide
  });
  return new THREE.Mesh(geometria, material);
}
