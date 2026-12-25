// 서비스 워커. 앱 파일을 한 묶음으로 저장해 오프라인에서도 열리게 한다.
//
// 아래 VERSION과 FILES는 `python3 tools/update_sw.py`가 채운다. 손으로 고치지 말 것.
// 앱 파일이 바뀌면 VERSION이 바뀌고, 브라우저는 새 묶음을 통째로 받은 뒤 옛 묶음을 지운다.
/* generated:start */
const VERSION = 'c7cea688a5fe';
const FILES = [
  "index.html",
  "manifest.webmanifest",
  "bottles/index.json",
  "data/details.json",
  "data/whiskies.json",
  "css/base.css",
  "css/components.css",
  "css/dict.css",
  "css/record.css",
  "css/screens.css",
  "css/tokens.css",
  "js/app.js",
  "js/backup.js",
  "js/components/bars.js",
  "js/components/bottle.js",
  "js/components/celebrate.js",
  "js/components/color-picker.js",
  "js/components/dict-list.js",
  "js/components/dict-picker.js",
  "js/components/dict-row.js",
  "js/components/facts.js",
  "js/components/field-error.js",
  "js/components/glass.js",
  "js/components/guide.js",
  "js/components/intensity.js",
  "js/components/preference.js",
  "js/components/price.js",
  "js/components/tag-adder.js",
  "js/components/tag-list.js",
  "js/components/tag-picker.js",
  "js/components/whisky-fields.js",
  "js/components/whisky-name.js",
  "js/db.js",
  "js/dict.js",
  "js/dom.js",
  "js/format.js",
  "js/progress.js",
  "js/router.js",
  "js/screens/backup.js",
  "js/screens/dict-group.js",
  "js/screens/dict-info.js",
  "js/screens/dict.js",
  "js/screens/home.js",
  "js/screens/more.js",
  "js/screens/record.js",
  "js/screens/simple.js",
  "js/screens/tags.js",
  "js/screens/tasting.js",
  "js/screens/whisky.js",
  "js/screens/wish.js",
  "js/store.js",
  "js/tags.js",
  "js/toast.js",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png"
];
/* generated:end */

// 이름 앞부분: 같은 github.io 도메인의 다른 프로젝트 캐시를 건드리지 않기 위한 구분.
const APP_PREFIX = 'whisky-note-app-';
const APP_CACHE = APP_PREFIX + VERSION;
const FONT_CACHE = 'whisky-note-fonts-1';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const SCOPE = new URL(self.registration.scope);

self.addEventListener('install', (event) => {
  // cache: 'reload' → 브라우저 HTTP 캐시에 남은 옛 파일이 섞이지 않게 서버에서 새로 받는다.
  event.waitUntil(caches.open(APP_CACHE).then((cache) =>
    cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(APP_PREFIX) && key !== APP_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(FONT_CACHE, request));
    return;
  }
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;

  const path = url.pathname.slice(SCOPE.pathname.length);
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(cacheFirst(APP_CACHE, 'index.html'));
  } else if (FILES.includes(path) || path.startsWith('bottles/')) {
    event.respondWith(cacheFirst(APP_CACHE, request)); // 병 이미지는 처음 볼 때 저장된다
  }
});

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone()).catch(() => {}); // 공간 부족이어도 응답은 준다
  return response;
}
