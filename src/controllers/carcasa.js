/*
 * Arranque de la carcasa de Sendero Vivo.
 *
 * Desde la integración del recorrido 360 la carcasa ya no levanta ninguna escena: la portada, Elegir
 * sendero, Preparar visita, la ficha, el álbum y la Bitácora son de la carcasa (src/ui/shell.js), y el
 * recorrido es el visor 360 de la versión 2, que Recorrido360 abre en un iframe cuando el visitante entra.
 * Este archivo reemplaza a main.js, que armaba el visor Gaussian con PlayCanvas.
 */
import { Recorrido360 } from './Recorrido360.js';
import { ReproductorFicha } from './ReproductorFicha.js';
import { montarAyudaMovimiento } from '../ui/ayudaMovimiento.js';

// La pantalla de carga del visor Gaussian ya no tiene nada que esperar: Recorrido360 la usa solo
// mientras el visor 360 trae su primera panorámica.
const capaDeCarga = document.getElementById('overlay');
if (capaDeCarga) capaDeCarga.hidden = true;

// Reproductor de los audios de la ficha (canto y narración). Se publica también como senderoAmbience,
// el nombre con el que lo busca la ficha de la escena (src/views/PoiCardView.js).
const reproductor = new ReproductorFicha();
window.senderoReproductor = reproductor;
window.senderoAmbience = reproductor;

window.senderoRecorrido = new Recorrido360();
montarAyudaMovimiento();

window.dispatchEvent(new Event('sendero:carcasa-lista'));
