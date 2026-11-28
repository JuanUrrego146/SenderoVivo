/*
 * Arranque: corre antes que main.js y el resto (se carga sin defer, en el mismo lugar donde estaba en línea).
 */
// La app abre la Cumbre propia: sin ?render=, ?sog= ni ?editor se agrega ?render=sendero-propia
// antes de que carguen main.js, el filtro de puntos por escena y el selector, para
// que los tres vean la misma escena. El parque de prueba sigue en ?render=colmap.
(function () {
    try {
        var p = new URLSearchParams(window.location.search);
        if (!p.has('render') && !p.has('sog') && !p.has('editor')) {
            p.set('render', 'sendero-propia');
            history.replaceState(null, '', window.location.pathname + '?' + p.toString() + window.location.hash);
        }
    } catch (e) {}
})();
