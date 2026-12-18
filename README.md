# estereoscopIA

**Site:** https://futuromante.github.io/estereoscop-ia/

Open catalogs of 3D objects (telescopes, molecules, fossils, mountains) seen with both eyes, the way old stereoscopic cards were viewed. Every object can be viewed flat, in parallel view, in cross-eyed view, or as a red-cyan anaglyph (red on the left eye).

*The site is in Spanish, with the interface also in English. En castellano: ver [LEEME.md](LEEME.md).*

## What it is for

A huge number of three-dimensional objects have been digitized and released under open licenses by museums, space agencies and scientific archives, but they are almost always viewed on a flat screen. estereoscopIA gathers them and brings them to the public in stereo, using artificial intelligence to help write and review the code that makes that work repeatable: reading each format, normalizing size and orientation, computing eye separation and depth, and building the stereo pair.

It is a personal project by Gabriel Alejandro Chapunov. It began in his work as coordinator of the Space and Nuclear Studies Group (GEEyN) of the Institute of International Relations (IRI-UNLP), as a tool for teaching space technology and astronomy with real objects. It is not an official publication of IRI-UNLP.

This site has a pedagogical purpose — to help people, and AI, understand stereoscopic vision better; the use of AI in building it is spelled out in the declaration at [`#/bibliografia#declaracion-ia`](https://futuromante.github.io/estereoscop-ia/#/bibliografia#declaracion-ia), and new commits follow the `Assisted-by: OpenCode:<model>` convention (or the equivalent from whichever tool assisted).

## What is on the site

- **Portal**: the Chandra X-ray Observatory (Smithsonian Open Access, CC0) in stereo, and the viewing-mode selector that applies to the whole site.
- **Mi acercamiento a la estereoscopía** (My path to stereoscopy): the family story behind the project, with Enrique Chapunov, Betty Kerlleñevich and the TDC Stereo Colorist II camera, with sources.
- **Visor 3D** (3D viewer): 15 objects from open catalogs to rotate and view in all four modes, each with its author, license and source.
- **Visores y soportes** (Viewers and media): a timeline of viewers and 25 families of stereoscopic media, from the daguerreotype to slide mounts.
- **Editor**: object-poems in stereo, letter by letter (the CONSTELACIÓN workshop).
- **Cómo se hizo** (How it was made) and **Por qué** (Why): the technical chronicle of the viewer and the reason for the project.
- **Bibliografía** (Bibliography): the site's references.

## Repository contents

| Folder or file | What it is |
|---|---|
| `index.html`, `js/`, `css/` | The site: native ES modules, no build step, hash routing. |
| `js/estereo/` | The `<estereo-vista>` web component and the stereo logic (parallel off-axis cameras, Dubois anaglyph). |
| `contenido/es/` | Long texts in Markdown (Spanish). |
| `datos/` | Portal, viewer and bibliography data (JSON). |
| `visor/` | The lightweight 3D viewer (separated assets and the 15 standalone models in `visor/catalogo/modelos/`). |
| `editor/` | The CONSTELACIÓN editor as a single file. |
| `modelos/`, `img/` | The Chandra model, logos and site images. |
| `vendor/three/`, `fuentes/` | three.js and the fonts, with their licenses. |
| `pruebas/` | Test page for the `<estereo-vista>` component. |

## Run it locally

```bash
python3 -m http.server 8000     # in this folder
# open http://localhost:8000/
```
It does not work from `file://`: ES modules and `fetch` need a server.

## Licenses

- Code: MIT ([LICENSE](LICENSE)). three.js: MIT ([vendor/three/LICENSE](vendor/three/LICENSE)).
- Texts by Gabriel Alejandro Chapunov: already published contents under CC BY 4.0, new own texts under CC BY-SA 4.0 ([LICENSE-CONTENT](LICENSE-CONTENT)).
- Photo of the TDC Stereo Colorist II camera: Gabriel Chapunov, CC BY 4.0.
- Places: the local search index is derived from GeoNames (CC BY 4.0); online search uses Nominatim and, as a fallback, Photon by komoot, both with data © OpenStreetMap contributors (ODbL 1.0); elevation comes from Terrain Tiles (Terrarium) with each provider's attribution. Asteroid models come from NASA 3D Resources (no copyright, according to its README) and are downloaded on request; Sketchfab models are only linked, each with its own license.
- `datos/formulas/indice.json`: Wikidata data under CC0 1.0. Today Wikidata, Wikipedia, MathWorld and OEIS are linked; DLMF, zbMATH and MacTutor are registered for future links, without copying their texts: they show the identifier and the link, with the license or terms declared in `datos/formulas/fuentes.json`. MacTutor and OEIS allow adaptation with full citation and attribution (CC BY-SA 4.0) (MacTutor, except its Extras pages).
- Photos in the gallery of «Visores y soportes» (`img/visores/`): each keeps its own license and author, credited in its ficha and listed in `datos/visores-galeria.json` (for example, ficha 18 is CC BY-SA 4.0 and GFDL). The diagrams in `img/visores/esquemas/` are drawings made for this project.
- Third-party 3D objects keep their own license, shown on their card. The Chandra Observatory is CC0 1.0 (Smithsonian Open Access); CC0 does not grant use of logos or trademarks, and neither NASA nor the Smithsonian endorses this site.
- Fonts (Source Serif 4, Inter, JetBrains Mono): SIL Open Font License 1.1.

## Contact

On X: [@futuromante](https://x.com/futuromante).
