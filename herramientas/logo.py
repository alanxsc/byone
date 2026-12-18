#!/usr/bin/env python3
"""W03b — Logo de Savage transparente y sin dientes de sierra.

Toma la captura del logo, la escala en gris ×8 con desenfoque gaussiano antes
del umbral para fundir los escalones, vectoriza con potracer y genera dos SVG
(blanco y negro) más dos PNG de respaldo.

Uso:  python herramientas/logo.py
"""

from pathlib import Path

import numpy as np
import potrace
from PIL import Image, ImageFilter

RAIZ = Path(__file__).resolve().parents[1]
ORIGEN = Path(
    r"C:\Users\HP\Desktop\Obsidian\video byone\14 Web Savage\adjuntos\logo-savage-original.png"
)
SALIDA = RAIZ / "img"

UMBRAL = 128        # gris > 128 = logo
MARGEN = 8          # px de margen al recortar
ESCALA = 8          # ampliación en gris antes de desenfocar y umbralizar
RADIO_BLUR = 7.0    # desenfoque gaussiano (px a escala ×8) para fundir escalones
ANCHO_PNG = 1600    # ancho de los PNG de respaldo
BLANCO = "#ffffff"
NEGRO = "#0c0a09"


def mascara_alisada():
    """Gris → recorte con margen → escala ×8 (LANCZOS) → desenfoque gaussiano."""
    gris = np.array(Image.open(ORIGEN).convert("L"))
    binaria = gris > UMBRAL

    ys, xs = np.nonzero(binaria)
    caja = (
        max(0, int(xs.min()) - MARGEN),
        max(0, int(ys.min()) - MARGEN),
        min(gris.shape[1], int(xs.max()) + 1 + MARGEN),
        min(gris.shape[0], int(ys.max()) + 1 + MARGEN),
    )
    trozo = gris[caja[1]:caja[3], caja[0]:caja[2]]

    suave = Image.fromarray(trozo)
    suave = suave.resize(
        (trozo.shape[1] * ESCALA, trozo.shape[0] * ESCALA), Image.LANCZOS
    )
    suave = suave.filter(ImageFilter.GaussianBlur(radius=RADIO_BLUR))
    return np.array(suave)


def _redondear(valor):
    return round(float(valor), 1)


def _fmt(valor):
    v = round(float(valor), 1)
    if v == 0:
        return "0"
    if v == int(v):
        return str(int(v))
    return "%.1f" % v


def vectorizar(grande):
    """Potrace sobre la máscara umbralizada → trazado en coordenadas relativas.

    potracer invierte la imagen que recibe, así que se le pasa el negativo de
    la máscara para que el logo quede como figura rellena.
    """
    trazo = potrace.Bitmap(~(grande > UMBRAL)).trace(
        turdsize=50,
        alphamax=1.25,
        opticurve=True,
        opttolerance=0.4,
    )

    puntos = []
    for curva in trazo:
        puntos.append((curva.start_point.x, curva.start_point.y))
        for seg in curva:
            puntos.append((seg.end_point.x, seg.end_point.y))
            if seg.is_corner:
                puntos.append((seg.c.x, seg.c.y))
            else:
                puntos.append((seg.c1.x, seg.c1.y))
                puntos.append((seg.c2.x, seg.c2.y))

    xy = [(_redondear(x), _redondear(y)) for x, y in puntos]
    x0 = min(p[0] for p in xy)
    y0 = min(p[1] for p in xy)
    x1 = max(p[0] for p in xy)
    y1 = max(p[1] for p in xy)

    # trazado con el dibujo movido al origen del viewBox, coordenadas a 1
    # decimal y comandos relativos; la Z devuelve el punto actual al inicio
    partes = []
    cx = cy = 0.0
    for curva in trazo:
        sx = _redondear(curva.start_point.x - x0)
        sy = _redondear(curva.start_point.y - y0)
        if partes:
            partes.append("m%s %s" % (_fmt(sx - cx), _fmt(sy - cy)))
        else:
            partes.append("M%s %s" % (_fmt(sx), _fmt(sy)))
        cx, cy = sx, sy
        for seg in curva:
            if seg.is_corner:
                # el segundo par de la «l» es un lineto implícito: se encadena
                letra, puntos_seg, encadenar = "l", [seg.c, seg.end_point], True
            else:
                letra, puntos_seg, encadenar = "c", [seg.c1, seg.c2, seg.end_point], False
            bx, by = cx, cy
            salto = []
            for punto in puntos_seg:
                rx = _redondear(punto.x - x0)
                ry = _redondear(punto.y - y0)
                if encadenar:
                    salto.append("%s %s" % (_fmt(rx - cx), _fmt(ry - cy)))
                else:
                    salto.append("%s %s" % (_fmt(rx - bx), _fmt(ry - by)))
                cx, cy = rx, ry
            partes.append(letra + " ".join(salto))
        partes.append("Z")
        cx, cy = sx, sy

    return " ".join(partes), (x0, y0, _redondear(x1 - x0), _redondear(y1 - y0))


def svg(d, medida, relleno):
    w, h = medida
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %s %s" '
        'role="img"><title>Savage</title><path fill="%s" d="%s"/></svg>\n'
        % (_fmt(w), _fmt(h), relleno, d)
    )


def png(grande, x0, y0, medida, color, destino):
    w, h = medida
    mascara = (grande > UMBRAL).astype("uint8") * 255
    alfa = Image.fromarray(mascara).crop(
        (int(round(x0)), int(round(y0)), int(round(x0 + w)), int(round(y0 + h)))
    )
    alto = max(1, int(round(alfa.height * ANCHO_PNG / alfa.width)))
    alfa = alfa.resize((ANCHO_PNG, alto), Image.LANCZOS)

    base = Image.new("RGBA", alfa.size, color)
    base.putalpha(alfa)
    base.save(destino)


def main():
    grande = mascara_alisada()
    d, (x0, y0, w, h) = vectorizar(grande)
    medida = (w, h)

    SALIDA.mkdir(exist_ok=True)
    svg_blanco = SALIDA / "logo-savage-blanco.svg"
    svg_negro = SALIDA / "logo-savage-negro.svg"
    svg_blanco.write_text(svg(d, medida, BLANCO), encoding="utf-8")
    svg_negro.write_text(svg(d, medida, NEGRO), encoding="utf-8")

    blanco = tuple(int(BLANCO[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
    negro = tuple(int(NEGRO[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
    png(grande, x0, y0, medida, blanco, SALIDA / "logo-savage-blanco.png")
    png(grande, x0, y0, medida, negro, SALIDA / "logo-savage-negro.png")

    print(
        "viewBox: 0 0 %s %s  (proporción %.3f)  SVG: %.1f KB"
        % (_fmt(w), _fmt(h), w / h, svg_negro.stat().st_size / 1024)
    )


if __name__ == "__main__":
    main()
