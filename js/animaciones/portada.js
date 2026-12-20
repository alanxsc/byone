'use strict';
/* V14: portada con el logo Savage cromado como protagonista.
   Al hacer scroll el destello recorre el cromo (background-position de la
   capa de brillo), el logo gira en 3D, escala y sale hacia arriba para dejar
   paso al muro #drop. Todo cuelga de SavageMov; sin GSAP, pausa o movimiento
   reducido el logo queda quieto y cromado. */
(() => {
  const inicio = document.getElementById('inicio');
  const marca = inicio && inicio.querySelector('.portada__marca');
  if (!inicio || !marca || !window.SavageMov) return;

  const BRILLO_INICIAL = -80;
  const BRILLO_FINAL = 220;

  function iniciarPortada() {
    if (!window.gsap || !window.ScrollTrigger) return;
    SavageMov.registrar('portada', {
      montar() {
        // En reposo (progreso 0) manda el destello en bucle de CSS; al
        // empezar el scroll, GSAP toma el background-position con scrub.
        const aplicar = p => {
          marca.style.setProperty('--brillo', `${(BRILLO_INICIAL + (BRILLO_FINAL - BRILLO_INICIAL) * p).toFixed(2)}%`);
          inicio.classList.toggle('portada--scrub', p > 0.002);
        };
        aplicar(0);
        gsap.set(marca, {
          transformPerspective: 1400,
          transformOrigin: '50% 45%',
          rotationX: 0,
          rotationY: 0,
          scale: 1,
          y: 0,
          opacity: 1,
        });

        const linea = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: inicio,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate(self) {
              aplicar(self.progress);
            },
            onRefresh(self) {
              aplicar(self.progress);
            },
          },
        });

        // Giro 3D suave durante todo el tramo.
        linea.to(marca, { rotationX: 25, rotationY: 7, duration: 1 }, 0);
        // Escala de 1 a 1.15 (1.06 en móvil, para no cortarse a los lados) y,
        // en el último tercio, sale hacia arriba y se funde.
        const movil = SavageMov.esMovil();
        if (movil) gsap.set(marca, { transformOrigin: '50% 30%' });
        linea.to(marca, { scale: movil ? 1.06 : 1.15, duration: 0.68 }, 0);
        linea.to(marca, { y: '-38vh', opacity: 0, duration: 0.32, ease: 'power1.in' }, 0.68);
      },
      desmontar() {
        inicio.classList.remove('portada--scrub');
        marca.style.removeProperty('--brillo');
        if (window.gsap) gsap.set(marca, { clearProps: 'transform,opacity' });
      },
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarPortada, { once: true });
  } else {
    iniciarPortada();
  }
})();
