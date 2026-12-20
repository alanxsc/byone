'use strict';
/* ==========================================================================
   V15 — Cursor cromado (escritorio) y presión (táctil).
   Vanilla, sin GSAP ni SavageMov: si el núcleo no existe, esto sigue funcionando.
   Ronda 2: estela de espinas plateadas visible (8-10 simultáneas), púas SVG
   tipo garra en el sigilo de hover y toque cromado de 92 px con destello.
   ========================================================================== */
(() => {
  const raiz = document.documentElement;
  const mqEscritorio = window.matchMedia('(hover: hover) and (pointer: fine)');
  const mqTactil = window.matchMedia('(hover: none), (pointer: coarse)');
  const mqReducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  const INTERACTIVO = 'a, button, [role="button"], label, input, select, textarea, summary, .producto, .prenda, .muro__panel, [data-cat], [data-action]';
  const PULSABLE = 'a, button, [role="button"]';
  const MAX_CHISPAS = 10;
  const VIDA_CHISPA = 430;
  const PASO_ESTELA = 16;
  const LERP = .18;

  let modo = 'off';
  let dentro = false;
  let raf = 0;
  let ancho = 1;
  let alto = 1;
  let dpr = 1;
  let xObjetivo = 0;
  let yObjetivo = 0;
  let xAnillo = 0;
  let yAnillo = 0;
  let xAnterior = 0;
  let yAnterior = 0;
  let estelaAcum = 0;
  let indiceOnda = 0;
  let indiceTacto = 0;
  let pulsado = null;

  const capa = document.createElement('div');
  capa.className = 'cur';
  capa.setAttribute('aria-hidden', 'true');
  capa.innerHTML = `
    <svg class="cur-defs" width="0" height="0" aria-hidden="true">
      <defs>
        <linearGradient id="cur-metal" x1="0" y1="1" x2=".35" y2="0">
          <stop offset="0" stop-color="#ffffff"/>
          <stop offset=".5" stop-color="#d9d9d9"/>
          <stop offset="1" stop-color="#8f8f8f"/>
        </linearGradient>
        <path id="cur-pua-forma" d="M2 20 Q3.4 10 6.8 0 Q5 10 6 20 Z" fill="url(#cur-metal)"/>
      </defs>
    </svg>
    <canvas class="cur-lienzo" aria-hidden="true"></canvas>
    <div class="cur-anillo" aria-hidden="true">
      <div class="cur-anillo__giro">
        <div class="cur-anillo__aro cur-cromo"></div>
        <svg class="cur-pua cur-pua--n" viewBox="0 0 8 20"><use href="#cur-pua-forma"/></svg>
        <svg class="cur-pua cur-pua--e" viewBox="0 0 8 20"><use href="#cur-pua-forma"/></svg>
        <svg class="cur-pua cur-pua--s" viewBox="0 0 8 20"><use href="#cur-pua-forma"/></svg>
        <svg class="cur-pua cur-pua--o" viewBox="0 0 8 20"><use href="#cur-pua-forma"/></svg>
      </div>
    </div>
    <div class="cur-punto" aria-hidden="true"></div>`;

  const lienzo = capa.querySelector('.cur-lienzo');
  const ctx = lienzo.getContext('2d');
  const anillo = capa.querySelector('.cur-anillo');
  const punto = capa.querySelector('.cur-punto');

  function crearEfecto(clase, contenido) {
    const nodo = document.createElement('div');
    nodo.className = clase;
    nodo.setAttribute('aria-hidden', 'true');
    nodo.innerHTML = contenido;
    nodo.addEventListener('animationend', () => nodo.classList.remove('on'));
    capa.appendChild(nodo);
    return nodo;
  }

  const ondas = Array.from({ length: 3 }, () => crearEfecto(
    'cur-onda',
    '<div class="cur-onda__int"><div class="cur-cromo"></div></div>'
  ));

  const puasTacto = Array.from({ length: 6 }, (_, i) =>
    `<svg class="cur-tacto__pua" style="--g:${i * 60}deg" viewBox="0 0 8 20"><use href="#cur-pua-forma"/></svg>`
  ).join('');
  const toques = Array.from({ length: 4 }, () => crearEfecto(
    'cur-tacto',
    `<div class="cur-tacto__int">
       <div class="cur-tacto__destello"></div>
       <div class="cur-tacto__aro"></div>
       ${puasTacto}
     </div>`
  ));

  document.body.appendChild(capa);

  const chispas = Array.from({ length: MAX_CHISPAS }, () => ({
    activa: false,
    x: 0,
    y: 0,
    angulo: 0,
    largo: 0,
    curva: 0,
    nacio: 0,
  }));

  function pausado() {
    return raiz.classList.contains('pausa') || mqReducido.matches;
  }

  function centro(nodo, x, y) {
    nodo.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
  }

  function redimensionar() {
    ancho = Math.max(1, window.innerWidth);
    alto = Math.max(1, window.innerHeight);
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const pxAncho = Math.round(ancho * dpr);
    const pxAlto = Math.round(alto * dpr);
    if (lienzo.width !== pxAncho || lienzo.height !== pxAlto) {
      lienzo.width = pxAncho;
      lienzo.height = pxAlto;
    }
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, ancho, alto);
    }
  }

  function limpiarChispas() {
    chispas.forEach(chispa => { chispa.activa = false; });
    if (ctx) ctx.clearRect(0, 0, ancho, alto);
  }

  function soltar(e) {
    if (!pulsado) return;
    if (e && typeof e.pointerId === 'number' && e.pointerId !== pulsado.id) return;
    pulsado.elemento.classList.remove('cur-apretado');
    pulsado = null;
  }

  function detener() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    dentro = false;
    capa.classList.remove('cur--vivo', 'cur--dentro');
    anillo.classList.remove('on', 'grande');
    limpiarChispas();
    ondas.forEach(nodo => nodo.classList.remove('on'));
    toques.forEach(nodo => nodo.classList.remove('on'));
    soltar();
  }

  function sincronizar() {
    const nuevo = pausado()
      ? 'off'
      : mqEscritorio.matches
        ? 'escritorio'
        : mqTactil.matches
          ? 'tactil'
          : 'off';
    const cambio = nuevo !== modo;
    if (!cambio && !pausado()) return;
    modo = nuevo;
    if (modo === 'off') {
      detener();
      return;
    }
    if (cambio) detener();
    capa.classList.add('cur--vivo');
  }

  function actualizarHover(destino) {
    const grande = Boolean(destino && destino.closest && destino.closest(INTERACTIVO));
    anillo.classList.toggle('grande', grande);
  }

  function iniciarBucle() {
    if (raf || modo !== 'escritorio' || pausado() || !dentro) return;
    raf = requestAnimationFrame(cuadro);
  }

  /* Espina afilada: base de 2,2 px que afina a punta, degradado plata/cromo
     y halo suave. Se pinta como figura rellena, no como línea uniforme. */
  function dibujarChispas(ahora) {
    if (!ctx) return 0;
    ctx.clearRect(0, 0, ancho, alto);
    ctx.shadowColor = 'rgba(255, 255, 255, .45)';
    ctx.shadowBlur = 5;
    let activas = 0;
    chispas.forEach(chispa => {
      if (!chispa.activa) return;
      const paso = (ahora - chispa.nacio) / VIDA_CHISPA;
      if (paso >= 1) {
        chispa.activa = false;
        return;
      }
      const alfa = Math.max(0, 1 - paso) * .9;
      const ux = Math.cos(chispa.angulo);
      const uy = Math.sin(chispa.angulo);
      const px = -uy;
      const py = ux;
      const puntaX = chispa.x + ux * chispa.largo;
      const puntaY = chispa.y + uy * chispa.largo;
      const mediaX = chispa.x + ux * chispa.largo * .5 + px * chispa.curva;
      const mediaY = chispa.y + uy * chispa.largo * .5 + py * chispa.curva;
      const grad = ctx.createLinearGradient(chispa.x, chispa.y, puntaX, puntaY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alfa})`);
      grad.addColorStop(.55, `rgba(168, 168, 168, ${alfa * .85})`);
      grad.addColorStop(1, 'rgba(168, 168, 168, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(chispa.x + px * 1.1, chispa.y + py * 1.1);
      ctx.quadraticCurveTo(mediaX + px * .55, mediaY + py * .55, puntaX, puntaY);
      ctx.quadraticCurveTo(mediaX - px * .55, mediaY - py * .55, chispa.x - px * 1.1, chispa.y - py * 1.1);
      ctx.closePath();
      ctx.fill();
      activas++;
    });
    ctx.shadowBlur = 0;
    return activas;
  }

  function cuadro(ahora) {
    raf = 0;
    if (modo !== 'escritorio' || pausado() || !dentro) return;
    const dx = xObjetivo - xAnillo;
    const dy = yObjetivo - yAnillo;
    xAnillo += dx * LERP;
    yAnillo += dy * LERP;
    if (Math.abs(xObjetivo - xAnillo) < .05) xAnillo = xObjetivo;
    if (Math.abs(yObjetivo - yAnillo) < .05) yAnillo = yObjetivo;
    centro(anillo, xAnillo, yAnillo);
    const activas = dibujarChispas(ahora);
    if (xAnillo !== xObjetivo || yAnillo !== yObjetivo || activas > 0) {
      raf = requestAnimationFrame(cuadro);
    }
  }

  function emitirChispas(x, y, dx, dy, ahora, cantidad) {
    if (!ctx || cantidad < 1 || modo !== 'escritorio' || pausado()) return;
    const distancia = Math.hypot(dx, dy) || 1;
    const ux = dx / distancia;
    const uy = dy / distancia;
    for (let i = 0; i < cantidad; i++) {
      let chispa = chispas.find(item => !item.activa);
      if (!chispa) {
        chispa = chispas.reduce((vieja, item) => item.nacio < vieja.nacio ? item : vieja, chispas[0]);
      }
      const desviacion = (Math.random() - .5) * 20;
      chispa.activa = true;
      chispa.x = x - ux * (6 + Math.random() * 14) - uy * desviacion;
      chispa.y = y - uy * (6 + Math.random() * 14) + ux * desviacion;
      chispa.angulo = Math.atan2(uy, ux) + (Math.random() - .5) * .8;
      chispa.largo = 14 + Math.random() * 10;
      chispa.curva = (Math.random() - .5) * 12;
      chispa.nacio = ahora;
    }
  }

  function mostrarAnillo(e) {
    if (modo !== 'escritorio' || pausado()) return;
    const primera = !dentro;
    xObjetivo = e.clientX;
    yObjetivo = e.clientY;
    if (primera) {
      xAnillo = xObjetivo;
      yAnillo = yObjetivo;
      xAnterior = xObjetivo;
      yAnterior = yObjetivo;
      dentro = true;
      capa.classList.add('cur--vivo', 'cur--dentro');
      anillo.classList.add('on');
      centro(anillo, xAnillo, yAnillo);
    }
    centro(punto, xObjetivo, yObjetivo);
    actualizarHover(e.target);
    iniciarBucle();
    return primera;
  }

  function alMover(e) {
    if (modo !== 'escritorio' || pausado()) return;
    const primera = mostrarAnillo(e);
    const dx = e.clientX - xAnterior;
    const dy = e.clientY - yAnterior;
    xAnterior = e.clientX;
    yAnterior = e.clientY;
    // La estela se emite por distancia recorrida: mantiene 8-10 espinas
    // simultáneas en el trayecto sin importar la velocidad del mouse.
    estelaAcum = Math.min(estelaAcum + Math.hypot(dx, dy), PASO_ESTELA * 4);
    let cantidad = 0;
    while (estelaAcum >= PASO_ESTELA && cantidad < 4) {
      estelaAcum -= PASO_ESTELA;
      cantidad++;
    }
    if (primera) cantidad = 6;
    emitirChispas(e.clientX, e.clientY, dx, dy, performance.now(), cantidad);
  }

  function alEntrar(e) {
    if (modo !== 'escritorio' || pausado()) return;
    if (!dentro) {
      mostrarAnillo(e);
      return;
    }
    actualizarHover(e.target);
  }

  function salir() {
    if (modo !== 'escritorio') return;
    dentro = false;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    capa.classList.remove('cur--vivo', 'cur--dentro');
    anillo.classList.remove('on', 'grande');
    limpiarChispas();
  }

  function reiniciar(nodo) {
    nodo.classList.remove('on');
    // Reinicia la animación CSS sin crear nodos en cada interacción.
    void nodo.offsetWidth;
    nodo.classList.add('on');
  }

  function mostrarOnda(x, y) {
    if (modo !== 'escritorio' || pausado()) return;
    const nodo = ondas[indiceOnda++ % ondas.length];
    centro(nodo, x, y);
    reiniciar(nodo);
  }

  function mostrarToque(x, y) {
    if (modo !== 'tactil' || pausado()) return;
    const nodo = toques[indiceTacto++ % toques.length];
    centro(nodo, x, y);
    reiniciar(nodo);
  }

  function alPulsar(e) {
    if (modo !== 'tactil' || pausado()) return;
    mostrarToque(e.clientX, e.clientY);
    soltar();
    const destino = e.target && e.target.closest ? e.target.closest(PULSABLE) : null;
    if (destino) {
      destino.classList.add('cur-apretado');
      pulsado = { elemento: destino, id: e.pointerId };
    }
  }

  function alClick(e) {
    // detail = 0 indica activación por teclado: no se dibuja sobre el foco.
    if (e.detail === 0) return;
    mostrarOnda(e.clientX, e.clientY);
  }

  function alSalirMouse(e) {
    if (!e.relatedTarget) salir();
  }

  function alPerderFoco() {
    soltar();
    salir();
  }

  function escucharMedia(media, callback) {
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', callback);
    } else {
      media.addListener(callback);
    }
  }

  document.addEventListener('pointermove', alMover, { passive: true });
  document.addEventListener('pointerover', alEntrar, { passive: true });
  document.addEventListener('pointerdown', alPulsar, { passive: true });
  document.addEventListener('click', alClick, { passive: true });
  document.addEventListener('mouseout', alSalirMouse, { passive: true });
  window.addEventListener('pointerup', soltar, { passive: true });
  window.addEventListener('pointercancel', soltar, { passive: true });
  window.addEventListener('blur', alPerderFoco);
  window.addEventListener('resize', redimensionar, { passive: true });

  const observador = new MutationObserver(sincronizar);
  observador.observe(raiz, { attributes: true, attributeFilter: ['class'] });
  escucharMedia(mqEscritorio, sincronizar);
  escucharMedia(mqTactil, sincronizar);
  escucharMedia(mqReducido, sincronizar);

  redimensionar();
  sincronizar();
})();
