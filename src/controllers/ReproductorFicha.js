/*
 * Reproductor de los audios de la ficha: el canto y la narración de un punto.
 *
 * Es lo que quedaba útil de AudioController.js cuando el recorrido pasó a ser el visor 360: el ambiente,
 * los pasos, el viento y los cantos de alrededor son del visor (v2/audio.js), así que aquí solo hay clips
 * sueltos que arranca el visitante desde la ficha. Mantiene la misma interfaz que usan shell.js y
 * src/views/PoiCardView.js: playClip, stopClip, stopOwner, isClipPlaying, activeClips y muted.
 *
 * El silencio de la carcasa (botón de sonido) llega por setMuted(): con el silencio puesto no suena ningún
 * clip y los que estaban sonando se cortan. La preferencia la guarda Recorrido360 en sendero.audioMuted.
 */

const CLAVE_SILENCIO = 'sendero.audioMuted';

function leerSilencio() {
    try {
        return window.localStorage.getItem(CLAVE_SILENCIO) === 'true';
    } catch (error) {
        return false;
    }
}

export class ReproductorFicha {
    constructor() {
        this.muted = leerSilencio();
        this.activeClips = new Map();   // key -> { key, owner, priority, audio }
    }

    isMuted() {
        return this.muted;
    }

    /** Lo usa el botón de sonido de la carcasa: el icono se pinta «sonando» cuando no hay silencio. */
    isPlaying() {
        return !this.muted;
    }

    setMuted(activo) {
        this.muted = Boolean(activo);
        if (this.muted) this.stopOwner();
    }

    isClipPlaying(key) {
        return this.activeClips.has(key);
    }

    _detener(key) {
        const clip = this.activeClips.get(key);
        if (!clip) return;
        clip.audio.pause();
        clip.audio.currentTime = 0;
        this.activeClips.delete(key);
    }

    stopClip(key) {
        this._detener(key);
    }

    /** Sin dueño corta todos los clips; con dueño, solo los suyos. */
    stopOwner(owner) {
        for (const [key, clip] of [...this.activeClips]) {
            if (!owner || clip.owner === owner) this._detener(key);
        }
    }

    /**
     * Toca un clip. Devuelve true si arrancó y false si no sonó (sin dirección o con el silencio puesto).
     * Si el navegador no deja reproducir, lanza el error para que quien llama lo cuente.
     */
    async playClip(key, url, { owner = 'global', priority = 2, loop = false, onEnded = null } = {}) {
        if (!url || this.muted) return false;
        if (this.activeClips.has(key)) this._detener(key);

        const audio = new Audio(url);
        audio.loop = loop;
        audio.preload = 'auto';
        const clip = { key, owner, priority, audio };
        this.activeClips.set(key, clip);
        audio.addEventListener('ended', () => {
            if (this.activeClips.get(key) === clip) this.activeClips.delete(key);
            if (onEnded) onEnded();
        }, { once: true });

        try {
            await audio.play();
            return true;
        } catch (error) {
            this._detener(key);
            throw error;
        }
    }
}
