const MOBILE_QUERY = '(max-width: 640px)';
const MOBILE_SPLAT_BUDGET = 1_000_000;
const DESKTOP_SPLAT_BUDGET = 3_500_000;
const MOBILE_AUDIO_SOURCES = 2;
const DESKTOP_AUDIO_SOURCES = 4;
const MOBILE_MAX_PIXEL_RATIO = 2;
const LOW_SPLAT_BUDGET = 750_000;
const LOW_AUDIO_SOURCES = 1;
const LOW_MAX_PIXEL_RATIO = 1.5;
// Un equipo con 2 GB de memoria o menos, o con 4 núcleos o menos en un celular, es de gama baja.
const LOW_DEVICE_MEMORY = 2;
const LOW_CORES = 4;

/**
 * Comprueba si el navegador puede solicitar un adaptador WebGPU.
 * La creación del dispositivo real sigue teniendo WebGL como fallback:
 * un adaptador puede existir y aun así fallar al inicializarse.
 */
export async function detectWebGPU(environment = globalThis) {
    const gpu = environment.navigator?.gpu;
    if (!gpu || typeof gpu.requestAdapter !== 'function') {
        return false;
    }

    try {
        return Boolean(await gpu.requestAdapter());
    } catch (error) {
        console.warn('WebGPU no está disponible; se usará WebGL:', error);
        return false;
    }
}

/**
 * Nivel del equipo, con tres valores:
 * - 'bajo': ?perfil=bajo en la URL, o un celular (640 px o menos) con deviceMemory de 2 GB o menos
 *   o con 4 núcleos o menos (cada dato cuenta solo si el navegador lo define);
 * - 'liviano': un celular, o una pantalla ancha con deviceMemory de 2 GB o menos;
 * - 'normal': todo lo demás. Safari no define deviceMemory, así que ahí manda el ancho.
 */
export function detectLevel(environment = globalThis) {
    const isMobile = environment.matchMedia?.(MOBILE_QUERY).matches ?? false;
    const memory = environment.navigator?.deviceMemory;
    const cores = environment.navigator?.hardwareConcurrency;
    const lowMemory = Number.isFinite(memory) && memory <= LOW_DEVICE_MEMORY;
    const lowCores = Number.isFinite(cores) && cores <= LOW_CORES;
    let forced = false;
    try {
        forced = new URLSearchParams(environment.location?.search || '').get('perfil') === 'bajo';
    } catch (error) {
        forced = false;
    }
    if (forced || (isMobile && (lowMemory || lowCores))) return 'bajo';
    if (isMobile || lowMemory) return 'liviano';
    return 'normal';
}

/**
 * Detecta los límites de calidad sin crear opciones de interfaz.
 * `environment` se puede sustituir en pruebas para simular un dispositivo.
 */
export function detectFromDevice(environment = globalThis) {
    const devicePixelRatio = environment.devicePixelRatio || 1;
    const level = detectLevel(environment);

    const byLevel = {
        bajo: {
            splatBudget: LOW_SPLAT_BUDGET,
            maxPixelRatio: Math.min(devicePixelRatio, LOW_MAX_PIXEL_RATIO),
            maxSpatialAudioSources: LOW_AUDIO_SOURCES
        },
        liviano: {
            splatBudget: MOBILE_SPLAT_BUDGET,
            maxPixelRatio: Math.min(devicePixelRatio, MOBILE_MAX_PIXEL_RATIO),
            maxSpatialAudioSources: MOBILE_AUDIO_SOURCES
        },
        normal: {
            splatBudget: DESKTOP_SPLAT_BUDGET,
            maxPixelRatio: devicePixelRatio,
            maxSpatialAudioSources: DESKTOP_AUDIO_SOURCES
        }
    };

    return {
        nivel: level,
        escenaLiviana: level !== 'normal',
        splatBudget: byLevel[level].splatBudget,
        antialias: false,
        maxPixelRatio: byLevel[level].maxPixelRatio,
        maxSpatialAudioSources: byLevel[level].maxSpatialAudioSources
    };
}

export class QualityProfile {
    static detectFromDevice(environment = globalThis) {
        return detectFromDevice(environment);
    }

    static detectWebGPU(environment = globalThis) {
        return detectWebGPU(environment);
    }
}
