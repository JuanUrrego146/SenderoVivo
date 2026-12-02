"""Redondea la cabeza de la malla original antes de ponerle plumas.

Algunas cabezas de los modelos originales son, vistas de frente, una caja angosta: costados paralelos,
coronilla plana y esquinas marcadas. Las plumas siguen esa forma y la cabeza se ve cuadrada. Aqui cada
rebanada de la cabeza, perpendicular al eje nuca -> pico, se acerca a una elipse con el mismo ancho y el
mismo alto (o un poco mas ancha si k_ancho > 1). El pico no se mueve; los ojos se trasladan con la piel
que los rodea para no hundirse ni salirse; el cuello hace la transicion.
"""
import numpy as np

import sv_aves
from sv_aves import _norm, suave


# Por especie: fuerza del redondeo y ensanche. El ensanche lleva la seccion de la cabeza (ancho entre alto,
# medida en la malla original) hacia 0,95: aguililla 0,85, golondrina 0,79, atlapetes 0,77, saltapared 0,85,
# vireo 0,80; el tucan (0,76) no se ensancha porque su cabeza alta acompana el pico.
CABEZAS = {
    "aguililla": dict(fuerza=0.95, k_ancho=1.25, k_alto=1.06),
    "golondrina": dict(fuerza=0.85, k_ancho=1.22),
    "nuca": dict(fuerza=0.85, k_ancho=1.2),
    "saltapared": dict(fuerza=0.85, k_ancho=1.12),
    "vireo": dict(fuerza=0.85, k_ancho=1.18),
}
CABEZA_COMUN = dict(fuerza=0.85, k_ancho=1.0)


def redondear_cabeza(ave, fuerza=0.7, k_ancho=1.0, k_alto=1.0, n_rebanadas=14):
    co = ave.co
    f = _norm(np.asarray(ave.f_cab, np.float64))
    X = _norm(np.asarray(ave.X, np.float64))
    X = _norm(X - (X @ f) * f)
    u = _norm(np.cross(f, X))
    if u @ np.asarray(ave.u_cab) < 0:
        u = -u
    C = np.asarray(ave.C_cab, np.float64)
    w_cab = ave.peso(list(sv_aves.CABEZA))
    piel = ave.v_piel & ~ave.v_pico & ~ave.v_ojo
    rel = co - C
    t = rel @ f
    x = rel @ X
    y = rel @ u
    R = ave.R_cab
    # el pico empieza en pico_base (distancia desde el centro de la cabeza a lo largo de f)
    t_pico = ave.pico_base
    sel = piel & (w_cab > 0.3) & (t < t_pico)
    if sel.sum() < 30:
        return {"movidos": 0}
    # perfil por rebanadas: medio ancho y alto arriba/abajo del eje, suavizados
    t_min, t_max = np.percentile(t[sel], 2), np.percentile(t[sel], 98)
    bordes = np.linspace(t_min, t_max, n_rebanadas + 1)
    tc, ancho, arriba, abajo, cx, cy = [], [], [], [], [], []
    for i in range(n_rebanadas):
        m = sel & (t >= bordes[i]) & (t < bordes[i + 1])
        if m.sum() < 6:
            continue
        xc = 0.0                                   # la cabeza es simetrica: el eje lateral pasa por x = 0
        ym = 0.5 * (np.percentile(y[m], 97) + np.percentile(y[m], 3))
        tc.append(0.5 * (bordes[i] + bordes[i + 1]))
        ancho.append(np.percentile(np.abs(x[m] - xc), 97))
        arriba.append(np.percentile(y[m] - ym, 97))
        abajo.append(-np.percentile(y[m] - ym, 3))
        cx.append(xc)
        cy.append(ym)
    tc = np.array(tc)

    def perfil(v):
        v = np.array(v)
        if len(v) >= 3:
            v = np.convolve(np.pad(v, 1, mode="edge"), np.ones(3) / 3, mode="valid")
        return np.interp(t, tc, v)

    A = perfil(ancho) * k_ancho
    Bu, Bd = perfil(arriba) * k_alto, perfil(abajo)
    Ym = perfil(cy)
    dx, dy = x, y - Ym
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    B = np.where(dy >= 0, Bu, Bd)
    r_el = 1.0 / np.sqrt((np.cos(ang) / np.maximum(A, 1e-9)) ** 2 + (np.sin(ang) / np.maximum(B, 1e-9)) ** 2)
    # peso: cabeza plena, se apaga hacia el cuello y hacia la base del pico
    w = fuerza * suave(0.3, 0.75, w_cab)
    w = w * (1 - suave(t_pico - 0.45 * R, t_pico - 0.05 * R, t))
    w = w * sel
    # alrededor de cada ojo la piel se mueve poco, para que el ojo no quede hundido bajo la ceja
    if ave.v_ojo.any():
        for lado in (1.0, -1.0):
            ojo = ave.v_ojo & (np.sign(x) == lado)
            if ojo.any():
                d = np.linalg.norm(co - co[ojo].mean(0), axis=1) / max(ave.ojo_r, 1e-6)
                w = w * (0.25 + 0.75 * suave(1.4, 3.2, d))
    r_nuevo = r + w * (r_el - r)
    k = np.where(r > 1e-9, r_nuevo / np.maximum(r, 1e-9), 1.0)
    nuevo_x = dx * k
    nuevo_y = dy * k + Ym
    desp = (nuevo_x - x)[:, None] * X[None, :] + (nuevo_y - y)[:, None] * u[None, :]
    # los ojos se trasladan con el promedio de la piel que los rodea
    if ave.v_ojo.any():
        for lado in (1.0, -1.0):
            ojo = ave.v_ojo & (np.sign(x) == lado)
            if not ojo.any():
                continue
            c_ojo = co[ojo].mean(0)
            d = np.linalg.norm(co - c_ojo, axis=1)
            vecinos = sel & (d < 2.2 * max(ave.ojo_r, 1e-6))
            if vecinos.sum():
                desp[ojo] = desp[vecinos].mean(0)
    ave.co = co + desp
    mov = np.linalg.norm(desp, axis=1)
    return {"movidos": int((mov > 0.02 * R).sum()), "desp_max_R": round(float(mov.max() / R), 3),
            "ancho_medio_R": round(float(np.mean(ancho) / R), 3), "alto_medio_R": round(float((np.mean(arriba) + np.mean(abajo)) / R), 3)}
