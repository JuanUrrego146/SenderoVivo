/*
 * Arranque de la carcasa de Sendero Vivo.
 *
 * La portada, Elegir sendero, Preparar visita, la ficha, el álbum y la Bitácora son de la carcasa
 * (src/ui/shell.js). El recorrido es el visor 360 de la versión 2, que Recorrido360 abre en un iframe
 * cuando el visitante entra. Aquí se crean el reproductor de los audios de la ficha, el recorrido, la
 * ayuda «Cómo moverte», la pantalla de cierre y las hojas del celular.
 */
import { Recorrido360 } from './Recorrido360.js';
import { ReproductorFicha } from './ReproductorFicha.js';
import { montarAyudaMovimiento } from '../ui/ayudaMovimiento.js';
import { montarCierreRecorrido } from '../ui/cierreRecorrido.js';
import { montarHojasMovil } from '../ui/hojasMovil.js';

// La capa de carga de la página no espera nada al arrancar: Recorrido360 la usa solo mientras el visor 360
// trae su primera panorámica.
const capaDeCarga = document.getElementById('overlay');
if (capaDeCarga) capaDeCarga.hidden = true;

// Reproductor de los audios de la ficha (canto y narración).
window.senderoReproductor = new ReproductorFicha();

window.senderoRecorrido = new Recorrido360();
montarHojasMovil();
montarAyudaMovimiento();
montarCierreRecorrido();

window.dispatchEvent(new Event('sendero:carcasa-lista'));
