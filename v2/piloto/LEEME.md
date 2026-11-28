# Tramo de prueba de la versión 2: 10 paradas con calidad nativa, profundidad y paso como en Maps

Juan rechazó la primera versión publicada el 27/11 por tres razones: «se ven súper mala calidad, se ve horrible», «el movimiento no pueden ser transiciones y ya, hazlo tal cual Maps, que uno siente que avanza» y «se siente plana, no tan inmersiva como el Gaussian». Este tramo, de p004 a p013, prueba las correcciones antes de rehacer las 269 paradas. Se abre en `/v2/piloto/`. Se eligió este tramo porque es el único de 10 paradas seguidas con aves (copetón, saltapared y colibrí), un letrero (el poste de indicaciones) y un puente de tablas.

## Calidad

Se midió la nitidez del mismo punto (el frente del camino en p042, con el letrero Bosque Alto Andino) a 20 píxeles por grado, como varianza del laplaciano. La foto original de ojo de pez da 1.333. El cosido de 6144 de ancho con interpolación bilineal, que fue lo publicado, da 691: ahí se perdía la mitad del detalle. La versión de celular de 3072 da 424. La corrección de color de esa versión subía la cifra a 2.529 con un enfoque y un contraste local que la hacían ver procesada.

La lente da unos 27,5 píxeles por grado en el centro, así que su resolución nativa en equirectangular es de unos 10.000 píxeles de ancho. Cosido a 10240 × 5120 con interpolación Lanczos, el mismo punto da entre 1.277 y 1.321, lo mismo que la foto; a 12288 sube apenas a 1.377 con un 44 % más de peso. El color pasó a una versión natural (`color.corregir_suave`). Cada parada se sirve por mosaicos de 1280 × 1280 en JPEG de calidad 85 (`scripts/v2-panoramas/mosaicos.py`): una base de 2048, un nivel de 5120 en 4 × 2 mosaicos, que es el que usa el celular, y el nivel nativo de 10240 en 8 × 4, que usa el computador. Las 10 paradas pesan 125 MB, entre 10 y 16 MB cada una.

## Profundidad y paso

Cada parada es una malla desplazada por su profundidad. La profundidad sale de Depth Anything V2 Small (Hugging Face `depth-anything/Depth-Anything-V2-Small-hf`, licencia Apache 2.0, descargado con permiso de Juan) sobre el equirectangular, llevada a metros con el suelo: la cámara iba a unos 1,9 m, así que un punto del piso a una elevación e está a 1,9 / sen(−e) m (`scripts/v2-panoramas/profundidad.py`). Las distancias medianas dan entre 3 y 8 m, coherentes con un sendero entre vegetación.

Al avanzar, la cámara se desplaza hacia la parada siguiente, que se ubica unos 5 m adelante en el rumbo del camino, mientras las dos escenas se funden; al llegar se está en el centro exacto de la nueva foto. Dura 720 ms, con un leve cierre del campo de visión y el balanceo de dos pasos. El rumbo de la vista respecto al camino se conserva, y sostener el botón o la tecla sigue avanzando. Al mirar alrededor hay paralaje porque el ojo va 8 cm delante del eje de giro, como en una cabeza, y en reposo hay una respiración muy leve.

Lo que se vio al probarlo, con capturas del paso detenido a la mitad (`?lento=1`): con la cámara desplazándose los 5 m enteros dentro de cada foto, lo muy cercano se estiraba sobre media pantalla, porque detrás de un tronco a un metro la foto no tiene información, y la zona del cenit, que el modelo da demasiado cerca sobre el equirectangular, barría la vista como una mancha oscura. Se resolvió así: cada foto se dibuja desde una cámara que no se aleja más de 1,4 m de su centro y la mezcla cubre el salto del medio, y la profundidad tiene mínimos por elevación (de 4 a 20 m por encima de 25°, 1,8 m cerca del horizonte). Con eso el paso se ve limpio al 25, 50 y 75 %; queda una doble imagen leve de lo cercano, como la cerca, durante la mezcla, que a velocidad normal dura unos 300 ms.

## Vida y sonido

Las aves de la parada son sus modelos 3D (`assets/models/v3`), de unos 30 cm, a 5 m como máximo, posadas donde dice `v2/inventario/ubicacion_puntos.csv` (el copetón en el poste de la cerca) o volando en un círculo corto alrededor de su punto (el colibrí). Al estar en la escena con profundidad, la vegetación que queda delante las tapa. Se tocan para abrir la misma ficha de la versión 1, y suenan sus cantos espaciales. Hay polen que flota alrededor de la cámara. Al dar cada paso suenan pasos sobre tierra o, en el puente y la escalera de p012 y p013, sobre tablas (créditos y licencias en `sonidos/CREDITOS.md`). No hay viento porque el tramo no llega a la Cumbre.

En el celular hay un botón para mirar moviendo el teléfono con el giroscopio, que pide el permiso en iPhone. No se pudo probar en un teléfono real.

## Rendimiento medido

En el computador (Chrome, ventana de 1071 × 1100): 60 cuadros por segundo en reposo y durante el paso, con cuadros de 17 ms. Después de llegar, mientras se precarga la parada siguiente, baja a entre 46 y 57 por segundo con algún cuadro de hasta 100 a 117 ms. Antes de decodificar las imágenes fuera del hilo principal y de subirlas de a una por cuadro, esos tirones eran de 550 ms. En el modo celular, a 375 × 812 dentro de un marco en el mismo computador: 60 por segundo en reposo y en el paso, con tirones de 133 a 317 ms al precargar. En un teléfono real serán mayores; hay que medirlo en uno.

## Peso para las 269 paradas

A entre 10 y 16 MB por parada, las 269 pesarían entre 2,7 y 4,3 GB, contra los 970 MB de la versión publicada, y serían unos 11.000 archivos (Cloudflare Pages admite 20.000). En una visita se baja solo una parte: la base y los mosaicos de las paradas cercanas. Ese peso lo decide Juan antes de rehacerlas.
