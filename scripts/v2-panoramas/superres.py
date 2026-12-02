# -*- coding: utf-8 -*-
"""
Superresolución de las panorámicas con Real-ESRGAN (prueba del 01/12, pedido de Juan: «la construcción con IA»).

Por parada, sobre la misma imagen que alimenta mosaicos.py (cosido de 10240 con el color natural y el disco del
suelo, sin el enfoque de salida, que la red ya enfoca y que amplificado deja halos):
1. Se corta en los 32 mosaicos de 1280 de la retícula del visor, cada uno con 16 px de borde de los vecinos
   (a lo ancho da la vuelta; arriba y abajo se repite el borde) para que no se noten las costuras.
2. realesrgan-ncnn-vulkan con el modelo realesrgan-x4plus los lleva a x4 (5248 px con el borde).
3. Se quita el borde y cada mosaico de 5120 se reduce con INTER_AREA a:
   - n2_c_r.jpg, 2560 x 2560: el nivel de 20480 x 10240 para pantallas grandes (4K pide unos 40 px por
     grado y la foto nativa da 28,4);
   - n1_c_r.jpg, 1280 x 1280: el mismo nivel de 10240 que hoy, pero reconstruido, para el celular.
Salida en <salida>/pNNN/ (por ejemplo v2/panoramas-ia/pNNN/). El visor los usa con ?ia=1.

Herramienta: E:/SenderoV2/herramientas/realesrgan (realesrgan-ncnn-vulkan-20220424-windows.zip, de las
releases oficiales de github.com/xinntao/Real-ESRGAN, licencia BSD-3-Clause).

uso: python superres.py <repo> <salida> pNNN [pNNN ...]
"""
import csv
import os
import shutil
import subprocess
import sys
import time

import cv2
import numpy as np

import color
import parche_suelo
from mosaicos import BASE10K, CALIDAD

EXE = "E:/SenderoV2/herramientas/realesrgan/realesrgan-ncnn-vulkan.exe"
TRABAJO = "E:/SenderoV2/ia"
COLS, FILAS, LADO, BORDE = 8, 4, 1280, 16


def imagen(repo, n, extra):
    im = cv2.imread(os.path.join(BASE10K, n + ".jpg"))
    im = color.corregir_suave(im)
    sil = cv2.imread(os.path.join(parche_suelo.SILUETA, n + ".png"), cv2.IMREAD_GRAYSCALE)
    rho, el, az = parche_suelo.casquete(sil, extra)
    parche = cv2.imread(os.path.join(repo, "v2/parche/parche.png"), cv2.IMREAD_UNCHANGED)
    im, _, _ = parche_suelo.pintar(im, parche, rho, el, az)
    return im


def una(repo, salida, n, extra):
    t0 = time.time()
    im = imagen(repo, n, extra)
    t_prep = time.time() - t0
    ent, sal = os.path.join(TRABAJO, n, "entrada"), os.path.join(TRABAJO, n, "x4")
    for d in (ent, sal):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
    # borde: a lo ancho la panorámica da la vuelta
    ancho = np.concatenate([im[:, -BORDE:], im, im[:, :BORDE]], axis=1)
    ancho = cv2.copyMakeBorder(ancho, BORDE, BORDE, 0, 0, cv2.BORDER_REPLICATE)
    for c in range(COLS):
        for r in range(FILAS):
            y, x = r * LADO, c * LADO
            cv2.imwrite(os.path.join(ent, "%d_%d.png" % (c, r)), ancho[y:y + LADO + 2 * BORDE, x:x + LADO + 2 * BORDE])
    t1 = time.time()
    subprocess.run([EXE, "-i", ent, "-o", sal, "-n", "realesrgan-x4plus", "-s", "4", "-f", "png"], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t_red = time.time() - t1
    d = os.path.join(salida, n)
    os.makedirs(d, exist_ok=True)
    q = [cv2.IMWRITE_JPEG_QUALITY, CALIDAD, cv2.IMWRITE_JPEG_PROGRESSIVE, 1]
    for c in range(COLS):
        for r in range(FILAS):
            t = cv2.imread(os.path.join(sal, "%d_%d.png" % (c, r)))
            b = BORDE * 4
            t = t[b:b + LADO * 4, b:b + LADO * 4]
            cv2.imwrite(os.path.join(d, "n2_%d_%d.jpg" % (c, r)), cv2.resize(t, (2 * LADO, 2 * LADO), interpolation=cv2.INTER_AREA), q)
            cv2.imwrite(os.path.join(d, "n1_%d_%d.jpg" % (c, r)), cv2.resize(t, (LADO, LADO), interpolation=cv2.INTER_AREA), q)
    shutil.rmtree(os.path.join(TRABAJO, n), ignore_errors=True)
    pesos = {k: sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d) if f.startswith(k)) for k in ("n1_", "n2_")}
    return dict(parada=n, prep_s=round(t_prep, 1), red_s=round(t_red, 1), total_s=round(time.time() - t0, 1),
                n2_MB=round(pesos["n2_"] / 1e6, 1), n1_MB=round(pesos["n1_"] / 1e6, 1))


def main():
    repo, salida, nombres = sys.argv[1], sys.argv[2], sys.argv[3:]
    extra = {}
    ra = os.path.join(repo, "v2/inventario/ajustes_parche.csv")
    if os.path.exists(ra):
        extra = {"p%03d" % int(r["orden"]): float(r["grados"]) for r in csv.DictReader(open(ra, encoding="utf-8"))}
    for n in nombres:
        print(una(repo, salida, n, extra.get(n, 0.0)), flush=True)
    print("SUPERRES_LISTA", flush=True)


if __name__ == "__main__":
    main()
