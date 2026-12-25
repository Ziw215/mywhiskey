// 해시 라우팅. '#/whisky/abc' → '/whisky/:id' 화면.
// history.state에 { idx, from }을 두어 "앱 안에서 어디서 왔는지"를 알고, 뒤로가기를 자연스럽게 한다.

let routes = [];
let show = null;
let current = { idx: 0, hash: '' };
let shownKey = null;
const scrolls = new Map(); // idx → 스크롤 위치
let overlay = null; // 화면 위에 띄운 창 { hide, done }

const hashNow = () => (location.hash.length > 1 ? location.hash : '#/');
const keyNow = () => `${history.state?.idx}|${hashNow()}`;

function match(hash) {
  const parts = hash.slice(1).split('/');
  for (const [pattern, screen] of routes) {
    const names = pattern.split('/');
    if (names.length !== parts.length) continue;
    const params = {};
    const ok = names.every((name, i) => {
      if (!name.startsWith(':')) return name === parts[i];
      try { params[name.slice(1)] = decodeURIComponent(parts[i]); } catch { return false; } // 깨진 주소
      return parts[i] !== '';
    });
    if (ok) return { screen, params };
  }
  return null;
}

async function render({ scroll = 0, moveFocus = true } = {}) {
  const key = keyNow();
  shownKey = key;
  const isStale = () => keyNow() !== key;
  await show(match(hashNow()), { isStale, moveFocus });
  if (!isStale()) window.scrollTo(0, scroll);
}

function onNavigate() {
  if (overlay) {
    overlay.hide();
    overlay.done();
    overlay = null;
  }
  if (keyNow() === shownKey) return; // popstate와 hashchange가 겹쳐 온다
  scrolls.set(current.idx, window.scrollY);
  let scroll = 0;
  if (history.state?.idx === undefined) {
    history.replaceState({ idx: current.idx + 1, from: current.hash }, '');
  } else {
    scroll = scrolls.get(history.state.idx) ?? 0;
  }
  current = { idx: history.state.idx, hash: hashNow() };
  render({ scroll });
}

export function startRouter(routeList, showScreen) {
  routes = routeList;
  show = showScreen;
  history.scrollRestoration = 'manual';
  if (history.state?.idx === undefined) history.replaceState({ idx: 0, from: null }, '');
  current = { idx: history.state.idx, hash: hashNow() };
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('hashchange', onNavigate);
  if (history.state.overlay) history.back(); // 창을 띄운 채 새로 고침했다
  return render({ moveFocus: false });
}

// 화면 위에 창을 띄울 때. 뒤로가기를 누르면 화면은 그대로 두고 hide()로 창만 닫는다.
export function openOverlay(hide) {
  const opened = { hide };
  opened.closed = new Promise((resolve) => { opened.done = resolve; });
  overlay = opened;
  history.pushState({ idx: current.idx + 1, from: current.hash, overlay: true }, '');
}

// 창을 닫고, 다 닫히면 이어진다.
export function closeOverlay() {
  const closed = overlay?.closed;
  if (closed) history.back();
  return closed;
}

export const go = (hash) => { location.hash = hash; };

// 지금 화면을 마치고 target으로. 바로 앞이 target이면 뒤로 가고, 아니면 지금 자리를 바꾼다.
// 그래서 저장한 폼이나 지운 기록이 뒤로가기 목록에 남지 않는다.
export function finishTo(target) {
  if (history.state?.from === target) {
    history.back();
    return;
  }
  history.replaceState(history.state, '', target);
  current.hash = target;
  render();
}

// 폼 닫기: 온 곳으로. 주소로 바로 들어왔으면 fallback으로.
export const close = (fallback) => finishTo(history.state?.from ?? fallback);

export const refresh = () => render({ scroll: window.scrollY, moveFocus: false });
