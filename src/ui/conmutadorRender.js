/*
 * Marca como activo el botón del conmutador de render que corresponde a ?render= (o al celular).
 * Se carga sin defer, justo después del conmutador, para que corra donde corría en línea.
 */
(function() {
    try {
        var p = new URLSearchParams(window.location.search);
        var r = p.get('render') || (window.matchMedia && window.matchMedia('(max-width: 640px)').matches ? 'luma' : 'colmap');
        var btns = document.querySelectorAll('.render-toggle-deck .render-btn[data-render]');
        btns.forEach(function(b) {
            b.classList.toggle('activa', b.dataset.render === r);
        });
    } catch(e) {}
})();
