// Marcas de ejes para los relieves y grupo three.js con líneas y rótulos.
// Las marcas se calculan en unidades reales; crearEjes las lleva a la escena.

const SERIE_1_5_10 = [1, 5, 10];

// Grises del «trío cartesiano» del editor: valen siempre, sin variante por fondo.
const COLOR_EJES = 0xb4b2aa;
const COLOR_ROTULOS = '#8E8B82';
const OPACIDAD_ROTULOS = 0.9;
const OPACIDAD_PRINCIPAL = 0.55;
const OPACIDAD_TENUE = 0.22;

function redondear(valor) {
  return Number(valor.toPrecision(12));
}

function tolerancia(paso, min, max) {
  return Math.max(Math.abs(paso) * 1e-9, Math.abs(min) * 1e-12, Math.abs(max) * 1e-12, 1e-12);
}

function contarMarcas(paso, min, max) {
  if (!(paso > 0) || !Number.isFinite(paso)) return 0;
  const tol = tolerancia(paso, min, max);
  const primero = Math.ceil((min - tol) / paso);
  const ultimo = Math.floor((max + tol) / paso);
  return ultimo >= primero ? ultimo - primero + 1 : 0;
}

/** Nivel 1: paso de la serie 1-5-10 que deja como mucho cinco marcas (y al menos dos si es posible). */
function pasoNivel1(min, max) {
  const ancho = max - min;
  const base = Math.floor(Math.log10(ancho)) - 1;
  let mejor = null;
  for (let k = base; k <= base + 8; k++) {
    for (const factor of SERIE_1_5_10) {
      const paso = factor * 10 ** k;
      if (!(paso > 0) || !Number.isFinite(paso)) continue;
      const n = contarMarcas(paso, min, max);
      if (n >= 2 && n <= 5) return paso;
      // Si ningún paso cumple ambas condiciones, se prefiere no quedarse con una sola marca.
      const costo = n < 2 ? 100 + (2 - n) : n > 5 ? n - 5 : 0;
      if (!mejor || costo < mejor.costo) mejor = { paso, costo };
    }
  }
  return mejor ? mejor.paso : ancho / 5;
}

/** Nivel 2: la mayor potencia de diez que deja al menos cuatro marcas dentro del rango. */
function pasoNivel2(min, max) {
  const ancho = max - min;
  let k = Math.floor(Math.log10(ancho));
  // Al bajar la potencia las marcas se multiplican; se corta en la primera que llega a cuatro.
  for (let intentos = 0; intentos < 320 && contarMarcas(10 ** k, min, max) < 4; intentos++) k--;
  const paso = 10 ** k;
  return Number.isFinite(paso) && paso > 0 ? paso : ancho / 5;
}

/**
 * Calcula las marcas de un eje.
 * Nivel 1: 1-5-10, todas mayores y con rótulo.
 * Nivel 2: paso 10^k (1, 2, 3, 4, 5…), todas mayores y con rótulo.
 * Nivel 3: mitad del paso del nivel 2 (1; 1,5; 2…), mayores e intermedias, todas con rótulo.
 * Nivel 4: décima parte del paso del nivel 2; mayores con rótulo, medias y menores sin rótulo.
 */
function marcasConPaso(min, max, nivel) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
    return { paso: 0, lista: [] };
  }
  if (min > max) [min, max] = [max, min];
  const ancho = max - min;
  if (!(ancho > 0)) return { paso: 0, lista: [] };

  const n = Math.min(4, Math.max(1, Math.round(Number(nivel) || 1)));
  let paso;
  if (n === 1) paso = pasoNivel1(min, max);
  else if (n === 2) paso = pasoNivel2(min, max);
  else if (n === 3) paso = pasoNivel2(min, max) / 2;
  else paso = pasoNivel2(min, max) / 10;

  if (!(paso > 0) || !Number.isFinite(paso)) return { paso: 0, lista: [] };

  const tol = tolerancia(paso, min, max);
  const primero = Math.ceil((min - tol) / paso);
  const ultimo = Math.floor((max + tol) / paso);
  const lista = [];
  for (let i = primero; i <= ultimo; i++) {
    const valor = redondear(i * paso);
    if (valor < min - tol || valor > max + tol) continue;
    let tipo;
    let rotulo;
    if (n <= 2) {
      tipo = 'mayor';
      rotulo = true;
    } else if (n === 3) {
      tipo = i % 2 === 0 ? 'mayor' : 'medio';
      rotulo = true;
    } else if (i % 10 === 0) {
      tipo = 'mayor';
      rotulo = true;
    } else if (i % 5 === 0) {
      tipo = 'medio';
      rotulo = false;
    } else {
      tipo = 'menor';
      rotulo = false;
    }
    lista.push({ valor, tipo, rotulo });
  }
  return { paso, lista };
}

/** Devuelve las marcas de un eje en unidades reales. */
export function marcas(min, max, nivel) {
  return marcasConPaso(min, max, nivel).lista;
}

function decimalesDePaso(paso) {
  const p = Math.abs(Number(paso));
  if (!Number.isFinite(p) || p === 0) return 0;
  let decimales = 0;
  while (decimales < 15) {
    const escala = 10 ** decimales;
    const escalado = p * escala;
    if (Math.abs(escalado - Math.round(escalado)) <= 1e-8 * Math.max(1, Math.abs(escalado))) break;
    decimales++;
  }
  return decimales;
}

/** Texto de un valor con coma o punto decimal y separador de miles solo desde 10000. */
export function formatoNumero(valor, paso, idioma) {
  if (!Number.isFinite(valor)) return '';
  const decimales = decimalesDePaso(paso);
  let texto = Math.abs(valor).toFixed(Math.min(decimales, 15));
  if (texto.includes('.')) texto = texto.replace(/0+$/, '').replace(/\.$/, '');
  let [entera, decimal] = texto.split('.');
  const separadorMiles = idioma === 'en' ? ',' : '.';
  const separadorDecimal = idioma === 'en' ? '.' : ',';
  if (Math.abs(valor) >= 10000) {
    entera = entera.replace(/\B(?=(\d{3})+(?!\d))/g, separadorMiles);
  }
  let salida = entera + (decimal ? separadorDecimal + decimal : '');
  if (valor < 0 && Number(texto) > 0) salida = '-' + salida;
  return salida;
}

/** Deja como mucho 40 marcas, descartando las menores que sobren, y nunca más de 120. */
function limitarMarcas(lista) {
  if (lista.length <= 40) return lista;
  const noMenores = lista.filter((m) => m.tipo !== 'menor');
  const menores = lista.filter((m) => m.tipo === 'menor');
  const cupo = Math.max(0, 40 - noMenores.length);
  let conservadas = [];
  if (cupo > 0 && menores.length > 0) {
    if (menores.length <= cupo) {
      conservadas = menores;
    } else {
      const salto = menores.length / cupo;
      for (let i = 0; i < cupo; i++) {
        conservadas.push(menores[Math.min(menores.length - 1, Math.floor(i * salto))]);
      }
    }
  }
  let resultado = noMenores.concat(conservadas).sort((a, b) => a.valor - b.valor);
  if (resultado.length > 120) {
    const salto = resultado.length / 120;
    resultado = Array.from({ length: 120 }, (_, i) => resultado[Math.floor(i * salto)]);
  }
  return resultado;
}

const MAX_ROTULOS_EJE = 8;
const SERIE_ADELGAZAMIENTO = [2, 5, 10, 20, 50, 100];

/**
 * Elige qué marcas rotuladas conservan su texto: como mucho ocho por eje,
 * separadas en el mundo al menos `separacionMinima` para que no se amontonen.
 * Las marcas en sí no se tocan, solo el rótulo.
 */
function elegirRotulos(marcas, posicionDe, separacionMinima) {
  const candidatas = marcas.filter((marca) => marca.rotulo);
  if (!candidatas.length) return new Set();
  const posiciones = candidatas.map(posicionDe);

  function porFactor(m) {
    const indices = [];
    for (let i = 0; i < candidatas.length; i++) if (i % m === 0) indices.push(i);
    return indices;
  }
  function separadas(indices) {
    for (let i = 1; i < indices.length; i++) {
      if (Math.abs(posiciones[indices[i]] - posiciones[indices[i - 1]]) < separacionMinima) return false;
    }
    return true;
  }

  let indices = porFactor(1);
  if (indices.length > MAX_ROTULOS_EJE || !separadas(indices)) {
    for (const m of SERIE_ADELGAZAMIENTO) {
      indices = porFactor(m);
      if (indices.length <= MAX_ROTULOS_EJE && separadas(indices)) break;
    }
  }

  if (indices.length > MAX_ROTULOS_EJE || !separadas(indices)) {
    // Último recurso: conservar solo las que no se pisan, y recortar hasta ocho.
    const filtrados = [];
    for (const indice of indices) {
      const ultimo = filtrados[filtrados.length - 1];
      if (ultimo === undefined || Math.abs(posiciones[indice] - posiciones[ultimo]) >= separacionMinima) {
        filtrados.push(indice);
      }
    }
    indices = filtrados;
    if (indices.length > MAX_ROTULOS_EJE) {
      const salto = indices.length / MAX_ROTULOS_EJE;
      indices = Array.from({ length: MAX_ROTULOS_EJE }, (_, i) => indices[Math.floor(i * salto)]);
    }
  }

  return new Set(indices.map((i) => candidatas[i].valor));
}

function valorOrigen(rango) {
  const desde = Math.min(rango[0], rango[1]);
  const hasta = Math.max(rango[0], rango[1]);
  return desde <= 0 && 0 <= hasta ? 0 : desde;
}

/**
 * Grupo con los ejes de un relieve ya ubicado en coordenadas de escena.
 * x real → X de escena, y real → Z de escena, z real (altura) → Y de escena.
 */
export function crearEjes(THREE, opciones = {}) {
  const grupo = new THREE.Group();
  const caja = opciones.caja;
  const rango = opciones.rango;
  if (!caja || !rango || typeof caja.getSize !== 'function') return grupo;

  const forma = opciones.forma === 'interior' ? 'interior' : 'pecera';
  const nivel = opciones.nivel;
  const idioma = opciones.idioma === 'en' ? 'en' : 'es';
  const nota = opciones.nota ? String(opciones.nota) : '';

  const tamanoBase = caja.getSize(new THREE.Vector3());
  const mayorBase = Math.max(tamanoBase.x, tamanoBase.y, tamanoBase.z) || 1;
  const crecimiento = new THREE.Vector3(
    tamanoBase.x > 0 ? tamanoBase.x * 0.03 : mayorBase * 0.03,
    tamanoBase.y > 0 ? tamanoBase.y * 0.03 : mayorBase * 0.03,
    tamanoBase.z > 0 ? tamanoBase.z * 0.03 : mayorBase * 0.03
  );
  const cajaMarco = caja.clone().expandByVector(crecimiento);
  const cajaEscena = forma === 'pecera' ? cajaMarco : caja.clone();
  const tamano = cajaEscena.getSize(new THREE.Vector3());
  const mayor = Math.max(tamano.x, tamano.y, tamano.z) || mayorBase;

  const factores = {};
  const defs = {};
  for (const eje of ['x', 'y', 'z']) {
    const factor = Number(opciones.factor && opciones.factor[eje]);
    factores[eje] = Number.isFinite(factor) && factor !== 0 ? factor : 1;

    const r = rango[eje];
    if (!Array.isArray(r) || r.length < 2 || !Number.isFinite(r[0]) || !Number.isFinite(r[1])) {
      defs[eje] = null;
      continue;
    }
    const desde = Math.min(r[0], r[1]);
    const hasta = Math.max(r[0], r[1]);
    const escena = eje === 'x'
      ? [cajaEscena.min.x, cajaEscena.max.x]
      : eje === 'y'
        ? [cajaEscena.min.z, cajaEscena.max.z]
        : [cajaEscena.min.y, cajaEscena.max.y];
    defs[eje] = { rango: [desde, hasta], escenaMin: escena[0], escenaMax: escena[1] };
  }

  function mapear(valor, def) {
    const ancho = def.rango[1] - def.rango[0];
    if (ancho === 0) return (def.escenaMin + def.escenaMax) / 2;
    return def.escenaMin + (valor - def.rango[0]) / ancho * (def.escenaMax - def.escenaMin);
  }

  const datos = {};
  for (const eje of ['x', 'y', 'z']) {
    const def = defs[eje];
    if (!def || def.rango[0] === def.rango[1]) continue;
    const calculadas = marcasConPaso(def.rango[0], def.rango[1], nivel);
    datos[eje] = {
      def,
      paso: calculadas.paso,
      marcas: limitarMarcas(calculadas.lista)
    };
  }

  function tituloEje(eje) {
    const rotulo = (opciones.rotulos && opciones.rotulos[eje]) || {};
    let unidad = rotulo.unidad;
    if (unidad === undefined || unidad === null) {
      unidad = opciones.unidades && opciones.unidades[eje];
    }
    let titulo = rotulo.nombre ? String(rotulo.nombre) : '';
    if (unidad) titulo += (titulo ? ' ' : '') + '(' + unidad + ')';
    if (eje === 'z' && nota) titulo += (titulo ? ' ' : '') + nota;
    return titulo;
  }

  const materiales = new Set();
  const geometrias = new Set();
  const texturas = new Set();
  const cacheTexturas = new Map();
  const posLineas = [];
  const posMayores = [];
  const posTenues = [];
  const interior = forma === 'interior';
  const ordenInterior = 10;

  function crearMaterialLinea(opacidad) {
    const material = new THREE.LineBasicMaterial({
      color: COLOR_EJES,
      linewidth: 1,
      transparent: true,
      opacity: opacidad,
      depthWrite: false,
      depthTest: !interior
    });
    materiales.add(material);
    return material;
  }
  const materialLineas = crearMaterialLinea(OPACIDAD_PRINCIPAL);
  const materialMayores = crearMaterialLinea(OPACIDAD_PRINCIPAL);
  const materialTenues = crearMaterialLinea(OPACIDAD_TENUE);

  function segmento(destino, a, b) {
    destino.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  function agregarLineas(posiciones, material) {
    if (!posiciones.length) return;
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posiciones), 3));
    const lineas = new THREE.LineSegments(geometria, material);
    if (interior) lineas.renderOrder = ordenInterior;
    grupo.add(lineas);
    geometrias.add(geometria);
  }

  function texturaDeTexto(texto) {
    const clave = String(texto);
    if (cacheTexturas.has(clave)) return cacheTexturas.get(clave);
    if (typeof document === 'undefined') return null;
    const fuente = '64px sans-serif';
    const lienzo = document.createElement('canvas');
    let ctx = lienzo.getContext('2d');
    if (!ctx) return null;
    ctx.font = fuente;
    const ancho = Math.max(8, Math.ceil(ctx.measureText(clave).width) + 24);
    const alto = 88;
    lienzo.width = ancho;
    lienzo.height = alto;
    ctx = lienzo.getContext('2d');
    ctx.font = fuente;
    ctx.fillStyle = COLOR_ROTULOS;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clave, ancho / 2, alto / 2);
    const textura = new THREE.CanvasTexture(lienzo);
    if (THREE.SRGBColorSpace !== undefined) textura.colorSpace = THREE.SRGBColorSpace;
    textura.minFilter = THREE.LinearFilter;
    textura.magFilter = THREE.LinearFilter;
    textura.generateMipmaps = false;
    textura.needsUpdate = true;
    texturas.add(textura);
    const entrada = { textura, aspecto: ancho / alto };
    cacheTexturas.set(clave, entrada);
    return entrada;
  }

  /** Ancho estimado de un rótulo en unidades de escena, según el texto dibujado. */
  function anchoEstimado(texto, alto) {
    const entrada = texturaDeTexto(texto);
    if (entrada) return alto * entrada.aspecto;
    // Sin canvas se replica la estimación de texturaDeTexto (32 px por carácter).
    const ancho = Math.max(8, Math.ceil(String(texto).length * 32) + 24);
    return alto * (ancho / 88);
  }

  function agregarRotulo(texto, posicion, alto) {
    if (texto === null || texto === undefined || texto === '') return null;
    const entrada = texturaDeTexto(texto);
    if (!entrada) return null;
    const material = new THREE.SpriteMaterial({
      map: entrada.textura,
      transparent: true,
      opacity: OPACIDAD_ROTULOS,
      depthWrite: false,
      depthTest: !interior,
      sizeAttenuation: true,
      toneMapped: false
    });
    materiales.add(material);
    const sprite = new THREE.Sprite(material);
    if (interior) sprite.renderOrder = ordenInterior;
    sprite.scale.set(alto * entrada.aspecto, alto, 1);
    sprite.position.copy(posicion);
    grupo.add(sprite);
    return sprite;
  }

  const altoRotulo = mayor * 0.026;
  const altoTitulo = mayor * 0.032;
  // Margen de la punta y la letra sobre el extremo de su arista; el título va más adentro.
  const margenPunta = altoRotulo * 3.5;
  // 2,5 alturas del propio rótulo dejan el título fuera de los rótulos numéricos,
  // incluso cuando la arista es corta (caso de un terreno ancho y bajo).
  const margenTitulo = altoTitulo * 2.5;

  // Extremo positivo de cada eje de datos en coordenadas de mundo.
  const direccionesEje = {
    x: new THREE.Vector3(1, 0, 0),
    y: new THREE.Vector3(0, 0, 1),
    z: new THREE.Vector3(0, 1, 0)
  };
  const posicionesLetra = {};

  // Punta y letra compartidas por los tres ejes, como en el «trío cartesiano».
  const radioPunta = mayor * 0.004;
  const altoPunta = mayor * 0.012;
  const geometriaPunta = new THREE.ConeGeometry(radioPunta, altoPunta, 12);
  const materialPunta = new THREE.MeshBasicMaterial({
    color: COLOR_EJES,
    transparent: true,
    opacity: OPACIDAD_PRINCIPAL,
    depthWrite: false,
    depthTest: !interior
  });
  geometrias.add(geometriaPunta);
  materiales.add(materialPunta);

  function agregarPuntaYLetra(eje, extremo, desplazamiento = 0) {
    const direccion = direccionesEje[eje];
    const punta = new THREE.Mesh(geometriaPunta, materialPunta);
    // ConeGeometry apunta en +Y; se gira según el eje de datos (mundo X, Z o Y).
    if (direccion.x !== 0) punta.rotation.z = -Math.sign(direccion.x) * Math.PI / 2;
    else if (direccion.z !== 0) punta.rotation.x = Math.sign(direccion.z) * Math.PI / 2;
    punta.position.copy(extremo).addScaledVector(direccion, desplazamiento - altoPunta / 2);
    if (interior) punta.renderOrder = ordenInterior;
    grupo.add(punta);
    const posicionLetra = extremo.clone().addScaledVector(direccion, desplazamiento + mayor * 0.05);
    posicionesLetra[eje] = posicionLetra;
    agregarRotulo(eje.toUpperCase(), posicionLetra, altoTitulo);
  }

  /** Título con unidad: si choca con la letra del eje, se usa la posición alternativa (mitad del eje). */
  function agregarTitulo(eje, posicion, alternativa) {
    const titulo = tituloEje(eje);
    if (!titulo) return;
    const letra = posicionesLetra[eje];
    const choca = (p) => letra && p.distanceTo(letra) < altoTitulo * 2.5;
    if (choca(posicion) && alternativa) posicion = alternativa;
    // En cajas muy bajas la mitad puede caer otra vez junto a la letra: se aleja por el eje.
    if (choca(posicion)) posicion.addScaledVector(direccionesEje[eje], altoTitulo * 3.2);
    agregarRotulo(titulo, posicion, altoTitulo);
  }

  const rotulosEje = {};
  for (const eje of ['x', 'y', 'z']) {
    const dato = datos[eje];
    if (!dato) continue;
    rotulosEje[eje] = elegirRotulos(
      dato.marcas,
      (marca) => mapear(marca.valor, dato.def),
      altoRotulo * 1.6
    );
  }

  function agregarMarca(punto, direccion, tipo, texto, centrada) {
    const largo = mayor * (tipo === 'mayor' ? 0.020 : tipo === 'medio' ? 0.014 : 0.008);
    const inicio = centrada ? punto.clone().addScaledVector(direccion, -largo / 2) : punto.clone();
    const fin = centrada
      ? punto.clone().addScaledVector(direccion, largo / 2)
      : punto.clone().addScaledVector(direccion, largo);
    segmento(tipo === 'mayor' ? posMayores : posTenues, inicio, fin);
    if (texto === null || texto === undefined) return;
    const posicionTexto = fin.clone().addScaledVector(direccion, altoRotulo * 0.65);
    agregarRotulo(texto, posicionTexto, altoRotulo);
  }

  if (forma === 'pecera') {
    const { min, max } = cajaEscena;
    const esquinas = [
      new THREE.Vector3(min.x, min.y, min.z),
      new THREE.Vector3(max.x, min.y, min.z),
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(min.x, min.y, max.z),
      new THREE.Vector3(min.x, max.y, min.z),
      new THREE.Vector3(max.x, max.y, min.z),
      new THREE.Vector3(max.x, max.y, max.z),
      new THREE.Vector3(min.x, max.y, max.z)
    ];
    const aristas = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    for (const [a, b] of aristas) segmento(posLineas, esquinas[a], esquinas[b]);

    const direcciones = {
      x: new THREE.Vector3(0, -1, 0),
      y: new THREE.Vector3(1, 0, 0),
      z: new THREE.Vector3(-1, 0, 0)
    };

    for (const eje of ['x', 'y', 'z']) {
      const dato = datos[eje];
      if (!dato) continue;
      for (const marca of dato.marcas) {
        const coord = mapear(marca.valor, dato.def);
        let punto;
        if (eje === 'x') punto = new THREE.Vector3(coord, min.y, max.z);
        else if (eje === 'y') punto = new THREE.Vector3(max.x, min.y, coord);
        else punto = new THREE.Vector3(min.x, coord, max.z);

        let texto = null;
        if (marca.rotulo && rotulosEje[eje].has(marca.valor)) {
          const factor = factores[eje];
          texto = formatoNumero(marca.valor / factor, dato.paso / factor, idioma);
        }
        agregarMarca(punto, direcciones[eje], marca.tipo, texto, false);
      }

      const extremo = eje === 'z'
        ? new THREE.Vector3(min.x, max.y, max.z)
        : new THREE.Vector3(max.x, min.y, max.z);
      // X e Y comparten vértice: cada punta y letra salen por su propia dirección.
      agregarPuntaYLetra(eje, extremo, margenPunta);

      if (eje === 'z') {
        // El título va junto a la letra Z, a su misma altura, desplazado
        // horizontalmente hacia afuera de la caja lo justo para no pisar la letra.
        const titulo = tituloEje('z');
        const letraZ = posicionesLetra.z;
        if (titulo && letraZ) {
          const separacion = (anchoEstimado('Z', altoTitulo) + anchoEstimado(titulo, altoTitulo)) / 2
            + altoTitulo * 0.1;
          const centroX = (min.x + max.x) / 2;
          const centroZ = (min.z + max.z) / 2;
          let dx = letraZ.x - centroX;
          let dz = letraZ.z - centroZ;
          const longitud = Math.hypot(dx, dz);
          if (longitud > 0) {
            dx /= longitud;
            dz /= longitud;
          } else {
            dx = -1;
            dz = 0;
          }
          const posicion = letraZ.clone();
          posicion.x += dx * separacion;
          posicion.z += dz * separacion;
          agregarRotulo(titulo, posicion, altoTitulo);
        }
      } else {
        // El título va a la mitad de su arista, del lado de afuera de los rótulos numéricos.
        const posicion = eje === 'x'
          ? new THREE.Vector3((min.x + max.x) / 2, min.y - margenTitulo, max.z)
          : new THREE.Vector3(max.x + margenTitulo, min.y, (min.z + max.z) / 2);
        agregarTitulo(eje, posicion);
      }
    }
  } else {
    const { min, max } = cajaEscena;
    const medioX = (min.x + max.x) / 2;
    const medioY = (min.y + max.y) / 2;
    const medioZ = (min.z + max.z) / 2;

    function origenEnEscena(eje) {
      const def = defs[eje];
      if (def) return mapear(valorOrigen(def.rango), def);
      if (eje === 'x') return medioX;
      if (eje === 'y') return medioZ;
      return medioY;
    }

    const origenX = origenEnEscena('x');
    const origenZ = origenEnEscena('y');
    const origenY = origenEnEscena('z');

    if (datos.x) {
      segmento(posLineas,
        new THREE.Vector3(min.x, origenY, origenZ),
        new THREE.Vector3(max.x, origenY, origenZ));
    }
    if (datos.y) {
      segmento(posLineas,
        new THREE.Vector3(origenX, origenY, min.z),
        new THREE.Vector3(origenX, origenY, max.z));
    }
    if (datos.z) {
      segmento(posLineas,
        new THREE.Vector3(origenX, min.y, origenZ),
        new THREE.Vector3(origenX, max.y, origenZ));
    }

    const direcciones = {
      x: new THREE.Vector3(0, 1, 0),
      y: new THREE.Vector3(0, 1, 0),
      z: new THREE.Vector3(1, 0, 0)
    };

    for (const eje of ['x', 'y', 'z']) {
      const dato = datos[eje];
      if (!dato) continue;
      for (const marca of dato.marcas) {
        const coord = mapear(marca.valor, dato.def);
        let punto;
        if (eje === 'x') punto = new THREE.Vector3(coord, origenY, origenZ);
        else if (eje === 'y') punto = new THREE.Vector3(origenX, origenY, coord);
        else punto = new THREE.Vector3(origenX, coord, origenZ);

        let texto = null;
        if (marca.rotulo && rotulosEje[eje].has(marca.valor)) {
          const factor = factores[eje];
          texto = formatoNumero(marca.valor / factor, dato.paso / factor, idioma);
        }
        agregarMarca(punto, direcciones[eje], marca.tipo, texto, true);
      }

      const extremo = eje === 'x'
        ? new THREE.Vector3(max.x, origenY, origenZ)
        : eje === 'y'
          ? new THREE.Vector3(origenX, origenY, max.z)
          : new THREE.Vector3(origenX, max.y, origenZ);
      agregarPuntaYLetra(eje, extremo);

      let posicion;
      if (eje === 'x') posicion = new THREE.Vector3(max.x + mayor * 0.07, origenY, origenZ);
      else if (eje === 'y') posicion = new THREE.Vector3(origenX, origenY, max.z + mayor * 0.07);
      else posicion = new THREE.Vector3(origenX, max.y + mayor * 0.07, origenZ);
      // Si el título choca con la letra, se va a la mitad del eje como en la pecera,
      // conservando el desplazamiento de la posición original a lo largo del eje.
      let mitad;
      if (eje === 'x') mitad = new THREE.Vector3(medioX + mayor * 0.07, origenY, origenZ);
      else if (eje === 'y') mitad = new THREE.Vector3(origenX, origenY, medioZ + mayor * 0.07);
      else mitad = new THREE.Vector3(origenX, medioY + mayor * 0.07, origenZ);
      agregarTitulo(eje, posicion, mitad);
    }
  }

  agregarLineas(posLineas, materialLineas);
  agregarLineas(posMayores, materialMayores);
  agregarLineas(posTenues, materialTenues);

  let liberado = false;
  grupo.userData.liberar = () => {
    if (liberado) return;
    liberado = true;
    for (const geometria of geometrias) geometria.dispose();
    for (const material of materiales) material.dispose();
    for (const textura of texturas) textura.dispose();
    grupo.clear();
  };

  return grupo;
}
