// 아이오닉6 차계부 오프라인 캐시. index.html을 저장해 두고 바로 보여준 뒤, 온라인이면 뒤에서 새 버전을 받아 다음 실행 때 반영한다.
const CACHE = 'ioniq6-ledger-v1';
const PAGE = new URL('./', self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.add(PAGE)).then(() => self.skipWaiting()));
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
    const hit = await c.match(PAGE);
    const net = fetch(req).then(res => { if (res.ok && res.type === 'basic') c.put(PAGE, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('오프라인입니다. 인터넷에 연결한 뒤 다시 열어 주세요.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }));
});
