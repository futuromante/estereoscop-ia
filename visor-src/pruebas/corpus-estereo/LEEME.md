# Corpus estéreo (fase A)

Base de pruebas del corte automático de tarjetas estereoscópicas del visor (`cortarTarjeta` en `visor-src/src/fuentes/par-estereo.ts`, umbral de confianza 0,35 en `main.ts`).

## Contenido

- `manifiesto.json`: un registro por caso y las cuatro imágenes de referencia del diagnóstico.
- `imagenes/ce-NNN.jpg`: 200 casos, ancho 560 px, JPEG.
- `referencias/`: Cincinnati, Philadelphia y Swan rasterizadas a 1920 px de ancho, y MET DP700228 en su tamaño original (3648 px), que son las resoluciones con las que el diagnóstico midió los puntajes.
- `evaluar-corpus.mjs`: evaluación sin red.
- `LINEA-BASE.md` y `linea-base.json`: resultados del corte actual sobre este corpus.

Cada caso trae: `id`, `etiqueta` (`aceptar` o `rechazar`), `motivo`, `categoria`, `conjunto` (`ajuste` o `prueba`), `recortes_esperados` (solo positivos; `izq` y `der` en píxeles de la imagen guardada, `{x, y, w, h}`), `origen_recorte`, `autor`, `fuente` (página del archivo en Wikimedia Commons), `licencia`, `categorias_commons` (para la fase B), dimensiones y `sha256`.

## Composición

| | aceptar | rechazar | total |
|---|---|---|---|
| ajuste | 48 | 48 | 96 |
| prueba | 51 | 53 | 104 |
| total | 99 | 101 | 200 |

Categorías: tarjetas estereoscópicas comunes (58), ventanas en arco (24), estuches con dos ventanas (12), bajo contraste (3), bordes anchos (1), una vista más oscura (1); negativos: dorsos (42), postales comunes (38), dorsos de estuche (13), fotos simples (3), reversos con texto (3), reverso (1), díptico que no es estéreo (1).

El conjunto de prueba usa imágenes que no aparecen en las muestras del diagnóstico (543 títulos revisados, incluidas las 300 de `validacion_local_muestras` y los casos del pedido). No hay títulos repetidos dentro del corpus ni con las referencias. Un hash perceptual (diferencia, 9×8) marcó pares parecidos; revisados a ojo, son piezas distintas de la misma serie (por ejemplo, estereografías del MET con el mismo tipo de montura oscura), no el mismo original.

## Licencias

Todas las imágenes son de Wikimedia Commons y su licencia permite redistribuirlas: dominio público (135 casos), CC0 (64) y CC BY-SA 2.5 (1, ce-126, Underwood & Underwood). Se descartaron las marcadas solo como «No restrictions». La clasificación coincide con la clase «libre» de `visor-src/src/licencias.ts` y con `LICENSE-CONTENT`. Las imágenes son copias reducidas; si la licencia es SA, la copia conserva esa licencia. Peso total del directorio: unos 8,8 MiB.

## Método de anotación

1. Selección: candidatos de Commons revisados mirando cada imagen y etiquetados `aceptar` (hay dos vistas de la misma escena lado a lado) o `rechazar` (dorso, reverso, postal común, foto simple, díptico).
2. Propuesta inicial de recortes, solo para positivos, con un método independiente de `cortarTarjeta`: no usa correlación entre las dos mitades. Busca los bordes rectos de cada ventana fotográfica con los picos del gradiente horizontal por columna y del gradiente vertical por fila; si un borde no tiene un pico claro, usa el borde del contenido respecto del soporte.
3. Revisión visual: cada positivo se miró en hojas de contacto con los rectángulos dibujados (rojo la vista izquierda, azul la derecha) y una grilla de porcentajes. Cuando el rectángulo no seguía el borde de la ventana (incluida la montura de la vista, por ejemplo el arco o el marco), se corrigió a mano leyendo los bordes sobre esa grilla, en porcentajes del ancho y del alto, y se volvió a dibujar y revisar. Resultado: 67 positivos corregidos a mano y 32 que quedaron con la propuesta por bordes, confirmada en la revisión.
4. Los negativos se revisaron también en hojas de contacto para confirmar que no tienen un par de vistas.
5. Los recortes esperados describen la ventana de cada vista tal como se ve; no se compararon con la salida de `cortarTarjeta` al anotarlos.

## Uso

Desde `visor-src/`:

```
node pruebas/corpus-estereo/evaluar-corpus.mjs [--detalle] [--salida /ruta/fuera/del/repo.json]
```

Desde la raíz del repo:

```
node pruebas/corpus-estereo-integridad.mjs
```

## Capturas del visor

`capturar-corpus.mjs` compila el visor en un directorio temporal fuera del repo (`npx vite build --outDir ...`), lo sirve en 127.0.0.1 y abre cada caso por enlace directo `#r=commons-fotos~<título>`. Los pedidos a Commons se interceptan con Playwright y se responden con los datos del manifiesto y la imagen local; cualquier otro pedido externo se aborta. No hace falta tocar `main.ts` ni `hud.ts`: la decisión se lee de los textos que el visor dibuja en el canvas («se cortó automáticamente», «No parece un par estéreo», «el anaglifo se separó»).

Desde `visor-src/`:

```
node pruebas/corpus-estereo/capturar-corpus.mjs --salida /ruta/fuera/del/repo [--solo ce-001,ce-002] [--conjunto ajuste|prueba] [--build <dir> --sin-compilar]
```

Escribe `capturas/<id>-paralelo.png`, `capturas/<id>-cruzado.png`, `hojas/hoja-<conjunto>-NN.png` y `resultados.json`. Si el aviso de rechazo aparece recortado y no deja leer el porcentaje, el puntaje se toma de `linea-base.json` y la hoja lo indica con «de la evaluación».
