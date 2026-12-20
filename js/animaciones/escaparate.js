'use strict';
/* V06 · E4: muro vertical de prendas y fits, sin pin.
   La curva se calcula por panel según su distancia al centro del viewport. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const TRAMADOS = new Set([
    'chaqueta-tnf-roja-1',
    'zapatos-nauticos-bershka-1',
    'sueter-bershka-distressed-1',
    'sueter-streetwear-grafico-1',
    'fit-05-1',
    'fit-34-1',
    'fit-48-1',
  ]);
  const esMovil = () => (window.SavageMov ? window.SavageMov.esMovil() : window.matchMedia('(max-width: 640px)').matches);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let ignorarMutacion = false;
  let centros = [];

  function nombreBase(src) {
    if (!src) return '';
    const limpio = String(src).split('?')[0].split('#')[0];
    return (limpio.split('/').pop() || '').replace(/\.[^.]+$/, '');
  }

  function rutaTramado(base) {
    return esMovil() ? `img/tramados/s/${base}.webp` : `img/tramados/${base}.webp`;
  }

  function aplicarTramados() {
    const cuerpo = $('#dropCuerpo');
    if (!cuerpo) return;
    ignorarMutacion = true;
    try {
      $$('.muro__panel', cuerpo).forEach(panel => {
        const foto = $('.muro__foto', panel);
        if (!foto) return;
        const base = nombreBase(foto.getAttribute('src'));
        let capa = $('img.tramado', panel);
        if (!TRAMADOS.has(base)) {
          if (capa) capa.remove();
          return;
        }
        const src = rutaTramado(base);
        if (!capa) {
          capa = document.createElement('img');
          capa.className = 'tramado';
          capa.alt = '';
          capa.setAttribute('aria-hidden', 'true');
          capa.decoding = 'async';
          panel.appendChild(capa);
        }
        if (capa.getAttribute('src') !== src) capa.setAttribute('src', src);
      });
    } finally {
      ignorarMutacion = false;
    }
  }

  function limpiarCurva() {
    centros = [];
    $$('#dropCuerpo .muro__panel').forEach(panel => {
      panel.style.transform = '';
      panel.style.transformOrigin = '';
      panel.style.zIndex = '';
      panel.style.removeProperty('--brillo');
      panel.style.removeProperty('--texto-op');
      panel.classList.remove('en-centro');
    });
  }

  // offsetTop no incluye las transforms aplicadas a los paneles; por eso la
  // curva no se realimenta con su propio rectángulo animado.
  function centroDocumento(el) {
    let y = 0;
    let nodo = el;
    while (nodo) {
      y += nodo.offsetTop || 0;
      nodo = nodo.offsetParent;
    }
    return y + el.offsetHeight / 2;
  }

  function recalcular() {
    centros = $$('#dropCuerpo .muro__panel').map(centroDocumento);
  }

  function actualizarCurva() {
    const paneles = $$('#dropCuerpo .muro__panel');
    if (!paneles.length) return;
    if (centros.length !== paneles.length) recalcular();
    const vh = innerHeight || 1;
    const centroViewport = vh / 2;
    let cercano = Infinity;
    let activo = null;

    paneles.forEach((panel, i) => {
      const distancia = ((centros[i] || 0) - scrollY - centroViewport) / vh;
      const limitada = clamp(distancia, -1, 1);
      const absoluta = Math.min(1.5, Math.abs(distancia));
      // V13 (DS-19): la misma curva de 25° en móvil y escritorio. A 390 px
      // los paneles no se cortan feo, así que no hace falta bajar a 20°.
      const rotacion = limitada * 25;
      const escala = 1 - Math.min(.1, absoluta * .1);
      panel.style.transform = `perspective(1200px) rotateX(${rotacion.toFixed(2)}deg) scale(${escala.toFixed(3)})`;
      panel.style.transformOrigin = distancia < 0 ? '50% 100%' : '50% 0%';
      // Fuera del centro: panel oscurecido y texto atenuado.
      panel.style.setProperty('--brillo', Math.max(.45, 1 - absoluta * .55).toFixed(3));
      panel.style.setProperty('--texto-op', Math.max(.3, 1 - absoluta * .7).toFixed(3));
      panel.style.zIndex = String(Math.round(100 - absoluta * 50));
      if (absoluta < cercano) {
        cercano = absoluta;
        activo = panel;
      }
    });
    paneles.forEach(panel => panel.classList.toggle('en-centro', panel === activo && cercano < .35));
  }

  function definirEscena() {
    if (!window.SavageMov) return;
    window.SavageMov.registrar('muro', {
      montar() {
        const drop = $('#drop');
        if (!drop || !$('#dropCuerpo .muro__panel')) {
          limpiarCurva();
          return;
        }
        recalcular();
        if (window.ScrollTrigger) {
          window.ScrollTrigger.create({
            id: 'muro-curvo',
            trigger: drop,
            start: 'top bottom',
            end: 'bottom top',
            onUpdate: actualizarCurva,
            onRefresh() {
              recalcular();
              actualizarCurva();
            },
          });
        }
        actualizarCurva();
      },
      desmontar() {
        limpiarCurva();
      },
    });
  }

  function iniciar() {
    aplicarTramados();
    definirEscena();
    const cuerpo = $('#dropCuerpo');
    if (cuerpo) {
      const obs = new MutationObserver(() => {
        if (ignorarMutacion) return;
        aplicarTramados();
        definirEscena();
      });
      obs.observe(cuerpo, { childList: true });
    }
    // El índice fijo se atenúa mientras #drop ocupa el centro del viewport,
    // para que no pise los paneles del muro.
    const drop = $('#drop');
    const alternarIndice = () => {
      if (!drop) return;
      const r = drop.getBoundingClientRect();
      const centro = innerHeight / 2;
      document.documentElement.classList.toggle('en-drop', r.top <= centro && r.bottom >= centro);
    };
    addEventListener('scroll', alternarIndice, { passive: true });
    addEventListener('resize', alternarIndice);
    alternarIndice();
    const mqMovil = window.matchMedia('(max-width: 640px)');
    mqMovil.addEventListener('change', () => {
      aplicarTramados();
      definirEscena();
    });
    window.SavageMuro = {
      actualizar() {
        aplicarTramados();
        definirEscena();
      },
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  else iniciar();
})();
