'use strict';
/* ==========================================================================
   Núcleo de movimiento (W07):
   Controlador único de GSAP + ScrollTrigger + Lenis para Savage Bolivia.
   Respeta la clase `pausa` en <html> y `prefers-reduced-motion: reduce`,
   y gestiona el ciclo de vida (montar / desmontar) de las escenas registradas.
   ========================================================================== */
(() => {
  const raiz = document.documentElement;
  const mqReducido = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqMovil = window.matchMedia('(max-width: 640px)');

  /** @type {Map<string, { nombre: string, montar: Function|null, desmontar: Function|null, ctx: any, montada: boolean }>} */
  const escenas = new Map();

  let lenis = null;
  let iniciado = false;
  let estadoActivo = false;
  let estadoMovil = mqMovil.matches;

  // Callback estable para el ticker de GSAP (evita duplicados al añadir/quitar)
  function tickLenis(tiempo) {
    if (lenis) lenis.raf(tiempo * 1000);
  }

  function tieneGsap() {
    return Boolean(window.gsap && window.ScrollTrigger);
  }

  function esMovil() {
    return mqMovil.matches;
  }

  function activo() {
    return tieneGsap() && !raiz.classList.contains('pausa') && !mqReducido.matches;
  }

  function iniciarLenis() {
    if (lenis || esMovil() || !activo() || typeof window.Lenis !== 'function') return;
    lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true });
    lenis.on('scroll', window.ScrollTrigger.update);
    window.gsap.ticker.add(tickLenis);
    window.gsap.ticker.lagSmoothing(0);
  }

  function destruirLenis() {
    if (!lenis) return;
    if (window.gsap && window.gsap.ticker) {
      window.gsap.ticker.remove(tickLenis);
    }
    try {
      lenis.destroy();
    } catch {
      /* ignorar si ya estaba destruido */
    }
    lenis = null;
  }

  function montarEscena(escena) {
    if (escena.montada || !activo()) return;
    escena.montada = true;
    if (typeof escena.montar === 'function') {
      escena.ctx = window.gsap.context((ctx) => {
        escena.montar(ctx);
      });
    }
  }

  function desmontarEscena(escena) {
    if (!escena.montada) return;
    if (escena.ctx) {
      escena.ctx.revert();
      escena.ctx = null;
    }
    if (typeof escena.desmontar === 'function') {
      escena.desmontar();
    }
    escena.montada = false;
  }

  function desmontarTodo() {
    escenas.forEach(desmontarEscena);
    destruirLenis();
    if (tieneGsap()) {
      window.ScrollTrigger.refresh();
    }
  }

  function montarTodo() {
    if (!activo()) return;
    if (!esMovil()) {
      iniciarLenis();
    }
    escenas.forEach(montarEscena);
    if (tieneGsap()) {
      window.ScrollTrigger.refresh();
    }
  }

  function sincronizar() {
    if (!iniciado) return;
    const ahoraActivo = activo();
    const ahoraMovil = esMovil();

    // Ignorar cambios en otras clases de <html> (ej. con-indice, en-cierre)
    if (ahoraActivo === estadoActivo && ahoraMovil === estadoMovil) return;

    if (estadoActivo) {
      desmontarTodo();
    }

    estadoActivo = ahoraActivo;
    estadoMovil = ahoraMovil;

    if (ahoraActivo) {
      montarTodo();
    }
  }

  function registrar(nombre, definicion) {
    if (!nombre || !definicion) return;
    const anterior = escenas.get(nombre);
    if (anterior) {
      desmontarEscena(anterior);
    }
    const escena = {
      nombre: String(nombre),
      montar: typeof definicion.montar === 'function' ? definicion.montar : null,
      desmontar: typeof definicion.desmontar === 'function' ? definicion.desmontar : null,
      ctx: null,
      montada: false,
    };
    escenas.set(escena.nombre, escena);

    // Si el núcleo ya arrancó y el movimiento está activo, montar al instante
    if (iniciado && estadoActivo) {
      montarEscena(escena);
      if (tieneGsap()) {
        window.ScrollTrigger.refresh();
      }
    }
  }

  function arrancar() {
    if (iniciado) return;
    iniciado = true;

    if (tieneGsap()) {
      window.gsap.registerPlugin(window.ScrollTrigger);
      // V13 (DS-19): al aparecer o esconderse la barra de direcciones del
      // celular, ScrollTrigger no recalcula los pins (evita saltos). Lenis
      // sigue sin activarse en móvil (ver iniciarLenis).
      window.ScrollTrigger.config({ ignoreMobileResize: true });
    }

    estadoMovil = esMovil();
    estadoActivo = activo();

    if (estadoActivo) {
      montarTodo();
    }

    // Observar cambios de la clase `pausa` en <html>
    const observador = new MutationObserver(sincronizar);
    observador.observe(raiz, { attributes: true, attributeFilter: ['class'] });

    // Escuchar cambios de preferencia del sistema y de breakpoint
    mqReducido.addEventListener('change', sincronizar);
    mqMovil.addEventListener('change', sincronizar);
  }

  // Exponer la API pública inmediatamente para que las escenas puedan registrarse
  window.SavageMov = {
    activo,
    registrar,
    esMovil,
    get lenis() {
      return lenis;
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', arrancar, { once: true });
  } else {
    arrancar();
  }
})();
