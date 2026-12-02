# -*- coding: utf-8 -*-
"""
Prueba de limpieza de las panorámicas (01/12, Juan: «como con muchos puntos»; «yo apruebo todo con tal que eso
mejore»). Sobre el cosido de 10240 (E:/SenderoV2/base10k) compara la cadena de hoy (color natural y enfoque de
salida) con la misma cadena precedida de una reducción de ruido que conserva bordes (OpenCV
fastNlMeansDenoisingColored, suave h=3 y media h=6), y la compresión de los mosaicos (JPEG 85, JPEG 92, WebP 85
y WebP 90).

Medidas, en la franja de -45 a +45 grados de elevación de la panorámica entera, en bloques de 32 px:
- ruido: percentil 10 de la desviación del residuo de alta frecuencia (imagen menos su desenfoque gaussiano de
  sigma 1,5), es decir el ruido en las zonas más planas;
- nitidez: percentil 90 del gradiente medio (Sobel), es decir la fuerza de los bordes en el follaje y las cercas;
- peso: los 32 mosaicos de 10240 (n1), que son el 75 % de lo que pesa una parada;
- fidelidad de la compresión: PSNR de cada formato frente a la imagen sin comprimir.

uso: python prueba_limpieza.py pNNN [pNNN ...]   (salida en E:/SenderoV2/limpieza)
"""
import json
import os
import sys
import time

import cv2
import numpy as np

import color
from mosaicos import BASE10K, enfoque_salida

SAL = "E:/SenderoV2/limpieza"


def medir(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    h = g.shape[0]
    g = g[h // 4: 3 * h // 4]
    res = g - cv2.GaussianBlur(g, (0, 0), 1.5)
    mag = np.sqrt(cv2.Sobel(g, cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(g, cv2.CV_32F, 0, 1) ** 2)
    B = 32
    H, W = (g.shape[0] // B) * B, (g.shape[1] // B) * B
    bs = res[:H, :W].reshape(H // B, B, W // B, B).std(axis=(1, 3)).ravel()
    bm = mag[:H, :W].reshape(H // B, B, W // B, B).mean(axis=(1, 3)).ravel()
    return round(float(np.percentile(bs, 10)), 2), round(float(np.percentile(bm, 90)), 1)


def limpiar(im, h):
    return cv2.fastNlMeansDenoisingColored(im, None, h, h, 7, 21) if h else im


def peso_y_psnr(im, fmt, q):
    tw = th = 1280
    total, err = 0, 0.0
    for c in range(8):
        for r in range(4):
            t = im[r * th:(r + 1) * th, c * tw:(c + 1) * tw]
            if fmt == "jpg":
                ok, buf = cv2.imencode(".jpg", t, [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
            else:
                ok, buf = cv2.imencode(".webp", t, [cv2.IMWRITE_WEBP_QUALITY, q])
            total += len(buf)
            d = cv2.imdecode(buf, cv2.IMREAD_COLOR).astype(np.float32) - t.astype(np.float32)
            err += float((d * d).mean())
    mse = err / 32
    return round(total / 1e6, 1), round(10 * np.log10(255 ** 2 / mse), 2), cv2.imdecode(buf, cv2.IMREAD_COLOR)


def main():
    os.makedirs(SAL, exist_ok=True)
    filas = []
    for n in sys.argv[1:]:
        base = cv2.imread(os.path.join(BASE10K, n + ".jpg"))
        for nombre, h in (("hoy", 0), ("suave", 3), ("media", 6)):
            t0 = time.time()
            im = enfoque_salida(color.corregir_suave(limpiar(base, h)))
            seg = round(time.time() - t0, 1)
            ruido, nitidez = medir(im)
            fila = dict(parada=n, limpieza=nombre, ruido=ruido, nitidez=nitidez, segundos=seg)
            formatos = (("jpg", 85), ("jpg", 92), ("webp", 85), ("webp", 90)) if nombre != "media" else (("jpg", 85),)
            for fmt, q in formatos:
                mb, psnr, _ = peso_y_psnr(im, fmt, q)
                fila[f"{fmt}{q}_MB"] = mb
                fila[f"{fmt}{q}_psnr"] = psnr
            # cada versión, como quedaría al publicarse en JPEG 85, y la de hoy y la suave también en los otros formatos
            for fmt, q in formatos:
                ext = ".jpg" if fmt == "jpg" else ".webp"
                params = [cv2.IMWRITE_JPEG_QUALITY, q] if fmt == "jpg" else [cv2.IMWRITE_WEBP_QUALITY, q]
                ok, buf = cv2.imencode(ext, im, params)
                cv2.imwrite(os.path.join(SAL, f"{n}_{nombre}_{fmt}{q}.png"), cv2.imdecode(buf, cv2.IMREAD_COLOR))
            filas.append(fila)
            print(json.dumps(fila, ensure_ascii=False), flush=True)
    json.dump(filas, open(os.path.join(SAL, "medidas.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
