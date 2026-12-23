// Service worker da PWA: abre o "Pedir ajuda" mesmo sem internet.
// NUNCA guarda em cache: rotas /api (exceto /api/publico), áreas logadas e respostas com dado pessoal.
const VERSAO = 'sos-v2'; // v2: dados públicos guardados sem ?v= (não acumulam)
const CACHE_PAGINAS = `${VERSAO}-paginas`;
const CACHE_ESTATICO = `${VERSAO}-estatico`;
const CACHE_MAPA = `${VERSAO}-mapa`;
const CACHE_PUBLICO = `${VERSAO}-publico`;
const PRE = ['/', '/pedir', '/meu-pedido', '/abrigos', '/privacidade', '/manifest.webmanifest', '/icones/icone-192.png'];
const PRIVADAS = ['/ajudar', '/moderacao', '/perfil', '/entrar', '/auth'];
const MAX_TILES = 400;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_PAGINAS).then((c) => c.addAll(PRE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSAO)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function limitar(nome, max) {
  const c = await caches.open(nome);
  const ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}

async function redePrimeiro(req, nomeCache, reserva) {
  try {
    const r = await fetch(req);
    if (r.ok && r.type === 'basic') (await caches.open(nomeCache)).put(req, r.clone());
    return r;
  } catch {
    return (await caches.match(req)) || (reserva && (await caches.match(reserva))) || Response.error();
  }
}

// Dados públicos: sempre da rede; guarda UMA cópia por rota (sem o ?v=) só para abrir sem internet.
async function publicoRedePrimeiro(req, url) {
  const chave = url.origin + url.pathname;
  try {
    const r = await fetch(req);
    if (r.ok && r.type === 'basic') (await caches.open(CACHE_PUBLICO)).put(chave, r.clone());
    return r;
  } catch {
    return (await caches.match(chave)) || Response.error();
  }
}

async function cachePrimeiro(req, nomeCache) {
  const c = await caches.match(req);
  if (c) return c;
  const r = await fetch(req);
  if (r.ok) (await caches.open(nomeCache)).put(req, r.clone());
  return r;
}

async function velhoEnquantoAtualiza(req) {
  const c = await caches.open(CACHE_MAPA);
  const guardado = await c.match(req);
  const novo = fetch(req)
    .then((r) => {
      if (r.ok) c.put(req, r.clone()).then(() => limitar(CACHE_MAPA, MAX_TILES));
      return r;
    })
    .catch(() => guardado);
  return guardado || novo;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/publico/')) return e.respondWith(publicoRedePrimeiro(req, url));
    if (url.pathname.startsWith('/api/')) return; // nunca em cache
    if (PRIVADAS.some((p) => url.pathname.startsWith(p))) return;
    if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icones/') || url.pathname.startsWith('/vendor/')) {
      return e.respondWith(cachePrimeiro(req, CACHE_ESTATICO));
    }
    if (req.mode === 'navigate') return e.respondWith(redePrimeiro(req, CACHE_PAGINAS, '/pedir'));
    return;
  }

  if (url.hostname === 'tiles.openfreemap.org') return e.respondWith(velhoEnquantoAtualiza(req));
});
