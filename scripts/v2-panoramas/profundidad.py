# -*- coding: utf-8 -*-
"""
Profundidad de cada panorama para darle paralaje y movimiento real (pedido de Juan del 27/11: «se
siente plana, no tan inmersiva como el Gaussian»).

1. Depth Anything V2 Small (Hugging Face depth-anything/Depth-Anything-V2-Small-hf, licencia Apache 2.0)
   sobre el equirectangular de 2048 x 1024, extendido un cuarto por cada costado con la imagen del otro
   lado para que la profundidad no se corte en +-180 grados. Da una disparidad relativa (sin escala).
2. Escala en metros con el suelo: la camara iba a unos 1,9 m (en el palo, sobre la cabeza). Un punto del
   piso a una elevacion e (negativa) esta a 1,9 / sen(-e) m. Se ajusta 1/z = a * disparidad + b con
   los pixeles entre -50 y -20 grados que quedan fuera del disco de papel (mediana de residuos, dos
   pasadas para descartar plantas y troncos), y se aplica a todo el panorama.
3. Limites: de 0,8 a 60 m (el cielo y lo que el ajuste da negativo van a 60). Bajo el disco de papel y
   mas abajo de -50 grados, el piso del modelo (1,9 / sen(-e)), para que el disco quede plano sobre el
   suelo. Mediana de 5 px contra el ruido.
4. Salida: <salida>/pNNN/prof.png, 1024 x 512 en 8 bits con escala logaritmica
   (v = 255 * ln(z / 0,8) / ln(60 / 0,8)), y una
   vista de control en E:/SenderoV2/prof_control/pNNN.jpg.

uso: <venv con transformers>/python profundidad.py <repo> <salida> pNNN [pNNN ...]
"""
import math
import os
import sys

import cv2
import numpy as np

os.environ.setdefault("HF_HOME", "E:/SenderoV2/hf")
ALTURA = 1.9
ZMIN, ZMAX = 0.8, 60.0
BASE = "E:/SenderoV2/base10k"


def main():
    import torch
    from PIL import Image
    from transformers import pipeline
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import parche_suelo
    repo, salida, nombres = sys.argv[1], sys.argv[2], sys.argv[3:]
    pipe = pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Small-hf",
                    device=0 if torch.cuda.is_available() else -1)
    W, H = 2048, 1024
    lat = np.radians(90 - (np.arange(H) + 0.5) / H * 180)[:, None].repeat(W, 1)
    lon = np.radians((np.arange(W) + 0.5) / W * 360 - 180)[None, :].repeat(H, 0)
    os.makedirs("E:/SenderoV2/prof_control", exist_ok=True)
    for n in nombres:
        im = cv2.resize(cv2.imread(os.path.join(BASE, n + ".jpg")), (W, H), interpolation=cv2.INTER_AREA)
        pad = W // 4
        ext = np.concatenate([im[:, -pad:], im, im[:, :pad]], axis=1)
        res = pipe(Image.fromarray(cv2.cvtColor(ext, cv2.COLOR_BGR2RGB)))
        disp = np.array(res["predicted_depth"], dtype=np.float32)
        disp = cv2.resize(disp, (ext.shape[1], H), interpolation=cv2.INTER_CUBIC)[:, pad:pad + W]
        # disco de papel: el mismo casquete que tapa a quien lleva la camara
        sil = cv2.imread(os.path.join(parche_suelo.SILUETA, n + ".png"), cv2.IMREAD_GRAYSCALE)
        rho, el, az = parche_suelo.casquete(sil, 0.0)
        c = parche_suelo.vec(math.radians(az), math.radians(el))
        d = parche_suelo.vec(lon, lat)
        en_disco = np.degrees(np.arccos(np.clip(d @ c, -1, 1))) <= rho + 2
        piso = ALTURA / np.sin(np.clip(-lat, 0.02, None))
        m = (lat > np.radians(-50)) & (lat < np.radians(-20)) & ~en_disco
        x, y = disp[m], 1.0 / piso[m]
        a, b = np.polyfit(x, y, 1)
        for _ in range(2):
            r = np.abs(a * x + b - y)
            k = r < np.median(r) * 2
            a, b = np.polyfit(x[k], y[k], 1)
        inv = a * disp + b
        z = np.where(inv > 1.0 / ZMAX, 1.0 / np.maximum(inv, 1e-6), ZMAX)
        z = np.clip(z, ZMIN, ZMAX)
        abajo = en_disco | (lat < np.radians(-50))
        z = np.where(abajo, np.clip(piso, ZMIN, ZMAX), z)
        z = cv2.medianBlur(z.astype(np.float32), 5)
        z = cv2.resize(z, (1024, 512), interpolation=cv2.INTER_AREA)
        os.makedirs(os.path.join(salida, n), exist_ok=True)
        # 8 bits en escala logaritmica: v = 255 * ln(z / 0,8) / ln(60 / 0,8); cada nivel es un 1,7 % de distancia
        v = np.round(255 * np.log(z / ZMIN) / np.log(ZMAX / ZMIN))
        cv2.imwrite(os.path.join(salida, n, "prof.png"), np.clip(v, 0, 255).astype(np.uint8))
        vis = cv2.applyColorMap((255 * (1 - np.log(z / ZMIN) / np.log(ZMAX / ZMIN))).astype(np.uint8), cv2.COLORMAP_TURBO)
        cv2.imwrite(os.path.join("E:/SenderoV2/prof_control", n + ".jpg"),
                    np.vstack([cv2.resize(im, (1024, 512)), vis]))
        print(n, "a=%.4f b=%.4f" % (a, b), "z mediana %.1f m, suelo usado %d px" % (float(np.median(z)), int(m.sum())), flush=True)
    print("PROFUNDIDAD_LISTA", flush=True)


if __name__ == "__main__":
    main()
