// Cloudflare Pages: las rutas internas del repositorio (planes, documentos, scripts) no se publican.
// Solo corre en las rutas que lista _routes.json; los recursos de la app no pasan por aquí.
export const onRequest = () => new Response('No encontrado', {
    status: 404,
    headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex'
    }
});
