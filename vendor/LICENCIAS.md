# Licencias de librerías y fuentes locales

| Librería o fuente | Versión | Licencia | Archivo |
| --- | --- | --- | --- |
| GSAP (`gsap`) | 3.15.1 | Standard "No Charge" GSAP License (Webflow) | `vendor/gsap/gsap.min.js`, `vendor/gsap/ScrollTrigger.min.js`, `vendor/gsap/LICENSE.txt` |
| Lenis (`lenis`) | 1.3.31 | MIT | `vendor/lenis/lenis.min.js`, `vendor/lenis/lenis.css`, `vendor/lenis/LICENSE` |
| Oswald (`@fontsource-variable/oswald`) | 5.3.1 | SIL Open Font License 1.1 | `vendor/fonts/oswald-latin-wght-normal.woff2`, `vendor/fonts/OFL-oswald.txt` |
| Schibsted Grotesk (`@fontsource-variable/schibsted-grotesk`) | 5.3.1 | SIL Open Font License 1.1 | `vendor/fonts/schibsted-grotesk-latin-wght-normal.woff2`, `vendor/fonts/OFL-schibsted-grotesk.txt` |
| Geist Mono (`@fontsource/geist-mono`) | 5.3.1 | SIL Open Font License 1.1 | `vendor/fonts/geist-mono-latin-400-normal.woff2`, `vendor/fonts/geist-mono-latin-500-normal.woff2`, `vendor/fonts/OFL-geist-mono.txt` |

## Notas

- Los nombres de archivo de las fuentes coinciden con los del paquete publicado.
- El paquete npm de GSAP 3.15.1 no incluye archivo de licencia; `vendor/gsap/LICENSE.txt` reproduce el texto oficial de https://gsap.com/standard-license/ (fecha de vigencia: 30 de abril de 2025; última modificación: 30 de mayo de 2025).
- Los archivos se obtuvieron de las versiones exactas publicadas en npm. El registro `registry.npmjs.org` estaba bloqueado por el control de aplicaciones de la red local (FortiGate, HTTP 403), por lo que se descargaron los mismos archivos publicados desde `unpkg.com` (copia de los paquetes de npm).
