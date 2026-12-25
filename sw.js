// 서비스 워커. 앱 파일을 한 묶음으로 저장해 오프라인에서도 열리게 한다.
//
// 아래 VERSION과 FILES는 `python3 tools/update_sw.py`가 채운다. 손으로 고치지 말 것.
// FILES는 { 파일: 내용의 SHA-256 앞부분 }.
// 앱 파일이 바뀌면 VERSION이 바뀌고, 브라우저는 새 묶음을 통째로 받은 뒤 옛 묶음을 지운다.
/* generated:start */
const VERSION = '2e4d92ea4f21';
const FILES = {
  "index.html": "e69ce10714e1a809",
  "manifest.webmanifest": "f7480668200c31a4",
  "bottles/index.json": "1448e729b83200dc",
  "data/bottle-credits.json": "840f0d74b823139d",
  "data/details.json": "f1c91e955b5f0e81",
  "data/whiskies.json": "a050c30ab1b4cf01",
  "css/base.css": "b29044fc196a0401",
  "css/compare.css": "e7e3215722cffbc6",
  "css/components.css": "5b409ac315aefe71",
  "css/dict.css": "77e702403e3d9dbf",
  "css/photo.css": "b79496add870abe6",
  "css/record.css": "e57c25cf53db049f",
  "css/screens.css": "e6eb3d4cd329f3c6",
  "css/taste.css": "3b3e0ee0de3cfa43",
  "css/tokens.css": "0f8f7806600967d0",
  "js/app.js": "b4067be7e738636b",
  "js/backup.js": "84d48485bb6b5cb4",
  "js/compare.js": "1a2ed0a83dcbfa20",
  "js/components/bars.js": "26f2778f093b304c",
  "js/components/bottle.js": "0b5cc2cc94a45d27",
  "js/components/celebrate.js": "3b9908cfb6e81ec6",
  "js/components/color-picker.js": "e2c73eddda24def2",
  "js/components/dict-list.js": "008064279be29b79",
  "js/components/dict-picker.js": "ec19290d39fe2888",
  "js/components/dict-row.js": "77ca11b6afb385fd",
  "js/components/facts.js": "96ee093159ca66a1",
  "js/components/field-error.js": "d662b8a1608ee5ab",
  "js/components/glass.js": "a22255f24da2c132",
  "js/components/guide.js": "ca61df31d965ea51",
  "js/components/intensity.js": "7879bfb5687bc368",
  "js/components/photo-field.js": "c682cf9b49dd6832",
  "js/components/photo-img.js": "c84389bf4a000ca6",
  "js/components/photo-viewer.js": "e5b427da208429b6",
  "js/components/place-field.js": "c7ec419376a266e8",
  "js/components/preference-flow.js": "c663bc0efabf1f86",
  "js/components/preference.js": "f7735e27144466c6",
  "js/components/price.js": "3de1aebf790f85a5",
  "js/components/tag-adder.js": "bbd83f70344f4249",
  "js/components/tag-list.js": "c8f2264af1e486f6",
  "js/components/tag-picker.js": "85e013423d6901c2",
  "js/components/taste-shelf.js": "39df5c8cdc75fb45",
  "js/components/time-field.js": "4158706f4b8da8ba",
  "js/components/track.js": "e4ae44f4ed5c24e6",
  "js/components/whisky-fields.js": "49d6fe7a7897f79f",
  "js/components/whisky-name.js": "40712f0e2258ca2d",
  "js/components/wish.js": "14d856eaf6dfe1b5",
  "js/db.js": "3ddda1ac91838a12",
  "js/dict.js": "e0acb0f703e2efe5",
  "js/dom.js": "e59323e21153c120",
  "js/flavor-words.js": "eb824dcc8cab18a2",
  "js/format.js": "a0cf7f565ed99c56",
  "js/photo.js": "6ac3626ed934d07c",
  "js/places.js": "e26c5555132745eb",
  "js/progress.js": "620753d3977bc4f0",
  "js/router.js": "284d53ca067eb34f",
  "js/screens/backup.js": "8abcc2889df35469",
  "js/screens/compare.js": "b7acbb1f621047b9",
  "js/screens/credits.js": "d5cdbb0b549279b3",
  "js/screens/dict-group.js": "b429373d109968f1",
  "js/screens/dict-info.js": "f290d1e2e01219c0",
  "js/screens/dict.js": "1b8b52169e48cb6c",
  "js/screens/home.js": "a7173a554eda67d1",
  "js/screens/more.js": "0ef272c7722e6fcf",
  "js/screens/record.js": "e185c75045012795",
  "js/screens/simple.js": "a91220a09b183ccd",
  "js/screens/tags.js": "b11257e09020422b",
  "js/screens/taste-next.js": "5af67db2bc1d5ced",
  "js/screens/taste-tag.js": "7b25a553501646e3",
  "js/screens/taste.js": "eb5d5ee4526e52ca",
  "js/screens/tasting.js": "d5c89b6c56d52d7a",
  "js/screens/versus.js": "7b9013bd30e567ed",
  "js/screens/whisky.js": "1c4260ef7c2677a9",
  "js/screens/wish.js": "9c5e53a3c6a4a356",
  "js/store.js": "f48e994380008ddb",
  "js/tags.js": "d375c30548d2c0e1",
  "js/taste.js": "767baf6b9469d65d",
  "js/toast.js": "00027eafd5833ddb",
  "js/zip.js": "ef03b6fd29a095e7",
  "icons/apple-touch-icon.png": "81bb0900f9612207",
  "icons/icon-192.png": "656970eba71c456e",
  "icons/icon-512.png": "100fb1ffafb65be3",
  "icons/icon-maskable-512.png": "1134a51cfc143c9c"
};
/* generated:end */

// 이름 앞부분: 같은 github.io 도메인의 다른 프로젝트 캐시를 건드리지 않기 위한 구분.
const APP_PREFIX = 'whisky-note-app-';
const APP_CACHE = APP_PREFIX + VERSION;
const FONT_CACHE = 'whisky-note-fonts-1';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const SCOPE = new URL(self.registration.scope);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await Promise.all(Object.entries(FILES).map(([file, hash]) => install(cache, file, hash)));
  })());
});

// 배포하는 도중이거나 CDN에 옛 파일이 남아 있으면 새 sw.js와 옛 파일이 함께 올 수 있다. 그대로 저장하면
// 다음 배포까지 섞인 채 남으므로 내용을 확인하고, 다르면 설치를 그만둔다. 브라우저가 나중에 다시 시도한다.
async function install(cache, file, hash) {
  const response = await fetch(new Request(file, { cache: 'reload' })); // 브라우저 HTTP 캐시도 건너뛴다
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!actual.startsWith(hash)) throw new Error(`${file}: 아직 새 파일이 아니다`);
  await cache.put(file, response);
}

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
  } else if (Object.hasOwn(FILES, path) || path.startsWith('bottles/')) {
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
