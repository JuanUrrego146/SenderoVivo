/*
 * Recorrido 360 de la app.
 *
 * El recorrido de Santa Ana es el visor de la versión 2 (v2/), que la carcasa abre en un
 * <iframe id="recorrido-360"> con ?embebido=1. Se hablan por postMessage, del mismo origen, con el
 * contrato de SenderoVivo-briefs/INTEGRACION-360-28-11.md §2:
 *
 *   visor -> carcasa   listo, parada, abrir-ficha, error        { fuente: 'sv-360', tipo, ... }
 *   carcasa -> visor   ficha, silencio, oculta, ir-a-poi, margen { fuente: 'sv-carcasa', tipo, ... }
 *                      (margen lleva { abajo, arriba } en px y va también en la URL: margenAbajo y margenArriba)
 *
 * La carcasa solo acepta mensajes del mismo origen, de la ventana de su iframe y con fuente 'sv-360';
 * lo demás se ignora en silencio. El visor no abre su ficha ni muestra su cabecera ni su botón de
 * silencio: la carcasa es dueña de la única ficha, del silencio global y del seguimiento.
 *
 * Lo que recibe se republica como eventos del DOM en window, para el resto de la carcasa:
 *   sv360:listo, sv360:parada, sv360:abrir-ficha, sv360:error      (con el contenido en event.detail)
 * y uno propio, sv360:fin, una vez por cada llegada a la última parada (indice === total), no en cada
 * mensaje estando en ella: lo usa la pantalla de cierre (src/ui/cierreRecorrido.js).
 *
 * Se expone window.senderoRecorrido con entrar(), ocultar(), mostrar(), fichaAbierta(bool),
 * silencio(bool), irAPoi(id) y estado(); estado().paradasRecorridas cuenta los paradaId distintos
 * que el visor informó desde que se entró al recorrido.
 */

// Con la barra antes del ?: con v2/index.html el servidor reescribe a /v2 sin barra y fallan las rutas relativas del visor.
const RUTA_VISOR = 'v2/';
const FUENTE_VISOR = 'sv-360';
const FUENTE_CARCASA = 'sv-carcasa';
const CLAVE_SILENCIO = 'sendero.audioMuted';
const AIRE_SOBRE_LA_BARRA_PX = 12;
const AIRE_BAJO_LA_LINEA_PX = 8;
const PANTALLA_DE_CELULAR = '(max-width: 639px)';

function leerSilencio() {
    try {
        return window.localStorage.getItem(CLAVE_SILENCIO) === 'true';
    } catch (error) {
        return false;
    }
}

function guardarSilencio(activo) {
    try {
        window.localStorage.setItem(CLAVE_SILENCIO, String(activo));
    } catch (error) {
        console.warn('No se pudo guardar la preferencia de audio:', error);
    }
}

export class Recorrido360 {
    constructor() {
        this.iframe = document.getElementById('recorrido-360');
        this.cargadoAlgunaVez = false;   // el src ya se puso: el visor está cargando o cargado
        this.visorListo = null;          // datos del último 'listo', o null mientras el visor no responde
        this.ultimaParada = null;        // datos del último 'parada'
        this.paradasVistas = new Set();  // paradaId distintos informados desde que se entró al recorrido
        this._enLaUltima = false;        // la parada anterior ya era la última: el cierre sale solo al llegar
        this.oculta = true;
        this.fichaEstaAbierta = false;
        this.silencioActivo = leerSilencio();

        this._alMensaje = this._alMensaje.bind(this);
        this._medirMargen = this._medirMargen.bind(this);
        window.addEventListener('message', this._alMensaje);
        window.addEventListener('resize', this._medirMargen);
        window.addEventListener('orientationchange', this._medirMargen);
        if ('ResizeObserver' in window) {
            const observador = new ResizeObserver(this._medirMargen);
            const medidos = ['shell-nav-pc', 'shell-nav-mobile', 'mobile-top-bar'].map((id) => document.getElementById(id));
            medidos.push(document.querySelector('.expedition-badge-trigger'));
            for (const medido of medidos) if (medido) observador.observe(medido);
        }
    }

    /* ------------------------------------------------------------------ margen */

    /**
     * Los dos márgenes que la carcasa le pide al visor, en px:
     *   abajo   en escritorio, la distancia desde el borde de abajo de la ventana hasta 12 px por encima de la
     *           navegación; en celular es 0, porque ahí no hay navegación abajo y la parte de abajo del visor
     *           ya trae su propia zona segura. El visor sube sus barras de Avanzar, Volver y de hitos hasta ahí.
     *   arriba  el borde de abajo de lo que la carcasa dibuja arriba más 8 px: en celular, la línea de arriba;
     *           en escritorio, la tarjeta del sendero. Nada del visor va en esa franja.
     */
    _calcularMargenes() {
        const celular = window.matchMedia(PANTALLA_DE_CELULAR).matches;
        let abajo = celular ? 0 : AIRE_SOBRE_LA_BARRA_PX;
        if (!celular) {
            const nav = document.getElementById('shell-nav-pc');
            if (nav && nav.offsetParent !== null) {
                const caja = nav.getBoundingClientRect();
                if (caja.height > 0) abajo = Math.max(0, Math.round(window.innerHeight - caja.top + AIRE_SOBRE_LA_BARRA_PX));
            }
        }
        const arriba = document.getElementById(celular ? 'mobile-top-bar' : 'expedition-top-bar');
        const tarjeta = celular ? arriba : document.querySelector('.expedition-badge-trigger');
        let margenArriba = 0;
        if (tarjeta && tarjeta.offsetParent !== null) {
            const caja = tarjeta.getBoundingClientRect();
            if (caja.height > 0) margenArriba = Math.max(0, Math.round(caja.bottom + AIRE_BAJO_LA_LINEA_PX));
        }
        return { abajo, arriba: margenArriba };
    }

    _medirMargen() {
        const { abajo, arriba } = this._calcularMargenes();
        const clave = `${abajo}|${arriba}`;
        if (clave === this._margenEnviado) return;
        this._margenEnviado = clave;
        this._enviar('margen', { abajo, arriba });
    }

    /* ------------------------------------------------------------------ envío */

    /** Manda un mensaje al visor; mientras el visor no haya dicho 'listo' no escucha todavía, y el estado se manda al llegar. */
    _enviar(tipo, datos = {}) {
        const ventana = this.iframe && this.iframe.contentWindow;
        if (!ventana || !this.visorListo) return;
        ventana.postMessage({ fuente: FUENTE_CARCASA, tipo, ...datos }, window.location.origin);
    }

    /** Todo lo que el visor tiene que saber apenas está listo. */
    _enviarEstado() {
        this._enviar('silencio', { activo: this.silencioActivo });
        const { abajo, arriba } = this._calcularMargenes();
        this._enviar('margen', { abajo, arriba });
        this._margenEnviado = `${abajo}|${arriba}`;
        if (this.fichaEstaAbierta) this._enviar('ficha', { abierta: true });
        if (this.oculta) this._enviar('oculta', { oculta: true });
    }

    /* ------------------------------------------------------------------ recepción */

    _alMensaje(evento) {
        if (!this.iframe) return;
        if (evento.origin !== window.location.origin) return;
        if (evento.source !== this.iframe.contentWindow) return;
        const datos = evento.data;
        if (!datos || typeof datos !== 'object' || datos.fuente !== FUENTE_VISOR) return;

        switch (datos.tipo) {
            case 'listo':
                this.visorListo = {
                    total: Number(datos.total) || 0,
                    hitos: Array.isArray(datos.hitos) ? datos.hitos : [],
                    pois: Array.isArray(datos.pois) ? datos.pois : []
                };
                this._avisarCarga(false);
                this._quitarAviso();
                this._enviarEstado();
                this._emitir('listo', this.visorListo);
                if (this._irAlListo) {
                    this._enviar('ir-a-poi', { poiId: this._irAlListo });
                    this._irAlListo = null;
                }
                break;
            case 'parada':
                this.ultimaParada = {
                    indice: Number(datos.indice) || 0,
                    total: Number(datos.total) || 0,
                    paradaId: String(datos.paradaId || ''),
                    progreso: Math.max(0, Math.min(1, Number(datos.progreso) || 0)),
                    siguienteHito: datos.siguienteHito && typeof datos.siguienteHito === 'object'
                        ? { nombre: String(datos.siguienteHito.nombre || ''), paradasFaltan: Number(datos.siguienteHito.paradasFaltan) || 0 }
                        : null
                };
                this.paradasVistas.add(this.ultimaParada.paradaId || `indice-${this.ultimaParada.indice}`);
                this._emitir('parada', this.ultimaParada);
                this._avisarLlegadaAlFinal();
                break;
            case 'abrir-ficha':
                if (typeof datos.poiId === 'string' && datos.poiId) this._emitir('abrir-ficha', { poiId: datos.poiId });
                break;
            case 'error':
                console.warn('El recorrido 360 avisó de un error:', datos.mensaje);
                this._avisarCarga(false);
                this._mostrarAviso(typeof datos.paradaId === 'string' ? datos.paradaId : '');
                this._emitir('error', { mensaje: String(datos.mensaje || ''), paradaId: String(datos.paradaId || '') });
                break;
            default:
                // Un tipo que no está en el contrato se ignora en silencio.
        }
    }

    _emitir(nombre, detalle) {
        window.dispatchEvent(new CustomEvent(`sv360:${nombre}`, { detail: detalle }));
    }

    /** sv360:fin sale al llegar a la última parada (indice === total), una vez por llegada. */
    _avisarLlegadaAlFinal() {
        const parada = this.ultimaParada;
        const total = parada.total || (this.visorListo && this.visorListo.total) || 0;
        const enLaUltima = total > 0 && parada.indice === total;
        const llego = enLaUltima && !this._enLaUltima;
        this._enLaUltima = enLaUltima;
        if (llego) this._emitir('fin', { indice: parada.indice, total, paradaId: parada.paradaId });
    }

    /* ------------------------------------------------------------------ carga y errores */

    /** Pantalla de carga de la carcasa mientras el visor trae su primera panorámica. */
    _avisarCarga(visible) {
        const capa = document.getElementById('overlay');
        const contenido = document.getElementById('overlay-content');
        if (!capa || !contenido) return;
        if (!visible) {
            capa.hidden = true;
            return;
        }
        const hueco = document.createElement('div');
        hueco.className = 'hueco-ilustracion';
        hueco.dataset.ilustracion = 'carga';
        const giro = document.createElement('div');
        giro.className = 'spinner';
        const titulo = document.createElement('h1');
        titulo.textContent = 'Preparando el recorrido…';
        contenido.replaceChildren(hueco, giro, titulo);
        capa.hidden = false;
        if (typeof window.llenarHuecosDeIlustracion === 'function') window.llenarHuecosDeIlustracion(contenido);
    }

    /** Aviso sobrio con «Reintentar»: recarga el visor en la misma parada. */
    _mostrarAviso(paradaId) {
        this._quitarAviso();
        const parada = paradaId || (this.ultimaParada && this.ultimaParada.paradaId) || '';
        const aviso = document.createElement('div');
        aviso.id = 'recorrido-360-aviso';
        aviso.className = 'recorrido-aviso';
        aviso.setAttribute('role', 'alert');
        const texto = document.createElement('p');
        texto.textContent = 'El recorrido se detuvo. Puedes volver a intentarlo desde la misma parada.';
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'recorrido-aviso-boton';
        boton.textContent = 'Reintentar';
        boton.addEventListener('click', () => this.reintentar(parada));
        aviso.append(texto, boton);
        document.body.appendChild(aviso);
        boton.focus({ preventScroll: true });
    }

    _quitarAviso() {
        const aviso = document.getElementById('recorrido-360-aviso');
        if (aviso) aviso.remove();
    }

    /** Recarga el iframe conservando la parada (?parada=<paradaId>). */
    reintentar(paradaId = '') {
        this._quitarAviso();
        this._cargar(paradaId || (this.ultimaParada && this.ultimaParada.paradaId) || '');
    }

    _cargar(paradaId) {
        if (!this.iframe) return;
        this.visorListo = null;
        this.cargadoAlgunaVez = true;
        const direccion = new URL(RUTA_VISOR, window.location.href);
        direccion.searchParams.set('embebido', '1');
        const { abajo, arriba } = this._calcularMargenes();
        direccion.searchParams.set('margenAbajo', String(abajo));
        direccion.searchParams.set('margenArriba', String(arriba));
        if (paradaId) direccion.searchParams.set('parada', paradaId);
        this._avisarCarga(true);
        this.iframe.src = direccion.href;
    }

    /* ------------------------------------------------------------------ la interfaz que usa la carcasa */

    /** El visitante entra al recorrido: recién ahora se pide el visor, no antes. */
    entrar() {
        if (!this.iframe) return;
        this.oculta = false;
        this.iframe.classList.remove('recorrido-360--oculto');
        if (!this.cargadoAlgunaVez) {
            this._cargar('');
        } else {
            this._enviar('oculta', { oculta: false });
        }
    }

    /** A Elegir sendero o a la portada: el iframe no se destruye, se oculta y el visor calla y deja de dibujar. */
    ocultar() {
        this.oculta = true;
        if (this.iframe) this.iframe.classList.add('recorrido-360--oculto');
        this._enviar('oculta', { oculta: true });
    }

    /** De vuelta al recorrido, sin recargar y en la misma parada. */
    mostrar() {
        if (!this.cargadoAlgunaVez) return;
        this.oculta = false;
        if (this.iframe) this.iframe.classList.remove('recorrido-360--oculto');
        this._enviar('oculta', { oculta: false });
        this._medirMargen();
    }

    /** La ficha, el álbum o la Bitácora están abiertos encima del recorrido: el visor deja de dibujar. */
    fichaAbierta(abierta) {
        abierta = Boolean(abierta);
        if (abierta === this.fichaEstaAbierta) return;
        this.fichaEstaAbierta = abierta;
        this._enviar('ficha', { abierta });
    }

    /** El botón de silencio de la carcasa manda: se guarda la preferencia y se le dice al visor. */
    silencio(activo) {
        this.silencioActivo = Boolean(activo);
        guardarSilencio(this.silencioActivo);
        this._enviar('silencio', { activo: this.silencioActivo });
    }

    /**
     * Lleva el visor, con un fundido, a la parada del punto (si el punto no está en el recorrido, no hace nada).
     * Si el visor todavía está cargando, se guarda el último pedido y se manda apenas diga 'listo'.
     */
    irAPoi(poiId) {
        if (typeof poiId !== 'string' || !poiId) return;
        if (!this.visorListo) {
            this._irAlListo = poiId;
            return;
        }
        this._enviar('ir-a-poi', { poiId });
    }

    /** Lo último que se sabe del recorrido, para quien abre la interfaz después de los eventos. */
    estado() {
        return {
            listo: this.visorListo,
            parada: this.ultimaParada,
            paradasRecorridas: this.paradasVistas.size,
            oculta: this.oculta,
            silencio: this.silencioActivo
        };
    }
}
