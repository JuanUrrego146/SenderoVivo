/*
 * Pantalla de cierre del recorrido (#cierre-recorrido en index.html).
 *
 * Sale una vez por cada llegada a la última parada: Recorrido360 avisa con sv360:fin cuando llega un
 * 'parada' con indice === total y el anterior no lo era. Al abrirse oculta el visor (que deja de dibujar y
 * calla) y muestra el nombre del sendero, cuántas paradas distintas recorrió el visitante, cuántos puntos
 * vio y las salidas: el álbum y la Bitácora (que se abren encima, sin cerrar el cierre), Elegir sendero, la
 * portada y «Seguir mirando el mirador», que vuelve al visor en la última parada.
 *
 * Las acciones se llaman con data-accion (src/ui/acciones.js), sin manejadores en línea. Escape se
 * comporta como «Seguir mirando el mirador», salvo que haya algo abierto encima del cierre: ese Escape lo
 * cierra el atajo de la carcasa y el cierre se queda.
 */

export function montarCierreRecorrido() {
    const pantalla = document.getElementById('cierre-recorrido');
    if (!pantalla) return;
    const titulo = document.getElementById('cierre-titulo');
    const paradas = document.getElementById('cierre-paradas');
    const puntos = document.getElementById('cierre-puntos');

    const estaAbierto = () => !pantalla.hidden;

    /** El mismo nombre que muestra la tarjeta del sendero de arriba («Sendero Santa Ana»). */
    const nombreDelSendero = () => {
        const nombre = document.querySelector('.expedition-trail-name');
        return nombre ? nombre.textContent.trim() : '';
    };

    function rellenar() {
        const estado = window.senderoRecorrido.estado();
        const total = (estado.parada && estado.parada.total) || (estado.listo && estado.listo.total) || 0;
        titulo.textContent = nombreDelSendero();
        // P: los paradaId distintos que informó el visor desde que se entró al recorrido; total viene de 'listo'.
        paradas.textContent = `${estado.paradasRecorridas} de ${total} paradas recorridas`;
        const vistos = typeof window.resumenPuntosVistos === 'function' ? window.resumenPuntosVistos() : { vistos: 0, total: 0 };
        puntos.textContent = `${vistos.vistos} de ${vistos.total} puntos vistos`;
    }

    function abrir() {
        if (estaAbierto() || !window.senderoRecorrido) return;
        // Sin ficha abierta y sin sonido: el visor se oculta (deja de dibujar) y se corta el canto o la narración.
        if (typeof window.closeBottomSheet === 'function') window.closeBottomSheet();
        if (typeof window.cerrarHojasMovilSinFoco === 'function') window.cerrarHojasMovilSinFoco();
        if (typeof window.pausarAudioAlSalirDelRecorrido === 'function') window.pausarAudioAlSalirDelRecorrido();
        else window.senderoRecorrido.ocultar();
        rellenar();
        pantalla.hidden = false;
        pantalla.scrollTop = 0;
        // Un cuadro después, para que la transición de entrada se vea.
        requestAnimationFrame(() => pantalla.classList.add('cierre--visible'));
        if (typeof window.llenarHuecosDeIlustracion === 'function') window.llenarHuecosDeIlustracion(pantalla);
        titulo.focus({ preventScroll: true });
    }

    function cerrar() {
        pantalla.classList.remove('cierre--visible');
        pantalla.hidden = true;
    }

    function seguirMirando() {
        cerrar();
        if (window.senderoRecorrido) window.senderoRecorrido.mostrar();
    }

    // Lo que está abierto encima del cierre: el álbum, la Bitácora, la ficha, Preparar visita o Elegir sendero.
    function hayAlgoEncima() {
        const album = document.getElementById('biodiversity-album-modal');
        const panel = document.getElementById('tab-panel-container');
        const hoja = document.getElementById('bottom-sheet');
        const preparar = document.getElementById('preparar-visita-modal');
        const senderos = document.getElementById('senderos-lista');
        return Boolean(
            (album && !album.classList.contains('hidden')) ||
            (panel && !panel.classList.contains('hidden')) ||
            (hoja && !hoja.classList.contains('translate-y-full')) ||
            (preparar && !preparar.classList.contains('hidden')) ||
            (senderos && !senderos.hidden)
        );
    }

    window.addEventListener('sv360:fin', abrir);

    // En la fase de captura, para ver qué había abierto antes de que el atajo de la carcasa lo cierre.
    window.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Escape' || !estaAbierto() || hayAlgoEncima()) return;
        seguirMirando();
    }, true);

    window.cierreVerAlbum = () => {
        if (typeof window.openBiodiversityAlbum === 'function') window.openBiodiversityAlbum();
    };
    window.cierreVerBitacora = () => {
        if (typeof window.switchTab === 'function') window.switchTab('quest');
    };
    window.cierreElegirSendero = () => {
        cerrar();
        if (typeof window.abrirSenderos === 'function') window.abrirSenderos();
    };
    window.cierreVolverAlInicio = () => {
        cerrar();
        if (typeof window.openTrailLobby === 'function') window.openTrailLobby();
    };
    window.cierreSeguirMirando = seguirMirando;
}
