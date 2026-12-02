"""Primeros planos de la cabeza de cada ave publicada, para revisar su forma."""
import os

import bpy
import numpy as np
from mathutils import Vector

import sv_lib

SCR = r"E:\ClaudeTemp\claude\1d82606a99220e72\af0b57c4-5acf-4596-b278-a4407eb795ee\scratchpad\real"


def cabeza(ruta, prefijo, vistas=((20, 8), (90, 5)), cuadro=40, k_radio=2.6, res=420):
    sv_lib.limpiar()
    objs = sv_lib.importar_glb(ruta)
    arm = next(o for o in objs if o.type == 'ARMATURE')
    arm.data.pose_position = 'POSE'
    sc = bpy.context.scene
    cam = sv_lib.montar_estudio(res=res, muestras=16)
    sc.frame_set(cuadro)
    bpy.context.view_layer.update()
    pb = arm.pose.bones
    h = arm.matrix_world @ pb["Head_M"].head
    he = arm.matrix_world @ pb["HeadEnd_M"].head if "HeadEnd_M" in pb else h
    radio = max((he - h).length * k_radio, 1e-4)
    centro = (h + he) * 0.5
    rutas = []
    for k, (az, el) in enumerate(vistas):
        sv_lib.encuadrar(cam, az, el, 1.0, centro=centro, radio=radio)
        sc.render.filepath = os.path.join(SCR, "{}_{}.png".format(prefijo, k))
        bpy.ops.render.render(write_still=True)
        rutas.append(sc.render.filepath)
    return rutas
