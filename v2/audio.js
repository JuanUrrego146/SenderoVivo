// Sonido de la versión 2: el canto y la narración de la ficha, los cantos de las aves cerca de la parada,
// el ambiente del sendero, el viento de la Cumbre y los pasos. Los cantos y el ambiente son los mismos
// archivos de la versión 1 (config/pois.json y config/soundscape.json): grabaciones, nada sintetizado.
//
// Ofrece lo que la ficha compartida (src/views/PoiCardView.js) le pide al controlador de audio:
// playClip, isClipPlaying, stopClip y stopOwner.
//
// Reglas (revisadas el 28/11 con eventos de audio, ver v2/LEEME.md):
// - Cantos cerca de la parada: cada ave suena a ratos (intervalSeconds de su fuente) cuando la parada actual
//   está a dos paradas o menos de la suya, más fuerte cuanto más cerca y del lado en que está respecto a
//   hacia dónde se mira. Suena una sola a la vez: si otra está cantando, espera unos segundos; y ninguna
//   pasa de 14 s, con un desvanecimiento al final.
// - Con la ficha abierta, el ambiente, el viento y el canto que esté sonando bajan, y no empieza ningún
//   canto nuevo de los alrededores, para no encimarse con el canto o la narración de la ficha.
// - Los pasos son un canal: un paso nuevo apaga el anterior con un desvanecimiento corto (cada archivo trae
//   dos pasos, 1,4 a 1,9 s, y un paso del recorrido dura 0,72 s).
// - El botón de silencio pone todo en cero y pausa el ambiente; al salir de la página o pasar a otra app
//   se suspende todo, y al cerrarla se apaga y se libera.
// - Cada sonido suelto se desconecta al terminar, para que no se acumulen nodos en un recorrido largo.
//
// ?silencio=1 en la dirección deja todo mudo desde que carga (para probar sin molestar a nadie).

const CLAVE_MUDO = 'sendero.v2.mudo';
const VOLUMEN_AMBIENTE = 0.25;
const VIENTO_PERIODO = 18;           // s del bucle de viento (sonidos/viento-cumbre.mp3 lo trae tres veces)
const GANANCIA_FICHA = 0.25;         // el fondo con la ficha abierta (contrato con la carcasa, §2.2)
const CANTO_MAX = 14;                // s que dura como máximo un canto de los alrededores

export class Sonido {
    constructor(fuentes, ambienteUrl, { embebido = false } = {}) {
        this.fuentes = fuentes;            // [{poiId, url, intervalSeconds}]
        this.ambienteUrl = ambienteUrl;
        this.embebido = embebido;          // dentro de la carcasa: el silencio lo manda ella y no se guarda aquí
        this.forzadoMudo = new URLSearchParams(location.search).has('silencio');
        this.mudo = this.forzadoMudo || (!embebido && localStorage.getItem(CLAVE_MUDO) === '1');
        this.oculto = false;
        this.ctx = null;
        this.clips = new Map();            // clave -> {audio, owner, nodos}
        this.cercanas = [];                // [{poiId, rumbo, distancia, fuente}]
        this.mirada = 0;                   // rumbo de la vista, en radianes
        this.temporizadores = new Map();
        this.ficha = false;
        this.cantoEspacial = null;         // {audio, poiId, nodos}: el único canto de los alrededores sonando
        this.buffers = new Map();          // url -> Promise<AudioBuffer> (pasos)
        this.canales = new Map();          // canal -> {fuente, ganancia}
        this.registro = [];                // eventos de audio para medir: {t, tipo, url, evento}
        this.apagado = false;
        document.addEventListener('visibilitychange', () => this._visibilidad());
        window.addEventListener('pagehide', () => this.apagar());
        // si Safari devuelve la página desde su caché al volver atrás, el sonido arranca de nuevo con el
        // siguiente toque
        window.addEventListener('pageshow', (e) => { if (e.persisted && this.apagado) this._reiniciar(); });
    }

    _reiniciar() {
        this.apagado = false;
        this.ctx = null;
        this.ambiente = null;
        this.vientoGanancia = null;
        this.vientoFuente = null;
        this.buffers.clear();
        this.canales.clear();
        this.clips.clear();
        this.cantoEspacial = null;
    }

    _anotar(tipo, url, evento) {
        if (this.registro.length > 2000) this.registro.shift();
        this.registro.push({ t: Math.round(performance.now()), tipo, url: (url || '').split('/').pop(), evento });
    }

    // El navegador solo deja sonar después de un gesto de la persona.
    async despertar() {
        if (this.forzadoMudo || this.apagado || this.oculto) return;
        if (!this.ctx) {
            this.ctx = new AudioContext();
            this.maestro = this.ctx.createGain();
            this.maestro.gain.value = this.mudo ? 0 : 1;
            this.maestro.connect(this.ctx.destination);
            this.fondo = this.ctx.createGain();
            this.fondo.gain.value = this.ficha ? GANANCIA_FICHA : 1;
            this.fondo.connect(this.maestro);
            this._iniciarAmbiente();
            if (this.vientoActivo) this.viento(true);
        }
        if (this.ctx.state === 'suspended' && !document.hidden) await this.ctx.resume();
    }

    alternarMudo() {
        return this.ponerMudo(!this.mudo);
    }

    // Silencio puesto desde fuera (la carcasa, en modo embebido) o desde el botón propio.
    ponerMudo(activo) {
        if (this.forzadoMudo) return true;
        this.mudo = Boolean(activo);
        if (!this.embebido) localStorage.setItem(CLAVE_MUDO, this.mudo ? '1' : '0');
        if (this.maestro) this.maestro.gain.setTargetAtTime(this.mudo ? 0 : 1, this.ctx.currentTime, 0.05);
        if (this.ambiente) {
            if (this.mudo) this.ambiente.pause();
            else if (!this.oculto) this.ambiente.play().catch(() => {});
        }
        if (this.mudo) { this._pararEspacial(); this._pararCanal('pasos'); }
        this._anotar('mudo', '', this.mudo ? 'silenciado' : 'activado');
        return this.mudo;
    }

    // Recorrido oculto por la carcasa (se fue a Elegir sendero o a la portada): todo callado, sin destruir nada.
    ocultar(oculto) {
        this.oculto = Boolean(oculto);
        this._anotar('pagina', '', this.oculto ? 'oculta por la carcasa' : 'vuelve');
        if (!this.ctx || this.apagado) return;
        if (this.oculto) {
            this._pararEspacial();
            this._pararCanal('pasos');
            for (const k of [...this.clips.keys()]) this.stopClip(k);
            this.ambiente?.pause();
            this.ctx.suspend();
        } else if (!document.hidden) {
            this.ctx.resume();
            if (!this.mudo) this.ambiente?.play().catch(() => {});
        }
    }

    _pararCanal(canal) {
        const c = this.canales.get(canal);
        if (!c) return;
        try { c.fuente.stop(); } catch { /* ya paró */ }
        this.canales.delete(canal);
    }

    _visibilidad() {
        if (!this.ctx || this.apagado || this.oculto) return;
        if (document.hidden) {
            this.ctx.suspend();
            this.ambiente?.pause();
            this._anotar('pagina', '', 'oculta');
        } else {
            this.ctx.resume();
            if (!this.mudo) this.ambiente?.play().catch(() => {});
            this._anotar('pagina', '', 'visible');
        }
    }

    // Al cerrar o salir de la página no queda nada sonando.
    apagar() {
        if (this.apagado) return;
        this.apagado = true;
        for (const t of this.temporizadores.values()) clearTimeout(t);
        this.temporizadores.clear();
        for (const k of [...this.clips.keys()]) this.stopClip(k);
        this._pararEspacial();
        for (const c of this.canales.values()) { try { c.fuente.stop(); } catch { /* ya paró */ } }
        this.canales.clear();
        this.ambiente?.pause();
        try { this.vientoFuente?.stop(); } catch { /* ya paró */ }
        this.ctx?.close();
        this._anotar('pagina', '', 'apagada');
    }

    // Reproduce un HTMLAudio por la cadena dada y lo desconecta al terminar o al pararlo.
    _medio(url, destino, extra = []) {
        const audio = new Audio(url);
        const fuente = this.ctx.createMediaElementSource(audio);
        let nodo = fuente;
        for (const n of extra) { nodo.connect(n); nodo = n; }
        nodo.connect(destino);
        const nodos = [fuente, ...extra];
        const soltar = () => nodos.forEach((n) => { try { n.disconnect(); } catch { /* ya */ } });
        return { audio, nodos, soltar };
    }

    _iniciarAmbiente() {
        if (!this.ambienteUrl) return;
        const g = this.ctx.createGain();
        g.gain.value = VOLUMEN_AMBIENTE;
        const { audio } = this._medio(this.ambienteUrl, this.fondo, [g]);
        audio.loop = true;
        audio.addEventListener('playing', () => this._anotar('ambiente', this.ambienteUrl, 'suena'));
        if (!this.mudo && !document.hidden) audio.play().catch(() => {});
        this.ambiente = audio;
    }

    // ----- Viento de la Cumbre: un bucle que sube al llegar al claro y baja al salir -----
    // El MP3 trae el mismo bucle de 18 s tres veces seguidas y se repite solo la copia del medio con un
    // AudioBufferSourceNode, que empalma a la muestra exacta. Repetir el archivo entero dejaba un clic en
    // cada vuelta: el MP3 codifica distinto el comienzo y el final y además agrega relleno; la copia del
    // medio tiene sonido continuo a los dos lados y cualquier tramo de 18 s de ahí empalma limpio.
    viento(activo) {
        if (activo !== this.vientoActivo) this._anotar('viento', this.vientoUrl, activo ? 'sube' : 'baja');
        this.vientoActivo = activo;
        if (!this.ctx || !this.vientoUrl || this.apagado) return;
        if (!this.vientoGanancia) {
            if (!activo) return;
            this.vientoGanancia = this.ctx.createGain();
            this.vientoGanancia.gain.value = 0;
            this.vientoGanancia.connect(this.fondo);
            this._buffer(this.vientoUrl).then((buf) => {
                if (this.apagado) return;
                const fuente = this.ctx.createBufferSource();
                fuente.buffer = buf;
                fuente.loop = true;
                fuente.loopStart = VIENTO_PERIODO;
                fuente.loopEnd = 2 * VIENTO_PERIODO;
                fuente.connect(this.vientoGanancia);
                fuente.start(0, VIENTO_PERIODO);
                this.vientoFuente = fuente;
            }).catch(() => {});
        }
        this.vientoGanancia.gain.setTargetAtTime(activo ? 1.3 : 0, this.ctx.currentTime, 1.2);
    }

    _buffer(url) {
        if (!this.buffers.has(url)) {
            this.buffers.set(url, fetch(url).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)));
        }
        return this.buffers.get(url);
    }

    // ----- Efectos cortos (los pasos): un canal, el nuevo apaga al anterior -----
    efecto(url, ganancia = 1, canal = 'pasos') {
        if (!url || this.forzadoMudo || this.mudo || !this.ctx || this.apagado || this.oculto) return;
        this._buffer(url).then((buf) => {
            if (this.apagado || this.mudo) return;
            const t = this.ctx.currentTime;
            const previo = this.canales.get(canal);
            if (previo) {
                previo.ganancia.gain.setTargetAtTime(0, t, 0.03);
                try { previo.fuente.stop(t + 0.15); } catch { /* ya paró */ }
            }
            const g = this.ctx.createGain();
            g.gain.value = ganancia;
            const fuente = this.ctx.createBufferSource();
            fuente.buffer = buf;
            fuente.connect(g).connect(this.maestro);
            const item = { fuente, ganancia: g };
            fuente.onended = () => {
                g.disconnect();
                if (this.canales.get(canal) === item) this.canales.delete(canal);
                this._anotar('efecto', url, 'termina');
            };
            fuente.start();
            this.canales.set(canal, item);
            this._anotar('efecto', url, 'suena');
        }).catch(() => {});
    }

    // ----- Lo que usa la ficha -----
    async playClip(key, url, { owner = 'global', onEnded = null } = {}) {
        if (!url || this.forzadoMudo || this.apagado) return false;
        await this.despertar();
        this.stopClip(key);
        // el canto o la narración de la ficha no se encima con un canto de los alrededores
        if (this.cantoEspacial) { this._anotar('canto', this.cantoEspacial.audio.src, 'para por la ficha'); this._pararEspacial(); }
        const { audio, soltar } = this._medio(url, this.maestro);
        const clip = { audio, owner, soltar };
        this.clips.set(key, clip);
        audio.addEventListener('playing', () => this._anotar('ficha', url, 'suena'));
        audio.addEventListener('ended', () => {
            this._anotar('ficha', url, 'termina');
            if (this.clips.get(key) === clip) { this.clips.delete(key); soltar(); }
            if (onEnded) onEnded();
        }, { once: true });
        await audio.play();
        return true;
    }

    isClipPlaying(key) {
        const c = this.clips.get(key);
        return Boolean(c && !c.audio.paused);
    }

    stopClip(key) {
        const c = this.clips.get(key);
        if (!c) return;
        c.audio.pause();
        c.soltar();
        this.clips.delete(key);
        this._anotar('ficha', c.audio.src, 'para');
    }

    stopOwner(owner) {
        for (const [k, c] of this.clips) if (c.owner === owner) this.stopClip(k);
    }

    // ----- Ficha abierta: baja ambiente, viento y canto de los alrededores -----
    fichaAbierta(abierta) {
        this.ficha = abierta;
        this._anotar('fondo', '', abierta ? 'baja' : 'sube');
        // con la ficha abierta se cortan el canto de alrededor que suene y los pasos; el ambiente queda en 0,25
        if (abierta) { this._pararEspacial(); this._pararCanal('pasos'); }
        if (this.fondo) this.fondo.gain.setTargetAtTime(abierta ? GANANCIA_FICHA : 1, this.ctx.currentTime, 0.2);
    }

    // ----- Cantos de los alrededores -----
    // cercanas: [{poiId, rumbo (rad, en el panorama actual), distancia (paradas)}]
    ponerCercanas(cercanas) {
        const activas = new Set(cercanas.map(c => c.poiId));
        for (const [id, t] of this.temporizadores) {
            if (!activas.has(id)) { clearTimeout(t); this.temporizadores.delete(id); }
        }
        this.cercanas = cercanas.map(c => ({ ...c, fuente: this.fuentes.find(f => f.poiId === c.poiId) }))
            .filter(c => c.fuente);
        for (const c of this.cercanas) {
            if (!this.temporizadores.has(c.poiId)) this._programar(c.poiId, true);
        }
    }

    mirarHacia(yaw) {
        this.mirada = yaw;
    }

    _programar(poiId, primero, espera = null) {
        const c = this.cercanas.find(x => x.poiId === poiId);
        if (!c || this.apagado) return;
        const [a, b] = c.fuente.intervalSeconds || [10, 25];
        const ms = espera ?? (primero ? 1.5 + Math.random() * 3 : a + Math.random() * (b - a)) * 1000;
        this.temporizadores.set(poiId, setTimeout(() => {
            this.temporizadores.delete(poiId);
            // una sola ave a la vez, y ninguna nueva con la ficha abierta: se reintenta en unos segundos
            if (this.cantoEspacial || this.ficha || this.oculto) { this._programar(poiId, false, 2500 + Math.random() * 2500); return; }
            this._cantar(poiId);
            this._programar(poiId, false);
        }, ms));
    }

    _pararEspacial() {
        const s = this.cantoEspacial;
        if (!s) return;
        s.audio.pause();
        s.soltar();
        this.cantoEspacial = null;
    }

    _cantar(poiId) {
        if (!this.ctx || this.mudo || this.forzadoMudo || document.hidden || this.apagado || this.oculto) return;
        const c = this.cercanas.find(x => x.poiId === poiId);
        if (!c) return;
        const g = this.ctx.createGain();
        g.gain.value = [1, 0.5, 0.25][Math.min(2, c.distancia)];
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, Math.sin(c.rumbo - this.mirada)));
        const { audio, soltar } = this._medio(c.fuente.url, this.fondo, [g, p]);
        const item = { audio, poiId, soltar };
        this.cantoEspacial = item;
        const fin = (evento) => {
            this._anotar('canto', c.fuente.url, evento);
            if (this.cantoEspacial === item) this.cantoEspacial = null;
            soltar();
        };
        // un canto de los alrededores dura a lo sumo CANTO_MAX: el del colibrí, por ejemplo, son 40 s seguidos
        // y no dejaba oír a las otras aves de la parada
        audio.addEventListener('playing', () => {
            this._anotar('canto', c.fuente.url, 'suena:' + poiId);
            setTimeout(() => {
                if (this.cantoEspacial !== item || !this.ctx) return;
                g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
                setTimeout(() => { if (this.cantoEspacial === item) { audio.pause(); fin('corta'); } }, 1600);
            }, CANTO_MAX * 1000);
        }, { once: true });
        audio.addEventListener('ended', () => fin('termina'), { once: true });
        audio.addEventListener('error', () => fin('error'), { once: true });
        audio.play().catch(() => fin('bloqueado'));
    }
}
