// Tramo portada: E1 apertura (la maneja escena.js) y E3 portal.
// E3: la «V» tribal crece con el scroll hasta tapar la pantalla en escritorio
// con movimiento; en móvil o sin movimiento queda estática sobre un degradado.
(() => {
  const portal = document.getElementById('portal');
  if (!portal) return;

  // La «V» es decorativa: la sección ya es aria-hidden y el img lleva alt vacío
  portal.innerHTML =
    '<div class="portal__escena">' +
      '<img src="img/sigilos/sigilo-portal.svg" alt="" class="portal__v">' +
      '<div class="portal__velo" aria-hidden="true"></div>' +
    '</div>';

  // Registro en el núcleo de movimiento (W07): el montar solo corre con GSAP,
  // sin «Pausar movimiento» y sin movimiento reducido.
  if (window.SavageMov) {
    SavageMov.registrar('portal', {
      montar() {
        // En móvil la «V» es estática (sin ScrollTrigger)
        if (SavageMov.esMovil()) return;
        // La V escala de 1 a 40 anclada sobre su vértice negro sólido; entre el
        // 65 % y el 90 % del recorrido el velo #080808 sube de 0 a 1 para dejar
        // la pantalla negro sólido justo antes del Drop.
        gsap.timeline({
          scrollTrigger: { trigger: portal, start: 'top top', end: 'bottom bottom', scrub: 0.5 },
        })
          .fromTo('.portal__v', { scale: 1 }, { scale: 40, ease: 'power2.in', duration: 1 }, 0)
          .fromTo('.portal__velo', { opacity: 0 }, { opacity: 1, ease: 'none', duration: 0.25 }, 0.65);
      },
      desmontar() {
        // Al desmontar (pausa, reduced motion o móvil) la V vuelve a su estado estático
        gsap.set(['.portal__v', '.portal__velo'], { clearProps: 'all' });
      },
    });
  }
})();
