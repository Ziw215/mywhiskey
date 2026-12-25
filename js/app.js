// 시작점: 화면 목록, 화면 바꾸기, 글꼴, 서비스 워커.

import { startRouter } from './router.js';
import { rememberCompleted } from './progress.js';
import { linkWhiskies, listDrunk, sweepPhotos } from './store.js';
import { toast } from './toast.js';
import { loadDict } from './dict.js';
import { loadBottleIndex } from './components/bottle.js';
import { homeScreen } from './screens/home.js';
import { whiskyScreen } from './screens/whisky.js';
import { tastingScreen } from './screens/tasting.js';
import { againScreen, editScreen, newRecordScreen } from './screens/record.js';
import { compareScreen } from './screens/compare.js';
import { versusPickScreen, versusScreen } from './screens/versus.js';
import { dictScreen } from './screens/dict.js';
import { dictGroupScreen } from './screens/dict-group.js';
import { dictInfoScreen } from './screens/dict-info.js';
import { wishScreen } from './screens/wish.js';
import { backupScreen } from './screens/backup.js';
import { moreScreen } from './screens/more.js';
import { creditsScreen } from './screens/credits.js';
import { tagsScreen } from './screens/tags.js';
import { tasteScreen } from './screens/taste.js';
import { tasteTagScreen } from './screens/taste-tag.js';
import { tasteNextScreen } from './screens/taste-next.js';
import { errorScreen, notFoundScreen } from './screens/simple.js';

// 화면 함수는 params를 받아 { title, nodes }를 돌려준다(비동기 가능).
const ROUTES = [
  ['/', homeScreen],
  ['/dict', () => dictScreen('type')],
  ['/dict/name', () => dictScreen('name')],
  ['/dict/region', () => dictScreen('region')],
  ['/dict/g/:key', dictGroupScreen],
  ['/dict/w/:id', dictInfoScreen],
  ['/wish', wishScreen],
  ['/record', newRecordScreen],
  ['/record/:id', againScreen], // 내 위스키 id 또는 사전 id,
  ['/taste', tasteScreen],
  ['/taste/next', tasteNextScreen],
  ['/taste/tag/:id', tasteTagScreen],
  ['/more', moreScreen],
  ['/credits', creditsScreen],
  ['/tags', tagsScreen],
  ['/backup', backupScreen],
  ['/whisky/:id', whiskyScreen],
  ['/compare/:id', compareScreen],
  ['/compare/:id/:before/:after', compareScreen],
  ['/versus', versusPickScreen],
  ['/versus/:ids', versusScreen],
  ['/tasting/:id', tastingScreen],
  ['/tasting/:id/edit', editScreen],
];

async function show(matched, { isStale, moveFocus }) {
  let screen;
  try {
    screen = matched ? await matched.screen(matched.params) : notFoundScreen();
  } catch (error) {
    console.error(error);
    screen = errorScreen(error);
  }
  if (isStale()) return; // 불러오는 사이 다른 화면으로 옮겨 갔다
  document.title = screen.title === '나만의 위스키' ? screen.title : `${screen.title} · 나만의 위스키`;
  document.getElementById('app').replaceChildren(...screen.nodes);
  if (moveFocus) {
    const heading = document.querySelector('#app h1');
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

// 웹 글꼴은 첫 화면을 막지 않게 나중에 붙인다. 못 받으면 tokens.css의 대체 글꼴로 보인다.
function loadFonts() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.crossOrigin = 'anonymous';
  link.href = 'https://fonts.googleapis.com/css2?family=Hahmlet:wght@600;700&family=IBM+Plex+Sans+KR:wght@400;500;600&display=swap';
  document.head.append(link);
}

// 새 버전이 이 창을 맡으면 새로 고쳐 코드와 파일의 버전을 맞춘다. 앱을 여는 도중에 다른 창에서
// 바뀔 수도 있으므로 무엇보다 먼저 지켜본다.
function reloadOnNewVersion() {
  if (!('serviceWorker' in navigator)) return;
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) location.reload();
    hadController = true; // 첫 설치 때는 새로 고칠 필요가 없다
  });
}

// 새 버전은 뒤에서 받아 두고, 물어본 뒤 바꾼다. 쓰던 내용은 초안으로 남는다.
async function startServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  let offered = false;
  const offer = () => {
    if (offered || !registration.waiting || !navigator.serviceWorker.controller) return;
    offered = true;
    toast('새 버전이 있어요', {
      action: '새로 고침', sticky: true, onAction: () => {
        if (registration.waiting) registration.waiting.postMessage('skip-waiting');
        else location.reload(); // 다른 창에서 이미 바꿨다
      },
    });
  };
  const watch = () => registration.installing?.addEventListener('statechange', offer);
  registration.addEventListener('updatefound', watch);
  watch(); // 여기까지 오는 동안 이미 받기 시작했을 수 있다
  offer(); // 이미 받아 두었을 수도 있다
  // 브라우저가 알아서 확인하는 때는 정해져 있지 않아 열 때마다 직접 확인한다.
  registration.update().catch(() => {});
  // 홈 화면 앱은 오래 켜져 있으므로 다시 볼 때마다 새 버전을 확인한다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
}

reloadOnNewVersion();
await Promise.all([loadBottleIndex(), loadDict()]);
// 이름이 사전과 같은 위스키를 잇는다. 실패해도 앱은 열린다.
await linkWhiskies().catch((error) => console.warn('사전 연결 실패', error));
await startRouter(ROUTES, show);
loadFonts();
listDrunk().then(rememberCompleted).catch(() => {}); // 조용히. 축하는 저장할 때만
sweepPhotos().catch(() => {}); // 못 지워도 다음에 다시 한다
startServiceWorker().catch((error) => console.warn('오프라인 준비 실패', error));
