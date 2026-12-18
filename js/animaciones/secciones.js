'use strict';
/* ==========================================================================
   Tramo secciones (W15):
   - E5 #manifiesto: cada línea sube y aparece al entrar; las fotos en línea
     se revelan de ancho 0 con clip-path, con un pequeño retraso tras su línea.
   - E6 tramo tienda: la palabra «Tienda» gigante cruza la pantalla en
     horizontal con el scroll.
   - E7 #grupo: la foto chica del centro crece hasta llenar la pantalla y
     empuja las palabras «Únete» / «al grupo» hacia los lados; al final
     aparecen la bajada y el botón. En móvil, sin pin: solo aparece la foto
     y el cierre al entrar.

   Todo cuelga del núcleo de W07 (SavageMov.registrar): el contexto de GSAP
   del núcleo revierte los ScrollTrigger, los pin-spacer y los estilos
   inline al pausar, con movimiento reducido o al cambiar de breakpoint.
   Sin JS, sin GSAP o con movimiento reducido el contenido se ve completo
   y en su lugar: los estados ocultos los pone GSAP al montar, nunca el CSS.

   Orden de los triggers (W16): se crean en el orden de la página (E5, E6, E7)
   y el carrusel del Drop (W09, arriba de todo esto) tiene refreshPriority:
   100, así en cada refresh su pin-spacer se mide primero y E5–E7 miden
   después con el layout ya definitivo, incluso cuando el catálogo vuelve a
   registrar el Drop. No hace falta recalcular start/end a mano.
   ========================================================================== */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const manifiesto = $('#manifiesto');
  const tramoTienda = $('section.tramo[data-acto="tienda"]');
  const grupo = $('#grupo');

  if (!window.SavageMov || (!manifiesto && !tramoTienda && !grupo)) return;

  /* Factor de escala E7: la foto debe cubrir el viewport completamente.
     Se mide en coordenadas relativas a #grupo (invariantes al scroll y al
     pin) y el centro no se mueve porque el scale usa el origen central.
     Con la foto centrada devuelve max(innerWidth/ancho, innerHeight/alto). */
  function factorCobertura(foto) {
    const fr = foto.getBoundingClientRect();
    const sr = grupo.getBoundingClientRect();
    const cx = fr.left + fr.width / 2 - sr.left;
    const cy = fr.top + fr.height / 2 - sr.top;
    const ancho = foto.offsetWidth;
    const alto = foto.offsetHeight;
    if (!ancho || !alto) return 1;
    const sx = (2 * Math.max(cx, window.innerWidth - cx)) / ancho;
    const sy = (2 * Math.max(cy, window.innerHeight - cy)) / alto;
    return Math.max(sx, sy);
  }

  const definicion = {
    montar() {
      /* ---------- E5 · Manifiesto ---------- */
      if (manifiesto) {
        $$('.m-linea', manifiesto).forEach((linea) => {
          gsap.fromTo(linea,
            { y: 40, opacity: 0 },
            {
              y: 0, opacity: 1, duration: 0.9, ease: 'power3.out',
              scrollTrigger: { trigger: linea, start: 'top 85%', once: true },
            });

          const foto = $('.m-foto', linea);
          if (foto) {
            gsap.fromTo(foto,
              { clipPath: 'inset(0 50% 0 50%)' },
              {
                clipPath: 'inset(0 0% 0 0%)', duration: 1, ease: 'power3.out', delay: 0.15,
                scrollTrigger: { trigger: linea, start: 'top 85%', once: true },
              });
          }
        });
      }

      /* ---------- E6 · Tienda: la palabra cruza en horizontal ---------- */
      const palabraTienda = tramoTienda && $('p.palabra', tramoTienda);
      if (tramoTienda && palabraTienda) {
        gsap.fromTo(palabraTienda,
          { xPercent: 20 },
          {
            xPercent: -60, ease: 'none',
            scrollTrigger: {
              trigger: tramoTienda,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 1,
            },
          });
      }

      /* ---------- E7 · Grupo ---------- */
      if (grupo) {
        const foto = $('.grupo__foto', grupo);
        const pals = $$('.grupo__pal', grupo);
        const cierre = $$('.grupo__bajada, .grupo__boton', grupo);

        if (SavageMov.esMovil()) {
          // Móvil: sin pin. La foto aparece creciendo y el cierre al entrar.
          if (foto) {
            gsap.fromTo(foto,
              { scale: 0.8 },
              {
                scale: 1, duration: 0.9, ease: 'power2.out',
                scrollTrigger: { trigger: grupo, start: 'top 85%', once: true },
              });
          }
          if (cierre.length) {
            gsap.fromTo(cierre,
              { y: 30, opacity: 0 },
              {
                y: 0, opacity: 1, duration: 0.7, ease: 'power2.out', stagger: 0.1,
                scrollTrigger: { trigger: grupo, start: 'top 80%', once: true },
              });
          }
        } else if (foto && pals.length === 2 && cierre.length) {
          // Escritorio: pin + scrub. La foto cubre la pantalla, las palabras
          // se van a los lados y se apagan, y entonces suben bajada y botón
          // (encima de la foto, con position/z-index desde tienda.css).
          gsap.timeline({
            scrollTrigger: {
              trigger: grupo,
              start: 'top top',
              end: '+=120%',
              pin: true,
              scrub: 1,
              invalidateOnRefresh: true,
            },
          })
            .fromTo(foto, { scale: 1 }, { scale: () => factorCobertura(foto), ease: 'none', duration: 0.8 }, 0)
            .fromTo(pals[0], { xPercent: 0 }, { xPercent: -120, ease: 'none', duration: 0.8 }, 0)
            .fromTo(pals[1], { xPercent: 0 }, { xPercent: 120, ease: 'none', duration: 0.8 }, 0)
            .to(pals, { opacity: 0, duration: 0.2, ease: 'none' }, 0.6)
            // Al subir el cierre, la foto se atenúa a 0.4 sobre el fondo
            // --noche de #grupo: la bajada en blanco con sombra (tienda.css)
            // conserva contraste AA sobre las zonas claras de la foto.
            .to(foto, { opacity: 0.4, duration: 0.3, ease: 'none' }, 0.75)
            .fromTo(cierre,
              { y: 40, opacity: 0 },
              { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out', stagger: 0.05 }, 0.75);
        }
      }
    },

    desmontar() {
      // El ctx.revert() del núcleo ya revierte todo; esto es una red de
      // seguridad para que no queden estilos inline ni pin-spacer. Solo
      // sobre los elementos de esta escena.
      const propios = [];
      if (manifiesto) propios.push(...$$('.m-linea, .m-foto', manifiesto));
      const palabraTienda = tramoTienda && $('p.palabra', tramoTienda);
      if (palabraTienda) propios.push(palabraTienda);
      if (grupo) propios.push(...$$('.grupo__foto, .grupo__pal, .grupo__bajada, .grupo__boton', grupo));
      if (propios.length) gsap.set(propios, { clearProps: 'all' });
    },
  };

  function registrarEscena() {
    window.SavageMov.registrar('secciones', definicion);
  }

  /* Registrar en window load: la creación inicial ocurre con el layout ya
     asentado. Si el catálogo llega después y el Drop se vuelve a registrar,
     su trigger tiene refreshPriority: 100 (escaparate.js), así el refresh
     deja E5–E7 medidos sobre el pin-spacer nuevo sin parches aquí. */
  if (document.readyState === 'complete') {
    registrarEscena();
  } else {
    window.addEventListener('load', registrarEscena, { once: true });
  }
})();
