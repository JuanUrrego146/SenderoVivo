/*
 * «Cómo moverte» (RF-026): panel de ayuda con los controles del recorrido 360. Sale abierto cuando el
 * visitante entra al recorrido (se cierra la portada), no se pliega solo y se puede plegar a un botón «?»
 * con «Ocultar». El estado plegado se guarda en sessionStorage y se respeta al volver a entrar en la misma
 * pestaña. En el recorrido 360 ya no hay W A S D ni joystick: se mira arrastrando, se avanza con las
 * flechas del piso, los botones del visor o las teclas ↑ ↓, y las fichas se abren tocando un ave.
 *
 * En el celular el panel cubre buena parte de la vista, así que se pliega solo en el primer paso del
 * visitante (la segunda parada que informa el visor) o a los 10 s de verse la primera parada, lo que pase
 * antes. Queda el botón «?» para abrirlo, y el estado plegado se guarda igual que cuando se pulsa «Ocultar».
 * En escritorio no se pliega solo.
 */

const SEGUNDOS_ABIERTA_EN_CELULAR = 10;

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

export function montarAyudaMovimiento() {
    const panel = document.getElementById('ayuda-movimiento');
    if (!panel) return;
    const lista = panel.querySelector('.ayuda-movimiento-lista');
    const ocultar = panel.querySelector('.ayuda-movimiento-ocultar');
    const abrir = panel.querySelector('.ayuda-movimiento-abrir');
    const escritorio = window.matchMedia('(min-width: 641px)');

    const pintar = () => {
        lista.replaceChildren(...(escritorio.matches ? AYUDA_ESCRITORIO : AYUDA_MOVIL).map(elemento));
    };
    pintar();
    escritorio.addEventListener('change', () => { pintar(); reubicar(); });

    // En celular va debajo de la tarjeta «Detalles del sendero», que crece al abrirse.
    const reubicar = () => {
        if (escritorio.matches) {
            panel.style.removeProperty('--sv-ayuda-tope-movil');
            return;
        }
        const tarjeta = document.getElementById('mobile-details-card');
        if (tarjeta) panel.style.setProperty('--sv-ayuda-tope-movil', `${Math.round(tarjeta.getBoundingClientRect().bottom + 8)}px`);
    };
    const tarjetaMovil = document.getElementById('mobile-details-card');
    if (tarjetaMovil && 'ResizeObserver' in window) new ResizeObserver(reubicar).observe(tarjetaMovil);
    window.addEventListener('resize', reubicar);

    const plegar = (plegada, guardar = true) => {
        panel.classList.toggle('ayuda-movimiento--plegada', plegada);
        ocultar.setAttribute('aria-expanded', String(!plegada));
        abrir.hidden = !plegada;
        abrir.setAttribute('aria-expanded', String(!plegada));
        if (guardar) {
            try { sessionStorage.setItem(CLAVE_AYUDA_PLEGADA, plegada ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
        }
        if (!plegada) abrir.blur();
        reubicar();
    };
    ocultar.addEventListener('click', () => { plegar(true); abrir.focus({ preventScroll: true }); });
    abrir.addEventListener('click', () => { plegar(false); ocultar.focus({ preventScroll: true }); });

    // Solo en celular: se pliega en el primer paso del visitante o a los 10 s de verse la primera parada.
    const plegarSolaEnCelular = () => {
        let hecho = false;
        let paradas = 0;
        let temporizador = null;
        const terminar = () => {
            if (hecho) return;
            hecho = true;
            clearTimeout(temporizador);
            window.removeEventListener('sv360:parada', alParada);
            if (!escritorio.matches && !panel.classList.contains('ayuda-movimiento--plegada')) plegar(true);
        };
        const alParada = () => {
            paradas++;
            if (paradas === 1) temporizador = setTimeout(terminar, SEGUNDOS_ABIERTA_EN_CELULAR * 1000);
            else terminar();
        };
        window.addEventListener('sv360:parada', alParada);
        // Si el visor ya informó su parada inicial antes de que el panel saliera, esa es la primera.
        if (window.senderoRecorrido && window.senderoRecorrido.estado().parada) alParada();
    };

    const mostrar = () => {
        let plegada = false;
        try { plegada = sessionStorage.getItem(CLAVE_AYUDA_PLEGADA) === '1'; } catch (e) { /* sin almacenamiento: abierta */ }
        panel.hidden = false;
        plegar(plegada, false);
        if (!plegada && !escritorio.matches) plegarSolaEnCelular();
    };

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
