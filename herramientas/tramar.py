#!/usr/bin/env python3
"""Genera versiones tramadas (halftone / dither) en tinta #f4f2ef sobre fondo #080808
de las fotos seleccionadas del catálogo de Savage Bolivia (ficha W05b, versión 2).

Uso desde la raíz del repositorio:
    python herramientas/tramar.py
    python herramientas/tramar.py --metodo floyd --hoja ruta/hoja.png

MÉTODO ELEGIDO: Floyd-Steinberg (difusión de error al 100 %), por defecto.
Motivo: conserva rayas, pliegues y degradados de las prendas claras sin zonas
planas (fallo del intento anterior con Atkinson, que descarta 1/4 del error y
aplastaba las altas luces a blanco sólido), y su grano irregular no produce
moiré. También se implementaron, para comparar, un tramado de puntos agrupados
en rejilla a 45° (halftone clásico, --metodo halftone45) y Atkinson
(--metodo atkinson); Floyd-Steinberg rinde mejor en los tres criterios de la
ficha: fondo dominante negro, detalle en altas luces y punto legible.

Correcciones del reintento 3 (W05b-r3):
- Segmentación real del sujeto con rembg (modelo u2net, almacenado fuera del
  repo en ~/.u2net) con respaldo automático a OpenCV GrabCut (rectángulo inicial
  con 12 % de margen) si rembg o el modelo no están disponibles.
- Protección del 100 % del sujeto mediante cierre morfológico (kernel elíptico
  7x7) y suavizado de borde de 2 px, evitando que prendas claras sean comidas
  por la máscara de fondo.
- En fit-34-1 (flat-lay que llena el encuadre) no se aplica remoción de fondo.
- Fondo segmentado oscurecido a 0.20× de luminancia para que #080808 domine.
- Sujeto: conversión a gris con peso al rojo (0.55 R + 0.35 G + 0.10 B),
  realce de contraste local (UnsharpMask r=1.3, p=130) y rango L [20, 220]
  con gamma suave (1.18) para preservar rayas, pliegues y textura en prendas
  claras sin quemar altas luces.
- Escala de trabajo única de 400 px de ancho; ampliación NEAREST a 900 (grande)
  y 480 (s/) para punto visible de 2–3 px.

Correcciones del reintento 4 (W05b-r4):
- rembg + u2net quedan instalados y con el modelo descargado (en el intento 3 el
  modelo nunca se descargó y el script caía en silencio a GrabCut, que reproducía
  las máscaras que comían prendas claras del log W05b-r2). La segmentación real
  del sujeto con u2net es la vía principal; GrabCut queda solo como respaldo.
- fit-34-1 (flat-lay que llena el encuadre): en vez de dejarse sin tocar, se
  enmascara solo la bolsa azul por tono (H 195°–235°, S > 45 %, opción prevista
  en el log W05b-r2) para que esas zonas queden como fondo #080808 y las prendas
  —incluidos los paneles blancos— conserven el 100 % de sus píxeles.
- Fondo segmentado: el 0.20× plano del intento 3 dejaba los fondos claros como
  una pantalla de puntos gris visible (ver hoja W05b-r4-metodos.png). Se
  reemplaza por una curva con umbral (20 %) + gamma 2 + techo 5 %: el fondo
  claro da ~5 % de puntos y el gris medio ~1 %, leyéndose como negro #080808
  limpio con apenas textura.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

try:
    from rembg import new_session, remove as rembg_remove
except ImportError:
    new_session = None  # type: ignore[assignment]
    rembg_remove = None  # type: ignore[assignment]

RAIZ = Path(__file__).resolve().parent.parent
CATALOGO = RAIZ / "datos" / "catalogo.json"
SALIDA_DIR = RAIZ / "img" / "tramados"
SALIDA_S_DIR = SALIDA_DIR / "s"

ANCHO_GRANDE = 900
ANCHO_MOVIL = 480
ANCHO_TRABAJO = 400  # escala de trabajo única para todas las imágenes (ficha v2, punto 3)

# Parámetros de segmentación y tono (reintento 3)
CIERRE_KERNEL = 7           # cierre morfológico 5–7 px para proteger 100 % del sujeto
BORDE_SUAVE_PX = 2.0        # suavizado de borde de la máscara en px
GRABCUT_MARGEN = 0.12       # 10–15 % de margen si se usa GrabCut de respaldo
# Fondo segmentado: curva dura (ver preparar_gris, punto 5). El factor plano
# 0.20× del intento 3 dejaba los fondos claros como pantalla de puntos gris
# visible; con umbral + gamma el blanco da ~5 % de puntos y el gris medio ~1 %.
FONDO_UMBRAL = 0.20         # por debajo del 20 % de luminancia el fondo va a #080808 puro
FONDO_GAMMA = 2.0           # gamma de la curva de fondo
FONDO_TECHO = 0.05          # aun el blanco puro del fondo da como máximo 5 % de puntos

# Sujeto: gris con peso al rojo, contraste local y rango L [20, 220]
PESO_R = 0.55
PESO_G = 0.35
PESO_B = 0.10
UNSHARP_RADIO = 1.3
UNSHARP_PORCENTAJE = 130
UNSHARP_UMBRAL = 2
SUJETO_L_MIN = 20.0
SUJETO_L_MAX = 220.0
SUJETO_GAMMA = 1.18

COLOR_FONDO = np.array([8, 8, 8], dtype=np.uint8)        # #080808
COLOR_TINTA = np.array([244, 242, 239], dtype=np.uint8)  # #f4f2ef

PORTADA_FIJA = "img/savage/chaqueta-tnf-roja-1.webp"

# Miniaturas de video de 360x480 con el ícono ▶ incrustado: se muestran a color
# en la web y quedan fuera del tramado (decisión del orquestador, ficha v2).
EXCLUIDOS_ICONO_PLAY = {
    "fit-01-1",
    "fit-02-1",
    "fit-03-1",
    "fit-04-1",
    "fit-10-1",
}

# Modo de fondo por foto (reintento 4):
# - "segmentar": máscara real del sujeto con rembg/u2net (respaldo: GrabCut).
# - "bolsa_azul": flat-lay fit-34-1; se enmascara solo la bolsa azul por tono
#   (H 195°–235°, S > 45 %), opción prevista en el log W05b-r2, para no comer
#   las prendas claras del flat-lay.
# - "ninguno": no se aplica remoción de fondo.
MODO_FONDO = {
    "fit-34-1": "bolsa_azul",
}

_SESION_REMBG: Any = None
_REMBG_FALLO = False


def obtener_rutas_fotos(catalogo_path: Path) -> list[str]:
    """Lee datos/catalogo.json y devuelve la lista deduplicada de rutas a tramar."""
    datos = json.loads(catalogo_path.read_text(encoding="utf-8"))
    rutas: list[str] = []

    def agregar(ruta: str | None) -> None:
        if not ruta:
            return
        ruta_norm = ruta.replace("\\", "/").strip()
        if not ruta_norm:
            return
        if Path(ruta_norm).stem in EXCLUIDOS_ICONO_PLAY:
            return
        if ruta_norm not in rutas:
            rutas.append(ruta_norm)

    # 1. Primera foto (fotos[0].g) de las 4 prendas con orden más bajo
    prendas = list(datos.get("prendas", {}).values())
    prendas.sort(key=lambda p: p.get("orden", 10**9))
    for prenda in prendas[:4]:
        fotos = prenda.get("fotos") or []
        if fotos and isinstance(fotos[0], dict):
            agregar(fotos[0].get("g") or fotos[0].get("s"))

    # 2. Foto fija de portada (es la de la prenda orden 1, no se duplica)
    agregar(PORTADA_FIJA)

    # 3. Fits de foto (los de video con ▶ quedan excluidos arriba)
    for fit in datos.get("fits", []):
        if isinstance(fit, str):
            agregar(fit)
        elif isinstance(fit, dict):
            agregar(fit.get("g") or fit.get("poster") or fit.get("miniatura") or fit.get("s"))

    return rutas


def _obtener_sesion_rembg() -> Any:
    """Inicializa una única sesión rembg (u2net) reutilizable."""
    global _SESION_REMBG, _REMBG_FALLO
    if _REMBG_FALLO or new_session is None or rembg_remove is None:
        return None
    if _SESION_REMBG is None:
        try:
            _SESION_REMBG = new_session("u2net")
        except Exception as exc:
            print(f"  [aviso] rembg/u2net no disponible ({exc}); usando OpenCV GrabCut.")
            _REMBG_FALLO = True
            return None
    return _SESION_REMBG


def _segmentar_grabcut(im_rgb: Image.Image) -> np.ndarray:
    """Segmentación de respaldo con OpenCV GrabCut (rectángulo con 12 % de margen)."""
    rgb = np.asarray(im_rgb, dtype=np.uint8)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    h, w = bgr.shape[:2]
    mx = max(1, int(round(w * GRABCUT_MARGEN)))
    my = max(1, int(round(h * GRABCUT_MARGEN)))
    rect = (mx, my, max(1, w - 2 * mx), max(1, h - 2 * my))

    mask = np.zeros((h, w), dtype=np.uint8)
    bgd_model = np.zeros((1, 65), dtype=np.float64)
    fgd_model = np.zeros((1, 65), dtype=np.float64)
    cv2.grabCut(bgr, mask, rect, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_RECT)

    sujeto = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return sujeto


def segmentar_sujeto(im_rgb: Image.Image) -> np.ndarray:
    """Devuelve máscara float32 [0, 1] del sujeto (1 = sujeto, 0 = fondo).

    Usa rembg (u2net) si está disponible; de lo contrario recurre a GrabCut.
    Aplica cierre morfológico (kernel 7x7) para cerrar huecos internos y
    proteger el 100 % del sujeto, seguido de suavizado de borde de 2 px.
    """
    global _REMBG_FALLO
    mascara_u8: np.ndarray | None = None

    sesion = _obtener_sesion_rembg()
    if sesion is not None and rembg_remove is not None:
        try:
            salida_mask = rembg_remove(im_rgb, session=sesion, only_mask=True)
            mascara_raw = np.asarray(salida_mask.convert("L"), dtype=np.uint8)
            # Umbral conservador (96) para no recortar bordes claros del sujeto
            mascara_u8 = np.where(mascara_raw >= 96, 255, 0).astype(np.uint8)
        except Exception as exc:
            print(f"  [aviso] Falló rembg ({exc}); usando OpenCV GrabCut.")
            _REMBG_FALLO = True
            mascara_u8 = None

    if mascara_u8 is None:
        mascara_u8 = _segmentar_grabcut(im_rgb)

    # Cierre morfológico (kernel 7x7) para rellenar huecos y proteger el sujeto
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (CIERRE_KERNEL, CIERRE_KERNEL))
    mascara_cerrada = cv2.morphologyEx(mascara_u8, cv2.MORPH_CLOSE, kernel)

    # Suavizado de borde de 2 px
    suave = Image.fromarray(mascara_cerrada).filter(ImageFilter.GaussianBlur(radius=BORDE_SUAVE_PX))
    return np.asarray(suave, dtype=np.float32) / 255.0


def mascara_bolsa_azul(im_rgb: Image.Image) -> np.ndarray:
    """Máscara de sujeto para el flat-lay fit-34-1: todo menos la bolsa azul.

    Opción prevista en el log W05b-r2: enmascarar solo la bolsa azul por tono
    (H 195°–235°, S > 45 %). La bolsa queda como fondo (oscurecida a #080808) y
    las prendas conservan el 100 % de sus píxeles, incluidos los blancos.
    Devuelve máscara float32 [0, 1] (1 = sujeto), con borde suavizado.
    """
    rgb = np.asarray(im_rgb, dtype=np.uint8)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    tono = hsv[:, :, 0].astype(np.float32) * 2.0  # OpenCV H: 0–179 -> grados
    sat = hsv[:, :, 1].astype(np.float32) / 255.0
    bolsa = ((tono >= 195.0) & (tono <= 235.0) & (sat > 0.45)).astype(np.uint8) * 255

    # Cierre para no dejar huecos dentro de la bolsa y cerrar su borde
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    bolsa = cv2.morphologyEx(bolsa, cv2.MORPH_CLOSE, kernel)

    sujeto = np.where(bolsa > 0, 0.0, 1.0).astype(np.float32)
    suave = Image.fromarray((sujeto * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(radius=BORDE_SUAVE_PX)
    )
    return np.asarray(suave, dtype=np.float32) / 255.0


def preparar_gris(img: Image.Image, ancho_trabajo: int, modo_fondo: str = "segmentar") -> np.ndarray:
    """Reescala al ancho de trabajo común, separa sujeto/fondo y ajusta tonos.

    Devuelve un array float32 [0, 1] listo para tramarse (0 = fondo #080808,
    1 = tinta #f4f2ef). `modo_fondo` define cómo se obtiene la máscara:
    "segmentar" (rembg/u2net), "bolsa_azul" (solo fit-34-1) o "ninguno".
    """
    im_rgb = ImageOps.exif_transpose(img).convert("RGB")
    alto_trabajo = max(1, round(im_rgb.height * (ancho_trabajo / im_rgb.width)))
    im_rgb = im_rgb.resize((ancho_trabajo, alto_trabajo), Image.Resampling.LANCZOS)

    # 1. Máscara de sujeto según el modo de fondo de la foto
    if modo_fondo == "segmentar":
        mascara_sujeto = segmentar_sujeto(im_rgb)
    elif modo_fondo == "bolsa_azul":
        mascara_sujeto = mascara_bolsa_azul(im_rgb)
    else:
        mascara_sujeto = np.ones((alto_trabajo, ancho_trabajo), dtype=np.float32)

    rgb_f = np.asarray(im_rgb, dtype=np.float32)

    # 2. Conversión a gris del sujeto con peso al rojo (0.55 R + 0.35 G + 0.10 B)
    lum_sujeto = np.clip(
        PESO_R * rgb_f[:, :, 0] + PESO_G * rgb_f[:, :, 1] + PESO_B * rgb_f[:, :, 2],
        0.0,
        255.0,
    )

    # 3. Contraste local en el sujeto (UnsharpMask r=1.3, p=130)
    im_l = Image.fromarray(np.round(lum_sujeto).astype(np.uint8), mode="L")
    im_l = im_l.filter(
        ImageFilter.UnsharpMask(
            radius=UNSHARP_RADIO,
            percent=UNSHARP_PORCENTAJE,
            threshold=UNSHARP_UMBRAL,
        )
    )
    arr_sujeto = np.asarray(im_l, dtype=np.float32)

    # 4. Normalización suave del sujeto al rango L [20, 220] con gamma 1.18
    #    (conserva rayas, pliegues y textura en prendas claras sin zonas planas)
    zona_sujeto = mascara_sujeto > 0.5
    if np.any(zona_sujeto):
        p_bajo, p_alto = np.percentile(arr_sujeto[zona_sujeto], (2, 98))
    else:
        p_bajo, p_alto = np.percentile(arr_sujeto, (2, 98))

    if p_alto > p_bajo + 1.0:
        norm = np.clip((arr_sujeto - p_bajo) / (p_alto - p_bajo), 0.0, 1.0)
    else:
        norm = arr_sujeto / 255.0

    norm = np.power(norm, SUJETO_GAMMA)
    sujeto_l = SUJETO_L_MIN + norm * (SUJETO_L_MAX - SUJETO_L_MIN)

    # 5. Fondo segmentado: curva dura que hunde los medios-altos para que
    #    #080808 domine limpio (corrección del reintento 4, ver constantes).
    lum_fondo_n = (0.299 * rgb_f[:, :, 0] + 0.587 * rgb_f[:, :, 1] + 0.114 * rgb_f[:, :, 2]) / 255.0
    lum_fondo = (
        np.clip((lum_fondo_n - FONDO_UMBRAL) / (1.0 - FONDO_UMBRAL), 0.0, 1.0) ** FONDO_GAMMA
        * FONDO_TECHO
    )

    # 6. Combinación sujeto + fondo usando la máscara suavizada
    combinado_l = mascara_sujeto * sujeto_l + (1.0 - mascara_sujeto) * lum_fondo

    return np.clip(combinado_l / 255.0, 0.0, 1.0)


def tramar_floyd(arr: np.ndarray) -> np.ndarray:
    """Tramado por difusión de error Floyd-Steinberg -> máscara booleana."""
    gris_u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    im_1bit = Image.fromarray(gris_u8).convert("1", dither=Image.Dither.FLOYDSTEINBERG)
    return np.asarray(im_1bit, dtype=bool)


def tramar_atkinson(arr: np.ndarray) -> np.ndarray:
    """Tramado por difusión de error Atkinson (6/8 del error) -> máscara booleana."""
    h, w = arr.shape
    buf = arr.astype(np.float32).copy()
    salida = np.zeros((h, w), dtype=bool)
    for y in range(h):
        fila = buf[y]
        for x in range(w):
            viejo = fila[x]
            nuevo = 1.0 if viejo >= 0.5 else 0.0
            salida[y, x] = nuevo > 0.5
            err = (viejo - nuevo) * 0.125
            if x + 1 < w:
                fila[x + 1] += err
            if x + 2 < w:
                fila[x + 2] += err
            if y + 1 < h:
                fila_sig = buf[y + 1]
                if x - 1 >= 0:
                    fila_sig[x - 1] += err
                fila_sig[x] += err
                if x + 1 < w:
                    fila_sig[x + 1] += err
            if y + 2 < h:
                buf[y + 2, x] += err
    return salida


def tramar_halftone45(arr: np.ndarray, celda: float = 3.0) -> np.ndarray:
    """Halftone de puntos agrupados en rejilla rotada 45° -> máscara booleana.

    Pantalla fija a 45° (resistente al moiré): cada celda de `celda` px recibe
    un punto circular cuyo radio crece con la media de intensidad de la celda.
    """
    h, w = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    diag = 1.0 / np.sqrt(2.0)
    u = (xx + yy) * diag
    v = (xx - yy) * diag
    iu = np.floor(u / celda)
    iv = np.floor(v / celda)
    iu_min, iv_min = int(iu.min()), int(iv.min())
    n_iv = int(iv.max()) - iv_min + 1
    idx = ((iu.astype(np.int64) - iu_min) * n_iv + (iv.astype(np.int64) - iv_min)).ravel()

    suma = np.bincount(idx, weights=arr.ravel())
    conteo = np.bincount(idx, minlength=suma.size)
    media_celda = (suma / np.maximum(conteo, 1))[idx].reshape(h, w)

    # Radio del punto: área de tinta = media * área de celda
    radio = np.sqrt(np.clip(media_celda, 0.0, 1.0) * celda * celda / np.pi)
    cu = (iu + 0.5) * celda
    cv = (iv + 0.5) * celda
    dist2 = (u - cu) ** 2 + (v - cv) ** 2
    return dist2 <= radio**2


METODOS = {"floyd": tramar_floyd, "atkinson": tramar_atkinson, "halftone45": tramar_halftone45}


def colorear_mascara(mascara: np.ndarray) -> Image.Image:
    """Convierte una máscara booleana en RGB con tinta #f4f2ef sobre fondo #080808."""
    h, w = mascara.shape
    rgb = np.empty((h, w, 3), dtype=np.uint8)
    rgb[~mascara] = COLOR_FONDO
    rgb[mascara] = COLOR_TINTA
    return Image.fromarray(rgb)


def generar_par_tramado(
    img: Image.Image,
    metodo: str,
    modo_fondo: str = "segmentar",
) -> tuple[Image.Image, Image.Image]:
    """Trama a la escala de trabajo común y amplía con NEAREST a grande y móvil."""
    arr = preparar_gris(img, ANCHO_TRABAJO, modo_fondo=modo_fondo)
    mascara = METODOS[metodo](arr)
    im_base = colorear_mascara(mascara)

    def escalar(ancho_final: int) -> Image.Image:
        alto_final = max(1, round(im_base.height * (ancho_final / im_base.width)))
        if im_base.width == ancho_final:
            return im_base.copy()
        return im_base.resize((ancho_final, alto_final), Image.Resampling.NEAREST)

    return escalar(ANCHO_GRANDE), escalar(ANCHO_MOVIL)


def generar_hoja_contacto(pares: list[tuple[str, Path, Path]], destino: Path, ancho: int = 300) -> None:
    """Hoja de validación: las 7 fotos, cada una al lado de su original, a 300 px.

    300 px es el ancho de una tarjeta en la web: así se comprueba que el punto
    es legible y el fondo dominante a tamaño real de uso.
    """
    margen = 28
    espacio_par = 12
    espacio_col = 36
    espacio_fila = 46
    cols = 2  # pares por fila
    filas = (len(pares) + cols - 1) // cols

    ancho_par = ancho * 2 + espacio_par
    alto_celda = round(ancho * 4 / 3)  # las fuentes son verticales 3:4
    ancho_total = margen * 2 + cols * ancho_par + (cols - 1) * espacio_col
    alto_total = margen * 2 + filas * (alto_celda + espacio_fila)

    hoja = Image.new("RGB", (ancho_total, alto_total), (8, 8, 8))
    dibujo = ImageDraw.Draw(hoja)

    for idx, (nombre, orig_path, tram_path) in enumerate(pares):
        fila = idx // cols
        col = idx % cols
        x0 = margen + col * (ancho_par + espacio_col)
        y0 = margen + fila * (alto_celda + espacio_fila)

        for offset_i, ruta_img in enumerate((orig_path, tram_path)):
            with Image.open(ruta_img) as im:
                im_rgb = ImageOps.exif_transpose(im).convert("RGB")
                alto = round(ancho * im_rgb.height / im_rgb.width)
                im_fit = im_rgb.resize((ancho, alto), Image.Resampling.LANCZOS)
                px = x0 + offset_i * (ancho + espacio_par)
                py = y0 + (alto_celda - alto) // 2
                hoja.paste(im_fit, (px, py))

        dibujo.text((x0, y0 + alto_celda + 10), f"{nombre}  (original | tramada)", fill=(244, 242, 239))

    destino.parent.mkdir(parents=True, exist_ok=True)
    hoja.save(destino, format="PNG")


def limpiar_salidas_obsoletas(nombres_validos: set[str]) -> None:
    """Elimina .webp viejos en img/tramados/ que ya no forman parte de la lista."""
    for carpeta in (SALIDA_DIR, SALIDA_S_DIR):
        if not carpeta.exists():
            continue
        for archivo in carpeta.glob("*.webp"):
            if archivo.stem not in nombres_validos:
                archivo.unlink()


def main() -> None:
    parser = argparse.ArgumentParser(description="Trama las fotos seleccionadas de Savage Bolivia.")
    parser.add_argument(
        "--metodo",
        choices=tuple(METODOS),
        default="floyd",
        help="Algoritmo de tramado (por defecto: floyd, ver comentario del encabezado).",
    )
    parser.add_argument(
        "--hoja",
        type=Path,
        default=None,
        help="Ruta opcional para guardar la hoja de validación PNG (7 pares a 300 px).",
    )
    args = parser.parse_args()

    SALIDA_DIR.mkdir(parents=True, exist_ok=True)
    SALIDA_S_DIR.mkdir(parents=True, exist_ok=True)

    rutas = obtener_rutas_fotos(CATALOGO)
    nombres_validos = {Path(r).stem for r in rutas}
    limpiar_salidas_obsoletas(nombres_validos)

    pares_hoja: list[tuple[str, Path, Path]] = []

    print(f"Tramando {len(rutas)} fotos con método '{args.metodo}' (escala de trabajo {ANCHO_TRABAJO} px)...")
    for ruta_rel in rutas:
        origen = RAIZ / ruta_rel
        if not origen.exists():
            raise FileNotFoundError(f"No existe la foto de origen: {origen}")

        nombre_base = origen.stem
        dest_g = SALIDA_DIR / f"{nombre_base}.webp"
        dest_s = SALIDA_S_DIR / f"{nombre_base}.webp"
        modo = MODO_FONDO.get(nombre_base, "segmentar")

        with Image.open(origen) as im:
            im_g, im_s = generar_par_tramado(im, args.metodo, modo_fondo=modo)
            im_g.save(dest_g, format="WEBP", lossless=True, method=6)
            im_s.save(dest_s, format="WEBP", lossless=True, method=6)

        kb_g = dest_g.stat().st_size / 1024
        kb_s = dest_s.stat().st_size / 1024
        print(
            f"  {nombre_base}.webp [fondo: {modo}] -> grande: {im_g.width}x{im_g.height} ({kb_g:.1f} KB) | "
            f"s/: {im_s.width}x{im_s.height} ({kb_s:.1f} KB)"
        )
        pares_hoja.append((nombre_base, origen, dest_g))

    if args.hoja is not None:
        generar_hoja_contacto(pares_hoja, args.hoja)
        print(f"Hoja de validación (7 pares a 300 px) guardada en: {args.hoja}")


if __name__ == "__main__":
    main()
