# Inventario de terceros de Sendero Vivo

Este documento es para entregar al Acueducto con el prototipo. Lista todo lo que la app usa y no hicimos nosotros, con su versión, su licencia, de dónde salió y dónde está en el repositorio. `docs/` queda bloqueada en la web (la tanda 1 de seguridad lo hizo en `functions/_middleware.js`): estos documentos no se publican con la app.

Se armó el 28/11/2026 sobre el árbol de `dev/juan-urrego`. Lo del recorrido 360 (carpeta `v2/`, rama `dev/v2-panoramas`) se tomó de esa rama (`9daeb487`) y entra al árbol de la app con la integración. Cada dato sale de un archivo del repositorio que se nombra al lado; lo que no está documentado en ninguno se dice como tal y no se completa.

## 1. Librerías y tipografías

| Pieza | Versión | Licencia | Origen | Dónde está |
|---|---|---|---|---|
| model-viewer | 4.0.0 | Apache 2.0 | `https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js` (955.556 bytes); el texto de la licencia sale de `https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/LICENSE` | `assets/vendor/model-viewer/4.0.0/`; esta versión mete un bloque `<style>` en su shadow root y la política de contenido de `_headers` lo permite por su huella (`style-src` y `style-src-elem`), así que al cambiar de versión hay que recalcularla |
| three.js dentro de model-viewer | revisión 169 (la constante `REVISION` del archivo) | MIT (la cabecera del propio archivo dice «Copyright 2010-2024 Three.js Authors, SPDX-License-Identifier: MIT») | viene empaquetado dentro de `model-viewer.min.js` | `assets/vendor/model-viewer/4.0.0/model-viewer.min.js` |
| three.js del recorrido 360 | 0.187.0 | MIT | registro de npm, copiado sin cambios el 27/11/2026 (`v2/vendor/LEEME.md`): `three.module.js`, `three.core.js` y, de `examples/jsm`, `GLTFLoader.js`, `BufferGeometryUtils.js` y `SkeletonUtils.js` | `v2/vendor/three/` (con su `LICENSE`), en la rama `dev/v2-panoramas` |
| Font Awesome Free | 6.5.1 | iconos CC BY 4.0, fuentes SIL OFL 1.1 y código MIT (así lo declara la cabecera de `all.min.css`) | https://fontawesome.com | `assets/vendor/fontawesome/` |
| Fredoka | v17 de Google Fonts, fuente variable (pesos 600 y 700) | SIL Open Font License 1.1 | `https://fonts.gstatic.com/s/fredoka/v17/…` (bloques latin y latin-ext); licencia de `https://raw.githubusercontent.com/google/fonts/main/ofl/fredoka/OFL.txt` | `assets/fonts/fredoka-latin.woff2`, `fredoka-latin-ext.woff2`, `OFL-Fredoka.txt`; se declaran en `styles/fuentes.css` |
| Nunito | v32 de Google Fonts, fuente variable (pesos 400 y 700) | SIL Open Font License 1.1 | `https://fonts.gstatic.com/s/nunito/v32/…` (bloques latin y latin-ext); licencia de `https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/OFL.txt` | `assets/fonts/nunito-latin.woff2`, `nunito-latin-ext.woff2`, `OFL-Nunito.txt`; se declaran en `styles/fuentes.css` |
| Tailwind CSS | 3.4.17 (el comando de `tailwind.config.js` fija `npx tailwindcss@3.4.17`) | MIT | herramienta de compilación: solo genera `styles/tailwind.css`, no se publica como librería | `tailwind.config.js`, `tailwind.in.css` y el resultado `styles/tailwind.css` |
| Depth Anything V2 Small | modelo `depth-anything/Depth-Anything-V2-Small-hf` de Hugging Face | Apache 2.0 | se usó una sola vez para calcular las profundidades de las fotos 360 (`scripts/v2-panoramas/profundidad.py`, en la rama `dev/v2-panoramas`); el modelo no se publica con la app, solo sus resultados | `v2/` (rama `dev/v2-panoramas`) |

Huella sha256 de lo que se bajó para la tanda 2 de seguridad (el 28/11/2026, con el permiso escrito de Juan), con su tamaño en bytes:

| Archivo | Bytes | sha256 |
|---|---|---|
| `model-viewer.min.js` | 955556 | `774edda21e1be2a0934e460ca5943af1fe3f88da130a9f98bd6a9d611576cacf` |
| `LICENSE` de model-viewer | 11358 | `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` |
| `fredoka-latin.woff2` | 29732 | `99d6c78e043710d4f83ed90716779798b7b04eb690f73e0ad0e8f32d1f0e98c2` |
| `fredoka-latin-ext.woff2` | 4576 | `18a1723c878c0d8acc2e45a108fd62fbb976e408337804afa2908982fac13e2a` |
| `nunito-latin.woff2` | 39128 | `ba344451eab25b217a165363b1982048a5e5830a0daf36577973955a04cac793` |
| `nunito-latin-ext.woff2` | 35588 | `2c8d792869818ecb253a46bc3c63c7013df7aac2f69291c3c85e5cdc94160960` |
| `OFL-Fredoka.txt` | 4388 | `5c9e7eee5c6b25f4b05b8d53b2e470ea4962f9ced742d044a98f7d95d1375bab` |
| `OFL-Nunito.txt` | 4385 | `580df76c95a1ec5ab878ceb25bb3d85c6a076804e9c970c8c6972aea775fdf65` |

El archivo `model-viewer.min.js` conoce por defecto dos direcciones de `www.gstatic.com` (los decodificadores Draco 1.5.6 y el transcodificador Basis), pero solo las pide si un modelo usa compresión Draco o texturas KTX2. Ninguno de los 86 modelos `.glb` de `assets/models/` las usa (se revisó la lista `extensionsUsed` de cada uno: solo traen `KHR_materials_clearcoat` y `KHR_materials_specular`), y en la pestaña de red de la carcasa, con las 26 fichas con su modelo abiertas, no hubo ningún pedido fuera del propio origen.

## 2. Cantos de aves y sonidos

### 2.1 Cantos de las fichas y del audio espacial

Son los once cantos que usa la app. Se confirmaron campo por campo contra tres fuentes: `birdCallUrl` y `audioCredit` de cada punto en `config/pois.json`; `sources` de `config/soundscape.json` (el archivo derivado que suena en el recorrido); y la tabla «Versiones para el audio espacial» de `assets/audio/Audios Pajaros/CREDITOS_Y_LICENCIAS.md`, que dice de qué original sale cada derivado y con qué licencia. Resultado: **0 diferencias** en los once (el original que declara la tabla es el que apunta `pois.json`, la licencia es la misma en los dos sitios y los archivos existen), y **ninguno es NC ni le falta crédito**: hay un CC0, ocho CC BY y dos CC BY-SA.

| Especie | Autor y lugar | Fuente | Licencia | Enlace | Archivo de la ficha (`assets/audio/Audios Pajaros/`) | Archivo del audio espacial (`assets/audio/espacial/`) |
|---|---|---|---|---|---|---|
| Colibrí chillón | Henrry, El Carmen, Trujillo, Venezuela | iNaturalist, observación 413336398 | CC BY 4.0 | https://www.inaturalist.org/observations/413336398 | `Colibri-Chillon_1.mp3` | `colibri-chillon.mp3` |
| Golondrina plomiza | Niels Krabbe, laguna del Tambo, cordillera de los Llanganates, Tungurahua, Ecuador | xeno-canto XC242905 | CC BY-SA 4.0 | https://xeno-canto.org/242905 | `Golondrina-plomiza-Orochelidon-murina-XC242905.mp3` | `golondrina-plomiza-xc.mp3` |
| Aguililla de Swainson | Bob Lefebvre, Calgary, Alberta, Canadá | iNaturalist, observación 393866214 | CC0 1.0 | https://www.inaturalist.org/observations/393866214 | `Aguililla-de-Swainson_1.mp3` | `aguililla-de-swainson.mp3` |
| Copetón | Cristiane Colodel, Ipiranga, Paraná, Brasil | iNaturalist, observación 412305713 | CC BY 4.0 | https://www.inaturalist.org/observations/412305713 | `Copeton RIGG_1.mp3` | `copeton.mp3` |
| Tucán andino celeste | Christoph Moning, Riosucio, Caldas, Colombia | iNaturalist, observación 158154192 | CC BY 4.0 | https://www.inaturalist.org/observations/158154192 | `Tucan RIGG_1.mp3` | `tucan-andino.mp3` |
| Carpintero candela | Andrés Ramírez-Barrera, Tibasosa, Boyacá, Colombia | iNaturalist, observación 55966590 | CC BY 4.0 | https://www.inaturalist.org/observations/55966590 | `Carpintero candela Colaptes rivolii_2.mp3` | `carpintero-candela.mp3` |
| Cucarachero rufo | Nicolás Baresch Uribe, San Francisco, Cundinamarca, Colombia | iNaturalist, observación 257479477 | CC BY 4.0 | https://www.inaturalist.org/observations/257479477 | `Cucarachero-rufo-Cinnycerthia-Unirufa_1.mp3` | `cucarachero-rufo.mp3` |
| Pibí ahumado | Henrry, Mosquey, Trujillo, Venezuela | iNaturalist, observación 413340061 | CC BY 4.0 | https://www.inaturalist.org/observations/413340061 | `Pibí-ahumado-Contopus-fumigatus_1.mp3` | `pibi-ahumado.mp3` |
| Saltapared común | Celso Henrique Varela Rios, Campinas, São Paulo, Brasil | iNaturalist, observación 413756938 | CC BY 4.0 | https://www.inaturalist.org/observations/413756938 | `Saltapared-Común-Sureño-Troglodytes-musculus_1.mp3` | `saltapared-comun.mp3` |
| Vireo ojirrojo | Jorge I. Merchán Mayorga, Quinta de San Pedro Alejandrino, Santa Marta, Magdalena, Colombia | iNaturalist, observación 138057534 | CC BY-SA 4.0 | https://www.inaturalist.org/observations/138057534 | `Vireo-ojirrojo-Vireo-olivaceus-Colombia_1.mp3` | `vireo-ojirrojo-co.mp3` |
| Atlapetes nuquipálido | Nicolás Baresch Uribe, Facatativá, Cundinamarca, Colombia | iNaturalist, observación 112829169 | CC BY 4.0 | https://www.inaturalist.org/observations/112829169 | `Atlapetes-nuquipalido-Atlapetes-pallidinucha_1.mp3` | `atlapetes-nuquipalido.mp3` |

Los dos CC BY-SA obligan a compartir las versiones derivadas con la misma licencia: el archivo derivado de cada uno (el mono normalizado de `assets/audio/espacial/`) queda bajo CC BY-SA 4.0. El cusumbo andino no tiene canto en la app: sus únicas grabaciones son NC o con todos los derechos reservados (`CREDITOS_Y_LICENCIAS.md`).

### 2.2 Ambiente y sonidos del recorrido

| Archivo | Uso | Autoría y licencia | Estado |
|---|---|---|---|
| `assets/audio/AudioPrueba.mp3` | ambiente del recorrido (`ambienceUrl` en `config/soundscape.json`) | David Beltrán, del equipo Sendero Vivo; uso confirmado por Juan Urrego el 03/12/2026 | con autoría y uso confirmados (`assets/CREDITOS.md`) |
| `v2/sonidos/pasos-tierra-1.mp3` y `pasos-tierra-2.mp3` | pasos del recorrido 360 | Mixkit, «Footsteps in woods loop» (efecto 533), https://mixkit.co/free-sound-effects/footsteps/, Mixkit Sound Effects Free License (uso comercial permitido, sin atribución obligatoria), https://mixkit.co/license/#sfxFree | con crédito (`v2/sonidos/CREDITOS.md`) |
| `v2/sonidos/viento-cumbre.mp3` | viento de la cumbre | Mixkit, «Wind in the top of the mountain» (efecto 1267), https://mixkit.co/free-sound-effects/wind/, Mixkit Sound Effects Free License, https://mixkit.co/license/#sfxFree | con crédito |
| `v2/sonidos/pasos-tablas.mp3` | pasos sobre los puentes de madera | Pixabay, «FOOTSTEPS ON WOOD BRIDGE» (sonido 99382) de freesound_community, https://pixabay.com/sound-effects/household-footsteps-on-wood-bridge-99382/, Pixabay Content License (uso comercial permitido, sin atribución obligatoria), https://pixabay.com/service/license-summary/ | con crédito |

### 2.3 Audios que están en el repositorio y la app no usa

El repositorio no trae ningún audio con licencia no comercial (NC) ni sin crédito que la app no use. Queda un solo par sin uso, con su crédito:

| Archivo | Licencia o crédito | Estado |
|---|---|---|
| `assets/audio/Audios Pajaros/Nuca-Blanca-RIGG_1.mp3` y `assets/audio/espacial/colibri-nuca-blanca.mp3` | CC BY 4.0 (`CREDITOS_Y_LICENCIAS.md`) | con crédito; ningún punto los usa |

## 3. Narraciones

Las 26 narraciones de las fichas (`assets/audio/narracion/poi-<id>.mp3`, una por punto) son voz sintética generada con Gemini TTS, de Google. Los textos que se leen están en los 26 archivos `assets/audio/narracion/poi-<id>.txt`, que son también la transcripción de la ficha.

## 4. Ilustraciones

Las ilustraciones (portada, íconos de especie, selector de senderos, pantalla de carga, cierre y cabeceras de álbum y Bitácora) salieron de Kling el 27/11/2026, con la cuenta Pro de Juan Urrego. Las imágenes son de Gemini 3 Pro Image y la animación de la portada es de Kling Video 4.0 (`assets/ilustraciones/LEEME.md`, que además lista archivo por archivo). La referencia de estilo fue la variante 4 de la portada, la que eligió Juan. Términos de uso en revisión por el equipo.

Kling conserva una licencia no exclusiva sobre lo generado, así que el Acueducto no puede recibir exclusividad sobre las ilustraciones. La fuente son los Términos de Servicio Pagado de Kling, cláusula 3.1.2, versión del 10/10/2026, revisados por el gerente el 28/11.

## 5. Modelos 3D de las fichas

Los `.glb` de `assets/models/` salen del trabajo del equipo y de su carpeta compartida; el repositorio no registra licencias de terceros para ninguno. Quién hizo cada uno, según `assets/models/LEEME.md`, los `modelNote` de `config/pois.json` y `scripts/modelos/mejora/LEEME.md`:

| Modelos | Autoría |
|---|---|
| Diez objetos del sendero: tablero informativo, letrero de indicaciones, letrero del bosque alto andino, banca vieja, letrero del observatorio de aves, letrero de prohibido el paso, letrero del bosque andino y de pinos, letrero de servicios ambientales, silla rota y letrero flecha | Alberto Alemán, del equipo. Modelo y texturas de la carpeta compartida «Texturas - Sendero Vivo» (subcarpeta «Modelos glb»), copiados el 20/10/2026 sin tocar un byte (`assets/models/LEEME.md` trae el sha256 de cada uno). Las versiones de `v2/`, `v3/` y `v4/` son trabajo del equipo sobre esos originales, hecho en Blender 4.5.1 LTS entre el 17 y el 27/11/2026 con los scripts de `scripts/modelos/mejora/` |
| Diez aves y el puente de madera | Felipe Acevedo, del equipo, confirmado por Juan Urrego el 03/12/2026. Versiones trabajadas por el equipo en Blender a partir de los `.glb` de la carpeta compartida «Modelos glb» (subcarpetas «Aves» y «Puntos de interes»), con el mismo proceso; la golondrina plomiza se convirtió a GLB desde su archivo de Maya sin Maya, con un proceso propio del equipo (`scripts/modelos/extraer_mb.py` y `ensamblar_glb.py`). Los once puntos traen su `modelNote` en `config/pois.json` |
| Helecho arborescente, aliso, cusumbo y pino | Hechos por código por el equipo el 27/11/2026 (`scripts/modelos/mejora/sv_flora.py` y `sv_cusumbo.py`); no hay original de nadie |
| Carpintero candela | Armado por el equipo el 27/11/2026 (`scripts/modelos/mejora/sv_nuevos.py`) sobre el cuerpo posado del pibí ahumado de Felipe Acevedo, pintado como *Colaptes rivolii* y con el pico alargado |

## 5 bis. Altitudes de las fichas

El rango de altitud que muestran seis fichas (`altitudeRange` en `config/pois.json`) es el mínimo y el máximo de los registros de GBIF que traen altitud dentro del borde oriental de Bogotá (latitud 4,55 a 4,85 y longitud -74,06 a -73,98), redondeados a decenas hacia afuera. La ficha cita la fuente solo como texto (`altitudeSource`), porque la app no lleva enlaces externos; las consultas completas son estas.

| Punto | Rango | Registros | Taxón en GBIF | Consulta |
|---|---|---|---|---|
| Colibrí chillón | 2.550 – 3.350 msnm | 286 | Colibri coruscans, https://www.gbif.org/species/5228474 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=5228474 (01/12/2026) |
| Golondrina plomiza | 2.560 – 2.950 msnm | 106 | Orochelidon murina (en el backbone de GBIF figura como Notiochelidon murina), https://www.gbif.org/species/2489177 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=2489177 (01/12/2026) |
| Helecho arborescente | 2.560 – 3.310 msnm | 20 | género Cyathea, https://www.gbif.org/species/2650273 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=2650273 (28/11/2026) |
| Aliso | 2.500 – 3.160 msnm | 55 | Alnus acuminata, https://www.gbif.org/species/2876131 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=2876131 (28/11/2026) |
| Cusumbo | 2.560 – 3.100 msnm | 10 | Nasuella olivacea (en el backbone de GBIF figura como Nasua olivacea), https://www.gbif.org/species/8618720 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=8618720 (28/11/2026) |
| Pino | 2.540 – 3.220 msnm | 47 | género Pinus, https://www.gbif.org/species/2684241 | https://api.gbif.org/v1/occurrence/search?country=CO&decimalLatitude=4.55,4.85&decimalLongitude=-74.06,-73.98&elevation=1000,5000&taxonKey=2684241 (28/11/2026) |

Las demás aves no muestran altitud porque su ficha la tiene vacía, y el puente queda por completar: no hay una altitud medida para él.

## 6. Fotos, escenas y luz

| Pieza | Autoría y licencia |
|---|---|
| Fotos 360 del recorrido de Santa Ana (`v2/panoramas/`, rama `dev/v2-panoramas`) | Propias del equipo: la subida del 07/10/2026 a las 12:53, una foto cada 5 o 6 s de caminata (`v2/datos/resumen.json`) |
| `assets/portada-mirador.webp` y `portada-mirador-movil.webp` | Foto del mirador de la Cumbre tomada con un celular en la salida de campo del equipo (`assets/CREDITOS.md`) |
| `assets/fondos/entorno-ave-cumbre.webp`, `entorno-ave-tramo1.webp`, `entorno-ave-tramo2.webp` y sus versiones `-2048` | Panorámicas del equipo, sacadas de la escena del sendero que el equipo reconstruyó (`assets/CREDITOS.md`) |
| `assets/entorno/luz-bosque.hdr` | HDRI «forest» que trae Blender 4.5 entre sus luces de estudio, de Greg Zaal a partir de «ninomaru_teien» de Poly Haven, licencia CC0, convertido a 512 por 256 px (`assets/CREDITOS.md`) |
| `design/figma/hero-bg.webp` y `design/figma/quebrada-cascada.webp` | Material interno de diseño, sin publicar (la carpeta `design/` responde 404 en la web) y sin crédito: no están en la app y solo los lee `scripts/generate-figma-master.js`. Si el Acueducto recibe la carpeta `design/`, hay que decir de dónde salieron |

El escenario Gaussian (reconstrucciones 3D del sendero) ya no forma parte de la app: queda solo en la rama `respaldo/gaussian-28-11`.
