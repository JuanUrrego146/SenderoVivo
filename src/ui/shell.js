/*
 * Cascarón de interfaz de Eybar Viasus montado sobre el visor real.
 * Origen: design/interfaz/original-tailwind/app.js
 *
 * Adaptaciones de integración:
 *   · El fondo ES el visor 3DGS real.
 *   · Los puntos de interés se anclan al trazado real.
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

// Texto largo: se quitan las anotaciones y queda el resto de la frase.
function textoVisible(texto) {
    if (typeof texto !== 'string') return '';
    return texto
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
        // La ficha patrimonial omite la distribución altitudinal (RF-030): nada de inventar una altitud.
        altitudeRange: cat === 'patrimonio' ? '' : campoVisible(poi.altitudeRange),
        sightingTips: campoVisible(poi.sightingTips),
        fieldIdTips: campoVisible(poi.fieldIdTips),

        discovered: false,

        anchor: poi.trailAnchor || {
            d: 0,
            lat: 0,
            alt: 1
        },

        // Rutas reales declaradas en config/pois.json
        modelUrl: poi.modelUrl || '',
        previewUrl: poi.previewUrl || '',
        sceneId: poi.sceneId || '',
        illustrationUrl: poi.illustrationUrl || '',
        idleAnimation: poi.idleAnimation || '',
        narrationUrl: poi.narrationUrl || '',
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

function itemsDelAlbum() {
    return modoAlbum === 'recorrido' ? trailData : catalogoCompleto;
}

async function leerModoDelAlbum() {
    try {
        const datos = await cargarSenderos();
        const sendero = (datos.senderos || []).find((s) => s.render === 'recorrido-360');
        modoAlbum = sendero && sendero.album === 'recorrido' ? 'recorrido' : 'todos';
    } catch (error) {
        console.warn('No se pudo leer el modo del álbum (config/senderos.json):', error);
    }
}

// Una ficha, un canto o una narración se piden por id a todo el catálogo, no solo a los puntos del recorrido.
function buscarPunto(id) {
    return catalogoCompleto.find(x => x.id === id);
}

// Los ids de los puntos que tiene el recorrido 360; vacío mientras el visor no ha dicho «listo».
function idsDelRecorrido() {
    const estado = window.senderoRecorrido && window.senderoRecorrido.estado().listo;
    return new Set(estado ? estado.pois : []);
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

let currentFilter = 'all';


/* ==========================================================================
   ENGANCHE AL VISOR REAL — PlayCanvas
   ========================================================================== */

let visorApp = null;
let visorCamara = null;
let anclas = null;


/**
 * Calcula la posición de mundo de cada POI a partir del trazado real.
 */
function prepararAnclas() {
    const tour = window.senderoTour;

    if (
        !tour ||
        !tour.trailPath ||
        !tour.trailPath.isUsable ||
        !visorCamara
    ) {
        return false;
    }

    const path = tour.trailPath;

    const posicionCamara = visorCamara.getPosition();
    const Vec3C = posicionCamara.constructor;

    anclas = {};

    for (const item of trailData) {
        const pos = new Vec3C();
        const dir = new Vec3C();

        const distancia = Number(item.anchor?.d ?? 0);
        const lateral = Number(item.anchor?.lat ?? 0);
        const altitud = Number(item.anchor?.alt ?? 1);

        path.positionAt(distancia, pos);
        path.directionAt(distancia, dir);

        /*
         * Desplazamiento lateral perpendicular al avance.
         */
        pos.x += -dir.z * lateral;
        pos.z += dir.x * lateral;

        /*
         * Altura adicional del POI.
         */
        pos.y += altitud;

        anclas[item.id] = pos;
    }

    return true;
}


/* ==========================================================================
   HOTSPOTS
   ========================================================================== */

const nodosHotspot = {};


/**
 * Construye los hotspots una sola vez.
 */
function construirHotspots() {
    const overlay = document.getElementById('hotspots-overlay');

    if (!overlay) return;

    overlay.replaceChildren();

    /*
     * Limpia referencias anteriores.
     */
    for (const key of Object.keys(nodosHotspot)) {
        delete nodosHotspot[key];
    }

    for (const item of trailData) {
        const el = document.createElement('div');

        el.className =
            'absolute pointer-events-auto cursor-pointer group z-30 touch-manipulation';

        el.style.cssText =
            'left:0; top:0; display:none; will-change:transform;';

        // Lo que dice el dato (typeLabel, el mismo de la ficha); sin él, solo el nombre de la categoría.
        const categoryTag = campoVisible(item.typeLabel)
            || ({ fauna: 'Fauna', flora: 'Flora' }[item.category] || 'Patrimonio');

        // innerHTML: plantilla fija, datos escapados
        el.innerHTML = `
            <div class="poi-beacon" data-category="${escaparHtml(item.category)}" style="--poi-color: ${escaparHtml(item.color)};">
                <div class="poi-shockwave-ring ring-1"></div>
                <div class="poi-shockwave-ring ring-2"></div>
                <div class="poi-orbit-track">
                    <div class="poi-orbit-spark"></div>
                </div>
                <div class="poi-gem-body">
                    <div class="poi-gem-inner">
                        ${figuraDelPunto(item, 'poi-gem-miniatura', 'poi-gem-icon', item.icon)}
                    </div>
                </div>
                <div class="poi-hologram-card">
                    <div class="poi-hologram-header">
                        <span class="poi-cat-badge">
                            <span class="poi-cat-dot"></span>
                            ${escaparHtml(categoryTag)}
                        </span>
                        ${item.modelUrl ? `<span class="poi-3d-tag"><i class="fa-solid fa-cube text-[8px]"></i> 3D</span>` : ''}
                    </div>
                    <div class="poi-specimen-name">${escaparHtml(item.name)}</div>
                    ${item.scientific ? `<div class="poi-scientific-name">${escaparHtml(item.scientific)}</div>` : ''}
                    <div class="poi-cta-hint">
                        <span>${item.category === 'patrimonio' ? 'Ver ficha' : 'Explorar espécimen'}</span>
                        <i class="fa-solid fa-chevron-right text-[8px]"></i>
                    </div>
                </div>
            </div>
        `;

        el.addEventListener('click', (e) => {
            e.stopPropagation();
            selectHotspot(item.id);
        });
        el.addEventListener('touchend', (e) => {
            e.stopPropagation();
            selectHotspot(item.id);
        });

        overlay.appendChild(el);

        nodosHotspot[item.id] = el;
    }
}


/**
 * Actualiza la posición de los hotspots en cada frame.
 */
function updateHotspotsOverlay() {
    if (!visorCamara || !anclas) return;

    const w = window.innerWidth;
    const h = window.innerHeight;

    const camPos = visorCamara.getPosition();
    const camFwd = visorCamara.forward;
    let cercano = null;
    let distanciaCercano = Infinity;

    for (const item of trailData) {
        const el = nodosHotspot[item.id];

        if (!el) continue;

        const world = anclas[item.id];

        /*
         * Comprobación de ancla válida en mundo 3D.
         */
        if (!world) {
            el.style.display = 'none';
            continue;
        }

        /*
         * Vector cámara → POI.
         */
        const vx = world.x - camPos.x;
        const vy = world.y - camPos.y;
        const vz = world.z - camPos.z;

        /*
         * Si está detrás de la cámara, no se muestra.
         */
        const frente =
            camFwd.x * vx +
            camFwd.y * vy +
            camFwd.z * vz;

        if (frente < 0.3) {
            el.style.display = 'none';
            continue;
        }

        /*
         * Proyección de mundo → pantalla.
         */
        const p = visorCamara.camera.worldToScreen(world);

        if (
            p.x < -60 ||
            p.x > w + 60 ||
            p.y < -60 ||
            p.y > h + 60
        ) {
            el.style.display = 'none';
            continue;
        }

        el.style.display = 'block';

        el.style.transform =
            `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;

        const distancia = Math.hypot(vx, vy, vz);
        if (distancia < DISTANCIA_TARJETA_M && distancia < distanciaCercano) {
            cercano = item;
            distanciaCercano = distancia;
        }

        /*
         * Un punto con modelo que se ve y está cerca: su .glb se adelanta.
         */
        if (
            item.modelUrl &&
            !modelosAdelantados.has(item.id) &&
            Math.hypot(vx, vy, vz) < DISTANCIA_ADELANTO_M
        ) {
            adelantarModelo(item);
        }
    }

    actualizarTarjetaCercana(cercano);
}


/*
 * Tarjeta del punto cercano: la vista previa de un punto (nombre, categoría, «Explorar») solo
 * aparece cuando hay uno visible a menos de DISTANCIA_TARJETA_M de la cámara, y va arriba de
 * la barra de secciones, no pegada al medallón ni en una esquina: la mitad de abajo es del camino.
 */
const DISTANCIA_TARJETA_M = 6;
let tarjetaCercana = null;
let idTarjetaCercana = null;

function actualizarTarjetaCercana(item) {
    const id = item ? item.id : null;
    if (id === idTarjetaCercana) return;
    idTarjetaCercana = id;
    if (!tarjetaCercana) {
        const shell = document.getElementById('shell');
        if (!shell) return;
        tarjetaCercana = document.createElement('div');
        tarjetaCercana.className = 'poi-hologram-card punto-cercano';
        tarjetaCercana.setAttribute('role', 'button');
        tarjetaCercana.tabIndex = 0;
        tarjetaCercana.addEventListener('click', () => {
            if (idTarjetaCercana) selectHotspot(idTarjetaCercana);
        });
        shell.appendChild(tarjetaCercana);
    }
    if (!item) {
        tarjetaCercana.classList.remove('punto-cercano--visible');
        return;
    }
    const origen = nodosHotspot[item.id]?.querySelector('.poi-hologram-card');
    // Copia de nodos ya armados (no se vuelve a interpretar texto como marcado).
    tarjetaCercana.replaceChildren(...(origen ? [...origen.childNodes].map((nodo) => nodo.cloneNode(true)) : []));
    tarjetaCercana.style.setProperty('--poi-color', item.color);
    tarjetaCercana.setAttribute('aria-label', `Explorar ${item.name}`);
    tarjetaCercana.classList.add('punto-cercano--visible');
}

/**
 * Espera hasta que el visor y la cámara real estén disponibles.
 */
function esperarVisor() {
    const app = window.senderoApp;

    if (!app) {
        setTimeout(esperarVisor, 400);
        return;
    }

    const camComp =
        app.root &&
        app.root.findComponents('camera')[0];

    if (!camComp) {
        setTimeout(esperarVisor, 400);
        return;
    }

    visorApp = app;
    visorCamara = camComp.entity;

    /*
     * El TourEngine debe existir antes de calcular las anclas.
     */
    if (!prepararAnclas()) {
        setTimeout(esperarVisor, 600);
        return;
    }

    construirHotspots();

    /*
     * Actualización visual sincronizada con el render.
     */
    visorApp.on('update', updateHotspotsOverlay);

    // Escena lista: se pide ya la librería del visor 3D de las hojas.
    precargarVisorModelos();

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
 * - Fila 1: Canto y Narración alineados horizontalmente (lado a lado)
 * - Fila 2: Marcar como Visto, con separación y mayor tamaño
 */
function accionesMediaHTML(item) {
    const filas = [];

    // Fila 1: Audio / Canto y Narración alineados horizontalmente (lado a lado)
    const audioYnarracion = [];

    if (item.birdCallUrl) {
        audioYnarracion.push(`
            <button
                data-accion="sonarEspecie" data-arg="${escaparHtml(item.id)}"
                class="w-full py-3.5 px-3 rounded-xl text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-2 touch-manipulation cursor-pointer shadow-sm hover:translate-y-[-1px] active:scale-[0.98]"
                style="background: var(--sv-surface-solid-warm); border: 1.5px solid var(--sv-surface-border); color: var(--sv-text-primary); min-height: 46px;"
            >
                <svg class="ic" aria-hidden="true"><use href="assets/ilustraciones/iconos.svg#canto"/></svg>
                <span class="truncate">Escuchar canto</span>
            </button>
        `);
    }

    if (item.narrationUrl) {
        audioYnarracion.push(`
            <button
                data-accion="sonarNarracion" data-arg="${escaparHtml(item.id)}"
                class="w-full py-3.5 px-3 rounded-xl text-xs sm:text-[13px] font-bold transition flex items-center justify-center gap-2 touch-manipulation cursor-pointer shadow-sm hover:translate-y-[-1px] active:scale-[0.98]"
                style="background: var(--sv-surface-solid-warm); border: 1.5px solid var(--sv-surface-border); color: var(--sv-text-primary); min-height: 46px;"
            >
                <svg class="ic" aria-hidden="true"><use href="assets/ilustraciones/iconos.svg#voz"/></svg>
                <span class="truncate">Narración</span>
            </button>
        `);
    }

    if (audioYnarracion.length > 0) {
        const gridCols = audioYnarracion.length > 1 ? 'grid-cols-2' : 'grid-cols-1';
        filas.push(`
            <div class="grid ${gridCols} gap-3 w-full">
                ${audioYnarracion.join('')}
            </div>
        `);
        if (item.birdCallUrl && item.audioCredit) {
            filas.push(`<p class="ficha-credito-canto">${escaparHtml(item.audioCredit)}</p>`);
        }
    }

    // Fila 2: Botón de Marcar como Visto, grande y prominente. El modelo 3D no lleva botón:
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

    // Cerrar el panel de catálogo o pestañas si estaba desplegado
    const tabContainer = document.getElementById('tab-panel-container');
    if (tabContainer && !tabContainer.classList.contains('hidden')) {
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
                data-accion="closeBottomSheet"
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
 * El visor (model-viewer) se pide por adelantado cuando la escena está lista, para que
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

/*
 * El .glb de un punto cercano se baja antes de que el visitante lo toque, con prioridad
 * baja, y queda en la caché del navegador. Una sola vez por punto. Se lee el cuerpo
 * completo para que la descarga termine y la caché guarde el archivo entero.
 */
const DISTANCIA_ADELANTO_M = 15;
const modelosAdelantados = new Set();

function adelantarModelo(item) {
    // Con el ahorro de datos del navegador activado no se baja nada por adelantado.
    if (navigator.connection && navigator.connection.saveData) return;
    modelosAdelantados.add(item.id);

    fetch(item.modelUrl, { priority: 'low' })
        .then(respuesta => (respuesta.ok ? respuesta.arrayBuffer() : null))
        .catch(() => {
            // Sin red no pasa nada: el visor lo pedirá al abrir la hoja.
            modelosAdelantados.delete(item.id);
        });
}


/**
 * Cierra la ficha.
 *
 * Primero intenta utilizar ShellView.
 * Si ShellView no está disponible, la cerramos directamente.
 */
function closeBottomSheet() {
    destruirVisorHoja();
    detenerAudioEspecie();
    sincronizarVisor();

    const shellView =
        window.senderoShellView;

    if (
        shellView &&
        typeof shellView.hideBottomSheet === 'function'
    ) {
        shellView.hideBottomSheet();
        return;
    }

    const sheet =
        document.getElementById('bottom-sheet');

    if (sheet) {
        sheet.classList.add('translate-y-full');
    }
}


/* ==========================================================================
   FILTROS
   ========================================================================== */

function filterCategory(cat) {
    currentFilter = cat;

    [
        'all',
        'flora',
        'fauna',
        'curiosidades'
    ].forEach(c => {
        const btn = document.getElementById(`filter-${c}`);
        if (btn) {
            btn.classList.toggle('active', c === cat);
            btn.classList.toggle('glass-pill-active', c === cat);
        }

        const btnM = document.getElementById(`filter-${c}-m`);
        if (btnM) {
            btnM.classList.toggle('active', c === cat);
            btnM.classList.toggle('glass-pill-active', c === cat);
        }
    });

    updateHotspotsOverlay();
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


function updateDiscoveredProgress() {
    const count = trailData.filter(x => x.discovered).length;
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

/** Fila plegada de «Detalles del sendero» en celular: «N % · V de M puntos». */
function actualizarFilaMovil() {
    const fila = document.getElementById('hud-datos-mobile');
    if (!fila) return;
    const vistos = trailData.filter(x => x.discovered).length;
    const pct = Number.isFinite(window.sendero_progreso_pct) ? window.sendero_progreso_pct : 0;
    fila.innerText = `${pct} % · ${vistos} de ${trailData.length} puntos`;
}
window.actualizarFilaMovil = actualizarFilaMovil;

function switchTab(tab) {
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
        if (modalBadge) {
            modalBadge.innerText = `${trailData.length} registros`;
            modalBadge.style.display = 'inline-block';
        }

        if (filterBar) {
            filterBar.style.display = 'flex';
            // innerHTML: plantilla fija, datos escapados (solo entran números)
            filterBar.innerHTML = `
                <button data-accion="filterCatalogCards" data-arg="all" id="tab-cat-all" class="tab-filter-pill active-tab-filter px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    Todo (${trailData.length})
                </button>
                <button data-accion="filterCatalogCards" data-arg="flora" id="tab-cat-flora" class="tab-filter-pill tab-cat-flora px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    <i class="fa-solid fa-seedling mr-1" style="color: var(--sv-flora-hover);"></i> Flora (${trailData.filter(x => x.category === 'flora').length})
                </button>
                <button data-accion="filterCatalogCards" data-arg="fauna" id="tab-cat-fauna" class="tab-filter-pill tab-cat-fauna px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition">
                    <i class="fa-solid fa-dove mr-1" style="color: var(--sv-fauna-hover);"></i> Fauna (${trailData.filter(x => x.category === 'fauna').length})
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
        `;
    }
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
        ? trailData
        : trailData.filter(item => item.category === categoria);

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

/* ==========================================================================
   FUNCIONES EXCLUSIVAS MÓVIL — sin interferencia con la vista de PC
   ========================================================================== */

let _lastFilterToggleTime = 0;
/** Despliega / oculta la barra de filtros en móvil */
function toggleMobileFilters(e) {
    if (e && e.type === 'touchstart' && e.cancelable) e.preventDefault();
    const now = Date.now();
    if (now - _lastFilterToggleTime < 250) return;
    _lastFilterToggleTime = now;

    const filterBar = document.getElementById('filter-bar-mobile');
    if (!filterBar) return;
    const isHidden = filterBar.classList.toggle('hidden');
    if (!isHidden) {
        filterBar.classList.add('grid');
    }
}

let _lastDetailsToggleTime = 0;
/** Abre / cierra la tarjeta de Detalles móvil con animación de flecha */
function toggleDetailsCard(e) {
    if (e && e.type === 'touchstart' && e.cancelable) e.preventDefault();
    const now = Date.now();
    if (now - _lastDetailsToggleTime < 250) return;
    _lastDetailsToggleTime = now;

    const content = document.getElementById('details-content');
    const arrow = document.getElementById('details-arrow-icon');
    if (!content) return;
    const isHidden = content.classList.toggle('hidden');
    if (arrow) {
        if (isHidden) {
            arrow.classList.remove('rotate-180');
        } else {
            arrow.classList.add('rotate-180');
        }
    }
}

/** Filtra categoría desde los botones móviles (sin pisar la lógica PC) */
function filterCategoryMobile(cat) {
    filterCategory(cat); // actualiza tanto PC como móvil
}

function syncRenderSelectorUI(model) {
    document.querySelectorAll('.render-btn[data-render]').forEach(btn => {
        btn.classList.toggle('activa', btn.dataset.render === model);
    });
    document.querySelectorAll('.model-btn-m').forEach(btn => {
        if (btn.dataset.render === model) {
            btn.classList.add('model-btn-active-m');
            btn.classList.remove('text-slate-300');
        } else {
            btn.classList.remove('model-btn-active-m');
            btn.classList.add('text-slate-300');
        }
    });
}

/** Conmuta el modelo de renderizado desde la barra superior o tarjeta móvil */
function setRenderModelMobile(model) {
    try {
        sessionStorage.setItem('sv_exploring', 'true');
    } catch (e) {}
    syncRenderSelectorUI(model);
    // Dispara el mismo cambio que el switch PC de #tecnica
    const btnPc = document.querySelector(`#tecnica [data-render="${model}"]`);
    if (btnPc) {
        btnPc.click();
    } else {
        const params = new URLSearchParams(window.location.search);
        params.set('render', model);
        params.delete('sog');
        window.location.search = params.toString();
    }
}

/** Sincroniza el mini-HUD de la tarjeta Detalles móvil con los datos reales del recorrido */
function syncHudMobile(altitud, recorrido, desnivel) {
    const a = document.getElementById('hud-altitud-m');
    const r = document.getElementById('hud-recorrido-m');
    const d = document.getElementById('hud-desnivel-m');
    if (a) a.innerText = altitud;
    if (r) r.innerText = recorrido;
    if (d) d.innerText = desnivel;
}

function initRenderModelMobile() {
    const params = new URLSearchParams(window.location.search);
    const active = params.get('render') || 'colmap';
    syncRenderSelectorUI(active);
}

/* ==========================================================================
   AMBIENTE DEL BOSQUE
   ========================================================================== */

function ambienteDisponible() {
    const controlador =
        window.senderoAmbience;

    return !!(
        controlador &&
        controlador.ambienceUrl
    );
}


function ambienteEstadoTexto() {
    if (!window.senderoAmbience) {
        return 'Cargando el contrato…';
    }

    if (!ambienteDisponible()) {
        return 'En silencio (prototipo)';
    }

    return window.senderoAmbience.isPlaying()
        ? 'Sonando'
        : 'Listo para sonar';
}


function ambienteBotonTexto() {
    if (!ambienteDisponible()) {
        return `
            <i class="fa-solid fa-volume-xmark"></i>
            Sin lecho
        `;
    }

    return window.senderoAmbience.isPlaying()
        ? `
            <i class="fa-solid fa-pause"></i>
            Silenciar
        `
        : `
            <i class="fa-solid fa-play"></i>
            Iniciar
        `;
}


function ambienteNotaTexto() {
    const controlador =
        window.senderoAmbience;

    if (!controlador) {
        return 'El contrato de ambientación aún no ha terminado de cargar.';
    }

    if (!controlador.ambienceUrl) {
        return 'Todavía no hay lecho grabado: el control queda a la vista y en silencio hasta la visita V3.';
    }

    return controlador.ambienceNote || '';
}


function refrescarControlAmbiente() {
    const boton =
        document.getElementById('ambiente-toggle');

    if (boton) {
        // innerHTML: plantilla fija, datos escapados (marcado fijo, sin datos)
        boton.innerHTML =
            ambienteBotonTexto();
    }

    const estado =
        document.getElementById('ambiente-estado');

    if (estado) {
        estado.innerText =
            ambienteEstadoTexto();
    }
}


function alternarAmbiente() {
    if (!ambienteDisponible()) return;

    const resultado = window.senderoAmbience.toggle();
    if (resultado && typeof resultado.catch === 'function') {
        resultado.catch(error => console.warn('No se pudo iniciar el ambiente:', error));
    }

    /*
     * play() es asíncrono.
     */
    setTimeout(
        refrescarControlAmbiente,
        300
    );
}


/* ==========================================================================
   SONIDO POR ESPECIE
   ========================================================================== */

function detenerAudioEspecie() {
    const controlador = window.senderoAmbience;
    if (controlador && typeof controlador.stopOwner === 'function') {
        controlador.stopOwner('shell-poi');
    }
}

/*
 * Al salir del recorrido (la portada o Elegir sendero) todo el audio se detiene: el canto o la
 * narración de la ficha, las fuentes espaciales y el ambiente. Al volver, entra de nuevo si el
 * visitante no lo silenció.
 */
let audioPausadoAlSalir = false;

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

    const controlador = window.senderoAmbience;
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

    const controlador = window.senderoAmbience;
    if (!controlador) return;
    detenerAudioEspecie();
    controlador.playClip('shell-poi-narration', item.narrationUrl, {
        owner: 'shell-poi',
        priority: 3
    }).catch(error => {
        console.warn('Narración no disponible:', item.narrationUrl, error);
    });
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

window.addEventListener('sendero:audio-ready', updateAmbientAudioButtons);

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

function startTrailExploration(is3DMode = false) {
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
    const btn3D = document.getElementById('btn-hero-3d');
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

    if (btn3D) {
        const handle3D = (e) => {
            if (e.type === 'touchend') e.preventDefault();
            startTrailExploration(true);
        };
        btn3D.addEventListener('click', handle3D);
        btn3D.addEventListener('touchend', handle3D, { passive: false });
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
            (album && !album.classList.contains('hidden'))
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

window.addEventListener('sv360:listo', (evento) => aplicarPoisDelRecorrido(evento.detail.pois));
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
window.filterCategory = filterCategory;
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

window.alternarAmbiente = alternarAmbiente;

window.sonarEspecie = sonarEspecie;
window.sonarNarracion = sonarNarracion;

window.verModelo3D = verModelo3D;
// Funciones exclusivas móvil
window.toggleMobileFilters = toggleMobileFilters;
window.toggleDetailsCard = toggleDetailsCard;
window.filterCategoryMobile = filterCategoryMobile;
window.setRenderModelMobile = setRenderModelMobile;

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
        initRenderModelMobile();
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
                    closeTrailLobby();
                }
                if (window.app && typeof window.app.fire === 'function') {
                    window.app.fire('poi:request-close');
                }
            }
        });
    });