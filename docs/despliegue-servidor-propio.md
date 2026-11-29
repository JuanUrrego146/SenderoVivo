# Despliegue de Sendero Vivo en un servidor propio

Este documento es para entregar al Acueducto con el prototipo. Explica qué copiar a un servidor web propio (nginx o Apache) y cómo configurarlo para que la app se vea y se comporte igual que en Cloudflare Pages, donde hoy está publicada. Se armó el 28/11/2026. Las cabeceras salen del archivo `_headers` del repositorio, que es la fuente: si ese archivo cambia, hay que repetir aquí lo que cambie.

## 1. Qué copiar

Solo estas carpetas y este archivo, con el contenido que trae el repositorio en la rama que se entregue:

- `index.html`
- `src/`
- `styles/`
- `config/`
- `assets/`
- `v2/` (el recorrido 360: fotos, datos, sonidos y la librería three.js que usa)

Nada más. No hay que copiar `docs/`, `plan/`, `scripts/`, `design/`, `identidad_docs/`, `functions/`, `_headers`, `_routes.json`, `README.md`, `CONTEXTO-EQUIPO.md` ni los `tailwind*`: son documentos, herramientas del equipo y configuración propia de Cloudflare. En Cloudflare, `functions/_middleware.js` y `_routes.json` hacen que esas rutas respondan 404; en un servidor propio basta con no copiarlas.

**Prueba de que la lista está completa.** Se copiaron solo `index.html`, `src/`, `styles/`, `config/` y `assets/` (338 archivos, 181 MB) a una carpeta temporal fuera del repositorio, se les enlazó la carpeta `v2/` de la rama de la versión 2 (que no está en el repositorio de la app hasta la integración) y se sirvió todo con `python -m http.server`. Con la pestaña de red abierta se recorrió la app silenciada: la portada, Elegir sendero, Preparar visita, el recorrido completo de 257 paradas, las fichas del copetón (con su modelo, su canto y su narración) y del letrero de servicios ambientales (con su modelo), el álbum, Especies, la Bitácora y Elegir sendero de vuelta. Resultado: **0 respuestas 404** (ni de archivos ni de imágenes ni de sonidos). El navegador de prueba anotó un solo error de red, `net::ERR_NO_BUFFER_SPACE`, que es de la propia máquina de prueba, sin relación con un archivo faltante: `python -m http.server` abre y cierra una conexión por cada archivo, y el recorrido pide muchos.

## 2. Tipos MIME

El servidor tiene que entregar estos tipos para estas extensiones; los que no están en la lista no necesitan nada especial.

| Extensión | Tipo |
|---|---|
| `.sog` | `application/octet-stream` |
| `.glb` | `model/gltf-binary` |
| `.wasm` | `application/wasm` |
| `.webp` | `image/webp` |
| `.mjs` | `text/javascript` |
| `.woff2` | `font/woff2` |
| `.hdr` | `application/octet-stream` |
| `.mp4` | `video/mp4` |
| `.mp3` | `audio/mpeg` |

Los `.js` y los `.mjs` tienen que salir como `text/javascript`: el navegador no carga como módulo un archivo con otro tipo.

## 3. Cabeceras

Salen de `_headers`. Hay un bloque para todo el sitio y dos reglas de caché por carpeta. La política de contenido va, por ahora, en modo informe (`Content-Security-Policy-Report-Only`): el navegador anota en la consola lo que bloquearía y no bloquea nada. Cuando un recorrido completo dé cero avisos, se cambia el nombre de la cabecera a `Content-Security-Policy` para que sea obligatoria.

Los dos `sha256-…` de `script-src` son la huella del único código en línea del sitio, el import map de `v2/index.html`: el primero es la del texto con finales de línea LF, que es como lo sirve Cloudflare desde Git, y el segundo es la del mismo texto con CRLF. Si se copia el sitio desde una carpeta de Windows, el archivo puede tener CRLF y es la segunda la que vale; por eso van las dos. Si se cambia una letra de ese import map, hay que volver a calcular las dos.

Cuando se sepa el dominio del Acueducto, se agrega a `frame-ancestors` y se quita `X-Frame-Options`, que no admite listas de dominios.

### 3.1 nginx

En nginx, un `add_header` dentro de un `location` anula todos los que vienen de niveles superiores. Por eso las cabeceras de seguridad van en un archivo que se incluye en cada bloque que agregue una cabecera propia. Archivo `seguridad.conf`:

```nginx
add_header Content-Security-Policy-Report-Only "default-src 'self'; script-src 'self' 'sha256-TCQjodja3ktH01cTB7LwVQgTmMjeLTzCsuSoGtZ5I3U=' 'sha256-SiF3+wXewkfEds3Q+hM2d2pGfvCW7xJCBlJ3YZUUEPk='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "accelerometer=(self), gyroscope=(self), magnetometer=(), camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
```

Y en el servidor:

```nginx
server {
    root /var/www/sendero-vivo;          # la carpeta con las seis cosas de la sección 1
    index index.html;
    include /etc/nginx/seguridad.conf;

    types {
        application/octet-stream sog hdr;
        model/gltf-binary        glb;
        application/wasm         wasm;
        image/webp               webp;
        text/javascript          js mjs;
        font/woff2               woff2;
        video/mp4                mp4;
        audio/mpeg               mp3;
        text/html                html;
        text/css                 css;
        application/json         json;
        image/svg+xml            svg;
        image/png                png;
        image/jpeg               jpg jpeg;
    }

    location /assets/models/ {
        include /etc/nginx/seguridad.conf;
        add_header Cache-Control "public, max-age=604800" always;
    }

    location /config/ {
        include /etc/nginx/seguridad.conf;
        add_header Cache-Control "public, max-age=60" always;
    }
}
```

### 3.2 Apache

Hace falta `mod_headers` y `mod_mime`. En el `VirtualHost` o en un `.htaccess` de la raíz:

```apache
Header always set Content-Security-Policy-Report-Only "default-src 'self'; script-src 'self' 'sha256-TCQjodja3ktH01cTB7LwVQgTmMjeLTzCsuSoGtZ5I3U=' 'sha256-SiF3+wXewkfEds3Q+hM2d2pGfvCW7xJCBlJ3YZUUEPk='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"
Header always set X-Frame-Options "SAMEORIGIN"
Header always set X-Content-Type-Options "nosniff"
Header always set Referrer-Policy "strict-origin-when-cross-origin"
Header always set Permissions-Policy "accelerometer=(self), gyroscope=(self), magnetometer=(), camera=(), microphone=(), geolocation=(), payment=(), usb=()"

AddType application/octet-stream .sog .hdr
AddType model/gltf-binary .glb
AddType application/wasm .wasm
AddType image/webp .webp
AddType text/javascript .js .mjs
AddType font/woff2 .woff2
AddType video/mp4 .mp4
AddType audio/mpeg .mp3

<LocationMatch "^/assets/models/">
    Header always set Cache-Control "public, max-age=604800"
</LocationMatch>
<LocationMatch "^/config/">
    Header always set Cache-Control "public, max-age=60"
</LocationMatch>
```

### 3.3 Caché por carpeta

| Carpeta | Cabecera | Razón |
|---|---|---|
| `/assets/models/` | `Cache-Control: public, max-age=604800` (siete días) | Son los archivos más pesados de las fichas (el mayor, de 6,3 MB) y se vuelven a pedir en cada ficha |
| `/config/` | `Cache-Control: public, max-age=60` (un minuto) | La configuración cambia con frecuencia: sin caché agresivo |
| el resto | sin regla propia | Cloudflare Pages usa `public, max-age=0, must-revalidate`; en un servidor propio, la predeterminada del servidor |

## 4. HTTPS

`Strict-Transport-Security` solo tiene sentido con HTTPS y le dice al navegador que no vuelva a usar HTTP en ese dominio durante un año (`max-age=31536000`, con `includeSubDomains`). El servidor propio tiene que servir la app por HTTPS antes de poner esa cabecera.
