# Datos faltantes en el catálogo (quedaron en null o como «no declarado»; no se completan a ojo)

- estereoscopio_mattey: autor del escaneo 3D (no figura; objectRights dice «No Known Copyright Restrictions»).
- colgante_insecto_oro_cleveland: autor del escaneo 3D (ni la API Open Access ni la ficha del museo lo informan).
- colgante_insecto_oro_cleveland: artesano o taller individual (la API trae `creators` vacío; solo consta la cultura Coclé y la fecha 400–1100).
- colgante_insecto_oro_cleveland: el museo da «2,2 × 1,1 cm» en la leyenda y «ancho 2,2 · largo 2,4 · profundidad 1,1 cm» en las dimensiones desagregadas; el modelo mide 2,24 × 2,45 × 1,20 cm. Se usan las medidas desagregadas; no se informa cuál eje es «largo».
- aconcagua_andes_centrales: no se pudo leer la página del producto en LP DAAC (lpdaac.usgs.gov devuelve 403 a las descargas automáticas) ni el texto de cita de esa página. La cita usada sigue el formato que LP DAAC publicó para NASADEM_HGT (reproducido por fuentes secundarias) y coincide en autor, año, título y DOI con el registro DataCite del DOI y con la página de Earthdata; el registro CMR nombra como creador a «Sean Buckley». Falta confirmar en LP DAAC la redacción exacta vigente.
- aconcagua_andes_centrales: las teselas no vienen del sitio oficial de descarga (exige iniciar sesión en Earthdata) sino del espejo público de Microsoft Planetary Computer (mismo producto NASADEM_HGT v001); falta recompararlas con las de LP DAAC.

## Catálogo no comercial (estrategia v2)
- Está vacío a propósito: cada puntero necesita antes comprobar que la fuente responde con CORS (campo `cors_verificado`). Fuentes sin CORS (LDraw, NIH, Ryugu) no entran por ahora.
- Todavía no hay adaptadores por fuente (Smithsonian, Commons, Sketchfab): el puntero lleva a mano la URL del GLB. Pendiente: que `resolver(id)` la obtenga de la fuente.
- Solo se cargan GLB; otros formatos (OBJ, STL, PLY, 3DS, LDraw) esperan a los cargadores por formato.
