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

  /* ---------- Apertura (V06) ---------- */
  // Dos ojos cybersigilism: decodifican antes de arrancar, parpadean dos veces
  // y salen en línea. Se salta con tecla, clic o toque; dura 2,25 s como máximo.
  function apertura() {
    if (!raiz.classList.contains('abriendo')) return;
    const caja = $('#aperturaLogo');
    if (!caja) return;
    let fin = false, timer = 0;
    const terminar = () => {
      if (fin) return;
      fin = true;
      clearTimeout(timer);
      try { sessionStorage.setItem('byone:apertura', '1'); } catch { /* sin almacenamiento */ }
      raiz.classList.add('saliendo');
      setTimeout(() => {
        raiz.classList.remove('abriendo', 'rasgando', 'apagando', 'saliendo');
        caja.classList.remove('apertura--viva');
      }, 500);
    };
    const ojo = lado => `<div class="ojo ojo--${lado}">
      <div class="ojo__abierto">
        <img class="ojo__contorno" src="img/sigilos/ojos/ojo-contorno.svg" alt="">
        <span class="ojo__recorte"><span class="ojo__iris-pista"><img class="ojo__iris-img" src="img/sigilos/ojos/ojo-iris.svg" alt=""></span></span>
      </div>
      <img class="ojo__cerrado" src="img/sigilos/ojos/ojo-cerrado.svg" alt="">
    </div>`;
    caja.innerHTML = `<div class="apertura__ojos">${ojo('izq')}${ojo('der')}</div>`;
    const imgs = $$('img', caja);
    const arrancar = () => {
      if (fin || caja.classList.contains('apertura--viva')) return;
      requestAnimationFrame(() => {
        if (fin) return;
        caja.classList.add('apertura--viva');
        timer = setTimeout(terminar, pausado() ? 600 : 1800);
      });
    };
    // La animación no corre antes de que los SVG estén listos para pintar.
    Promise.all(imgs.map(img => typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve()))
      .then(arrancar, arrancar);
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
      const velo = $('.portal__velo', portal);
      const caps = $('.portal__capsula', portal);
      const animado = !pausado() && window.SavageMov?.activo() && window.gsap && window.ScrollTrigger;
      if (velo && parseFloat(getComputedStyle(velo).opacity) >= .5) return 'negro';
      // La cápsula negra también manda el contraste cuando ya tapa el punto.
      if (caps && contiene(caps.getBoundingClientRect(), x, y)) return 'negro';
      if (!animado) {
        if (!escena) return 'papel';
        const r = escena.getBoundingClientRect();
        return y <= r.top + r.height * .48 ? 'papel' : 'negro';
      }
      return 'papel';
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

    if (document.body.dataset.pagina === 'catalogo') {
      return $$('[data-fondo="negro"]').some(h => contiene(h.getBoundingClientRect(), x, y)) ? 'negro' : 'papel';
    }

    return $$('#inicio, .hoja:not([data-fondo="negro"]), #pie')
      .some(h => contiene(h.getBoundingClientRect(), x, y)) ? 'papel' : 'negro';
  };
  const fondoElemento = el => {
    const r = el.getBoundingClientRect();
    return fondoEn(r.left + r.width / 2, r.top + r.height / 2);
  };

  function pintarContraste() {
    if (cab) {
      const modoCab = fondoElemento(cab);
      cab.classList.toggle('cab--papel', modoCab === 'papel');
      cab.classList.toggle('cab--foto', modoCab === 'foto');
    }
    // V10 r2: un SOLO detector de tema para el índice y «Pausar movimiento»:
    // el fondo en el centro del viewport (la sección activa). Antes cada
    // control muestreaba su propio punto Y y en las costuras quedaban
    // desincronizados (caja clara sobre sección oscura y pausa oscura).
    const modoControles = fondoEn(innerWidth / 2, innerHeight / 2);
    if (indice) {
      indice.classList.toggle('papel', modoControles === 'papel');
      indice.classList.toggle('foto', modoControles === 'foto');
      $$('li', indice).forEach(li => {
        li.classList.toggle('papel', modoControles === 'papel');
        li.classList.toggle('foto', modoControles === 'foto');
      });
    }
    if (pausaFija) {
      pausaFija.classList.toggle('pausa-fija--papel', modoControles === 'papel');
      pausaFija.classList.toggle('pausa-fija--foto', modoControles === 'foto');
    }
  }

  function actualizarZona(vh) {
    // V10 r2: la sección activa es la última cuyo tope ya entró al viewport
    // (r.top < vh), no la que contiene el centro: así el índice marca «Drop»
    // en cuanto #drop entra, y no cuando ya tapa la mitad de la pantalla.
    let activa = '';
    $$('[data-zona]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top < vh) activa = el.dataset.zona;
    });
    $$('[data-sec]').forEach(a => a.setAttribute('aria-current', String(a.dataset.sec === activa)));
  }

  function cuadro() {
    pendiente = 0;
    const vh = innerHeight;
    const quieto = pausado();
    const lista = $$('[data-acto]').map(el => ({ el, key: el.dataset.acto, r: el.getBoundingClientRect(), cierre: el.classList.contains('tramo--cierre') }));
    if (!lista.length) {
      pintarContraste();
      actualizarZona(vh);
      return;
    }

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
    actualizarZona(vh);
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
