// 중국어 말동무 오프라인 캐시. 온라인이면 새 버전을 먼저 받고(3초 안에 못 받으면 저장본), 오프라인이면 저장본을 보여 준다.
// 파일을 추가하면 FILES 에 넣고 CACHE 숫자를 올린다.
const CACHE = 'zh-talk-v5';
const FILES = ['./', 'core.js', 'lessons.js', 'vendor/pinyin-pro.js', 'icon.png', 'me.jpg'].map(f => new URL(f, self.registration.scope).href);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('zh-talk-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url = req.url.split(/[?#]/)[0];
  if (req.mode === 'navigate' || url === FILES[0] + 'index.html') url = FILES[0];
  if (!FILES.includes(url)) return; // AI 요청은 건드리지 않는다
  e.respondWith(caches.open(CACHE).then(async c => {
    const net = fetch(url, { cache: 'no-cache' }).then(res => { if (res.ok) c.put(url, res.clone()); return res.ok ? res : null; }).catch(() => null);
    const hit = await c.match(url);
    if (!hit) return (await net) || new Response('오프라인입니다. 인터넷에 연결한 뒤 다시 열어 주세요.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    const res = await Promise.race([net, new Promise(r => setTimeout(() => r(null), 3000))]);
    if (res) return res;
    e.waitUntil(net);
    return hit;
  }));
});
