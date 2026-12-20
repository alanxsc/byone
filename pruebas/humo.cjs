// Prueba de humo de la tienda. Uso: node pruebas/humo.cjs [grupo ...]
// Grupos: base, t1 (modo catálogo y seguridad), t2 (tarjetas y filtros), t3 (html), t4 (css), w16, r1-r4 y v2 (catálogo multipágina, ?cat=, bolsa compartida, fotos fuera y errores). Sin grupos corre todos.
// V09: la página principal p es catalogo.html (la tienda vive ahí desde V04) y pi es el inicio (index.html);
// ambas corren en el mismo contexto, así comparten localStorage (la bolsa byone:bag2).
// Requiere playwright-core; ruta configurable con PW_CORE.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PW_CORE || 'C:/Users/juice/AppData/Local/npm-cache/_npx/9833c18b2d85bc59/node_modules/playwright-core');
const RAIZ = path.resolve(__dirname, '..');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const grupos = process.argv.slice(2).length ? process.argv.slice(2) : ['base', 't1', 't2', 't3', 't4', 'w16', 'v2'];
let fallos = 0;
const ok = (g, nombre, cond, extra = '') => { try { cond = !!cond; } catch (e) { cond = false; } return _ok(g, nombre, cond, extra); };
const _ok = (g, nombre, cond, extra = '') => { console.log(`${cond ? 'PASA' : 'FALLA'} [${g}] ${nombre}${cond ? '' : ' ' + extra}`); if (!cond) fallos++; };

const servidor = http.createServer((q, r) => {
  const ruta = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!ruta.startsWith(RAIZ) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' });
  fs.createReadStream(ruta).pipe(r);
});

(async () => {
  await new Promise(s => servidor.listen(0, '127.0.0.1', s));
  // 127.0.0.1 cuenta como LOCAL en tienda.js; ?demo evita los emuladores de Firebase
  const base = `http://127.0.0.1:${servidor.address().port}`;
  // V09/V04: p carga el catálogo (ahí vive la tienda) y pi carga el inicio.
  const urlCat = `${base}/catalogo.html?demo&catalogo=pruebas/catalogo-prueba.json`;
  const urlInicio = `${base}/?demo&catalogo=pruebas/catalogo-prueba.json`;
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || 'C:/Users/juice/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('byone:apertura', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  // Segunda página (inicio) en el mismo contexto: comparte localStorage, o sea la bolsa byone:bag2
  const pi = await ctx.newPage();
  const erroresPi = [];
  pi.on('pageerror', e => erroresPi.push(e.message));
  await p.goto(urlCat, { waitUntil: 'networkidle' });
  await pi.goto(urlInicio, { waitUntil: 'networkidle' });
  await p.waitForSelector('#grid .prenda:not([aria-hidden])', { timeout: 10000 }).catch(() => {});

  if (grupos.includes('base')) {
    ok('base', 'la grilla tiene prendas', await p.$$eval('#grid .prenda', e => e.length) > 0);
    ok('base', 'sin errores de JavaScript al cargar', errores.length === 0, errores.join(' | '));
  }

  if (grupos.includes('t1')) {
    ok('t1', 'modo catálogo: el aviso "Datos de ejemplo" queda oculto', await p.$eval('#avisoDemo', e => e.hidden));
    ok('t1', 'el enlace de pedido usa el número de ajustes.whatsapp', (await p.evaluate(() => waLink('hola'))).includes('wa.me/59170000000'));
    ok('t1', 'instagram con javascript: no llega al href', await p.$$eval('[data-ig]', es => es.every(e => e.hidden && !e.getAttribute('href').startsWith('javascript'))));
    ok('t1', 'safeUrl acepta https de un host permitido', await p.evaluate(() => typeof safeUrl === 'function' && safeUrl('https://www.instagram.com/x/', ['instagram.com', 'www.instagram.com']) === 'https://www.instagram.com/x/'));
    ok('t1', 'safeUrl rechaza http y hosts ajenos', await p.evaluate(() => typeof safeUrl === 'function' && safeUrl('http://instagram.com/', ['instagram.com']) === '' && safeUrl('https://evil.com/', ['instagram.com']) === ''));
    const antes = errores.length;
    await p.evaluate(() => { location.hash = '#p=%E0%A4%A'; });
    await p.waitForTimeout(400);
    ok('t1', 'un hash de ficha mal formado no lanza errores', errores.length === antes, errores.slice(antes).join(' | '));
    ok('t1', 'catalogo= con ruta peligrosa se ignora', await p.evaluate(() => typeof catalogoUrl === 'function' && catalogoUrl('../secreto.json') === 'datos/catalogo.json' && catalogoUrl('https://evil.com/x.json') === 'datos/catalogo.json' && catalogoUrl('datos/catalogo.json') === 'datos/catalogo.json'));
    await p.evaluate(() => { location.hash = ''; });
  }

  if (grupos.includes('t2')) {
    const talla = await p.$$eval('#grid .prenda:not(.prenda--vendida) .prenda__talla', es => es.map(e => e.textContent.trim()));
    ok('t2', 'cada prenda disponible muestra su talla', talla.length > 0 && talla.every(t => /^Talla(s)? /.test(t)), JSON.stringify(talla.slice(0, 3)));
    ok('t2', 'una prenda con una sola unidad dice "Pieza única"', talla.some(t => /^Talla \S+ · Pieza única$/.test(t)));
    ok('t2', 'el precio va en su propia línea', await p.$$eval('#grid .prenda:not(.prenda--vendida) .prenda__precio', es => es.length > 0 && es.every(e => /^Bs\u00a0\d+$/.test(e.textContent.trim()))));
    if (!(await p.$('#buscar'))) { ok('t2', 'existe #buscar (lo crea t3)', false); } else {
    await p.fill('#buscar', 'zzzz-no-existe');
    await p.waitForTimeout(300);
    ok('t2', 'búsqueda sin resultados ofrece limpiar filtros', await p.$('#grid [data-action="limpiar"]') !== null);
    await p.click('#grid [data-action="limpiar"]');
    await p.waitForTimeout(300);
    ok('t2', 'limpiar vuelve a mostrar prendas y vacía el buscador', (await p.$$eval('#grid .prenda', e => e.length)) > 0 && (await p.inputValue('#buscar')) === '');
    await p.fill('#buscar', 'polo');
    await p.waitForTimeout(300);
    const nombres = await p.$$eval('#grid .prenda__nombre', es => es.map(e => e.textContent));
    ok('t2', 'buscar "polo" deja solo prendas que lo contienen', nombres.length > 0 && nombres.every(n => /polo/i.test(n)), JSON.stringify(nombres));
    await p.fill('#buscar', '');
    const chipL = await p.$('#tallas [data-action="talla"][data-val="L"]');
    ok('t2', 'hay un filtro de talla L', chipL !== null);
    if (chipL) {
      await chipL.click(); await p.waitForTimeout(300);
      ok('t2', 'el filtro L queda presionado', await p.$eval('#tallas [data-val="L"]', e => e.getAttribute('aria-pressed') === 'true'));
      ok('t2', 'con L solo quedan prendas disponibles en L', await p.$$eval('#grid .prenda:not(.prenda--vendida) .prenda__talla', es => es.length > 0 && es.every(e => /\bL\b/.test(e.textContent))));
      await p.click('#tallas [data-val="L"]'); await p.waitForTimeout(200);
    }
    }
  }

  if (grupos.includes('t3')) {
    ok('t3', 'el título nombra a Savage', /Savage/.test(await p.title()));
    ok('t3', 'existe el buscador #buscar con etiqueta', await p.$('label[for="buscar"]') !== null && await p.$('input#buscar[type="search"]') !== null);
    ok('t3', 'existe el grupo de tallas #tallas', await p.$('#tallas[role="group"]') !== null);
    // V09: las comprobaciones de portada (.tarjeta) se hacen en pi (index.html); la tienda ya no está en el inicio
    ok('t3', 'la portada no repite el índice', await pi.$('.tarjeta__indice') === null);
    ok('t3', 'la portada dice cómo se compra', /WhatsApp/.test(await pi.$eval('.tarjeta', e => e.textContent)));
  }

  if (grupos.includes('t4')) {
    await p.evaluate(() => scrollTo(0, 0));
    // V09: los $eval van con .catch(() => false) para que un selector ausente FALLE la prueba en vez de abortar toda la corrida
    ok('t4', 'las prendas se ven sin esperar la animación (opacidad 1)', await p.$eval('#grid .prenda', e => getComputedStyle(e).opacity === '1').catch(() => false));
    // V09: los separadores .tramo son de la portada; se miden en pi (index.html), no en el catálogo
    const alto = await pi.$$eval('.tramo:not(.tramo--portada):not(.tramo--cierre)', es => es.map(e => e.getBoundingClientRect().height / innerHeight)).catch(() => []);
    ok('t4', 'los separadores negros miden como mucho 60% de la pantalla', alto.length > 0 && alto.every(h => h <= 0.6), JSON.stringify(alto));
    ok('t4', 'los filtros de categoría avisan que se deslizan (máscara)', await p.$eval('#chips', e => { const s = getComputedStyle(e); return (s.maskImage || s.webkitMaskImage || 'none') !== 'none'; }).catch(() => false));
  }

  if (grupos.includes('r1')) {
    const inv = await p.evaluate(() => {
      const malos = [];
      const tallasV = () => [...document.querySelectorAll('#tallas [data-action="talla"]')].map(b => b.dataset.val);
      const cats = ['', ...[...document.querySelectorAll('#chips [data-action="cat"]')].map(b => b.dataset.val).filter(Boolean)];
      for (const t of tallasV()) for (const c of cats) {
        ACTIONS.cat({ dataset: { val: '' } }); ACTIONS.talla({ dataset: { val: t } }); ACTIONS.cat({ dataset: { val: c } });
        if (talla && !tallasV().includes(talla)) malos.push(`${t}->${c}`);
      }
      ACTIONS.limpiar();
      return malos;
    });
    ok('r1', 'la talla activa nunca queda oculta al cambiar de categoría', inv.length === 0, JSON.stringify(inv.slice(0, 5)));
    ok('r1', 'unaLinea quita saltos de línea', await p.evaluate(() => typeof unaLinea === 'function' && unaLinea(' a\nb\r\nc d ') === 'a b c d'));
    ok('r1', 'fotoUrl acepta rutas locales y rechaza externas o con ..', await p.evaluate(() => typeof fotoUrl === 'function' && fotoUrl('img/prendas/a.webp') === 'img/prendas/a.webp' && fotoUrl('https://evil.com/a.jpg') === '' && fotoUrl('../a.webp') === '' && fotoUrl('javascript:alert(1)') === ''));
    ok('r1', 'la marca del saludo sale de ajustes.marca', await p.evaluate(() => CONFIG.brand === 'Savage Bolivia'));
    // V09: desde W13 el grupo provisional es https://wa.me/ (GRUPO_PROVISIONAL en tienda.js).
    // Se conserva lo que verifica: un ajuste ausente guarda el valor anterior validado;
    // uno inválido (javascript:) no se conserva y cae al provisional wa.me en vez de a ''.
    ok('r1', 'un ajuste ausente conserva el valor anterior y uno inválido usa el provisional wa.me', await p.evaluate(() => {
      CONFIG.whatsappGroup = 'https://chat.whatsapp.com/ABC';
      const d = structuredClone(DEMO_DATA); delete d.ajustes.grupo; applyCatalog(d);
      const okA = CONFIG.whatsappGroup === 'https://chat.whatsapp.com/ABC';
      d.ajustes.grupo = 'javascript:alert(1)'; applyCatalog(d);
      return okA && CONFIG.whatsappGroup === 'https://wa.me/';
    }));
    const chip = await p.$('#tallas [data-action="talla"]');
    if (chip) {
      const val = await chip.getAttribute('data-val');
      await chip.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
      ok('r1', 'el foco vuelve al chip de talla tras elegirlo', await p.evaluate(v => document.activeElement?.dataset?.val === v && document.activeElement.closest('#tallas') !== null, val));
      await p.evaluate(() => ACTIONS.limpiar());
    } else ok('r1', 'hay chips de talla', false);
  }

  if (grupos.includes('r2')) {
    ok('r2', 'los filtros tienen rótulos Categoría y Talla', await p.$$eval('.filtros__titulo', es => { const t = es.map(e => e.textContent.trim()); return t.includes('Categoría') && t.includes('Talla'); }));
    ok('r2', 'el botón del menú dice Menú', /^Men[uú]$/i.test((await p.$eval('.cab__indice', e => e.textContent)).trim()));
    ok('r2', 'los chips inactivos parecen botones (tienen borde)', await p.$eval('#tallas .chip:not([aria-pressed="true"])', e => parseFloat(getComputedStyle(e).borderTopWidth) >= 1).catch(() => false));
    ok('r2', 'el precio de la tarjeta queda abajo (tarjeta en columna)', await p.$eval('#grid .prenda:not(.prenda--vendida)', e => getComputedStyle(e).display === 'flex' && getComputedStyle(e).flexDirection === 'column'));
    // V09: con dos páginas en el contexto, p queda en segundo plano y Chrome pausa sus transiciones CSS;
    // sin bringToFront el fondo de la talla nunca se pinta aunque la selección sí ocurre (pv.size y aria-pressed cambian).
    await p.bringToFront();
    await p.click('#grid .prenda:not(.prenda--vendida) a.prenda__foto'); await p.waitForTimeout(800);
    const t = await p.$('#pvBody .talla:not([disabled])');
    if (t) {
      const antes = await t.evaluate(e => getComputedStyle(e).backgroundColor);
      await t.click(); await p.waitForTimeout(200);
      const despues = await t.evaluate(e => getComputedStyle(e).backgroundColor);
      ok('r2', 'la talla elegida en la ficha cambia de fondo', antes !== despues, `${antes} -> ${despues}`);
    } else ok('r2', 'la ficha tiene tallas', false);
    ok('r2', 'el enlace de WhatsApp de la ficha es un botón con borde', await p.$eval('#pvWa', e => parseFloat(getComputedStyle(e).borderTopWidth) >= 1 && parseFloat(getComputedStyle(e).minHeight) >= 44));
  }

  if (grupos.includes('r3')) {
    const r = await p.evaluate(() => {
      if (typeof normalizeProduct !== 'function') return { falta: true };
      const viejo = normalizeProduct('x', { nombre: 'Polera', color: 'Negro', precio: 100, tallas: [{ t: 'M', n: 1 }, { t: 'L', n: 0 }], fotos: [{ g: 'img/a.webp' }] });
      const nuevo = normalizeProduct('y', { nombre: 'Tee', precio: 185, fotos: [{ g: 'img/b.webp' }], variantes: [
        { talla: 'S', color: 'Rojo', n: 2 }, { talla: 'S', color: 'Azul', n: 1 }, { talla: 'M', color: 'Rojo', n: 0 },
        { talla: '', color: 'Verde', n: 5 }, { talla: 'L', color: 'Rojo', n: -3 }, { talla: 'S', color: 'Rojo', n: 4 } ] });
      return { viejo, nuevo };
    });
    ok('r3', 'existe normalizeProduct(id, crudo)', !r.falta);
    if (!r.falta) {
      ok('r3', 'formato viejo: tallas se vuelven variantes con el color de la prenda', JSON.stringify(r.viejo.variants) === JSON.stringify([{ sku: 'x|M|Negro', talla: 'M', color: 'Negro', n: 1 }, { sku: 'x|L|Negro', talla: 'L', color: 'Negro', n: 0 }]), JSON.stringify(r.viejo.variants));
      ok('r3', 'formato viejo: sizes sigue igual que antes', JSON.stringify(r.viejo.sizes) === JSON.stringify([{ t: 'M', n: 1 }, { t: 'L', n: 0 }]));
      ok('r3', 'variantes: sin talla se descartan, n negativo es 0, sku repetido se queda con el primero', JSON.stringify(r.nuevo.variants.map(v => v.sku)) === JSON.stringify(['y|S|Rojo', 'y|S|Azul', 'y|M|Rojo', 'y|L|Rojo']) && r.nuevo.variants.find(v => v.sku === 'y|L|Rojo').n === 0 && r.nuevo.variants.find(v => v.sku === 'y|S|Rojo').n === 2, JSON.stringify(r.nuevo.variants));
      ok('r3', 'variantes: sizes suma el stock por talla en orden de aparición', JSON.stringify(r.nuevo.sizes) === JSON.stringify([{ t: 'S', n: 3 }, { t: 'M', n: 0 }, { t: 'L', n: 0 }]), JSON.stringify(r.nuevo.sizes));
      ok('r3', 'variantes: colors lista los colores con stock', JSON.stringify(r.nuevo.colors) === JSON.stringify(['Rojo', 'Azul']), JSON.stringify(r.nuevo.colors));
      ok('r3', 'formato viejo: colors es el color de la prenda si tiene stock', JSON.stringify(r.viejo.colors) === JSON.stringify(['Negro']));
    }
  }

  if (grupos.includes('r4')) {
    const r = await p.evaluate(() => {
      const out = {};
      try { out.urlDefecto = catalogoUrl(null); out.urlMala = catalogoUrl('../x.json'); out.urlBuena = catalogoUrl('demo/catalogo.json'); } catch (e) { out.err = e.message; }
      try { out.m0 = money(0); out.m150 = money(150); } catch (e) { out.err = e.message; }
      const p0 = PRODUCTS.find(x => x.sizes.some(s => avail(x, s.t)));
      p0.price = 0;
      try { out.card = cardHTML(p0); } catch (e) { out.err = e.message; }
      try { addToBag(p0.id, p0.sizes.find(s => avail(p0, s.t)).t, true); out.enBolsa = bag.some(i => i.id === p0.id); } catch (e) { out.err2 = e.message; }
      out.id = p0.id;
      return out;
    });
    ok('r4', 'el catálogo por defecto es datos/catalogo.json', r.urlDefecto === 'datos/catalogo.json' && r.urlMala === 'datos/catalogo.json' && r.urlBuena === 'demo/catalogo.json', JSON.stringify(r));
    ok('r4', 'money(0) dice "Precio por confirmar" y money(150) "Bs 150"', r.m0 === 'Precio por confirmar' && r.m150 === 'Bs 150', `${r.m0} / ${r.m150}`);
    ok('r4', 'la tarjeta sin precio no muestra "Bs 0"', r.card && !/Bs\s*0\b/.test(r.card) && r.card.includes('Precio por confirmar'));
    ok('r4', 'una prenda sin precio no entra a la bolsa', r.enBolsa === false, r.err2 || '');
    await p.evaluate(id => { location.hash = '#p=' + id; }, r.id);
    await p.waitForSelector('#pvAdd', { state: 'visible', timeout: 5000 }).catch(() => {});
    const tallaBtn = await p.$('#pv .talla:not([disabled])');
    if (tallaBtn) await tallaBtn.click();
    const add = await p.$eval('#pvAdd', e => ({ dis: e.disabled, txt: e.textContent })).catch(() => ({}));
    const wa = await p.$eval('#pvWa', e => decodeURIComponent(e.href)).catch(() => '');
    ok('r4', 'ficha sin precio: botón de bolsa desactivado y sin "Bs 0"', add.dis === true && !/Bs\s*0\b/.test(add.txt || ''), JSON.stringify(add));
    ok('r4', 'ficha sin precio: WhatsApp pregunta el precio', /precio/i.test(wa) && !/Bs\s*0\b/.test(wa), wa.slice(0, 160));
  }

  if (grupos.includes('w16')) {
    // (a) el botón del grupo (#grupo, E7) está en el inicio: se comprueba en pi
    ok('w16', 'el botón #grupo [data-grupo] apunta a WhatsApp', await pi.$eval('#grupo [data-grupo]', e => /^https:\/\/(wa\.me|chat\.whatsapp\.com)\//.test(e.href)));
    // (b) el aviso de precios cuando hay texto de ajustes.aviso.
    // V09: #tienda ya no existe; en el catálogo pintarAviso inserta el aviso en #catalogo
    // (el catálogo de prueba viene con aviso vacío, así que se pone uno temporal)
    const avisoPrev = await p.evaluate(() => CONFIG.aviso);
    await p.evaluate(() => { CONFIG.aviso = 'Precios de demostración'; pintarAviso(); });
    ok('w16', 'el aviso .aviso-precios aparece en #catalogo', await p.$eval('#catalogo .aviso-precios', e => e.textContent.includes('Precios de demostración')).catch(() => false));
    await p.evaluate(v => { CONFIG.aviso = v; pintarAviso(); }, avisoPrev);
    // (c) no hay scroll horizontal en 390 px en ninguna de las dos páginas
    const anchoCat = await p.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
    const anchoIni = await pi.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
    ok('w16', 'no hay scroll horizontal en 390 px (catálogo)', anchoCat <= 390, 'scrollWidth=' + anchoCat);
    ok('w16', 'no hay scroll horizontal en 390 px (inicio)', anchoIni <= 390, 'scrollWidth=' + anchoIni);
    // (d) no hay errores de página acumulado en el catálogo desde la carga
    ok('w16', 'no hay errores de página', errores.length === 0, errores.join(' | '));
  }

  if (grupos.includes('v2')) {
    // ---------- Catálogo con ?cat= (V05) ----------
    const catValida = 'Poleras'; // categoría presente en pruebas/catalogo-prueba.json
    await p.goto(`${base}/catalogo.html?demo&catalogo=pruebas/catalogo-prueba.json&cat=${encodeURIComponent(catValida)}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#grid .prenda:not([aria-hidden])', { timeout: 10000 }).catch(() => {});
    ok('v2', '?cat=Poleras activa el chip y la grilla tiene resultados',
      await p.$eval(`#chips [data-action="cat"][data-val="${catValida}"]`, e => e.getAttribute('aria-pressed') === 'true').catch(() => false)
      && await p.$$eval('#grid .prenda', es => es.length) > 0);
    ok('v2', '?cat=Poleras: las prendas visibles son solo de esa categoría', await p.evaluate(() =>
      cat === 'Poleras'
      && PRODUCTS.filter(x => pasaFiltros(x)).every(x => x.cat === 'Poleras')
      && document.querySelectorAll('#grid .prenda').length === PRODUCTS.filter(x => x.cat === 'Poleras').length));

    // ---------- Categoría que no existe: vuelve a «Todas» sin error ----------
    const antesCatMal = errores.length;
    await p.goto(`${base}/catalogo.html?demo&catalogo=pruebas/catalogo-prueba.json&cat=NoExiste`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#grid .prenda:not([aria-hidden])', { timeout: 10000 }).catch(() => {});
    const mal = await p.evaluate(() => ({
      cat,
      todo: document.querySelector('#chips [data-action="cat"][data-val=""]')?.getAttribute('aria-pressed'),
      n: document.querySelectorAll('#grid .prenda').length,
      total: PRODUCTS.length,
    }));
    ok('v2', 'categoría desconocida: el catálogo queda en «Todas» sin error',
      mal.cat === '' && mal.todo === 'true' && mal.n === mal.total && errores.length === antesCatMal, JSON.stringify(mal));

    // ---------- Bolsa compartida entre catálogo e inicio (mismo contexto: byone:bag2) ----------
    await p.goto(urlCat, { waitUntil: 'networkidle' });
    await p.waitForSelector('#grid .prenda:not([aria-hidden])', { timeout: 10000 }).catch(() => {});
    // camisa-parche existe en los datos de prueba con stock (M y L) y precio
    await p.evaluate(() => openProduct('camisa-parche'));
    await p.waitForSelector('#pvAdd', { state: 'visible', timeout: 5000 }).catch(() => {});
    const tallaBtn = await p.$('#pvBody .talla:not([disabled])');
    const tallaElegida = tallaBtn ? await tallaBtn.getAttribute('data-size') : '';
    if (tallaBtn) await tallaBtn.click();
    await p.click('#pvAdd', { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    const guardada = await p.evaluate(() => ({
      ls: localStorage.getItem('byone:bag2'),
      cuenta: document.querySelector('[data-count]')?.textContent,
      oculta: document.querySelector('[data-count]')?.hidden,
    }));
    ok('v2', 'agregar en el catálogo guarda el artículo en byone:bag2 y actualiza el contador',
      !!guardada.ls && JSON.parse(guardada.ls).some(i => i.id === 'camisa-parche' && i.size === tallaElegida)
      && guardada.cuenta === '1' && guardada.oculta === false, JSON.stringify(guardada));

    // El inicio recarga y lee la misma clave al iniciar
    await pi.goto(urlInicio, { waitUntil: 'networkidle' });
    const ini = await pi.evaluate(() => ({
      cuenta: document.querySelector('[data-count]')?.textContent,
      pv: !!document.querySelector('#pv'),
      drawer: !!document.querySelector('#bagDrawer'),
    }));
    ok('v2', 'en el inicio el contador lee la misma bolsa y #pv/#bagDrawer existen',
      ini.cuenta === '1' && ini.pv && ini.drawer, JSON.stringify(ini));
    await pi.click('#bagBtn', { timeout: 5000 }).catch(() => {});
    await pi.waitForTimeout(400);
    const drawerTxt = await pi.$eval('#bagBody', e => e.textContent).catch(() => '');
    ok('v2', 'el #bagDrawer del inicio muestra el artículo con su talla',
      /Camisa de alamares con parche/.test(drawerTxt) && drawerTxt.includes(`Talla ${tallaElegida}`), drawerTxt.slice(0, 120));
    await pi.evaluate(() => openProduct('camisa-parche'));
    await pi.waitForTimeout(400);
    ok('v2', '#pv y #bagDrawer abren en el inicio sin errores de página',
      await pi.$eval('#pv', e => e.classList.contains('open')).catch(() => false) && erroresPi.length === 0, erroresPi.join(' | '));
    await pi.evaluate(() => { history.replaceState(null, '', location.pathname + location.search); hidePv(); });

    // Volver al catálogo: la bolsa conserva el artículo
    const vuelve = await p.evaluate(() => ({ n: bag.length, ls: localStorage.getItem('byone:bag2') }));
    ok('v2', 'al volver al catálogo la bolsa conserva el artículo',
      vuelve.n === 1 && !!vuelve.ls && JSON.parse(vuelve.ls).length === 1, JSON.stringify(vuelve));

    // Limpieza: no dejar la bolsa de prueba guardada para otros grupos
    for (const pg of [p, pi]) await pg.evaluate(() => { try { bag = []; localStorage.removeItem('byone:bag2'); renderCount(); } catch (e) {} });

    // ---------- Fotos fuera de uso: fit-01..04, fit-10 y <video> no aparecen (V06) ----------
    // Revisa todo elemento con src (incluidos muro y fondo) y la foto resuelta del acto fits
    const revisionFotos = '(() => {'
      + ' const malo = /fit-(01|02|03|04|10)(?:-|\\.)/;'
      + ' const srcs = [...document.querySelectorAll(\'[src]\')].map(e => e.getAttribute(\'src\') || \'\');'
      + ' const actoFits = (typeof ACTOS !== \'undefined\' && ACTOS.fits && ACTOS.fits.g)'
      + '   || (typeof PORTADA !== \'undefined\' && PORTADA.actos && PORTADA.actos.fits && PORTADA.actos.fits.foto && PORTADA.actos.fits.foto.g) || \'\';'
      + ' return { fits: srcs.filter(s => malo.test(s)), videos: document.querySelectorAll(\'video\').length, actoFits };'
      + ' })()';
    const FIT_MALO = /fit-(01|02|03|04|10)(?:-|\.)/;
    const prohIni = await pi.evaluate(revisionFotos);
    ok('v2', 'el inicio no usa fit-01..04 ni fit-10 y no hay <video>',
      prohIni.fits.length === 0 && prohIni.videos === 0 && !FIT_MALO.test(prohIni.actoFits), JSON.stringify(prohIni));
    const prohCat = await p.evaluate(revisionFotos);
    ok('v2', 'el catálogo tampoco usa fit-01..04 ni fit-10 y no hay <video>',
      prohCat.fits.length === 0 && prohCat.videos === 0 && !FIT_MALO.test(prohCat.actoFits), JSON.stringify(prohCat));

    // ---------- Sin errores de página en las dos páginas ----------
    ok('v2', 'sin errores de página en las dos páginas', errores.length === 0 && erroresPi.length === 0, [...errores, ...erroresPi].join(' | '));

    // ---------- Portada con el logo cromado (V14) ----------
    // Sin frames de fotos en #inicio; el logo es una máscara con degradado metálico
    const portada = await pi.evaluate(() => {
      const ini = document.getElementById('inicio');
      const marca = ini && ini.querySelector('.portada__cromo');
      const cs = marca && getComputedStyle(marca);
      return {
        fotos: ini ? ini.querySelectorAll('img, figure, [data-pie]').length : -1,
        mascara: cs ? (cs.maskImage || cs.webkitMaskImage || '') : '',
        fondo: cs ? cs.backgroundImage : '',
        etiqueta: marca ? marca.getAttribute('aria-label') : null,
      };
    });
    ok('v2', 'la portada no tiene frames de fotos y muestra el logo cromado',
      portada.fotos === 0 && /logo-savage/.test(portada.mascara) && /gradient/.test(portada.fondo) && portada.etiqueta === 'Savage',
      JSON.stringify(portada));
  }

  await b.close(); servidor.close();
  console.log(fallos ? `\n${fallos} FALLAS` : '\nTODO PASA');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
