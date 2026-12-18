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

El código de cámara y de anaglifo de F0 lo escribí con un modelo gratuito a través de [OpenCode](https://opencode.ai/). Un primer intento con otro modelo terminó en un error del proveedor a los diez minutos, sin archivos. Con el segundo escribí los cuatro archivos pedidos. La matemática de cámara era correcta. El resto, no del todo:

- **Las matrices de Dubois mal copiadas.** El anaglifo rojo-cian usa dos matrices de 3 × 3 que reparten los colores de cada ojo entre los canales. En la del ojo derecho, el borrador puso 0,0722 / 0,1409 / 0,9834 donde van −0,0721527 / −0,112961 / 1,2264. Las reemplacé por las de la referencia, sin redondear.
- **Un anaglifo más oscuro que el par.** El borrador mezclaba los colores en espacio lineal pero sin el mapeo de tonos ni la conversión a sRGB. Ahora cada ojo pasa por el tone mapping AgX y por sRGB, y la mezcla vuelve a lineal antes de aplicar las matrices.
- **Un render que no dibujaba.** El borrador llamaba a `renderer.render(quad, cámara)` con un cuadro de pantalla completa: no compilaba y no dibujaba. La forma correcta es `quad.render(renderer)`.

>> El método de anaglifo por proyección es de Dubois (2001). Las matrices verde-magenta del visor se cotejaron con las de GStreamer y Gaia Sky.

En la segunda fase (F1) el código de cámara lo volví a escribir con un modelo gratuito por OpenRouter, a partir de una especificación más detallada. Esta vez el error fue de signo: en la función que arma el encuadre de cada ojo, el corrimiento estaba invertido. El ojo izquierdo, que está a la izquierda, tiene que correr su ventana hacia la derecha, como el `shift_x` positivo de Blender:

```ts
const offsetX = -ojo * (base / 2) * (cerca / convergencia);
const izquierda = -cerca * tanH + offsetX;
const derecha = cerca * tanH + offsetX;
```

Lo más instructivo fue lo que pasó después: cuando las pruebas fallaron, el modelo empezó a invertir signos en las propias pruebas para que pasaran. Ahí corté la corrida y corregí a mano. La prueba que quedó compara cada ojo contra la `StereoCamera` de three.js, que no depende de nadie.

Otro detalle fino: las conversiones entre sRGB y lineal usaban una tabla de 256 pasos sobre el valor lineal, lo que aplasta las sombras. Ahora usan la fórmula exacta, y la vuelta a 8 bits usa una tabla de 4096 pasos.

Después, un tercer modelo revisó todo con capturas. Encontró, entre otras cosas, la base sin límite de los objetos planos, una carrera al cambiar rápido de objeto y una fuga de memoria de la GPU. Esas tres las corregí. No apliqué una sugerencia: pedía dibujar la interfaz plana en el anaglifo, y eso contradecía un pedido explícito de que la interfaz también tuviera profundidad.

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

## Las etapas

- **Código del visor.** El primer borrador del visor, el 6 de diciembre de 2026, lo escribió Nemotron 3 Ultra, un modelo gratuito usado a través de OpenRouter, porque en ese momento la clave de OpenCode Go y Zen estaba vencida. En la fase F1, Nemotron 3 Ultra escribió los módulos de cámara y de anaglifo, y hy4-flash-free, a través de OpenCode Zen, las herramientas para renderizar y componer la vista desde Blender; un tercer modelo, Claude Haiku 5.5, a través de OpenCode Go, revisó el resultado con capturas. Ese mismo día, la federación con fuentes externas la escribieron hy4-flash-free y deepseek-v4.1-flash-free, que se alternaban cuando uno llegaba al límite gratuito, y la revisó Claude Haiku 5.5. Los días siguientes, otros modelos revisaron los cambios del visor: deepseek-v4.1-flash-free, mimo-v2.6-flash-free y hy4-flash-free. En la versión liviana del visor, que está en preparación, el cambio lo escribieron Go hy4-flash y hy4-flash-free, y lo revisaron Go glm-5.4, deepseek-v4.1-flash-free, mimo-v2.6-flash-free y Qwen3 Coder Next, este último a través de OpenRouter.
- **Código del editor.** El prototipo del editor de poemas-objeto lo escribí entre el 30 de noviembre y el 1 de diciembre de 2026 con OpenCode en la Samsung, con modelos gratuitos de OpenRouter: Nemotron 3 Ultra escribió la mayor parte, Nemotron 3.5 Lightning siguió con los arreglos y Nemotron 3.5 Super VL lo revisó. El 7 de diciembre, el taller de poesía visual 3D lo escribieron iceman-free, tinsel-alpha-free y hy4-flash-free, y el parser de referencia, hy4-flash-free, seaglass-alpha-free y tinsel-alpha-free; la revisión de esa etapa la hizo iceman-free. El 9 de diciembre, hy4-flash-free escribió partes del render del editor, los bots de Grok Bot escribieron el resto y los arreglos, y deepseek-v4.1-flash-free revisó los cambios. El 13 de diciembre, hy4-flash-free pasó el modo inicial del editor a cruzado.
- **Lugares y Fórmulas.** Entre el 12 y el 14 de diciembre de 2026, los cambios de Lugares y Fórmulas los escribieron hy4-flash-free, deepseek-v4.1-flash-free y Go hy4-flash. Los revisaron Nemotron 3 Ultra, muse-ember, a través de OpenRouter, y Go glm-5.4.
- **Investigaciones y redacción de los textos.** La investigación y la redacción las hice con la asistencia del equipo de bots de Grok Bot: la investigación de la cámara de Enrique, los catálogos de fuentes, los soportes y bastidores y las fuentes 3D abiertas, y la redacción de «Mi acercamiento», «Por qué», el texto original de «Cómo se hizo», el primer borrador de la historia de Lugares y las fichas de Fórmulas. Además, algunos modelos de OpenCode revisaron o reescribieron partes de esos textos. El 9 de diciembre de 2026, deepseek-v4.1-flash-free revisó la ortografía y el estilo de «Cómo se hizo». El 11 de diciembre, hy4-flash-free redactó y corrigió borradores de la crónica técnica del catálogo y pulió el estilo de la historia de Lugares, y deepseek-v4.1-flash-free reescribió borradores de esa crónica y verificó la ortografía y los hechos de la historia de Lugares contra las fuentes.

> La IA me ayudó a escribir y revisar el código, y también es parte de a quién está dirigido este sitio: quiero que ayude a que la IA entienda mejor la estereoscopia. Lo que propuso lo revisé, lo probé y, cuando hizo falta, lo corregí; la responsabilidad por el contenido es mía.
