/*
 * Cascarón de interfaz de Eybar Viasus: portada, Elegir sendero, Preparar visita, ficha, álbum y Bitácora.
 * Origen: design/interfaz/original-tailwind/app.js
 *
 * Adaptaciones de integración:
 *   · El fondo ES el recorrido 360 de la versión 2, que abre src/controllers/Recorrido360.js en un iframe.
 *   · Los puntos de interés los dice el visor 360 (sv360:listo); aquí no hay escena ni cámara.
 *   · El catálogo único viene de config/pois.json.
 *   · Sin dependencias CDN para Tailwind.
 *   · El audio solo se activa mediante interacción explícita.
 */

/* ==========================================================================
   DATOS: catálogo ÚNICO del proyecto — config/pois.json
   ========================================================================== */

let trailData = [];

const CATALOGO_URL = 'config/pois.json';

/**
 * Lee un color desde styles/tokens.css.
 */
function colorDeToken(nombreToken) {
    if (!nombreToken) return '';

    return getComputedStyle(document.documentElement)
        .getPropertyValue(nombreToken)
        .trim();
}

/*
 * Pendientes del catálogo. config/pois.json marca lo que falta con anotaciones del
 * equipo ([por completar], [por verificar: …]); el visitante nunca las ve. La misma
 * regla vive en src/views/PoiCardView.js, la ficha que se abre desde la escena.
 */
const PENDIENTE_POI = /\[|\bpor (completar|verificar|confirmar|identificar|definir)\b/i;

/*
 * La app no tiene enlaces externos: ningún texto que se pinta lleva una URL. Quita cada https://… y www.… y
 * el separador que queda colgando o duplicado (« · », «; » o «, »). El dato de config/*.json no se toca: las
 * URL siguen ahí como documentación de la fuente, y en docs/terceros.md quedan completas.
 */
function quitarEnlaces(texto) {
    const sinUrl = texto.replace(/\s*(?:https?:\/\/|www\.)\S*[^\s.,;:!?)\]]/gi, '');
    if (sinUrl === texto) return texto;
    return sinUrl
        .replace(/\(\s*\)/g, '')
        .replace(/([·;,])(?:\s*[·;,])+/g, '$1');
}

// Texto largo: se quitan las URL y las anotaciones, y queda el resto de la frase.
function textoVisible(texto) {
    if (typeof texto !== 'string') return '';
    return quitarEnlaces(texto)
        .replace(/\s*[·:]?\s*\[[^\]]*\]/g, '')
        .replace(/\s+([.,;:])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .replace(/^[\s·:.,;]+|[\s·:,;]+$/g, '')
        .trim();
}

/**
 * El único filtro de los campos de config/pois.json que se pintan (ficha, álbum y tarjetas, incluida
 * la de la escena en src/views/PoiCardView.js, que lo pide a globalThis): devuelve '' si el valor no
 * es texto, si es un pendiente o si no queda nada después de textoVisible. Un rótulo cuyo campo queda
 * en '' no se pinta, ni su contenedor, y no se rellena con un texto inventado.
 */
function campoVisible(valor) {
    if (typeof valor !== 'string' || PENDIENTE_POI.test(valor)) return '';
    return textoVisible(valor);
}
globalThis.campoVisible = campoVisible;

/**
 * Traduce una entrada del contrato a la forma que utiliza este cascarón.
 */
function desdeContrato(poi) {
    let cat = poi.category || poi.type || 'patrimonio';
    if (cat === 'curiosidades') {
        cat = poi.type === 'flora' ? 'flora' : 'patrimonio';
    }

    let catColor = 'var(--sv-primary)';
    if (cat === 'fauna') catColor = 'var(--sv-fauna-color)';
    else if (cat === 'flora') catColor = 'var(--sv-flora-color)';
    else catColor = 'var(--sv-patrimonio-color)';

    // La ficha patrimonial omite la distribución altitudinal (RF-030): nada de inventar una altitud.
    const altitudeRange = cat === 'patrimonio' ? '' : campoVisible(poi.altitudeRange);

    return {
        id: poi.id,
        name: campoVisible(poi.commonName) || 'Punto de interés',
        scientific: campoVisible(poi.scientificName),
        category: cat,
        icon: poi.icon || (cat === 'fauna' ? 'fa-dove' : (cat === 'flora' ? 'fa-seedling' : 'fa-landmark')),

        color: catColor,

        typeLabel: campoVisible(poi.typeLabel),
        shortDesc: campoVisible(poi.shortDesc),
        fullDesc: campoVisible(poi.fullDesc),
        // Una conservación pendiente no se muestra: nada de un «✓ Por verificar».
        conservation: campoVisible(poi.conservation),
        curiosity: campoVisible(poi.curiosity),
        altitudeRange,
        // De dónde sale la altitud, como texto (campoVisible le quita la URL). Sin altitud a la vista, no hay fuente.
        altitudeSource: altitudeRange ? campoVisible(poi.altitudeSource) : '',
        sightingTips: campoVisible(poi.sightingTips),
        fieldIdTips: campoVisible(poi.fieldIdTips),

        discovered: false,

        // Rutas reales declaradas en config/pois.json
        modelUrl: poi.modelUrl || '',
        previewUrl: poi.previewUrl || '',
        sceneId: poi.sceneId || '',
        illustrationUrl: poi.illustrationUrl || '',
        idleAnimation: poi.idleAnimation || '',
        narrationUrl: poi.narrationUrl || '',
        // El texto de la narración (RF-024): sin ruta no hay botón de transcripción.
        transcriptUrl: poi.transcriptUrl || '',
        birdCallUrl: poi.birdCallUrl || '',
        // Procedencia y licencia del canto: va como línea de créditos bajo el botón, no en la descripción.
        audioCredit: campoVisible(poi.audioCredit)
    };
}

// Todos los puntos de config/pois.json. trailData es la lista con la que trabaja la interfaz (Especies, Bitácora y
// el seguimiento): el catálogo completo hasta que el visor 360 dice qué puntos tiene el recorrido (sv360:listo).
let catalogoCompleto = [];

// Qué puntos muestra el álbum de Santa Ana lo manda config/senderos.json (campo album): «todos» son los del catálogo
// y «recorrido», solo los que tiene el recorrido 360. Sin el dato, «todos».
let modoAlbum = 'todos';

// En el modo «recorrido», los ids de los puntos del recorrido leídos de los datos de la versión 2 (v2/datos), para
// que el álbum no tenga que esperar a que el visor diga «listo». En el modo «todos» no se lee nada.
let idsDelAlbum = null;

function itemsDelAlbum() {
    if (modoAlbum !== 'recorrido') return catalogoCompleto;
    const listo = window.senderoRecorrido && window.senderoRecorrido.estado().listo;
    const ids = listo ? listo.pois : idsDelAlbum;
    // Si los datos de la versión 2 no se pudieron leer, el álbum muestra todo el catálogo antes que quedar vacío.
    if (!ids) return catalogoCompleto;
    const porId = new Map(catalogoCompleto.map(item => [item.id, item]));
    return ids.map(id => porId.get(id)).filter(Boolean);
}

/**
 * Los puntos del recorrido, en el orden en que aparecen, sacados de los datos de la versión 2: de
 * v2/datos/resumen.json si trae los id, y si no de v2/datos/recorrido.json (sus puntos y sus paradas), con el mismo
 * orden y las mismas exclusiones con que el visor arma su «listo». Nada se escribe a mano.
 */
async function leerPuntosDelRecorrido() {
    const pedir = async (ruta) => {
        const respuesta = await fetch(ruta);
        if (!respuesta.ok) throw new Error(`${ruta}: ${respuesta.status}`);
        return respuesta.json();
    };
    const resumen = await pedir('v2/datos/resumen.json').catch(() => null);
    const delResumen = resumen && resumen.puntosDeInteres && resumen.puntosDeInteres.ids;
    if (Array.isArray(delResumen) && delResumen.length) return delResumen;

    const recorrido = await pedir('v2/datos/recorrido.json');
    const ordenDeParada = new Map(recorrido.paradas.map((parada, indice) => [parada.id, indice]));
    const conocidos = new Set(catalogoCompleto.map(item => item.id));
    const ids = [];
    const puntos = recorrido.puntos
        .filter(punto => ordenDeParada.has(punto.nodo) && conocidos.has(punto.poiId))
        .sort((a, b) => ordenDeParada.get(a.nodo) - ordenDeParada.get(b.nodo));
    for (const punto of puntos) if (!ids.includes(punto.poiId)) ids.push(punto.poiId);
    return ids;
}

async function leerModoDelAlbum() {
    try {
        const datos = await cargarSenderos();
        const sendero = (datos.senderos || []).find((s) => s.render === 'recorrido-360');
        modoAlbum = sendero && sendero.album === 'recorrido' ? 'recorrido' : 'todos';
    } catch (error) {
        console.warn('No se pudo leer el modo del álbum (config/senderos.json):', error);
        return;
    }
    if (modoAlbum !== 'recorrido') return;
    try {
        idsDelAlbum = await leerPuntosDelRecorrido();
    } catch (error) {
        console.warn('No se pudieron leer los puntos del recorrido (v2/datos):', error);
    }
}

// Una ficha, un canto o una narración se piden por id a todo el catálogo, no solo a los puntos del recorrido.
function buscarPunto(id) {
    return catalogoCompleto.find(x => x.id === id);
}

// Los ids de los puntos que tiene el recorrido 360: los del «listo» del visor y, en el modo «recorrido», también los que
// se leyeron de v2/datos; vacío si ninguno se conoce todavía (en el modo «todos», antes de entrar al recorrido).
function idsDelRecorrido() {
    const estado = window.senderoRecorrido && window.senderoRecorrido.estado().listo;
    return new Set(estado ? estado.pois : (idsDelAlbum || []));
}

/**
 * El recorrido 360 manda en 'listo' los POI que tiene, en el orden en que aparecen. Esa pasa a ser la
 * lista del álbum, de la Bitácora y de la tarjeta de seguimiento; los objetos son los mismos del catálogo,
 * así que lo que ya se marcó como visto se conserva. Un recorrido sin ningún punto conocido no cambia nada.
 */
function aplicarPoisDelRecorrido(ids) {
    const porId = new Map(catalogoCompleto.map(item => [item.id, item]));
    const lista = (Array.isArray(ids) ? ids : []).map(id => porId.get(id)).filter(Boolean);
    if (!lista.length) return;
    trailData = lista;
    updateDiscoveredProgress();
}

async function cargarCatalogo() {
    const respuesta = await fetch(CATALOGO_URL);

    if (!respuesta.ok) {
        throw new Error(
            `No se pudo leer ${CATALOGO_URL}: ${respuesta.status}`
        );
    }

    const datos = await respuesta.json();

    catalogoCompleto = (datos.pois || []).map(desdeContrato);
    trailData = catalogoCompleto;
}

/* ==========================================================================
   FICHA DESLIZANTE — BOTTOM SHEET
   ========================================================================== */

function getCategoryTheme(category) {
    return {
        color: 'var(--sv-primary)',
        surface: 'var(--sv-primary-surface)',
        border: 'var(--sv-primary-border)',
        glow: 'var(--sv-primary-glow)',
        pillClass: 'tab-cat-flora',
        cardClass: 'card-cat-flora',
        label: category === 'flora' ? 'Flora' : (category === 'fauna' ? 'Fauna' : 'Patrimonio')
    };
}

function medallonHTML(item, tam = 'w-10 h-10') {
    const theme = getCategoryTheme(item?.category);
    return `
        <div
            class="${escaparHtml(tam)} medallon-fila rounded-xl shadow-sm flex items-center justify-center flex-shrink-0"
            style="
                background: ${theme.surface};
                color: ${theme.color};
                border: 1px solid ${theme.border};
                box-shadow: 0 0 10px ${theme.glow};
            "
        >
            ${figuraDelPunto(item, 'medallon-miniatura', 'text-base', item.icon || 'fa-seedling')}
            ${huecoEspecieHTML(item, 'hueco-ilustracion--fila')}
        </div>
    `;
}

/**
 * Figura de un punto dentro de su medallón: la miniatura de su propio modelo 3D
 * (previewUrl, un WebP de assets/models/v2/miniaturas/) o, si el punto no la tiene,
 * el icono de su categoría. Cada sitio pasa la clase de glass.css que le corresponde.
 */
/*
 * Huecos de ilustración (data-ilustracion="<nombre>"): lugares de las pantallas propias (portada,
 * elegir sendero, carga, álbum, bitácora y cierre) que esperan las ilustraciones del gerente.
 * Vacíos no se ven ni dejan borde. config/ilustraciones.json lista los nombres cuyo archivo
 * existe en assets/ilustraciones/<nombre>.webp; solo esos se piden, así un hueco sin archivo no
 * hace una petición que falle. Donde la ilustración se ve junto a la escena o a un modelo 3D no
 * hay huecos: ahí la interfaz va sobria.
 */
const ILUSTRACIONES_URL = 'config/ilustraciones.json';
let ilustracionesDisponibles = null;

function ilustracionesQueExisten() {
    if (!ilustracionesDisponibles) {
        const promesa = fetch(ILUSTRACIONES_URL, { cache: 'no-cache' })
            .then((respuesta) => {
                if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
                return respuesta.json();
            })
            .then((datos) => (datos && typeof datos === 'object' ? datos : {}));
        ilustracionesDisponibles = promesa;
        // Un fallo no se guarda: la siguiente pantalla que se abra vuelve a pedir la lista.
        promesa.catch(() => { if (ilustracionesDisponibles === promesa) ilustracionesDisponibles = null; });
    }
    return ilustracionesDisponibles;
}

/**
 * Hueco de la ilustración de una especie (el id del POI incluido: especie-poi-copeton). En el
 * álbum y la bitácora, que son pantallas propias, la ilustración ocupa el lugar de la miniatura
 * del modelo y del icono; en la escena y en la ficha, donde se ve el mundo real, se queda la
 * miniatura.
 */
function huecoEspecieHTML(item, clase = '') {
    if (!item) return '';
    // Una ilustración propia del punto (illustrationUrl) llena el hueco sin pasar por la lista.
    const propia = item.illustrationUrl
        ? ` data-ilustracion-lista="1"><img src="${escaparHtml(item.illustrationUrl)}" alt="" loading="lazy" decoding="async"`
        : '';
    return `<span class="hueco-ilustracion hueco-ilustracion--especie ${escaparHtml(clase)}" data-ilustracion="especie-${escaparHtml(item.id)}"${propia}></span>`;
}

let reintentosDeIlustraciones = 0;

async function llenarHuecosDeIlustracion(raiz = document) {
    const huecos = [...raiz.querySelectorAll('[data-ilustracion]:not([data-ilustracion-lista])')];
    if (!huecos.length) return;
    let existen;
    try {
        existen = await ilustracionesQueExisten();
    } catch (error) {
        // Los huecos quedan sin marcar: se llenan en el siguiente intento o al abrir otra pantalla.
        console.warn('No se pudo leer la lista de ilustraciones (config/ilustraciones.json):', error);
        if (reintentosDeIlustraciones++ < 3) setTimeout(() => llenarHuecosDeIlustracion(raiz), 4000);
        return;
    }
    // El fondo de la portada va al final: su video pesa y no debe adelantarse a las demás imágenes.
    huecos.sort((a, b) => (a.dataset.ilustracion === 'portada-fondo') - (b.dataset.ilustracion === 'portada-fondo'));
    for (const hueco of huecos) {
        if (hueco.dataset.ilustracionLista) continue;
        hueco.dataset.ilustracionLista = '1';
        const nombre = hueco.dataset.ilustracion;
        const entrada = existen[nombre];
        if (!entrada) continue;
        if (nombre === 'portada-fondo') {
            montarFondoDePortada(hueco, entrada);
            continue;
        }
        const archivo = typeof entrada === 'string' ? entrada : `${nombre}.webp`;
        const imagen = new Image();
        imagen.alt = '';
        imagen.decoding = 'async';
        imagen.addEventListener('load', () => {
            hueco.replaceChildren(imagen);
            hueco.parentElement?.classList.add('con-ilustracion');
        });
        // Si la imagen no llega, el hueco se desmarca y se vuelve a intentar al abrir su pantalla.
        imagen.addEventListener('error', () => { delete hueco.dataset.ilustracionLista; });
        imagen.src = `assets/ilustraciones/${archivo}`;
    }
}

/**
 * Fondo ilustrado de la portada: un video en bucle, sin sonido, con su imagen fija como poster.
 * Con prefers-reduced-motion, o si el video falla, solo la imagen fija. Con el fondo montado la
 * portada pasa del velo oscuro y el texto claro al velo crema y el texto oscuro (clase
 * portada--ilustrada); sin archivos queda como siempre: la foto del mirador con el velo oscuro.
 */
function montarFondoDePortada(hueco, entrada) {
    const portada = document.getElementById('trail-lobby');
    const ruta = (nombre) => `assets/ilustraciones/${nombre}`;
    const fija = ruta(entrada.imagen || 'portada-fondo.webp');
    const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const movil = window.matchMedia('(max-width: 640px)').matches;
    const mostrarImagen = () => {
        hueco.replaceChildren(Object.assign(new Image(), { src: fija, alt: '', decoding: 'async' }));
    };
    const imagenDePrueba = new Image();
    imagenDePrueba.addEventListener('load', () => {
        portada?.classList.add('portada--ilustrada');
        const archivoVideo = movil ? entrada.videoMovil : entrada.video;
        if (sinMovimiento || !archivoVideo) {
            mostrarImagen();
            return;
        }
        const video = document.createElement('video');
        video.muted = true;
        video.loop = true;
        video.autoplay = true;
        video.playsInline = true;
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('aria-hidden', 'true');
        video.preload = 'auto';
        video.poster = fija;
        video.src = ruta(archivoVideo);
        video.addEventListener('error', mostrarImagen, { once: true });
        hueco.replaceChildren(video);
        video.play().catch(() => { /* el poster queda a la vista */ });
    });
    imagenDePrueba.src = fija;
}

function figuraDelPunto(item, claseImagen, claseIcono, icono) {
    if (item.previewUrl) {
        return `<img src="${escaparHtml(item.previewUrl)}" alt="" loading="lazy" decoding="async" class="${escaparHtml(claseImagen)}">`;
    }
    return `<i class="fa-solid ${escaparHtml(icono)} ${escaparHtml(claseIcono)}"></i>`;
}


/**
 * Botones interactivos de la ficha de especie.
 * Distribución:
 * - Fila del canto (solo si el punto tiene canto): el botón solo y, justo debajo, su crédito
 * - Fila de la voz: Narración y Transcripción lado a lado; el texto de la transcripción se despliega debajo
 * - Última fila: Marcar como Visto, con separación y mayor tamaño
 */
const CLASE_BOTON_AUDIO = 'w-full py-3.5 px-3 rounded-xl text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-2 touch-manipulation cursor-pointer shadow-sm hover:translate-y-[-1px] active:scale-[0.98]';
const ESTILO_BOTON_AUDIO = 'background: var(--sv-surface-solid-warm); border: 1.5px solid var(--sv-surface-border); color: var(--sv-text-primary); min-height: 46px;';

function accionesMediaHTML(item) {
    const filas = [];

    if (item.birdCallUrl) {
        filas.push(`
            <div class="grid grid-cols-1 gap-3 w-full">
                <button
                    data-accion="sonarEspecie" data-arg="${escaparHtml(item.id)}"
                    class="${CLASE_BOTON_AUDIO}"
                    style="${ESTILO_BOTON_AUDIO}"
                >
                    <svg class="ic" aria-hidden="true"><use href="assets/ilustraciones/iconos.svg#canto"/></svg>
                    <span class="truncate">Escuchar canto</span>
                </button>
            </div>
        `);
        if (item.audioCredit) {
            filas.push(`<p class="ficha-credito-canto">${escaparHtml(item.audioCredit)}</p>`);
        }
    }

    const voz = [];

    if (item.narrationUrl) {
        voz.push(`
            <button
                data-accion="sonarNarracion" data-arg="${escaparHtml(item.id)}"
                class="${CLASE_BOTON_AUDIO}"
                style="${ESTILO_BOTON_AUDIO}"
            >
                <svg class="ic" aria-hidden="true"><use href="assets/ilustraciones/iconos.svg#voz"/></svg>
                <span class="truncate">Narración</span>
            </button>
        `);
    }

    // Sin transcriptUrl no hay botón. El texto se pide la primera vez que se abre y se pinta con textContent.
    if (item.transcriptUrl) {
        voz.push(`
            <button
                data-accion="alternarTranscripcion" data-arg="${escaparHtml(item.id)}" data-elemento="1"
                class="${CLASE_BOTON_AUDIO} ficha-boton-transcripcion"
                style="${ESTILO_BOTON_AUDIO}"
                aria-expanded="false" aria-controls="ficha-transcripcion"
            >
                <svg class="ic" aria-hidden="true"><use href="assets/ilustraciones/iconos.svg#texto"/></svg>
                <span class="truncate">Transcripción</span>
            </button>
        `);
    }

    if (voz.length > 0) {
        filas.push(`
            <div class="grid ${voz.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-3 w-full">
                ${voz.join('')}
            </div>
        `);
    }

    if (item.transcriptUrl) {
        filas.push(`
            <div id="ficha-transcripcion" class="ficha-transcripcion" role="region" aria-label="Transcripción de la narración" hidden>
                <p class="ficha-transcripcion-texto"></p>
            </div>
        `);
    }

    // Última fila: Botón de Marcar como Visto, grande y prominente. El modelo 3D no lleva botón:
    // la hoja ya trae el visor arriba (visorHojaHTML).
    filas.push(`
        <div class="w-full">
            <button
                data-accion="markAsDiscovered" data-arg="${escaparHtml(item.id)}"
                class="w-full py-4 px-5 rounded-xl font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2.5 shadow-lg touch-manipulation cursor-pointer hover:scale-[1.01] active:scale-[0.99]"
                style="background: linear-gradient(135deg, var(--sv-primary), var(--sv-primary-hover)); color: var(--sv-text-inverse); box-shadow: 0 4px 16px var(--sv-primary-glow); min-height: 52px;"
            >
                <i class="fa-solid ${item.discovered ? 'fa-circle-check' : 'fa-check'} text-sm sm:text-base"></i>
                <span>${item.discovered ? (item.category === 'patrimonio' ? 'Registrado en Bitácora' : 'Especie Registrada en Bitácora') : 'Marcar como Visto'}</span>
            </button>
        </div>
    `);

    return `
        <div class="flex flex-col gap-3 w-full">
            ${filas.join('')}
        </div>
    `;
}


let _lastSelectHotspotTime = 0;
let _lastSelectHotspotId = null;

/**
 * Abre la ficha del POI.
 */
function selectHotspot(id) {
    const now = Date.now();
    if (_lastSelectHotspotId === id && (now - _lastSelectHotspotTime < 300)) return;
    _lastSelectHotspotTime = now;
    _lastSelectHotspotId = id;

    const item = buscarPunto(id);

    if (!item) return;

    // Otra ficha con visor abierta: se destruye antes de armar esta.
    destruirVisorHoja();

    // Cerrar el panel de catálogo o pestañas si estaba desplegado; la ficha recuerda de cuál salió
    const tabContainer = document.getElementById('tab-panel-container');
    pestanaDeLaFicha = null;
    if (tabContainer && !tabContainer.classList.contains('hidden')) {
        pestanaDeLaFicha = pestanaAbierta;
        tabContainer.classList.add('hidden');
        tabContainer.classList.remove('flex');
    }
    // Cerrar álbum de biodiversidad si estaba abierto
    closeBiodiversityAlbum();

    // Al abrir una ficha se corta el canto o la narración de la anterior; no suena nada nuevo.
    detenerAudioEspecie();

    const sheet =
        document.getElementById('bottom-sheet');

    const content =
        document.getElementById('sheet-content');

    if (!sheet || !content) return;

    // innerHTML: plantilla fija, datos escapados (visorHojaHTML y accionesMediaHTML devuelven marcado propio ya escapado)
    content.innerHTML = `
        <div class="relative pt-1 font-sans">

            <button
                data-accion="cerrarFicha"
                class="absolute -top-2 -right-2 w-8 h-8 rounded-full flex items-center justify-center text-sm transition z-50 touch-manipulation cursor-pointer shadow-lg hover:scale-105"
                style="background: var(--sv-surface-solid-warm); border: 1px solid var(--sv-surface-border); color: var(--sv-text-muted);"
                title="Cerrar ficha"
                aria-label="Cerrar ficha"
            >
                <i class="fa-solid fa-xmark"></i>
            </button>

            ${visorHojaHTML(item)}

            <!-- Cabecera limpia y espaciada: 1 SOLO ICONO, sin recuadros redundantes -->
            <div class="mb-5 pr-7">

                <!-- Metadatos de categoría y altitud: LIMPIOS SIN RECUADROS NI PILLS DE BOTÓN -->
                <div class="flex items-center gap-2 flex-wrap mb-2">
                    ${item.typeLabel ? `<span class="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style="color: var(--sv-primary);">
                        <i class="fa-solid ${escaparHtml(item.icon || 'fa-seedling')} text-xs"></i>
                        ${escaparHtml(item.typeLabel)}
                    </span>` : ''}

                    ${item.altitudeRange ? `
                        <span class="text-xs font-medium flex items-center gap-1.5" style="color: var(--sv-text-dim);">
                            ${item.typeLabel ? '<span class="opacity-40">·</span>' : ''}
                            <i class="fa-solid fa-mountain text-[10px]"></i>
                            ${escaparHtml(item.altitudeRange)}
                        </span>
                    ` : ''}
                </div>

                ${item.altitudeSource ? `<p class="fuente-altitud">Fuente: ${escaparHtml(item.altitudeSource)}</p>` : ''}

                <h3 class="text-base sm:text-xl font-bold leading-snug tracking-tight font-syne mb-1" style="color: var(--sv-text-primary);">
                    ${escaparHtml(item.name)}
                </h3>

                ${item.scientific ? `<p class="text-xs italic font-mono" style="color: var(--sv-primary);">
                    ${escaparHtml(item.scientific)}
                </p>` : ''}

            </div>

            <!-- Descripción general espaciada con excelente respiración -->
            ${item.fullDesc ? `
            <p class="text-xs sm:text-[13.5px] leading-relaxed mb-5" style="color: var(--sv-text-muted); line-height: 1.65;">
                ${escaparHtml(item.fullDesc)}
            </p>
            ` : ''}

            <!-- Consejos de avistamiento e identificacion en campo (#95). Cada bloque aparece solo
                 cuando el catálogo trae el dato: un pendiente no se le muestra al visitante.
                 La ficha patrimonial los omite: no hay especie que identificar (RF-030). -->
            ${item.category !== 'patrimonio' && item.sightingTips ? `
            <div class="mb-5">
                <h4 class="text-xs font-bold flex items-center gap-1.5 mb-1.5" style="color: var(--sv-primary);">
                    <i class="fa-solid fa-binoculars text-xs"></i>
                    <span>Consejos de avistamiento</span>
                </h4>
                <p class="text-xs sm:text-[12.5px] leading-relaxed" style="color: var(--sv-text-muted);">
                    ${escaparHtml(item.sightingTips)}
                </p>
            </div>
            ` : ''}

            ${item.category !== 'patrimonio' && item.fieldIdTips ? `
            <div class="mb-5">
                <h4 class="text-xs font-bold flex items-center gap-1.5 mb-1.5" style="color: var(--sv-primary);">
                    <i class="fa-solid fa-magnifying-glass text-xs"></i>
                    <span>Cómo identificarla en campo</span>
                </h4>
                <p class="text-xs sm:text-[12.5px] leading-relaxed" style="color: var(--sv-text-muted);">
                    ${escaparHtml(item.fieldIdTips)}
                </p>
            </div>
            ` : ''}

            <!-- ¿Sabías que?: TOTALMENTE LIMPIO SIN RECUADROS NI BORDES -->
            ${item.curiosity ? `
                <div class="mb-5">
                    <h4 class="text-xs font-bold flex items-center gap-1.5 mb-1.5" style="color: var(--sv-primary);">
                        <i class="fa-solid fa-lightbulb text-xs"></i>
                        <span>¿Sabías que?</span>
                    </h4>
                    <p class="text-xs sm:text-[13px] leading-relaxed italic" style="color: var(--sv-text-muted);">
                        ${escaparHtml(item.curiosity)}
                    </p>
                </div>
            ` : ''}

            <!-- Botones multimedia interactivos distribuidos con jerarquía -->
            <div class="mt-2 mb-2 w-full">
                ${accionesMediaHTML(item)}
            </div>

        </div>
    `;

    sheet.classList.remove('translate-y-full');
    sincronizarVisor();

    montarVisorHoja(item);
}


/* ==========================================================================
   VISOR 3D DE LA HOJA
   Un punto con modelo abre su hoja con el visor arriba: la miniatura (previewUrl) se ve
   desde el primer cuadro y, cuando el modelo carga, se puede girar y acercar. Solo hay
   un visor vivo a la vez, y destruirVisorHoja() lo retira y devuelve el render a la
   escena en todos los caminos que cierran o reemplazan la hoja.
   ========================================================================== */

let visorHoja = null;
let turnoVisorHoja = 0;

/*
 * Entorno 3D real detrás del modelo de la ficha: la panorámica 360 de la zona del punto, sacada de
 * la propia escena (scripts/escenas/panoramica_desde_app.mjs). Un punto de una zona que no se
 * conoce usa la de la Cumbre.
 */
const ZONA_DEL_ENTORNO = {
    'sendero-01-propia': 'cumbre',
    'sendero-01-t1-propia': 'tramo1',
    'sendero-02-propia': 'tramo2'
};

function urlEntornoDe(item) {
    return `assets/fondos/entorno-ave-${ZONA_DEL_ENTORNO[item.sceneId] || 'cumbre'}.webp`;
}
// PoiCardView (la ficha que se abre desde la escena, un módulo) también la pide.
window.urlEntornoDe = urlEntornoDe;

function miniaturaHojaHTML(item) {
    return item.previewUrl
        ? `<img src="${escaparHtml(item.previewUrl)}" alt="" decoding="async" class="poi-hoja-3d-miniatura">`
        : '';
}

function visorHojaHTML(item) {
    if (!item.modelUrl) return '';

    // La ficha no lleva ilustraciones: detrás del modelo va el entorno 3D real del sendero
    // (ModelView, skybox-image). Mientras baja, se ve el degradado liso del sistema.
    return `<div class="poi-hoja-3d">` +
        `<div id="poi-hoja-3d" class="poi-hoja-3d-visor">${miniaturaHojaHTML(item)}</div></div>`;
}

function cerrarHojaSiEstaAbierta() {
    const hoja = document.getElementById('bottom-sheet');

    if (hoja && !hoja.classList.contains('translate-y-full')) {
        closeBottomSheet();
    }
}

function destruirVisorHoja() {
    // Cancela también una carga que todavía no terminó.
    turnoVisorHoja++;

    if (visorHoja) {
        visorHoja.destroy();
        visorHoja = null;
    }
}

async function montarVisorHoja(item) {
    const contenedor = document.getElementById('poi-hoja-3d');
    if (!contenedor || !item.modelUrl) return;

    const turno = ++turnoVisorHoja;

    try {
        const { ModelView } = await import(
            new URL('src/views/ModelView.js', document.baseURI).href
        );
        if (turno !== turnoVisorHoja) return;

        const vista = new ModelView(contenedor);
        visorHoja = vista;

        // Mismo criterio que la ficha completa (RF-029): un texto entre corchetes es un
        // pendiente anotado, no el nombre de un clip.
        const clip = typeof item.idleAnimation === 'string' ? item.idleAnimation.trim() : '';

        await vista.load(item.modelUrl, {
            animacion: clip && !clip.startsWith('[') ? clip : '',
            poster: item.previewUrl,
            entorno: urlEntornoDe(item),
            toqueVertical: true
        });
    } catch (error) {
        if (turno !== turnoVisorHoja) return;

        console.warn('El visor 3D de la hoja no pudo cargar el modelo:', error);
        if (visorHoja) {
            visorHoja.destroy();
            visorHoja = null;
        }
        // innerHTML: plantilla fija, datos escapados (miniaturaHojaHTML escapa la dirección de la miniatura)
        contenedor.innerHTML = miniaturaHojaHTML(item);
        const aviso = document.createElement('div');
        aviso.className = 'poi-hoja-3d-aviso';
        aviso.textContent = 'No se pudo cargar el modelo 3D. Se muestra su miniatura.';
        contenedor.appendChild(aviso);
    }
}

/*
 * El visor (model-viewer) se pide por adelantado cuando el recorrido 360 está listo, para que
 * la primera hoja con modelo no espere la descarga de la librería.
 */
function precargarVisorModelos() {
    const precargar = () => {
        import(new URL('src/views/ModelView.js', document.baseURI).href)
            .then(modulo => modulo.precargarVisor())
            .catch(error => console.warn('No se pudo adelantar el visor 3D:', error));
    };

    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(precargar, { timeout: 4000 });
    } else {
        setTimeout(precargar, 2000);
    }
}


/**
 * Cierra la ficha.
 */
/** El botón de cerrar de la ficha: si se abrió desde la Guía o la Bitácora, vuelve a esa misma vista. */
function cerrarFicha() {
    const origen = pestanaDeLaFicha;
    closeBottomSheet();
    if (origen) switchTab(origen);
}

function closeBottomSheet() {
    pestanaDeLaFicha = null;
    destruirVisorHoja();
    detenerAudioEspecie();
    cerrarTranscripcion();
    sincronizarVisor();

    const sheet =
        document.getElementById('bottom-sheet');

    if (sheet) {
        sheet.classList.add('translate-y-full');
    }
}


/* ==========================================================================
   PUNTOS DESCUBIERTOS
   ========================================================================== */

function markAsDiscovered(id) {
    const item =
        buscarPunto(id);

    if (!item) return;

    item.discovered = true;

    updateDiscoveredProgress();

    if (typeof confetti === 'function') {
        confetti({
            particleCount: 60,
            spread: 70,
            origin: { y: 0.7 }
        });
    }

    selectHotspot(id);
}


/** Cuántos puntos del recorrido se han visto y cuántos hay: lo usan la tarjeta de seguimiento y la pantalla de cierre. */
function resumenPuntosVistos() {
    return { vistos: trailData.filter(x => x.discovered).length, total: trailData.length };
}
window.resumenPuntosVistos = resumenPuntosVistos;

function updateDiscoveredProgress() {
    const count = resumenPuntosVistos().vistos;
    const elem = document.getElementById('discovered-counter');
    if (elem) {
        elem.innerText = `${count} de ${trailData.length} puntos vistos`;
    }
    const elemMobile = document.getElementById('discovered-counter-mobile');
    if (elemMobile) {
        elemMobile.innerText = `${count} de ${trailData.length} puntos vistos`;
    }
    actualizarFilaMovil();
}

/** El chip de avance de la línea de arriba en celular: «N % · V/M». */
function actualizarFilaMovil() {
    const chip = document.getElementById('chip-avance-movil');
    if (!chip) return;
    const { vistos, total } = resumenPuntosVistos();
    const pct = Number.isFinite(window.sendero_progreso_pct) ? window.sendero_progreso_pct : 0;
    chip.textContent = `${pct} % · ${vistos}/${total}`;
}
window.actualizarFilaMovil = actualizarFilaMovil;

// La pestaña del panel que está a la vista (Guía o Bitácora) y la de la que salió la ficha abierta: al cerrar la ficha
// con su botón, el visitante vuelve a esa misma vista y la 360 sigue en su parada.
let pestanaAbierta = null;
let pestanaDeLaFicha = null;

function switchTab(tab) {
    pestanaAbierta = (tab === 'catalog' || tab === 'quest') ? tab : null;
    // Los huecos de ilustración del panel (cabecera de la bitácora) se llenan cuando ya está armado.
    queueMicrotask(() => llenarHuecosDeIlustracion(document.getElementById('tab-panel-content') || document));
    const panel = document.getElementById('tab-panel-container');
    const content = document.getElementById('tab-panel-content');
    const modalIcon = document.getElementById('tab-modal-icon');
    const modalTitle = document.getElementById('tab-modal-title');
    const modalSub = document.getElementById('tab-modal-subtitle');
    const modalBadge = document.getElementById('tab-modal-badge');
    const filterBar = document.getElementById('tab-modal-filter-bar');

    if (!panel || !content) return;

    ['trail', 'catalog', 'quest'].forEach(t => {
        const btn = document.getElementById(`nav-${t}`);
        if (btn) {
            if (t === tab) {
                btn.className = 'active-dock-tab flex flex-col items-center gap-0.5 font-medium touch-manipulation cursor-pointer transition';
                btn.style.color = 'var(--sv-primary)';
            } else {
                btn.className = 'flex flex-col items-center gap-0.5 transition touch-manipulation cursor-pointer';
                btn.style.color = 'var(--sv-text-dim)';
            }
        }
        // Móvil nav
        const btnM = document.getElementById(`nav-${t}-m`);
        if (btnM) {
            if (t === tab) {
                btnM.className = 'nav-m-btn nav-m-active flex flex-col items-center gap-0.5 font-medium touch-manipulation cursor-pointer transition';
                btnM.style.color = 'var(--sv-primary)';
            } else {
                btnM.className = 'nav-m-btn flex flex-col items-center gap-0.5 transition touch-manipulation cursor-pointer';
                btnM.style.color = 'var(--sv-text-dim)';
            }
        }
    });

    if (tab === 'trail') {
        panel.classList.add('hidden');
        panel.classList.remove('flex');
        sincronizarVisor();
        return;
    }

    // El panel tapa la hoja de un punto: se cierra con ella su visor 3D.
    cerrarHojaSiEstaAbierta();

    panel.classList.remove('hidden');
    panel.classList.add('flex');
    sincronizarVisor();

    /* ----------------------------------------------------------------------
       CATÁLOGO / GUÍA DE ESPECIES
       ---------------------------------------------------------------------- */
    if (tab === 'catalog') {
        if (modalIcon) modalIcon.className = 'fa-solid fa-book-bookmark';
        if (modalTitle) modalTitle.innerText = 'Guía de Especies del Sendero';
        if (modalSub) modalSub.innerText = 'Biodiversidad verificada · Cerros Orientales';
        // La Guía muestra siempre el catálogo completo, también cuando el recorrido 360 tiene solo una parte de los puntos.
        if (modalBadge) {
            modalBadge.innerText = `${catalogoCompleto.length} registros`;
            modalBadge.style.display = 'inline-block';
        }

        if (filterBar) {
            filterBar.style.display = 'flex';
            // innerHTML: plantilla fija, datos escapados (solo entran números)
            filterBar.innerHTML = `
                <button data-accion="filterCatalogCards" data-arg="all" id="tab-cat-all" class="tab-filter-pill active-tab-filter px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    Todo (${catalogoCompleto.length})
                </button>
                <button data-accion="filterCatalogCards" data-arg="flora" id="tab-cat-flora" class="tab-filter-pill tab-cat-flora px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    <i class="fa-solid fa-seedling mr-1" style="color: var(--sv-flora-hover);"></i> Flora (${catalogoCompleto.filter(x => x.category === 'flora').length})
                </button>
                <button data-accion="filterCatalogCards" data-arg="fauna" id="tab-cat-fauna" class="tab-filter-pill tab-cat-fauna px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    <i class="fa-solid fa-dove mr-1" style="color: var(--sv-fauna-hover);"></i> Fauna (${catalogoCompleto.filter(x => x.category === 'fauna').length})
                </button>
                <button data-accion="filterCatalogCards" data-arg="curiosidades" id="tab-cat-curiosidades" class="tab-filter-pill tab-cat-curiosidades px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    <i class="fa-solid fa-landmark mr-1" style="color: var(--sv-patrimonio-hover);"></i> Patrimonio
                </button>
            `;
        }

        window.renderCatalogCards('all');
    }

    /* ----------------------------------------------------------------------
       QUEST / BITÁCORA DE EXPEDICIÓN
       ---------------------------------------------------------------------- */
    else if (tab === 'quest') {
        const discoveredCount = trailData.filter(x => x.discovered).length;
        const totalCount = trailData.length;
        const progressPercent = totalCount > 0 ? Math.round((discoveredCount / totalCount) * 100) : 0;

        if (modalIcon) modalIcon.className = 'fa-solid fa-trophy';
        if (modalTitle) modalTitle.innerText = 'Bitácora de Expedición';
        if (modalSub) modalSub.innerText = 'Seguimiento de especies y hallazgos en campo';
        if (modalBadge) {
            modalBadge.innerText = `${progressPercent}% completado`;
            modalBadge.style.display = 'inline-block';
            modalBadge.style.color = 'var(--sv-primary)';
            modalBadge.style.background = 'var(--sv-primary-surface)';
            modalBadge.style.borderColor = 'var(--sv-primary-border)';
        }
        if (filterBar) filterBar.style.display = 'none';

        // innerHTML: plantilla fija, datos escapados (medallonHTML devuelve marcado propio ya escapado)
        content.innerHTML = `
            <div class="hueco-ilustracion" data-ilustracion="bitacora-cabecera"></div>
            <div class="bitacora-summary-card glass-panel rounded-2xl p-5 mb-5" style="border: 1.5px solid var(--sv-primary-border); background: var(--sv-surface-solid); box-shadow: var(--sv-surface-shadow);">
                <div class="flex justify-between items-center mb-3">
                    <span class="text-xs sm:text-sm font-bold font-syne" style="color: var(--sv-text-primary);">
                        Especies y Puntos Registrados
                    </span>
                    <span class="text-xs font-bold font-syne px-3 py-1 rounded-full" style="color: var(--sv-primary); background: var(--sv-primary-surface); border: 1px solid var(--sv-primary-border);">
                        ${discoveredCount} de ${totalCount}
                    </span>
                </div>

                <div class="w-full rounded-full h-3.5 p-0.5 overflow-hidden mb-3" style="background: rgba(44, 34, 22, 0.12); border: 1.5px solid var(--sv-surface-border);">
                    <div
                        class="h-full rounded-full transition-all duration-700"
                        style="width: ${progressPercent}%; background: linear-gradient(90deg, var(--sv-primary) 0%, var(--sv-primary-hover) 100%); box-shadow: 0 0 12px var(--sv-primary-glow);"
                    ></div>
                </div>

                <div class="flex items-center justify-between text-xs font-mono font-bold" style="color: var(--sv-text-muted);">
                    <span>${progressPercent}% completado</span>
                    <span>${totalCount - discoveredCount} pendientes</span>
                </div>
            </div>

            <h3 class="bitacora-section-header text-xs font-bold tracking-wider uppercase mb-3.5 flex items-center gap-2" style="color: var(--sv-text-muted);">
                <i class="fa-solid fa-list-check text-xs" style="color: var(--sv-primary);"></i> Registro de avistamientos
            </h3>

            <div class="bitacora-species-list flex flex-col gap-4 sm:gap-5">
                ${trailData.map((item) => {
                    const theme = getCategoryTheme(item.category);
                    return `
                    <div
                        data-accion="selectHotspot" data-arg="${escaparHtml(item.id)}"
                        class="species-catalog-card bitacora-species-card ${theme.cardClass}"
                        data-status="${item.discovered ? 'discovered' : 'pending'}"
                    >
                        ${medallonHTML(item, 'w-11 h-11')}

                        <div class="flex-1 min-w-0 pr-3">
                            ${item.typeLabel ? `<div class="mb-1">
                                <span class="text-[11px] font-semibold tracking-wide truncate block" style="color: var(--sv-text-muted);">
                                    ${escaparHtml(item.typeLabel)}
                                </span>
                            </div>` : ''}
                            <h4 class="text-sm sm:text-base font-bold truncate font-syne mb-0.5" style="color: var(--sv-text-primary);">
                                ${escaparHtml(item.name)}
                            </h4>
                            ${(item.scientific || item.typeLabel) ? `<p class="text-xs italic font-mono truncate" style="color: var(--sv-text-muted);">
                                ${escaparHtml(item.scientific || item.typeLabel)}
                            </p>` : ''}
                        </div>

                        <div class="bitacora-status-inline ${item.discovered ? 'is-registered' : ''}">
                            ${item.discovered
                                ? '<i class="fa-solid fa-check text-xs" style="color: var(--sv-primary);"></i> <span>Registrado</span>'
                                : '<span class="bitacora-status-dot"></span> <span>Por encontrar</span>'
                            }
                        </div>
                    </div>
                `;
                }).join('')}
            </div>
            ${seccionTambienEnElSendero()}
        `;
    }
}

/**
 * «También en el sendero»: los puntos del catálogo que no están en el recorrido 360, calculados como catálogo menos
 * los ids que el visor dijo en 'listo' (nada de una lista fija). No cuentan en el progreso: abrir su ficha no lo mueve.
 * Antes de 'listo', o si la 360 no llega, no hay nada que restar y la sección no aparece.
 */
function seccionTambienEnElSendero() {
    const delRecorrido = idsDelRecorrido();
    if (!delRecorrido.size) return '';
    const fuera = catalogoCompleto.filter(item => !delRecorrido.has(item.id));
    if (!fuera.length) return '';

    return `
            <div class="bitacora-tambien-cabecera">
                <h3 class="bitacora-section-header text-xs font-bold tracking-wider uppercase flex items-center gap-2" style="color: var(--sv-text-muted);">
                    <i class="fa-solid fa-signs-post text-xs" style="color: var(--sv-primary);"></i> También en el sendero
                </h3>
                <p class="text-xs" style="color: var(--sv-text-muted);">Puntos del sendero que no salen en las fotos 360. Su ficha está a la mano y no cuenta en tu avance.</p>
            </div>

            <div class="bitacora-species-list bitacora-tambien flex flex-col gap-4 sm:gap-5">
                ${fuera.map((item) => {
                    const theme = getCategoryTheme(item.category);
                    return `
                    <div
                        data-accion="selectHotspot" data-arg="${escaparHtml(item.id)}"
                        class="species-catalog-card bitacora-species-card ${theme.cardClass}"
                        data-status="fuera-del-recorrido"
                    >
                        ${medallonHTML(item, 'w-11 h-11')}

                        <div class="flex-1 min-w-0 pr-3">
                            ${item.typeLabel ? `<div class="mb-1">
                                <span class="text-[11px] font-semibold tracking-wide truncate block" style="color: var(--sv-text-muted);">
                                    ${escaparHtml(item.typeLabel)}
                                </span>
                            </div>` : ''}
                            <h4 class="text-sm sm:text-base font-bold truncate font-syne mb-0.5" style="color: var(--sv-text-primary);">
                                ${escaparHtml(item.name)}
                            </h4>
                            ${(item.scientific || item.typeLabel) ? `<p class="text-xs italic font-mono truncate" style="color: var(--sv-text-muted);">
                                ${escaparHtml(item.scientific || item.typeLabel)}
                            </p>` : ''}
                        </div>

                        <div class="bitacora-status-inline">
                            <i class="fa-solid fa-book-open text-xs" style="color: var(--sv-primary);"></i> <span>Ver ficha</span>
                        </div>
                    </div>
                `;
                }).join('')}
            </div>
    `;
}

/**
 * Renderiza tarjetas de catálogo filtradas por categoría dentro del modal
 */
function renderCatalogCards(category = 'all') {
    const content = document.getElementById('tab-panel-content');
    if (!content) return;

    // El botón «Patrimonio» (id tab-cat-curiosidades) pide 'curiosidades', pero desdeContrato deja esos puntos como 'patrimonio'.
    const categoria = category === 'curiosidades' ? 'patrimonio' : category;
    const filtered = (category === 'all')
        ? catalogoCompleto
        : catalogoCompleto.filter(item => item.category === categoria);
    // Con la 360 lista, los puntos que no salen en ella llevan una etiqueta de texto; antes de 'listo' no hay ninguna.
    const delRecorrido = idsDelRecorrido();

    if (filtered.length === 0) {
        // innerHTML: plantilla fija, datos escapados (sin datos)
        content.innerHTML = `
            <div class="text-center py-8 text-xs text-slate-400">
                No hay elementos registrados en esta categoría.
            </div>
        `;
        return;
    }

    // innerHTML: plantilla fija, datos escapados (medallonHTML devuelve marcado propio ya escapado)
    content.innerHTML = filtered.map((item) => {
        const theme = getCategoryTheme(item.category);
        return `
            <div
                data-accion="selectHotspot" data-arg="${escaparHtml(item.id)}"
                class="species-catalog-card ${theme.cardClass}"
            >
                ${medallonHTML(item, 'w-11 h-11')}

                <div class="flex-1 min-w-0">
                    ${item.typeLabel ? `<div class="mb-1">
                        <span class="text-[11px] font-semibold tracking-wide truncate block" style="color: var(--sv-text-muted);">
                            ${escaparHtml(item.typeLabel)}
                        </span>
                    </div>` : ''}

                    <h4 class="text-sm sm:text-base font-bold truncate font-syne mb-0.5" style="color: var(--sv-text-primary);">
                        ${escaparHtml(item.name)}
                    </h4>

                    ${item.scientific ? `<p class="text-xs italic font-mono truncate" style="color: var(--sv-text-muted);">
                        ${escaparHtml(item.scientific)}
                    </p>` : ''}
                </div>

                ${delRecorrido.size && !delRecorrido.has(item.id) ? '<span class="etiqueta-fuera-del-recorrido">Fuera del recorrido 360</span>' : ''}
            </div>
        `;
    }).join('');
}

function filterCatalogCards(cat) {
    ['all', 'flora', 'fauna', 'curiosidades'].forEach(c => {
        const btn = document.getElementById(`tab-cat-${c}`);
        if (btn) {
            btn.classList.toggle('active-tab-filter', c === cat);
        }
    });
    renderCatalogCards(cat);
}

window.renderCatalogCards = renderCatalogCards;
window.filterCatalogCards = filterCatalogCards;


function closeTabPanel() {
    sincronizarVisor();
    const panel =
        document.getElementById('tab-panel-container');

    if (panel) {
        panel.classList.add('hidden');
        panel.classList.remove('flex');
    }

    ['trail', 'catalog', 'quest'].forEach(t => {
        const btn = document.getElementById(`nav-${t}`);
        if (btn) {
            btn.className = (t === 'trail')
                ? 'active-dock-tab flex flex-col items-center gap-0.5 font-medium touch-manipulation cursor-pointer transition'
                : 'flex flex-col items-center gap-0.5 transition touch-manipulation cursor-pointer';
            btn.style.color = (t === 'trail') ? 'var(--sv-primary)' : 'var(--sv-text-dim)';
        }
        const btnM = document.getElementById(`nav-${t}-m`);
        if (btnM) {
            btnM.className = (t === 'trail')
                ? 'nav-m-btn nav-m-active flex flex-col items-center gap-0.5 font-medium touch-manipulation cursor-pointer transition'
                : 'nav-m-btn flex flex-col items-center gap-0.5 transition touch-manipulation cursor-pointer';
            btnM.style.color = (t === 'trail') ? 'var(--sv-primary)' : 'var(--sv-text-dim)';
        }
    });
}

/* El avance y las secciones del celular salen de la línea de arriba: src/ui/hojasMovil.js. */






/* ==========================================================================
   AUDIO DE LA FICHA
   ========================================================================== */













/* ==========================================================================
   SONIDO POR ESPECIE
   ========================================================================== */

function detenerAudioEspecie() {
    const controlador = window.senderoReproductor;
    if (controlador && typeof controlador.stopOwner === 'function') {
        controlador.stopOwner('shell-poi');
    }
}

/*
 * Al salir del recorrido (la portada o Elegir sendero) todo el audio se detiene: el canto o la
 * narración de la ficha, las fuentes espaciales y el ambiente. Al volver, entra de nuevo si el
 * visitante no lo silenció.
 */
function pausarAudioAlSalirDelRecorrido() {
    detenerAudioEspecie();
    // El visor 360 se oculta sin destruirse: corta todo su sonido, incluido el ambiente, y deja de dibujar.
    if (window.senderoRecorrido) window.senderoRecorrido.ocultar();
}

function reanudarAudioAlVolverAlRecorrido() {
    // De vuelta al recorrido, en la misma parada y sin recargar; el ambiente vuelve si no hay silencio.
    if (window.senderoRecorrido) window.senderoRecorrido.mostrar();
}


function sonarEspecie(id) {
    const item =
        buscarPunto(id);

    // Sin grabación del canto no suena nada.
    if (!item || !item.birdCallUrl) return;

    const controlador = window.senderoReproductor;
    if (!controlador) return;
    detenerAudioEspecie();
    controlador.playClip('shell-poi-bird', item.birdCallUrl, {
        owner: 'shell-poi',
        priority: 2
    }).catch(error => console.warn('Canto no disponible:', item.birdCallUrl, error));
}


function sonarNarracion(id) {
    const item =
        buscarPunto(id);

    if (
        !item ||
        !item.narrationUrl
    ) {
        return;
    }

    const controlador = window.senderoReproductor;
    if (!controlador) return;
    detenerAudioEspecie();
    controlador.playClip('shell-poi-narration', item.narrationUrl, {
        owner: 'shell-poi',
        priority: 3
    }).catch(error => {
        console.warn('Narración no disponible:', item.narrationUrl, error);
    });
}


// Transcripciones ya pedidas (id del punto a texto): cada archivo se pide una sola vez por visita.
const transcripcionesPedidas = new Map();

/** Cierra el bloque de la transcripción de la ficha abierta, si lo hay. */
function cerrarTranscripcion() {
    const bloque = document.getElementById('ficha-transcripcion');
    if (bloque) bloque.hidden = true;
    const boton = document.querySelector('.ficha-boton-transcripcion');
    if (boton) boton.setAttribute('aria-expanded', 'false');
}

/**
 * El botón «Transcripción» de la ficha: despliega o recoge el texto de la narración debajo de los botones.
 * El archivo es del mismo origen; el texto se pinta con textContent y nunca como HTML.
 */
async function alternarTranscripcion(id, boton) {
    const item = buscarPunto(id);
    const bloque = document.getElementById('ficha-transcripcion');
    if (!item || !item.transcriptUrl || !bloque || !boton) return;

    if (!bloque.hidden) {
        cerrarTranscripcion();
        return;
    }

    const texto = bloque.querySelector('.ficha-transcripcion-texto');
    bloque.hidden = false;
    boton.setAttribute('aria-expanded', 'true');

    if (transcripcionesPedidas.has(id)) {
        texto.textContent = transcripcionesPedidas.get(id);
        return;
    }

    texto.textContent = 'Cargando la transcripción…';
    try {
        const respuesta = await fetch(item.transcriptUrl);
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const contenido = (await respuesta.text()).replace(/\r\n?/g, '\n').trim();
        if (!contenido) throw new Error('archivo vacío');
        transcripcionesPedidas.set(id, contenido);
        // Si mientras tanto se cambió de punto, el bloque ya no está en pantalla y no se toca.
        if (bloque.isConnected) texto.textContent = contenido;
    } catch (error) {
        console.warn('Transcripción no disponible:', item.transcriptUrl, error);
        if (bloque.isConnected) texto.textContent = 'La transcripción no está disponible.';
    }
}


/* ==========================================================================
   MODELO 3D
   ========================================================================== */

// El modelo 3D vive en la ficha (visor model-viewer), que es la única de la carcasa.
function verModelo3D(id) {
    selectHotspot(id);
}


/* ==========================================================================
   CONTROL DE AUDIO AMBIENTAL (BOTÓN ALTAVOZ COLMAP / LUMA)
   ========================================================================== */

// El silencio es de la carcasa: se lo dice al visor 360 (que guarda la preferencia en sendero.audioMuted) y
// corta los clips de la ficha.
function toggleAmbientAudio() {
    const reproductor = window.senderoReproductor;
    const silenciar = reproductor ? !reproductor.isMuted() : !leerSilencioGuardado();
    if (reproductor) reproductor.setMuted(silenciar);
    if (window.senderoRecorrido) window.senderoRecorrido.silencio(silenciar);
    updateAmbientAudioButtons();
}

function leerSilencioGuardado() {
    try {
        return window.localStorage.getItem('sendero.audioMuted') === 'true';
    } catch (e) {
        return false;
    }
}

function updateAmbientAudioButtons() {
    const isPlaying = window.senderoReproductor ? window.senderoReproductor.isPlaying() : !leerSilencioGuardado();

    const btnPc = document.getElementById('btn-ambient-audio-toggle');
    const btnM = document.getElementById('btn-ambient-audio-toggle-m');

    const iconHtml = isPlaying
        ? '<i class="fa-solid fa-volume-high" style="color: var(--sv-primary);"></i>'
        : '<i class="fa-solid fa-volume-xmark" style="color: var(--sv-text-dim);"></i>';

    if (btnPc) {
        // innerHTML: plantilla fija, datos escapados (icono fijo, sin datos)
        btnPc.innerHTML = iconHtml;
        btnPc.classList.toggle('activa', isPlaying);
        btnPc.title = isPlaying ? 'Silenciar sonido de bosque' : 'Activar sonido de bosque';
    }
    if (btnM) {
        // innerHTML: plantilla fija, datos escapados (icono fijo, sin datos)
        btnM.innerHTML = iconHtml;
        btnM.title = isPlaying ? 'Silenciar sonido de bosque' : 'Activar sonido de bosque';
    }
}


/* ==========================================================================
   ÁLBUM DE BIODIVERSIDAD (PANTALLA INICIAL)
   ========================================================================== */

let currentAlbumCategory = 'all';
let currentAlbumSearchQuery = '';

function openBiodiversityAlbum() {
    const modal = document.getElementById('biodiversity-album-modal');
    if (!modal) return;
    // El álbum tapa la hoja de un punto: se cierra con ella su visor 3D.
    cerrarHojaSiEstaAbierta();
    modal.classList.remove('hidden');
    sincronizarVisor();
    // Cabecera del álbum y demás huecos que aún no se hayan llenado (la lista pudo tardar o fallar al cargar).
    llenarHuecosDeIlustracion();

    const searchInput = document.getElementById('album-search-input');
    if (searchInput) searchInput.value = '';
    currentAlbumSearchQuery = '';

    // Actualizar contadores de las pastillas
    const cAll = document.getElementById('album-tab-count-all');
    const cFauna = document.getElementById('album-tab-count-fauna');
    const cFlora = document.getElementById('album-tab-count-flora');
    const cPatrimonio = document.getElementById('album-tab-count-patrimonio');

    const delAlbum = itemsDelAlbum();
    if (cAll) cAll.innerText = delAlbum.length;
    if (cFauna) cFauna.innerText = delAlbum.filter(x => x.category === 'fauna').length;
    if (cFlora) cFlora.innerText = delAlbum.filter(x => x.category === 'flora').length;
    if (cPatrimonio) cPatrimonio.innerText = delAlbum.filter(x => x.category === 'patrimonio').length;

    renderBiodiversityAlbum(currentAlbumCategory);
}

function closeBiodiversityAlbum() {
    const modal = document.getElementById('biodiversity-album-modal');
    if (modal) {
        modal.classList.add('hidden');
    }
    sincronizarVisor();
}

function filterAlbumSpecies(category, btn) {
    currentAlbumCategory = category;
    document.querySelectorAll('.album-filter-pill').forEach(el => el.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderBiodiversityAlbum(category);
}

function searchAlbumSpecies(query) {
    currentAlbumSearchQuery = (query || '').toLowerCase().trim();
    renderBiodiversityAlbum(currentAlbumCategory);
}

function exploreSpecimenFromAlbum(id) {
    closeBiodiversityAlbum();
    startTrailExploration(false);
    setTimeout(() => {
        selectHotspot(id);
    }, 450);
}

function view3DFromAlbum(id) {
    closeBiodiversityAlbum();
    startTrailExploration(false);
    setTimeout(() => {
        verModelo3D(id);
    }, 450);
}

function createAlbumCardHTML(item, idx, enElRecorrido = new Set()) {
    const iconClass = item.icon || (item.category === 'fauna' ? 'fa-dove' : (item.category === 'flora' ? 'fa-seedling' : 'fa-landmark'));
    const has3D = !!item.modelUrl;
    const hasAudio = !!(item.birdCallUrl);
    const catName = item.category === 'fauna' ? 'Fauna' : (item.category === 'flora' ? 'Flora' : 'Patrimonio');
    const catClass = `card-cat-${item.category || 'patrimonio'}`;

    // Marcado de una tarjeta: se asigna con innerHTML en renderBiodiversityAlbum; todo dato va escapado
    // (figuraDelPunto y huecoEspecieHTML devuelven marcado propio ya escapado).
    return `
        <div class="album-species-card ${escaparHtml(catClass)}" data-specimen-id="${escaparHtml(item.id)}">
            <!-- Portada visual ilustrada con medallón botánico y badges -->
            <div class="album-card-cover">
                <span class="album-cover-badge-left">
                    #BIO-0${idx + 1} · ${catName}
                </span>

                <div class="album-cover-badge-right">
                    ${has3D ? `
                        <span class="album-feature-chip" title="Modelo 3D interactivo disponible">
                            <i class="fa-solid fa-cube text-[9px]"></i> 3D
                        </span>
                    ` : ''}
                    ${hasAudio ? `
                        <span class="album-feature-chip chip-audio" title="Audio y canto disponible">
                            <i class="fa-solid fa-volume-high text-[9px]"></i> Canto
                        </span>
                    ` : ''}
                </div>

                <!-- Medallón botánico central con icono representativo -->
                <div class="album-card-medallion">
                    ${figuraDelPunto(item, 'album-card-miniatura', '', iconClass)}
                    ${huecoEspecieHTML(item)}
                </div>
            </div>

            <!-- Identificación y taxonomía de la especie -->
            <div class="album-species-names">
                <h4 class="album-species-common">${escaparHtml(item.name)}</h4>
                ${item.scientific ? `<p class="album-species-scientific">${escaparHtml(item.scientific)}</p>` : ''}
                <div class="album-species-meta-row">
                    ${item.altitudeRange ? `
                        <span class="album-meta-pill">
                            <i class="fa-solid fa-mountain text-[8px] mr-1"></i>${escaparHtml(item.altitudeRange)}
                        </span>
                    ` : ''}
                    ${item.conservation ? `
                        <span class="album-meta-pill">
                            <i class="fa-solid fa-check text-[8px] mr-1" style="color: var(--sv-primary);"></i>${escaparHtml(item.conservation)}
                        </span>
                    ` : ''}
                </div>
                ${item.altitudeSource ? `<p class="fuente-altitud">Fuente: ${escaparHtml(item.altitudeSource)}</p>` : ''}
            </div>

            <!-- Descripción y curiosidad botánica/faunística -->
            ${(item.shortDesc || item.fullDesc || item.curiosity) ? `<p class="album-species-body">
                ${escaparHtml(item.shortDesc || item.fullDesc || item.curiosity)}
            </p>` : ''}

            <!-- Acciones interactivas de la tarjeta -->
            <div class="album-species-footer">
                ${hasAudio ? `
                    <button data-accion="sonarEspecie" data-arg="${escaparHtml(item.id)}" data-detener="1" class="album-btn-quick-audio" title="Escuchar canto">
                        <i class="fa-solid fa-volume-high"></i> Canto
                    </button>
                ` : ''}
                ${has3D ? `
                    <button data-accion="view3DFromAlbum" data-arg="${escaparHtml(item.id)}" data-detener="1" class="album-btn-quick-3d" title="Examinar modelo 3D">
                        <i class="fa-solid fa-cube"></i> 3D
                    </button>
                ` : ''}
                <button data-accion="exploreSpecimenFromAlbum" data-arg="${escaparHtml(item.id)}" data-detener="1" class="album-btn-explore" title="Abrir la ficha">
                    <i class="fa-solid fa-compass text-xs mr-1"></i>
                    <span>Explorar</span>
                </button>
                ${enElRecorrido.has(item.id) ? `<button data-accion="verEnElSendero" data-arg="${escaparHtml(item.id)}" data-detener="1" class="album-btn-explore" title="Ir a la parada de este punto en el recorrido">
                    <i class="fa-solid fa-location-dot text-xs mr-1"></i>
                    <span>Ver en el sendero</span>
                </button>` : ''}
            </div>
        </div>
    `;
}

function renderBiodiversityAlbum(category = 'all') {
    const grid = document.getElementById('biodiversity-album-grid');
    const badge = document.getElementById('album-count-badge');
    if (!grid) return;

    let items = itemsDelAlbum();

    // Filtro de búsqueda en tiempo real
    if (currentAlbumSearchQuery) {
        items = items.filter(item =>
            (item.name && item.name.toLowerCase().includes(currentAlbumSearchQuery)) ||
            (item.scientific && item.scientific.toLowerCase().includes(currentAlbumSearchQuery)) ||
            (item.typeLabel && item.typeLabel.toLowerCase().includes(currentAlbumSearchQuery)) ||
            (item.shortDesc && item.shortDesc.toLowerCase().includes(currentAlbumSearchQuery))
        );
    }

    if (category !== 'all') {
        items = items.filter(x => x.category === category);
    }

    if (badge) {
        badge.innerText = `${items.length} ${items.length === 1 ? 'registro' : 'registros'}`;
    }

    if (items.length === 0) {
        // innerHTML: plantilla fija, datos escapados (sin datos)
        grid.innerHTML = `
            <div class="col-span-full py-12 text-center text-xs" style="color: var(--sv-text-muted);">
                <i class="fa-solid fa-seedling text-2xl mb-2 block" style="color: var(--sv-primary);"></i>
                No se encontraron especies que coincidan con la búsqueda.
            </div>
        `;
        return;
    }

    // innerHTML: plantilla fija, datos escapados (createAlbumCardHTML escapa cada dato)
    const enElRecorrido = idsDelRecorrido();
    grid.innerHTML = items.map((item, idx) => createAlbumCardHTML(item, idx, enElRecorrido)).join('');
    llenarHuecosDeIlustracion(grid);
}

// Stubs de compatibilidad segura
function openSearchModal() {}
function closeSearchModal() {}
function handleSearch() {}

/* ==========================================================================
   PREPARAR VISITA — FICHA TÉCNICA Y REQUISITOS EAAB
   ========================================================================== */

/*
 * Datos de los senderos (RNF-009): config/senderos.json trae los nueve senderos de la EAAB por
 * sector y, en el disponible, las cifras de lo que se recorre en la app con su método. Sumar un
 * sendero es agregar una entrada. El tiempo de visita se calcula a 0,5 m/s y se redondea a 5
 * minutos. La portada es general y no lleva cifras de un sendero: las ve quien elige el sendero.
 */
const SENDEROS_URL = 'config/senderos.json';
let promesaSenderos = null;

function cargarSenderos() {
    if (!promesaSenderos) {
        promesaSenderos = fetch(SENDEROS_URL).then((respuesta) => {
            if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
            return respuesta.json();
        });
    }
    return promesaSenderos;
}

/** Textos de las cifras de un sendero disponible (null si no trae cifras completas). */
function textosDelSendero(datos) {
    const metros = Number(datos?.recorribleMetros);
    const subida = Number(datos?.subidaMetros);
    const minimo = Number(datos?.altitudMin);
    const maximo = Number(datos?.altitudMax);
    if (![metros, subida, minimo, maximo].every(Number.isFinite)) return null;
    const cifra = (n) => n.toLocaleString('es-CO', { maximumFractionDigits: 0 });
    const minutos = Math.max(5, Math.round(metros / 0.5 / 60 / 5) * 5);
    return {
        recorrido: `${cifra(metros)} m recorribles`,
        subida: `+${cifra(subida)} m de subida`,
        altitud: `${cifra(minimo)} a ${cifra(maximo)} m de altitud`,
        visita: `Unos ${minutos} minutos de visita`,
        distancia: `${cifra(metros)} m`,
        desnivel: `+${cifra(subida)} m`,
        tiempo: `unos ${minutos} min`
    };
}

/**
 * Lo medido de un recorrido en fotos 360 (config/senderos.json, datos.paradas y datos.puntosDeInteres): las
 * paradas y los puntos del recorrido. Devuelve las líneas que se pueden mostrar, o null si el sendero no
 * trae ninguna; lo que el recorrido no trae no sale.
 */
function textosDelRecorridoEnFotos(datos) {
    const paradas = Number(datos?.paradas);
    const puntos = Number(datos?.puntosDeInteres);
    const lineas = [];
    if (Number.isFinite(paradas) && paradas > 0) lineas.push(`Recorrido en fotos 360 · ${paradas} paradas`);
    if (Number.isFinite(puntos) && puntos > 0) lineas.push(`${puntos} puntos de interés`);
    return lineas.length ? lineas : null;
}

// Precarga inmediata de assets visuales WebP para evitar microstutters
try {
    const _imgP1 = new Image(); _imgP1.src = 'assets/portada-mirador.webp';
} catch (e) {}

const CHECKLIST_STORAGE_KEY = 'sv_visit_checklist_state';
const SECTORES_NOMBRE = { norte: 'Norte', centro: 'Centro', sur: 'Sur' };

function getChecklistState() {
    try {
        const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
        if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {};
}

function saveChecklistState(state) {
    try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
}

function updateChecklistUI() {
    const state = getChecklistState();
    const tarjetas = [...document.querySelectorAll('#preparar-checklist .checklist-item-card')];
    const total = tarjetas.length;
    let checkedCount = 0;

    tarjetas.forEach((card, i) => {
        const isChecked = !!state[i];
        if (isChecked) checkedCount++;
        card.classList.toggle('is-checked', isChecked);
        const checkIcon = document.getElementById(`checklist-icon-${i}`);
        if (checkIcon) {
            // innerHTML: plantilla fija, datos escapados (icono fijo, sin datos)
            checkIcon.innerHTML = isChecked ? '<i class="fa-solid fa-check"></i>' : '';
        }
    });

    const counter = document.getElementById('checklist-counter-badge');
    if (counter) {
        counter.innerText = `${checkedCount}/${total} listo`;
        if (total > 0 && checkedCount === total) {
            counter.style.background = 'var(--sv-primary-surface)';
            counter.style.color = 'var(--sv-primary)';
            counter.style.borderColor = 'var(--sv-primary-border)';
            counter.style.boxShadow = '0 0 12px var(--sv-primary-glow)';
        } else {
            counter.style.background = 'var(--sv-secondary-surface)';
            counter.style.color = 'var(--sv-secondary)';
            counter.style.borderColor = 'var(--sv-secondary-border)';
            counter.style.boxShadow = 'none';
        }
    }
}

function toggleChecklistItem(index) {
    const state = getChecklistState();
    state[index] = !state[index];
    saveChecklistState(state);
    updateChecklistUI();
}

/**
 * Arma Preparar visita de un sendero con config/senderos.json (RNF-009): las cifras solo en los
 * disponibles, el ecosistema y el mapa de hitos solo si el sendero los trae, el texto del sector,
 * las recomendaciones del equipo, la lista «Antes de salir» y las reglas del Acueducto. El campo
 * «revisado» de los textos es para Juan y el equipo: no se muestra.
 */
function armarPrepararVisita(sendero, datos) {
    const visita = sendero.visita || {};
    const general = datos.visitaGeneral || {};
    const disponible = sendero.estado === 'disponible';
    const poner = (id, texto) => { const el = document.getElementById(id); if (el) el.innerText = texto; };
    const mostrar = (id, visible) => { const el = document.getElementById(id); if (el) el.hidden = !visible; };

    poner('preparar-trail-title', sendero.nombre);
    const sub = document.getElementById('preparar-trail-sub');
    if (sub) {
        // innerHTML: plantilla fija, datos escapados
        sub.innerHTML = `<i class="fa-solid fa-location-dot mr-1.5" style="color: var(--sv-primary);"></i>${escaparHtml(`Sector ${SECTORES_NOMBRE[sendero.sector] || sendero.sector} · Cerros Orientales · Bogotá`)}`;
    }

    // Cifras: solo los senderos disponibles las traen; los demás dicen que las fuentes no las publican.
    const textos = disponible ? textosDelSendero(sendero.datos) : null;
    mostrar('preparar-cifras', Boolean(textos));
    mostrar('preparar-sin-cifras', !textos);
    // Sin cifras de longitud, el sendero dice lo que sí se midió; sin nada, que las fuentes no lo publican.
    const sinCifras = document.getElementById('preparar-sin-cifras');
    if (sinCifras) {
        if (!sinCifras.dataset.textoOriginal) sinCifras.dataset.textoOriginal = sinCifras.textContent;
        const delRecorrido = disponible && !textos ? textosDelRecorridoEnFotos(sendero.datos) : null;
        sinCifras.textContent = delRecorrido ? delRecorrido.join(' · ') : sinCifras.dataset.textoOriginal;
    }
    if (textos) {
        poner('preparar-stat-distance', textos.distancia);
        poner('preparar-stat-elevation', textos.desnivel);
        poner('preparar-stat-time', textos.tiempo);
    }

    // Ecosistema y mapa de hitos: solo con descripción y hitos.
    const trae = Boolean(visita.descripcion && Array.isArray(visita.hitos) && visita.hitos.length);
    mostrar('preparar-eco-bloque', trae);
    if (trae) {
        poner('preparar-eco-tag', visita.etiquetaEcosistema || '');
        poner('preparar-eco-desc', visita.descripcion);
        const banner = document.getElementById('preparar-eco-banner');
        if (banner && visita.imagen) banner.style.backgroundImage = `url('${visita.imagen}')`;
        const mapa = document.getElementById('preparar-map-img');
        if (mapa && visita.imagenMapa) mapa.style.backgroundImage = `url('${visita.imagenMapa}')`;
        const hitos = document.getElementById('preparar-map-hitos');
        if (hitos) {
            // innerHTML: plantilla fija, datos escapados
            hitos.innerHTML = visita.hitos.map((h, idx) => `
                <span class="map-waypoint-pill">
                    <span class="w-2 h-2 rounded-full ${idx % 2 === 0 ? 'bg-emerald-600' : 'bg-emerald-500'}"></span> ${escaparHtml(h)}
                </span>
            `).join('');
        }
    }

    // En este sector y recomendaciones del equipo
    const sector = datos.sectores?.[sendero.sector];
    mostrar('preparar-sector-bloque', Boolean(sector?.texto));
    poner('preparar-sector-texto', sector?.texto || '');
    const recomendaciones = Array.isArray(visita.recomendacionesEquipo) ? visita.recomendacionesEquipo : [];
    mostrar('preparar-equipo-bloque', recomendaciones.length > 0);
    const equipo = document.getElementById('preparar-equipo-lista');
    // innerHTML: plantilla fija, datos escapados
    if (equipo) equipo.innerHTML = recomendaciones.map((r) => `<li>${escaparHtml(r)}</li>`).join('');

    // Antes de salir: lista interactiva
    const antes = Array.isArray(general.antesDeSalir) ? general.antesDeSalir : [];
    const lista = document.getElementById('preparar-checklist');
    if (lista) {
        // innerHTML: plantilla fija, datos escapados (los índices son números)
        lista.innerHTML = antes.map((item, i) => `
            <div id="checklist-item-${i}" data-accion="toggleChecklistItem" data-arg="${i}" class="checklist-item-card">
                <div id="checklist-icon-${i}" class="checklist-checkbox"></div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-2 mb-1 flex-wrap">
                        <h4 class="text-xs sm:text-[14px] font-bold font-syne" style="color: var(--sv-text-primary);">${escaparHtml(item.titulo)}</h4>
                        <span class="checklist-badge-obligatorio">${item.obligatorio === true ? 'Obligatorio' : 'Recomendado'}</span>
                    </div>
                    <p class="text-xs sm:text-[12.5px] font-medium leading-relaxed" style="color: var(--sv-text-muted);">${escaparHtml(item.texto)}</p>
                </div>
            </div>
        `).join('');
    }

    // Reglas del Acueducto y horario
    const reglas = Array.isArray(general.reglas) ? general.reglas : [];
    const listaReglas = document.getElementById('preparar-reglas-lista');
    if (listaReglas) {
        // innerHTML: plantilla fija, datos escapados
        listaReglas.innerHTML = reglas.map((r) => `<li><strong>${escaparHtml(r.titulo)}.</strong> ${escaparHtml(r.texto)}</li>`).join('');
    }
    const horario = reglas.find((r) => r.titulo === 'Horario');
    poner('preparar-horario-texto', horario ? horario.texto : '');

    // Pie: solo los disponibles se pueden recorrer
    mostrar('preparar-btn-iniciar', disponible);
}

/**
 * Abre Preparar visita de un sendero (sin id, el sendero disponible). Va por encima de la portada y
 * de Elegir sendero; «Volver» la cierra y deja a la vista la pantalla desde donde se abrió.
 */
async function openPrepararVisita(id) {
    closeBiodiversityAlbum();
    closeBottomSheet();
    closeTabPanel();
    const modal = document.getElementById('preparar-visita-modal');
    if (!modal) return;
    let datos;
    try {
        datos = await cargarSenderos();
    } catch (error) {
        console.warn('No se pudieron leer los datos de los senderos (config/senderos.json):', error);
        return;
    }
    const senderos = datos.senderos || [];
    const sendero = senderos.find((s) => s.id === id) || senderos.find((s) => s.estado === 'disponible') || senderos[0];
    if (!sendero) return;
    armarPrepararVisita(sendero, datos);
    modal.classList.remove('hidden');
    const cuerpo = modal.querySelector('.preparar-scroll-container');
    if (cuerpo) cuerpo.scrollTop = 0;
    updateChecklistUI();
}

function closePrepararVisita() {
    const modal = document.getElementById('preparar-visita-modal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function launchExplorationFromVisit() {
    closePrepararVisita();
    // Si se abrió desde Elegir sendero, esa pantalla se cierra al entrar al recorrido.
    if (typeof window.cerrarSenderos === 'function') window.cerrarSenderos();
    startTrailExploration(false);
}

/* ==========================================================================
   LOBBY DE SELECCIÓN DE SENDEROS (VENTANA INICIAL)
   ========================================================================== */

function openTrailLobby() {
    pausarAudioAlSalirDelRecorrido();
    closeBottomSheet();
    closeTabPanel();
    closeBiodiversityAlbum();
    const lobby = document.getElementById('trail-lobby');
    if (lobby) {
        lobby.classList.add('reopened');
        lobby.classList.remove('lobby-hidden');
    }
}

function closeTrailLobby() {
    const lobby = document.getElementById('trail-lobby');
    if (lobby) {
        lobby.classList.add('lobby-hidden');
        lobby.classList.remove('reopened');
    }
}

let isTrailTransitioning = false;

function startTrailExploration() {
    if (isTrailTransitioning) return;
    const lobby = document.getElementById('trail-lobby');
    if (!lobby || lobby.classList.contains('lobby-hidden')) return;

    try {
        sessionStorage.setItem('sv_exploring', 'true');
    } catch (e) {}

    isTrailTransitioning = true;
    lobby.classList.add('hero-transitioning-out');

    // El recorrido es el visor 360: recién ahora se pide (con el gesto del visitante, que también despierta su audio).
    if (window.senderoRecorrido) window.senderoRecorrido.entrar();

    // Marcar visita para fluidez inmediata
    localStorage.setItem('sv_onboarding_completed', 'true');

    // Transición cinematográfica: desvanecimiento suave y revelado del entorno
    setTimeout(() => {
        closeTrailLobby();
        lobby.classList.remove('hero-transitioning-out');
        isTrailTransitioning = false;
    }, 780);
}

/* ==========================================================================
   ONBOARDING DE PRIMERA VEZ (TUTORIAL SIN SONIDO)
   ========================================================================== */

let currentOnboardingStep = 0;
const ONBOARDING_STEPS = [
    {
        icon: 'fa-arrows-up-down-left-right',
        color: 'var(--sv-primary)',
        title: 'Explora el Entorno 360°',
        desc: 'Arrastra con tu dedo en el celular o con el ratón en la pantalla para girar la vista en cualquier dirección y contemplar los estratos del bosque.'
    },
    {
        icon: 'fa-person-walking',
        color: 'var(--sv-secondary)',
        title: 'Camina por el Sendero',
        desc: 'Toca las flechas luminosas situadas sobre el camino para avanzar y retroceder paso a paso a lo largo del trazado real.'
    },
    {
        icon: 'fa-cube',
        color: 'var(--sv-primary-hover)',
        title: 'Descubre Especies y 3D',
        desc: 'Toca los medallones flotantes para consultar la ficha botánica, escuchar cantos de aves y examinar modelos 3D interactivos.'
    }
];

function renderOnboardingStep(index) {
    const step = ONBOARDING_STEPS[index];
    const container = document.getElementById('onboarding-step-container');
    const prevBtn = document.getElementById('ob-btn-prev');
    const nextBtn = document.getElementById('ob-btn-next');
    
    if (!container || !step) return;

    // innerHTML: plantilla fija, datos escapados
    container.innerHTML = `
        <div class="onboarding-visual-bubble" style="color: ${escaparHtml(step.color)};">
            <div class="pulse-indicator" style="border-color: ${escaparHtml(step.color)}60;"></div>
            <i class="fa-solid ${escaparHtml(step.icon)}"></i>
        </div>
        <h3 class="onboarding-step-title">${escaparHtml(step.title)}</h3>
        <p class="onboarding-step-desc">${escaparHtml(step.desc)}</p>
    `;

    // Actualizar dots
    for (let i = 0; i < ONBOARDING_STEPS.length; i++) {
        const dot = document.getElementById(`ob-dot-${i}`);
        if (dot) {
            dot.classList.toggle('active', i === index);
        }
    }

    if (prevBtn) {
        prevBtn.style.visibility = index === 0 ? 'hidden' : 'visible';
    }
    if (nextBtn) {
        if (index === ONBOARDING_STEPS.length - 1) {
            // innerHTML: plantilla fija, datos escapados (texto e icono fijos)
            nextBtn.innerHTML = '¡Comenzar Recorrido! <i class="fa-solid fa-check ml-1"></i>';
        } else {
            // innerHTML: plantilla fija, datos escapados (texto e icono fijos)
            nextBtn.innerHTML = 'Siguiente <i class="fa-solid fa-arrow-right ml-1"></i>';
        }
    }
}

function openOnboarding(force = false) {
    if (!force && localStorage.getItem('sv_onboarding_completed')) {
        return;
    }
    closeTrailLobby();
    closeBottomSheet();
    closeTabPanel();
    currentOnboardingStep = 0;
    const guide = document.getElementById('onboarding-guide');
    if (guide) {
        guide.classList.remove('onboarding-hidden');
        renderOnboardingStep(0);
    }
}

function closeOnboarding() {
    const guide = document.getElementById('onboarding-guide');
    if (guide) {
        guide.classList.add('onboarding-hidden');
    }
}

function nextOnboardingStep() {
    if (currentOnboardingStep < ONBOARDING_STEPS.length - 1) {
        currentOnboardingStep++;
        renderOnboardingStep(currentOnboardingStep);
    } else {
        finishOnboarding();
    }
}

function prevOnboardingStep() {
    if (currentOnboardingStep > 0) {
        currentOnboardingStep--;
        renderOnboardingStep(currentOnboardingStep);
    }
}

function skipOnboarding() {
    localStorage.setItem('sv_onboarding_completed', 'true');
    closeOnboarding();
}

function finishOnboarding() {
    localStorage.setItem('sv_onboarding_completed', 'true');
    closeOnboarding();
}

function initLobby() {
    const lobby = document.getElementById('trail-lobby');
    const isExploring = sessionStorage.getItem('sv_exploring') === 'true';

    if (isExploring) {
        if (lobby) {
            lobby.classList.add('lobby-hidden');
        }
        if (window.senderoRecorrido) window.senderoRecorrido.entrar();
    } else {
        if (lobby) {
            lobby.classList.remove('lobby-hidden');
        }
    }

    const btnExplore = document.getElementById('btn-hero-explore');
    const btnBiodiversity = document.getElementById('btn-hero-biodiversity');

    if (btnExplore) {
        // La portada es general: «Explorar los senderos» lleva a Elegir sendero, y de ahí se entra al recorrido.
        const handleExplore = (e) => {
            if (e.type === 'touchend') e.preventDefault();
            if (typeof mostrarSenderos === 'function') mostrarSenderos();
            else startTrailExploration(false);
        };
        btnExplore.addEventListener('click', handleExplore);
        btnExplore.addEventListener('touchend', handleExplore, { passive: false });
    }

    if (btnBiodiversity) {
        const handleBio = (e) => {
            if (e.type === 'touchend') e.preventDefault();
            openBiodiversityAlbum();
        };
        btnBiodiversity.addEventListener('click', handleBio);
        btnBiodiversity.addEventListener('touchend', handleBio, { passive: false });
    }
}

/* ==========================================================================
   RECORRIDO 360: lo que la carcasa hace con lo que dice el visor (src/controllers/Recorrido360.js)
   ========================================================================== */

/**
 * Le avisa al visor si hay algo encima del recorrido (la ficha, el álbum o la Bitácora): con algo abierto
 * deja de dibujar. Se calcula una vez por cambio de pantalla, al terminar lo que se esté haciendo, para no
 * mandar «cerrada» y «abierta» seguidas cuando una ficha reemplaza al álbum.
 */
let sincronizacionPendiente = false;

function sincronizarVisor() {
    if (sincronizacionPendiente) return;
    sincronizacionPendiente = true;
    queueMicrotask(() => {
        sincronizacionPendiente = false;
        if (!window.senderoRecorrido) return;
        const hoja = document.getElementById('bottom-sheet');
        const panel = document.getElementById('tab-panel-container');
        const album = document.getElementById('biodiversity-album-modal');
        const hayAlgoAbierto = Boolean(
            (hoja && !hoja.classList.contains('translate-y-full')) ||
            (panel && !panel.classList.contains('hidden')) ||
            (album && !album.classList.contains('hidden')) ||
            // la ayuda de la primera vez no pausa el visor (data-sin-pausa): ver src/ui/ayudaMovimiento.js
            document.querySelector('.hoja-movil--abierta:not([data-sin-pausa])')
        );
        window.senderoRecorrido.fichaAbierta(hayAlgoAbierto);
    });
}

/** La tarjeta de seguimiento sale de lo que dice el visor en cada parada; la altitud, el desnivel y la pendiente no salen. */
function pintarSeguimiento(parada) {
    const porcentaje = Math.round(parada.progreso * 100);
    window.sendero_progreso_pct = porcentaje;
    const ponerTexto = (id, texto) => {
        const el = document.getElementById(id);
        if (el) el.textContent = texto;
    };
    const textoPorcentaje = `Progreso del sendero · ${porcentaje} %`;
    ponerTexto('progreso-pct', textoPorcentaje);
    ponerTexto('progreso-pct-m', textoPorcentaje);
    for (const id of ['carga-barra-hud', 'carga-barra-hud-m']) {
        const barra = document.getElementById(id);
        if (barra) barra.style.width = `${porcentaje}%`;
    }
    const textoParada = `Parada ${parada.indice} de ${parada.total}`;
    ponerTexto('hud-parada', textoParada);
    ponerTexto('hud-parada-m', textoParada);

    const hito = parada.siguienteHito;
    const textoHito = hito && hito.nombre
        ? `${hito.nombre} · en ${hito.paradasFaltan} ${hito.paradasFaltan === 1 ? 'parada' : 'paradas'}`
        : '';
    ponerTexto('hud-eta', textoHito);
    ponerTexto('hud-eta-m', textoHito);
    const fila = document.getElementById('hud-proximo-fila');
    if (fila) fila.hidden = !textoHito;
    const bloque = document.getElementById('hud-proximo-bloque-m');
    if (bloque) bloque.hidden = !textoHito;
    actualizarFilaMovil();
}

/** «Ver en el sendero» del álbum: cierra el álbum, entra al recorrido si aún no se ha entrado y lleva el visor a la parada del punto. */
function verEnElSendero(id) {
    closeBiodiversityAlbum();
    const portada = document.getElementById('trail-lobby');
    if (portada && !portada.classList.contains('lobby-hidden')) startTrailExploration(false);
    else if (window.senderoRecorrido) window.senderoRecorrido.mostrar();
    if (window.senderoRecorrido) window.senderoRecorrido.irAPoi(id);
}
window.verEnElSendero = verEnElSendero;

window.addEventListener('sv360:listo', (evento) => {
    aplicarPoisDelRecorrido(evento.detail.pois);
    precargarVisorModelos();
});
window.addEventListener('sv360:parada', (evento) => pintarSeguimiento(evento.detail));
// Tocar un ave, su nombre o un marcador en el visor abre la ficha de la carcasa y deja el punto como visto.
window.addEventListener('sv360:abrir-ficha', (evento) => {
    const item = buscarPunto(evento.detail.poiId);
    if (!item) return;
    if (!item.discovered) {
        item.discovered = true;
        updateDiscoveredProgress();
    }
    selectHotspot(item.id);
});

/* ==========================================================================
   ARRANQUE
   ========================================================================== */

/*
 * Estas funciones son llamadas desde el HTML,
 * por eso se exponen explícitamente en window.
 */

window.selectHotspot = selectHotspot;
window.closeBottomSheet = closeBottomSheet;
window.cerrarFicha = cerrarFicha;
window.markAsDiscovered = markAsDiscovered;
window.switchTab = switchTab;
window.closeTabPanel = closeTabPanel;

window.openSearchModal = openSearchModal;
window.closeSearchModal = closeSearchModal;
window.handleSearch = handleSearch;

// Biodiversidad y Audio Ambiental
window.openBiodiversityAlbum = openBiodiversityAlbum;
window.closeBiodiversityAlbum = closeBiodiversityAlbum;
window.filterAlbumSpecies = filterAlbumSpecies;
window.searchAlbumSpecies = searchAlbumSpecies;
window.renderBiodiversityAlbum = renderBiodiversityAlbum;
window.exploreSpecimenFromAlbum = exploreSpecimenFromAlbum;
window.view3DFromAlbum = view3DFromAlbum;
window.toggleAmbientAudio = toggleAmbientAudio;

window.sonarEspecie = sonarEspecie;
window.sonarNarracion = sonarNarracion;
window.alternarTranscripcion = alternarTranscripcion;

window.verModelo3D = verModelo3D;

// Preparar Visita (Ficha Técnica & Requisitos)
window.openPrepararVisita = openPrepararVisita;
window.closePrepararVisita = closePrepararVisita;
window.toggleChecklistItem = toggleChecklistItem;
window.launchExplorationFromVisit = launchExplorationFromVisit;

// Lobby & Onboarding
window.openTrailLobby = openTrailLobby;
window.closeTrailLobby = closeTrailLobby;
window.startTrailExploration = startTrailExploration;
window.openOnboarding = openOnboarding;
window.closeOnboarding = closeOnboarding;
window.nextOnboardingStep = nextOnboardingStep;
window.prevOnboardingStep = prevOnboardingStep;
window.skipOnboarding = skipOnboarding;
window.finishOnboarding = finishOnboarding;


/* ==========================================================================
   INICIO
   ========================================================================== */

/*
 * El catálogo manda:
 * primero se lee config/pois.json y después se intenta
 * enganchar al visor.
 *
 * Si el catálogo falla, el visor sigue funcionando.
 */

// Los huecos de ilustración se llenan cuanto antes: el de la pantalla de carga vive solo mientras baja la escena.
llenarHuecosDeIlustracion();

cargarCatalogo()
    .catch(error => {
        console.error(
            'No se pudo leer el catálogo de puntos:',
            error
        );
    })
    .finally(() => {
        updateDiscoveredProgress();
        leerModoDelAlbum();
        updateAmbientAudioButtons();
        initLobby();
        llenarHuecosDeIlustracion();

        // Atajos de teclado unificados para la expedición (WCAG 2.1 Esc Dismissal)
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeBiodiversityAlbum();
                closePrepararVisita();
                closeBottomSheet();
                closeTabPanel();
                closeOnboarding();
                const lobby = document.getElementById('trail-lobby');
                if (lobby && lobby.classList.contains('reopened')) {
                    // La portada se reabrió desde el cierre del recorrido: al cerrarla vuelve el visor, que seguía oculto.
                    closeTrailLobby();
                    reanudarAudioAlVolverAlRecorrido();
                }
                if (window.app && typeof window.app.fire === 'function') {
                    window.app.fire('poi:request-close');
                }
            }
        });
    });