import { ModelView } from './ModelView.js';

// styles/glass.css fuerza display:flex !important en .sv-poi-audio-btn, así que un
// display:none común no oculta nada. Con prioridad important sí; y al haber contenido se
// quita la propiedad para que el botón vuelva (la golondrina).
function mostrarBoton(button, visible) {
    if (!button) return;
    if (visible) button.style.removeProperty('display');
    else button.style.setProperty('display', 'none', 'important');
}

// Contenido de un botón de audio o de transcripción: un icono y su rótulo, armados como nodos.
function ponerRotulo(boton, icono, rotulo) {
    const iconoEl = document.createElement('i');
    iconoEl.className = `fa-solid ${icono}`;
    const rotuloEl = document.createElement('span');
    rotuloEl.textContent = rotulo;
    boton.replaceChildren(iconoEl, ' ', rotuloEl);
}

// Los campos pendientes del catálogo ([por completar], [por verificar: …]) no se le muestran al visitante:
// el único filtro es campoVisible de src/ui/shell.js, que se pide a globalThis cuando se abre la ficha.
const escaparHtml = (valor) => globalThis.escaparHtml(valor);
const campoVisible = (valor) => (typeof globalThis.campoVisible === 'function' ? globalThis.campoVisible(valor) : '');

export class PoiCardView {
    constructor(app, audioController = null) {
        this.app = app;
        this.audioController = audioController;
        this.element = null;
        this.modelViewer = null;
        this.cantoAudio = null;
        this.narracionAudio = null;
        this.audioOwner = null;
        this._onKeyDown = this._onKeyDown.bind(this);

        this._onOpen = this._onOpen.bind(this);
        this._onClose = this._onClose.bind(this);

        app.on('poi:open', this._onOpen);
        app.on('poi:close', this._onClose);

    }

    _onKeyDown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.app.fire('poi:request-close');
        }
    }

    async _onOpen(poi) {
        // Limpiar ficha anterior si existía
        this._remove();

        // 1. Overlay accesible (Scrim con desenfoque de Atlas Botánico)
        const overlay = document.createElement('div');
        overlay.id = 'sendero-vivo-poi-overlay';
        overlay.className = 'sv-poi-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'poi-card-title');

        // 2. Tarjeta con tokens y bordes suaves
        const card = document.createElement('div');
        card.className = 'sv-poi-card pointer-events-auto';

        // Un campo pendiente no se pinta, ni su rótulo, y no se rellena con un texto inventado.
        const commonName = campoVisible(poi?.commonName || poi?.name) || 'Punto de interés';
        const scientificName = campoVisible(poi?.scientificName || poi?.scientific);
        const tieneModelo = Boolean(poi?.modelUrl);
        // Sin respaldo inventado: si el POI no trae altitud, no se muestra ninguna. La ficha
        // patrimonial tampoco la lleva nunca (RF-030).
        const altitude = campoVisible(poi?.altitudeRange || poi?.altitude);
        const showAltitude = poi?.type !== 'patrimonio' && Boolean(altitude);
        const description = campoVisible(poi?.fullDesc) || campoVisible(poi?.shortDesc) || campoVisible(poi?.desc);
        // Procedencia y licencia del canto: línea de créditos bajo el botón, no en la descripción.
        const credito = campoVisible(poi?.audioCredit);

        // innerHTML: plantilla fija, datos escapados
        card.innerHTML = `
            <button
                id="poi-close-button"
                type="button"
                class="sv-poi-close-btn"
                title="Cerrar ficha (Esc)"
                aria-label="Cerrar ficha de especie"
            >
                <i class="fa-solid fa-xmark"></i>
            </button>

            <!-- VISOR 3D: solo si el punto tiene modelo -->
            ${tieneModelo ? `<div
                id="poi-model"
                style="
                    width: 100%;
                    height: 230px;
                    margin-bottom: 16px;
                    border-radius: var(--sv-radius-lg, 20px);
                    overflow: hidden;
                    background: var(--sv-surface-inset);
                    border: 1px solid var(--sv-surface-border);
                    position: relative;
                "
            >
                <div
                    id="poi-model-loading"
                    style="
                        position: absolute;
                        inset: 0;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: var(--sv-primary);
                        font-size: 13px;
                        font-weight: 600;
                        z-index: 2;
                        gap: 8px;
                    "
                >
                    <i class="fa-solid fa-cube fa-spin"></i>
                    <span>Cargando modelo 3D...</span>
                </div>
            </div>` : ''}

            <!-- ENCABEZADO Y TAXONOMÍA -->
            <div style="text-align: center; margin-bottom: 20px;">
                ${tieneModelo ? `<span
                    id="poi-model-etiqueta"
                    style="
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 11px;
                        text-transform: uppercase;
                        font-weight: 700;
                        letter-spacing: 0.05em;
                        color: var(--sv-primary);
                        margin-bottom: 8px;
                    "
                >
                    <i class="fa-solid fa-cube"></i> Modelo 3D Interactivo
                </span>` : ''}
                <h2
                    id="poi-card-title"
                    style="
                        margin: 0;
                        font-family: var(--sv-font-title, var(--sv-font-title));
                        font-size: clamp(20px, 3.5vw, 24px);
                        font-weight: 700;
                        color: var(--sv-text-primary);
                        letter-spacing: -0.01em;
                    "
                >
                    ${escaparHtml(commonName)}
                </h2>
                ${scientificName ? `<p
                    style="
                        margin: 4px 0 0 0;
                        color: var(--sv-primary);
                        font-style: italic;
                        font-family: monospace;
                        font-size: 12.5px;
                    "
                >
                    ${escaparHtml(scientificName)}
                </p>` : ''}
            </div>

            <!-- DATOS TÉCNICOS DE HÁBITAT (LIMPIOS SIN RECUADRO DE BOTÓN) -->
            <div
                style="
                    margin-bottom: 20px;
                    padding: 10px 0;
                    border-top: 1px solid var(--sv-surface-border-subtle);
                    border-bottom: 1px solid var(--sv-surface-border-subtle);
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 12px;
                    font-size: 12px;
                "
            >
                ${showAltitude ? `
                <div>
                    <span style="display: block; font-size: 11px; color: var(--sv-text-dim); text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; margin-bottom: 2px;">Altitud</span>
                    <strong style="color: var(--sv-text-primary); font-size: 13.5px;">${escaparHtml(altitude)}</strong>
                </div>
                ` : ''}
                <div>
                    <span style="display: block; font-size: 11px; color: var(--sv-text-dim); text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; margin-bottom: 2px;">Ubicación</span>
                    <strong style="color: var(--sv-text-primary); font-size: 13.5px;">Cerros Orientales</strong>
                </div>
            </div>

            <!-- DESCRIPCIÓN ECOLÓGICA -->
            ${description ? `<p
                style="
                    font-size: 13px;
                    line-height: 1.6;
                    color: var(--sv-text-muted);
                    margin: 0 0 18px 0;
                "
            >
                ${escaparHtml(description)}
            </p>` : ''}

            <!-- CONTROLES DE AUDIO BIOFÓNICO -->
            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                <button id="poi-canto" type="button" class="sv-poi-audio-btn sv-poi-audio-primary" style="flex: 1; min-width: 140px;">
                    <i class="fa-solid fa-volume-high"></i>
                    <span>Escuchar canto</span>
                </button>
                <button id="poi-narracion" type="button" class="sv-poi-audio-btn sv-poi-audio-secondary" style="flex: 1; min-width: 140px;">
                    <i class="fa-solid fa-headphones"></i>
                    <span>Escuchar narración</span>
                </button>
                <button id="poi-transcript-button" type="button" class="sv-poi-audio-btn sv-poi-audio-secondary" style="flex: 1; min-width: 140px;">
                    <i class="fa-solid fa-file-lines"></i>
                    <span>Ver transcripción</span>
                </button>
            </div>
            ${poi?.birdCallUrl && credito ? `<p class="ficha-credito-canto">${escaparHtml(credito)}</p>` : ''}

            <!-- TRANSCRIPCIÓN ACCESIBLE (#97): la ruta sale de transcriptUrl en el catálogo -->
            <div
                id="poi-transcript-content"
                style="
                    display: none;
                    margin-top: 16px;
                    padding-top: 12px;
                    border-top: 1px solid var(--sv-surface-border-subtle);
                "
            >
                <h3 style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; color: var(--sv-primary);">
                    Transcripción
                </h3>
                <p
                    id="poi-transcript-text"
                    style="margin: 0; font-size: 13px; line-height: 1.6; color: var(--sv-text-muted); white-space: pre-wrap;"
                ></p>
            </div>
        `;

        overlay.appendChild(card);
        document.body.appendChild(overlay);
        this.element = overlay;

        // Listener teclado Escape
        window.addEventListener('keydown', this._onKeyDown);

        // Botón cerrar
        const closeButton = card.querySelector('#poi-close-button');
        if (closeButton) {
            closeButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.app.fire('poi:request-close');
            });
        }

        // Clic en overlay fuera de tarjeta
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) {
                this.app.fire('poi:request-close');
            }
        });

        // Configurar audios, transcripción y modelo 3D
        this._setupAudio(card, poi);
        this._setupTranscript(card, poi);
        await this._loadModel(card, poi);
    }

    async _loadModel(card, poi) {
        const container = card.querySelector('#poi-model');
        const loading = card.querySelector('#poi-model-loading');
        const modelUrl = poi?.modelUrl;

        // Sin modelo en el catálogo no se presta el de otra especie, ni se dibuja el visor.
        if (!modelUrl || !container) return;

        try {
            // RF-029: el clip de reposo viene del catálogo. Un texto entre
            // corchetes es un pendiente anotado, no el nombre de un clip.
            const clip = typeof poi?.idleAnimation === 'string' ? poi.idleAnimation.trim() : '';
            this.modelViewer = new ModelView(container);
            // El entorno 3D del sendero (panorámica de la zona del punto) lo calcula shell.js.
            const entorno = typeof window.urlEntornoDe === 'function' && poi?.sceneId ? window.urlEntornoDe(poi) : undefined;
            await this.modelViewer.load(modelUrl, {
                animacion: clip && !clip.startsWith('[') ? clip : '',
                entorno
            });
            if (loading) loading.remove();
        } catch (error) {
            console.warn('Modelo 3D no disponible, mostrando estado alternativo:', error);
            this._showModelUnavailable(card);
        }
    }

    _showModelUnavailable(card) {
        // Si el modelo no carga, el visor y su rótulo se quitan: no queda una caja vacía.
        card.querySelector('#poi-model')?.remove();
        card.querySelector('#poi-model-etiqueta')?.remove();
    }

    _setupAudio(card, poi) {
        const cantoUrl = (poi && poi.birdCallUrl) || '';
        const narracionUrl = (poi && poi.narrationUrl) || '';

        const cantoButton = card.querySelector('#poi-canto');
        const narracionButton = card.querySelector('#poi-narracion');

        mostrarBoton(cantoButton, Boolean(cantoUrl));
        mostrarBoton(narracionButton, Boolean(narracionUrl));

        if (!cantoUrl && !narracionUrl) {
            this.cantoAudio = null;
            this.narracionAudio = null;
            return;
        }

        const audio = this.audioController || window.senderoReproductor;
        const owner = `poi:${poi?.id || 'ficha'}`;
        this.audioOwner = owner;
        const cantoKey = `${owner}:canto`;
        const narracionKey = `${owner}:narracion`;

        if (!audio) {
            console.warn('El controlador de audio aún no está disponible.');
            return;
        }

        if (cantoButton && cantoUrl) {
            cantoButton.addEventListener('click', async (event) => {
                event.preventDefault();
                event.stopPropagation();

                if (audio.isClipPlaying(narracionKey)) {
                    audio.stopClip(narracionKey);
                    if (narracionButton) {
                        ponerRotulo(narracionButton, 'fa-headphones', 'Escuchar narración');
                    }
                }

                if (audio.isClipPlaying(cantoKey)) {
                    audio.stopClip(cantoKey);
                    ponerRotulo(cantoButton, 'fa-volume-high', 'Escuchar canto');
                    return;
                }

                try {
                    const started = await audio.playClip(cantoKey, cantoUrl, {
                        owner,
                        priority: 2,
                        onEnded: () => {
                            ponerRotulo(cantoButton, 'fa-volume-high', 'Escuchar canto');
                        }
                    });
                    if (started) ponerRotulo(cantoButton, 'fa-pause', 'Pausar canto');
                } catch (error) {
                    console.error('No se pudo reproducir canto:', error);
                }
            });
        }

        if (narracionButton && narracionUrl) {
            narracionButton.addEventListener('click', async (event) => {
                event.preventDefault();
                event.stopPropagation();

                if (audio.isClipPlaying(cantoKey)) {
                    audio.stopClip(cantoKey);
                    if (cantoButton) {
                        ponerRotulo(cantoButton, 'fa-volume-high', 'Escuchar canto');
                    }
                }

                if (audio.isClipPlaying(narracionKey)) {
                    audio.stopClip(narracionKey);
                    ponerRotulo(narracionButton, 'fa-headphones', 'Escuchar narración');
                    return;
                }

                try {
                    const started = await audio.playClip(narracionKey, narracionUrl, {
                        owner,
                        priority: 3,
                        onEnded: () => {
                            ponerRotulo(narracionButton, 'fa-headphones', 'Escuchar narración');
                        }
                    });
                    if (started) ponerRotulo(narracionButton, 'fa-pause', 'Pausar narración');
                } catch (error) {
                    console.error('No se pudo reproducir narración:', error);
                }
            });
        }
    }

    _setupTranscript(card, poi) {

        /*
         * La ruta sale del catálogo del POI.
         * No se escribe ninguna ruta de assets/text/ directamente aquí.
         */

        const transcriptUrl =
            (poi && poi.transcriptUrl) ||
            '';


        const transcriptButton =
            card.querySelector(
                '#poi-transcript-button'
            );

        // Sin transcriptUrl el botón no se ofrece: antes solo respondía que no había transcripción.
        mostrarBoton(transcriptButton, Boolean(transcriptUrl));


        const transcriptContent =
            card.querySelector(
                '#poi-transcript-content'
            );


        const transcriptText =
            card.querySelector(
                '#poi-transcript-text'
            );


        if (
            !transcriptButton ||
            !transcriptContent ||
            !transcriptText
        ) {
            return;
        }


        transcriptButton.addEventListener(
            'click',
            async (event) => {

                event.preventDefault();

                event.stopPropagation();


                /*
                 * Si ya está visible, se oculta.
                 */

                if (
                    transcriptContent.style.display ===
                    'block'
                ) {

                    transcriptContent.style.display =
                        'none';

                    ponerRotulo(transcriptButton, 'fa-file-lines', 'Ver transcripción');

                    return;
                }


                /*
                 * El botón siempre existe.
                 *
                 * Si el catálogo no tiene transcriptUrl,
                 * se informa que la transcripción no está disponible.
                 */

                if (!transcriptUrl) {

                    transcriptText.textContent =
                        'Transcripción no disponible.';

                    transcriptContent.style.display =
                        'block';

                    ponerRotulo(transcriptButton, 'fa-file-lines', 'Ocultar transcripción');

                    return;
                }


                /*
                 * Cargar la transcripción desde la ruta
                 * proporcionada por el catálogo.
                 */

                transcriptText.textContent =
                    'Cargando transcripción...';

                transcriptContent.style.display =
                    'block';

                ponerRotulo(transcriptButton, 'fa-file-lines', 'Ocultar transcripción');


                try {

                    const response =
                        await fetch(
                            transcriptUrl
                        );


                    if (
                        !response.ok
                    ) {
                        throw new Error(
                            `HTTP ${response.status}`
                        );
                    }


                    const text =
                        await response.text();


                    if (
                        !text.trim()
                    ) {

                        transcriptText.textContent =
                            'Transcripción no disponible.';

                        return;
                    }


                    transcriptText.textContent =
                        text;



                } catch (error) {

                    console.warn(
                        'No se pudo cargar la transcripción:',
                        transcriptUrl,
                        error
                    );


                    transcriptText.textContent =
                        'Transcripción no disponible.';
                }
            }
        );
    }

    _onClose() {
        window.removeEventListener('keydown', this._onKeyDown);
        this._remove();
    }

    _remove() {
        window.removeEventListener('keydown', this._onKeyDown);

        if (this.modelViewer) {
            this.modelViewer.destroy();
            this.modelViewer = null;
        }

        if (this.audioController && this.audioOwner) {
            this.audioController.stopOwner(this.audioOwner);
            this.audioOwner = null;
        }

        if (this.element) {
            this.element.remove();
            this.element = null;
        }
    }

    destroy() {
        this.app.off('poi:open', this._onOpen);
        this.app.off('poi:close', this._onClose);
        this._remove();
    }
}