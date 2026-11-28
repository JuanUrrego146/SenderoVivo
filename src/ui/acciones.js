/*
 * Acciones de la interfaz: un solo escuchador delegado por tipo de evento (click, touchstart, input
 * y keydown) en vez de manejadores en línea (los atributos onclick, ontouchstart y oninput), para que la política
 * de contenido no necesite 'unsafe-inline'. Script clásico, cargado con defer después de shell.js.
 *
 * Atributos:
 *   data-accion="fn"          al hacer click llama a window.fn(arg)
 *   data-touch="fn"           al tocar (touchstart) llama a window.fn(arg)
 *   data-accion-input="fn"    al escribir llama a window.fn(valor)
 *   data-accion-fondo="fn"    al hacer click llama a window.fn() solo si el click cayó en el propio elemento
 *   data-arg="x"              argumento de la función ('true' y 'false' llegan como booleanos)
 *   data-elemento="1"         pasa además el elemento como segundo argumento
 *   data-detener="1"          detiene la propagación del click después de la acción
 *   data-previene="1"         llama a preventDefault() en el touchstart
 */
(() => {
    const argumento = (el) => {
        const v = el.dataset.arg;
        if (v === 'true') return true;
        if (v === 'false') return false;
        return v;
    };

    const llamar = (nombre, el, conArg = true) => {
        const fn = window[nombre];
        if (typeof fn !== 'function') {
            console.warn(`Acción sin función: ${nombre}`);
            return;
        }
        const args = [];
        if (conArg && el.dataset.arg !== undefined) args.push(argumento(el));
        if (conArg && el.dataset.elemento === '1') {
            if (!args.length) args.push(undefined);
            args.push(el);
        }
        fn(...args);
    };

    document.addEventListener('click', (e) => {
        const fondo = e.target.closest('[data-accion-fondo]');
        if (fondo && e.target === fondo) llamar(fondo.dataset.accionFondo, fondo, false);
        const el = e.target.closest('[data-accion]');
        if (!el) return;
        llamar(el.dataset.accion, el);
        if (el.dataset.detener === '1') e.stopPropagation();
    });

    // touchstart no es pasivo: algunos botones llaman a preventDefault() para que no llegue también el click.
    document.addEventListener('touchstart', (e) => {
        const el = e.target.closest('[data-touch]');
        if (!el) return;
        llamar(el.dataset.touch, el);
        if (el.dataset.previene === '1') e.preventDefault();
    }, { passive: false });

    document.addEventListener('input', (e) => {
        const el = e.target.closest('[data-accion-input]');
        if (!el) return;
        const fn = window[el.dataset.accionInput];
        if (typeof fn === 'function') fn(el.value);
    });

    // Los elementos que hacen de botón sin serlo (role="button") se activan con Enter o espacio.
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = e.target.closest('[data-accion][role="button"]');
        if (!el || el.tagName === 'BUTTON') return;
        e.preventDefault();
        llamar(el.dataset.accion, el);
    });
})();
