// 아이오닉6 차계부 오프라인 캐시. 온라인이면 새 버전을 먼저 받고(3초 안에 못 받으면 저장본), 오프라인이면 저장본을 보여 준다.
const CACHE = 'ioniq6-ledger-v2';
const PAGE = new URL('./', self.registration.scope).href;
const WAIT = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'reload' }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ioniq6-ledger-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isPage = req.mode === 'navigate' || url.href === PAGE || url.href === PAGE + 'index.html';
  if (!isPage) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    // 브라우저 HTTP 캐시를 건너뛰고(no-cache) 서버에 새 버전을 확인한다
    const net = fetch(PAGE, { cache: 'no-cache' }).then(res => { if (res.ok && res.type === 'basic') c.put(PAGE, res.clone()); return res.ok ? res : null; }).catch(() => null);
    const hit = await c.match(PAGE);
    if (!hit) return (await net) || new Response('오프라인입니다. 인터넷에 연결한 뒤 다시 열어 주세요.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    const res = await Promise.race([net, new Promise(r => setTimeout(() => r(null), WAIT))]);
    if (res) return res;
    e.waitUntil(net);
    return hit;
  }));
});
