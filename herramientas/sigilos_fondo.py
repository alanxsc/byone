#!/usr/bin/env python3
"""W17a — Generador de piezas cybersigilism para el fondo de Savage Bolivia.

Produce en img/sigilos/fondo/:
  - textura-tinta.svg  (900×900, mosaico sin costuras, #151514, opacidad 0.08–0.16)
  - textura-luz.svg    (900×900, mosaico sin costuras, #f4f2ef, opacidad 0.05–0.10)
  - sigilo-fondo-1.svg (halo/corona de espinas circular con hueco al centro, ≈ 1:1)
  - sigilo-fondo-2.svg (espina dorsal vertical larga con púas curvas, ≈ 1:4)
  - sigilo-fondo-3.svg (alas tribales anchas en el lenguaje del logo, ≈ 3:1)
  - sigilo-fondo-4.svg (estrella cyber de 4 puntas con arcos de espinas, ≈ 1:1)
  - sigilo-fondo-5.svg (alambre de púas ondulado horizontal, ≈ 6:1)

Uso:  python herramientas/sigilos_fondo.py
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
import potrace

RAIZ = Path(__file__).resolve().parents[1]
SALIDA = RAIZ / "img" / "sigilos" / "fondo"


# ---------------------------------------------------------------------------
# Utilidades de formato SVG
# ---------------------------------------------------------------------------

def _fmt(valor: float) -> str:
    v = round(float(valor), 1)
    if v == 0:
        return "0"
    if v == int(v):
        return str(int(v))
    return f"{v:.1f}"


def _redondear(valor: float) -> float:
    return round(float(valor), 1)


# ---------------------------------------------------------------------------
# Motor de escultura SDF para siluetas cybersigilism
# ---------------------------------------------------------------------------

class LienzoSDF:
    """Campo de distancia con signo para esculpir curvas orgánicas simétricas.

    Evalúa la mitad izquierda en alta resolución (incluyendo reflejos cercanos
    al eje para empalmes suaves sin costura) y luego refleja exactamente hacia
    la derecha antes de vectorizar con potrace.
    """

    def __init__(self, ancho: int, alto: int):
        self.ancho = ancho
        self.alto = alto
        self.cx = ancho / 2.0
        self.mitad = ancho // 2
        self.d = np.full((alto, self.mitad), 1e4, dtype=np.float32)

    def _caja(self, xs, ys, margen: float):
        x0 = max(0, int(math.floor(float(np.min(xs)) - margen)))
        x1 = min(self.mitad, int(math.ceil(float(np.max(xs)) + margen)) + 1)
        y0 = max(0, int(math.floor(float(np.min(ys)) - margen)))
        y1 = min(self.alto, int(math.ceil(float(np.max(ys)) + margen)) + 1)
        return x0, x1, y0, y1

    def _mezclar_union(self, d_local: np.ndarray, x0: int, x1: int, y0: int, y1: int, k: float):
        sub = self.d[y0:y1, x0:x1]
        if k <= 0.0:
            np.minimum(sub, d_local, out=sub)
        else:
            # Unión suave polinómica: crea membranas cóncavas estilo cromo líquido
            h = np.clip(0.5 + 0.5 * (d_local - sub) / k, 0.0, 1.0)
            self.d[y0:y1, x0:x1] = d_local * (1.0 - h) + sub * h - k * h * (1.0 - h)

    def _mezclar_resta(self, d_local: np.ndarray, x0: int, x1: int, y0: int, y1: int, k: float):
        sub = self.d[y0:y1, x0:x1]
        if k <= 0.0:
            np.maximum(sub, -d_local, out=sub)
        else:
            h = np.clip(0.5 - 0.5 * (sub + d_local) / k, 0.0, 1.0)
            self.d[y0:y1, x0:x1] = sub * (1.0 - h) + (-d_local) * h + k * h * (1.0 - h)

    @staticmethod
    def _eval_bezier(pts: list[tuple[float, float]], n: int):
        t = np.linspace(0.0, 1.0, n, dtype=np.float32)
        u = 1.0 - t
        if len(pts) == 4:
            p0, p1, p2, p3 = pts
            xs = u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0]
            ys = u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1]
        elif len(pts) == 3:
            p0, p1, p2 = pts
            xs = u**2 * p0[0] + 2 * u * t * p1[0] + t**2 * p2[0]
            ys = u**2 * p0[1] + 2 * u * t * p1[1] + t**2 * p2[1]
        else:
            raise ValueError("La curva requiere 3 o 4 puntos de control.")
        return t, xs, ys

    def _sdf_cinta(
        self,
        pts: list[tuple[float, float]],
        r_fn,
        asim_fn=None,
        n: int = 60,
        margen_extra: float = 0.0,
    ):
        """SDF de cinta caligráfica con grosor modulado y puntas en aguja."""
        t, xs, ys = self._eval_bezier(pts, n)
        rs = np.maximum(np.asarray(r_fn(t), dtype=np.float32), 0.0)

        if asim_fn is not None:
            dx = np.gradient(xs)
            dy = np.gradient(ys)
            norm = np.hypot(dx, dy) + 1e-6
            nx, ny = -dy / norm, dx / norm
            desp = np.asarray(asim_fn(t), dtype=np.float32)
            xs = xs + nx * desp
            ys = ys + ny * desp

        r_max = float(np.max(rs))
        x0, x1, y0, y1 = self._caja(xs, ys, r_max + margen_extra + 4.0)
        if x0 >= x1 or y0 >= y1:
            return None

        gx = np.arange(x0, x1, dtype=np.float32)[None, :]
        gy = np.arange(y0, y1, dtype=np.float32)[:, None]

        d_min = np.full((y1 - y0, x1 - x0), 1e4, dtype=np.float32)
        for i in range(n - 1):
            ax, ay = float(xs[i]), float(ys[i])
            bx, by = float(xs[i + 1]), float(ys[i + 1])
            ra, rb = float(rs[i]), float(rs[i + 1])
            bax, bay = bx - ax, by - ay
            l2 = bax * bax + bay * bay
            if l2 < 1e-6:
                continue
            pax = gx - ax
            pay = gy - ay
            h = np.clip((pax * bax + pay * bay) / l2, 0.0, 1.0)
            dist = np.hypot(pax - bax * h, pay - bay * h) - (ra + (rb - ra) * h)
            np.minimum(d_min, dist, out=d_min)

        return d_min, x0, x1, y0, y1

    def trazo(
        self,
        pts: list[tuple[float, float]],
        r_fn,
        k: float = 16.0,
        asim_fn=None,
        n: int = 60,
        espejar_cruce: bool = True,
    ):
        """Añade un trazo orgánico y, si toca el eje, funde suavemente su reflejo."""
        res = self._sdf_cinta(pts, r_fn, asim_fn=asim_fn, n=n, margen_extra=k + 4.0)
        if res is not None:
            d_loc, x0, x1, y0, y1 = res
            self._mezclar_union(d_loc, x0, x1, y0, y1, k)

        if espejar_cruce:
            xs_raw = [p[0] for p in pts]
            if max(xs_raw) > self.cx - (k + 120.0):
                pts_r = [(self.ancho - p[0], p[1]) for p in pts]
                asim_r = (lambda t: -np.asarray(asim_fn(t), dtype=np.float32)) if asim_fn else None
                res_r = self._sdf_cinta(pts_r, r_fn, asim_fn=asim_r, n=n, margen_extra=k + 4.0)
                if res_r is not None:
                    d_loc, x0, x1, y0, y1 = res_r
                    self._mezclar_union(d_loc, x0, x1, y0, y1, k)

    def muesca_elipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        angulo_deg: float = 0.0,
        k: float = 0.0,
        espejar_cruce: bool = True,
    ):
        """Talla una mordida cóncava suave en el filo de una curva (estilo logo Savage)."""
        pares = [(cx, angulo_deg)]
        if espejar_cruce and cx > self.cx - max(rx, ry) - k - 20:
            pares.append((self.ancho - cx, -angulo_deg))
        for ox, ang in pares:
            rmax = max(rx, ry) + k + 6.0
            x0, x1, y0, y1 = self._caja([ox], [cy], rmax)
            if x0 >= x1 or y0 >= y1:
                continue
            gx = np.arange(x0, x1, dtype=np.float32)[None, :] - ox
            gy = np.arange(y0, y1, dtype=np.float32)[:, None] - cy
            rad = math.radians(ang)
            ca, sa = math.cos(rad), math.sin(rad)
            u = gx * ca + gy * sa
            v = -gx * sa + gy * ca
            k0 = np.hypot(u / rx, v / ry)
            k1 = np.hypot(u / (rx * rx), v / (ry * ry))
            d_el = k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)
            self._mezclar_resta(d_el, x0, x1, y0, y1, k)

    def calado_ojiva(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        angulo_deg: float = 0.0,
        espejar_cruce: bool = False,
    ):
        """Talla un ojal gótico puntiagudo (vesica piscis) con extremos en aguja."""
        pares = [(cx, angulo_deg)]
        if espejar_cruce and cx > self.cx - max(rx, ry) - 20:
            pares.append((self.ancho - cx, -angulo_deg))
        for ox, ang in pares:
            rmax = max(rx, ry) + 6.0
            x0, x1, y0, y1 = self._caja([ox], [cy], rmax)
            if x0 >= x1 or y0 >= y1:
                continue
            gx = np.arange(x0, x1, dtype=np.float32)[None, :] - ox
            gy = np.arange(y0, y1, dtype=np.float32)[:, None] - cy
            rad = math.radians(ang)
            ca, sa = math.cos(rad), math.sin(rad)
            u = gx * ca + gy * sa
            v = -gx * sa + gy * ca
            # Intersección de dos círculos que se cortan en (0, ±ry) con semiancho rx
            R = (ry * ry + rx * rx) / max(2.0 * rx, 1e-4)
            desp = R - rx
            d1 = np.hypot(u - desp, v) - R
            d2 = np.hypot(u + desp, v) - R
            d_oj = np.maximum(d1, d2)
            self._mezclar_resta(d_oj, x0, x1, y0, y1, 0.0)

    def calado_curvo(
        self,
        pts: list[tuple[float, float]],
        r_fn,
        k: float = 0.0,
        n: int = 40,
        espejar_cruce: bool = True,
    ):
        """Talla una hendidura curva afilada en ambos extremos dentro de una zona ancha."""
        res = self._sdf_cinta(pts, r_fn, n=n, margen_extra=k + 4.0)
        if res is not None:
            d_loc, x0, x1, y0, y1 = res
            self._mezclar_resta(d_loc, x0, x1, y0, y1, k)
        if espejar_cruce:
            xs_raw = [p[0] for p in pts]
            if max(xs_raw) > self.cx - (k + 80.0):
                pts_r = [(self.ancho - p[0], p[1]) for p in pts]
                res_r = self._sdf_cinta(pts_r, r_fn, n=n, margen_extra=k + 4.0)
                if res_r is not None:
                    d_loc, x0, x1, y0, y1 = res_r
                    self._mezclar_resta(d_loc, x0, x1, y0, y1, k)

    def mascara_completa(self) -> np.ndarray:
        """Refleja la mitad izquierda exactamente hacia la derecha."""
        izquierda = self.d <= 0.0
        derecha = izquierda[:, ::-1]
        if self.ancho % 2 == 1:
            centro = izquierda[:, -1:]
            return np.concatenate([izquierda, centro, derecha], axis=1)
        return np.concatenate([izquierda, derecha], axis=1)


# ---------------------------------------------------------------------------
# Perfiles de grosor caligráfico
# ---------------------------------------------------------------------------

def perfil_cuerno(r_base: float, r_pico: float = 0.0, t_pico: float = 0.22, p_punta: float = 1.38):
    """Cuerno tribal: nace firme, modula el lomo y termina en aguja fina."""
    def fn(t):
        t = np.asarray(t, dtype=np.float32)
        if r_pico > 0.0:
            subida = np.clip(t / max(t_pico, 1e-4), 0.0, 1.0)
            bajada = np.clip((1.0 - t) / max(1.0 - t_pico, 1e-4), 0.0, 1.0)
            return np.where(
                t < t_pico,
                r_base + (r_pico - r_base) * np.sin(subida * math.pi * 0.5),
                r_pico * (bajada ** p_punta),
            )
        return r_base * ((1.0 - t) ** p_punta)
    return fn


def perfil_aguja_doble(r_max: float, t_pico: float = 0.5, p_ini: float = 1.28, p_fin: float = 1.28):
    """Medialuna / hoja afilada en ambos extremos (t=0 y t=1 llegan a 0)."""
    def fn(t):
        t = np.asarray(t, dtype=np.float32)
        a = np.clip(t / max(t_pico, 1e-4), 0.0, 1.0)
        b = np.clip((1.0 - t) / max(1.0 - t_pico, 1e-4), 0.0, 1.0)
        return r_max * np.where(t < t_pico, a ** p_ini, b ** p_fin)
    return fn


def perfil_cinta_ondulada(
    r_min: float,
    r_max: float,
    ciclos: float = 1.5,
    fase: float = 0.0,
    punta_ini: bool = False,
    punta_fin: bool = False,
):
    """Cinta viva de grosor variable que respira a lo largo del recorrido."""
    def fn(t):
        t = np.asarray(t, dtype=np.float32)
        onda = 0.5 + 0.5 * np.sin(2.0 * math.pi * ciclos * t + fase)
        r = r_min + (r_max - r_min) * (onda ** 1.15)
        if punta_ini:
            r = r * np.clip(t / 0.22, 0.0, 1.0) ** 1.25
        if punta_fin:
            r = r * np.clip((1.0 - t) / 0.24, 0.0, 1.0) ** 1.3
        return r
    return fn


# ---------------------------------------------------------------------------
# Vectorización con potrace (mismo pipeline limpio que herramientas/logo.py)
# ---------------------------------------------------------------------------

def vectorizar_mascara(
    mascara: np.ndarray,
    escala_salida: float = 1.0,
    turdsize: int = 18,
    alphamax: float = 1.0,
    opttolerance: float = 0.35,
):
    """Convierte la máscara booleana en un único path SVG con viewBox ajustado."""
    trazo = potrace.Bitmap(~mascara).trace(
        turdsize=turdsize,
        alphamax=alphamax,
        opticurve=True,
        opttolerance=opttolerance,
    )

    puntos = []
    for curva in trazo:
        puntos.append((curva.start_point.x * escala_salida, curva.start_point.y * escala_salida))
        for seg in curva:
            puntos.append((seg.end_point.x * escala_salida, seg.end_point.y * escala_salida))
            if seg.is_corner:
                puntos.append((seg.c.x * escala_salida, seg.c.y * escala_salida))
            else:
                puntos.append((seg.c1.x * escala_salida, seg.c1.y * escala_salida))
                puntos.append((seg.c2.x * escala_salida, seg.c2.y * escala_salida))

    xy = [(_redondear(x), _redondear(y)) for x, y in puntos]
    x0 = min(p[0] for p in xy)
    y0 = min(p[1] for p in xy)
    x1 = max(p[0] for p in xy)
    y1 = max(p[1] for p in xy)
    w = _redondear(x1 - x0)
    h = _redondear(y1 - y0)

    partes = []
    cx = cy = 0.0
    for curva in trazo:
        sx = _redondear(curva.start_point.x * escala_salida - x0)
        sy = _redondear(curva.start_point.y * escala_salida - y0)
        if partes:
            partes.append(f"m{_fmt(sx - cx)} {_fmt(sy - cy)}")
        else:
            partes.append(f"M{_fmt(sx)} {_fmt(sy)}")
        cx, cy = sx, sy
        for seg in curva:
            if seg.is_corner:
                letra, puntos_seg, encadenar = "l", [seg.c, seg.end_point], True
            else:
                letra, puntos_seg, encadenar = "c", [seg.c1, seg.c2, seg.end_point], False
            bx, by = cx, cy
            salto = []
            for punto in puntos_seg:
                rx = _redondear(punto.x * escala_salida - x0)
                ry = _redondear(punto.y * escala_salida - y0)
                if encadenar:
                    salto.append(f"{_fmt(rx - cx)} {_fmt(ry - cy)}")
                else:
                    salto.append(f"{_fmt(rx - bx)} {_fmt(ry - by)}")
                cx, cy = rx, ry
            partes.append(letra + " ".join(salto))
        partes.append("Z")
        cx, cy = sx, sy

    return " ".join(partes), (w, h)


def guardar_sigilo_svg(nombre: str, comentario: str, d: str, medida: tuple[float, float]) -> Path:
    w, h = medida
    contenido = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {_fmt(w)} {_fmt(h)}" '
        f'aria-hidden="true" focusable="false">\n'
        f'  <!-- {comentario} -->\n'
        f'  <path fill="#000" d="{d}"/>\n'
        f'</svg>\n'
    )
    ruta = SALIDA / nombre
    ruta.write_text(contenido, encoding="utf-8")
    return ruta


# ---------------------------------------------------------------------------
# Los 5 sigilos grandes de fondo (siluetas rellenas en #000, espejo vertical)
# ---------------------------------------------------------------------------

def construir_sigilo_1() -> np.ndarray:
    """Sigilo 1 — Halo / corona de espinas circular con hueco orgánico al centro (≈ 1:1)."""
    W, H = 1600, 1660
    s = LienzoSDF(W, H)
    cx, cy = W / 2.0, H / 2.0 + 18.0

    # --- Corona superior: cuernos gemelos en S que coronan el halo + aguja central ---
    s.trazo(
        [(cx - 210, cy - 355), (cx - 102, cy - 485), (cx - 58, cy - 635), (cx - 178, cy - 775)],
        perfil_cuerno(26, 38, 0.25, 1.38),
        k=24,
        asim_fn=lambda t: 9 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 50, cy - 395), (cx - 18, cy - 515), (cx - 3, cy - 635), (cx, cy - 755)],
        perfil_cuerno(20, 24, 0.22, 1.48),
        k=20,
    )
    # Puente superior orgánico (ondula sin recortarse artificialmente en óvalo rígido)
    s.trazo(
        [(cx, cy - 392), (cx - 140, cy - 396), (cx - 270, cy - 332), (cx - 365, cy - 195)],
        perfil_cinta_ondulada(12, 26, ciclos=1.2, fase=0.35),
        k=22,
    )

    # --- Dos capas de arcos trenzados en S rodeando el hueco central ---
    # Arco exterior envolvente
    s.trazo(
        [(cx - 235, cy - 432), (cx - 472, cy - 330), (cx - 555, cy - 72), (cx - 462, cy + 178)],
        perfil_aguja_doble(32, 0.46, 0.9, 1.28),
        k=24,
        asim_fn=lambda t: -11 * np.sin(math.pi * t),
    )
    # Arco interior en contracurva (dibuja el contorno vivo del hueco sin molde circular)
    s.trazo(
        [(cx - 355, cy - 235), (cx - 455, cy - 18), (cx - 432, cy + 252), (cx - 228, cy + 422)],
        perfil_aguja_doble(28, 0.50, 0.95, 1.05),
        k=24,
    )
    # Remate inferior en V afilada (lenguaje del sigilo-portal aprobado)
    s.trazo(
        [(cx - 358, cy + 286), (cx - 238, cy + 450), (cx - 98, cy + 542), (cx, cy + 730)],
        perfil_cuerno(28, 36, 0.34, 1.42),
        k=24,
        asim_fn=lambda t: 10 * np.sin(math.pi * t),
    )

    # --- Espinas y guadañas largas brotando tangentes hacia fuera ---
    s.trazo(
        [(cx - 340, cy - 332), (cx - 505, cy - 418), (cx - 618, cy - 492), (cx - 705, cy - 595)],
        perfil_cuerno(23, 27, 0.18, 1.4),
        k=22,
    )
    s.trazo(
        [(cx - 488, cy - 125), (cx - 612, cy - 168), (cx - 682, cy - 268), (cx - 748, cy - 358)],
        perfil_cuerno(20, 24, 0.18, 1.38),
        k=20,
    )
    s.trazo(
        [(cx - 482, cy + 36), (cx - 615, cy + 54), (cx - 702, cy + 128), (cx - 752, cy + 230)],
        perfil_cuerno(21, 25, 0.22, 1.4),
        k=20,
    )
    s.trazo(
        [(cx - 342, cy + 324), (cx - 482, cy + 402), (cx - 572, cy + 505), (cx - 605, cy + 632)],
        perfil_cuerno(22, 26, 0.2, 1.4),
        k=22,
    )
    # Garfio inferior flanqueando el vértice en V
    s.trazo(
        [(cx - 170, cy + 482), (cx - 245, cy + 565), (cx - 282, cy + 638), (cx - 260, cy + 720)],
        perfil_cuerno(18, 20, 0.18, 1.38),
        k=16,
    )
    # Púas internas orgánicas que lamen el borde interior del halo sin invadir el centro
    s.trazo(
        [(cx - 325, cy - 295), (cx - 268, cy - 290), (cx - 224, cy - 256), (cx - 195, cy - 208)],
        perfil_cuerno(14, 16, 0.16, 1.38),
        k=15,
    )
    s.trazo(
        [(cx - 260, cy + 408), (cx - 216, cy + 350), (cx - 188, cy + 292), (cx - 185, cy + 235)],
        perfil_cuerno(15, 17, 0.18, 1.38),
        k=15,
    )
    s.trazo(
        [(cx - 432, cy - 18), (cx - 392, cy + 48), (cx - 365, cy + 108), (cx - 355, cy + 165)],
        perfil_cuerno(12, 14, 0.2, 1.35),
        k=14,
    )

    # --- Medialunas satélite flotantes (aire y energía orbital de ref-02) ---
    s.trazo(
        [(cx - 562, cy - 418), (cx - 648, cy - 294), (cx - 676, cy - 162), (cx - 632, cy - 52)],
        perfil_aguja_doble(14, 0.48, 1.32, 1.32),
        k=0.0,
    )
    s.trazo(
        [(cx - 585, cy + 295), (cx - 554, cy + 398), (cx - 478, cy + 488), (cx - 382, cy + 538)],
        perfil_aguja_doble(13, 0.45, 1.32, 1.32),
        k=0.0,
    )

    # --- Mordidas cóncavas superficiales (crean garfios afilados estilo Savage) ---
    s.muesca_elipse(cx - 168, cy - 580, 48, 28, angulo_deg=-35)
    s.muesca_elipse(cx - 488, cy - 275, 48, 24, angulo_deg=55)
    s.muesca_elipse(cx - 562, cy - 48, 44, 22, angulo_deg=82)
    s.muesca_elipse(cx - 442, cy + 262, 46, 22, angulo_deg=-48)
    s.muesca_elipse(cx - 210, cy + 562, 46, 24, angulo_deg=35)
    # Calados curvos afilados en los flancos anchos
    s.calado_curvo(
        [(cx - 442, cy - 195), (cx - 488, cy - 95), (cx - 492, cy + 20), (cx - 452, cy + 108)],
        perfil_aguja_doble(12, 0.5, 1.3, 1.3),
    )

    return s.mascara_completa()


def construir_sigilo_2() -> np.ndarray:
    """Sigilo 2 — Espina dorsal vertical larga con púas curvas a ambos lados (≈ 1:4)."""
    W, H = 760, 2860
    s = LienzoSDF(W, H)
    cx = W / 2.0

    # --- Columna vertebral sinuosa en 4 tramos con calados góticos puntiagudos ---
    s.trazo(
        [(cx, 85), (cx - 22, 345), (cx - 42, 555), (cx - 8, 760)],
        perfil_aguja_doble(23, 0.56, 1.48, 0.72),
        k=20,
    )
    s.trazo(
        [(cx - 8, 738), (cx - 52, 975), (cx - 48, 1210), (cx - 8, 1445)],
        perfil_cinta_ondulada(12, 26, ciclos=1.0, fase=0.2),
        k=22,
    )
    s.trazo(
        [(cx - 8, 1425), (cx - 50, 1655), (cx - 40, 1895), (cx - 8, 2125)],
        perfil_cinta_ondulada(12, 25, ciclos=1.0, fase=0.4),
        k=22,
    )
    s.trazo(
        [(cx - 8, 2095), (cx - 34, 2295), (cx - 16, 2525), (cx, 2775)],
        perfil_cuerno(22, 27, 0.2, 1.48),
        k=20,
    )

    # --- Progresión dramática de costillas y guadañas de arriba a abajo ---
    # 1. Corona superior: cuernos esbeltos hacia lo alto
    s.trazo(
        [(cx - 24, 525), (cx - 140, 415), (cx - 205, 280), (cx - 172, 132)],
        perfil_cuerno(21, 26, 0.24, 1.4),
        k=22,
        asim_fn=lambda t: 7 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 92, 438), (cx - 190, 458), (cx - 258, 515), (cx - 290, 608)],
        perfil_cuerno(16, 18, 0.2, 1.38),
        k=16,
    )

    # 2. Gran par superior (máxima envergadura, caída en S elegante)
    s.trazo(
        [(cx - 34, 855), (cx - 210, 755), (cx - 318, 915), (cx - 242, 1190)],
        perfil_cuerno(26, 33, 0.26, 1.4),
        k=24,
        asim_fn=lambda t: -9 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 168, 835), (cx - 262, 755), (cx - 316, 675), (cx - 332, 588)],
        perfil_cuerno(16, 19, 0.18, 1.38),
        k=16,
    )
    s.trazo(
        [(cx - 44, 1105), (cx - 146, 1170), (cx - 190, 1272), (cx - 150, 1380)],
        perfil_cuerno(17, 20, 0.2, 1.38),
        k=18,
    )

    # 3. Cintura central: ganchos cruzados tensos
    s.trazo(
        [(cx - 22, 1410), (cx - 178, 1362), (cx - 278, 1292), (cx - 322, 1195)],
        perfil_cuerno(20, 23, 0.22, 1.38),
        k=20,
    )
    s.trazo(
        [(cx - 34, 1525), (cx - 208, 1582), (cx - 302, 1715), (cx - 260, 1925)],
        perfil_cuerno(24, 30, 0.25, 1.4),
        k=22,
        asim_fn=lambda t: 8 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 178, 1625), (cx - 268, 1588), (cx - 322, 1520), (cx - 336, 1442)],
        perfil_cuerno(15, 17, 0.18, 1.38),
        k=15,
    )

    # 4. Alas inferiores + aguijón de remate
    s.trazo(
        [(cx - 30, 1965), (cx - 172, 2030), (cx - 242, 2180), (cx - 200, 2385)],
        perfil_cuerno(21, 26, 0.24, 1.4),
        k=22,
    )
    s.trazo(
        [(cx - 132, 2060), (cx - 216, 2028), (cx - 262, 1978), (cx - 282, 1905)],
        perfil_cuerno(13, 16, 0.18, 1.38),
        k=14,
    )
    s.trazo(
        [(cx - 20, 2330), (cx - 108, 2402), (cx - 148, 2502), (cx - 112, 2618)],
        perfil_cuerno(16, 19, 0.2, 1.38),
        k=16,
    )

    # Astillas curvas satélite
    s.trazo(
        [(cx - 292, 995), (cx - 326, 1088), (cx - 314, 1178), (cx - 268, 1248)],
        perfil_aguja_doble(10, 0.5, 1.32, 1.32),
        k=0.0,
    )
    s.trazo(
        [(cx - 262, 1790), (cx - 292, 1880), (cx - 272, 1964), (cx - 222, 2024)],
        perfil_aguja_doble(9.5, 0.5, 1.32, 1.32),
        k=0.0,
    )

    # Calados góticos en ojiva puntiaguda (nunca óvalos romos)
    for y_ojal, alto_o, ancho_o in [
        (560, 145, 18),
        (1065, 200, 24),
        (1715, 185, 22),
        (2215, 130, 15),
    ]:
        s.calado_ojiva(cx, y_ojal, ancho_o, alto_o)

    # Mordidas superficiales Savage en el filo exterior de las guadañas
    s.muesca_elipse(cx - 165, 345, 34, 18, angulo_deg=-55)
    s.muesca_elipse(cx - 268, 930, 38, 20, angulo_deg=58)
    s.muesca_elipse(cx - 252, 1705, 36, 18, angulo_deg=52)
    s.muesca_elipse(cx - 196, 2160, 32, 17, angulo_deg=58)

    return s.mascara_completa()


def construir_sigilo_3() -> np.ndarray:
    """Sigilo 3 — Alas tribales anchas en el lenguaje caligráfico del logo Savage (≈ 3:1)."""
    W, H = 2280, 780
    s = LienzoSDF(W, H)
    cx = W / 2.0

    # --- V central esbelta y afilada en aguja abajo (misma silueta limpia que sigilo-portal.svg) ---
    # Brazo izquierdo: arranca en 0 en el vértice inferior (cx, 735), sube abriendo en S elegante
    # y remata en el gran cuerno superior curvado hacia afuera
    s.trazo(
        [(cx, 735), (cx - 56, 540), (cx - 148, 285), (cx - 345, 58)],
        perfil_aguja_doble(36, 0.48, 1.18, 1.38),
        k=22,
        asim_fn=lambda t: -10 * np.sin(math.pi * t),
    )
    # Contragarfio interior de la V (exacto eco del diente interior en sigilo-portal.svg)
    s.trazo(
        [(cx - 118, 365), (cx - 102, 265), (cx - 72, 190), (cx - 105, 128)],
        perfil_cuerno(18, 22, 0.28, 1.38),
        k=16,
    )
    # Espolón descendente que flanquea el vértice (eco de las patas de la A junto a la V en el logo)
    s.trazo(
        [(cx - 105, 485), (cx - 185, 565), (cx - 245, 625), (cx - 320, 668)],
        perfil_cuerno(19, 23, 0.22, 1.4),
        k=18,
    )

    # --- Nivel 1: Gran ala superior (curva S larga y tensa como la cresta de la S y la G del logo) ---
    # Nace fundida desde la espalda de la V dejando un canal limpio de aire sobre el ala media
    s.trazo(
        [(cx - 160, 265), (cx - 445, 162), (cx - 775, 152), (cx - 1095, 58)],
        perfil_cuerno(30, 38, 0.28, 1.38),
        k=28,
        asim_fn=lambda t: 11 * np.sin(math.pi * t),
    )
    # Pluma dorsal en contracurva (sube desde el hombro del ala superior)
    s.trazo(
        [(cx - 355, 196), (cx - 525, 114), (cx - 690, 82), (cx - 848, 44)],
        perfil_cuerno(21, 25, 0.22, 1.38),
        k=22,
    )
    # Contrapúa interior que equilibra la corona del ala
    s.trazo(
        [(cx - 255, 192), (cx - 345, 128), (cx - 418, 86), (cx - 472, 42)],
        perfil_cuerno(16, 19, 0.2, 1.38),
        k=18,
    )

    # --- Nivel 2: Gran ala media horizontal (latigazo afilado con canal de aire limpio) ---
    s.trazo(
        [(cx - 132, 388), (cx - 448, 300), (cx - 792, 326), (cx - 1108, 264)],
        perfil_cuerno(28, 35, 0.28, 1.38),
        k=26,
        asim_fn=lambda t: -9 * np.sin(math.pi * t),
    )
    # Contrapúa ascendente en el tercio medio del ala media
    s.trazo(
        [(cx - 555, 314), (cx - 688, 268), (cx - 812, 242), (cx - 942, 198)],
        perfil_cuerno(16, 19, 0.2, 1.38),
        k=18,
    )

    # --- Nivel 3: Ala inferior en cuna ascendente (flujo elegante como la cola inferior de la S) ---
    s.trazo(
        [(cx - 165, 472), (cx - 438, 558), (cx - 722, 535), (cx - 965, 405)],
        perfil_cuerno(24, 32, 0.30, 1.38),
        k=24,
        asim_fn=lambda t: 10 * np.sin(math.pi * t),
    )
    # Garra inferior-exterior que se curva hacia abajo y adentro como las colas del logo
    s.trazo(
        [(cx - 432, 515), (cx - 545, 615), (cx - 655, 655), (cx - 795, 625)],
        perfil_cuerno(20, 24, 0.22, 1.38),
        k=18,
    )
    # Contragarfio interior del ala inferior (crea ritmo de colmillos sobre el vacío)
    s.trazo(
        [(cx - 335, 512), (cx - 392, 574), (cx - 430, 624), (cx - 440, 678)],
        perfil_cuerno(15, 18, 0.2, 1.38),
        k=16,
    )

    # --- Finas medialunas satélite que alargan la velocidad de las alas ---
    s.trazo(
        [(cx - 845, 195), (cx - 935, 175), (cx - 1010, 145), (cx - 1075, 110)],
        perfil_aguja_doble(9.5, 0.45, 1.32, 1.32),
        k=0.0,
    )
    s.trazo(
        [(cx - 735, 575), (cx - 820, 558), (cx - 892, 524), (cx - 952, 478)],
        perfil_aguja_doble(9.5, 0.45, 1.32, 1.32),
        k=0.0,
    )

    # --- Mordidas cóncavas superficiales estilo Savage (tallan garfios limpios en el borde) ---
    s.muesca_elipse(cx - 262, 152, 36, 18, angulo_deg=-48)
    s.muesca_elipse(cx - 148, 438, 34, 16, angulo_deg=-56)
    s.muesca_elipse(cx - 615, 204, 54, 18, angulo_deg=-8)
    s.muesca_elipse(cx - 595, 376, 56, 19, angulo_deg=6)
    s.muesca_elipse(cx - 615, 580, 50, 18, angulo_deg=-14)
    # Calados afilados curvos en el hombro donde confluyen la V y las plumas
    s.calado_curvo(
        [(cx - 210, 355), (cx - 295, 326), (cx - 375, 318), (cx - 445, 328)],
        perfil_aguja_doble(11, 0.48, 1.3, 1.3),
    )
    s.calado_curvo(
        [(cx - 220, 265), (cx - 290, 232), (cx - 365, 212), (cx - 430, 206)],
        perfil_aguja_doble(9, 0.48, 1.3, 1.3),
    )

    return s.mascara_completa()


def construir_sigilo_4() -> np.ndarray:
    """Sigilo 4 — Estrella cyber de 4 puntas muy largas y finas con arcos continuos de espinas (≈ 1:1)."""
    W, H = 1660, 1760
    s = LienzoSDF(W, H)
    cx, cy = W / 2.0, H / 2.0

    # --- Estrella cyber de 4 puntas hiper-largas con hombros cóncavos esculpidos ---
    # Rayo vertical superior (arranca con hombro generoso y se afila cóncavo en aguja larguísima)
    s.trazo(
        [(cx, cy), (cx - 30, cy - 125), (cx - 9, cy - 415), (cx, cy - 835)],
        perfil_cuerno(48, 38, 0.06, 2.05),
        k=34,
    )
    # Rayo vertical inferior (un toque más largo para tensión gótica)
    s.trazo(
        [(cx, cy), (cx - 30, cy + 135), (cx - 9, cy + 435), (cx, cy + 855)],
        perfil_cuerno(48, 38, 0.06, 2.05),
        k=34,
    )
    # Rayo horizontal (dos flancos simétricos en espejo para diamante cóncavo perfecto)
    s.trazo(
        [(cx, cy), (cx - 125, cy - 26), (cx - 405, cy - 8), (cx - 800, cy)],
        perfil_cuerno(46, 36, 0.06, 2.05),
        k=34,
    )
    s.trazo(
        [(cx, cy), (cx - 125, cy + 26), (cx - 405, cy + 8), (cx - 800, cy)],
        perfil_cuerno(46, 36, 0.06, 2.05),
        k=34,
    )

    # --- Cuatro colmillos diagonales en S saliendo del corazón de la estrella ---
    s.trazo(
        [(cx - 55, cy - 55), (cx - 145, cy - 135), (cx - 220, cy - 235), (cx - 265, cy - 355)],
        perfil_cuerno(20, 22, 0.2, 1.45),
        k=24,
    )
    s.trazo(
        [(cx - 55, cy + 55), (cx - 145, cy + 135), (cx - 220, cy + 235), (cx - 265, cy + 355)],
        perfil_cuerno(20, 22, 0.2, 1.45),
        k=24,
    )

    # --- Grandes arcos orbitales continuos y entrelazados (fluyen a través de los cuadrantes) ---
    # Gran anillo interior en S orgánica (abraza de arriba hasta abajo pasando por fuera del rayo lateral)
    s.trazo(
        [(cx - 48, cy - 540), (cx - 325, cy - 495), (cx - 485, cy - 275), (cx - 465, cy - 48)],
        perfil_aguja_doble(26, 0.48, 1.28, 1.15),
        k=22,
        asim_fn=lambda t: -10 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 465, cy + 48), (cx - 485, cy + 285), (cx - 325, cy + 505), (cx - 48, cy + 555)],
        perfil_aguja_doble(26, 0.52, 1.15, 1.28),
        k=22,
        asim_fn=lambda t: 10 * np.sin(math.pi * t),
    )
    # Gran arco exterior envolvente que cruza el ecuador en contracurva (mata cualquier rigidez)
    s.trazo(
        [(cx - 205, cy - 615), (cx - 495, cy - 475), (cx - 595, cy - 155), (cx - 535, cy + 185)],
        perfil_aguja_doble(20, 0.45, 1.32, 1.35),
        k=20,
        asim_fn=lambda t: 8 * np.sin(math.pi * t),
    )
    s.trazo(
        [(cx - 535, cy - 185), (cx - 595, cy + 165), (cx - 495, cy + 485), (cx - 205, cy + 630)],
        perfil_aguja_doble(20, 0.55, 1.35, 1.32),
        k=20,
        asim_fn=lambda t: -8 * np.sin(math.pi * t),
    )

    # --- Espinas largas y fluidas que brotan tangentes de los anillos ---
    # Guadaña superior-izquierda que se eleva hacia el exterior
    s.trazo(
        [(cx - 265, cy - 445), (cx - 390, cy - 535), (cx - 510, cy - 590), (cx - 635, cy - 635)],
        perfil_cuerno(21, 25, 0.22, 1.4),
        k=20,
    )
    # Contrapúa alta apuntando hacia la aguja vertical superior
    s.trazo(
        [(cx - 245, cy - 455), (cx - 195, cy - 555), (cx - 140, cy - 640), (cx - 105, cy - 715)],
        perfil_cuerno(15, 18, 0.2, 1.38),
        k=16,
    )
    # Guadaña inferior-izquierda
    s.trazo(
        [(cx - 265, cy + 455), (cx - 390, cy + 545), (cx - 510, cy + 605), (cx - 635, cy + 650)],
        perfil_cuerno(21, 25, 0.22, 1.4),
        k=20,
    )
    # Contrapúa baja apuntando hacia la aguja vertical inferior
    s.trazo(
        [(cx - 245, cy + 468), (cx - 195, cy + 568), (cx - 140, cy + 655), (cx - 105, cy + 735)],
        perfil_cuerno(15, 18, 0.2, 1.38),
        k=16,
    )
    # Espolones laterales rasantes sobre el arco exterior
    s.trazo(
        [(cx - 550, cy - 235), (cx - 635, cy - 275), (cx - 705, cy - 285), (cx - 765, cy - 265)],
        perfil_cuerno(15, 18, 0.2, 1.38),
        k=16,
    )
    s.trazo(
        [(cx - 550, cy + 245), (cx - 635, cy + 285), (cx - 705, cy + 295), (cx - 765, cy + 275)],
        perfil_cuerno(15, 18, 0.2, 1.38),
        k=16,
    )

    # --- Mordidas cóncavas suaves en los arcos + ojal gótico en el centro ---
    s.muesca_elipse(cx - 365, cy - 465, 42, 20, angulo_deg=-42)
    s.muesca_elipse(cx - 365, cy + 478, 42, 20, angulo_deg=42)
    s.calado_ojiva(cx, cy, 22, 48)

    return s.mascara_completa()


def construir_sigilo_5() -> np.ndarray:
    """Sigilo 5 — Alambre de púas ondulado horizontal esbelto y afilado (≈ 6:1)."""
    W, H = 2240, 440
    s = LienzoSDF(W, H)
    cx, cy = W / 2.0, H / 2.0

    # --- Dos hebras finas y fluidas trenzadas en onda S amplia (proporción ~6:1) ---
    # Mínimo radio 6.0 (diámetro 12 px = 0.54% del ancho -> nítido a cualquier escala)
    s.trazo(
        [(cx, cy - 18), (cx - 195, cy - 88), (cx - 395, cy + 78), (cx - 595, cy - 12)],
        perfil_cinta_ondulada(6.5, 11.5, ciclos=1.5, fase=0.25),
        k=11,
    )
    s.trazo(
        [(cx - 590, cy - 12), (cx - 755, cy - 78), (cx - 915, cy + 62), (cx - 1070, cy - 18)],
        perfil_cinta_ondulada(6.0, 10.5, ciclos=1.2, fase=0.6, punta_fin=True),
        k=11,
    )
    # Segunda hebra en contrafase trenzando ojales orgánicos de alambre
    s.trazo(
        [(cx, cy + 18), (cx - 195, cy + 84), (cx - 395, cy - 72), (cx - 595, cy + 14)],
        perfil_cinta_ondulada(6.0, 10.5, ciclos=1.5, fase=2.45),
        k=11,
    )
    s.trazo(
        [(cx - 590, cy + 14), (cx - 755, cy + 72), (cx - 915, cy - 56), (cx - 1055, cy + 20)],
        perfil_cinta_ondulada(5.5, 9.8, ciclos=1.2, fase=2.0, punta_fin=True),
        k=11,
    )

    # --- Broche central gótico de púas (corazón simétrico en x = cx) ---
    s.trazo(
        [(cx, cy - 155), (cx - 24, cy - 62), (cx - 46, cy), (cx, cy + 155)],
        perfil_aguja_doble(22, 0.5, 1.38, 1.38),
        k=16,
    )
    # Cuernos gemelos largos brotando en S desde el broche central
    s.trazo(
        [(cx - 20, cy - 22), (cx - 95, cy - 95), (cx - 188, cy - 148), (cx - 295, cy - 168)],
        perfil_cuerno(15, 19, 0.22, 1.4),
        k=14,
    )
    s.trazo(
        [(cx - 20, cy + 22), (cx - 95, cy + 95), (cx - 188, cy + 148), (cx - 295, cy + 168)],
        perfil_cuerno(15, 19, 0.22, 1.4),
        k=14,
    )
    # Ojal gótico puntiagudo en el corazón del broche
    s.calado_ojiva(cx, cy, 18, 56)

    # --- 3 nudos en espiral de alambre de púas por lado (esbeltos y venenosos) ---
    nudos = [
        (cx - 315, cy + 4, 1.05, 1.0),
        (cx - 615, cy + 2, 0.92, -1.0),
        (cx - 870, cy + 2, 0.76, 1.0),
    ]
    for nx, ny, sc, sg in nudos:
        # Dos vueltas helicoidales apretadas del alambre enrollado
        s.trazo(
            [(nx - 18 * sc, ny - 32 * sc * sg), (nx - 5 * sc, ny - 2 * sc), (nx + 9 * sc, ny + 24 * sc * sg), (nx + 22 * sc, ny + 38 * sc * sg)],
            perfil_aguja_doble(11 * sc, 0.5, 1.1, 1.1),
            k=10,
            espejar_cruce=False,
        )
        s.trazo(
            [(nx + 16 * sc, ny - 34 * sc * sg), (nx + 3 * sc, ny + 2 * sc), (nx - 11 * sc, ny + 26 * sc * sg), (nx - 22 * sc, ny + 40 * sc * sg)],
            perfil_aguja_doble(10.5 * sc, 0.5, 1.1, 1.1),
            k=10,
            espejar_cruce=False,
        )
        # 4 púas largas y esbeltas en S (una pareja más larga, otra en contragarfio)
        s.trazo(
            [(nx - 5 * sc, ny - 10 * sc), (nx - 52 * sc, ny - 76 * sc), (nx - 116 * sc, ny - 128 * sc), (nx - 190 * sc, ny - 144 * sc)],
            perfil_cuerno(12.5 * sc, 15 * sc, 0.2, 1.42),
            k=12,
            espejar_cruce=False,
        )
        s.trazo(
            [(nx + 6 * sc, ny - 10 * sc), (nx + 42 * sc, ny - 62 * sc), (nx + 88 * sc, ny - 102 * sc), (nx + 138 * sc, ny - 118 * sc)],
            perfil_cuerno(11 * sc, 13.5 * sc, 0.2, 1.42),
            k=11,
            espejar_cruce=False,
        )
        s.trazo(
            [(nx - 6 * sc, ny + 10 * sc), (nx - 48 * sc, ny + 74 * sc), (nx - 106 * sc, ny + 124 * sc), (nx - 178 * sc, ny + 140 * sc)],
            perfil_cuerno(12 * sc, 14.5 * sc, 0.2, 1.42),
            k=12,
            espejar_cruce=False,
        )
        s.trazo(
            [(nx + 5 * sc, ny + 10 * sc), (nx + 46 * sc, ny + 66 * sc), (nx + 94 * sc, ny + 108 * sc), (nx + 148 * sc, ny + 122 * sc)],
            perfil_cuerno(11 * sc, 13.5 * sc, 0.2, 1.42),
            k=11,
            espejar_cruce=False,
        )

    # Pequeñas astillas satélite flotando junto a las crestas de la onda
    s.trazo(
        [(cx - 445, cy - 92), (cx - 488, cy - 106), (cx - 535, cy - 100), (cx - 572, cy - 76)],
        perfil_aguja_doble(7.5, 0.5, 1.32, 1.32),
        k=0.0,
        espejar_cruce=False,
    )
    s.trazo(
        [(cx - 725, cy + 88), (cx - 772, cy + 102), (cx - 815, cy + 96), (cx - 850, cy + 72)],
        perfil_aguja_doble(7.0, 0.5, 1.32, 1.32),
        k=0.0,
        espejar_cruce=False,
    )

    return s.mascara_completa()


# ---------------------------------------------------------------------------
# Texturas en mosaico sin costuras de 900×900 (tinta y luz)
# ---------------------------------------------------------------------------

def _rotar_trasladar(pts: list[tuple[float, float]], cx: float, cy: float, ang: float, esc: float = 1.0):
    ca, sa = math.cos(ang), math.sin(ang)
    return [(cx + (x * ca - y * sa) * esc, cy + (x * sa + y * ca) * esc) for x, y in pts]


def _d_curva_cubica(pts: list[tuple[float, float]]) -> str:
    p0, p1, p2, p3 = pts
    return f"M{_fmt(p0[0])} {_fmt(p0[1])}C{_fmt(p1[0])} {_fmt(p1[1])} {_fmt(p2[0])} {_fmt(p2[1])} {_fmt(p3[0])} {_fmt(p3[1])}"


def _d_curva_cuad(pts: list[tuple[float, float]]) -> str:
    p0, p1, p2 = pts
    return f"M{_fmt(p0[0])} {_fmt(p0[1])}Q{_fmt(p1[0])} {_fmt(p1[1])} {_fmt(p2[0])} {_fmt(p2[1])}"


def _d_polilinea_suave(pts: list[tuple[float, float]]) -> str:
    if len(pts) < 2:
        return ""
    if len(pts) == 2:
        return f"M{_fmt(pts[0][0])} {_fmt(pts[0][1])}L{_fmt(pts[1][0])} {_fmt(pts[1][1])}"
    partes = [f"M{_fmt(pts[0][0])} {_fmt(pts[0][1])}"]
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        c1x = p1[0] + (p2[0] - p0[0]) / 6.0
        c1y = p1[1] + (p2[1] - p0[1]) / 6.0
        c2x = p2[0] - (p3[0] - p1[0]) / 6.0
        c2y = p2[1] - (p3[1] - p1[1]) / 6.0
        partes.append(f"C{_fmt(c1x)} {_fmt(c1y)} {_fmt(c2x)} {_fmt(c2y)} {_fmt(p2[0])} {_fmt(p2[1])}")
    return "".join(partes)


def _envolver_mosaico(trazos_locales: list[tuple[int, float, list[tuple[float, float]], str]], L: float = 900.0):
    """Replica cada motivo en los desplazamientos (-L, 0, +L) para mosaico 100% sin costuras."""
    salida: dict[tuple[int, float], list[str]] = {}
    for nivel, sw, pts, tipo in trazos_locales:
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        minx, maxx = min(xs), max(xs)
        miny, maxy = min(ys), max(ys)
        dxs = [0.0]
        if minx < 30.0:
            dxs.append(L)
        if maxx > L - 30.0:
            dxs.append(-L)
        dys = [0.0]
        if miny < 30.0:
            dys.append(L)
        if maxy > L - 30.0:
            dys.append(-L)

        clave = (nivel, sw)
        cubeta = salida.setdefault(clave, [])
        for dx in dxs:
            for dy in dys:
                if maxx + dx < -15.0 or minx + dx > L + 15.0 or maxy + dy < -15.0 or miny + dy > L + 15.0:
                    continue
                sh = [(x + dx, y + dy) for x, y in pts]
                if tipo == "cubic":
                    cubeta.append(_d_curva_cubica(sh))
                elif tipo == "quad":
                    cubeta.append(_d_curva_cuad(sh))
                else:
                    cubeta.append(_d_polilinea_suave(sh))
    return salida


def _motivo_alambre_puas(cx: float, cy: float, ang: float, largo: float, curvatura: float, rng: random.Random):
    """Tramo curvo de alambre de púas doble trenzado con nudos espirales y espinas en S."""
    trazos = []
    n_pts = 13
    h1, h2 = [], []
    amp_trenza = rng.uniform(3.2, 4.8)
    ciclos = rng.uniform(2.5, 3.5)
    for i in range(n_pts):
        u = i / (n_pts - 1)
        x = (u - 0.5) * largo
        y_arco = curvatura * math.sin(math.pi * u) + (curvatura * 0.38) * math.sin(2 * math.pi * u)
        trenza = amp_trenza * math.sin(2 * math.pi * ciclos * u)
        aten = math.sin(math.pi * u) ** 0.42
        h1.append((x, y_arco + trenza * aten))
        h2.append((x, y_arco - trenza * aten))

    trazos.append((rng.choice([2, 3]), 0.9, _rotar_trasladar(h1, cx, cy, ang), "smooth"))
    trazos.append((rng.choice([1, 2]), 0.65, _rotar_trasladar(h2, cx, cy, ang), "smooth"))

    n_nudos = 3 if largo > 210 else 2
    for j in range(n_nudos):
        u = (j + 0.5 + rng.uniform(-0.1, 0.1)) / n_nudos
        u = max(0.18, min(0.82, u))
        nx = (u - 0.5) * largo
        ny = curvatura * math.sin(math.pi * u) + (curvatura * 0.38) * math.sin(2 * math.pi * u)
        # Doble espira apretada en el cruce
        trazos.append((3, 0.95, _rotar_trasladar([(nx - 6, ny - 6), (nx + 1, ny), (nx + 6, ny + 6)], cx, cy, ang), "quad"))
        trazos.append((2, 0.75, _rotar_trasladar([(nx + 5, ny - 6), (nx - 1, ny), (nx - 6, ny + 6)], cx, cy, ang), "quad"))
        # 4 púas largas en S saliendo del nudo
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                l_pua = rng.uniform(18.0, 30.0)
                pua = [
                    (nx + sx * 1.5, ny + sy * 1.5),
                    (nx + sx * l_pua * 0.45, ny + sy * l_pua * 0.72),
                    (nx + sx * l_pua * 0.98, ny + sy * l_pua * 0.88),
                    (nx + sx * l_pua * 1.32, ny + sy * l_pua * 0.50),
                ]
                trazos.append((rng.choice([2, 3]), rng.choice([0.7, 0.85]), _rotar_trasladar(pua, cx, cy, ang), "cubic"))
    return trazos


def _motivo_espina_suelta(cx: float, cy: float, ang: float, esc: float, rng: random.Random):
    """Espina curva tribal suelta en doble filo que cierra en agujas finas."""
    largo = 50.0 * esc
    curv = rng.uniform(10.0, 18.0) * esc * rng.choice([-1.0, 1.0])
    w = rng.uniform(3.2, 5.2) * esc
    borde1 = [
        (-largo * 0.5, 0.0),
        (-largo * 0.14, curv + w),
        (largo * 0.2, -curv * 0.55 + w * 0.45),
        (largo * 0.5, 0.0),
    ]
    borde2 = [
        (-largo * 0.5, 0.0),
        (-largo * 0.14, curv - w * 0.55),
        (largo * 0.2, -curv * 0.55 - w * 0.3),
        (largo * 0.5, 0.0),
    ]
    niv = rng.choice([1, 2, 3])
    trazos = [
        (niv, 0.8, _rotar_trasladar(borde1, cx, cy, ang), "cubic"),
        (max(0, niv - 1), 0.55, _rotar_trasladar(borde2, cx, cy, ang), "cubic"),
    ]
    if rng.random() < 0.7:
        g = [
            (-largo * 0.05, curv * 0.42),
            (largo * 0.14, curv * 0.98),
            (largo * 0.30, curv * 1.30),
        ]
        trazos.append((niv, 0.6, _rotar_trasladar(g, cx, cy, ang), "quad"))
    return trazos


def _motivo_curva_tribal(cx: float, cy: float, ang: float, esc: float, rng: random.Random):
    """Curva tribal en S con grosor sugerido por doble línea y garfios inversos."""
    l = 82.0 * esc
    a = 22.0 * esc * rng.choice([-1.0, 1.0])
    c1 = [(-l * 0.5, -a * 0.32), (-l * 0.15, a * 1.08), (l * 0.18, -a * 1.08), (l * 0.5, a * 0.32)]
    c2 = [(-l * 0.5, -a * 0.32), (-l * 0.12, a * 0.74), (l * 0.15, -a * 0.74), (l * 0.5, a * 0.32)]
    p1 = [(-l * 0.08, a * 0.26), (-l * 0.28, a * 0.88), (-l * 0.48, a * 1.08)]
    p2 = [(l * 0.08, -a * 0.26), (l * 0.28, -a * 0.88), (l * 0.48, -a * 1.08)]
    niv = rng.choice([1, 2, 3])
    return [
        (niv, 0.85, _rotar_trasladar(c1, cx, cy, ang), "cubic"),
        (max(0, niv - 1), 0.55, _rotar_trasladar(c2, cx, cy, ang), "cubic"),
        (niv, 0.65, _rotar_trasladar(p1, cx, cy, ang), "quad"),
        (max(0, niv - 1), 0.55, _rotar_trasladar(p2, cx, cy, ang), "quad"),
    ]


def _motivo_sigilo_minimo(cx: float, cy: float, ang: float, esc: float, variante: int):
    """Sigilo mínimo simétrico en línea fina (5 variantes orgánicas distintas)."""
    trazos = []
    e = 36.0 * esc

    def emitir_sim(pts, sw, niv, tipo="cubic"):
        trazos.append((niv, sw, _rotar_trasladar(pts, cx, cy, ang), tipo))
        ref = [(-x, y) for x, y in pts]
        trazos.append((niv, sw, _rotar_trasladar(ref, cx, cy, ang), tipo))

    if variante == 0:
        # Micro estrella cyber de 4 puntas con arcos de espinas
        emitir_sim([(0, -e * 1.55), (-e * 0.12, -e * 0.18), (-e * 0.2, -e * 0.12), (-e * 1.35, 0)], 0.85, 3)
        emitir_sim([(0, e * 1.55), (-e * 0.12, e * 0.18), (-e * 0.2, e * 0.12), (-e * 1.35, 0)], 0.85, 3)
        emitir_sim([(-e * 0.24, -e * 0.8), (-e * 0.72, -e * 0.56), (-e * 0.82, -e * 0.16)], 0.65, 2, "quad")
        emitir_sim([(-e * 0.24, e * 0.8), (-e * 0.72, e * 0.56), (-e * 0.82, e * 0.16)], 0.65, 2, "quad")
    elif variante == 1:
        # Micro V alada (guiño al portal Savage)
        emitir_sim([(0, e * 1.25), (-e * 0.28, e * 0.35), (-e * 0.66, -e * 0.35), (-e * 1.4, -e * 0.88)], 0.9, 3)
        emitir_sim([(0, e * 0.98), (-e * 0.18, e * 0.2), (-e * 0.52, -e * 0.4), (-e * 1.4, -e * 0.88)], 0.6, 2)
        emitir_sim([(-e * 0.42, -e * 0.08), (-e * 0.98, -e * 0.06), (-e * 1.45, e * 0.28)], 0.7, 2, "quad")
    elif variante == 2:
        # Micro corona de cuernos con aguja
        emitir_sim([(0, -e * 1.32), (-e * 0.18, -e * 0.42), (-e * 0.16, e * 0.45), (0, e * 1.32)], 0.75, 2)
        emitir_sim([(-e * 0.16, -e * 0.1), (-e * 0.82, -e * 0.6), (-e * 1.22, -e * 0.38), (-e * 1.02, e * 0.18)], 0.85, 3)
        emitir_sim([(-e * 0.16, e * 0.24), (-e * 0.72, e * 0.46), (-e * 1.05, e * 0.88)], 0.65, 2, "quad")
    elif variante == 3:
        # Micro halo de espinas abierto
        emitir_sim([(-e * 0.25, -e * 0.95), (-e * 0.95, -e * 0.65), (-e * 1.02, e * 0.38), (0, e * 1.15)], 0.85, 3)
        emitir_sim([(-e * 0.62, -e * 0.78), (-e * 1.15, -e * 0.95), (-e * 1.42, -e * 1.12)], 0.65, 2, "quad")
        emitir_sim([(-e * 0.82, e * 0.32), (-e * 1.28, e * 0.55), (-e * 1.45, e * 0.88)], 0.65, 2, "quad")
    else:
        # Micro espina dorsal
        emitir_sim([(0, -e * 1.5), (-e * 0.2, -e * 0.5), (-e * 0.18, e * 0.5), (0, e * 1.5)], 0.8, 3)
        emitir_sim([(-e * 0.16, -e * 0.55), (-e * 0.72, -e * 0.88), (-e * 0.98, -e * 0.45)], 0.65, 2, "quad")
        emitir_sim([(-e * 0.16, e * 0.22), (-e * 0.76, e * 0.45), (-e * 0.95, e * 0.92)], 0.65, 2, "quad")
    return trazos


def _dist_toroidal(a: tuple[float, float], b: tuple[float, float], L: float = 900.0) -> float:
    dx = abs(a[0] - b[0])
    dy = abs(a[1] - b[1])
    dx = min(dx, L - dx)
    dy = min(dy, L - dy)
    return math.hypot(dx, dy)


def _muestrear_posiciones(rng: random.Random, cantidad: int, radio_min: float, existentes: list[tuple[float, float]], L: float = 900.0):
    elegidas = []
    for _ in range(cantidad):
        mejor = None
        mejor_d = -1.0
        for _intento in range(70):
            cand = (rng.uniform(0.0, L), rng.uniform(0.0, L))
            todas = existentes + elegidas
            if not todas:
                mejor = cand
                break
            d_min = min(_dist_toroidal(cand, p, L) for p in todas)
            if d_min >= radio_min:
                mejor = cand
                break
            if d_min > mejor_d:
                mejor_d = d_min
                mejor = cand
        elegidas.append(mejor)
    return elegidas


def generar_geometria_textura(semilla: int = 20261219):
    """Construye los motivos de la textura 900×900 repartidos sin patrón evidente."""
    L = 900.0
    rng = random.Random(semilla)
    trazos: list[tuple[int, float, list[tuple[float, float]], str]] = []
    ocupados: list[tuple[float, float]] = []

    # 1. Siete tramos largos y fluidos de alambre de púas (orientaciones orgánicas variadas)
    angulos_alambre = [0.24, -0.58, 0.98, -1.24, 0.06, -0.26, 0.64]
    pos_alambre = _muestrear_posiciones(rng, 7, 215.0, ocupados, L)
    ocupados.extend(pos_alambre)
    for (cx, cy), base_ang in zip(pos_alambre, angulos_alambre):
        ang = base_ang + rng.uniform(-0.14, 0.14)
        largo = rng.uniform(185.0, 290.0)
        curv = rng.uniform(18.0, 40.0) * rng.choice([-1.0, 1.0])
        trazos.extend(_motivo_alambre_puas(cx, cy, ang, largo, curv, rng))

    # 2. Cinco sigilos mínimos distintos repartidos en huecos amplios
    pos_sigilos = _muestrear_posiciones(rng, 5, 190.0, ocupados, L)
    ocupados.extend(pos_sigilos)
    for i, (cx, cy) in enumerate(pos_sigilos):
        ang = rng.uniform(-0.45, 0.45)
        esc = rng.uniform(0.88, 1.22)
        trazos.extend(_motivo_sigilo_minimo(cx, cy, ang, esc, i))

    # 3. Dieciséis pequeñas curvas tribales en S
    pos_curvas = _muestrear_posiciones(rng, 16, 105.0, ocupados, L)
    ocupados.extend(pos_curvas)
    for cx, cy in pos_curvas:
        ang = rng.uniform(0.0, 2.0 * math.pi)
        esc = rng.uniform(0.8, 1.25)
        trazos.extend(_motivo_curva_tribal(cx, cy, ang, esc, rng))

    # 4. Veinticuatro espinas sueltas afiladas
    pos_espinas = _muestrear_posiciones(rng, 24, 78.0, ocupados, L)
    ocupados.extend(pos_espinas)
    for cx, cy in pos_espinas:
        ang = rng.uniform(0.0, 2.0 * math.pi)
        esc = rng.uniform(0.78, 1.32)
        trazos.extend(_motivo_espina_suelta(cx, cy, ang, esc, rng))

    # 5. Arcos largos muy tenues (equivalentes sutiles a los rayones largos de papel.svg, pero en curva tribal)
    for _ in range(6):
        cx, cy = rng.uniform(0.0, L), rng.uniform(0.0, L)
        ang = rng.uniform(0.0, 2.0 * math.pi)
        l = rng.uniform(160.0, 270.0)
        c = rng.uniform(25.0, 55.0) * rng.choice([-1.0, 1.0])
        pts = [(-l * 0.5, 0.0), (-l * 0.16, c), (l * 0.18, -c * 0.45), (l * 0.5, 0.0)]
        trazos.append((0, 0.65, _rotar_trasladar(pts, cx, cy, ang), "cubic"))

    # 6. Micro-astillas grabadas sutiles para dar grano táctil sin ensuciar
    for _ in range(44):
        if rng.random() < 0.62:
            bx, by = rng.choice(ocupados)
            cx = (bx + rng.gauss(0.0, 42.0)) % L
            cy = (by + rng.gauss(0.0, 42.0)) % L
        else:
            cx, cy = rng.uniform(0.0, L), rng.uniform(0.0, L)
        ang = rng.uniform(0.0, 2.0 * math.pi)
        l = rng.uniform(8.0, 20.0)
        curv = rng.uniform(-5.0, 5.0)
        pts = [(-l * 0.5, 0.0), (0.0, curv), (l * 0.5, 0.0)]
        trazos.append((rng.choice([0, 1]), rng.choice([0.5, 0.6]), _rotar_trasladar(pts, cx, cy, ang), "quad"))

    return _envolver_mosaico(trazos, L)


def guardar_textura_svg(nombre: str, color: str, opacidades: list[float], cubetas: dict[tuple[int, float], list[str]]) -> Path:
    lineas = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900" aria-hidden="true">',
        f'  <g fill="none" stroke="{color}" stroke-linecap="round" stroke-linejoin="round">',
    ]
    for (nivel, sw) in sorted(cubetas.keys()):
        d = "".join(cubetas[(nivel, sw)])
        op = opacidades[nivel]
        lineas.append(f'    <path stroke-width="{sw:g}" stroke-opacity="{op:g}" d="{d}"/>')
    lineas.append("  </g>")
    lineas.append("</svg>\n")
    ruta = SALIDA / nombre
    ruta.write_text("\n".join(lineas), encoding="utf-8")
    return ruta


# ---------------------------------------------------------------------------
# Verificación métrica
# ---------------------------------------------------------------------------

def _verificar_simetria(mascara: np.ndarray) -> float:
    espejo = mascara[:, ::-1]
    inter = np.logical_and(mascara, espejo).sum()
    union = np.logical_or(mascara, espejo).sum()
    return float(inter) / float(max(union, 1))


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)

    # 1. Texturas 900×900 sin costuras
    #    tinta: #151514, stroke-opacity en [0.08, 0.16]
    #    luz:   #f4f2ef, stroke-opacity en [0.05, 0.10]
    cubetas = generar_geometria_textura()
    r_tinta = guardar_textura_svg("textura-tinta.svg", "#151514", [0.09, 0.115, 0.14, 0.16], cubetas)
    r_luz = guardar_textura_svg("textura-luz.svg", "#f4f2ef", [0.055, 0.07, 0.085, 0.10], cubetas)
    print(f"textura-tinta.svg: {r_tinta.stat().st_size / 1024:.1f} KB")
    print(f"textura-luz.svg:   {r_luz.stat().st_size / 1024:.1f} KB")

    # 2. Cinco sigilos grandes rellenos en #000
    specs = [
        ("sigilo-fondo-1.svg", "Sigilo fondo 1: halo / corona de espinas circular con hueco al centro", construir_sigilo_1, 0.75),
        ("sigilo-fondo-2.svg", "Sigilo fondo 2: espina dorsal vertical larga con púas curvas (≈ 1:4)", construir_sigilo_2, 0.6),
        ("sigilo-fondo-3.svg", "Sigilo fondo 3: alas tribales anchas en el lenguaje del logo (≈ 3:1)", construir_sigilo_3, 0.8),
        ("sigilo-fondo-4.svg", "Sigilo fondo 4: estrella cyber de 4 puntas largas con arcos de espinas", construir_sigilo_4, 0.75),
        ("sigilo-fondo-5.svg", "Sigilo fondo 5: alambre de púas ondulado horizontal (≈ 6:1)", construir_sigilo_5, 0.8),
    ]

    for nombre, desc, fn, escala in specs:
        mascara = fn()
        sim = _verificar_simetria(mascara)
        d, (w, h) = vectorizar_mascara(mascara, escala_salida=escala)
        ruta = guardar_sigilo_svg(nombre, desc, d, (w, h))
        kb = ruta.stat().st_size / 1024.0
        prop = w / h
        print(f"{nombre}: viewBox 0 0 {_fmt(w)} {_fmt(h)} (prop {prop:.2f}:1) | {kb:.1f} KB | sim {sim*100:.2f}%")


if __name__ == "__main__":
    main()
