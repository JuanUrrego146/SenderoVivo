// Recorrido de la versión 2 por las 269 paradas: fotos 360 con profundidad, paso como en Google Maps,
// aves en 3D, polen, pasos, viento en la Cumbre, balanceo de caminata, respiración y giroscopio.
//
// Pedidos de Juan del 27/11: «se ven súper mala calidad», «hazlo tal cual Maps, que uno siente que
// avanza» y «se siente plana, no tan inmersiva como el Gaussian». El 28/11 aprobó el tramo de prueba
// para todo el sendero y pidió más resolución.
//
// Cada parada es una malla desplazada por su profundidad (scripts/v2-panoramas/profundidad.py) y
// texturizada con los mosaicos a resolución nativa (mosaicos.py): primero la base de 2048 y luego el
// nivel nativo de 10240, completo en el computador y, en el celular, solo donde se está mirando. Al avanzar, la cámara se desplaza de
// verdad hacia la parada siguiente (unos 5 m, lo que se camina entre dos fotos) mientras las dos
// escenas se funden; al llegar, se está en el centro exacto de la nueva foto. El ojo va 8 cm por
// delante del eje de giro, como en una cabeza, así que al mirar alrededor hay paralaje.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Sonido } from './audio.js';
// La ficha (src/views/PoiCardView.js, de la versión 1) se carga solo en la /v2/ suelta: dentro de la carcasa la ficha es
// de ella (v2/LEEME.md, «Dentro de la app»).

// Paradas donde se pisa madera (puentes, escaleras de tablas y el mirador de la Cumbre), vistas a ojo en
// hojas del suelo hacia adelante de las 269 paradas. Un paso suena a tablas si sale de una o llega a una.
const TABLAS = new Set(['p013', 'p027', 'p028', 'p038', 'p094', 'p095', 'p123', 'p198', 'p306', 'p307']);
const CUMBRE = 298;          // de p298 en adelante se está en el claro de la Cumbre: suena el viento
const RAD = Math.PI / 180;
const MOVIL = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
const TACTIL = matchMedia('(pointer: coarse)').matches;
const ESTRECHO = matchMedia('(max-width: 600px)');   // celular en vertical: la parte de abajo va compacta
const PARAM = new URLSearchParams(location.search);
// Dentro de la carcasa de la app (v2/index.html?embebido=1 en un iframe): sin cabecera, sin ficha ni silencio propios;
// todo eso lo pide o lo recibe por postMessage, con el contrato de SenderoVivo-briefs/INTEGRACION-360-28-11.md §2.
const EMBEBIDO = PARAM.has('embebido') && window.parent !== window;
const PASO = 5.0;            // m entre paradas
const ALTURA = 1.9;          // m de la cámara sobre el piso
const OJO = 0.08;            // m del ojo por delante del eje de giro
const MAX_DESPLAZ = 1.4;     // m que la camara se aleja como maximo del centro de una foto
const ZMIN = 0.8, ZMAX = 60;
const T_PASO = 720 * (PARAM.has('lento') ? 8 : 1);   // ms de un paso (?lento=1 para revisarlo)
const FOV = MOVIL ? 75 : 65;
// La malla va siempre en la retícula del nivel nativo, 8 x 4 mosaicos de 1280 px (10240 x 5120). En el
// computador se cargan los 32 enseguida y quedan en memoria la parada actual, la anterior y la siguiente.
// Perfil de celular (28/11: en un iPhone con Safari la pantalla quedó negra y la página se cayó varias veces,
// el límite de memoria de WebKit): solo la parada actual y la siguiente en el sentido de la marcha; la
// siguiente con la base de 2048 nada más; la actual con los 8 mosaicos de 5120 (cada uno cubre 2 x 2 de la
// malla) y los de 10240 solo donde se mira, hasta N1_MAX. Medido en Chrome con el perfil de celular, la
// memoria de texturas bajó de 625 MB (357 en la tarjeta gráfica y 268 de imágenes decodificadas que
// seguían abiertas) a la que da senderoV2.memoria(); las imágenes se cierran apenas se suben.
// Nivel bajo, solo para celulares modestos (pedido de Juan del 28/11: «probarlo en un celular simulado con
// poquísimos recursos, algo muy antiguo, y mirar cómo lo optimizamos sin bajar la calidad del todo»). Se activa
// con 2 GB de memoria o menos, con 4 núcleos o menos y pantalla de densidad 2 o menor, o en un iPhone de 375
// puntos y densidad 2 (el 8 y los SE); ?nivel=bajo o ?nivel=alto lo fuerzan. Escritorio y celulares buenos
// quedan igual. Ver la tabla de v2/LEEME.md.
const NIVEL_PEDIDO = PARAM.get('nivel');
const BAJO = NIVEL_PEDIDO === 'bajo' || (NIVEL_PEDIDO !== 'alto' && MOVIL && (
    (navigator.deviceMemory && navigator.deviceMemory <= 2)
    || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && devicePixelRatio <= 2)
    || (/iPhone/.test(navigator.userAgent) && devicePixelRatio < 3 && screen.width <= 375)));
const COLS = 8, FILAS = 4, SEG = BAJO ? 14 : MOVIL ? 24 : 28;
const FLECHA_DIST = 3.6;     // m por delante, sobre el piso
const T_SALTO = 650;         // ms del fundido al saltar a un punto de la barra
const N1_MAX = BAJO ? 0 : MOVIL ? 8 : 32;
const RUTAS = ['modelUrl', 'previewUrl', 'birdCallUrl', 'narrationUrl', 'transcriptUrl'];
const desdeRaiz = (u) => (u && !/^(https?:|\/|\.\.\/)/.test(u) ? `../${u}` : u);
const difAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const suave = (t) => t * t * (3 - 2 * t);
const entre = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const dirLocal = (lon, lat) => new THREE.Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), -Math.cos(lat) * Math.cos(lon));

// ---------------------------------------------------------------- render
const contenedor = document.getElementById('escena');
const renderer = new THREE.WebGLRenderer({ antialias: !MOVIL, powerPreference: 'high-performance' });
// Densidad del lienzo. Juan, 01/12, en su iPhone de densidad 3: «se ve como en resolución 720p». Con el tope
// de 2 el lienzo medía 780 x 1688 en una pantalla de 1170 x 2532, estirado 1,5 veces. En el celular el tope
// sube a 3 (la densidad real); el computador sigue en 2 y el nivel bajo en 1. ?densidad=N lo fuerza para medir.
// Se vuelve a calcular en cada ajustar() (03/12, Juan: «se ve como de 360p»): fijada al cargar, una pestaña abierta
// de fondo quedaba en 1 sobre una pantalla de 1,75, y no seguía el zoom del navegador ni el cambio de monitor.
const DENSIDAD_PEDIDA = Number(PARAM.get('densidad')) || 0;
const densidad = () => DENSIDAD_PEDIDA || (BAJO ? 1 : Math.min(devicePixelRatio || 1, MOVIL ? 3 : 2));
renderer.setPixelRatio(densidad());
renderer.outputColorSpace = THREE.SRGBColorSpace;
contenedor.appendChild(renderer.domElement);
const camara = new THREE.PerspectiveCamera(FOV, 1, 0.05, 200);
const ANISO = renderer.capabilities.getMaxAnisotropy();
const rtA = new THREE.WebGLRenderTarget(1, 1, { samples: MOVIL ? 0 : 4, colorSpace: THREE.SRGBColorSpace });
const rtB = rtA.clone();
const mezcla = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { a: { value: rtA.texture }, b: { value: rtB.texture }, t: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D a, b; uniform float t; varying vec2 v;
        void main() { gl_FragColor = mix(texture2D(a, v), texture2D(b, v), t);
        #include <colorspace_fragment>
        }`,
    depthTest: false, depthWrite: false,
}));
const escenaMezcla = new THREE.Scene();
escenaMezcla.add(mezcla);
const camOrto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

function ajustar() {
    const w = contenedor.clientWidth, h = contenedor.clientHeight;
    const d = densidad();
    if (d !== renderer.getPixelRatio()) renderer.setPixelRatio(d);
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    rtA.setSize(w * pr, h * pr);
    rtB.setSize(w * pr, h * pr);
}
window.addEventListener('resize', ajustar);
// el zoom del navegador suele llegar como resize; el cambio de monitor no, así que se vigila la densidad con una
// consulta que se vuelve a armar con el valor nuevo cada vez que cambia
(function vigilarDensidad() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { ajustar(); vigilarDensidad(); }, { once: true });
})();
document.addEventListener('visibilitychange', () => { if (!document.hidden) ajustar(); });

// ---------------------------------------------------------------- polen
const aire = new THREE.Scene();
const NPOLEN = BAJO ? 25 : MOVIL ? 70 : 160;
const polenGeo = new THREE.BufferGeometry();
const polenPos = new Float32Array(NPOLEN * 3);
const polenVel = [];
for (let i = 0; i < NPOLEN; i++) {
    polenPos.set([(Math.random() - 0.5) * 12, Math.random() * 4 - 1.5, (Math.random() - 0.5) * 12], i * 3);
    polenVel.push([(Math.random() - 0.5) * 0.08, -0.03 - Math.random() * 0.05, (Math.random() - 0.5) * 0.08]);
}
polenGeo.setAttribute('position', new THREE.BufferAttribute(polenPos, 3));
const lienzo = document.createElement('canvas');
lienzo.width = lienzo.height = 32;
const cx = lienzo.getContext('2d');
const grad = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
grad.addColorStop(0, 'rgba(255,250,220,1)');
grad.addColorStop(1, 'rgba(255,250,220,0)');
cx.fillStyle = grad;
cx.fillRect(0, 0, 32, 32);
const polen = new THREE.Points(polenGeo, new THREE.PointsMaterial({
    size: 0.035, map: new THREE.CanvasTexture(lienzo), transparent: true, opacity: 0.55, depthWrite: false, depthTest: false,
}));
aire.add(polen);
if (PARAM.get('polen') === '0') polen.visible = false;   // ?polen=0, para comparar

// ---------------------------------------------------------------- flechas del camino
// Juan, 01/12, en su iPhone: las flechas no se veían (caían debajo de la barra y se escondían) y pidió que
// fueran más vistosas, «como que floten en 3D». Cada flecha son dos chevrones con volumen: cara de papel,
// cantos más oscuros y un contorno verde oscuro que se lee sobre cielo, tierra u hojas. Flotan a 20 cm del
// camino con su sombra en el piso, inclinadas hacia quien mira para no verse aplastadas desde 1,9 m de
// altura, suben y bajan despacio y un pulso corre del chevrón de atrás al de adelante, en el sentido de la
// marcha. Geometrías y materiales se comparten entre paradas (solo se ve la flecha de la parada actual).
const FLECHA_ALTO = 0.2;               // m sobre el piso
const FLECHA_INCLINA = 30 * RAD;       // la punta se levanta hacia adelante
const MENOS_MOVIMIENTO = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Un chevrón de brazos de `largo` m desde el vértice y medio grosor `s`, con la punta hacia +Y.
function formaChevron(s, largo) {
    const fi = Math.atan2(0.2, 0.3), c = Math.cos(fi), sn = Math.sin(fi);
    const ex = largo * c, ey = -largo * sn, nx = sn * s, ny = c * s;
    const f = new THREE.Shape();
    f.moveTo(0, s / c);
    f.lineTo(ex + nx, ey + ny);
    f.lineTo(ex - nx, ey - ny);
    f.lineTo(0, -s / c);
    f.lineTo(-ex + nx, ey - ny);
    f.lineTo(-ex - nx, ey + ny);
    f.closePath();
    return f;
}
// La forma va acostada: +Y de la forma queda hacia adelante (-Z) y el grosor hacia arriba (+Y).
function volumen(forma, grosor) {
    const g = new THREE.ExtrudeGeometry(forma, { depth: grosor, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
}
const FLECHA = (() => {
    const cuerpo = volumen(formaChevron(0.06, 0.36), 0.06);
    const contorno = volumen(formaChevron(0.095, 0.395), 0.05);
    contorno.translate(0, -0.014, 0);
    const opciones = { transparent: true, depthTest: true, depthWrite: true };
    // un juego de materiales por chevrón (0 el de atrás, 1 el de adelante) para el pulso
    const mats = [0, 1].map(() => ({
        cara: new THREE.MeshBasicMaterial({ color: 0xfbf5e4, ...opciones }),
        canto: new THREE.MeshBasicMaterial({ color: 0xbfa877, ...opciones }),
        borde: new THREE.MeshBasicMaterial({ color: 0x173322, ...opciones }),
    }));
    // sombra: mancha suave en el piso
    const lienzoS = document.createElement('canvas');
    lienzoS.width = lienzoS.height = 64;
    const cs = lienzoS.getContext('2d');
    const gs = cs.createRadialGradient(32, 32, 0, 32, 32, 32);
    gs.addColorStop(0, 'rgba(10,16,12,0.85)');
    gs.addColorStop(0.55, 'rgba(10,16,12,0.45)');
    gs.addColorStop(1, 'rgba(10,16,12,0)');
    cs.fillStyle = gs;
    cs.fillRect(0, 0, 64, 64);
    const sombraGeo = new THREE.PlaneGeometry(1.0, 1.15).rotateX(-Math.PI / 2);
    const sombraMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lienzoS), transparent: true, depthTest: false, depthWrite: false, opacity: 0.55 });
    // zona de toque: una caja invisible algo más grande que la flecha, para no tener que atinarle
    const toqueGeo = new THREE.BoxGeometry(0.95, 0.3, 0.95);
    const toqueMat = new THREE.MeshBasicMaterial({ visible: false });
    return { cuerpo, contorno, mats, sombraGeo, sombraMat, toqueGeo, toqueMat };
})();
// La flecha se dibuja encima de la foto pero con volumen propio: la sombra, que va primero (renderOrder 10),
// borra la profundidad de la foto y después el contorno y el cuerpo se tapan bien entre ellos.
const borrarProfundidad = (r) => r.clearDepth();
function crearFlecha(dir, yaw, piso) {
    const raiz = new THREE.Group();
    raiz.position.copy(piso);
    raiz.rotation.y = -yaw;
    raiz.userData.ir = dir;
    const sombra = new THREE.Mesh(FLECHA.sombraGeo, FLECHA.sombraMat);
    sombra.position.y = 0.02;
    sombra.renderOrder = 10;
    sombra.frustumCulled = false;   // si se descarta, no borra la profundidad y la foto tapa la flecha
    sombra.onBeforeRender = borrarProfundidad;
    sombra.raycast = () => {};
    raiz.add(sombra);
    const flota = new THREE.Group();
    flota.rotation.x = FLECHA_INCLINA;
    if (dir < 0) flota.scale.setScalar(0.8);   // la de volver, un poco más chica
    raiz.add(flota);
    // la de avanzar lleva dos chevrones; la de volver, uno solo y más chica, para que no se confundan
    const chevrones = [];
    for (const k of (dir > 0 ? [0, 1] : [1])) {
        const ch = new THREE.Group();
        ch.position.z = dir > 0 ? (k ? -0.17 : 0.17) : 0;
        const borde = new THREE.Mesh(FLECHA.contorno, FLECHA.mats[k].borde);
        borde.renderOrder = 11;
        const cuerpo = new THREE.Mesh(FLECHA.cuerpo, [FLECHA.mats[k].cara, FLECHA.mats[k].canto]);
        cuerpo.renderOrder = 12;
        ch.add(borde, cuerpo);
        flota.add(ch);
        chevrones[k] = ch;
    }
    flota.add(new THREE.Mesh(FLECHA.toqueGeo, FLECHA.toqueMat));
    raiz.userData.flota = flota;
    raiz.userData.chevrones = chevrones;
    return raiz;
}

// ---------------------------------------------------------------- texturas y profundidad
const cargadorTex = new THREE.TextureLoader();
// Las imagenes se decodifican fuera del hilo principal (ImageBitmap) y se suben a la tarjeta grafica de a
// una por cuadro: decodificar y subir 33 mosaicos de golpe al precargar la parada siguiente daba tirones
// de 117 a 134 ms.
// Las imágenes se piden con fetch y una señal de cancelación: al dejar una parada se cancela lo que faltaba de su
// detalle, para que no le quite la red a la parada a la que se va (en el iPhone con 4G, ir a un punto lejano tardaba
// de 3 a 5 s porque seguían bajando los mosaicos de la parada anterior).
const colaSubida = [];
let bucleActivo = false;   // antes de que arranque el bucle de dibujo, las texturas se suben de inmediato
// preparar(t) se llama antes de subirla: ahí se hacen los clones con otro recorte (repeat y offset). Un
// clon hecho después marca la imagen como cambiada y three.js la vuelve a subir entera en medio del dibujo.
function textura(url, preparar = null, señal = null) {
    return fetch(url, { signal: señal }).then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.blob();
    }).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })).then((bmp) => {
        const t = new THREE.Texture(bmp);
        t.flipY = false;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = ANISO;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        if (preparar) preparar(t);
        if (!bucleActivo) { subir(t); return t; }
        return new Promise((listo) => colaSubida.push({ t, listo }));
    });
}
// Sube la textura y cierra la imagen decodificada: ya está en la tarjeta gráfica y no se vuelve a subir
// (los recortes se hacen antes). Abiertas, las imágenes ocupaban otro tanto de memoria en el celular.
function subir(t) {
    renderer.initTexture(t);
    if (typeof t.image?.close === 'function') t.image.close();
}

// Distancia minima segun la elevacion. Sobre el equirectangular el modelo da muy cerca la zona del cenit
// (copas oscuras encima de la camara) y, al moverse, esa franja barria la vista como una mancha negra;
// lo muy cercano junto al horizonte (un tronco a un metro) se estiraba sobre media pantalla. Arriba de
// 25 grados: de 4 m a 20 m en el cenit; cerca del horizonte: 1,8 m. El suelo (abajo de -15) queda igual.
function minimo(lat) {
    const g = lat / RAD;
    if (g > 25) return 4 + (g - 25) / 65 * 16;
    if (g > -15) return 1.8;
    return 0;
}

async function leerProfundidad(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    // en el nivel bajo, a media resolución: cuatro veces menos trabajo para la CPU al llegar a cada parada
    c.width = BAJO ? img.width / 2 : img.width;
    c.height = BAJO ? img.height / 2 : img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const z = new Float32Array(c.width * c.height);
    const k = Math.log(ZMAX / ZMIN) / 255;
    for (let i = 0; i < z.length; i++) z[i] = ZMIN * Math.exp(px[i * 4] * k);
    const W = c.width, H = c.height;
    return (lon, lat) => {
        const x = ((lon / (2 * Math.PI) + 0.5) * W - 0.5 + W) % W;
        const y = Math.min(H - 1, Math.max(0, (0.5 - lat / Math.PI) * H - 0.5));
        const x0 = Math.floor(x), y0 = Math.floor(y), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1);
        const fx = x - x0, fy = y - y0;
        const a = z[y0 * W + x0] * (1 - fx) + z[y0 * W + x1] * fx;
        const b = z[y1 * W + x0] * (1 - fx) + z[y1 * W + x1] * fx;
        return Math.max(a * (1 - fy) + b * fy, minimo(lat));
    };
}

// Color al dibujar (Juan, 28/11: «se ve muy apagado el color, los verdes muy apagados»). Se aplica en el
// sombreador y no en las fotos, para no rehacer ni volver a subir los 4 GB de mosaicos: viveza (sube más la
// saturación de lo que está apagado que de lo que ya tiene color), un refuerzo propio para lo verde, un verde
// algo más cálido (menos azul: subido solo, el follaje de estas fotos se iba hacia el turquesa) y los medios
// tonos un poco más claros (gama 0,92). La primera versión, que Juan vio sobresaturada y oscura en el
// iPhone, subía la saturación media de las panorámicas p045, p142 y p006 de 58, 53 y 49 a 91, 79 y 76 y
// oscurecía las sombras con contraste; esta la deja en 73, 64 y 59, a mitad de camino, y la luminancia
// media sube de 61,8, 61,0 y 54,6 a 63,6, 62,8 y 56,3 (L de 0 a 100). ?color=0 lo apaga para comparar.
// 01/12, Juan en una pantalla 4K: «se ve como lavada». Medido en p094 contra los mosaicos publicados: sin el
// ajuste el visor los reproduce (L media 27,7 frente a 27,6, desviación 19,6 frente a 20,4), así que el espacio
// de color y el tone mapping están bien; lo que lavaba era la gama 0,92, que aclaraba los medios tonos y
// levantaba los negros (L media 30,5, percentil 2 de 3,1 a 3,9). Ahora la gama queda en 1 y un contraste leve
// (1,06 alrededor de 0,25, el tono medio de estas fotos de bosque) devuelve profundidad sin oscurecer: la L media
// queda igual que la foto (27,7), la desviación sube de 19,9 a 20,9 y el croma de 9,0 a 12,8, como el del 28/11.
const GRADO = PARAM.get('color') === '0' ? null : { viveza: 0.18, verde: 0.12, azul: 0.14, contraste: 1.06, pivote: 0.25, gama: 1.0 };
// Filtro de grano y bordes (01/12). Juan vio la foto «como con muchos puntos» en su PC (ventana de 2000 px): el
// grano viene de los mosaicos (ruido de la cámara reforzado por el enfoque de mosaicos.py), y el enfoque al
// ampliar que se probó primero lo subía en 4K (ruido en zonas planas de 1,62 a 1,85). Ahora cada punto se
// compara con sus cuatro vecinos a un píxel de pantalla: si se aparta poco (grano) se acerca a ellos, y solo si
// es un borde real y la foto se está ampliando se enfoca. Medido en p006, en el 10 % de bloques más planos de
// la parte de arriba del cuadro: a 2000 x 1008 el ruido baja de 1,71 a 1,25 y en 3840 x 2160 de 1,62 a 1,10,
// con la fuerza de los bordes un 6 a 8 % menor. ?nitidez=0 lo apaga; ?limpieza, ?umbral0, ?umbral1 y ?enfoque
// lo ajustan para comparar. En el nivel bajo no va.
const NUM = (k, def) => (PARAM.has(k) && Number.isFinite(Number(PARAM.get(k))) ? Number(PARAM.get(k)) : def);
const FILTRO = { limpieza: NUM('limpieza', 0.3), umbral0: NUM('umbral0', 0.04), umbral1: NUM('umbral1', 0.1), nitidez: NUM('enfoque', 0.5) };
const NITIDEZ = PARAM.get('nitidez') === '0' || BAJO ? 0 : 1;
function conGrado(mat) {
    if (!GRADO && !NITIDEZ) return mat;
    const f = (x) => x.toFixed(3);
    mat.onBeforeCompile = (sh) => {
        if (NITIDEZ) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D( map, vMapUv );
            {
                vec2 tam = vec2( textureSize( map, 0 ) );
                // texels por píxel de pantalla: menos de 1 es que la foto se está ampliando
                float tpp = max( length( dFdx( vMapUv * tam ) ), length( dFdy( vMapUv * tam ) ) );
                // los vecinos, a un píxel de pantalla (al reducir, a más de un texel)
                vec2 px = max( 1.0, tpp ) / tam;
                vec3 vecinos = ( texture2D( map, vMapUv + vec2( px.x, 0.0 ) ).rgb + texture2D( map, vMapUv - vec2( px.x, 0.0 ) ).rgb
                    + texture2D( map, vMapUv + vec2( 0.0, px.y ) ).rgb + texture2D( map, vMapUv - vec2( 0.0, px.y ) ).rgb ) * 0.25;
                vec3 c = sampledDiffuseColor.rgb;
                // cuánto se aparta del entorno, en una escala cercana a la que se percibe (raíz de la luminancia lineal)
                vec3 W = vec3( 0.2126, 0.7152, 0.0722 );
                float dl = sqrt( max( dot( c, W ), 0.0 ) ) - sqrt( max( dot( vecinos, W ), 0.0 ) );
                float borde = smoothstep( ${f(FILTRO.umbral0)}, ${f(FILTRO.umbral1)}, abs( dl ) );
                // grano: lo que se aparta poco de sus vecinos se acerca a ellos
                c = mix( c, vecinos, ${f(FILTRO.limpieza)} * ( 1.0 - borde ) );
                // bordes reales, solo al ampliar: se enfocan
                c += ${f(FILTRO.nitidez)} * smoothstep( 1.0, 0.5, tpp ) * borde * ( sampledDiffuseColor.rgb - vecinos );
                sampledDiffuseColor.rgb = max( c, 0.0 );
            }
            diffuseColor *= sampledDiffuseColor;
        #endif`);
        if (GRADO) sh.fragmentShader = sh.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        {
            vec3 c = gl_FragColor.rgb;
            float verde = clamp((c.g - max(c.r, c.b)) * 8.0, 0.0, 1.0);
            c.b *= 1.0 - ${f(GRADO.azul)} * verde;
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            float k = 1.0 + ${f(GRADO.viveza)} * (1.0 - sat) + ${f(GRADO.verde)} * verde;
            c = mix(vec3(l), c, k);
            c = (c - ${f(GRADO.pivote)}) * ${f(GRADO.contraste)} + ${f(GRADO.pivote)};
            gl_FragColor.rgb = pow(clamp(c, 0.0, 1.0), vec3(${f(GRADO.gama)}));
        }`);
    };
    mat.customProgramCacheKey = () => 'sendero-grado';
    return mat;
}

// Formato de las fotos (01/12): WebP de calidad 90. Frente al JPEG 85 de antes da unos 3 dB más de fidelidad con
// un peso parecido (medido en p006 y p094, scripts/v2-panoramas/prueba_limpieza.py). Safari lo lee desde iOS 14.
function foto(ruta, preparar = null, señal = null) {
    return textura(`${ruta}.webp`, preparar, señal);
}
function texturaN1(p, m) {
    return foto(`${p.dir}n1_${m.c}_${m.r}`, null, p.señal);
}

function recorte(t, cols, rows, c, r) {
    const k = t.clone();
    k.repeat.set(1 / cols, 1 / rows);
    k.offset.set(c / cols, 1 - (r + 1) / rows);
    return k;
}

function geometriaMosaico(prof, c, r) {
    const cols = COLS, rows = FILAS, seg = SEG;
    const lon0 = (c / cols) * 2 * Math.PI - Math.PI, lon1 = ((c + 1) / cols) * 2 * Math.PI - Math.PI;
    const lat0 = Math.PI / 2 - (r / rows) * Math.PI, lat1 = Math.PI / 2 - ((r + 1) / rows) * Math.PI;
    const n = seg + 1;
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [];
    for (let j = 0; j < n; j++) {
        const lat = lat0 + (lat1 - lat0) * (j / seg);
        for (let i = 0; i < n; i++) {
            const lon = lon0 + (lon1 - lon0) * (i / seg);
            const d = dirLocal(lon, lat).multiplyScalar(prof(lon, lat));
            pos.set([d.x, d.y, d.z], (j * n + i) * 3);
            uv.set([i / seg, 1 - j / seg], (j * n + i) * 2);
        }
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
        const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
        idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
}

// ---------------------------------------------------------------- aves en 3D
const cargadorGLB = new GLTFLoader();
const modelos = new Map();
function modelo(url) {
    if (!modelos.has(url)) modelos.set(url, cargadorGLB.loadAsync(url));
    return modelos.get(url);
}
const VUELAN = new Set(['poi-colibri-chillon', 'poi-golondrina-plomiza', 'poi-aguililla-de-swainson']);

// ---------------------------------------------------------------- una parada
class Parada {
    constructor(datos) {
        Object.assign(this, datos);
        this.escena = new THREE.Scene();
        this.grupo = new THREE.Group();
        this.escena.add(this.grupo);
        // luz para las aves (sus materiales la necesitan; la foto no, es MeshBasicMaterial)
        this.escena.add(new THREE.HemisphereLight(0xf4f8ff, 0x55603f, 2.4));
        const sol = new THREE.DirectionalLight(0xfff4e0, 1.6);
        sol.position.set(3, 8, 2);
        this.escena.add(sol);
        this.off = 0;
        this.pos = new THREE.Vector3();
        this.aves = [];
        this.marcas = [];
        this.listo = null;
        this.mosaicos = [];
        this.originales = [];    // la base subida, de la que salen los recortes; se suelta al liberar
        this.n0 = [];            // celular: los mosaicos de 5120 subidos de la parada actual
        this.aborto = new AbortController();   // cancela lo que falte del detalle al dejar la parada
        this.conN0 = false;
        this.n1Cuenta = 0;
        this.gen = 0;            // cambia al liberar: lo que llegue tarde de una carga anterior se descarta
        this.dir = `panoramas/${this.id}/`;
    }

    mosaico(c, r) { return this.mosaicos[c * FILAS + r]; }

    get señal() { return this.aborto.signal; }

    // Cancela las descargas de detalle que falten; lo que ya llegó se queda.
    cancelarPendientes() {
        this.aborto.abort();
        this.aborto = new AbortController();
        if (MOVIL) this.conN0 = false;   // al volver a ser la actual, detalle() pide lo que faltó
    }

    // Computador: pide los mosaicos de 10240 que falten (todos al cargar; los cancelados, al volver a la parada).
    completarN1() {
        const gen = this.gen;
        for (const m of this.mosaicos) {
            if (m.t1 || m.pedidoN1) continue;
            m.pedidoN1 = true;
            texturaN1(this, m).then((tt) => {
                m.pedidoN1 = false;
                if (gen !== this.gen || !this.listo || m.t1) { tt.dispose(); return; }
                m.t1 = tt;
                this.n1Cuenta++;
                this.ponerMapa(m);
            }).catch(() => { m.pedidoN1 = false; });
        }
    }

    ponerMapa(m) {
        m.mat.map = m.t1 || m.t0n || m.t0;
        m.mat.needsUpdate = true;
    }

    cargar(puntos, pois) {
        if (this.listo) return this.listo;
        const gen = this.gen;
        const vigente = () => gen === this.gen && this.listo;
        this.listo = (async () => {
            const dir = this.dir;
            let recortes = [];
            // en el nivel bajo la base es de 1024 (unos 120 KB en vez de 485): llega en una red lenta antes de avanzar
            const [prof, base] = await Promise.all([leerProfundidad(dir + 'prof.png'), foto(dir + (BAJO ? 'base1k' : 'base'), (t) => {
                for (let c = 0; c < COLS; c++) for (let r = 0; r < FILAS; r++) recortes.push(recorte(t, COLS, FILAS, c, r));
            })]);
            this.prof = prof;
            this.originales.push(base);
            for (let c = 0; c < COLS; c++) for (let r = 0; r < FILAS; r++) {
                const t0 = recortes[c * FILAS + r];
                const mat = conGrado(new THREE.MeshBasicMaterial({ map: t0, side: THREE.DoubleSide }));
                const malla = new THREE.Mesh(geometriaMosaico(prof, c, r), mat);
                malla.userData.propio = true;
                this.grupo.add(malla);
                const lon = ((c + 0.5) / COLS) * 2 * Math.PI - Math.PI, lat = Math.PI / 2 - ((r + 0.5) / FILAS) * Math.PI;
                this.mosaicos.push({ c, r, mat, t0, t0n: null, t1: null, pedido: false, visto: 0, centro: dirLocal(lon, lat) });
            }
            recortes = null;
            if (!MOVIL) {
                // computador: el nivel nativo completo, cuando la red quede libre para la base de la siguiente. No se
                // espera aquí: antes la parada no quedaba lista hasta abrir la puerta, y la puerta esperaba a esta misma
                // parada, así que cada paso esperaba los 2,5 s del plazo (medido: 1,75 s por paso en el escritorio).
                puertaRed.then(() => { if (vigente()) this.completarN1(); });
            }
            this.flechas();
            // las aves (modelos de 2 a 2,8 MB) llegan después y no frenan el paso: antes cada parada esperaba
            // sus modelos, unos 25 s por parada con dos aves en una red de 1,4 Mbps
            this.poblar(puntos, pois, gen).catch(() => {});
        })();
        return this.listo;
    }

    // Celular: los 8 mosaicos de 5120 solo en la parada actual; el nativo lo pide actualizarDetalle().
    // Celular: los 8 mosaicos de 5120 solo en la parada actual, primero los que caen donde se mira, en lotes,
    // y cuando se queda quieto un momento (0,4 s; 1,5 s en el nivel bajo): mientras se camina seguido, el
    // detalle de las paradas que se dejan atrás ya no se pide. El nativo lo pide actualizarDetalle().
    detalle() {
        if (!this.listo) return;
        if (!MOVIL) { this.listo.then(() => puertaRed).then(() => this.completarN1()).catch(() => {}); return; }
        if (this.conN0) return;
        this.conN0 = true;
        const gen = this.gen, dir = this.dir;
        const vigente = () => gen === this.gen && this.conN0 && this.listo && this === paradaActual;
        (async () => {
            await this.listo;
            await puertaRed;
            while (vigente() && performance.now() - ultimaLlegada < (BAJO ? 1500 : 400)) await dormir(150);
            if (!vigente()) return;
            camara.getWorldDirection(frente);
            const orden = [];
            for (let c0 = 0; c0 < COLS / 2; c0++) for (let r0 = 0; r0 < FILAS / 2; r0++) {
                const lon = ((c0 + 0.5) / (COLS / 2)) * 2 * Math.PI - Math.PI, lat = Math.PI / 2 - ((r0 + 0.5) / (FILAS / 2)) * Math.PI;
                orden.push([c0, r0, frente.angleTo(dirLocal(lon, lat).applyQuaternion(this.grupo.quaternion))]);
            }
            orden.sort((a, b) => a[2] - b[2]);
            const LOTE = BAJO ? 2 : 4;
            for (let i = 0; i < orden.length; i += LOTE) {
                if (!vigente()) return;
                await Promise.all(orden.slice(i, i + LOTE).map(([c0, r0]) => this.subirN0(c0, r0, gen)));
            }
        })().catch(() => {});
    }

    subirN0(c0, r0, gen) {
        if (this.mosaico(c0 * 2, r0 * 2).t0n) return Promise.resolve();   // ya está
        const cortes = [];
        return foto(`${this.dir}n0_${c0}_${r0}`, (t) => {
            for (let sc = 0; sc < 2; sc++) for (let sr = 0; sr < 2; sr++) cortes.push([sc, sr, recorte(t, 2, 2, sc, sr)]);
        }, this.señal).then((tt) => {
            if (gen !== this.gen || !this.conN0 || !this.listo) { tt.dispose(); cortes.forEach(([, , k]) => k.dispose()); return; }
            this.n0.push(tt);
            for (const [sc, sr, k] of cortes) {
                const m = this.mosaico(c0 * 2 + sc, r0 * 2 + sr);
                m.t0n = k;
                this.ponerMapa(m);
            }
        }).catch(() => {});
    }

    // Celular: al dejar de ser la actual vuelve a la base sola.
    soltarDetalle() {
        if (MOVIL) this.cancelarPendientes();
        if (!MOVIL || !this.conN0) return;
        this.conN0 = false;
        for (const m of this.mosaicos) {
            this.soltarN1(m);
            if (m.t0n) { const k = m.t0n; m.t0n = null; this.ponerMapa(m); k.dispose(); }
        }
        for (const t of this.n0) t.dispose();
        this.n0 = [];
    }

    pedirN1(m) {
        const gen = this.gen;
        m.pedido = true;
        n1Cargando++;
        texturaN1(this, m).then((tt) => {
            n1Cargando--;
            m.pedido = false;
            // si mientras llegaba se salió de la parada, no se queda en memoria
            if (gen !== this.gen || !this.listo || this !== paradaActual) { tt.dispose(); return; }
            m.t1 = tt;
            this.n1Cuenta++;
            this.ponerMapa(m);
        }).catch(() => { n1Cargando--; m.pedido = false; });
    }

    soltarN1(m) {
        if (!m.t1) return;
        const t = m.t1;
        m.t1 = null;
        this.n1Cuenta--;
        this.ponerMapa(m);
        t.dispose();
    }

    // Flechas sobre el camino, a 3,6 m por delante (en el rumbo del camino anotado para esta foto, el de
    // datos/ajustes_rumbo.csv) y por detrás, en el piso que da la profundidad de la foto en esa dirección.
    // Si ahí no hay piso confiable (una mata tapa, o la profundidad no da), van sobre el piso supuesto plano a
    // 1,9 m: antes no se dibujaban, y la flecha tiene que estar siempre.
    flechas() {
        this.dianas = [];
        for (const dir of [1, -1]) {
            if ((dir > 0 && !this.siguiente) || (dir < 0 && !this.anterior)) continue;
            const yaw = (this.rumbo + (dir > 0 ? 0 : 180)) * RAD;
            const elev = -Math.atan2(ALTURA, FLECHA_DIST);
            let punto = dirLocal(yaw, elev).multiplyScalar(this.prof(yaw, elev));
            if (!Number.isFinite(punto.y) || punto.y > -ALTURA + 0.6 || punto.y < -ALTURA - 0.8) {
                punto = dirLocal(yaw, elev).multiplyScalar(Math.hypot(ALTURA, FLECHA_DIST));
            }
            const flecha = crearFlecha(dir, yaw, punto);
            flecha.visible = false;   // se muestra en reposo, desde ubicarFlechas
            this.grupo.add(flecha);
            this.dianas.push(flecha);
        }
    }

    async poblar(puntos, pois, gen) {
        for (const u of puntos.filter((x) => x.nodo === this.id)) {
            if (gen !== this.gen || !this.listo) return;
            const poi = pois.get(u.poiId);
            const lon = u.rumbo * RAD, lat = u.altura * RAD;
            const d = Math.min(this.prof(lon, lat) * 0.9, 5);   // a mas de 5 m un ave de 30 cm no se distingue
            const punto = dirLocal(lon, lat).multiplyScalar(d);
            const etiqueta = document.createElement('div');
            etiqueta.className = 'p3-etiqueta';
            etiqueta.textContent = poi.commonName;
            etiqueta.hidden = true;
            // el ave a 5 m mide unos 10 px: el nombre tambien abre la ficha, para no tener que atinarle
            etiqueta.setAttribute('role', 'button');
            etiqueta.setAttribute('aria-label', `Ver ficha: ${poi.commonName}`);
            etiqueta.addEventListener('click', () => abrirFicha(poi));
            document.body.appendChild(etiqueta);
            if (poi.type === 'fauna' && poi.modelUrl && !BAJO) {   // en el nivel bajo, el ave va como medallón
                try {
                    const gltf = await modelo(poi.modelUrl);
                    if (gen !== this.gen || !this.listo) { etiqueta.remove(); return; }
                    const ave = SkeletonUtils.clone(gltf.scene);
                    // la caja de un modelo animado se mide con el esqueleto aplicado; si no, sale diminuta
                    // y el ave quedaba 200 veces mas grande
                    ave.updateMatrixWorld(true);
                    const caja = new THREE.Box3();
                    ave.traverse((o) => {
                        if (o.isSkinnedMesh) { o.computeBoundingBox(); caja.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
                        else if (o.isMesh) { o.geometry.computeBoundingBox(); caja.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
                    });
                    const lado = Math.max(...caja.getSize(new THREE.Vector3()).toArray());
                    const escala = lado > 0.01 && lado < 100 ? 0.32 / lado : 1;
                    ave.scale.setScalar(escala);
                    // el ave queda centrada en su punto, que es donde va su nombre: si el origen del modelo no
                    // está en el ave, el nombre y el ave salían en lugares distintos (Juan, 28/11, con el águila)
                    ave.position.copy(caja.getCenter(new THREE.Vector3())).multiplyScalar(-escala);
                    const raiz = new THREE.Group();
                    raiz.add(ave);
                    raiz.position.copy(punto);
                    raiz.lookAt(0, punto.y, 0);
                    raiz.rotateY(Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1));
                    const mezclador = gltf.animations.length ? new THREE.AnimationMixer(ave) : null;
                    if (mezclador) mezclador.clipAction(gltf.animations[0]).play();
                    raiz.userData.poi = poi;
                    this.grupo.add(raiz);
                    this.aves.push({ raiz, base: punto.clone(), mezclador, vuela: VUELAN.has(poi.id), fase: Math.random() * 6, etiqueta, poi });
                } catch (e) { console.warn('ave', poi.id, e); }
            } else {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'v2-ave p3-marca';
                b.setAttribute('aria-label', `Ver ficha: ${poi.commonName}`);
                b.innerHTML = poi.previewUrl ? `<img src="${poi.previewUrl}" alt="" draggable="false">` : '<i class="fa-solid fa-circle-info"></i>';
                b.hidden = true;
                b.addEventListener('click', () => abrirFicha(poi));
                document.body.appendChild(b);
                this.marcas.push({ el: b, punto, etiqueta });
            }
        }
    }

    ubicar() {
        this.grupo.position.copy(this.pos);
        this.grupo.rotation.set(0, -this.off * RAD, 0);
        this.grupo.updateMatrixWorld(true);
    }

    ocultarHtml() {
        for (const m of this.marcas) { m.el.hidden = true; m.etiqueta.hidden = true; }
        for (const a of this.aves) a.etiqueta.hidden = true;
    }

    liberar() {
        this.ocultarHtml();
        for (const m of this.marcas) { m.el.remove(); m.etiqueta.remove(); }
        for (const a of this.aves) a.etiqueta.remove();
        // solo lo propio de la parada: las aves comparten geometría y materiales con el modelo en caché
        this.grupo.traverse((o) => {
            if (o.isMesh && o.userData.propio) {
                o.geometry?.dispose();
                o.material?.dispose();
            }
        });
        for (const m of this.mosaicos) { m.t0.dispose(); m.t0n?.dispose(); m.t1?.dispose(); }
        for (const t of this.originales) t.dispose();
        for (const t of this.n0) t.dispose();
        this.n0 = [];
        this.conN0 = false;
        this.gen++;
        this.cancelarPendientes();
        this.listo = null;
        this.grupo.clear();
        this.aves = [];
        this.marcas = [];
        this.mosaicos = [];
        this.originales = [];
        this.n1Cuenta = 0;
    }
}

// ---------------------------------------------------------------- nivel nativo donde se mira (celular)
// Cada 200 ms, con la cámara quieta, se piden los mosaicos de 10240 que caen en la vista (con 38 grados de
// margen, lo que mide medio mosaico en diagonal), primero los del centro y de a dos a la vez. Pasado el
// tope se suelta el que hace más tiempo no se ve.
let n1Cargando = 0, tDetalle = 0, paradaActual = null;
// Prioridad de la red: al llegar a una parada, primero se baja la base de la siguiente en el sentido de la marcha
// (unos 0,55 MB con su profundidad) y solo después el detalle de la actual (2,6 MB de 5120 y hasta 9 MB de 10240).
// Medido en el perfil de iPhone con 4G de 9 Mbps, antes la base de la siguiente competía con el detalle y un paso
// tardaba 4,4 s en la mediana; con 1,4 Mbps, 30 s. La puerta se abre al llegar esa base o a los 2,5 s (10 s en el
// nivel bajo, donde la base sola tarda más de 3 s).
let puertaRed = Promise.resolve(), redLibre = true, ultimaLlegada = 0;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
function abrirPuertaTras(promesa) {
    redLibre = false;
    const espera = new Promise((r) => setTimeout(r, BAJO ? 10000 : 2500));
    const puerta = Promise.race([promesa.catch(() => {}), espera]).then(() => { if (puertaRed === puerta) redLibre = true; });
    puertaRed = puerta;
}
const frente = new THREE.Vector3(), centroMos = new THREE.Vector3();
function actualizarDetalle(p, ahora) {
    if (!MOVIL || !redLibre || !p?.mosaicos.length || ahora - tDetalle < 200 || ahora - ultimaLlegada < 400) return;
    tDetalle = ahora;
    camara.getWorldDirection(frente);
    const v = (camara.fov * RAD) / 2, h = Math.atan(Math.tan(v) * camara.aspect);
    const radio = Math.atan(Math.hypot(Math.tan(v), Math.tan(h))) + 38 * RAD;
    const giro = p.grupo.quaternion;
    const enVista = [];
    for (const m of p.mosaicos) {
        const ang = frente.angleTo(centroMos.copy(m.centro).applyQuaternion(giro));
        if (ang < radio) { m.visto = ahora; enVista.push([ang, m]); }
    }
    enVista.sort((a, b) => a[0] - b[0]);
    for (const [, m] of enVista) {
        if (m.t1 || m.pedido) continue;
        if (n1Cargando >= 2) break;
        if (p.n1Cuenta + n1Cargando >= N1_MAX) {
            const viejo = p.mosaicos.filter((x) => x.t1 && x.visto < ahora).sort((a, b) => a.visto - b.visto)[0];
            if (!viejo) break;
            p.soltarN1(viejo);
        }
        p.pedirN1(m);
    }
}

// ---------------------------------------------------------------- estado de la vista
const vista = { yaw: 0, pitch: -0.05, fov: FOV };
let giroActivo = false, giroQ = null, giroOff = 0;
let giroVista = null;   // { ini, fin, pIni, pFin, t0 }: giro animado de la vista hacia el camino
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

function orientarCamara(centro, tiempo, extra = 0) {
    let yaw = vista.yaw, pitch = vista.pitch;
    if (giroActivo && giroQ) {
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(giroQ);
        yaw = Math.atan2(f.x, -f.z) + giroOff;
        pitch = Math.asin(Math.max(-1, Math.min(1, f.y)));
        vista.yaw = yaw;
        vista.pitch = pitch;
    }
    const resp = PARAM.has('quieto') ? 0 : Math.sin(tiempo / 4600 * 2 * Math.PI);
    camara.rotation.order = 'YXZ';
    camara.rotation.set(pitch + resp * 0.0025, -yaw, 0);
    camara.fov = vista.fov - extra;
    camara.updateProjectionMatrix();
    tmp.set(Math.sin(yaw) * OJO, resp * 0.006, -Math.cos(yaw) * OJO);
    camara.position.copy(centro).add(tmp);
}

// ---------------------------------------------------------------- arranque
class Emisor {
    constructor() { this.h = new Map(); }
    on(n, f) { (this.h.get(n) || this.h.set(n, []).get(n)).push(f); }
    off(n, f) { this.h.set(n, (this.h.get(n) || []).filter((x) => x !== f)); }
    fire(n, ...a) { (this.h.get(n) || []).slice().forEach((f) => f(...a)); }
}
const app = new Emisor();
let sonido = null;
// ----- contrato con la carcasa -----
function enviar(tipo, datos = {}) {
    if (EMBEBIDO) window.parent.postMessage({ fuente: 'sv-360', tipo, ...datos }, location.origin);
}
function abrirFicha(poi) {
    sonido?.despertar();
    if (EMBEBIDO) enviar('abrir-ficha', { poiId: poi.id });
    else app.fire('poi:open', poi);
}

async function json(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
}

async function iniciar() {
    ajustar();
    if (TACTIL) document.body.classList.add('tactil');
    if (EMBEBIDO) document.body.classList.add('embebido');
    // Márgenes que pide la carcasa: abajo, su navegación; arriba (margenArriba, desde el 01/12), su línea de
    // arriba. Nada de este visor va en esas franjas.
    const px = (v) => `${Math.max(0, Number(v) || 0)}px`;
    const margen = (abajo, arriba) => {
        if (abajo !== undefined && abajo !== null) document.documentElement.style.setProperty('--v2-margen-abajo', px(abajo));
        if (arriba !== undefined && arriba !== null) document.documentElement.style.setProperty('--v2-margen-arriba', px(arriba));
    };
    margen(PARAM.get('margenAbajo'), PARAM.get('margenArriba'));
    const [recorrido, catalogo, paisaje, datosHitos] = await Promise.all([
        json('datos/recorrido.json'), json('../config/pois.json'), json('../config/soundscape.json'), json('datos/hitos.json'),
    ]);
    const pois = new Map(catalogo.pois.map((p) => {
        const q = { ...p };
        RUTAS.forEach((k) => { q[k] = desdeRaiz(q[k]); });
        return [p.id, q];
    }));
    const lista = recorrido.paradas;
    const paradas = new Map(lista.map((p, i, a) => [p.id, new Parada({ ...p, i, anterior: a[i - 1]?.id || null, siguiente: a[i + 1]?.id || null })]));
    const puntos = recorrido.puntos.filter((u) => paradas.has(u.nodo) && pois.has(u.poiId));
    sonido = new Sonido(
        paisaje.sources.map((s) => ({ poiId: s.poiId, url: desdeRaiz(s.url), intervalSeconds: s.intervalSeconds })),
        desdeRaiz(paisaje.ambienceUrl),
        { embebido: EMBEBIDO },
    );
    sonido.vientoUrl = 'sonidos/viento-cumbre.mp3';
    window.senderoV2Sonido = sonido;
    if (!EMBEBIDO) {
        // La ficha pide campoVisible y escaparHtml a globalThis: los dos tienen que ir antes que ella
        await import('./campo-visible.js');
        await import('../src/ui/escapar.js');
        const { PoiCardView } = await import('../src/views/PoiCardView.js');
        new PoiCardView(app, sonido);
    }
    app.on('poi:request-close', () => app.fire('poi:close'));
    // Con la ficha abierta, su modelo 3D (model-viewer) dibuja en otro contexto WebGL. En el iPhone las dos
    // cosas a la vez pasan el límite de memoria de WebKit, que entonces le quita el contexto al recorrido. Por
    // eso, como hace la versión 1 con su escena, mientras la ficha está abierta la panorámica deja de
    // dibujarse y en el celular suelta lo que no es la base y los 5120 de la parada actual; al cerrar vuelve.
    let fichaAbierta = false;
    let oculto = false;   // la carcasa se fue a Elegir sendero o a la portada
    function fichaSeAbre() {
        sonido.fichaAbierta(true);
        fichaAbierta = true;
        ocultarRumbo();
        if (MOVIL && actual) {
            for (const q of paradas.values()) if (q !== actual && q.listo) q.liberar();
            for (const m of actual.mosaicos) actual.soltarN1(m);
        }
    }
    function fichaSeCierra() {
        sonido.fichaAbierta(false);
        fichaAbierta = false;
        if (actual) precargar(actual);
        revisarContexto();
    }
    app.on('poi:open', fichaSeAbre);
    app.on('poi:close', fichaSeCierra);

    // Mensajes de la carcasa (§2.2). Solo del mismo origen, de la ventana que contiene al iframe y con fuente
    // 'sv-carcasa'; lo demás se ignora en silencio.
    window.addEventListener('message', (e) => {
        if (!EMBEBIDO || e.origin !== location.origin || e.source !== window.parent) return;
        const d = e.data;
        if (!d || typeof d !== 'object' || d.fuente !== 'sv-carcasa') return;
        switch (d.tipo) {
            case 'ficha':
                if (d.abierta === true && !fichaAbierta) fichaSeAbre();
                else if (d.abierta === false && fichaAbierta) fichaSeCierra();
                break;
            case 'silencio':
                sonido.ponerMudo(d.activo === true);
                break;
            case 'oculta':
                oculto = d.oculta === true;
                sonido.ocultar(oculto);
                if (!oculto) revisarContexto();
                break;
            case 'ir-a-poi': {
                const u = puntos.find((x) => x.poiId === d.poiId);
                if (u) saltar(u.nodo, u.rumbo);
                break;
            }
            case 'margen':
                margen(d.abajo, d.arriba);
                break;
            default:
        }
    });

    // ----- contexto WebGL perdido -----
    // Si WebKit le quita el contexto al recorrido, three.js lo recupera, pero las fotos ya no tienen de dónde
    // volver a subirse (cada imagen se cierra al subirla, para ahorrar memoria): quedaba todo negro menos las
    // aves y las flechas. Al recuperarlo se vuelven a bajar la parada actual, primero la base de 2048 y luego
    // el detalle, y se precarga la siguiente. Si en 4 s no se recupera, se recarga la página en la misma parada.
    const lienzoGL = renderer.domElement;
    let perdidoDesde = 0;
    const registroGL = [];
    lienzoGL.addEventListener('webglcontextlost', () => {
        perdidoDesde = performance.now();
        registroGL.push({ evento: 'perdido', parada: actual?.id, t: Math.round(perdidoDesde) });
    });
    lienzoGL.addEventListener('webglcontextrestored', () => {
        perdidoDesde = 0;
        registroGL.push({ evento: 'recuperado', parada: actual?.id, t: Math.round(performance.now()) });
        recargarParadas();
    });
    function recargarParadas() {
        if (!actual) return;
        for (const q of paradas.values()) if (q.listo) q.liberar();
        const p = actual;
        p.cargar(puntos, pois).then(() => {
            if (actual !== p) return;
            p.ubicar();
            alLlegar(p);
        }).catch(() => {});
    }
    function revisarContexto() {
        if (!lienzoGL.isConnected) return;
        if (renderer.getContext().isContextLost()) {
            if (!perdidoDesde) perdidoDesde = performance.now();
            if (performance.now() - perdidoDesde > 4000 && actual) {
                if (EMBEBIDO) {
                    // dentro de la carcasa, ella muestra «Reintentar» y recarga el iframe en la misma parada
                    if (!revisarContexto.avisado) enviar('error', { mensaje: 'Se perdió el contexto WebGL del recorrido y no se recuperó en 4 s.', paradaId: actual.id });
                    revisarContexto.avisado = true;
                    return;
                }
                const q = new URLSearchParams(location.search);
                q.set('parada', actual.id);
                location.replace(`${location.pathname}?${q}`);
            }
        }
    }
    setInterval(revisarContexto, 1000);

    // ----- interfaz -----
    const bVolver = document.getElementById('volver');
    const bAvanzar = document.getElementById('avanzar');
    const cuenta = document.getElementById('cuenta');
    const bSonido = document.getElementById('sonido');
    const bGiro = document.getElementById('giro');
    if (EMBEBIDO) {
        // sin cabecera: el botón del giroscopio va en la barra de abajo
        bGiro.classList.remove('mobile-action-icon');
        bGiro.classList.add('v2-boton', 'v2-redondo');
        document.querySelector('.v2-barra').prepend(bGiro);
    }
    const pintarSonido = (mudo) => {
        bSonido.setAttribute('aria-pressed', String(!mudo));
        bSonido.setAttribute('aria-label', mudo ? 'Activar sonido' : 'Silenciar');
        bSonido.innerHTML = mudo ? '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i>'
            : '<svg class="ic" aria-hidden="true"><use href="../assets/ilustraciones/iconos.svg#sonido"/></svg>';
    };
    pintarSonido(sonido.mudo);
    // Avisos: los de lo que hay para ver se van solos; los de error se quedan hasta el siguiente aviso.
    const elAvisoTexto = document.getElementById('aviso');
    let plazoAviso = 0;
    function avisar(texto, ms = 0) {
        clearTimeout(plazoAviso);
        elAvisoTexto.textContent = texto;
        if (texto && ms) plazoAviso = setTimeout(() => { elAvisoTexto.textContent = ''; }, ms);
    }
    bSonido.addEventListener('click', () => { sonido.despertar(); pintarSonido(sonido.alternarMudo()); });
    window.addEventListener('pointerdown', () => sonido.despertar());

    bGiro.addEventListener('click', async () => {
        if (giroActivo) { giroActivo = false; bGiro.setAttribute('aria-pressed', 'false'); return; }
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
                if (await DeviceOrientationEvent.requestPermission() !== 'granted') return;
            }
        } catch { return; }
        const z = new THREE.Vector3(0, 0, 1), e = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
        let primero = true;
        window.addEventListener('deviceorientation', (ev) => {
            if (ev.alpha == null) return;
            const orient = (screen.orientation?.angle || 0) * RAD;
            e.set(ev.beta * RAD, ev.alpha * RAD, -ev.gamma * RAD, 'YXZ');
            const q = new THREE.Quaternion().setFromEuler(e).multiply(q1).multiply(q0.setFromAxisAngle(z, -orient));
            giroQ = q;
            if (primero) {
                const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
                giroOff = vista.yaw - Math.atan2(f.x, -f.z);
                primero = false;
            }
        });
        giroActivo = true;
        bGiro.setAttribute('aria-pressed', 'true');
    });

    // ----- barra de puntos del sendero -----
    const pista = document.querySelector('.v2-hitos-pista');
    const fraccion = (i) => i / Math.max(1, lista.length - 1);
    const hitos = datosHitos.hitos.filter((h) => paradas.has(h.parada)).map((h) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'v2-hito';
        b.style.left = `${fraccion(paradas.get(h.parada).i) * 100}%`;
        b.setAttribute('aria-label', `Ir a ${h.nombre}`);
        b.innerHTML = `<i class="fa-solid ${h.icono}" aria-hidden="true"></i><span class="v2-hito-nombre">${h.nombre}</span>`;
        b.addEventListener('click', (e) => { e.stopPropagation(); saltar(h.parada); });
        pista.appendChild(b);
        return { ...h, el: b, i: paradas.get(h.parada).i };
    });
    // tocar la barra fuera de un punto lleva a la parada de esa altura del sendero
    pista.addEventListener('click', (e) => {
        const r = pista.getBoundingClientRect();
        const i = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (lista.length - 1));
        saltar(lista[i].id);
    });
    // En el celular la barra es una línea fina con puntos chicos (Juan, 01/12: «veo como mucho UI en celular»).
    // El primer toque la abre, con los puntos del tamaño de un dedo; el siguiente salta. Se cierra sola a los 5 s.
    const navHitos = document.getElementById('hitos');
    let cierreHitos = 0;
    const cerrarHitos = () => { clearTimeout(cierreHitos); navHitos.classList.remove('abierta'); };
    navHitos.addEventListener('click', (e) => {
        if (!ESTRECHO.matches) return;
        clearTimeout(cierreHitos);
        cierreHitos = setTimeout(cerrarHitos, 5000);
        if (navHitos.classList.contains('abierta')) { setTimeout(cerrarHitos, 300); return; }
        e.stopPropagation();
        e.preventDefault();
        navHitos.classList.add('abierta');
    }, true);
    function pintarAvance(p) {
        const f = fraccion(p.i) * 100;
        pista.querySelector('.v2-hitos-avance').style.width = `${f}%`;
        pista.querySelector('.v2-hitos-yo').style.left = `${f}%`;
        for (const h of hitos) h.el.classList.toggle('pasado', h.i <= p.i);
    }

    // ----- llegar a una parada -----
    let actual = null;
    function cercanas() {
        const cerca = [];
        for (const u of puntos) {
            if (pois.get(u.poiId).type !== 'fauna') continue;
            const d = paradas.get(u.nodo).i - actual.i;
            if (Math.abs(d) > 2) continue;
            const rumbo = d === 0 ? u.rumbo * RAD : (actual.rumbo + (d > 0 ? 0 : 180)) * RAD;
            cerca.push({ poiId: u.poiId, rumbo: rumbo + actual.off * RAD, distancia: Math.abs(d) });
        }
        sonido.ponerCercanas(cerca);
    }
    function alLlegar(p) {
        actual = p;
        paradaActual = p;
        ultimaLlegada = performance.now();
        // en el celular, «5/257» en un renglón bajo; el lector de pantalla oye la frase completa
        cuenta.textContent = ESTRECHO.matches ? `${p.i + 1}/${paradas.size}` : `Parada ${p.i + 1} de ${paradas.size}`;
        cuenta.setAttribute('aria-label', `Parada ${p.i + 1} de ${paradas.size}`);
        pintarAvance(p);
        const sig = hitos.find((h) => h.i > p.i);
        enviar('parada', {
            indice: p.i + 1, total: paradas.size, paradaId: p.id,
            progreso: Math.round(fraccion(p.i) * 1000) / 1000,
            siguienteHito: sig ? { nombre: sig.nombre, paradasFaltan: sig.i - p.i } : null,
        });
        bVolver.disabled = !p.anterior;
        bAvanzar.disabled = !p.siguiente;
        const aqui = puntos.filter((u) => u.nodo === p.id);
        // el aviso de lo que hay para ver se va solo a los 5 s: quieto tapaba la vista y las flechas
        avisar(aqui.length ? `Para ver aquí: ${aqui.map((u) => pois.get(u.poiId).commonName).join(', ')}.` : '', 5000);
        cercanas();
        sonido.viento(p.orden >= CUMBRE);
        precargar(p);
    }

    // precarga y liberación: en el computador, la anterior y la siguiente; en el celular, solo la siguiente
    // en el sentido de la marcha y con la base sola
    function precargar(p) {
        const queda = (q) => q === p || (MOVIL ? q.i === p.i + sentido : Math.abs(q.i - p.i) <= 1);
        const sig = paradas.get(sentido > 0 ? p.siguiente : p.anterior);
        // primero la base de la siguiente: hasta que llegue, el detalle espera
        if (sig && !sig.listo) abrirPuertaTras(sig.cargar(puntos, pois));
        for (const q of paradas.values()) {
            if (queda(q)) q.cargar(puntos, pois).catch(() => {});
            else if (q.listo) q.liberar();
            if (q !== p) q.soltarDetalle();
        }
        p.detalle();
    }

    // ----- indicador de carga: solo si la espera pasa de 300 ms -----
    const indicador = document.getElementById('cargando');
    let esperas = 0;
    async function conIndicador(promesa) {
        esperas++;
        const t = setTimeout(() => { indicador.hidden = false; }, 300);
        try { return await promesa; } finally {
            clearTimeout(t);
            if (--esperas === 0) indicador.hidden = true;
        }
    }

    // ----- el paso -----
    let paso = null;       // { A, B, t0, yawIni, yawFin }
    let sentido = 1;       // hacia dónde se camina: decide qué parada se precarga en el celular
    let sostenido = 0;
    async function mover(dir) {
        if (paso || !actual) return;
        sentido = dir;
        const destino = dir > 0 ? actual.siguiente : actual.anterior;
        if (!destino) return;
        const A = actual, B = paradas.get(destino);
        A.cancelarPendientes();   // lo que faltaba de esta parada ya no hace falta: la red queda para la siguiente
        try {
            await conIndicador(B.cargar(puntos, pois));
        } catch {
            // la parada no se pudo bajar (sin conexión, o todavía no está publicada): se queda aquí
            B.liberar();
            sostenido = 0;
            avisar('No se pudo cargar la parada siguiente. Intenta de nuevo en un momento.');
            enviar('error', { mensaje: `No se pudo cargar la parada ${destino}.`, paradaId: A.id });
            return;
        }
        if (paso) return;
        const yawIda = (A.off + A.rumbo + (dir > 0 ? 0 : 180)) * RAD;
        B.off = A.off + A.rumbo - B.rumbo;
        B.pos.copy(A.pos).add(new THREE.Vector3(Math.sin(yawIda) * PASO, 0, -Math.cos(yawIda) * PASO));
        B.ubicar();
        const giro = Math.abs(difAng(vista.yaw, yawIda)) > 50 * RAD;
        paso = { A, B, dir, t0: performance.now(), yawIni: vista.yaw, yawFin: giro ? yawIda : vista.yaw };
        A.ocultarHtml();
        for (const m of [...(A.dianas || []), ...(B.dianas || [])]) m.visible = false;
        ocultarRumbo();
        sonido.efecto(TABLAS.has(B.id) || TABLAS.has(A.id) ? 'sonidos/pasos-tablas.mp3'
            : (B.i % 2 ? 'sonidos/pasos-tierra-1.mp3' : 'sonidos/pasos-tierra-2.mp3'), 0.9);
    }
    function terminarPaso() {
        const { B, dir } = paso;
        paso = null;
        alLlegar(B);
        if (dir && sostenido === dir) mover(dir);
    }

    // Saltar a un punto de la barra: la parada aparece con un fundido, sin caminar, y con la vista hacia
    // donde sigue el camino ahí.
    // mirarA (grados, en el panorama de esa parada): llegar mirando hacia eso, por ejemplo un punto de interés
    async function saltar(id, mirarA = null) {
        if (paso || !actual) return;
        if (id === actual.id) {
            if (mirarA !== null) vista.yaw = (mirarA + actual.off) * RAD;
            return;
        }
        const B = paradas.get(id);
        if (!B) return;
        actual.cancelarPendientes();
        try {
            await conIndicador(B.cargar(puntos, pois));
        } catch {
            B.liberar();
            avisar('No se pudo cargar ese punto. Intenta de nuevo en un momento.');
            return;
        }
        if (paso) return;
        sentido = 1;
        B.pos.copy(actual.pos);
        B.off = vista.yaw / RAD - (mirarA !== null ? mirarA : B.rumbo);
        B.ubicar();
        paso = { A: actual, B, dir: 0, salto: true, t0: performance.now(), yawIni: vista.yaw, yawFin: vista.yaw };
        actual.ocultarHtml();
        for (const m of [...(actual.dianas || []), ...(B.dianas || [])]) m.visible = false;
        ocultarRumbo();
    }

    // ----- entrada: arrastrar, rueda, pellizco, teclado y toques -----
    const punteros = new Map();
    let arrastre = null, pellizco = null;
    const lienzo3d = renderer.domElement;
    lienzo3d.addEventListener('pointerdown', (e) => {
        punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
        lienzo3d.setPointerCapture(e.pointerId);
        giroVista = null;   // arrastrar corta el giro hacia el camino
        if (punteros.size === 1) arrastre = { x: e.clientX, y: e.clientY, yaw: vista.yaw, pitch: vista.pitch, mov: 0 };
        if (punteros.size === 2) {
            const [a, b] = [...punteros.values()];
            pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: vista.fov };
        }
    });
    // con el mouse encima, la flecha se resalta y el cursor cambia (como en Street View)
    let resaltada = null;
    const rayoMouse = new THREE.Raycaster();
    lienzo3d.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' || punteros.size || !actual || paso) return;
        const r = lienzo3d.getBoundingClientRect();
        rayoMouse.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camara);
        let hit = rayoMouse.intersectObjects((actual.dianas || []).filter((m) => m.visible), true)[0]?.object || null;
        while (hit && hit.userData.ir === undefined) hit = hit.parent;
        if (hit === resaltada) return;
        resaltada = hit;
        lienzo3d.style.cursor = hit ? 'pointer' : '';
    });
    lienzo3d.addEventListener('pointermove', (e) => {
        if (!punteros.has(e.pointerId)) return;
        punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pellizco && punteros.size === 2) {
            const [a, b] = [...punteros.values()];
            vista.fov = Math.min(90, Math.max(30, pellizco.fov * pellizco.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))));
            return;
        }
        if (!arrastre) return;
        const k = (vista.fov * RAD) / lienzo3d.clientHeight;
        const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
        arrastre.mov = Math.max(arrastre.mov, Math.hypot(dx, dy));
        if (giroActivo) { giroOff = giroOff - (e.movementX || 0) * k; return; }
        vista.yaw = arrastre.yaw - dx * k;
        vista.pitch = Math.max(-1.4, Math.min(1.4, arrastre.pitch + dy * k));
    });
    const soltar = (e) => {
        punteros.delete(e.pointerId);
        if (punteros.size < 2) pellizco = null;
        if (arrastre && punteros.size === 0) {
            if (arrastre.mov < 6) tocar(e.clientX, e.clientY);
            arrastre = null;
        }
    };
    lienzo3d.addEventListener('pointerup', soltar);
    lienzo3d.addEventListener('pointercancel', soltar);
    lienzo3d.addEventListener('wheel', (e) => { e.preventDefault(); vista.fov = Math.min(90, Math.max(30, vista.fov + e.deltaY * 0.03)); }, { passive: false });

    const rayo = new THREE.Raycaster();
    function tocar(x, y) {
        if (!actual || paso) return;
        const r = lienzo3d.getBoundingClientRect();
        rayo.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camara);
        const objetos = [...actual.dianas.filter((m) => m.visible), ...actual.aves.map((a) => a.raiz)];
        const hit = rayo.intersectObjects(objetos, true)[0];
        if (!hit) return;
        let o = hit.object;
        while (o && o.userData.ir === undefined && !o.userData.poi) o = o.parent;
        if (o?.userData.ir) mover(o.userData.ir);
        else if (o?.userData.poi) abrirFicha(o.userData.poi);
    }

    for (const [b, dir] of [[bAvanzar, 1], [bVolver, -1]]) {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); sostenido = dir; sonido.despertar(); mover(dir); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => b.addEventListener(t, () => { if (sostenido === dir) sostenido = 0; }));
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mover(dir); } });
    }
    window.addEventListener('keydown', (e) => {
        if (document.getElementById('sendero-vivo-poi-overlay')) return;
        const dir = (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') ? 1 : (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') ? -1 : 0;
        if (dir) { e.preventDefault(); sostenido = dir; sonido.despertar(); mover(dir); return; }
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') vista.yaw -= 8 * RAD;
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') vista.yaw += 8 * RAD;
    });
    window.addEventListener('keyup', () => { sostenido = 0; });

    // ----- primera parada -----
    // ?parada=p120 abre ahí; ?ficha=poi-colibri-chillon abre en la parada de ese punto, mirándolo, con su
    // ficha abierta (para entrar desde la ficha de la versión 1)
    const pedida = PARAM.get('ficha') && puntos.find((u) => u.poiId === PARAM.get('ficha'));
    const primera = paradas.get(PARAM.get('parada')) || (pedida && paradas.get(pedida.nodo)) || paradas.get(lista[0].id);
    await primera.cargar(puntos, pois);
    primera.ubicar();
    vista.yaw = (pedida && pedida.nodo === primera.id ? pedida.rumbo : primera.rumbo) * RAD;
    // listo: la primera panorámica ya está cargada; va antes del primer «parada»
    const poisDelRecorrido = [...new Set(puntos.slice().sort((a, b) => paradas.get(a.nodo).i - paradas.get(b.nodo).i).map((u) => u.poiId))];
    enviar('listo', {
        total: paradas.size,
        hitos: hitos.map((h) => ({ id: h.parada, nombre: h.nombre, parada: h.i + 1 })),
        pois: poisDelRecorrido,
    });
    alLlegar(primera);
    if (pedida && pois.has(pedida.poiId)) setTimeout(() => abrirFicha(pois.get(pedida.poiId)), 600);

    // ----- cuadro a cuadro -----
    const reloj = new THREE.Timer();   // THREE.Clock quedó obsoleto en three 0.187: Timer recibe el tiempo del cuadro
    const fpsEl = document.getElementById('fps');
    if (PARAM.has('fps')) fpsEl.style.display = 'block';
    let cuadros = 0, tFps = performance.now(), peor = 0, tAnt = performance.now();
    // memoria de texturas (para medir): base de 2048 x 1024 y mosaicos de 1280 x 1280 en RGBA con mipmaps
    const memoria = () => {
        const mb = (w, h) => (w * h * 4 * 4 / 3) / 1048576;
        let gpu = 0, base = 0, n0 = 0, n1 = 0;
        const cargadas = [];
        for (const q of paradas.values()) {
            if (!q.listo) continue;
            cargadas.push(q.id);
            base += q.originales.length;
            n0 += q.n0.length;
            n1 += q.mosaicos.filter((m) => m.t1).length;
        }
        gpu = base * (BAJO ? mb(1024, 512) : mb(2048, 1024)) + (n0 + n1) * mb(1280, 1280);
        return { actual: actual?.id, cargadas, base, n0, n1, gpuMB: Math.round(gpu) };
    };
    window.senderoV2 = { paradas, get actual() { return actual; }, mover, saltar, vista, renderer, camara, THREE, bajo: BAJO, medidas: [], n1: () => actual?.n1Cuenta, memoria, registroGL,
        abrir: (id) => abrirFicha(pois.get(id)), cerrar: () => app.fire('poi:request-close') };

    // ?diag=1: recuadro de diagnóstico para que Juan mande una captura desde su teléfono o su pantalla (01/12,
    // «se ve como en resolución 720p», «en una pantalla 4k se ve como lavada»). Sin diag no existe.
    if (PARAM.get('diag') === '1') {
        const diag = document.createElement('pre');
        diag.className = 'v2-diag';
        document.body.appendChild(diag);
        const NIVEL_PX = { n1: 10240, n0: 5120, base: BAJO ? 1024 : 2048 };
        const centro = new THREE.Vector3();
        const pintar = () => {
            if (!actual?.mosaicos.length) return;
            // mosaico del centro de la vista, en coordenadas de la foto
            camara.getWorldDirection(centro);
            centro.applyQuaternion(actual.grupo.quaternion.clone().invert());
            const lon = Math.atan2(centro.x, -centro.z), lat = Math.asin(Math.max(-1, Math.min(1, centro.y)));
            const c = Math.min(COLS - 1, Math.floor((lon + Math.PI) / (2 * Math.PI) * COLS));
            const r = Math.min(FILAS - 1, Math.floor((Math.PI / 2 - lat) / Math.PI * FILAS));
            const m = actual.mosaico(c, r);
            const nivel = m.t1 ? 'n1' : m.t0n ? 'n0' : 'base';
            const lienzoGL = renderer.domElement;
            const hfov = 2 * Math.atan(Math.tan(camara.fov * RAD / 2) * camara.aspect) / RAD;
            const mem = memoria();
            diag.textContent = [
                `perfil ${BAJO ? 'bajo' : MOVIL ? 'celular' : 'computador'}${NIVEL_PEDIDO ? ` (forzado ${NIVEL_PEDIDO})` : ''}${EMBEBIDO ? ' · en la carcasa' : ''}`,
                `densidad pantalla ${devicePixelRatio} · lienzo ${renderer.getPixelRatio()}`,
                `lienzo ${lienzoGL.width} x ${lienzoGL.height} · css ${innerWidth} x ${innerHeight}`,
                `centro: mosaico ${c},${r} en ${nivel} (${NIVEL_PX[nivel]})`,
                `px por grado: foto ${(NIVEL_PX[nivel] / 360).toFixed(1)} · pantalla ${(lienzoGL.width / hfov).toFixed(1)} (campo ${hfov.toFixed(0)}°)`,
                `deviceMemory ${navigator.deviceMemory ?? 'no lo da'} · núcleos ${navigator.hardwareConcurrency ?? 'no lo da'}`,
                `texturas ${mem.gpuMB} MB · n0 ${mem.n0} · n1 ${mem.n1} · color ${GRADO ? 'ajustado' : 'sin ajuste'}`,
                `parada ${actual.id}`,
            ].join('\n');
        };
        setInterval(pintar, 500);
    }

    // Las flechas nunca quedan debajo de la interfaz (Juan, 01/12: en el iPhone caían bajo la barra y se
    // escondían, y no se veía ninguna). Si al mirar la flecha cae sobre la franja de abajo (barras de este visor
    // y lo que pida margenAbajo) o sobre la de arriba, sube o baja en la pantalla hasta quedar justo fuera de
    // ella, a la misma distancia de la cámara: queda flotando más alto y su sombra sigue en el piso.
    const elHitos = document.getElementById('hitos'), elBarra = document.querySelector('.v2-barra');
    const elAviso = document.getElementById('aviso'), elCabecera = document.querySelector('.v2-cabecera');
    const franjaAbajo = () => Math.min(elHitos.getBoundingClientRect().top, elBarra.getBoundingClientRect().top) - 10;
    // arriba: la cabecera propia, o dentro de la carcasa el 30 % de arriba (su línea de arriba), y el aviso, que
    // desde el 01/12 va arriba y no en la zona de las flechas
    const franjaArriba = () => {
        let y = EMBEBIDO ? innerHeight * 0.3 : Math.max(innerHeight * 0.22, elCabecera.getBoundingClientRect().bottom + 10);
        if (elAviso.textContent) y = Math.max(y, elAviso.getBoundingClientRect().bottom + 10);
        return y;
    };
    // Indicador en el borde: si la flecha de avanzar queda fuera de la pantalla (se mira a un lado o atrás),
    // señala hacia dónde sigue el camino; tocarlo gira la vista hacia allá.
    const indicadorRumbo = document.createElement('button');
    indicadorRumbo.type = 'button';
    indicadorRumbo.className = 'v2-rumbo';
    indicadorRumbo.hidden = true;
    indicadorRumbo.setAttribute('aria-label', 'Girar hacia donde sigue el camino');
    const iconoRumbo = document.createElement('i');
    iconoRumbo.setAttribute('aria-hidden', 'true');
    const textoRumbo = document.createElement('span');
    textoRumbo.textContent = 'Camino';
    indicadorRumbo.append(iconoRumbo, textoRumbo);
    document.body.appendChild(indicadorRumbo);
    indicadorRumbo.addEventListener('click', () => {
        if (!actual) return;
        sonido.despertar();
        const fin = (actual.off + actual.rumbo) * RAD;
        if (giroActivo) { giroOff += difAng(fin, vista.yaw); return; }
        giroVista = { ini: vista.yaw, fin: vista.yaw + difAng(fin, vista.yaw), pIni: vista.pitch,
            pFin: Math.min(0.1, Math.max(-0.3, vista.pitch)), t0: performance.now() };
    });
    let ladoRumbo = 0;
    const ubicarFlechas = (p, ahora) => {
        const dianas = p.dianas || [];
        camara.updateMatrixWorld();
        const H = innerHeight;
        const abajo = franjaAbajo(), arriba = Math.min(franjaArriba(), abajo - 40);
        const aparece = suave(entre(0, 380, ahora - ultimaLlegada));
        const s = ahora / 1000;
        const vaiven = MENOS_MOVIMIENTO ? 0 : 0.035 * Math.sin(s * 2.1);
        FLECHA.sombraMat.opacity = 0.55 * aparece;
        for (const k of [0, 1]) {
            const pulso = MENOS_MOVIMIENTO ? 1 : 0.5 + 0.5 * Math.sin(s * 3.4 - k * 1.2);
            const m = FLECHA.mats[k];
            m.cara.opacity = m.canto.opacity = m.borde.opacity = aparece * (0.8 + 0.2 * pulso);
            for (const d of dianas) d.userData.chevrones[k]?.scale.setScalar(1 + 0.07 * pulso);
        }
        let avance = null;
        for (const d of dianas) {
            d.visible = true;
            const f = d.userData.flota;
            f.position.set(0, FLECHA_ALTO + vaiven, 0);
            const escala = (d.userData.ir < 0 ? 0.8 : 1) * (d === resaltada ? 1.12 : 1);
            f.scale.setScalar(escala);
            d.updateMatrixWorld(true);
            tmp.setFromMatrixPosition(f.matrixWorld);
            tmp2.copy(tmp).applyMatrix4(camara.matrixWorldInverse);
            const delante = tmp2.z < -0.3, camX = tmp2.x;
            let enPantalla = false, y = H * 0.6;
            if (delante) {
                tmp.project(camara);
                enPantalla = Math.abs(tmp.x) < 0.9;
                y = (1 - tmp.y) / 2 * H;
                // cuánto sube y baja la flecha en pantalla desde su centro: la punta del chevrón de adelante y
                // la cola del de atrás, con el contorno
                const pantallaY = (v) => (1 - v.applyMatrix4(f.matrixWorld).project(camara).y) / 2 * H;
                const ya = pantallaY(tmp2.set(0, 0.07, -0.29)), yb = pantallaY(tmp2.set(0, 0, d.userData.ir > 0 ? 0.47 : 0.1));
                const sube = Math.max(0, y - Math.min(ya, yb)) + 4, baja = Math.max(0, Math.max(ya, yb) - y) + 4;
                const lo = arriba + sube, hi = Math.max(lo, abajo - baja);
                const yObj = Math.min(hi, Math.max(lo, y));
                if (Math.abs(yObj - y) > 0.5) {
                    tmp.y = 1 - 2 * yObj / H;
                    tmp.unproject(camara);
                    f.position.copy(d.worldToLocal(tmp));
                    y = yObj;
                }
            }
            if (d.userData.ir > 0) avance = { enPantalla, delante, x: camX, y: Math.min(abajo - 30, Math.max(arriba + 30, y)) };
        }
        // indicador del borde
        const mostrar = Boolean(avance && !avance.enPantalla && aparece >= 1);
        if (mostrar) {
            const lado = avance.x >= 0 ? 1 : -1;
            if (lado !== ladoRumbo) {
                ladoRumbo = lado;
                indicadorRumbo.classList.toggle('derecha', lado > 0);
                iconoRumbo.className = `fa-solid ${lado > 0 ? 'fa-chevron-right' : 'fa-chevron-left'}`;
            }
            indicadorRumbo.style.top = `${Math.round(avance.y)}px`;
        }
        if (indicadorRumbo.hidden === mostrar) indicadorRumbo.hidden = !mostrar;
    };
    const ocultarRumbo = () => { indicadorRumbo.hidden = true; };
    const proyectar = (p) => {
        for (const m of p.marcas) {
            tmp.copy(m.punto).applyMatrix4(p.grupo.matrixWorld).project(camara);
            const visible = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
            m.el.hidden = !visible;
            m.etiqueta.hidden = true;
            if (visible) {
                m.el.style.left = `${(tmp.x + 1) / 2 * innerWidth}px`;
                m.el.style.top = `${(1 - tmp.y) / 2 * innerHeight}px`;
            }
        }
        for (const a of p.aves) {
            tmp.copy(a.raiz.position).applyMatrix4(p.grupo.matrixWorld).project(camara);
            const visible = tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1;
            a.etiqueta.hidden = !visible;
            if (visible) {
                a.etiqueta.style.left = `${(tmp.x + 1) / 2 * innerWidth}px`;
                a.etiqueta.style.top = `${(1 - tmp.y) / 2 * innerHeight}px`;
            }
        }
    };

    bucleActivo = true;
    renderer.setAnimationLoop((ahora) => {
        reloj.update(ahora);
        const dt = Math.min(0.05, reloj.getDelta());
        if ((fichaAbierta || oculto) && !paso) { tAnt = ahora; return; }   // la ficha tapa la vista o está oculto: no se dibuja
        if (renderer.getPixelRatio() !== densidad()) ajustar();   // por si el navegador no avisó del cambio de densidad
        // una textura por cuadro a la tarjeta grafica (dos si no se esta caminando)
        for (let k = 0; k < (paso ? 1 : 2) && colaSubida.length; k++) {
            const { t, listo } = colaSubida.shift();
            subir(t);
            listo(t);
        }
        // aves
        for (const p of [actual, paso?.B].filter(Boolean)) for (const a of p.aves) {
            a.mezclador?.update(dt);
            if (a.vuela) {
                a.fase += dt;
                a.raiz.position.set(a.base.x + Math.cos(a.fase * 1.3) * 0.35, a.base.y + Math.sin(a.fase * 2.1) * 0.12, a.base.z + Math.sin(a.fase * 1.3) * 0.35);
            }
        }
        // polen alrededor de la cámara
        const P = polenGeo.attributes.position.array;
        for (let i = 0; i < NPOLEN; i++) {
            for (let k = 0; k < 3; k++) P[i * 3 + k] += polenVel[i][k] * dt;
            if (P[i * 3 + 1] < -1.8) P[i * 3 + 1] = 2.5;
            for (const k of [0, 2]) if (Math.abs(P[i * 3 + k]) > 6) P[i * 3 + k] *= -0.95;
        }
        polenGeo.attributes.position.needsUpdate = true;

        if (paso?.salto) {
            const t = Math.min(1, (ahora - paso.t0) / T_SALTO);
            orientarCamara(paso.A.pos, ahora);
            polen.position.copy(camara.position);
            renderer.setRenderTarget(rtA);
            renderer.render(paso.A.escena, camara);
            renderer.setRenderTarget(rtB);
            renderer.render(paso.B.escena, camara);
            renderer.setRenderTarget(null);
            mezcla.material.uniforms.t.value = suave(entre(0.1, 0.9, t));
            renderer.render(escenaMezcla, camOrto);
            if (t >= 1) terminarPaso();
        } else if (paso) {
            const t = Math.min(1, (ahora - paso.t0) / T_PASO);
            const e = suave(t);
            // cada foto se dibuja desde una camara que no se aleja mas de MAX_DESPLAZ de su centro: mas lejos,
            // lo muy cercano (un tronco a un metro) se estira sobre media pantalla. La mezcla cubre el salto.
            const u = paso.B.pos.clone().sub(paso.A.pos).normalize();
            const recorrido = e * PASO;
            const bob = -0.035 * (1 - Math.cos(4 * Math.PI * t)) / 2;          // dos pasos
            const centroA = paso.A.pos.clone().addScaledVector(u, Math.min(recorrido, MAX_DESPLAZ));
            const centroB = paso.B.pos.clone().addScaledVector(u, -Math.min(PASO - recorrido, MAX_DESPLAZ));
            centroA.y += bob;
            centroB.y += bob;
            vista.yaw = paso.yawIni + difAng(paso.yawFin, paso.yawIni) * suave(entre(0, 0.45, t));
            const cierre = 9 * Math.sin(Math.PI * t);
            orientarCamara(centroA, ahora, cierre);
            polen.position.copy(camara.position);
            renderer.setRenderTarget(rtA);
            renderer.render(paso.A.escena, camara);
            orientarCamara(centroB, ahora, cierre);
            renderer.setRenderTarget(rtB);
            renderer.render(paso.B.escena, camara);
            renderer.setRenderTarget(null);
            mezcla.material.uniforms.t.value = suave(entre(0.3, 0.7, t));
            renderer.render(escenaMezcla, camOrto);
            if (t >= 1) terminarPaso();
        } else if (actual) {
            if (giroVista) {
                const t = suave(entre(0, 650, ahora - giroVista.t0));
                vista.yaw = giroVista.ini + (giroVista.fin - giroVista.ini) * t;
                vista.pitch = giroVista.pIni + (giroVista.pFin - giroVista.pIni) * t;
                if (t >= 1) giroVista = null;
            }
            orientarCamara(actual.pos, ahora);
            polen.position.copy(camara.position);
            ubicarFlechas(actual, ahora);
            renderer.setRenderTarget(null);
            renderer.render(actual.escena, camara);
            proyectar(actual);
            actualizarDetalle(actual, ahora);
        }
        sonido.mirarHacia(vista.yaw);
        renderer.autoClear = false;
        renderer.render(aire, camara);
        renderer.autoClear = true;
        // medición de rendimiento
        const ms = ahora - tAnt;
        tAnt = ahora;
        peor = Math.max(peor, ms);
        cuadros++;
        if (ahora - tFps > 1000) {
            const fps = cuadros * 1000 / (ahora - tFps);
            window.senderoV2.medidas.push({ fps: Math.round(fps), peorMs: Math.round(peor), paso: Boolean(paso) });
            fpsEl.textContent = `${fps.toFixed(0)} fps · peor ${peor.toFixed(0)} ms`;
            cuadros = 0;
            tFps = ahora;
            peor = 0;
        }
    });
    document.body.classList.add('listo');
}

iniciar().catch((e) => {
    console.error(e);
    document.getElementById('aviso').textContent = 'No se pudo abrir el recorrido. Recarga la página.';
});
