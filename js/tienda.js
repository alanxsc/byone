'use strict';
/* ==========================================================================
   DATOS: todo lo que cambia (prendas, precios, tallas, drops, fotos de sección,
   fits y contacto) se maneja desde el panel y vive en Firebase.
   En localhost se usan los emuladores; si no están prendidos (o con ?demo),
   se carga demo/catalogo.json para ver la web con datos de ejemplo.
   La lógica de pedido, cifrado y validación viene de byone/tienda/index.html.
   ========================================================================== */
const FIREBASE = {
  apiKey: 'AIzaSyC9lhMRiEdAsGbgYrxkxyDJlMp0y8X6yuY',
  authDomain: 'byone-bo.firebaseapp.com',
  projectId: 'byone-bo',
  storageBucket: 'byone-bo.firebasestorage.app',
  messagingSenderId: '911960791367',
  appId: '1:911960791367:web:6467caf8330bfea9111462',
};
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
// Vitrina en GitHub Pages: siempre con los datos de ejemplo, sin tocar la base de datos real
const VITRINA = location.hostname.endsWith('.github.io');
const SDK = 'https://www.gstatic.com/firebasejs/12.15.0/';
const PARAMS = new URLSearchParams(location.search);

// Provisional hasta tener el enlace del grupo; en el celular abre la app de WhatsApp
const GRUPO_PROVISIONAL = 'https://wa.me/';

const CONFIG = {
  brand: 'Savage Bolivia',
  whatsapp: '', // lo pone el panel (Ajustes); vacío: quien compra elige a quién mandar el mensaje
  whatsappGroup: 'https://chat.whatsapp.com/BVaDpVHx2O62XTm1S2REcM',
  instagram: '', // lo pone el panel (Ajustes); vacío: el enlace de Instagram queda oculto
  recaptcha: '', // clave de reCAPTCHA v3 para App Check; vacía: desactivado
  aviso: '',
};
// Título original de index.html: al cerrar la ficha de una prenda la pestaña vuelve a él
const TITULO_INICIAL = document.title;
const ACTOS_KEYS = ['portada', 'drop', 'tienda', 'fits'];
const NUEVO_MS = 7 * 864e5;

let CATEGORIES = [], PRODUCTS = [], ALL = {}, byId = {}, SETS = [], FITS = [], DROPS = {}, PORTADA = {}, ACTOS = {};
let RES = {};          // tallas apartadas en pedidos pendientes: "id|talla" -> cantidad
let ready = false, routed = false, DEMO = false, DEMO_DATA = null;
let REAL = false;      // ajustes.modo === 'catalogo': la web es la tienda, no una demo

/* ==========================================================================
   Utilidades y estado
   ========================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Enlaces externos: solo https y solo en los hosts permitidos; lo demás queda vacío */
function safeUrl(url, hosts) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.includes(u.hostname) ? url : '';
  } catch { return ''; }
}
/* Texto en una sola línea: se usa al armar el mensaje de WhatsApp */
const unaLinea = s => String(s ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
/* Fotos: solo rutas locales con extensión de imagen; lo demás queda vacío */
function fotoUrl(u) {
  const v = String(u ?? '');
  return !v.includes('..') && /^[\w-]+(\/[\w.-]+)*\.(webp|jpe?g|png|avif)$/i.test(v) ? v : '';
}
const money = n => n > 0 ? 'Bs ' + n : 'Precio por confirmar';
const prendas = n => `${n} ${n === 1 ? 'prenda' : 'prendas'}`;
const quieto = () => window.Escena?.pausado() ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = () => (quieto() ? 'instant' : 'smooth');
const isDesktop = () => matchMedia('(min-width: 861px)').matches;
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = n => String(n).padStart(2, '0');
const fmtDia = ms => { const d = new Date(ms); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]} a las ${dos(d.getHours())}:${dos(d.getMinutes())}`; };
const fmtCorto = ms => { const d = new Date(ms); return `${dos(d.getDate())}.${dos(d.getMonth() + 1)}`; };

const store = {
  get(k, d) { try { const v = localStorage.getItem('byone:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('byone:' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};
let bag = store.get('bag2', []).filter(i => i && i.id && i.size);   // [{ id, size }]
let cat = '';
let talla = '', busca = '';
let pv = null;
/* Qué página es: V01 lo pone en <body data-pagina>; si falta, hay tienda donde existe #grid */
const PAGINA = document.body.dataset.pagina || ($('#grid') ? 'catalogo' : 'inicio');
// V05: el ?cat= de la URL se aplica al cargar el catálogo, antes del primer pintado
const CAT_URL = PARAMS.get('cat');
let catUrlPendiente = PAGINA === 'catalogo' && CAT_URL !== null;

const pic = (f, big = false) => (big ? f?.g || f?.s : f?.s || f?.g) || '';
const IMG_EVENTS = `onload="this.classList.add('in')" onerror="this.classList.add('in','is-broken')"`;
const img = (src, alt, cls = '', lazy = true) => `<img class="fade ${cls}" src="${esc(src)}" alt="${esc(alt)}" ${lazy ? 'loading="lazy"' : ''} decoding="async" ${IMG_EVENTS}>`;

function waLink(text) {
  const t = encodeURIComponent(text);
  return CONFIG.whatsapp ? `https://wa.me/${CONFIG.whatsapp}?text=${t}` : `https://wa.me/?text=${t}`;
}

/* Stock: lo que hay en el panel menos lo apartado en pedidos pendientes */
const avail = (p, t) => { const s = p.sizes.find(x => x.t === t); return s ? Math.max(0, s.n - (RES[p.id + '|' + t] || 0)) : 0; };
const availTotal = p => p.sizes.reduce((a, s) => a + avail(p, s.t), 0);
const isLive = p => p.visible && p.fotos.length > 0 && (!p.drop || !DROPS[p.drop] || DROPS[p.drop].fecha <= Date.now());
const vendida = p => !availTotal(p);
const esNueva = p => !vendida(p) && p.creado && Date.now() - p.creado < NUEVO_MS;
const meta = p => [p.brand && esc(p.brand.toUpperCase()), money(p.price)].filter(Boolean).join(' · ');

/* Iconos: Tabler Icons 3.19 (MIT) */
const ICONS = {
  close: '<path d="M18 6l-12 12"/><path d="M6 6l12 12"/>',
  chevL: '<path d="M15 6l-6 6l6 6"/>',
  chevR: '<path d="M9 6l6 6l-6 6"/>',
  pin: '<path d="M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z"/>',
  truck: '<path d="M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M5 17h-2v-11a1 1 0 0 1 1 -1h9v12m-4 0h6m4 0h2v-6h-8m0 -5h5l3 5"/>',
  qr: '<path d="M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M7 17l0 .01"/><path d="M14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M7 7l0 .01"/><path d="M4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M17 7l0 .01"/><path d="M14 14l3 0"/><path d="M20 14l0 .01"/><path d="M14 14l0 3"/><path d="M14 20l3 0"/><path d="M17 17l3 0"/><path d="M20 17l0 3"/>',
  cash: '<path d="M7 9m0 2a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2z"/><path d="M14 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M17 9v-2a2 2 0 0 0 -2 -2h-10a2 2 0 0 0 -2 2v6a2 2 0 0 0 2 2h2"/>',
};
const ic = name => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* ==========================================================================
   Carga del catálogo
   ========================================================================== */
let fbPromise = null;
function fb() {
  if (!fbPromise) {
    fbPromise = (async () => {
      const [{ initializeApp }, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore-lite.js')]);
      const app = initializeApp(LOCAL ? { ...FIREBASE, projectId: 'demo-byone' } : FIREBASE);
      if (CONFIG.recaptcha && !LOCAL) {
        const ac = await import(SDK + 'firebase-app-check.js');
        ac.initializeAppCheck(app, { provider: new ac.ReCaptchaV3Provider(CONFIG.recaptcha), isTokenAutoRefreshEnabled: true });
      }
      const db = fs.getFirestore(app);
      if (LOCAL) fs.connectFirestoreEmulator(db, '127.0.0.1', 8088);
      return { app, db, fs };
    })();
    fbPromise.catch(() => { fbPromise = null; });
  }
  return fbPromise;
}

/* Sesión anónima: se crea sola al pedir. Las reglas la usan para el
   límite de un pedido por minuto y para exigir que quien pide sea la web. */
let authPromise = null;
function sesion() {
  if (!authPromise) {
    authPromise = (async () => {
      const { app } = await fb();
      const a = await import(SDK + 'firebase-auth.js');
      const auth = a.getAuth(app);
      if (LOCAL) a.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      await auth.authStateReady();
      if (!auth.currentUser) await a.signInAnonymously(auth);
      return auth.currentUser;
    })();
    authPromise.catch(() => { authPromise = null; });
  }
  return authPromise;
}

/* Cifrado del contacto: con la llave pública de la tienda (RSA-OAEP + AES-GCM).
   Solo el panel, con su clave, tiene la llave privada para leerlo. */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function cifrar(datos, jwk) {
  const s = crypto.subtle;
  const pub = await s.importKey('jwk', jwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const aes = await s.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await s.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(datos)));
  const k = await s.encrypt({ name: 'RSA-OAEP' }, pub, await s.exportKey('raw', aes));
  return { c: b64(c), k: b64(k), iv: b64(iv), v: 1 };
}

/* Validación de lo que escribe quien compra */
const limpio = (s, max) => String(s ?? '').normalize('NFC')
  .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\ufeff]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);
const NOMBRE_OK = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,79}$/u;
const LUGAR_OK = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .,'#°\/()-]{1,79}$/u;

const conTiempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('sin respuesta')), ms))]);

/* Catálogo de ejemplo (solo en localhost). Las fechas van relativas a ahora.
   ?catalogo=... solo acepta una ruta relativa simple a un .json: sin "..",
   sin URL absolutas y sin vacío. Cualquier otra cosa cae al catálogo por defecto. */
function catalogoUrl(valor) {
  const v = String(valor ?? '');
  return /^[\w-]+(\/[\w-]+)*\.json$/.test(v) ? v : 'datos/catalogo.json';
}
async function catalogoDemo() {
  if (!DEMO_DATA) {
    const r = await fetch(catalogoUrl(PARAMS.get('catalogo')), { cache: 'no-cache' });
    const d = await r.json();
    const ahora = Date.now();
    Object.values(d.prendas || {}).forEach(p => { if ('creadoRel' in p) { p.creado = ahora + p.creadoRel; delete p.creadoRel; } });
    Object.values(d.drops || {}).forEach(x => { if ('fechaRel' in x) { x.fecha = ahora + x.fechaRel; delete x.fechaRel; } });
    if (PARAMS.get('demo') === 'sin-drop') d.drops = {};
    DEMO_DATA = d;
  }
  if (!DEMO) {
    DEMO = true;
    REAL = DEMO_DATA.ajustes?.modo === 'catalogo';
    const av = $('#avisoDemo');
    if (!REAL && av) av.hidden = false;
  }
  return structuredClone(DEMO_DATA);
}

async function fetchCatalog() {
  if (DEMO || VITRINA || (LOCAL && PARAMS.has('demo'))) return catalogoDemo();
  try {
    const { db, fs } = await conTiempo(fb(), LOCAL ? 2500 : 20000);
    const [snap, peds] = await conTiempo(Promise.all([
      fs.getDoc(fs.doc(db, 'tienda', 'catalogo')),
      fs.getDocs(fs.query(fs.collection(db, 'pedidos'), fs.where('estado', '==', 'pendiente'))).catch(e => { console.warn('Apartados:', e); return null; }),
    ]), LOCAL ? 2500 : 20000);
    if (peds) {
      RES = {};
      peds.forEach(d => (d.data().items || []).forEach(it => { const k = it.id + '|' + it.talla; RES[k] = (RES[k] || 0) + 1; }));
    }
    if (!snap.exists()) return LOCAL ? catalogoDemo() : null;
    const data = snap.data();
    store.set('cat', { data, at: Date.now() });
    return data;
  } catch (e) {
    if (LOCAL) { console.info('Sin emuladores: se usan los datos de ejemplo.'); return catalogoDemo(); }
    throw e;
  }
}
async function boot() {
  const cached = LOCAL ? null : store.get('cat', null);
  if (cached?.data) applyCatalog(cached.data);
  else showState('loading');
  try {
    const data = await fetchCatalog();
    if (data) applyCatalog(data);
    else if (!cached) showState('empty');
  } catch (e) {
    console.error('Catálogo:', e);
    if (!cached) showState('error');
  }
}

/* Formato del catálogo (se aceptan dos; si vienen los dos, manda `variantes`):
   - Viejo: { tallas: [{ t, n }], color } -> una variante por talla, con el color de la prenda.
   - Nuevo: { variantes: [{ talla, color, n }] } -> una variante por combinación de talla y color.
   Cada variante lleva un sku estable `id|talla|color`. Las reservas todavía usan `id|talla`.
   Las variantes sin talla se descartan, el stock nunca es negativo y un sku repetido
   se queda con la primera aparición. `sizes` suma el stock por talla y `colors` lista
   los colores con stock, en orden de aparición. */
function normalizeProduct(id, p) {
  const m = p.medidas || {};
  const color = p.color || '';
  let variants, sizes;
  if (Array.isArray(p.variantes)) {
    // Formato nuevo: una variante por talla y color.
    const vistos = new Set();
    variants = [];
    p.variantes.forEach(v => {
      if (!v) return;
      const talla = String(v.talla ?? '').trim();
      if (!talla) return;
      const col = String(v.color ?? '').trim();
      const sku = id + '|' + talla + '|' + col;
      if (vistos.has(sku)) return;
      vistos.add(sku);
      variants.push({ sku, talla, color: col, n: Math.max(0, Number(v.n) || 0) });
    });
    const porTalla = new Map();
    variants.forEach(v => porTalla.set(v.talla, (porTalla.get(v.talla) || 0) + v.n));
    sizes = [...porTalla].map(([t, n]) => ({ t, n }));
  } else {
    // Formato viejo: una variante por talla, igual que antes.
    sizes = (p.tallas || []).map(s => ({ t: String(s.t), n: Number(s.n) || 0 })).filter(s => s.t);
    variants = sizes.map(s => ({ sku: id + '|' + s.t + '|' + color, talla: s.t, color, n: s.n }));
  }
  const colors = [...new Set(variants.filter(v => v.n > 0 && v.color).map(v => v.color))];
  return {
    id, name: p.nombre || '', brand: p.marca || '', cat: p.cat || '', color,
    price: Number(p.precio) || 0, desc: p.desc || '',
    sizes, variants, colors,
    fotos: (p.fotos || []).map(f => f && ({ g: fotoUrl(f.g), s: fotoUrl(f.s) })).filter(f => f && (f.g || f.s)),
    set: p.conjunto || '', drop: p.drop || '', visible: p.visible !== false,
    orden: Number(p.orden) || 0, creado: Number(p.creado) || 0,
    medidas: { largo: num(m.largo, 0), ancho: num(m.ancho, 0) },
  };
}
/* Alias histórico: el resto del código sigue llamando a toProduct. */
function toProduct(id, p) {
  return normalizeProduct(id, p);
}
function applyCatalog(data) {
  const a = data.ajustes || {};
  CONFIG.whatsapp = /^[67]\d{7}$/.test(a.whatsapp || '') ? '591' + a.whatsapp : '';
  // Un ajuste ausente conserva el valor anterior (también validado); lo que no pase
  // la validación, presente o conservado, usa el enlace provisional
  if ('grupo' in a) CONFIG.whatsappGroup = a.grupo;
  CONFIG.whatsappGroup = safeUrl(CONFIG.whatsappGroup, ['chat.whatsapp.com']) || GRUPO_PROVISIONAL;
  if ('instagram' in a) CONFIG.instagram = safeUrl(a.instagram, ['instagram.com', 'www.instagram.com']);
  const marca = unaLinea(a.marca);
  if (typeof a.marca === 'string' && marca) CONFIG.brand = marca.slice(0, 40);
  CONFIG.aviso = typeof a.aviso === 'string' ? unaLinea(a.aviso).slice(0, 60) : '';
  CATEGORIES = Array.isArray(data.categorias) ? data.categorias : [];
  // V05: si la URL trae ?cat=, se activa ese chip (sin mayúsculas ni tildes) antes del primer pintado
  if (catUrlPendiente) {
    catUrlPendiente = false;
    const q = normal(CAT_URL);
    cat = CATEGORIES.find(c => normal(c) === q) || '';
  }
  DROPS = data.drops || {};
  SETS = Object.entries(data.conjuntos || {}).map(([id, s]) => ({ id, name: s?.nombre || '' }));
  FITS = (data.fits || []).map(f => f && ({ g: fotoUrl(f.g), s: fotoUrl(f.s) })).filter(f => f && (f.g || f.s));
  PORTADA = data.portada || {};
  if (PORTADA.foto1) {
    const f1 = { g: fotoUrl(PORTADA.foto1.g), s: fotoUrl(PORTADA.foto1.s) };
    PORTADA.foto1 = f1.g || f1.s ? f1 : null;
  }
  ALL = Object.fromEntries(Object.entries(data.prendas || {}).map(([id, p]) => [id, toProduct(id, p)]));
  ready = true;
  refresh();
  if (!routed) { routed = true; route(); }
}
function refresh() {
  PRODUCTS = Object.values(ALL).filter(isLive).sort((a, b) => a.orden - b.orden || b.creado - a.creado);
  byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
  if (cat && !chipValues().includes(cat)) cat = '';
  renderLinks(); pintarGrupo(); pintarAviso(); renderActos(); renderDrop(); renderShop(); renderCats(); renderFits();
  renderCount();
  if (pv && byId[pv.id]) updatePv();
  if (bagDrawer && !bagDrawer.hidden) renderBag();
  observarApariciones();
}
function showState(kind) {
  const g = $('#grid');
  if (!g) return; // la grilla solo existe donde hay tienda (catálogo)
  const chips = $('#chips');
  if (chips) chips.innerHTML = '';
  const tallasEl = $('#tallas');
  if (tallasEl) tallasEl.innerHTML = '';
  if (kind === 'loading') {
    g.innerHTML = Array.from({ length: 8 }, () => `<div class="prenda" aria-hidden="true"><div class="prenda__foto sk"></div><div class="sk sk-linea"></div><div class="sk sk-linea sk-linea--corta"></div></div>`).join('');
    g.setAttribute('aria-busy', 'true');
    return;
  }
  g.removeAttribute('aria-busy');
  g.innerHTML = kind === 'error'
    ? `<div class="vacio"><h3>No pudimos cargar la tienda</h3><p>Revisa tu conexión y vuelve a intentar.</p><button class="boton boton--linea" data-action="retry">Reintentar</button></div>`
    : `<div class="vacio"><h3>La tienda se está armando</h3><p>Lo nuevo llega primero al grupo de WhatsApp.</p></div>`;
}

/* ==========================================================================
   Fotos de sección (escena) y sus pies
   ========================================================================== */
function renderActos() {
  const a = PORTADA.actos || {};
  const primera = PRODUCTS[0]?.fotos[0];
  ACTOS = {};
  ACTOS_KEYS.forEach(k => {
    const x = a[k] || {};
    const p = x.prenda ? ALL[x.prenda] : null;
    const f = p?.fotos[0] || x.foto || (k === 'portada' ? PORTADA.foto1 : null) || (k === 'fits' ? FITS[0] : null) || primera;
    if (!f) return;
    ACTOS[k] = { g: pic(f, true), s: pic(f), fx: num(x.foco?.x, 50), fy: num(x.foco?.y, 45), prenda: p ? p.id : '' };
  });
  // Solo en el inicio la portada tiene actos y pies de foto
  if ($('[data-acto]')) window.Escena?.actos(ACTOS);
  $$('[data-pie]').forEach(el => {
    const p = ALL[ACTOS[el.dataset.pie]?.prenda];
    if (!p || !isLive(p)) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = vendida(p)
      ? `${esc(p.name)} · Vendida`
      : `<button data-action="open" data-id="${esc(p.id)}">${esc(p.name)} · ${money(p.price)}</button>`;
  });
}

/* ==========================================================================
   Drop: cuenta regresiva en la portada y en su hoja
   ========================================================================== */
function estadoDrop() {
  const now = Date.now();
  const list = Object.entries(DROPS).map(([id, d]) => ({ id, ...d })).filter(d => Number(d.fecha));
  const items = id => Object.values(ALL).filter(p => p.drop === id && p.visible && p.fotos.length);
  const next = list.filter(d => d.fecha > now && items(d.id).length).sort((a, b) => a.fecha - b.fecha)[0];
  if (next) return { tipo: 'proximo', drop: next, n: items(next.id).length };
  const recent = list.filter(d => d.fecha <= now && now - d.fecha < 7 * 864e5 && PRODUCTS.some(p => p.drop === d.id)).sort((a, b) => b.fecha - a.fecha)[0];
  if (recent) return { tipo: 'reciente', drop: recent, lista: ordenar(PRODUCTS.filter(p => p.drop === recent.id)) };
  return { tipo: 'ultimo', lista: PRODUCTS.filter(p => !vendida(p)).sort((a, b) => b.creado - a.creado).slice(0, 8) };
}

function cuentaHTML(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const hms = `${dos(Math.floor((s % 86400) / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
  return d ? `<b>${d}</b><small>${d === 1 ? 'día' : 'días'}</small><b>${hms}</b>` : `<b>${hms}</b>`;
}
let reloj = 0;
function tic() {
  let llego = false;
  $$('[data-cuenta]').forEach(el => {
    const ms = Number(el.dataset.cuenta) - Date.now();
    if (ms <= 0) llego = true;
    el.innerHTML = cuentaHTML(ms);
  });
  if (llego) { const e = estadoDrop(); refresh(); if (e.tipo !== 'proximo') toast('El drop ya está en la tienda'); }
}

function muroBase(f) {
  return String(pic(f, true) || pic(f) || '').split('/').pop().replace(/\.[^.]+$/, '');
}

function muroFitNombre(f) {
  const m = muroBase(f).match(/^fit-(\d+)/);
  return m ? `Fit ${m[1]}` : 'Fit';
}

function muroPanelHTML(item) {
  if (item.f) {
    const f = item.f;
    const src = pic(f, true);
    if (!src || /fit-(01|02|03|04|10)(?:-|\.)/.test(src)) return '';
    const nombre = muroFitNombre(f);
    return `<article class="muro__panel" data-panel="fit">
      <a class="muro__enlace" href="catalogo.html" aria-label="Ver ${esc(nombre)} en el catálogo">
        <img class="muro__foto" src="${esc(src)}" alt="${esc(nombre)}" loading="lazy" decoding="async">
        <span class="muro__velo" aria-hidden="true"></span>
        <span class="muro__texto"><span class="muro__nombre">${esc(nombre)}</span><span class="muro__ver">Ver en el catálogo <span aria-hidden="true">→</span></span></span>
      </a>
    </article>`;
  }
  const p = item.p;
  const src = p.fotos?.[0] && pic(p.fotos[0], true);
  if (!src || /fit-(01|02|03|04|10)(?:-|\.)/.test(src)) return '';
  const href = `catalogo.html#p=${encodeURIComponent(p.id)}`;
  return `<article class="muro__panel" data-panel="prenda" data-id="${esc(p.id)}">
    <a class="muro__enlace" href="${esc(href)}" aria-label="Ver ${esc(p.name)} en el catálogo">
      <img class="muro__foto" src="${esc(src)}" alt="${esc(p.name)}" loading="lazy" decoding="async">
      <span class="muro__velo" aria-hidden="true"></span>
      <span class="muro__texto"><span class="muro__nombre">${esc(p.name)}</span><span class="muro__precio">${esc(money(p.price))}</span><span class="muro__ver">Ver en el catálogo <span aria-hidden="true">→</span></span></span>
    </a>
  </article>`;
}

function renderMuro(e) {
  const proximas = e.tipo === 'proximo'
    ? Object.values(ALL).filter(p => p.drop === e.drop.id && p.visible && p.fotos.length)
    : [];
  const lista = proximas.length ? proximas : (Array.isArray(e.lista) && e.lista.length
    ? e.lista
    : PRODUCTS.filter(p => !vendida(p)).sort((a, b) => b.creado - a.creado));
  const prendas = lista.slice(0, 6);
  const fits = FITS.filter(f => /^fit-(05|34|48)(?:-|$)/.test(muroBase(f))).slice(0, 3);
  const items = [];
  const total = Math.max(prendas.length, fits.length);
  for (let i = 0; i < total && items.length < 9; i++) {
    if (i < prendas.length) items.push({ p: prendas[i] });
    if (i < fits.length) items.push({ f: fits[i] });
  }
  // Con pocos drops o fits se completa con prendas reales, nunca con datos inventados.
  for (const p of PRODUCTS) {
    if (items.length >= 6) break;
    if (!items.some(item => item.p?.id === p.id)) items.push({ p });
  }
  const paneles = items.map(muroPanelHTML).filter(Boolean).join('');
  const titulo = e.tipo === 'ultimo' ? 'Lo último' : e.drop.nombre;
  return `<div class="muro"><h2 class="oculto" id="dropTitulo">${esc(titulo)}</h2><div class="muro__paneles">${paneles || '<div class="vacio"><p>Lo nuevo llega primero al grupo de WhatsApp.</p></div>'}</div></div>`;
}

function renderDrop() {
  clearInterval(reloj);
  const linea = $('#tarjetaDrop');
  const cuerpo = $('#dropCuerpo');
  if (!linea && !cuerpo) return; // solo en el inicio; V06 cambia el muro
  const e = estadoDrop();
  if (linea) {
    if (e.tipo === 'proximo') {
      linea.innerHTML = `<span>Próximo drop en</span><span data-cuenta="${e.drop.fecha}"></span>`;
      linea.className = 'tarjeta__drop';
    } else if (e.tipo === 'reciente') {
      linea.innerHTML = `<span>${esc(e.drop.nombre)} · ya en la tienda</span>`;
      linea.className = 'tarjeta__drop';
    } else { linea.innerHTML = ''; }
    linea.hidden = e.tipo === 'ultimo';
    if (linea.hidden) linea.className = 'tarjeta__linea';
    linea.closest('.tarjeta')?.classList.toggle('tarjeta--sin-drop', linea.hidden);
  }

  if (cuerpo) {
    cuerpo.innerHTML = renderMuro(e);
    window.SavageMuro?.actualizar();
    window.SavagePortada?.actualizar();
    if ($('[data-cuenta]')) { tic(); reloj = setInterval(tic, 1000); }
  }
}

/* ==========================================================================
   Tienda
   ========================================================================== */
function renderLinks() {
  $$('[data-group]').forEach(el => { el.href = CONFIG.whatsappGroup || '#'; el.hidden = !CONFIG.whatsappGroup; });
  $$('[data-ig]').forEach(el => { el.href = CONFIG.instagram || '#'; el.hidden = !CONFIG.instagram; });
}
function pintarGrupo() {
  const el = $('#grupo [data-grupo]');
  if (!el) return;
  el.href = CONFIG.whatsappGroup || GRUPO_PROVISIONAL;
  el.target = '_blank';
  el.rel = 'noopener';
}
function pintarAviso() {
  const texto = CONFIG.aviso;
  const html = texto ? `<p class="aviso-precios" role="note">${esc(texto)}</p>` : '';
  // En el catálogo el aviso va dentro de #catalogo, antes de la tienda
  const cont = PAGINA === 'catalogo' ? ($('#catalogo') || $('#tienda')) : $('#tienda');
  if (cont) {
    $$('.aviso-precios', cont).forEach(el => el.remove());
    if (html) {
      // En el inicio se inserta antes del buscador; en el catálogo, antes de la tienda
      const ancla = cont.id === 'tienda'
        ? ($('.buscador', cont) || cont)
        : ($('#tienda', cont) || $('.buscador', cont) || $('#catalogoTienda', cont) || cont);
      if (ancla !== cont) ancla.insertAdjacentHTML('beforebegin', html);
      else cont.insertAdjacentHTML('afterbegin', html);
    }
  }
  const pie = $('#pie');
  if (pie) {
    $$('.aviso-precios', pie).forEach(el => el.remove());
    if (html) pie.insertAdjacentHTML('beforeend', html);
  }
}
const chipCats = () => CATEGORIES.filter(c => PRODUCTS.some(p => p.cat === c));
const chipValues = () => chipCats();
const inChip = (p, v) => !v || p.cat === v;
const normal = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const pasaFiltros = (p, v = cat) => inChip(p, v) && (!talla || avail(p, talla) > 0) && (!busca || normal([p.name, p.brand, p.color, p.cat].join(' ')).includes(normal(busca)));
const filtrosActivos = () => !!cat || !!talla || !!busca;
const ORDEN_TALLAS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
function tallasConStock() {
  const vistas = new Set();
  PRODUCTS.filter(p => inChip(p, cat)).forEach(p => p.sizes.forEach(s => { if (avail(p, s.t) > 0) vistas.add(s.t); }));
  const rango = t => { const i = ORDEN_TALLAS.indexOf(t); return i === -1 ? ORDEN_TALLAS.length : i; };
  return [...vistas].sort((a, b) => rango(a) - rango(b) || a.localeCompare(b));
}
// Disponibles primero; las vendidas al final
const ordenar = list => [...list.filter(p => !vendida(p)), ...list.filter(vendida)];

function cardHTML(p) {
  const f = p.fotos;
  if (vendida(p)) {
    const nombre = `<h3 class="prenda__nombre">${esc(p.name)}</h3><p class="prenda__meta">${meta(p)}</p>`;
    return `<article class="prenda prenda--vendida" data-aparece>
      <div class="prenda__foto">${img(pic(f[0]), p.name)}<span class="sello">Vendida</span></div>${nombre}
    </article>`;
  }
  const conStock = p.sizes.filter(s => avail(p, s.t) > 0).map(s => s.t);
  const tallaTxt = availTotal(p) === 1
    ? `Talla ${conStock[0]} · Pieza única`
    : `Tallas ${conStock.join(' · ')}`;
  // La marca solo se suma al nombre cuando este todavía no la menciona
  const marca = p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? ` · ${p.brand}` : '';
  return `<article class="prenda" data-aparece>
    <a class="prenda__foto" href="#p=${esc(p.id)}" data-action="open" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${money(p.price)}">
      ${img(pic(f[0]), p.name)}
      ${f[1] && isDesktop() ? img(pic(f[1]), '', 'alt') : ''}
      ${esNueva(p) ? '<span class="sello">Nuevo</span>' : ''}
    </a><h3 class="prenda__nombre">${esc(p.name + marca)}</h3><p class="prenda__talla">${esc(tallaTxt)}</p><p class="prenda__precio">${p.price > 0 ? esc('Bs\u00a0' + p.price) : 'Precio por confirmar'}</p>
  </article>`;
}

/* V05: al cambiar de chip, la URL guarda la categoría sin recargar y conservando la ficha abierta */
function syncCatUrl() {
  if (PAGINA !== 'catalogo') return;
  const u = new URL(location.href);
  if (cat) u.searchParams.set('cat', cat);
  else u.searchParams.delete('cat');
  history.replaceState(history.state, '', u.pathname + u.search + u.hash);
}
/* V05: conteos de las tarjetas de categoría del inicio, con el mismo filtro que la grilla */
function renderCats() {
  $$('#categorias [data-cat]').forEach(a => {
    const n = PRODUCTS.filter(p => pasaFiltros(p, a.dataset.cat)).length;
    const el = $('[data-cat-n]', a);
    if (el) el.textContent = prendas(n);
  });
}

function renderShop() {
  const g = $('#grid');
  if (!g) return; // la grilla solo existe donde hay tienda (catálogo)
  g.removeAttribute('aria-busy');
  const cats = chipCats();
  const chips = $('#chips');
  if (chips) chips.innerHTML = `<button class="chip" data-action="cat" data-val="" aria-pressed="${!cat}">Todo</button>`
    + cats.map(c => `<button class="chip" data-action="cat" data-val="${esc(c)}" aria-pressed="${cat === c}">${esc(c)}</button>`).join('');
  const tallasEl = $('#tallas');
  if (tallasEl) tallasEl.innerHTML = tallasConStock().map(t => `<button class="chip" data-action="talla" data-val="${esc(t)}" aria-pressed="${talla === t}">${esc(t)}</button>`).join('');
  const list = ordenar(PRODUCTS.filter(p => pasaFiltros(p)));
  // V05: el total de prendas visibles va en el subtítulo del catálogo
  const sub = $('.catalogo__sub');
  if (sub) sub.textContent = prendas(list.length);
  g.innerHTML = list.length ? list.map(cardHTML).join('')
    : filtrosActivos()
      ? `<div class="vacio"><h3>No hay prendas con ese filtro</h3><button class="boton boton--linea" data-action="limpiar">Limpiar filtros</button></div>`
      : `<div class="vacio"><h3>Todavía no hay prendas aquí</h3><p>Lo nuevo llega primero al grupo de WhatsApp.</p></div>`;
}

/* ==========================================================================
   Fits y su visor
   ========================================================================== */
function renderFits() {
  // Los fits ya son paneles del muro, renderizados desde renderDrop.
}
const visor = $('#visor');
let visorI = 0;
function visorMostrar(i) {
  if (!visor || !FITS.length) return; // el visor solo existe en el inicio
  visorI = (i + FITS.length) % FITS.length;
  const f = FITS[visorI];
  const foto = $('#visorImg'), n = $('#visorN');
  if (foto) { foto.src = pic(f, true); foto.alt = `Outfit ${visorI + 1} de ${FITS.length}, armado con prendas de la tienda`; }
  if (n) n.textContent = `${dos(visorI + 1)} / ${dos(FITS.length)}`;
}
let toqueX = null;
visor?.addEventListener('pointerdown', e => { toqueX = e.clientX; });
visor?.addEventListener('pointerup', e => {
  if (toqueX == null) return;
  const dx = e.clientX - toqueX; toqueX = null;
  if (Math.abs(dx) > 50) visorMostrar(visorI + (dx < 0 ? 1 : -1));
});

/* ==========================================================================
   Ficha de prenda
   ========================================================================== */
const pvEl = $('#pv');
function renderPv(id) {
  const p = byId[id];
  const body = $('#pvBody');
  if (!p || !body || !pvEl) return;
  pv = { id, size: p.sizes.length === 1 && avail(p, p.sizes[0].t) ? p.sizes[0].t : null };
  const n = p.fotos.length;
  const { largo, ancho } = p.medidas;
  const medidas = [largo && `Largo ${largo}`, ancho && `Ancho ${ancho}`].filter(Boolean).join(' · ');
  const conjunto = p.set && PRODUCTS.filter(x => x.set === p.set).length >= 2;
  body.innerHTML = `<div class="ficha__cuerpo">
    <div>
      <div class="ficha__fotos" id="pvPhotos">${p.fotos.map((f, i) => img(pic(f, true), `${p.name}, foto ${i + 1} de ${n}`, '', i > 0)).join('')}</div>
      ${n > 1 ? `<div class="ficha__puntos" aria-hidden="true">${p.fotos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
    </div>
    <div class="ficha__info">
      <p class="ficha__meta">${meta(p)}</p>
      <h2 class="ficha__nombre" id="pvName">${esc(p.name)}</h2>
      ${medidas ? `<p class="ficha__medidas">${medidas} cm</p>` : ''}
      ${p.desc ? `<p class="ficha__desc">${esc(p.desc)}</p>` : ''}
      <div><p class="etiqueta" id="sizeLabel">Talla</p><div class="tallas" role="group" aria-labelledby="sizeLabel">${p.sizes.map(s => `<button class="talla" data-action="size" data-size="${esc(s.t)}" aria-pressed="false">${esc(s.t)}</button>`).join('')}</div></div>
      <button class="boton boton--tinta boton--bloque" id="pvAdd" data-action="add"></button>
      ${CONFIG.aviso ? `<p class="aviso-precios" role="note">${esc(CONFIG.aviso)}</p>` : ''}
      ${conjunto ? `<button class="boton boton--linea boton--bloque" data-action="set" data-set="${esc(p.set)}">Llevar el conjunto<span aria-hidden="true">→</span></button>` : ''}
      <a class="ficha__wa" id="pvWa" target="_blank" rel="noopener">Preguntar por WhatsApp</a>
    </div>
  </div>`;
  updatePv();
  const panel = $('.ficha__panel', pvEl);
  if (panel) panel.scrollTop = 0;
  document.title = `${p.name} | ${CONFIG.brand}`;
}
function updatePv() {
  if (!pv) return;
  const p = byId[pv.id];
  if (!p) return;
  $$('#pvBody .talla').forEach(b => {
    const a = avail(p, b.dataset.size);
    b.disabled = !a;
    b.setAttribute('aria-label', a ? `Talla ${b.dataset.size}` : `Talla ${b.dataset.size}, no hay`);
    if (!a && pv.size === b.dataset.size) pv.size = null;
    b.setAttribute('aria-pressed', String(b.dataset.size === pv.size));
  });
  const left = availTotal(p);
  const sinPrecio = !(p.price > 0);
  const inBag = pv.size && bag.some(i => i.id === p.id && i.size === pv.size);
  const add = $('#pvAdd');
  if (!add) return;
  add.disabled = !left || sinPrecio || !!inBag;
  add.textContent = !left ? 'Vendida' : sinPrecio ? 'Precio por confirmar' : inBag ? 'Ya está en tu bolsa' : `Agregar a la bolsa · ${money(p.price)}`;
  const lbl = $('#sizeLabel');
  if (lbl) lbl.textContent = left ? 'Talla' : 'Sin stock';
  const enTalla = pv.size ? ` en talla ${pv.size}` : '';
  const wa = $('#pvWa');
  if (wa) wa.href = waLink(!left
    ? `Hola ${CONFIG.brand}, ¿va a volver "${p.name}"?`
    : sinPrecio
      ? `Hola ${CONFIG.brand}, ¿qué precio tiene "${p.name}"${enTalla}?`
      : `Hola ${CONFIG.brand}, quiero consultar por "${p.name}"${enTalla} (${money(p.price)}). ¿Sigue disponible?`);
  // El aviso de demo también se refresca aquí, para que la ficha abierta
  // lo refleje al actualizar el catálogo (una sola vez, sin duplicar)
  const avisoPrev = $('#pvBody .aviso-precios');
  if (avisoPrev) avisoPrev.remove();
  if (CONFIG.aviso) {
    const add = $('#pvAdd');
    if (add) add.insertAdjacentHTML('afterend', `<p class="aviso-precios" role="note">${esc(CONFIG.aviso)}</p>`);
  }
}

function showPv(id) {
  if (!pvEl) return;
  renderPv(id);
  if (!pvEl.classList.contains('open')) {
    lastFocus.set(pvEl, document.activeElement);
    pvEl.classList.add('open');
    pvEl.setAttribute('aria-hidden', 'false');
    syncLock();
    setTimeout(() => $('[data-action="pv-close"]', pvEl)?.focus({ preventScroll: true }), 60);
  }
}
function hidePv() {
  if (!pvEl || !pvEl.classList.contains('open')) return;
  pvEl.classList.remove('open');
  pvEl.setAttribute('aria-hidden', 'true');
  pv = null;
  syncLock();
  document.title = TITULO_INICIAL;
  const f = lastFocus.get(pvEl); if (f && document.contains(f)) f.focus({ preventScroll: true });
}
function openProduct(id) {
  closeAll();
  const hash = '#p=' + id;
  if (location.hash === hash) return;
  history[pvEl?.classList.contains('open') ? 'replaceState' : 'pushState']({ pv: true }, '', location.pathname + location.search + hash);
  route();
}
function closeProduct() {
  if (history.state?.pv) history.back();
  else { history.replaceState(null, '', location.pathname + location.search); hidePv(); }
}
function route() {
  const h = location.hash;
  if (h.startsWith('#p=')) {
    if (!ready) return; // se vuelve a llamar cuando llega el catálogo
    let id = '';
    try { id = decodeURIComponent(h.slice(3)); } catch { /* hash mal formado: se cierra la ficha */ }
    if (id && byId[id] && !vendida(byId[id])) { showPv(id); return; }
    history.replaceState(null, '', location.pathname + location.search);
    toast('Esa prenda ya no está disponible.');
  }
  hidePv();
}

/* ==========================================================================
   Bolsa
   ========================================================================== */
const bagOk = i => !!byId[i.id] && avail(byId[i.id], i.size) > 0 && byId[i.id].price > 0;
const okItems = () => bag.filter(bagOk);
const total = () => okItems().reduce((a, i) => a + byId[i.id].price, 0);
function saveBag() { store.set('bag2', bag); renderCount(); if (bagDrawer && !bagDrawer.hidden) renderBag(); }
function addToBag(id, size, quiet = false) {
  if (!(byId[id]?.price > 0)) { if (!quiet) toast('Esa prenda todavía no tiene precio; pregúntanos por WhatsApp.'); return false; }
  if (bag.some(i => i.id === id && i.size === size)) { if (!quiet) toast('Ya está en tu bolsa.'); return false; }
  bag.push({ id, size });
  saveBag();
  const b = $('#bagBtn');
  if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  if (!quiet) toast('Agregado a tu bolsa', { thumb: byId[id], action: { label: 'Ver bolsa', run: openBag } });
  return true;
}
function renderCount() {
  const c = $('[data-count]');
  if (c) { c.hidden = !bag.length; c.textContent = bag.length; }
  $('#bagBtn')?.setAttribute('aria-label', bag.length ? `Abrir bolsa, ${prendas(bag.length)}` : 'Abrir bolsa');
}
function renderBag() {
  if (!bagDrawer) return;
  const cuenta = $('#bagCount'), cuerpo = $('#bagBody'), pieB = $('#bagFoot');
  if (cuenta) cuenta.textContent = bag.length ? `(${bag.length})` : '';
  if (!cuerpo || !pieB) return;
  if (!bag.length) {
    // Donde no hay sección de tienda (el catálogo), el enlace lleva al catálogo
    const ir = document.getElementById('tienda') ? 'tienda' : (document.getElementById('catalogo') ? 'catalogo' : '');
    const enlace = ir
      ? `<a class="boton boton--tinta" href="#${ir}" data-ir="${ir}">Ver la tienda<span aria-hidden="true">→</span></a>`
      : `<a class="boton boton--tinta" href="catalogo.html">Ver el catálogo<span aria-hidden="true">→</span></a>`;
    cuerpo.innerHTML = `<div class="bolsa-vacia"><h3>Tu bolsa está vacía</h3><p>Lo que agregues aparece aquí y se pide en un solo mensaje.</p>${enlace}</div>`;
    pieB.hidden = true;
    return;
  }
  pieB.hidden = false;
  cuerpo.innerHTML = `<ul>${bag.map((i, k) => {
    const p = byId[i.id] || ALL[i.id];
    const ok = bagOk(i);
    const name = p ? p.name : 'Prenda que ya no está';
    return `<li class="ci${ok ? '' : ' off'}">
      ${p && byId[i.id] ? `<a class="ci__foto" href="#p=${esc(p.id)}" data-action="open" data-id="${esc(p.id)}" aria-label="Ver ${esc(name)}">${img(pic(p.fotos[0]), '')}</a>` : `<span class="ci__foto">${p?.fotos[0] ? img(pic(p.fotos[0]), '') : ''}</span>`}
      <div><div class="ci__top"><span>${esc(name)}</span>${p ? `<span>${money(p.price)}</span>` : ''}</div><p class="ci__meta">Talla ${esc(i.size)}</p>${ok ? '' : `<p class="ci__aviso">${p && byId[i.id] ? 'Esta talla ya se vendió' : 'Ya no está en la tienda'}</p>`}<button class="txt" data-action="bag-remove" data-i="${k}" aria-label="Quitar ${esc(name)}">Quitar</button></div>
    </li>`;
  }).join('')}</ul>`;
  const n = okItems().length;
  pieB.innerHTML = `<div class="totales"><span>Total</span><span>${money(total())}</span></div><p class="apagado">${n < bag.length ? 'Lo vendido no entra en el pedido. ' : ''}El envío se coordina por WhatsApp.</p><button class="boton boton--tinta boton--bloque" data-action="checkout" ${n ? '' : 'disabled'}>Pedir por WhatsApp<span aria-hidden="true">→</span></button>`;
}
function openBag() { closeAll(bagDrawer); renderBag(); openLayer(bagDrawer); }

const setPick = {};
function openSet(setId) {
  const s = SETS.find(x => x.id === setId);
  const items = PRODUCTS.filter(p => p.set === setId);
  if (!s || items.length < 2) return;
  items.forEach(p => { delete setPick[p.id]; });
  const sinStock = items.filter(vendida);
  openModal('set', `<div class="conjunto">
    <h2 class="titulo-m">Conjunto ${esc(s.name)}</h2>
    <p class="apagado">${sinStock.length ? `Por ahora no hay ${esc(sinStock.map(p => p.name.toLowerCase()).join(' ni '))}.` : 'Elige la talla de cada prenda.'}</p>
    ${items.map(p => `<div class="conjunto__fila"><span>${img(pic(p.fotos[0]), '')}</span><div><b>${esc(p.name)} · ${money(p.price)}</b><div class="tallas" role="group" aria-label="Talla de ${esc(p.name)}">${p.sizes.map(z => { const a = avail(p, z.t); return `<button class="talla" data-action="set-size" data-id="${esc(p.id)}" data-size="${esc(z.t)}" aria-pressed="false" ${a ? '' : `disabled aria-label="${esc(z.t)}, no hay"`}>${esc(z.t)}</button>`; }).join('')}</div></div></div>`).join('')}
    <button class="boton boton--tinta boton--bloque" data-action="set-add" data-set="${esc(setId)}" ${sinStock.length ? 'disabled' : ''}>Agregar el conjunto · ${money(items.reduce((a, p) => a + p.price, 0))}</button>
  </div>`, `Conjunto ${s.name}`);
}

/* ==========================================================================
   Pedido: se registra en la tienda y se manda por WhatsApp
   ========================================================================== */
let placing = false, checkoutAbierto = 0;
function openCheckout() {
  const items = okItems();
  if (!items.length) { toast('No hay prendas disponibles en tu bolsa'); return; }
  const c = store.get('customer', {});
  const field = (id, name, label, attrs, value) => `<div class="campo"><label for="${id}">${label}</label><input class="input" id="${id}" name="${name}" value="${esc(value)}" aria-describedby="err-${name}" ${attrs}><small class="err" id="err-${name}" data-err="${name}"></small></div>`;
  openModal('checkout', `<div class="co">
    <form class="co__form" id="coForm" novalidate>
      <h2 class="titulo-m">Tu pedido</h2>
      <fieldset><legend>Tus datos</legend><div class="campos">
        ${field('f-name', 'name', 'Nombre', 'autocomplete="name" autocapitalize="words" maxlength="80" required', c.name)}
        <div class="campo"><label for="f-phone">Celular</label><div class="telefono"><span>+591</span><input class="input" id="f-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="12" placeholder="7XXXXXXX" value="${esc(c.phone)}" aria-describedby="err-phone" required></div><small class="err" id="err-phone" data-err="phone"></small></div>
      </div></fieldset>
      <fieldset><legend>Entrega</legend>
        <div class="opciones">
          <label class="opcion"><input type="radio" name="method" value="delivery" ${c.method !== 'nacional' ? 'checked' : ''}>${ic('truck')}<span><b>Delivery en Santa Cruz</b><small>El costo depende de tu zona</small></span></label>
          <label class="opcion"><input type="radio" name="method" value="nacional" ${c.method === 'nacional' ? 'checked' : ''}>${ic('pin')}<span><b>Envío a otro departamento</b><small>Por encomienda, costo a coordinar</small></span></label>
        </div>
        <div class="campos" data-when="delivery">${field('f-zone', 'zone', 'Barrio o zona', 'maxlength="80" placeholder="Ej. Equipetrol"', c.zone)}</div>
        <div class="campos" data-when="nacional">${field('f-city', 'city', 'Ciudad', 'maxlength="60" placeholder="Ej. La Paz"', c.city)}</div>
      </fieldset>
      <fieldset><legend>Pago</legend><div class="opciones">
        <label class="opcion"><input type="radio" name="pay" value="qr" checked>${ic('qr')}<span><b>QR o transferencia</b><small>Te pasamos el QR por WhatsApp</small></span></label>
        <label class="opcion"><input type="radio" name="pay" value="efectivo">${ic('cash')}<span><b>Efectivo</b><small id="cashHint">Al recibir el pedido</small></span></label>
      </div></fieldset>
      <div class="campo"><label for="f-note">Nota (opcional)</label><textarea class="input" id="f-note" name="note" maxlength="300" placeholder="Horario, referencias o dudas"></textarea></div>
      <div class="hp" aria-hidden="true"><label for="f-web">Deja este campo vacío</label><input id="f-web" name="web" tabindex="-1" autocomplete="off"></div>
      <p class="form-err" id="coErr" role="alert" hidden></p>
      <button class="boton boton--tinta boton--bloque" type="submit" id="coSubmit">Enviar pedido · ${money(total())}</button>
    </form>
    <aside class="co__resumen" aria-label="Resumen">
      <h3>${prendas(items.length)}</h3>
      <ul class="conjunto">${items.map(i => { const p = byId[i.id]; return `<li class="resumen-item"><span>${img(pic(p.fotos[0]), '')}</span><span>${esc(p.name)}<small>Talla ${esc(i.size)}</small></span><span>${money(p.price)}</span></li>`; }).join('')}</ul>
      <div class="totales"><span>Total</span><span>${money(total())}</span></div>
      <p class="apagado">Tus tallas quedan apartadas mientras la tienda confirma. El envío se coordina por WhatsApp.</p>
    </aside>
  </div>`, 'Tu pedido');
  placing = false;
  checkoutAbierto = Date.now();
  const form = $('#coForm');
  if (!form) return;
  form.addEventListener('change', e => { if (e.target.name === 'method') syncCheckout(); });
  form.addEventListener('input', e => { const f = e.target.closest('.campo'); if (f?.classList.contains('invalido')) { f.classList.remove('invalido'); $('.err', f).textContent = ''; e.target.removeAttribute('aria-invalid'); } });
  form.addEventListener('submit', e => { e.preventDefault(); placeOrder(); });
  syncCheckout();
}
const method = () => $('#coForm input[name="method"]:checked')?.value || 'delivery';
function syncCheckout() {
  const m = method();
  $$('#coForm [data-when]').forEach(el => { el.hidden = el.dataset.when !== m; });
  const cash = $('#coForm input[value="efectivo"]');
  cash.disabled = m === 'nacional';
  $('#cashHint').textContent = m === 'nacional' ? 'No disponible para envíos por encomienda' : 'Al recibir el pedido';
  if (cash.disabled && cash.checked) $('#coForm input[value="qr"]').checked = true;
}
function formError(msg) {
  const e = $('#coErr');
  if (!e) return;
  e.textContent = msg; e.hidden = !msg;
  if (msg) e.scrollIntoView({ block: 'center', behavior: smooth() });
}
async function placeOrder() {
  if (placing) return;
  const fd = Object.fromEntries(new FormData($('#coForm')));
  formError('');
  // Bots: el campo trampa está oculto para personas, y nadie llena el formulario en un segundo
  if (fd.web) { formError('No pudimos registrar tu pedido. Intenta otra vez.'); return; }
  if (Date.now() - checkoutAbierto < 1500) { formError('Revisa tus datos y vuelve a tocar "Enviar pedido".'); checkoutAbierto = 0; return; }
  if (!DEMO && Date.now() - store.get('ultimoPedido', 0) < 60000) { formError('Acabas de enviar un pedido. Espera un minuto para mandar otro.'); return; }
  const m = fd.method === 'nacional' ? 'nacional' : 'delivery';
  const errs = {};
  const nameIn = limpio(fd.name, 80), zoneIn = limpio(fd.zone, 80), cityIn = limpio(fd.city, 60);
  const phone = String(fd.phone || '').replace(/\D/g, '').replace(/^591(?=\d{8}$)/, '');
  if (nameIn.length < 2) errs.name = 'Escribe tu nombre.';
  else if (!NOMBRE_OK.test(nameIn)) errs.name = 'Usa solo letras, espacios, puntos o guiones.';
  if (!/^[67]\d{7}$/.test(phone)) errs.phone = 'Ingresa un celular de 8 dígitos que empiece con 6 o 7.';
  if (m === 'delivery' && !zoneIn) errs.zone = 'Indica tu barrio o zona para el delivery.';
  else if (m === 'delivery' && !LUGAR_OK.test(zoneIn)) errs.zone = 'Escribe solo el nombre del barrio o zona.';
  if (m === 'nacional' && !cityIn) errs.city = 'Indica a qué ciudad enviamos.';
  else if (m === 'nacional' && !LUGAR_OK.test(cityIn)) errs.city = 'Escribe solo el nombre de la ciudad.';
  $$('#coForm .campo').forEach(f => f.classList.remove('invalido'));
  $$('#coForm .err').forEach(e => { e.textContent = ''; });
  $$('#coForm [aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  const keys = Object.keys(errs);
  if (keys.length) {
    keys.forEach(k => { const e = $(`#coForm [data-err="${k}"]`); e.textContent = errs[k]; e.closest('.campo').classList.add('invalido'); $(`#coForm [name="${k}"]`).setAttribute('aria-invalid', 'true'); });
    const first = $(`#coForm [name="${keys[0]}"]`); first.focus(); first.scrollIntoView({ block: 'center', behavior: smooth() });
    return;
  }
  placing = true;
  const btn = $('#coSubmit');
  btn.disabled = true; btn.textContent = 'Enviando…';
  const name = nameIn, zone = zoneIn, city = cityIn, note = limpio(fd.note, 300);
  const pay = fd.pay === 'efectivo' && m !== 'nacional' ? 'efectivo' : 'qr';
  store.set('customer', { name, phone, method: m, zone, city });
  let code = '', items = [], sum = 0;
  try {
    // Antes de registrar, se revisa el stock con lo último
    const fresh = await fetchCatalog();
    if (fresh) applyCatalog(fresh);
    const lost = bag.filter(i => !bagOk(i));
    items = okItems().map(i => ({ id: i.id, talla: i.size, nombre: byId[i.id].name, precio: byId[i.id].price }));
    if (lost.length || !items.length) {
      placing = false; btn.disabled = false; btn.textContent = `Enviar pedido · ${money(total())}`;
      formError(items.length ? `Se acaba de vender: ${lost.map(i => (ALL[i.id]?.name || 'una prenda') + ' talla ' + i.size).join(', ')}. Revisa tu bolsa antes de enviar.` : 'Lo que tenías en la bolsa se acaba de vender.');
      return;
    }
    sum = items.reduce((a, it) => a + it.precio, 0);
    if (DEMO) {
      // Datos de ejemplo: no se registra nada, solo se arma el mensaje.
      // En modo catálogo se usa un código corto, como en la tienda real.
      code = REAL ? Date.now().toString(36).slice(-5).toUpperCase() : 'PRUEBA';
    } else {
      const user = await sesion();
      const { db, fs } = await fb();
      const llave = await fs.getDoc(fs.doc(db, 'tienda', 'llave')).catch(() => null);
      const ref = fs.doc(fs.collection(db, 'pedidos'));
      const pedido = { estado: 'pendiente', creado: Date.now(), origen: 'web', total: sum, items, entrega: m, pago: pay };
      if (m === 'delivery') pedido.zona = zone; else pedido.ciudad = city;
      // Todo en un solo envío: el pedido, la hora para el límite y el contacto cifrado
      const batch = fs.writeBatch(db);
      batch.set(ref, pedido);
      batch.set(fs.doc(db, 'limites', user.uid), { ultimo: fs.serverTimestamp() });
      if (llave?.exists() && window.crypto?.subtle) {
        batch.set(fs.doc(db, 'clientes', ref.id), { ...(await cifrar({ nombre: name, telefono: phone, nota: note }, llave.data().publica)), creado: Date.now() });
      }
      await batch.commit();
      store.set('ultimoPedido', Date.now());
      code = ref.id.slice(-5).toUpperCase();
      items.forEach(it => { const k = it.id + '|' + it.talla; RES[k] = (RES[k] || 0) + 1; });
    }
  } catch (e) {
    console.error('Pedido:', e);
    placing = false; btn.disabled = false; btn.textContent = `Enviar pedido · ${money(total())}`;
    formError(e?.code === 'permission-denied'
      ? 'No pudimos registrar tu pedido. Si acabas de enviar otro, espera un minuto; si no, recarga la página por si cambió algún precio.'
      : 'No pudimos registrar tu pedido. Revisa tu conexión e intenta otra vez.');
    return;
  }
  const where = m === 'delivery' ? `Delivery en Santa Cruz, ${zone}` : `Envío a ${city}`;
  const msg = [
    `Hola ${unaLinea(CONFIG.brand)}, quiero hacer este pedido (#${code}):`, '',
    ...items.map(it => `• ${unaLinea(it.nombre)}, talla ${unaLinea(it.talla)}: ${money(it.precio)}`), '',
    `Total: ${money(sum)}`, `Nombre: ${name}`, `Celular: +591 ${phone}`,
    `Entrega: ${where}`, `Pago: ${pay === 'efectivo' ? 'Efectivo' : 'QR o transferencia'}`,
    ...(note ? [`Nota: ${note}`] : []),
  ].join('\n');
  if (!DEMO) { bag = bag.filter(i => !items.some(it => it.id === i.id && it.talla === i.size)); saveBag(); }
  refresh();
  modal.dataset.kind = 'success';
  modal.setAttribute('aria-label', REAL ? 'Pedido listo' : 'Pedido registrado');
  const titulo = REAL ? `Pedido #${code} listo` : `Pedido #${code} ${DEMO ? 'de prueba' : 'registrado'}`;
  const texto = DEMO
    ? (REAL ? 'Envíalo por WhatsApp para confirmarlo. Ahí coordinamos el pago y la entrega.' : 'Con datos de ejemplo no se registra nada; el mensaje sí se arma igual.')
    : 'Tus tallas quedan apartadas. Envíalo por WhatsApp para confirmarlo; ahí coordinamos el pago y la entrega.';
  $('#modalBody').innerHTML = `<div class="listo">
    <h2 class="titulo-m">${titulo}</h2>
    <p>${texto}</p>
    <a class="boton boton--tinta" href="${waLink(msg)}" target="_blank" rel="noopener">Enviar por WhatsApp<span aria-hidden="true">→</span></a>
    <p class="apagado">${prendas(items.length)} · ${money(sum)}</p>
  </div>`;
  $('.modal__panel', modal).scrollTop = 0;
  $('.listo a.boton', modal)?.focus({ preventScroll: true });
  placing = false;
}

function openPrivacy() {
  openModal('info', `<div class="info">
    <h2 class="titulo-m">Privacidad</h2>
    <p>Tu nombre, celular y nota se guardan cifrados junto a tu pedido: solo la tienda puede leerlos, con su clave. Del pedido también se guardan las prendas, la zona y la forma de pago, para apartar tus tallas.</p>
    <p>Esta página también recuerda tus datos y tu bolsa en este dispositivo, para completar el formulario la próxima vez.</p>
    <button class="boton boton--linea" data-action="forget">Borrar mis datos de este dispositivo</button>
  </div>`, 'Privacidad');
}

/* ==========================================================================
   Capas
   ========================================================================== */
const modal = $('#modal'), bagDrawer = $('#bagDrawer'), menuDrawer = $('#menuDrawer');
const LAYERS = [modal, bagDrawer, menuDrawer, visor].filter(Boolean);
const BACKDROP = [$('#cab'), $('#main'), $('#indice'), $('#pausaFija')].filter(Boolean);
const lastFocus = new Map();
function syncLock() {
  const layer = LAYERS.some(l => l.classList.contains('open'));
  const pvOpen = !!pvEl?.classList.contains('open');
  document.documentElement.classList.toggle('bloqueado', layer || pvOpen);
  BACKDROP.forEach(el => { el.inert = layer || pvOpen; });
  if (pvEl) pvEl.inert = layer;
}
function openLayer(el) {
  if (!el || (!el.hidden && el.classList.contains('open'))) return;
  lastFocus.set(el, document.activeElement);
  el.hidden = false; void el.offsetWidth; el.classList.add('open');
  syncLock();
  setTimeout(() => $('[data-action="close"]', el)?.focus({ preventScroll: true }), 60);
}
function closeLayer(el) {
  if (!el || el.hidden) return;
  el.classList.remove('open');
  setTimeout(() => { if (!el.classList.contains('open')) el.hidden = true; }, 220);
  syncLock();
  const f = lastFocus.get(el); if (f && document.contains(f) && !f.closest('[inert]')) f.focus({ preventScroll: true });
}
const closeAll = except => LAYERS.forEach(l => { if (l !== except) closeLayer(l); });
function openModal(kind, html, label) {
  if (!modal) return;
  closeAll(modal);
  modal.dataset.kind = kind;
  modal.setAttribute('aria-label', label);
  $('#modalBody').innerHTML = html;
  const panel = $('.modal__panel', modal);
  if (panel) panel.scrollTop = 0;
  openLayer(modal);
}

function goTo(id) {
  const ficha = !!pvEl?.classList.contains('open');
  closeAll();
  if (ficha) closeProduct();
  setTimeout(() => {
    if (id === 'inicio') { scrollTo({ top: 0, behavior: smooth() }); return; }
    const el = document.getElementById(id);
    if (el) scrollTo({ top: el.getBoundingClientRect().top + scrollY - ($('#cab')?.offsetHeight || 0) + 1, behavior: smooth() });
  }, ficha ? 80 : 0);
}

/* Avisos */
const liveToasts = new Set();
function toast(msg, opts = {}) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `${opts.thumb?.fotos?.[0] ? `<span class="toast__foto">${img(pic(opts.thumb.fotos[0]), '', '', false)}</span>` : ''}<span class="toast__msg">${esc(msg)}</span>${opts.action ? `<button>${esc(opts.action.label)}</button>` : ''}`;
  const box = $('#toasts');
  if (!box) return;
  while (box.children.length > 1) box.firstChild.remove();
  box.appendChild(t);
  let remaining = opts.action ? 4200 : 2600, started = 0, timer = null, gone = false;
  const dismiss = () => { if (gone) return; gone = true; clearTimeout(timer); liveToasts.delete(t); t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  t.run = () => { if (gone || timer) return; started = Date.now(); timer = setTimeout(dismiss, remaining); };
  t.pause = () => { if (!timer) return; clearTimeout(timer); timer = null; remaining = Math.max(800, remaining - (Date.now() - started)); };
  if (opts.action) $('button', t).addEventListener('click', () => { opts.action.run(); dismiss(); });
  ['mouseenter', 'focusin'].forEach(ev => t.addEventListener(ev, t.pause));
  ['mouseleave', 'focusout'].forEach(ev => t.addEventListener(ev, t.run));
  liveToasts.add(t);
  if (!document.hidden) t.run();
}

/* Bloques que aparecen una vez al entrar en pantalla */
let io = null;
function observarApariciones() {
  const pendientes = $$('[data-aparece]:not(.in)');
  if (quieto() || !('IntersectionObserver' in window)) { pendientes.forEach(el => el.classList.add('in')); return; }
  io ||= new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  pendientes.forEach(el => io.observe(el));
}

/* ==========================================================================
   Eventos
   ========================================================================== */
/* Después de repintar los chips, el foco vuelve al chip activo de su grupo */
function enfocarChip(grupo, valor) {
  const g = $(grupo);
  if (!g) return;
  const chips = $$('.chip', g);
  (chips.find(b => b.dataset.val === valor) || chips[0])?.focus({ preventScroll: true });
}

const ACTIONS = {
  menu: () => openLayer(menuDrawer),
  bag: () => openBag(),
  close: el => closeLayer(el.closest('.layer')),
  open: el => openProduct(el.dataset.id),
  'pv-close': () => closeProduct(),
  cat: el => {
    cat = el.dataset.val;
    if (talla && !tallasConStock().includes(talla)) talla = '';
    syncCatUrl();
    renderShop(); observarApariciones(); enfocarChip('#chips', cat);
  },
  talla: el => { talla = el.dataset.val === talla ? '' : el.dataset.val; renderShop(); observarApariciones(); enfocarChip('#tallas', talla); },
  limpiar: () => {
    cat = ''; talla = ''; busca = '';
    syncCatUrl();
    const b = $('#buscar');
    if (b) { b.value = ''; b.focus({ preventScroll: true }); }
    renderShop(); observarApariciones();
  },
  retry: () => { showState('loading'); boot(); },
  size: el => { pv.size = el.dataset.size; updatePv(); },
  add: () => { if (!pv.size) { toast('Primero elige tu talla.'); $('#pvBody .talla:not([disabled])')?.focus(); return; } if (addToBag(pv.id, pv.size)) updatePv(); },
  set: el => openSet(el.dataset.set),
  'set-size': el => { setPick[el.dataset.id] = el.dataset.size; $$(`#modalBody .talla[data-id="${el.dataset.id}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === el))); },
  'set-add': el => {
    const items = PRODUCTS.filter(p => p.set === el.dataset.set);
    const missing = items.find(p => !setPick[p.id]);
    if (missing) { toast(`Elige la talla de ${missing.name.toLowerCase()}.`); return; }
    items.forEach(p => addToBag(p.id, setPick[p.id], true));
    closeLayer(modal);
    toast('Conjunto agregado a tu bolsa', { thumb: items[0], action: { label: 'Ver bolsa', run: openBag } });
  },
  'bag-remove': el => { bag.splice(Number(el.dataset.i), 1); saveBag(); updatePv(); $('#bagDrawer [data-action="close"]')?.focus({ preventScroll: true }); },
  checkout: () => openCheckout(),
  privacy: () => openPrivacy(),
  forget: el => {
    if (el.dataset.confirm !== '1') { el.dataset.confirm = '1'; el.textContent = 'Toca otra vez para borrar todo'; return; }
    ['bag2', 'customer'].forEach(k => { try { localStorage.removeItem('byone:' + k); } catch { /* sin almacenamiento */ } });
    bag = []; renderCount(); closeLayer(modal); toast('Borramos tus datos guardados en este dispositivo');
  },
  visor: el => { closeAll(visor); visorMostrar(Number(el.dataset.i)); openLayer(visor); },
  'visor-mover': el => visorMostrar(visorI + Number(el.dataset.d)),
};

document.addEventListener('click', e => {
  const ir = e.target.closest('[data-ir]');
  if (ir) { e.preventDefault(); goTo(ir.dataset.ir); return; }
  const el = e.target.closest('[data-action]');
  if (!el || !ACTIONS[el.dataset.action]) return;
  if (el.tagName === 'A') e.preventDefault();
  ACTIONS[el.dataset.action](el, e);
});
LAYERS.forEach(l => l.addEventListener('click', e => { if (e.target === l) closeLayer(l); }));
pvEl?.addEventListener('click', e => { if (e.target === pvEl) closeProduct(); });
$('#buscar')?.addEventListener('input', e => { busca = e.target.value; renderShop(); observarApariciones(); });
document.addEventListener('keydown', e => {
  if (visor && !visor.hidden && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { visorMostrar(visorI + (e.key === 'ArrowRight' ? 1 : -1)); return; }
  if (e.key !== 'Escape') return;
  const top = LAYERS.find(l => l.classList.contains('open'));
  if (top) closeLayer(top); else if (pvEl?.classList.contains('open')) closeProduct();
});
window.addEventListener('popstate', route);
/* Otra pestaña cambió la bolsa: las dos páginas comparten la clave byone:bag2 */
window.addEventListener('storage', e => {
  if (e.key !== 'byone:bag2') return;
  try { bag = JSON.parse(e.newValue || '[]').filter(i => i && i.id && i.size); } catch { return; }
  renderCount();
  if (bagDrawer && !bagDrawer.hidden) renderBag();
  if (pv) updatePv();
});
let dotRaf = 0;
document.addEventListener('scroll', e => {
  if (e.target.id !== 'pvPhotos') return;
  cancelAnimationFrame(dotRaf);
  dotRaf = requestAnimationFrame(() => { const t = e.target, i = Math.round(t.scrollLeft / t.clientWidth); $$('.ficha__puntos i').forEach((d, k) => d.classList.toggle('on', k === i)); });
}, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  liveToasts.forEach(t => (document.hidden ? t.pause() : t.run()));
  // Al volver a la pestaña después de un rato, se trae lo último del panel
  if (!document.hidden && ready && !DEMO && Date.now() - (store.get('cat', {}).at || 0) > 5 * 60000) fetchCatalog().then(d => d && applyCatalog(d)).catch(() => {});
});

/* Inicio */
const anio = $('#year');
if (anio) anio.textContent = new Date().getFullYear();
$$('[data-icon]').forEach(el => { el.outerHTML = ic(el.dataset.icon); });
renderLinks();
renderCount();
boot();
