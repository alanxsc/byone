'use strict';
/* ==========================================================================
   Tramo escaparate (W09):
   - E4 Drop: carrusel curvo en escritorio con scroll (pin 280vh + scrub 0.6)
     y fila horizontal nativa con snap en móvil o sin movimiento.
   - Tramado en Drop y Fits: superposición tramada que pasa a color con hover,
     foco o al centrarse en móvil.
   ========================================================================== */
(() => {
  const TRAMADOS = new Set([
    'chaqueta-tnf-roja-1',
    'zapatos-nauticos-bershka-1',
    'sueter-bershka-distressed-1',
    'sueter-streetwear-grafico-1',
    'fit-05-1',
    'fit-34-1',
    'fit-48-1',
  ]);

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const dos = n => String(n).padStart(2, '0');
  const esMovil = () => (window.SavageMov ? window.SavageMov.esMovil() : window.matchMedia('(max-width: 640px)').matches);

  let ioDrop = null;
  let ioFits = null;
  let ignorarMutacionDrop = false;
  let ignorarMutacionFits = false;

  /* ---------- Utilidades de tramado ---------- */
  function nombreBase(src) {
    if (!src) return '';
    const limpio = String(src).split('?')[0].split('#')[0];
    const archivo = limpio.split('/').pop() || '';
    return archivo.replace(/\.[^.]+$/, '');
  }

  function rutaTramado(base) {
    return esMovil() ? `img/tramados/s/${base}.webp` : `img/tramados/${base}.webp`;
  }

  function aplicarTramadosEn(contenedores, selectorImg) {
    contenedores.forEach(cont => {
      const foto = cont.querySelector(selectorImg);
      if (!foto) return;
      const base = nombreBase(foto.getAttribute('src'));
      const existente = cont.querySelector('img.tramado');
      if (!TRAMADOS.has(base)) {
        if (existente) existente.remove();
        return;
      }
      const src = rutaTramado(base);
      if (existente) {
        if (existente.getAttribute('src') !== src) existente.setAttribute('src', src);
        return;
      }
      const capa = document.createElement('img');
      capa.className = 'tramado';
      capa.src = src;
      capa.alt = '';
      capa.setAttribute('aria-hidden', 'true');
      capa.decoding = 'async';
      cont.appendChild(capa);
    });
  }

  function aplicarTramadosDrop() {
    const cuerpo = $('#dropCuerpo');
    if (!cuerpo) return;
    ignorarMutacionDrop = true;
    aplicarTramadosEn($$('.prenda__foto', cuerpo), 'img:not(.tramado):not(.alt)');
    ignorarMutacionDrop = false;
  }

  function aplicarTramadosFits() {
    const grid = $('#fitsGrid');
    if (!grid) return;
    ignorarMutacionFits = true;
    aplicarTramadosEn($$('button[data-action="visor"]', grid), 'img:not(.tramado)');
    ignorarMutacionFits = false;
    configurarObservadorFits();
  }

  /* ---------- Observador de centro en móvil (≥ 60 % visible) ---------- */
  function limpiarObservadorDrop() {
    if (ioDrop) {
      ioDrop.disconnect();
      ioDrop = null;
    }
    $$('#dropCuerpo .prenda.en-centro').forEach(el => el.classList.remove('en-centro'));
  }

  function configurarObservadorDrop() {
    limpiarObservadorDrop();
    if (!esMovil() || typeof IntersectionObserver !== 'function') return;
    const grilla = $('#dropCuerpo .grilla');
    if (!grilla) return;
    const tarjetas = $$('.prenda', grilla);
    if (!tarjetas.length) return;
    ioDrop = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          entry.target.classList.toggle('en-centro', entry.isIntersecting && entry.intersectionRatio >= 0.6);
        });
      },
      { root: grilla, threshold: [0, 0.6, 1] }
    );
    tarjetas.forEach(t => ioDrop.observe(t));
  }

  function limpiarObservadorFits() {
    if (ioFits) {
      ioFits.disconnect();
      ioFits = null;
    }
    $$('#fitsGrid button.en-centro').forEach(el => el.classList.remove('en-centro'));
  }

  function configurarObservadorFits() {
    limpiarObservadorFits();
    if (!esMovil() || typeof IntersectionObserver !== 'function') return;
    const botones = $$('#fitsGrid button[data-action="visor"]');
    if (!botones.length) return;
    ioFits = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          entry.target.classList.toggle('en-centro', entry.isIntersecting && entry.intersectionRatio >= 0.6);
        });
      },
      { root: null, threshold: [0, 0.6, 1] }
    );
    botones.forEach(b => ioFits.observe(b));
  }

  /* ---------- Escenario, contador y modo nativo del Drop ---------- */
  function asegurarEscenario(grilla) {
    if (!grilla) return null;
    if (grilla.parentElement && grilla.parentElement.classList.contains('drop-escenario')) {
      return grilla.parentElement;
    }
    const escenario = document.createElement('div');
    escenario.className = 'drop-escenario';
    ignorarMutacionDrop = true;
    grilla.parentNode.insertBefore(escenario, grilla);
    escenario.appendChild(grilla);
    ignorarMutacionDrop = false;
    return escenario;
  }

  function asegurarContador(total) {
    const cuerpo = $('#dropCuerpo');
    if (!cuerpo) return null;
    let cont = $('.drop-contador', cuerpo);
    if (!cont) {
      ignorarMutacionDrop = true;
      cont = document.createElement('p');
      cont.className = 'drop-contador';
      cont.setAttribute('aria-live', 'off');
      const destino = $('.drop-escenario', cuerpo) || $('.grilla', cuerpo);
      if (destino) cuerpo.insertBefore(cont, destino);
      else cuerpo.appendChild(cont);
      ignorarMutacionDrop = false;
    }
    cont.dataset.actual = '01';
    cont.innerHTML = `<b>01</b> / ${dos(total)}`;
    return cont;
  }

  function configurarModoNativo() {
    const dropSec = $('#drop');
    const grilla = $('#dropCuerpo .grilla');
    if (dropSec) dropSec.classList.remove('drop--curvo');
    if (grilla) {
      grilla.style.transform = '';
      grilla.setAttribute('tabindex', '0');
      grilla.setAttribute('aria-label', 'Lo último, desliza para ver más');
      $$('.prenda', grilla).forEach(card => {
        card.style.transform = '';
        card.style.opacity = '';
        card.style.zIndex = '';
      });
    }
    const cont = $('#dropCuerpo .drop-contador');
    if (cont) cont.hidden = true;
    configurarObservadorDrop();
  }

  /* ---------- Escena GSAP para el Drop (escritorio > 640 px) ---------- */
  function definirEscenaDrop() {
    if (!window.SavageMov) return;

    window.SavageMov.registrar('drop', {
      montar() {
        aplicarTramadosDrop();
        aplicarTramadosFits();

        const dropSec = $('#drop');
        const grilla = $('#dropCuerpo .grilla');
        if (!dropSec || !grilla) return;

        const tarjetas = $$('.prenda', grilla);
        if (!tarjetas.length) return;

        if (esMovil()) {
          configurarModoNativo();
          return;
        }

        limpiarObservadorDrop();
        dropSec.classList.add('drop--curvo');
        grilla.removeAttribute('tabindex');
        grilla.removeAttribute('aria-label');

        const escenario = asegurarEscenario(grilla);
        const contador = asegurarContador(tarjetas.length);
        if (contador) contador.hidden = false;

        let anchoEsc = 0;
        let centroEsc = 0;
        let grillaOffset = 0;
        let centros = [];
        let startX = 0;
        let endX = 0;

        function recalcularMedidas() {
          // Medidas relativas al área real del carrusel (.drop-escenario dentro de .hoja__in)
          const rectEsc = escenario ? escenario.getBoundingClientRect() : null;
          anchoEsc = (rectEsc && rectEsc.width) || (escenario && escenario.clientWidth) || window.innerWidth || 1440;
          centroEsc = anchoEsc / 2;
          grillaOffset = grilla.offsetLeft;
          centros = tarjetas.map(card => card.offsetLeft + card.offsetWidth / 2);
          startX = centroEsc - (grillaOffset + centros[0]);
          endX = centroEsc - (grillaOffset + centros[centros.length - 1]);
        }

        function actualizarCurva() {
          const curX = Number(window.gsap.getProperty(grilla, 'x')) || 0;
          const mitad = (anchoEsc || window.innerWidth || 1440) * 0.5;
          let minDist = Infinity;
          let activa = 0;

          for (let i = 0; i < tarjetas.length; i++) {
            const centroCard = grillaOffset + curX + centros[i];
            const dist = centroCard - centroEsc;
            const d = clamp(dist / mitad, -1.5, 1.5);
            const absD = Math.abs(d);
            const rotY = d * -24;
            const transZ = -absD * 120;
            const op = Math.max(0.35, 1 - (absD / 1.5) * 0.65);

            tarjetas[i].style.transform = `translateZ(${transZ.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg)`;
            tarjetas[i].style.opacity = op.toFixed(3);
            tarjetas[i].style.zIndex = String(Math.round(100 - absD * 50));

            const rawDist = Math.abs(dist);
            if (rawDist < minDist) {
              minDist = rawDist;
              activa = i;
            }
          }

          if (contador) {
            const num = dos(activa + 1);
            if (contador.dataset.actual !== num) {
              contador.dataset.actual = num;
              contador.innerHTML = `<b>${num}</b> / ${dos(tarjetas.length)}`;
            }
          }
        }

        recalcularMedidas();

        window.gsap.fromTo(
          grilla,
          { x: () => startX },
          {
            x: () => endX,
            ease: 'none',
            onUpdate: actualizarCurva,
            scrollTrigger: {
              id: 'drop-carrusel',
              trigger: dropSec,
              start: 'top top',
              end: () => '+=' + Math.round(window.innerHeight * 2.8),
              pin: true,
              scrub: 0.6,
              invalidateOnRefresh: true,
              // W16: su pin-spacer cambia el layout de las escenas de abajo (E5–E7).
              // Alta prioridad: en cada refresh este trigger se mide primero y los de
              // E5–E7 miden después, con el spacer ya en su lugar. Así el Drop puede
              // registrarse de nuevo cuando llega el catálogo sin desfasarlos.
              refreshPriority: 100,
              onRefreshInit: recalcularMedidas,
              onRefresh: actualizarCurva,
              onUpdate: actualizarCurva,
            },
          }
        );

        actualizarCurva();
      },

      desmontar() {
        configurarModoNativo();
      },
    });
  }

  /* ---------- Arranque y observadores de DOM ---------- */
  function iniciar() {
    const dropCuerpo = $('#dropCuerpo');
    const fitsGrid = $('#fitsGrid');

    aplicarTramadosDrop();
    aplicarTramadosFits();
    configurarModoNativo();
    definirEscenaDrop();

    if (dropCuerpo) {
      const obsDrop = new MutationObserver(() => {
        if (ignorarMutacionDrop) return;
        aplicarTramadosDrop();
        if (window.SavageMov && window.SavageMov.activo() && !esMovil()) {
          definirEscenaDrop();
        } else {
          configurarModoNativo();
        }
      });
      obsDrop.observe(dropCuerpo, { childList: true });
    }

    if (fitsGrid) {
      const obsFits = new MutationObserver(() => {
        if (ignorarMutacionFits) return;
        aplicarTramadosFits();
      });
      obsFits.observe(fitsGrid, { childList: true });
    }

    // Actualizar rutas de tramado y observadores al cambiar de breakpoint
    const mqMovil = window.matchMedia('(max-width: 640px)');
    mqMovil.addEventListener('change', () => {
      aplicarTramadosDrop();
      aplicarTramadosFits();
      if (!window.SavageMov || !window.SavageMov.activo() || esMovil()) {
        configurarModoNativo();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  } else {
    iniciar();
  }
})();
