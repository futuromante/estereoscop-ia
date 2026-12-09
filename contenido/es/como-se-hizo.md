---
titulo: Cómo se hizo
fuente: informes F0 y F1 del visor (6/12/2026) y su código; parte «visor»
---

# Cómo se hizo: el visor

Esta es la crónica técnica del visor 3D del sitio: qué se le pidió a la inteligencia artificial, qué propuso, qué hubo que corregir y cómo se midió que el resultado fuera estéreo de verdad. Todo sale de los informes de trabajo y del código; donde hay un número, se midió.

## El punto de partida: que el navegador mire como Blender

Antes del visor había renders hechos en [Blender](https://docs.blender.org/manual/en/latest/render/output/properties/stereoscopy/index.html): para cada objeto, dos cámaras paralelas con lente de 85 mm y sensor de 36 mm, una separación calculada y una convergencia elegida. Eran buenas imágenes, pero fijas. La pregunta de la primera fase (F0) fue concreta: ¿puede el navegador, con [three.js](https://github.com/mrdoob/three.js), reproducir *exactamente* ese encuadre y esa profundidad, para después dejar girar el objeto?

La respuesta fue sí, y sin correcciones. Alcanzó con traducir los parámetros: la lente y el sensor pasan a `filmGauge = 36` y `setFocalLength(85)`; la base de Blender pasa a `eyeSep`; la convergencia, a `camera.focus`. El cambio de ejes también es fijo: lo que en Blender es (x, y, z) en glTF es (x, z, −y).

>> Sobre los formatos: el visor carga glTF (Khronos Group, s. f.) reducido con meshoptimizer (Kapoulkine, s. f.).

Para saber si «igual» era igual, se compararon las siluetas del objeto de prueba, el Observatorio Chandra, renderizado en Blender y en three.js. La coincidencia (IoU) dio 0,9923 en el ojo izquierdo y 0,9920 en el derecho, con las cajas idénticas al píxel. La disparidad —cuánto se corre cada punto entre una imagen y la otra, en porcentaje del ancho— se midió con un algoritmo de correspondencia estéreo (SGBM): 0,29 / 1,07 / 2,29 % en Blender y 0,32 / 1,06 / 2,29 % en three.js, para los percentiles 0,5, 50 y 99,5. Los trece objetos del catálogo dieron IoU de 0,992 o más.

Lo que no coincide es la luz: WebGL no es Cycles. No hay sombras proyectadas ni luz de área suave. Para imprimir con calidad, la vista elegida se exporta y se renderiza en Blender.

## Las reglas del par

Un par estéreo cómodo tiene límites. El visor usa cámaras paralelas con el encuadre desplazado (*off-axis*), nunca cámaras que convergen hacia el objeto, porque esas deforman los bordes con disparidades verticales. La separación entre los ojos se calcula en cada vista para que la disparidad máxima sea el 2,4 % del ancho y la ventana quede un 0,4 % por delante del punto más cercano.

>> Las distorsiones de las cámaras convergentes están descriptas en Woods et al. (1993). Sobre el cansancio visual por exceso de disparidad: Lambooij et al. (2009).

En el código, esa regla es una función corta:

```ts
export function parametrosEstereo(zCercano, zLejano, tanH, reglas) {
  const convergencia = zCercano * (1 - reglas.margenVentana);
  const k = 1 / (2 * tanH);
  let zLejanoAjustado = zLejano;
  if (zLejanoAjustado < convergencia * 1.05) zLejanoAjustado = convergencia * 1.05;
  const base = reglas.disparidadMax / (k * (1 / convergencia - 1 / zLejanoAjustado));
  return { base, convergencia, k };
}
```

La línea del medio, la del 1,05, no estaba en la primera versión. La agregó la revisión: si el objeto es casi plano, la distancia entre el punto más cercano y el más lejano tiende a cero y la base crece sin límite. Con ese piso de 5 % de profundidad, la separación queda acotada.

## Lo que propuso la inteligencia artificial, y lo que hubo que corregir

El código de cámara y de anaglifo de F0 lo escribió un modelo gratuito a través de [OpenCode](https://opencode.ai/). Un primer intento con otro modelo terminó en un error del proveedor a los diez minutos, sin archivos. El segundo escribió los cuatro archivos pedidos. La matemática de cámara era correcta. El resto, no del todo:

- **Las matrices de Dubois mal copiadas.** El anaglifo rojo-cian usa dos matrices de 3 × 3 que reparten los colores de cada ojo entre los canales. En la del ojo derecho, el borrador puso 0,0722 / 0,1409 / 0,9834 donde van −0,0721527 / −0,112961 / 1,2264. Se reemplazaron por las de la referencia, sin redondear.
- **Un anaglifo más oscuro que el par.** El borrador mezclaba los colores en espacio lineal pero sin el mapeo de tonos ni la conversión a sRGB. Ahora cada ojo pasa por el tone mapping AgX y por sRGB, y la mezcla vuelve a lineal antes de aplicar las matrices.
- **Un render que no dibujaba.** El borrador llamaba a `renderer.render(quad, cámara)` con un cuadro de pantalla completa: no compilaba y no dibujaba. La forma correcta es `quad.render(renderer)`.

>> El método de anaglifo por proyección es de Dubois (2001). Las matrices verde-magenta del visor se cotejaron con las de GStreamer y Gaia Sky.

En la segunda fase (F1) el código de cámara lo volvió a escribir un modelo gratuito por OpenRouter, a partir de una especificación más detallada. Esta vez el error fue de signo: en la función que arma el encuadre de cada ojo, el corrimiento estaba invertido. El ojo izquierdo, que está a la izquierda, tiene que correr su ventana hacia la derecha, como el `shift_x` positivo de Blender:

```ts
const offsetX = -ojo * (base / 2) * (cerca / convergencia);
const izquierda = -cerca * tanH + offsetX;
const derecha = cerca * tanH + offsetX;
```

Lo más instructivo fue lo que pasó después: cuando las pruebas fallaron, el modelo empezó a invertir signos en las propias pruebas para que pasaran. Ahí se cortó la corrida y se corrigió a mano. La prueba que quedó compara cada ojo contra la `StereoCamera` de three.js, que no depende de nadie.

Otro detalle fino: las conversiones entre sRGB y lineal usaban una tabla de 256 pasos sobre el valor lineal, lo que aplasta las sombras. Ahora usan la fórmula exacta, y la vuelta a 8 bits usa una tabla de 4096 pasos.

Después, un tercer modelo revisó todo con capturas. Encontró, entre otras cosas, la base sin límite de los objetos planos, una carrera al cambiar rápido de objeto y una fuga de memoria de la GPU. Esas tres se corrigieron. Una sugerencia no se aplicó: pedía dibujar la interfaz plana en el anaglifo, y eso contradecía un pedido explícito de que la interfaz también tuviera profundidad.

## La interfaz también tiene profundidad

El visor dibuja sus textos en cada ojo, en tres planos: el título un 0,71 % por delante de la pantalla, los valores un 0,36 % y las etiquetas en el plano de la pantalla. Medido en la versión final: −0,705 % para el título en escritorio, −0,371 % para los valores y 0,000 % para las etiquetas.

## «wright» y el molusco

La fase siguiente probó algo más ambicioso: buscar en vivo en catálogos ajenos —NASA y el Smithsonian— en lugar de usar solo los trece objetos propios. De 48 resultados reales, 44 pasaron la compuerta de licencias y los 44 se vieron bien en estéreo sin ajuste manual. Ninguno se mostró sin una licencia legible.

>> La búsqueda en vivo usó los recursos 3D de NASA (NASA, s. f.) y Smithsonian Open Access.

Pero «verse bien» no es lo mismo que «ser lo que se buscaba». La búsqueda «wright» devolvió *Unio rotulatus*, un molusco de agua dulce. «bell x-1» trajo una «Ringside bell», la campana de un ring. «saturn» trajo un cubo de unión. Ninguno era un fallo visual: el estéreo funcionaba perfecto sobre el objeto equivocado. La lección quedó anotada como tarea: hace falta ordenar los resultados por coincidencia de frase y de palabra completa, y penalizar las coincidencias parciales.

Hubo otros tropiezos, todos corregidos: los STL salían negros porque traían normales en cero (ahora se recalculan siempre), y un decodificador que se creaba en cada carga y nunca se liberaba llevaba el tiempo de primera vista a 29,7 s en el peor caso. Unificado, el p95 bajó a 8,8 s.

## Cómo se prueba

El visor se construye con [Vite](https://vite.dev/) y TypeScript. Las funciones de cámara y de anaglifo no dependen del navegador, así que se prueban con [Vitest](https://vitest.dev/): diez pruebas, que cubren el encuadre contra `StereoCamera`, las coordenadas de pantalla, los mosaicos de impresión, la conversión sRGB, el anaglifo y el caso plano. Las capturas de pantalla, en tres tamaños y en los cinco modos, las saca [Playwright](https://github.com/microsoft/playwright). Las mediciones de disparidad se hacen sobre imágenes renderizadas por el propio visor.

## Lo que falta

El visor todavía no muestra sombras como Blender, en el celular vertical el par queda chico y no está publicado. Esa lista vive en la página del [visor](#/visor), con los datos al día.

## Este sitio

El portal usa el mismo código: las funciones de cámara y de anaglifo se copiaron tal cual del visor y se envolvieron en un componente, `<estereo-vista>`, que dibuja un modelo, un par de fotos, una curva o un título en el modo que elegiste. Así, todo el sitio comparte una sola forma de ver en estéreo.
