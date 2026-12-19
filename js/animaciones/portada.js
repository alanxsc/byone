'use strict';
/* V06: E2 cambia los frames de la portada y E3 sustituye la V por la cápsula DROP.
   Todo cuelga de SavageMov; sin GSAP, pausa o movimiento reducido queda estático. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const portal = $('#portal');
  const inicio = $('#inicio');
  const marco = inicio && $('.portada__marco', inicio);
  let capas = [];
  let frames = [];
  let actual = -1;
  let portadaLista = false;

  /* ---------- E3 · Cápsula DROP ---------- */
  function iniciarPortal() {
    if (!portal) return;
    portal.innerHTML =
      '<div class="portal__escena">' +
        '<div class="portal__capsula" aria-hidden="true"><span class="portal__drop">DROP</span></div>' +
        '<div class="portal__velo" aria-hidden="true"></div>' +
      '</div>';

    if (!window.SavageMov) return;
    SavageMov.registrar('portal', {
      montar() {
        const caps = $('.portal__capsula', portal);
        const texto = $('.portal__drop', portal);
        const velo = $('.portal__velo', portal);
        if (!caps || !texto || !velo) return;
        const cobertura = () => {
          const ancho = caps.offsetWidth || innerWidth * .14;
          const alto = caps.offsetHeight || innerHeight * .6;
          return Math.max(innerWidth / ancho, innerHeight / alto) * 1.15;
        };
        gsap.timeline({
          scrollTrigger: {
            trigger: portal,
            start: 'top top',
            // V10 r2: el recorrido llega hasta que el portal sale por completo
            // ('bottom top'), así no queda un viewport entero de negro muerto
            // entre el velo y #drop: el velo termina cuando '01 DROP' ya está
            // arriba, con el padding de la hoja como único negro sobre él.
            end: 'bottom top',
            scrub: 0.5,
            invalidateOnRefresh: true,
          },
          // El scrub sigue después del último scroll; en móvil no hay ticker
          // de contraste, así que la cabecera se vuelve a pintar desde aquí.
          onUpdate: () => window.Escena?.pedir(),
        })
          .fromTo(caps, { scale: 1 }, { scale: cobertura, ease: 'power2.in', duration: 1 }, 0)
          .fromTo(texto, { opacity: 1 }, { opacity: 0, ease: 'none', duration: .2 }, .3)
          .fromTo(velo, { opacity: 0 }, { opacity: 1, ease: 'none', duration: .25 }, .75);
      },
      desmontar() {
        gsap.set(['.portal__capsula', '.portal__drop', '.portal__velo'], { clearProps: 'all' });
      },
    });
  }

  /* ---------- E2 · Frames de prendas y fits ---------- */
  function fotoSrc(f) {
    return f && (f.g || f.s) || '';
  }

  function baseFoto(src) {
    return String(src || '').split('?')[0].split('/').pop().replace(/\.[^.]+$/, '');
  }

  function fitNombre(f) {
    const m = baseFoto(fotoSrc(f)).match(/^fit-(\d+)/);
    return m ? `Fit ${m[1]}` : 'Fit';
  }

  function leerFrames() {
    if (!marco || typeof PRODUCTS === 'undefined' || typeof PORTADA === 'undefined' || typeof FITS === 'undefined') return;
    const prendas = [], fits = [];
    const vistas = new Set();
    const agregar = (f, alt, esFit = false) => {
      const src = fotoSrc(f);
      if (!src || vistas.has(src) || /fit-(01|02|03|04|10)(?:-|\.)/.test(src)) return;
      vistas.add(src);
      (esFit ? fits : prendas).push({ src, alt: alt || 'Fotografía de Savage Bolivia' });
    };

    const configurada = PORTADA.actos?.portada?.prenda && typeof ALL !== 'undefined' ? ALL[PORTADA.actos.portada.prenda] : null;
    if (configurada?.fotos?.[0]) agregar(configurada.fotos[0], configurada.name);
    else if (PORTADA.foto1) agregar(PORTADA.foto1, 'Fotografía de portada Savage');
    PRODUCTS.forEach(p => agregar(p.fotos?.[0], p.name));
    FITS.filter(f => /^fit-(05|34|48)(?:-|$)/.test(baseFoto(fotoSrc(f)))).forEach(f => agregar(f, fitNombre(f), true));

    // Si el catálogo tiene pocas prendas, se usan sus otras fotos reales para
    // llegar a cuatro frames sin inventar imágenes ni textos.
    if (prendas.length + fits.length < 4) {
      PRODUCTS.forEach(p => (p.fotos || []).slice(1).forEach(f => agregar(f, p.name)));
    }
    const combinados = [];
    for (let i = 0; i < Math.max(prendas.length, fits.length) && combinados.length < 6; i++) {
      if (i < prendas.length) combinados.push(prendas[i]);
      if (i < fits.length && combinados.length < 6) combinados.push(fits[i]);
    }
    frames = combinados;
    if (!frames.length) {
      const img = $('.portada__foto--actual', marco);
      if (img?.getAttribute('src')) frames.push({ src: img.getAttribute('src'), alt: img.alt });
    }
  }

  function pintar(i, animar = true) {
    if (!capas.length || !frames.length) return;
    i = Math.max(0, Math.min(frames.length - 1, i));
    const frame = frames[i];
    const visible = capas[0];
    const siguiente = capas[1];
    actual = i;
    if (!animar || !window.gsap) {
      visible.src = frame.src;
      visible.alt = frame.alt;
      if (window.gsap) window.gsap.set(siguiente, { opacity: 0 });
      return;
    }
    gsap.killTweensOf(capas);
    siguiente.src = frame.src;
    siguiente.alt = '';
    siguiente.setAttribute('aria-hidden', 'true');
    gsap.set(visible, { opacity: 1 });
    gsap.set(siguiente, { opacity: 0 });
    gsap.to(siguiente, {
      opacity: 1,
      duration: .08,
      ease: 'none',
      onComplete() {
        visible.src = frame.src;
        visible.alt = frame.alt;
        gsap.set(visible, { opacity: 1 });
        gsap.set(siguiente, { opacity: 0 });
      },
    });
  }

  function registrarPortada() {
    if (!window.SavageMov || !inicio || !capas.length) return;
    SavageMov.registrar('portada', {
      montar() {
        if (frames.length < 2) return;
        const estado = { progreso: 0 };
        gsap.to(estado, {
          progreso: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: inicio,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate() {
              const i = Math.min(frames.length - 1, Math.floor(estado.progreso * frames.length));
              if (i !== actual) pintar(i);
            },
          },
        });
      },
      desmontar() {
        if (window.gsap) gsap.set(capas, { clearProps: 'opacity' });
        pintar(0, false);
      },
    });
  }

  function iniciarPortada() {
    if (!marco || portadaLista) return;
    portadaLista = true;
    capas = $$('.portada__foto', marco);
    if (capas.length < 2) {
      const siguiente = document.createElement('img');
      siguiente.className = 'portada__foto portada__foto--siguiente';
      siguiente.alt = '';
      siguiente.setAttribute('aria-hidden', 'true');
      marco.appendChild(siguiente);
      capas = $$('.portada__foto', marco);
    }
    leerFrames();
    pintar(0, false);
    registrarPortada();
  }

  // tienda.js avisa cuando el catálogo ya tiene datos; así no se esperan
  // temporizadores ni se usan datos de demostración para construir los frames.
  window.SavagePortada = {
    actualizar() {
      if (!portadaLista) return;
      leerFrames();
      pintar(Math.max(0, actual), false);
      registrarPortada();
    },
  };

  iniciarPortal();
  if (document.readyState === 'complete') iniciarPortada();
  else document.addEventListener('DOMContentLoaded', iniciarPortada, { once: true });
})();
