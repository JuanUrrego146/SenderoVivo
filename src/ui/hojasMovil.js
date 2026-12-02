/*
 * Hojas del celular durante el recorrido (menos de 640 px).
 *
 * La línea de arriba (#mobile-top-bar) trae el chip de avance y el menú «⋯». El chip abre la hoja de avance
 * (#mobile-details-card, con la tarjeta de seguimiento completa) y el menú abre una hoja corta con Especies,
 * Bitácora y Cómo moverte. Las dos salen desde abajo, de a lo sumo el 60 % del alto, sobre un fondo
 * (#fondo-hoja-movil) que las cierra al tocarlo; también se cierran con su botón y con Escape. Mientras una
 * está abierta el visor no dibuja: sincronizarVisor() de la carcasa cuenta .hoja-movil--abierta.
 *
 * La ayuda «Cómo moverte» es una tercera hoja, la arma src/ui/ayudaMovimiento.js y se abre desde el menú.
 * Las acciones se llaman con data-accion (src/ui/acciones.js), sin manejadores en línea.
 */

const CLASE_ABIERTA = 'hoja-movil--abierta';

export function montarHojasMovil() {
    const fondo = document.getElementById('fondo-hoja-movil');
    const avance = document.getElementById('mobile-details-card');
    const menu = document.getElementById('menu-movil');
    if (!fondo || !avance || !menu) return;
    const movil = window.matchMedia('(max-width: 639px)');
    let disparador = null;

    const todas = () => [avance, menu, document.getElementById('ayuda-movimiento')].filter(Boolean);
    const abierta = () => todas().find((hoja) => hoja.classList.contains(CLASE_ABIERTA)) || null;
    const avisarAlVisor = () => {
        if (typeof window.sincronizarVisor === 'function') window.sincronizarVisor();
    };

    /** Cierra la hoja abierta. La del avance se oculta por CSS; el menú y la ayuda llevan el atributo hidden. */
    function cerrar(devolverFoco = true) {
        const hoja = abierta();
        if (!hoja) return;
        hoja.classList.remove(CLASE_ABIERTA);
        if (hoja !== avance) hoja.hidden = true;
        fondo.hidden = true;
        window.dispatchEvent(new CustomEvent('sv:hoja-movil-cerrada', { detail: { hoja } }));
        avisarAlVisor();
        if (devolverFoco && disparador && disparador.isConnected) disparador.focus({ preventScroll: true });
        disparador = null;
    }

    /** Abre una hoja (y cierra la que hubiera): el foco va a su primer control. */
    function abrir(hoja, quien) {
        if (!movil.matches) return;
        cerrar(false);
        disparador = quien || null;
        hoja.hidden = false;
        hoja.classList.add(CLASE_ABIERTA);
        fondo.hidden = false;
        avisarAlVisor();
        const primero = hoja.querySelector('button');
        if (primero) primero.focus({ preventScroll: true });
    }

    window.abrirAvanceMovil = () => abrir(avance, document.getElementById('chip-avance-movil'));
    window.abrirMenuMovil = () => abrir(menu, document.getElementById('boton-menu-movil'));
    window.cerrarHojasMovil = () => cerrar(true);
    // «Cómo moverte» la abre ayudaMovimiento.js; las otras dos filas llevan al álbum y a la Bitácora.
    window.cerrarHojasMovilSinFoco = () => cerrar(false);
    window.abrirHojaMovil = abrir;
    window.menuMovilEspecies = () => {
        cerrar(false);
        if (typeof window.openBiodiversityAlbum === 'function') window.openBiodiversityAlbum();
    };
    window.menuMovilBitacora = () => {
        cerrar(false);
        if (typeof window.switchTab === 'function') window.switchTab('quest');
    };
    window.menuMovilComoMoverte = () => {
        const boton = document.getElementById('boton-menu-movil');
        cerrar(false);
        if (typeof window.abrirAyudaMovil === 'function') window.abrirAyudaMovil(boton);
    };

    // Escape cierra la hoja de arriba; en la fase de captura, para que el atajo general de la carcasa no la pise.
    window.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Escape' || !abierta()) return;
        evento.stopPropagation();
        cerrar(true);
    }, true);

    // Si la ventana deja de ser de celular (se gira o se agranda), no queda ninguna hoja colgada.
    movil.addEventListener('change', () => { if (!movil.matches) cerrar(false); });
}
