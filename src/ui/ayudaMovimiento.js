/*
 * «Cómo moverte» (RF-026): ayuda con los controles del recorrido 360. En el recorrido ya no hay W A S D ni
 * joystick: se mira arrastrando, se avanza con las flechas del piso, los botones del visor o las teclas ↑ ↓,
 * y las fichas se abren tocando un ave.
 *
 * Escritorio: un panel que sale abierto cuando el visitante entra al recorrido (se cierra la portada), no
 * se pliega solo y se puede plegar a un botón «?» con «Ocultar».
 *
 * Celular: sin panel ni botón «?» sobre la vista. La primera vez que el visitante entra al recorrido en la
 * pestaña, la ayuda sale como hoja desde abajo (src/ui/hojasMovil.js) con «Entendido»; se cierra con ese
 * botón, tocando fuera o al dar el primer paso (el primer sv360:parada después del inicial). Después solo
 * se abre desde el menú «⋯» (menuMovilComoMoverte llama a window.abrirAyudaMovil).
 *
 * La hoja de la primera vez sale solo cuando la panorámica ya se ve: después de sv360:listo y de dos
 * requestAnimationFrame seguidos de la carcasa, para dar margen a que el visor presente su primer cuadro. Y no
 * pausa el visor: la panorámica sigue viva y quieta detrás (si se pausara antes de su primer cuadro, quedaría
 * negra hasta «Entendido»). Su fondo sigue recibiendo los toques, así que no se camina sin querer. Abierta
 * desde el menú, en cambio, la ayuda pausa el visor como las demás hojas.
 *
 * Que ya se mostró se guarda en sessionStorage, en la misma clave de siempre, y se respeta al volver a
 * entrar en la misma pestaña.
 */

const CLAVE_AYUDA_PLEGADA = 'sv_ayuda_movimiento_plegada';

// Los **dobles asteriscos** marcan lo que va en negrita.
const AYUDA_ESCRITORIO = [
    'Arrastra para mirar alrededor',
    'Avanza o vuelve con las **flechas del piso**, los botones de abajo o las teclas **↑ ↓**; si los sostienes, sigues caminando',
    'Toca un ave o su nombre para abrir su ficha'
];
const AYUDA_MOVIL = [
    'Desliza para mirar alrededor',
    'Avanza o vuelve con las **flechas del piso** o los botones de abajo',
    'Toca un ave o su nombre para abrir su ficha',
    'Con el botón del teléfono puedes mirar moviéndolo'
];

function elemento(texto) {
    const li = document.createElement('li');
    texto.split('**').forEach((trozo, i) => {
        if (!trozo) return;
        if (i % 2 === 1) {
            const negrita = document.createElement('strong');
            negrita.textContent = trozo;
            li.appendChild(negrita);
        } else {
            li.appendChild(document.createTextNode(trozo));
        }
    });
    return li;
}

function yaSeMostro() {
    try { return sessionStorage.getItem(CLAVE_AYUDA_PLEGADA) === '1'; } catch (e) { return false; }
}

function guardarQueSeMostro(plegada) {
    try { sessionStorage.setItem(CLAVE_AYUDA_PLEGADA, plegada ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
}

export function montarAyudaMovimiento() {
    const panel = document.getElementById('ayuda-movimiento');
    if (!panel) return;
    const lista = panel.querySelector('.ayuda-movimiento-lista');
    const ocultar = panel.querySelector('.ayuda-movimiento-ocultar');
    const abrir = panel.querySelector('.ayuda-movimiento-abrir');
    const movil = window.matchMedia('(max-width: 639px)');

    /** Los textos y el rótulo del botón dependen de si es celular o escritorio. */
    const pintar = () => {
        lista.replaceChildren(...(movil.matches ? AYUDA_MOVIL : AYUDA_ESCRITORIO).map(elemento));
        ocultar.textContent = movil.matches ? 'Entendido' : 'Ocultar';
        panel.classList.toggle('hoja-movil', movil.matches);
        if (movil.matches) {
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-modal', 'true');
        } else {
            panel.removeAttribute('role');
            panel.removeAttribute('aria-modal');
            panel.classList.remove('hoja-movil--abierta');
        }
    };

    /* ------------------------------------------------------------------ escritorio: panel plegable */

    const plegar = (plegada, guardar = true) => {
        panel.classList.toggle('ayuda-movimiento--plegada', plegada);
        ocultar.setAttribute('aria-expanded', String(!plegada));
        abrir.hidden = !plegada;
        abrir.setAttribute('aria-expanded', String(!plegada));
        if (guardar) guardarQueSeMostro(plegada);
        if (!plegada) abrir.blur();
    };

    /* ------------------------------------------------------------------ celular: hoja */

    let primeraEntrada = false;   // la hoja salió sola y sigue a la espera del primer paso
    let paradas = 0;

    const cerrarHoja = () => {
        if (typeof window.cerrarHojasMovil === 'function') window.cerrarHojasMovil();
    };

    // sinPausa: la hoja de la primera vez no pausa el visor (sincronizarVisor no cuenta lo que lleva data-sin-pausa).
    window.abrirAyudaMovil = (quien, sinPausa = false) => {
        if (sinPausa) panel.dataset.sinPausa = '1';
        else delete panel.dataset.sinPausa;
        if (typeof window.abrirHojaMovil === 'function') window.abrirHojaMovil(panel, quien || null);
    };

    // Cierre por cualquier camino: ya se mostró, y no vuelve a salir sola.
    window.addEventListener('sv:hoja-movil-cerrada', (evento) => {
        if (evento.detail && evento.detail.hoja === panel) {
            primeraEntrada = false;
            delete panel.dataset.sinPausa;
            guardarQueSeMostro(true);
        }
    });

    // Cuando la panorámica ya se ve: el visor dijo 'listo' y pasaron dos cuadros seguidos de la carcasa.
    const cuandoSeVeLaPanoramica = () => new Promise((resolver) => {
        const dosCuadros = () => requestAnimationFrame(() => requestAnimationFrame(resolver));
        if (window.senderoRecorrido && window.senderoRecorrido.estado().listo) dosCuadros();
        else window.addEventListener('sv360:listo', dosCuadros, { once: true });
    });

    // Al dar el primer paso (el primer 'parada' después del inicial) la hoja que salió sola se cierra.
    window.addEventListener('sv360:parada', () => {
        paradas++;
        if (primeraEntrada && paradas > 1) cerrarHoja();
    });

    ocultar.addEventListener('click', () => {
        if (movil.matches) {
            cerrarHoja();
            return;
        }
        plegar(true);
        abrir.focus({ preventScroll: true });
    });
    abrir.addEventListener('click', () => {
        plegar(false);
        ocultar.focus({ preventScroll: true });
    });

    movil.addEventListener('change', () => {
        pintar();
        if (!movil.matches) {
            panel.hidden = false;
            plegar(yaSeMostro(), false);
        } else {
            panel.hidden = true;
        }
    });
    pintar();

    /* ------------------------------------------------------------------ cuándo sale */

    const mostrar = () => {
        if (movil.matches) {
            // La primera vez en la pestaña sale como hoja; después, solo desde el menú.
            if (!yaSeMostro()) {
                primeraEntrada = true;
                cuandoSeVeLaPanoramica().then(() => {
                    const estado = window.senderoRecorrido && window.senderoRecorrido.estado();
                    // Si el visitante ya salió del recorrido, o ya hay otra hoja abierta, no sale sola.
                    if (!primeraEntrada || !estado || estado.oculta || document.querySelector('.hoja-movil--abierta')) return;
                    // Si el visor ya había informado su parada inicial antes de que saliera la hoja, esa es la primera.
                    paradas = estado.parada ? 1 : 0;
                    window.abrirAyudaMovil(null, true);
                });
            }
            return;
        }
        panel.hidden = false;
        plegar(yaSeMostro(), false);
    };
    if (movil.matches) panel.hidden = true;

    // Detrás de la portada no se ve: espera a que el visitante entre.
    const portada = document.getElementById('trail-lobby');
    const portadaVisible = () => portada && !portada.classList.contains('lobby-hidden') &&
        getComputedStyle(portada).display !== 'none';
    if (!portadaVisible()) {
        mostrar();
        return;
    }
    const observador = new MutationObserver(() => {
        if (!portadaVisible()) {
            observador.disconnect();
            mostrar();
        }
    });
    observador.observe(portada, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
}
