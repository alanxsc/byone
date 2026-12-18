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

  /* ---------- Apertura ---------- */
  // Logos reales, solo para probar (ver DISENO.md §5). Si un archivo falta, se escribe el nombre.
  const LOGOS = [
    { nombre: 'Maison Margiela', src: 'img/logos/margiela.jpg', tipo: 'foto' },
    { nombre: 'Stüssy', src: 'img/logos/stussy.svg', tipo: 'vector' },
    { nombre: 'Palace', src: 'img/logos/palace.jpg', tipo: 'foto' },
    { nombre: 'Polo Ralph Lauren', src: 'img/logos/ralph-lauren.svg', tipo: 'vector' },
    { nombre: 'True Religion', src: 'img/logos/true-religion.svg', tipo: 'vector' },
  ];

  function apertura() {
    if (!raiz.classList.contains('abriendo')) return;
    const caja = $('#aperturaLogo');
    const imgs = LOGOS.map(l => { const i = new Image(); i.decoding = 'async'; i.src = l.src; return i; });
    let paso = 0, timer = 0, fin = false;
    const pinta = k => {
      const l = LOGOS[k], i = imgs[k];
      caja.innerHTML = i.complete && i.naturalWidth
        ? `<img class="${l.tipo}" src="${l.src}" alt="">`
        : `<span class="apertura__texto">${l.nombre}</span>`;
    };
    const byone = () => { caja.innerHTML = '<img class="es-byone" src="img/logo-byone.png" alt="">'; };
    const terminar = () => {
      if (fin) return;
      fin = true;
      clearTimeout(timer);
      try { sessionStorage.setItem('byone:apertura', '1'); } catch { /* sin almacenamiento */ }
      const suave = pausado();
      raiz.classList.add(suave ? 'apagando' : 'rasgando');
      setTimeout(() => raiz.classList.remove('abriendo', 'rasgando', 'apagando'), suave ? 320 : 650);
    };
    if (pausado()) { byone(); timer = setTimeout(terminar, 600); }
    else {
      const siguiente = () => {
        if (paso < LOGOS.length) { pinta(paso++); timer = setTimeout(siguiente, 300); }
        else { byone(); timer = setTimeout(terminar, 800); }
      };
      siguiente();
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
  // La portada es papel claro: cuenta como papel para la cabecera, el índice y «Pausar movimiento»
  const sobrePapel = y => $$('.hoja, #inicio').some(h => { const r = h.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });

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

    // Colores según lo que pasa por debajo
    cab.classList.toggle('cab--papel', sobrePapel(cab.offsetHeight / 2));
    $$('li', indice).forEach(li => { const r = li.getBoundingClientRect(); li.classList.toggle('papel', sobrePapel(r.top + r.height / 2)); });
    pausaFija.classList.toggle('pausa-fija--papel', sobrePapel(vh - 30));

    // Pie de foto: solo el de la foto que se ve, y nunca encima del papel
    const sobreHoja = sobrePapel(vh - 30);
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
