# -*- coding: utf-8 -*-
"""
Panoramas a resolucion nativa servidos por mosaicos (pedido de Juan del 27/11: «se ven super mala
calidad»).

Medido sobre p042 a 20 px por grado (varianza del laplaciano): la foto original da 1.333; el cosido de
6144 con interpolacion bilineal, 691 (la mitad del detalle); el de 10240 con Lanczos, 1.277 a 1.321
(lo mismo que la foto); a 12288 apenas 1.377 con un 44 % mas de peso. La camara da unos 27,5 px por
grado en el centro de la lente, asi que 10240 x 5120 es su resolucion nativa.

Por parada:
1. Cosido a 10240 x 5120 con Lanczos (coser.py), guardado en E:/SenderoV2/base10k.
2. Reduccion de ruido que conserva bordes (fastNlMeansDenoisingColored, LIMPIEZA_H, desde el 01/12), color natural
   (color.corregir_suave), enfoque leve de salida (enfoque_salida) y disco del suelo (parche_suelo: mismo casquete ajustado a la
   silueta de quien lleva la camara).
3. Mosaicos WebP de calidad 90 (JPEG 85 hasta el 01/12) para el visor v2/recorrido3d.js, en <salida>/pNNN/ (v2/panoramas/pNNN):
   base.webp (2048 x 1024, se carga primero), base1k.webp (1024 x 512, la del nivel bajo), nivel 0 de 5120 en 4 x 2 mosaicos y nivel 1 de 10240 en
   8 x 4, todos de 1280 x 1280 (n{nivel}_{col}_{fila}.webp). 41 archivos por parada: Cloudflare Pages
   admite 20.000 por sitio.

uso: python mosaicos.py <repo> <salida> pNNN [pNNN ...]
"""
import csv
import os
import sys

import cv2

import color
import coser
import parche_suelo

ORIGEN = "E:/Escaneo con Insta360"
BASE10K = "E:/SenderoV2/base10k"
ANCHO = 10240
NIVELES = ((5120, 4, 2), (10240, 8, 4))
CALIDAD = 85          # JPEG de antes del 01/12, para comparar
CALIDAD_WEBP = 90     # mosaicos, base de 2048 y nivel de 5120 desde el 01/12
CALIDAD_WEBP_1K = 82  # base de 1024 del nivel bajo
LIMPIEZA_H = 6        # fuerza de la reduccion de ruido (fastNlMeansDenoisingColored), 0 la apaga


def enfoque_salida(im, sigma=0.8, cantidad=0.45, umbral=2):
    """Enfoque leve de salida, solo en la luminancia (pedido de Juan del 28/11: «un poco la resolucion»).
    Medido en p042 sobre el letrero, en JPEG 85: la varianza del laplaciano pasa de 1.395 a 2.075 y el
    peso por parada sube un 8 %. Con sigma 1,0 y cantidad 0,7 (2.519) aparecen halos en las hojas, por eso
    se queda en el leve. El umbral deja quieto el ruido plano del cielo y la sombra."""
    import numpy as np
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    L = lab[..., 0].astype(np.float32)
    d = L - cv2.GaussianBlur(L, (0, 0), sigma)
    d = np.where(np.abs(d) < umbral, 0, d - np.sign(d) * umbral)
    lab[..., 0] = np.clip(L + cantidad * d, 0, 255).astype(np.uint8)
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def una(repo, salida, n, archivo, extra):
    os.makedirs(BASE10K, exist_ok=True)
    bp = os.path.join(BASE10K, n + ".jpg")
    if os.path.exists(bp):
        im = cv2.imread(bp)
    else:
        im = coser.coser(os.path.join(ORIGEN, archivo), ANCHO, interp=cv2.INTER_LANCZOS4)
        cv2.imwrite(bp, im, [cv2.IMWRITE_JPEG_QUALITY, 95])
    # 01/12: reduccion de ruido que conserva bordes antes del color y del enfoque (Juan: «como con muchos puntos»).
    # Medido en p006 y p094 (prueba_limpieza.py): el ruido de las zonas planas baja 53 y 41 %, los bordes 9 y 5 %.
    if LIMPIEZA_H:
        # ventana de busqueda de 15 px (OpenCV trae 21): en p006 el ruido queda en 0,60 contra 0,56 y los bordes en 158
        # contra 156, y tarda 23 s en lugar de 55. Las primeras 41 paradas del 01/12 se hicieron con 21.
        im = cv2.fastNlMeansDenoisingColored(im, None, LIMPIEZA_H, LIMPIEZA_H, 7, 15)
    im = enfoque_salida(color.corregir_suave(im))
    sil = cv2.imread(os.path.join(parche_suelo.SILUETA, n + ".png"), cv2.IMREAD_GRAYSCALE)
    rho, el, az = parche_suelo.casquete(sil, extra)
    parche = cv2.imread(os.path.join(repo, "v2/parche/parche.png"), cv2.IMREAD_UNCHANGED)
    im, _, _ = parche_suelo.pintar(im, parche, rho, el, az)
    d = os.path.join(salida, n)
    os.makedirs(d, exist_ok=True)
    q = [cv2.IMWRITE_WEBP_QUALITY, CALIDAD_WEBP]
    for f in os.listdir(d):   # las fotos en JPEG de antes del 01/12 salen
        if f.endswith('.jpg'):
            os.remove(os.path.join(d, f))
    cv2.imwrite(os.path.join(d, "base.webp"), cv2.resize(im, (2048, 1024), interpolation=cv2.INTER_AREA), q)
    # base de 1024 para el nivel bajo del visor (celulares modestos): unos 138 KB contra 485
    cv2.imwrite(os.path.join(d, "base1k.webp"), cv2.resize(im, (1024, 512), interpolation=cv2.INTER_AREA),
                [cv2.IMWRITE_WEBP_QUALITY, CALIDAD_WEBP_1K])
    for k, (w, cols, rows) in enumerate(NIVELES):
        nivel = im if w == ANCHO else cv2.resize(im, (w, w // 2), interpolation=cv2.INTER_AREA)
        tw, th = w // cols, (w // 2) // rows
        for c in range(cols):
            for r in range(rows):
                cv2.imwrite(os.path.join(d, "n%d_%d_%d.webp" % (k, c, r)), nivel[r * th:(r + 1) * th, c * tw:(c + 1) * tw], q)
    peso = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))
    return peso


def main():
    repo, salida, nombres = sys.argv[1], sys.argv[2], sys.argv[3:]
    filas = {"p%03d" % int(f["orden"]): f for f in csv.DictReader(open(os.path.join(repo, "v2/inventario/eleccion.csv"), encoding="utf-8"))}
    extra = {}
    ra = os.path.join(repo, "v2/inventario/ajustes_parche.csv")
    if os.path.exists(ra):
        extra = {"p%03d" % int(r["orden"]): float(r["grados"]) for r in csv.DictReader(open(ra, encoding="utf-8"))}
    for n in nombres:
        peso = una(repo, salida, n, filas[n]["archivo"], extra.get(n, 0.0))
        print(n, "%.1f MB" % (peso / 1e6), flush=True)
    print("MOSAICOS_LISTOS", flush=True)


if __name__ == "__main__":
    main()
