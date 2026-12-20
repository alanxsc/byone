'use strict';
/* ==========================================================================
   W17b — Sigilos de fondo que se mueven con el scroll (img/sigilos/fondo/)
   Cada capa .sf tiene un ScrollTrigger con scrub entre la entrada y la salida
   de su sección; cada sigilo se desplaza en yPercent según data-prof (el signo
   invierte el sentido: las profundidades opuestas van en capas contrarias),
   con rotación suave y una escala leve. Solo transform: nada de filter, blur
   ni cambios de caja.

   Orden de los triggers (W16): refreshPriority: -1, así en cada refresh se
   miden después de los pins del Drop (refreshPriority: 100) y de E5–E7, que
   ya tienen su lugar. En #drop y #grupo el rango se mide sobre el pin-spacer
   (si existe) para que el trigger cubra todo el recorrido, incluido el pin;
   como el catálogo puede recrear ese spacer, la medición es una función que
   se evalúa de nuevo en cada refresh. En escritorio, las secciones muy
   altas sin pin (#tienda) acotan el rango a 3 veces el alto de la ventana
   para que el movimiento se mida por pantalla. En la capa fija .fondo el
   movimiento sigue al scroll total de la página.

   V13 (DS-19): el celular recupera la animación completa. Ya no hay versión
   recortada: el recorrido (data-prof) y la rotación son los mismos que en
   escritorio, también a 390 px. El rango de scroll en móvil sigue siendo el
   completo (ver rangoDe).

   Todo cuelga del núcleo de W07 (SavageMov.registrar): al pausar, con
   movimiento reducido o al cambiar de breakpoint, el ctx.revert() del núcleo
   revierte los triggers y los estilos inline, y los sigilos quedan visibles
   y quietos en su posición de reposo (la que pone el CSS).
   ========================================================================== */
(() => {
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  if (!window.SavageMov) return;

  /* Rango de scroll de una sección: 'top bottom' → 'bottom top'. Si la
     sección está dentro de un pin-spacer (Drop, #grupo), el recorrido
     incluye todo el pin. En escritorio, las secciones muy altas sin pin
     (#tienda) miden el recorrido por pantalla —3 veces el alto de la
     ventana— y no por la altura de la sección, para que en ~300 px de
     scroll se note el desplazamiento en capas; en móvil se conserva el
     rango completo. */
  function rangoDe(seccion, esEscritorio) {
    const medir = () => {
      const sp = seccion.closest('.pin-spacer');
      const el = sp || seccion;
      const r = el.getBoundingClientRect();
      return { arriba: r.top + window.scrollY, abajo: r.bottom + window.scrollY };
    };
    if (esEscritorio && seccion.id === 'inicio') {
      /* En escritorio, #inicio > .sf es sticky (100svh dentro de 170svh):
         el recorrido cubre el tramo fijo desde scroll 0 hasta que la portada
         empieza a salir, para que las capas opuestas se desplacen respecto
         a la portada quieta. */
      return {
        start: 0,
        end: () => Math.max(window.innerHeight * 0.7, medir().abajo - window.innerHeight),
      };
    }
    return {
      start: () => medir().arriba - window.innerHeight,
      end: () => {
        const m = medir();
        if (esEscritorio && !seccion.closest('.pin-spacer')) {
          const tope = m.arriba + window.innerHeight * 2;
          if (m.abajo - m.arriba > window.innerHeight * 2.5 && m.abajo > tope) return tope;
        }
        return m.abajo;
      },
    };
  }

  /* data-prof es un factor de profundidad: el signo marca el sentido y el
     valor el recorrido (yPercent dentro de ±30). La rotación acompaña al
     recorrido. V13: mismas fuerzas en móvil y en escritorio; a 390 px se
     probó el recorrido completo y no se ve exagerado, así que no se aplica
     el mínimo de 0.8 × prof. El alambre de púas (--5) además se desliza en
     xPercent. */
  function ajustesDe(sig) {
    const prof = parseFloat(sig.dataset.prof) || 0;
    const fuerza = prof;
    const giro = Math.sign(prof) * Math.min(15, 6 + Math.abs(prof) * 9);
    const alambre = sig.classList.contains('sf__s--5');
    return {
      desde: {
        yPercent: -fuerza * 30,
        rotation: -giro,
        scale: 1 - Math.abs(prof) * 0.05,
        ...(alambre ? { xPercent: -prof * 12 } : {}),
      },
      hasta: {
        yPercent: fuerza * 30,
        rotation: giro,
        scale: 1 + Math.abs(prof) * 0.08,
        ...(alambre ? { xPercent: prof * 12 } : {}),
      },
    };
  }

  const definicion = {
    montar() {
      const moviles = window.SavageMov.esMovil();

      $$('.sf').forEach((sf) => {
        const sigils = $$('.sf__s', sf);
        if (!sigils.length) return;
        const seccion = sf.closest('section, footer');
        const esFondo = !seccion; // .sf directo de la capa fija .fondo

        // will-change: transform solo mientras el sigilo está activo
        const WillChange = (self) => {
          sigils.forEach((s) => { s.style.willChange = self.isActive ? 'transform' : ''; });
        };

        const tl = window.gsap.timeline({
          scrollTrigger: esFondo ? {
            // Capa fija: el movimiento sigue al scroll total de la página
            start: 0,
            end: () => window.ScrollTrigger.maxScroll(window),
            scrub: true,
            refreshPriority: -1,
            onToggle: WillChange,
            onRefresh: WillChange,
          } : {
            trigger: seccion,
            ...rangoDe(seccion, !moviles),
            scrub: true,
            refreshPriority: -1,
            invalidateOnRefresh: true,
            onToggle: WillChange,
            onRefresh: WillChange,
          },
        });

        sigils.forEach((sig) => {
          const m = ajustesDe(sig);
          tl.fromTo(sig, m.desde, { ...m.hasta, ease: 'none', duration: 1 }, 0);
        });
      });
    },

    desmontar() {
      // Red de seguridad: el ctx.revert() del núcleo ya revierte los triggers
      // y las animaciones; aquí se limpian también el will-change, que se pone
      // a mano y no pasa por GSAP.
      const propios = $$('.sf__s');
      if (propios.length) window.gsap.set(propios, { clearProps: 'all' });
    },
  };

  function registrarEscena() {
    window.SavageMov.registrar('sigilos', definicion);
  }

  /* Registrar en window load: para entonces el Drop (DOM ready) y E5–E7
     (load, secciones.js) ya crearon sus pins, así el primer refresh de estas
     capas mide con el layout definitivo. Si el catálogo llega después y el
     Drop se vuelve a registrar, su refreshPriority: 100 lo mide primero y
     estas capas (priority -1) se vuelven a medir después, solas. */
  if (document.readyState === 'complete') {
    registrarEscena();
  } else {
    window.addEventListener('load', registrarEscena, { once: true });
  }
})();
