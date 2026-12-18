---
titulo: Por qué
---

# Por qué estereoscopIA

Hay en el mundo una cantidad enorme de objetos tridimensionales que ya están digitalizados y publicados con licencias abiertas. Proteínas y virus modelados átomo por átomo. Superficies que salen de una fórmula matemática. Naves, sondas y telescopios que las agencias espaciales liberan para que cualquiera los descargue. Piezas arqueológicas y fósiles escaneados por museos. Relieves topográficos, montañas enteras, datos del clima convertidos en volumen. Todo eso está ahí, disponible, pero casi siempre se mira en una pantalla plana, como si fuera una foto más.

La estereoscopía —mostrar a cada ojo una imagen apenas distinta para que el cerebro reconstruya la profundidad— existe desde hace casi dos siglos. Lo que nunca tuvo fue un camino sencillo para llegar a esos catálogos. Cada fuente publica en su formato, con su escala, su orientación y su licencia; armar un buen par estéreo de cada objeto exige ubicar dos cámaras, calcular cuánta separación soporta la vista sin cansarse y revisar que el resultado se pueda fusionar. Hacerlo a mano, objeto por objeto, no escala. Por eso esos catálogos quedaron fuera del alcance de la estereoscopía.

>> La primera descripción del estereoscopio es de Wheatstone (1838).

Este sitio nace de una idea simple: reunir esos catálogos abiertos y acercarlos al público en estéreo, aprovechando lo que hoy permite la inteligencia artificial.

## De dónde sale

La iniciativa es personal y empezó en mi trabajo como coordinador del Grupo de Estudios Espaciales y Nucleares (GEEyN) del Instituto de Relaciones Internacionales de la Universidad Nacional de La Plata. Buscaba una herramienta para enseñar tecnología espacial y astronomía con objetos reales: los modelos 3D que liberan las agencias espaciales y los museos. Un telescopio en órbita, un avión cohete o un módulo de una estación se entienden de otra manera cuando se los puede girar y, sobre todo, cuando se los ve con volumen, con la distancia entre una antena y un panel solar a la vista.

>> El primer objeto del portal es el Observatorio de rayos X Chandra, en un modelo que el Smithsonian publica con licencia CC0 (Smithsonian Astrophysical Observatory, s. f.).

A partir de ahí la pregunta se ensanchó. Si funciona con un telescopio, ¿por qué no con una proteína, con una superficie matemática, con un fósil o con una montaña? La técnica es la misma: dos cámaras paralelas, una separación calculada y una forma de mirar. Lo que cambia es la fuente.

## Qué hace la inteligencia artificial acá

La inteligencia artificial no inventa los objetos ni sus datos: esos vienen de los catálogos, con su autor y su licencia. Lo que sí hace es ayudar a escribir y revisar el código que vuelve repetible todo el trabajo que antes era artesanal. Ese código lee cada formato, normaliza el tamaño y la orientación, calcula para cada vista la separación entre los ojos y la profundidad máxima, y arma el par en paralelo, en cruzado o en anaglifo.

Ese código se revisa, se prueba y se mide. Cuando un modelo propone algo que no funciona, se corrige y queda escrito; la crónica de [Cómo se hizo](#/como-se-hizo) cuenta esos errores con la misma atención que los aciertos.

>> Las reglas de disparidad y la mezcla de anaglifos siguen fuentes publicadas: Dubois (2001) para los anaglifos; Lambooij et al. (2009) y Hoffman et al. (2008) sobre la fatiga visual.

## Decisiones y descartes

Hay decisiones que tomé al diseñar el sitio y descartes que hice a propósito; conviene que estén dichos acá.

Lo primero es la forma: estereoscopIA es un sitio estático, sin servidor propio, sin cuentas de usuario y sin base de datos. Descarté el registro y el login porque para mirar en estéreo no hace falta identificarse, y un servidor habría sumado mantenimiento y puntos de falla sin sumar nada para quien entra. El navegador carga los datos, los modelos y los textos, y con eso alcanza.

Lo segundo es la fuente: solo uso catálogos públicos y licencias abiertas que se pueden leer y verificar. Antes de sumar un objeto reviso de dónde sale y con qué licencia se publicó; si la licencia no se entiende con claridad, el objeto no entra, por buena que sea la pieza. Preferí perder objetos antes que publicar alguno con la licencia en duda.

Lo tercero es el alcance: además del visor, decidí publicar el editor tridimensional de texto y las secciones de Lugares y Fórmulas, cada uno con su manera de mirar en estéreo. Descarté dejarlos como anuncios sin publicar: lo que aparece en el sitio está funcionando, y cada uno se puede probar ahí mismo.

Y lo último es el propósito, que también es mío: este sitio es un intento pedagógico. Lo hago para enseñar tecnología espacial y astronomía con objetos reales, para que quien nunca tuvo un visor estereoscópico en la mano pueda mirar en estéreo, y para ayudar a que la IA entienda mejor la estereoscopia. Ninguna de estas decisiones cambia el origen de los datos: siguen siendo de sus autores y de sus catálogos, con sus licencias.

## Para quién es

Es para el público en general: para estudiantes, docentes y curiosos que nunca tuvieron un visor estereoscópico en la mano, y para quienes sí lo tuvieron y quieren volver a mirar así. Por eso el sitio ofrece varias formas de ver: en plano, para quien no quiere o no puede fusionar; en paralelo y en cruzado, sin ningún accesorio; y en anaglifo, con lentes rojo-cian. Los textos largos se leen siempre en plano. El estéreo queda para los objetos, las ilustraciones y los títulos, donde suma.

También es para enseñar. Un modelo bien elegido, con su ficha completa —qué es, quién lo hizo, de dónde sale y con qué licencia—, puede abrir una clase de tecnología espacial o de astronomía mejor que muchas diapositivas.

## Una aclaración necesaria

estereoscopIA es una iniciativa personal. No es una publicación oficial del Instituto de Relaciones Internacionales de la Universidad Nacional de La Plata (IRI-UNLP) ni del GEEyN, aunque haya nacido de mi trabajo allí. Tampoco tiene relación con las agencias ni con los museos cuyos modelos muestra: ninguno de ellos respalda este sitio.

Cada objeto conserva la licencia que le dio su fuente, indicada en su ficha. Si una licencia no se puede leer con claridad, el objeto no entra.

---

*Gabriel Chapunov*
