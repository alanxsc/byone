#!/usr/bin/env python3
"""W03 — Logo de Savage transparente.

Toma la captura del logo, la deja en blanco puro con fondo transparente y
genera dos SVG (blanco y negro) más dos PNG de respaldo.

Uso:  python herramientas/logo.py
"""

from pathlib import Path

import numpy as np
import potrace
from PIL import Image

RAIZ = Path(__file__).resolve().parents[1]
ORIGEN = Path(
    r"C:\Users\HP\Desktop\Obsidian\video byone\14 Web Savage\adjuntos\logo-savage-original.png"
)
SALIDA = RAIZ / "img"

UMBRAL = 128        # gris > 128 = logo
MARGEN = 8          # px de margen al recortar
ESCALA = 4          # alisado antes de vectorizar
ANCHO_PNG = 1600    # ancho de los PNG de respaldo
BLANCO = "#ffffff"
NEGRO = "#0c0a09"


def mascara_alisada():
    """Gris → umbral → recorte con margen → escala ×4 (LANCZOS)."""
    gris = np.array(Image.open(ORIGEN).convert("L"))
    binaria = gris > UMBRAL

    ys, xs = np.nonzero(binaria)
    caja = (
        max(0, int(xs.min()) - MARGEN),
        max(0, int(ys.min()) - MARGEN),
        min(gris.shape[1], int(xs.max()) + 1 + MARGEN),
        min(gris.shape[0], int(ys.max()) + 1 + MARGEN),
    )
    trozo = binaria[caja[1]:caja[3], caja[0]:caja[2]]

    suave = Image.fromarray(trozo.astype("uint8") * 255)
    suave = suave.resize(
        (trozo.shape[1] * ESCALA, trozo.shape[0] * ESCALA), Image.LANCZOS
    )
    return np.array(suave)


def _entero(valor):
    return int(round(valor))


def vectorizar(grande):
    """Potrace sobre la máscara alisizada → trazado en coordenadas relativas.

    potracer invierte la imagen que recibe, así que se le pasa el negativo de
    la máscara para que el logo quede como figura rellena.
    """
    trazo = potrace.Bitmap(~(grande > UMBRAL)).trace(turdsize=4, alphamax=1.0)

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

    xy = [(_entero(x), _entero(y)) for x, y in puntos]
    x0 = min(p[0] for p in xy)
    y0 = min(p[1] for p in xy)
    x1 = max(p[0] for p in xy)
    y1 = max(p[1] for p in xy)

    # trazado con el dibujo movido al origen del viewBox, números enteros y
    # comandos relativos (mucho más cortos); la Z devuelve el punto actual al
    # inicio de la subfigura, como manda el formato SVG
    partes = []
    cx = cy = 0
    for curva in trazo:
        sx = _entero(curva.start_point.x) - x0
        sy = _entero(curva.start_point.y) - y0
        if partes:
            partes.append("m%d %d" % (sx - cx, sy - cy))
        else:
            partes.append("M%d %d" % (sx, sy))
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
                rx = _entero(punto.x) - x0
                ry = _entero(punto.y) - y0
                if encadenar:
                    salto.append("%d %d" % (rx - cx, ry - cy))
                else:
                    salto.append("%d %d" % (rx - bx, ry - by))
                cx, cy = rx, ry
            partes.append(letra + " ".join(salto))
        partes.append("Z")
        cx, cy = sx, sy

    return " ".join(partes), (x0, y0, x1 - x0, y1 - y0)


def svg(d, medida, relleno):
    w, h = medida
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" '
        'role="img"><title>Savage</title><path fill="%s" d="%s"/></svg>\n'
        % (w, h, relleno, d)
    )


def png(grande, x0, y0, medida, color, destino):
    w, h = medida
    alfa = Image.fromarray(grande).crop((x0, y0, x0 + w, y0 + h))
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
    (SALIDA / "logo-savage-blanco.svg").write_text(
        svg(d, medida, BLANCO), encoding="utf-8"
    )
    (SALIDA / "logo-savage-negro.svg").write_text(
        svg(d, medida, NEGRO), encoding="utf-8"
    )

    blanco = tuple(int(BLANCO[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
    negro = tuple(int(NEGRO[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
    png(grande, x0, y0, medida, blanco, SALIDA / "logo-savage-blanco.png")
    png(grande, x0, y0, medida, negro, SALIDA / "logo-savage-negro.png")

    print("viewBox: 0 0 %d %d  (proporción %.3f)" % (w, h, w / h))


if __name__ == "__main__":
    main()
