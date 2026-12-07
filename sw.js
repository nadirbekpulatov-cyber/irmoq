// Офлайн: после первого открытия с интернетом страница работает без сети целиком, со звуком.
// VERSION пишет build/build.py (хеш всех файлов) — руками не править. Новая версия скачивается один раз, старая удаляется.
const VERSION = 'e9d61375e6';
const CACHE = 'irmoq-' + VERSION;
const abs = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const list = await (await fetch(abs('precache.json'), { cache: 'reload' })).json();
    const c = await caches.open(CACHE);
    // 01.12: по 6 файлов сразу — по одному 149 файлов шли > 40 с, всё это время человек видел старую версию
    const queue = [...list.files];
    const worker = async () => {
      for (let f; (f = queue.shift()) !== undefined;) {
        if (await c.match(abs(f))) continue;        // продолжить прерванную установку
        const r = await fetch(new Request(abs(f), { cache: 'reload' }));
        if (!r.ok) throw new Error(f + ': ' + r.status);
        await c.put(abs(f), r);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    let upgraded = false;
    for (const k of await caches.keys()) if ((k.startsWith('irmoq-') || k.startsWith('mirc-karta-')) && k !== CACHE) { await caches.delete(k); upgraded = true; }
    await self.clients.claim();
    // 01.12: открытая вкладка ещё показывает старую версию из кэша (v2 — 3D и тихие заглушки голоса).
    // Новая версия скачана — перезагружаем вкладки один раз, чтобы человек сразу видел и слышал её.
    if (upgraded) for (const w of await self.clients.matchAll({ type: 'window' })) w.navigate(w.url).catch(() => {});
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // видео жестового языка и страница загрузки идут мимо кэша: ролик большой, браузер берёт его кусками (Range) прямо с сервера
  if (url.pathname.includes('/api/') || url.pathname.endsWith('/yuklash.html') || url.pathname.endsWith('/yuklash')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    const range = req.headers.get('range');
    if (hit && range) {                               // <audio> просит кусок файла: отдаём 206 из кэша
      const buf = await hit.arrayBuffer(), m = /bytes=(\d*)-(\d*)/.exec(range) || [];
      const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], buf.byteLength - 1) : buf.byteLength - 1;
      return new Response(buf.slice(a, b + 1), { status: 206, headers: { 'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Range': 'bytes ' + a + '-' + b + '/' + buf.byteLength, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
    }
    if (hit) return hit;
    // v7: голос ведения не в общем наборе — кладём в кэш, когда страница его докачала (свой язык и голос)
    // v9: 3D-макет (map3d.js, m3d.js, three.js) — так же: докачивается фоном, в офлайн-набор не входит
    if (!range && (req.url.includes('/nav/') || /\/(map3d|m3d|maq|three\.module\.min)\.js$/.test(url.pathname))) {
      const r = await fetch(req); if (r.ok) await c.put(req.url, r.clone()); return r;
    }
    try { return await fetch(req); }
    catch (err) {
      if (req.mode === 'navigate') return (await c.match(abs('./'))) || (await c.match(abs('index.html')));
      throw err;
    }
  })());
});
