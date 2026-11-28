// Tramo de prueba de la versión 2 (p004 a p013): fotos 360 con profundidad, paso como en Google Maps,
// aves en 3D, polen, pasos, balanceo de caminata, respiración y giroscopio.
//
// Pedidos de Juan del 27/11: «se ven súper mala calidad», «hazlo tal cual Maps, que uno siente que
// avanza» y «se siente plana, no tan inmersiva como el Gaussian».
//
// Cada parada es una malla desplazada por su profundidad (scripts/v2-panoramas/profundidad.py) y
// texturizada con los mosaicos a resolución nativa (mosaicos.py): primero la base de 2048, luego el
// nivel de 5120 en el celular o el de 10240 en el computador. Al avanzar, la cámara se desplaza de
// verdad hacia la parada siguiente (unos 5 m, lo que se camina entre dos fotos) mientras las dos
// escenas se funden; al llegar, se está en el centro exacto de la nueva foto. El ojo va 8 cm por
// delante del eje de giro, como en una cabeza, así que al mirar alrededor hay paralaje.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PoiCardView } from '../../src/views/PoiCardView.js';
import { Sonido } from '../audio.js';

const PILOTO = ['p004', 'p005', 'p006', 'p007', 'p008', 'p009', 'p010', 'p011', 'p012', 'p013'];
const TABLAS = new Set(['p012', 'p013']);         // puente y escalera de madera
const RAD = Math.PI / 180;
const MOVIL = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
const TACTIL = matchMedia('(pointer: coarse)').matches;
const PARAM = new URLSearchParams(location.search);
const PASO = 5.0;            // m entre paradas
const ALTURA = 1.9;          // m de la cámara sobre el piso
const OJO = 0.08;            // m del ojo por delante del eje de giro
const MAX_DESPLAZ = 1.4;     // m que la camara se aleja como maximo del centro de una foto
const ZMIN = 0.8, ZMAX = 60;
const T_PASO = 720 * (PARAM.has('lento') ? 8 : 1);   // ms de un paso (?lento=1 para revisarlo)
const FOV = MOVIL ? 75 : 65;
const NIVEL = MOVIL ? { n: 0, cols: 4, rows: 2, seg: 48 } : { n: 1, cols: 8, rows: 4, seg: 28 };
const RUTAS = ['modelUrl', 'previewUrl', 'birdCallUrl', 'narrationUrl', 'transcriptUrl'];
const desdeRaiz = (u) => (u && !/^(https?:|\/|\.\.\/)/.test(u) ? `../../${u}` : u);
const difAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const suave = (t) => t * t * (3 - 2 * t);
const entre = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const dirLocal = (lon, lat) => new THREE.Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), -Math.cos(lat) * Math.cos(lon));

// ---------------------------------------------------------------- render
const contenedor = document.getElementById('escena');
const renderer = new THREE.WebGLRenderer({ antialias: !MOVIL, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOVIL ? 2 : 1.5));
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
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    rtA.setSize(w * pr, h * pr);
    rtB.setSize(w * pr, h * pr);
}
window.addEventListener('resize', ajustar);

// ---------------------------------------------------------------- polen
const aire = new THREE.Scene();
const NPOLEN = MOVIL ? 70 : 160;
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

// ---------------------------------------------------------------- texturas y profundidad
const cargadorTex = new THREE.TextureLoader();
// Las imagenes se decodifican fuera del hilo principal (ImageBitmap) y se suben a la tarjeta grafica de a
// una por cuadro: decodificar y subir 33 mosaicos de golpe al precargar la parada siguiente daba tirones
// de 117 a 134 ms.
const cargadorMapa = new THREE.ImageBitmapLoader();
cargadorMapa.setOptions({ imageOrientation: 'flipY' });
const colaSubida = [];
let bucleActivo = false;   // antes de que arranque el bucle de dibujo, las texturas se suben de inmediato
function textura(url) {
    return cargadorMapa.loadAsync(url).then((bmp) => {
        const t = new THREE.Texture(bmp);
        t.flipY = false;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = ANISO;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        if (!bucleActivo) { renderer.initTexture(t); return t; }
        return new Promise((listo) => colaSubida.push({ t, listo }));
    });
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
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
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

function geometriaMosaico(prof, c, r) {
    const { cols, rows, seg } = NIVEL;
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
    }

    cargar(puntos, pois) {
        if (this.listo) return this.listo;
        this.listo = (async () => {
            const dir = `panoramas/${this.id}/`;
            const [prof, base] = await Promise.all([leerProfundidad(dir + 'prof.png'), textura(dir + 'base.jpg')]);
            this.prof = prof;
            const { cols, rows, n } = NIVEL;
            const pendientes = [];
            for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
                const t = base.clone();
                t.repeat.set(1 / cols, 1 / rows);
                t.offset.set(c / cols, 1 - (r + 1) / rows);
                t.needsUpdate = true;
                const mat = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
                this.grupo.add(new THREE.Mesh(geometriaMosaico(prof, c, r), mat));
                pendientes.push(textura(`${dir}n${n}_${c}_${r}.jpg`).then((tt) => {
                    mat.map = tt;
                    mat.needsUpdate = true;
                    t.dispose();
                }).catch(() => {}));
            }
            this.mosaicos = Promise.all(pendientes);
            this.flechas();
            await this.poblar(puntos, pois);
        })();
        return this.listo;
    }

    flechas() {
        const tex = cargadorTex.load('flecha.svg');
        tex.colorSpace = THREE.SRGBColorSpace;
        this.dianas = [];
        for (const dir of [1, -1]) {
            if ((dir > 0 && !this.siguiente) || (dir < 0 && !this.anterior)) continue;
            const yaw = (this.rumbo + (dir > 0 ? 0 : 180)) * RAD;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75),
                new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 }));
            m.position.set(Math.sin(yaw) * 2.4, -ALTURA + 0.03, -Math.cos(yaw) * 2.4);
            m.rotation.set(-Math.PI / 2, 0, -yaw, 'YXZ');
            m.rotation.order = 'YXZ';
            m.rotation.y = -yaw;
            m.rotation.x = -Math.PI / 2;
            m.userData.ir = dir;
            m.renderOrder = 3;
            this.grupo.add(m);
            this.dianas.push(m);
        }
    }

    async poblar(puntos, pois) {
        for (const u of puntos.filter((x) => x.nodo === this.id)) {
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
            if (poi.type === 'fauna' && poi.modelUrl) {
                try {
                    const gltf = await modelo(poi.modelUrl);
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
                    ave.scale.setScalar(lado > 0.01 && lado < 100 ? 0.32 / lado : 1);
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
        this.grupo.traverse((o) => {
            if (o.isMesh && !o.userData.compartido) {
                o.geometry?.dispose();
                if (o.material?.map) o.material.map.dispose();
                o.material?.dispose();
            }
        });
        this.listo = null;
        this.grupo.clear();
        this.aves = [];
        this.marcas = [];
    }
}

// ---------------------------------------------------------------- estado de la vista
const vista = { yaw: 0, pitch: -0.05, fov: FOV };
let giroActivo = false, giroQ = null, giroOff = 0;
const tmp = new THREE.Vector3();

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
function abrirFicha(poi) { sonido?.despertar(); app.fire('poi:open', poi); }

async function json(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
}

async function iniciar() {
    ajustar();
    if (TACTIL) document.body.classList.add('tactil');
    const [recorrido, catalogo, paisaje] = await Promise.all([
        json('../datos/recorrido.json'), json('../../config/pois.json'), json('../../config/soundscape.json'),
    ]);
    const pois = new Map(catalogo.pois.map((p) => {
        const q = { ...p };
        RUTAS.forEach((k) => { q[k] = desdeRaiz(q[k]); });
        return [p.id, q];
    }));
    const lista = recorrido.paradas.filter((p) => PILOTO.includes(p.id));
    const paradas = new Map(lista.map((p, i, a) => [p.id, new Parada({ ...p, i, anterior: a[i - 1]?.id || null, siguiente: a[i + 1]?.id || null })]));
    const puntos = recorrido.puntos.filter((u) => paradas.has(u.nodo) && pois.has(u.poiId));
    sonido = new Sonido(
        paisaje.sources.map((s) => ({ poiId: s.poiId, url: desdeRaiz(s.url), intervalSeconds: s.intervalSeconds })),
        desdeRaiz(paisaje.ambienceUrl),
    );
    window.senderoV2Sonido = sonido;
    new PoiCardView(app, sonido);
    app.on('poi:request-close', () => app.fire('poi:close'));
    app.on('poi:open', () => sonido.fichaAbierta(true));
    app.on('poi:close', () => sonido.fichaAbierta(false));

    // ----- interfaz -----
    const bVolver = document.getElementById('volver');
    const bAvanzar = document.getElementById('avanzar');
    const cuenta = document.getElementById('cuenta');
    const bSonido = document.getElementById('sonido');
    const bGiro = document.getElementById('giro');
    const pintarSonido = (mudo) => {
        bSonido.setAttribute('aria-pressed', String(!mudo));
        bSonido.setAttribute('aria-label', mudo ? 'Activar sonido' : 'Silenciar');
        bSonido.innerHTML = `<i class="fa-solid ${mudo ? 'fa-volume-xmark' : 'fa-volume-high'}" aria-hidden="true"></i>`;
    };
    pintarSonido(sonido.mudo);
    bSonido.addEventListener('click', () => { sonido.despertar(); pintarSonido(sonido.alternarMudo()); });
    window.addEventListener('pointerdown', () => sonido.despertar(), { once: true });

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
        cuenta.textContent = `Parada ${p.i + 1} de ${paradas.size}`;
        bVolver.disabled = !p.anterior;
        bAvanzar.disabled = !p.siguiente;
        const aqui = puntos.filter((u) => u.nodo === p.id);
        document.getElementById('aviso').textContent = aqui.length ? `Para ver aquí: ${aqui.map((u) => pois.get(u.poiId).commonName).join(', ')}.` : '';
        cercanas();
        // precarga de la siguiente y la anterior; se libera lo que quedó lejos
        for (const q of paradas.values()) {
            if (Math.abs(q.i - p.i) <= 1) q.cargar(puntos, pois);
            else if (q.listo) q.liberar();
        }
    }

    // ----- el paso -----
    let paso = null;       // { A, B, t0, yawIni, yawFin }
    let sostenido = 0;
    async function mover(dir) {
        if (paso || !actual) return;
        const destino = dir > 0 ? actual.siguiente : actual.anterior;
        if (!destino) return;
        const A = actual, B = paradas.get(destino);
        await B.cargar(puntos, pois);
        if (paso) return;
        const yawIda = (A.off + A.rumbo + (dir > 0 ? 0 : 180)) * RAD;
        B.off = A.off + A.rumbo - B.rumbo;
        B.pos.copy(A.pos).add(new THREE.Vector3(Math.sin(yawIda) * PASO, 0, -Math.cos(yawIda) * PASO));
        B.ubicar();
        const giro = Math.abs(difAng(vista.yaw, yawIda)) > 50 * RAD;
        paso = { A, B, dir, t0: performance.now(), yawIni: vista.yaw, yawFin: giro ? yawIda : vista.yaw };
        A.ocultarHtml();
        sonido.efecto(TABLAS.has(B.id) || TABLAS.has(A.id) ? 'sonidos/pasos-tablas.mp3'
            : (B.i % 2 ? 'sonidos/pasos-tierra-1.mp3' : 'sonidos/pasos-tierra-2.mp3'), 0.9);
    }
    function terminarPaso() {
        const { B, dir } = paso;
        paso = null;
        alLlegar(B);
        if (sostenido === dir) mover(dir);
    }

    // ----- entrada: arrastrar, rueda, pellizco, teclado y toques -----
    const punteros = new Map();
    let arrastre = null, pellizco = null;
    const lienzo3d = renderer.domElement;
    lienzo3d.addEventListener('pointerdown', (e) => {
        punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
        lienzo3d.setPointerCapture(e.pointerId);
        if (punteros.size === 1) arrastre = { x: e.clientX, y: e.clientY, yaw: vista.yaw, pitch: vista.pitch, mov: 0 };
        if (punteros.size === 2) {
            const [a, b] = [...punteros.values()];
            pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: vista.fov };
        }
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
        const objetos = [...actual.dianas, ...actual.aves.map((a) => a.raiz)];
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
    const primera = paradas.get(PILOTO[0]);
    await primera.cargar(puntos, pois);
    primera.ubicar();
    vista.yaw = primera.rumbo * RAD;
    alLlegar(primera);

    // ----- cuadro a cuadro -----
    const reloj = new THREE.Clock();
    const fpsEl = document.getElementById('fps');
    if (PARAM.has('fps')) fpsEl.style.display = 'block';
    let cuadros = 0, tFps = performance.now(), peor = 0, tAnt = performance.now();
    window.senderoV2 = { paradas, get actual() { return actual; }, mover, vista, renderer, medidas: [] };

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
        const dt = Math.min(0.05, reloj.getDelta());
        // una textura por cuadro a la tarjeta grafica (dos si no se esta caminando)
        for (let k = 0; k < (paso ? 1 : 2) && colaSubida.length; k++) {
            const { t, listo } = colaSubida.shift();
            renderer.initTexture(t);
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

        if (paso) {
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
            orientarCamara(actual.pos, ahora);
            polen.position.copy(camara.position);
            renderer.setRenderTarget(null);
            renderer.render(actual.escena, camara);
            proyectar(actual);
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
