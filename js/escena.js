'use strict';
/* ==========================================================================
   Escena: apertura, fondo fijo (zoom lento y fundido con grano de papel),
   color de la cabecera, índice activo y «Pausar movimiento».
   La tienda (tienda.js) le pasa las fotos de cada sección con Escena.actos().
   ========================================================================== */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const raiz = document.documentElement;
  const sistema = matchMedia('(prefers-reduced-motion: reduce)');
  const pausado = () => raiz.classList.contains('pausa') || sistema.matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  /* ---------- Apertura (W08) ---------- */
  // El logo de Savage sobre negro: aparece de izquierda a derecha, lo cruza
  // un brillo de cromo y sale hacia arriba. Se salta con tecla, clic o toque.
  function apertura() {
    if (!raiz.classList.contains('abriendo')) return;
    const caja = $('#aperturaLogo');
    let fin = false, timer = 0;
    const terminar = () => {
      if (fin) return;
      fin = true;
      clearTimeout(timer);
      try { sessionStorage.setItem('byone:apertura', '1'); } catch { /* sin almacenamiento */ }
      // Salida en 450 ms con opacity + translateY: el rasgado es de papel y sobre negro no funciona
      raiz.classList.add('saliendo');
      setTimeout(() => raiz.classList.remove('abriendo', 'rasgando', 'apagando', 'saliendo'), 500);
    };
    const logo = '<img class="es-savage" src="img/logo-savage-blanco.svg" alt="">';
    if (pausado()) {
      // Sin movimiento: logo estático 600 ms y cierre
      caja.innerHTML = `<span class="apertura__marca">${logo}</span>`;
      timer = setTimeout(terminar, 600);
    } else {
      // Con movimiento: trazo 900 ms + brillo 300 ms + salida 450 ms ≈ 1,7 s en total.
      // Arranca cuando el SVG ya decodificó para que la animación no corra antes de pintar.
      caja.innerHTML = `<span class="apertura__marca">${logo}<i class="apertura__brillo"></i></span>`;
      const img = $('.es-savage', caja);
      const arrancar = () => {
        if (fin || caja.classList.contains('apertura--viva')) return;
        requestAnimationFrame(() => {
          if (fin) return;
          caja.classList.add('apertura--viva');
          timer = setTimeout(terminar, 1250);
        });
      };
      if (img && typeof img.decode === 'function') {
        img.decode().then(arrancar, arrancar);
      } else if (img && !img.complete) {
        img.addEventListener('load', arrancar, { once: true });
        img.addEventListener('error', arrancar, { once: true });
      } else {
        arrancar();
      }
    }
    addEventListener('pointerdown', terminar, { once: true });
    addEventListener('keydown', terminar, { once: true });
  }

  /* ---------- Fondo ---------- */
  const capas = $$('#fondo .fondo__capa').map(f => ({ f, foto: $('.fondo__foto', f), relleno: $('.fondo__relleno', f), key: null }));
  const grano = $('#fondo .fondo__grano');
  let ACTOS = {};

  function cargar(capa, key) {
    if (capa.key === key) return;
    capa.key = key;
    const a = ACTOS[key];
    if (!a) { capa.foto.removeAttribute('src'); capa.relleno.removeAttribute('src'); return; }
    capa.f.style.setProperty('--fx', a.fx + '%');
    capa.f.style.setProperty('--fy', a.fy + '%');
    capa.foto.src = a.g;
    capa.relleno.src = a.s;
  }
  // Devuelve [capa para la foto actual, capa para la anterior] sin recargar lo que ya está
  function repartir(cur, prev) {
    let c = capas.find(x => x.key === cur);
    if (!c) { c = capas.find(x => x.key !== prev) || capas[0]; cargar(c, cur); }
    const p = capas.find(x => x !== c);
    if (prev && prev !== cur) cargar(p, prev);
    return [c, p];
  }

  /* ---------- Cuadro a cuadro ---------- */
  const cab = $('#cab'), indice = $('#indice'), pausaFija = $('#pausaFija'), tarjeta = $('#tarjeta');
  let pendiente = 0;
  const pedir = () => { if (!pendiente) pendiente = requestAnimationFrame(cuadro); };
  // El fondo se evalúa en el punto exacto de cada control fijo. El portal
  // estático tiene una franja clara bajo la cabecera; en el modo animado,
  // el velo negro indica cuándo esa franja desaparece.
  const contiene = (r, x, y) => r.left <= x && r.right >= x && r.top <= y && r.bottom >= y;
  const fondoEn = (x, y) => {
    const portal = $('#portal');
    if (portal && contiene(portal.getBoundingClientRect(), x, y)) {
      const escena = $('.portal__escena', portal);
      if (pausado() || innerWidth <= 640) {
        if (!escena) return 'papel';
        const r = escena.getBoundingClientRect();
        return y <= r.top + r.height * .48 ? 'papel' : 'negro';
      }
      const velo = $('.portal__velo', portal);
      return velo && parseFloat(getComputedStyle(velo).opacity) >= .5 ? 'negro' : 'papel';
    }

    const grupo = $('#grupo');
    if (grupo && contiene(grupo.getBoundingClientRect(), x, y)) {
      const foto = $('.grupo__foto', grupo);
      if (foto) {
        const r = foto.getBoundingClientRect();
        // Cuando la foto ya domina el viewport, el resto del tramo se trata
        // como foto oscura y recibe los velos de contraste.
        if (r.width >= innerWidth * .4 && r.height >= innerHeight * .4) return 'foto';
      }
      return 'papel'; // V07: #grupo pasó a fondo papel
    }

    return $$('#inicio, .hoja:not([data-fondo="negro"]), #pie')
      .some(h => contiene(h.getBoundingClientRect(), x, y)) ? 'papel' : 'negro';
  };
  const fondoElemento = el => {
    const r = el.getBoundingClientRect();
    return fondoEn(r.left + r.width / 2, r.top + r.height / 2);
  };

  function pintarContraste() {
    const modoCab = fondoElemento(cab);
    cab.classList.toggle('cab--papel', modoCab === 'papel');
    cab.classList.toggle('cab--foto', modoCab === 'foto');
    $$('li', indice).forEach(li => {
      const modo = fondoElemento(li);
      li.classList.toggle('papel', modo === 'papel');
      li.classList.toggle('foto', modo === 'foto');
    });
    const modoPausa = fondoElemento(pausaFija);
    pausaFija.classList.toggle('pausa-fija--papel', modoPausa === 'papel');
    pausaFija.classList.toggle('pausa-fija--foto', modoPausa === 'foto');
  }

  function cuadro() {
    pendiente = 0;
    const vh = innerHeight;
    const quieto = pausado();
    const lista = $$('[data-acto]').map(el => ({ el, key: el.dataset.acto, r: el.getBoundingClientRect(), cierre: el.classList.contains('tramo--cierre') }));
    if (!lista.length) return;

    // Foto actual: el último tramo cuyo borde de arriba ya pasó el 90 % de la pantalla
    let i = 0;
    lista.forEach((t, k) => { if (t.r.top < vh * .9) i = k; });
    const cur = lista[i], prev = lista[i - 1];
    let t = prev && prev.key !== cur.key ? clamp((vh * .9 - cur.r.top) / (vh * .5)) : 1;
    if (quieto) t = t >= .5 ? 1 : 0;
    const zoom = x => (quieto || !x || x.cierre ? 1 : 1 + .3 * clamp(-x.r.top / Math.max(1, x.r.height - vh * .5)));

    const [cC, cP] = repartir(cur.key, t < 1 ? prev?.key : null);
    cC.f.style.zIndex = 2; cP.f.style.zIndex = 1;
    cC.f.style.opacity = t;
    cP.f.style.opacity = t < 1 ? 1 : 0;
    cC.foto.style.transform = `scale(${zoom(cur)})`;
    if (t < 1) cP.foto.style.transform = `scale(${zoom(prev)})`;
    grano.style.opacity = quieto || t >= 1 ? 0 : (Math.sin(Math.PI * t) * .5).toFixed(3);

    // Tarjeta de portada: se disuelve al empezar el zoom
    const port = lista[0];
    const p = clamp(-port.r.top / (vh * .45));
    if (tarjeta) {
      tarjeta.style.opacity = (1 - p).toFixed(3);
      tarjeta.style.transform = quieto ? '' : `translateY(${(-p * 24).toFixed(1)}px)`;
      tarjeta.style.visibility = p >= 1 ? 'hidden' : '';
    }
    // Índice lateral: después de la portada y hasta que llega el cierre (el pie trae sus propios enlaces)
    const cierre = lista.find(x => x.cierre);
    const enCierre = cierre && cierre.r.top < vh * .55;
    raiz.classList.toggle('con-indice', -port.r.top > vh * .4 && !enCierre);
    raiz.classList.toggle('en-cierre', !!enCierre);

    // Color y velo según el fondo real bajo cada elemento fijo
    pintarContraste();

    // Pie de foto: solo el de la foto que se ve, y nunca encima del papel
    const sobreHoja = fondoEn(innerWidth / 2, vh - 30) === 'papel';
    $$('.pie-foto').forEach(el => { el.classList.toggle('visible', !sobreHoja && !el.hidden && el.closest('[data-acto]') === (t >= .5 ? cur.el : prev?.el)); });

    // Sección activa en el índice
    const centro = vh / 2;
    let activa = '';
    $$('[data-zona]').forEach(el => { const r = el.getBoundingClientRect(); if (r.top <= centro && r.bottom >= centro) activa = el.dataset.zona; });
    $$('[data-sec]').forEach(a => a.setAttribute('aria-current', String(a.dataset.sec === activa)));
  }

  /* ---------- Pausar movimiento ---------- */
  function pintaPausa() {
    const on = raiz.classList.contains('pausa');
    $$('[data-pausa]').forEach(b => { b.textContent = on ? 'Activar movimiento' : 'Pausar movimiento'; b.setAttribute('aria-pressed', String(on)); });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pausa]');
    if (!b) return;
    const on = raiz.classList.toggle('pausa');
    try { localStorage.setItem('byone:pausa', on ? '1' : '0'); } catch { /* sin almacenamiento */ }
    pintaPausa();
    pedir();
  });
  sistema.addEventListener('change', pedir);

  addEventListener('scroll', pedir, { passive: true });
  addEventListener('resize', pedir, { passive: true });

  // El scrub cambia la V y la foto sin emitir scroll: actualiza solo los
  // controles fijos mientras la escena animada esté activa.
  if (window.gsap && window.SavageMov) {
    window.gsap.ticker.add(() => {
      if (!window.SavageMov.esMovil() && window.SavageMov.activo()) pintarContraste();
    });
  }

  window.Escena = {
    pausado,
    pedir,
    // actos: { portada|drop|tienda|fits: { g, s, fx, fy } }
    actos(a) {
      ACTOS = a || {};
      capas.forEach(c => { c.key = null; });
      Object.values(ACTOS).forEach(x => { const i = new Image(); i.decoding = 'async'; i.src = x.g; });
      pedir();
    },
  };

  if ('scrollRestoration' in history && location.hash === '') history.scrollRestoration = 'manual';
  pintaPausa();
  apertura();
  pedir();
})();
