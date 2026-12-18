# estereoscopIA

**Sitio:** https://futuromante.github.io/estereoscop-ia/

Catálogos abiertos de objetos 3D —telescopios, moléculas, fósiles, montañas— vistos con los dos ojos, como se miraban las viejas tarjetas estereoscópicas. Cada objeto se puede mirar en plano, en visión paralela, en visión cruzada o en anaglifo rojo-cian (rojo en el ojo izquierdo).

*English: see [README.md](README.md).*

## Para qué es

Hay una cantidad enorme de objetos tridimensionales digitalizados y publicados con licencias abiertas por museos, agencias espaciales y archivos científicos, pero casi siempre se miran en una pantalla plana. estereoscopIA los reúne y los acerca al público en estéreo, con ayuda de la inteligencia artificial para escribir y revisar el código que vuelve repetible ese trabajo: leer cada formato, normalizar tamaño y orientación, calcular la separación entre los ojos y la profundidad, y armar el par.

Es una iniciativa personal de Gabriel Alejandro Chapunov. Empezó en su trabajo como coordinador del Grupo de Estudios Espaciales y Nucleares (GEEyN) del Instituto de Relaciones Internacionales (IRI-UNLP), buscando una herramienta para enseñar tecnología espacial y astronomía con objetos reales. No es una publicación oficial del IRI-UNLP.

Este sitio tiene un propósito pedagógico: ayudar a que las personas —y también la IA— entiendan mejor la visión estereoscópica; el uso de IA en su construcción está declarado en la bibliografía ([#/bibliografia#declaracion-ia](https://futuromante.github.io/estereoscop-ia/#/bibliografia#declaracion-ia)), y los commits nuevos siguen la pauta `Assisted-by: OpenCode:<modelo>` (o la herramienta equivalente que haya intervenido).

## Qué hay en el sitio

- **Portal**: el Observatorio de rayos X Chandra (Smithsonian Open Access, CC0) en estéreo y el selector de modo, que vale para todo el sitio.
- **Mi acercamiento a la estereoscopía**: la historia familiar detrás del proyecto, con Enrique Chapunov, Betty Kerlleñevich y la cámara TDC Stereo Colorist II, con sus fuentes.
- **Visor 3D**: 15 objetos de catálogos abiertos para girar y mirar en los cuatro modos, cada uno con su ficha de autor, licencia y fuente.
- **Visores y soportes**: una cronología de visores y 25 familias de soportes estereoscópicos, del daguerrotipo a las monturas de diapositivas.
- **Editor**: poemas-objeto en estéreo, letra por letra (taller CONSTELACIÓN).
- **Cómo se hizo** y **Por qué**: la crónica técnica del visor y la razón del proyecto.
- **Bibliografía**: las referencias del sitio.

## Contenido del repositorio

| Carpeta o archivo | Qué es |
|---|---|
| `index.html`, `js/`, `css/` | El sitio: módulos ES nativos, sin compilación, rutas por hash. |
| `js/estereo/` | El componente `<estereo-vista>` y la lógica estéreo (cámaras paralelas off-axis, anaglifo de Dubois). |
| `contenido/es/` | Los textos largos en Markdown. |
| `datos/` | Datos del portal, del visor y la bibliografía (JSON). |
| `visor/` | El visor 3D liviano (activos separados y los 15 modelos sueltos en `visor/catalogo/modelos/`). |
| `editor/` | El editor CONSTELACIÓN en un solo archivo. |
| `modelos/`, `img/` | El modelo del Chandra, logos e imágenes del sitio. |
| `vendor/three/`, `fuentes/` | three.js y las tipografías, con sus licencias. |
| `pruebas/` | Página de prueba del componente `<estereo-vista>`. |

## Verlo en tu computadora

```bash
python3 -m http.server 8000     # en esta carpeta
# abrir http://localhost:8000/
```
Con `file://` no anda: los módulos ES y `fetch` piden un servidor.

## Licencias

- Código: MIT ([LICENSE](LICENSE)). three.js: MIT ([vendor/three/LICENSE](vendor/three/LICENSE)).
- Textos de Gabriel Alejandro Chapunov: los contenidos ya publicados, CC BY 4.0; los textos propios nuevos, CC BY-SA 4.0 ([LICENSE-CONTENT](LICENSE-CONTENT)).
- Foto de la cámara TDC Stereo Colorist II: Gabriel Chapunov, CC BY 4.0.
- Lugares: el índice local de búsqueda deriva de GeoNames (CC BY 4.0); la búsqueda en línea usa Nominatim y, como respaldo, Photon de komoot, ambos con datos © colaboradores de OpenStreetMap (ODbL 1.0); el relieve viene de Terrain Tiles (Terrarium) con la atribución de cada proveedor. Los modelos de asteroides son de NASA 3D Resources (sin copyright, según su README) y se descargan al pedirlos; los modelos de Sketchfab solo se enlazan, cada uno con su licencia.
- `datos/formulas/indice.json`: datos de Wikidata bajo CC0 1.0. Hoy se enlazan Wikidata, Wikipedia, MathWorld y OEIS; DLMF, zbMATH y MacTutor están registradas para enlaces futuros, sin copiar sus textos: se muestran el identificador y el enlace, con la licencia o los términos declarados en `datos/formulas/fuentes.json`. MacTutor y OEIS admiten adaptación con cita y atribución completas (CC BY-SA 4.0) (MacTutor, salvo sus páginas Extras).
- Fotos de la galería de «Visores y soportes» (`img/visores/`): cada una conserva su propia licencia y su autor, acreditados en su ficha y listados en `datos/visores-galeria.json` (por ejemplo, la ficha 18 es CC BY-SA 4.0 y GFDL). Los esquemas de `img/visores/esquemas/` son dibujos propios del proyecto.
- Objetos 3D de terceros: conservan su licencia, indicada en su ficha. El Observatorio Chandra es CC0 1.0 (Smithsonian Open Access); el CC0 no autoriza a usar logos ni marcas, y ni la NASA ni el Smithsonian respaldan este sitio.
- Tipografías (Source Serif 4, Inter, JetBrains Mono): SIL Open Font License 1.1.

## Contacto

En X: [@futuromante](https://x.com/futuromante).
