'use strict';
/* ==========================================================================
   Tramo secciones (V07):
   - E5 #manifiesto: revelado palabra por palabra con el scroll (scrub), de
     tinta al 25 % a tinta completa, junto con las fotos chicas en línea.
   - E6 tramo tienda: la palabra «CATÁLOGO» gigante en .display--grueso cruza
     en horizontal con el scroll.
   - E7 #grupo: sobre papel, la foto chica del centro crece hasta llenar la
     pantalla y empuja las palabras «Únete» / «al grupo» hacia los lados; al
     final se oscurece el velo de la foto y aparecen la bajada y el botón.
     En móvil, sin pin: aparecen la foto y el cierre al entrar.
   - E8 #pedidos (inicio): la foto de fondo pasa de nítida a desenfocada
     (blur(14px), solo en este tramo) con el scroll.

   Todo cuelga del núcleo de W07 (SavageMov.registrar): el contexto de GSAP
   revierte los ScrollTrigger, los pin-spacer y los estilos inline al pausar,
   con movimiento reducido o al cambiar de breakpoint. Sin JS, sin GSAP o con
   movimiento reducido todo queda legible y en su lugar: palabras en tinta,
   sin desenfoque y con la foto de fondo atenuada.
   ========================================================================== */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const manifiesto = $('#manifiesto');
  const tramoTienda = $('section.tramo[data-acto="tienda"]');
  const grupo = $('#grupo');
  const pedidos = $('#pedidos');
  const fotoPedidos = pedidos && $('.pedidos-wa__foto', pedidos);

  if (!window.SavageMov || (!manifiesto && !tramoTienda && !grupo && !fotoPedidos)) return;

  /* Factor de escala E7: la foto debe cubrir el viewport completamente.
     Se mide en coordenadas relativas a #grupo (invariantes al scroll y al
     pin) y el centro no se mueve porque el scale usa el origen central. */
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
      /* ---------- E5 · Manifiesto: revelado palabra por palabra ---------- */
      if (manifiesto) {
        const bloque = $('.m-bloque', manifiesto) || manifiesto;
        const piezas = $$('.m-palabra, .m-foto', manifiesto);
        if (piezas.length) {
          const tlManifiesto = gsap.timeline({
            scrollTrigger: {
              trigger: bloque,
              start: SavageMov.esMovil() ? 'top 78%' : 'top 64%',
              // V10 r2: en escritorio el revelado termina antes ('bottom 70%'
              // en vez de 'bottom 62%') para que la última línea («A TODA
              // BOLIVIA») llegue a tinta plena cuando la sección 03 asoma por
              // abajo. Medido a 1440x900: con 65% quedaba al 40 % de tinta en
              // la costura; con 70% llega a 100 %. En móvil ya llega completo.
              end: SavageMov.esMovil() ? 'bottom 52%' : 'bottom 70%',
              scrub: 0.4,
            },
          });

          piezas.forEach((el, i) => {
            const t = i * 0.14;
            if (el.classList.contains('m-foto')) {
              tlManifiesto.fromTo(el,
                { opacity: 0.35, clipPath: 'inset(0 28% 0 28%)' },
                { opacity: 1, clipPath: 'inset(0 0% 0 0%)', duration: 0.4, ease: 'power2.out' },
                t);
            } else {
              tlManifiesto.fromTo(el,
                { color: 'rgba(20, 19, 18, 0.25)' },
                { color: '#141312', duration: 0.35, ease: 'none' },
                t);
            }
          });
        }
      }

      /* ---------- E6 · Palabra «Catálogo» cruzando en horizontal ---------- */
      const palabraTienda = tramoTienda && $('p.palabra', tramoTienda);
      if (tramoTienda && palabraTienda) {
        gsap.fromTo(palabraTienda,
          { xPercent: 24 },
          {
            xPercent: -34, ease: 'none',
            scrollTrigger: {
              trigger: tramoTienda,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.6,
            },
          });
      }

      /* ---------- E7 · Grupo ---------- */
      if (grupo) {
        const foto = $('.grupo__foto', grupo);
        const fotoVelo = $('.grupo__foto-velo', grupo);
        const pals = $$('.grupo__pal', grupo);
        const bajada = $('.grupo__bajada', grupo);
        const boton = $('.grupo__boton', grupo);
        const cierre = [bajada, boton].filter(Boolean);

        if (SavageMov.esMovil()) {
          // Móvil: sin pin. La foto aparece creciendo y el cierre al entrar.
          if (foto) {
            gsap.fromTo(foto,
              { scale: 0.86 },
              {
                scale: 1, duration: 0.8, ease: 'power2.out',
                scrollTrigger: { trigger: grupo, start: 'top 85%', once: true },
              });
          }
          if (cierre.length) {
            gsap.fromTo(cierre,
              { y: 24, opacity: 0 },
              {
                y: 0, opacity: 1, duration: 0.7, ease: 'power2.out', stagger: 0.1,
                scrollTrigger: { trigger: grupo, start: 'top 80%', once: true },
              });
          }
        } else if (foto && pals.length === 2 && cierre.length) {
          // Escritorio: pin + scrub. Sobre papel, la foto crece hasta cubrir la
          // pantalla y empuja las palabras grises; luego oscurece su velo y
          // sube el cierre en alto contraste (blanco + cápsula clara).
          if (bajada) {
            gsap.set(bajada, { color: '#f4f2ef', textShadow: '0 1px 12px rgba(0, 0, 0, .75)' });
          }
          if (boton) {
            gsap.set(boton, { backgroundColor: '#f4f2ef', color: '#141312' });
          }

          const tlGrupo = gsap.timeline({
            scrollTrigger: {
              trigger: grupo,
              start: 'top top',
              end: '+=120%',
              pin: true,
              scrub: 0.8,
              invalidateOnRefresh: true,
            },
          })
            .fromTo(foto, { scale: 1 }, { scale: () => factorCobertura(foto), ease: 'none', duration: 0.78 }, 0)
            .fromTo(pals[0], { xPercent: 0 }, { xPercent: -120, ease: 'none', duration: 0.74 }, 0)
            .fromTo(pals[1], { xPercent: 0 }, { xPercent: 120, ease: 'none', duration: 0.74 }, 0)
            .to(pals, { opacity: 0, duration: 0.22, ease: 'none' }, 0.5);

          if (fotoVelo) {
            tlGrupo.fromTo(fotoVelo, { opacity: 0 }, { opacity: 1, duration: 0.26, ease: 'none' }, 0.68);
          }

          tlGrupo.fromTo(cierre,
            { y: 36, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.24, ease: 'power2.out', stagger: 0.05 }, 0.74);
        }
      }

      /* ---------- E8 · Pedidos (inicio): desenfoque de la foto de fondo ---------- */
      if (pedidos && fotoPedidos) {
        gsap.fromTo(fotoPedidos,
          { filter: 'blur(0px)', opacity: 0.72 },
          {
            filter: 'blur(14px)',
            opacity: 0.58,
            ease: 'none',
            scrollTrigger: {
              trigger: pedidos,
              start: 'top 95%',
              end: 'top 25%',
              scrub: 0.5,
            },
          });
      }
    },

    desmontar() {
      // El ctx.revert() del núcleo ya revierte todo; red de seguridad para no
      // dejar estilos inline en los elementos de esta escena.
      const propios = [];
      if (manifiesto) propios.push(...$$('.m-linea, .m-palabra, .m-foto', manifiesto));
      const palabraTienda = tramoTienda && $('p.palabra', tramoTienda);
      if (palabraTienda) propios.push(palabraTienda);
      if (grupo) propios.push(...$$('.grupo__foto, .grupo__foto-velo, .grupo__pal, .grupo__bajada, .grupo__boton', grupo));
      if (fotoPedidos) propios.push(fotoPedidos);
      if (propios.length) gsap.set(propios, { clearProps: 'all' });
    },
  };

  function registrarEscena() {
    window.SavageMov.registrar('secciones', definicion);
  }

  /* Registrar en window load: la creación inicial ocurre con el layout ya
     asentado. Si el catálogo llega después y el Drop se vuelve a registrar,
     su trigger tiene refreshPriority: 100 (escaparate.js), así el refresh
     deja E5–E8 medidos sobre el pin-spacer nuevo sin parches aquí. */
  if (document.readyState === 'complete') {
    registrarEscena();
  } else {
    window.addEventListener('load', registrarEscena, { once: true });
  }
})();
