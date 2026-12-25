// 해시 라우팅. '#/whisky/abc' → '/whisky/:id' 화면.
// history.state에 { idx, from }을 두어 "앱 안에서 어디서 왔는지"를 알고, 뒤로가기를 자연스럽게 한다.

let routes = [];
let show = null;
let current = { idx: 0, hash: '' };
let shownKey = null;
const scrolls = new Map(); // idx → 스크롤 위치
const views = new Map(); // idx → 화면이 기억해 둘 상태(거르기, 검색어 등)
let afterRender = []; // 다음 화면이 그려지면 부를 함수
let onSub = null; // 한 화면 안의 단계가 바뀌었을 때 부를 함수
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
  onSub = null;
  const isStale = () => keyNow() !== key;
  await show(match(hashNow()), { isStale, moveFocus });
  if (isStale()) return;
  window.scrollTo(0, scroll);
  const waiting = afterRender;
  afterRender = [];
  waiting.forEach((resolve) => resolve());
}

function onNavigate() {
  if (overlay) {
    overlay.hide();
    overlay.done();
    overlay = null;
  }
  if (keyNow() === shownKey) { // 같은 화면 안의 단계이거나, popstate와 hashchange가 겹쳐 온 것
    onSub?.(currentSub());
    return;
  }
  scrolls.set(current.idx, window.scrollY);
  let scroll = 0;
  if (history.state?.idx === undefined && hashNow() === current.hash) {
    // 지금 화면의 링크를 다시 눌렀다. 방문 기록은 늘지 않고 state만 비므로 채워 넣고 다시 그린다.
    history.replaceState({ idx: current.idx, from: current.from }, '');
  } else if (history.state?.idx === undefined) {
    history.replaceState({ idx: current.idx + 1, from: current.hash }, '');
    views.delete(history.state.idx);
  } else {
    scroll = scrolls.get(history.state.idx) ?? 0;
  }
  current = { idx: history.state.idx, hash: hashNow(), from: history.state.from };
  render({ scroll });
}

export function startRouter(routeList, showScreen) {
  routes = routeList;
  show = showScreen;
  history.scrollRestoration = 'manual';
  if (history.state?.idx === undefined) history.replaceState({ idx: 0, from: null }, '');
  current = { idx: history.state.idx, hash: hashNow(), from: history.state.from };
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

// 이 화면이 기억해 둘 상태. 돌려받은 객체를 고치면 뒤로 왔을 때 그대로 남아 있다.
export function viewState() {
  if (!views.has(current.idx)) views.set(current.idx, {});
  return views.get(current.idx);
}

export const cameFrom = () => history.state?.from ?? null;

// 화면은 그대로 두고 주소만 바꾼다(한 화면 안의 탭).
export function rename(hash) {
  history.replaceState(history.state, '', hash);
  current.hash = hash;
  shownKey = keyNow();
}

// 바로 앞이 그 화면이면 뒤로, 아니면 새로 연다. 두 화면을 오갈 때 방문 기록이 쌓이지 않는다.
export const visit = (hash) => (cameFrom() === hash ? history.back() : go(hash));

/* 한 화면 안의 단계(기록 가이드). 주소는 그대로 두고 history.state에 { sub, prevSub, depth }를 둔다.
   depth는 이 화면에 들어온 뒤 쌓인 단계 수. 화면을 떠날 때 한꺼번에 걷는다. */

export const currentSub = () => history.state?.sub ?? null;

export function listenSub(sub, listener) {
  history.replaceState({ ...history.state, sub }, '');
  onSub = listener;
}

export function goSub(sub) {
  const { state } = history;
  if (state.depth && state.prevSub === sub) {
    history.back();
    return;
  }
  history.pushState({ ...state, sub, prevSub: state.sub, depth: (state.depth ?? 0) + 1 }, '');
  onSub?.(sub);
}

export async function dropSubs() {
  onSub = null;
  const depth = history.state?.depth ?? 0;
  if (depth > 0) {
    await new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true });
      history.go(-depth);
    });
  }
  const { sub, ...state } = history.state;
  history.replaceState(state, '');
}

// 지금 화면을 마치고 target으로. 바로 앞이 target이면 뒤로 가고, 아니면 지금 자리를 바꾼다.
// 그래서 저장한 폼이나 지운 기록이 뒤로가기 목록에 남지 않는다. target이 그려지면 이어진다.
export async function finishTo(target) {
  if (history.state?.depth) await dropSubs();
  const shown = new Promise((resolve) => { afterRender.push(resolve); });
  if (cameFrom() === target) {
    history.back();
  } else {
    history.replaceState({ idx: current.idx, from: cameFrom() }, '', target);
    views.delete(current.idx);
    current.hash = target;
    render();
  }
  return shown;
}

// 폼 닫기: 온 곳으로. 주소로 바로 들어왔으면 fallback으로.
export const close = (fallback) => finishTo(history.state?.from ?? fallback);

export const refresh = () => render({ scroll: window.scrollY, moveFocus: false });
