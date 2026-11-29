# Datos y privacidad de Sendero Vivo

Este documento es para entregar al Acueducto con el prototipo. Dice qué guarda la app en el navegador de quien la usa, qué no recoge y a qué dominios llama. Se armó el 28/11/2026 sobre el árbol de `dev/juan-urrego` y la carpeta `v2/` de la rama `dev/v2-panoramas`; cada afirmación nombra el archivo o la prueba de donde sale.

## 1. Lo que la app guarda en el navegador

Se buscaron todos los usos con `git grep -n -E "(local|session)Storage" -- index.html src styles` (carcasa) y la misma búsqueda sobre `v2/` de la rama de la versión 2, y se resolvieron las constantes que guardan los nombres de las claves. Son estas seis. Ninguna lleva el nombre, el correo ni ningún dato que identifique a la persona.

| Clave | Dónde | Para qué sirve | Qué guarda | Cuándo se borra |
|---|---|---|---|---|
| `sendero.audioMuted` | `localStorage` | Recordar si el visitante silenció el sonido. La escribe `src/controllers/Recorrido360.js` y la leen `src/controllers/ReproductorFicha.js` y `src/ui/shell.js`; el recorrido 360 recibe el valor de la carcasa | `true` o `false` | No caduca: se borra cuando la persona limpia los datos del sitio en su navegador |
| `sv_visit_checklist_state` | `localStorage` | Recordar qué casillas marcó en la lista «Antes de salir» de Preparar visita (`CHECKLIST_STORAGE_KEY` en `src/ui/shell.js`) | un objeto con el número de cada casilla y si está marcada | No caduca: se borra al limpiar los datos del sitio |
| `sv_onboarding_completed` | `localStorage` | Saber que ya vio el tutorial de la primera visita para no repetirlo (`src/ui/shell.js`) | `true` | No caduca: se borra al limpiar los datos del sitio |
| `sv_exploring` | `sessionStorage` | Saber que la visita está en curso para volver al recorrido si se recarga la pestaña (`src/ui/shell.js`) | `true` | Al cerrar la pestaña |
| `sv_ayuda_movimiento_plegada` | `sessionStorage` | Recordar si plegó el panel «Cómo moverte» (`src/ui/ayudaMovimiento.js`) | `1` o `0` | Al cerrar la pestaña |
| `sendero.v2.mudo` | `localStorage` | Lo mismo que `sendero.audioMuted`, pero solo cuando el recorrido 360 se abre solo, en `/v2/`, y no dentro de la app (`v2/audio.js`: dentro de la app el visor «no lee ni guarda su propio silencio») | `1` o `0` | No caduca: se borra al limpiar los datos del sitio |

## 2. Lo que la app no hace

- **No usa cookies.** Ni el código ni los archivos que se sirven las crean: no hay `document.cookie` en `index.html`, `src/`, `styles/` ni en el visor 360, y la respuesta de la página en Cloudflare Pages (`curl -sI` del 28/11/2026) no trae ninguna cabecera `Set-Cookie`.
- **No recoge datos personales.** No hay formularios que se envíen ni cuentas ni registro. Los campos de texto (el buscador del álbum) filtran en la propia página y no se envían a ningún sitio. El visitante no escribe su nombre ni su correo en ninguna parte.
- **No tiene analítica.** La búsqueda de `analytics`, `gtag`, `sendBeacon`, `fbq` y servicios parecidos sobre la carcasa da 0 resultados, y el visor 360 no hace pedidos que no sean a sus propios archivos.
- **No usa la cámara, el micrófono ni la ubicación.** La búsqueda de `getUserMedia` y `geolocation` en la carcasa y en el visor 360 da 0 resultados. El único sensor es el giroscopio del celular, y solo en el recorrido 360: se activa cuando la persona toca el botón del teléfono, el navegador le pide permiso en los equipos que lo exigen (`DeviceOrientationEvent.requestPermission` en `v2/recorrido3d.js`) y lo que lee mueve la vista en la pantalla sin guardarse ni enviarse.
- **No llama a otros dominios.** Todos los archivos que la página necesita (el visor de modelos 3D, las letras, los iconos, las fotos, el sonido) se sirven desde el mismo origen. La excepción es el enlace «caminos.eaab.gov.co» de Preparar visita, que es una navegación que el visitante elige, no una carga. Pruebas hechas el 28/11/2026 con la pestaña de red abierta (Edge sin ventana, vía CDP): con la portada, Elegir sendero, el recorrido, las 26 fichas con su modelo, el álbum y la Bitácora, los 132 pedidos de la carcasa fueron todos al propio origen; y en el recorrido completo, con sus 257 paradas, la portada, Preparar visita, las fichas, el álbum, Especies y la Bitácora, los únicos pedidos a otro dominio fueron los del visor 360 a `fonts.googleapis.com` (1) y `fonts.gstatic.com` (2), que son sus letras de Google. Esos pedidos desaparecen cuando `v2/index.html` use `styles/fuentes.css` en lugar del enlace de Google, que es un paso de la integración, y esta prueba se repite entonces.

## 3. Lo que no controla la app

El servidor que aloje la app (hoy Cloudflare Pages) puede registrar la dirección IP de cada visita y los archivos que se piden, como cualquier servidor web. La app no lo consulta ni lo usa. Al alojarla en un servidor propio, esos registros quedan a cargo de quien administre ese servidor.
