/*
 * Escape de texto para las plantillas que arman marcado con innerHTML.
 *
 * Script clásico, cargado sin defer y antes de los módulos, para que `globalThis.escaparHtml`
 * exista cuando corra cualquier otro archivo. Las cinco entidades cubren texto y atributos
 * entre comillas (simples o dobles). Un dato que no es texto (null, undefined) queda vacío.
 */
(function () {
    const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    globalThis.escaparHtml = (valor) =>
        String(valor ?? '').replace(/[&<>"']/g, (caracter) => ENTIDADES[caracter]);
})();
