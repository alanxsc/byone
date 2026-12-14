// Prueba de humo de la tienda. Uso: node pruebas/humo.cjs [grupo ...]
// Grupos: base, t1 (modo catálogo y seguridad), t2 (tarjetas y filtros), t3 (html), t4 (css). Sin grupos corre todos.
// Requiere playwright-core; ruta configurable con PW_CORE.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PW_CORE || 'C:/Users/juice/AppData/Local/npm-cache/_npx/9833c18b2d85bc59/node_modules/playwright-core');
const RAIZ = path.resolve(__dirname, '..');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const grupos = process.argv.slice(2).length ? process.argv.slice(2) : ['base', 't1', 't2', 't3', 't4'];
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
  const url = `http://127.0.0.1:${servidor.address().port}/?demo&catalogo=pruebas/catalogo-prueba.json`;
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || 'C:/Users/juice/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('byone:apertura', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await p.goto(url, { waitUntil: 'networkidle' });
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
    ok('t1', 'catalogo= con ruta peligrosa se ignora', await p.evaluate(() => typeof catalogoUrl === 'function' && catalogoUrl('../secreto.json') === 'demo/catalogo.json' && catalogoUrl('https://evil.com/x.json') === 'demo/catalogo.json' && catalogoUrl('datos/catalogo.json') === 'datos/catalogo.json'));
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
    ok('t3', 'la portada no repite el índice', await p.$('.tarjeta__indice') === null);
    ok('t3', 'la portada dice cómo se compra', /WhatsApp/.test(await p.$eval('.tarjeta', e => e.textContent)));
  }

  if (grupos.includes('t4')) {
    await p.evaluate(() => scrollTo(0, 0));
    ok('t4', 'las prendas se ven sin esperar la animación (opacidad 1)', await p.$eval('#grid .prenda', e => getComputedStyle(e).opacity === '1'));
    const alto = await p.$$eval('.tramo:not(.tramo--portada):not(.tramo--cierre)', es => es.map(e => e.getBoundingClientRect().height / innerHeight));
    ok('t4', 'los separadores negros miden como mucho 60% de la pantalla', alto.length > 0 && alto.every(h => h <= 0.6), JSON.stringify(alto));
    ok('t4', 'los filtros de categoría avisan que se deslizan (máscara)', await p.$eval('#chips', e => { const s = getComputedStyle(e); return (s.maskImage || s.webkitMaskImage || 'none') !== 'none'; }));
  }

  await b.close(); servidor.close();
  console.log(fallos ? `\n${fallos} FALLAS` : '\nTODO PASA');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
