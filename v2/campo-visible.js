// La ficha de la versión 1 (src/views/PoiCardView.js) pide a globalThis la función campoVisible, que en la
// versión 1 define src/ui/shell.js: el único filtro de los campos de config/pois.json que se pintan. La versión 2
// no puede cargar shell.js (es toda la interfaz de la versión 1, con efectos al importarse), así que aquí se
// registra la misma función, copiada sin cambios de src/ui/shell.js en origin/dev/juan-urrego (597a1fac).
// Sin ella la ficha queda vacía. Cuando la versión 1 la saque a un módulo propio, este archivo se cambia por
// un import de ese módulo.

const PENDIENTE_POI = /\[|\bpor (completar|verificar|confirmar|identificar|definir)\b/i;

function textoVisible(texto) {
    if (typeof texto !== 'string') return '';
    return texto
        .replace(/\s*[·:]?\s*\[[^\]]*\]/g, '')
        .replace(/\s+([.,;:])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .replace(/^[\s·:.,;]+|[\s·:,;]+$/g, '')
        .trim();
}

function campoVisible(valor) {
    if (typeof valor !== 'string' || PENDIENTE_POI.test(valor)) return '';
    return textoVisible(valor);
}

if (typeof globalThis.campoVisible !== 'function') globalThis.campoVisible = campoVisible;
