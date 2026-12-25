// 하단 탭, 상단 뒤로 막대, 하단 버튼 막대.

import { h, icon } from '../dom.js';
import { findGroup } from '../progress.js';
import { cameFrom, finishTo } from '../router.js';

// 하단에는 아이콘만 보이고, 이름은 화면 낭독기가 읽는다.
const TABS = [
  ['#/', 'my', 'My 위스키'],
  ['#/dict', 'book', '위스키 사전'],
  ['#/record', 'plus', '기록'],
  ['#/taste', 'heart', '취향'],
  ['#/more', 'more', '더보기'],
];

export const tabbar = (active) =>
  h('nav', { class: 'tabbar', 'aria-label': '주 메뉴' },
    h('ul', null, TABS.map(([hash, iconName, text]) => h('li', null,
      h('a', {
        href: hash,
        class: hash === '#/record' && 'tabbar__record',
        'aria-label': text,
        'aria-current': hash === active && 'page',
      }, icon(iconName))))));

export const backbar = (text, onBack) =>
  h('header', { class: 'topbar topbar--back' },
    h('button', { type: 'button', onclick: onBack }, icon('back'), h('span', { class: 'sr-only' }, '뒤로, '), h('span', null, text)));

// 뒤로 막대. 앱 안에서 온 곳을 알면 그 이름을 적고 그리로 돌아간다. 모르면 fallback [이름, 주소].
export function returnBar(fallback) {
  const from = cameFrom();
  const name = from && placeName(from);
  const [text, hash] = name ? [name, from] : fallback;
  return backbar(text, () => finishTo(hash));
}

function placeName(hash) {
  const [, root, kind, key] = hash.split('/');
  if (root === '') return 'My 위스키';
  if (root === 'wish') return '위시리스트';
  if (root === 'more') return '더보기';
  if (root === 'whisky') return '내 기록';
  if (root === 'taste') return kind === 'next' ? '다음 한 잔' : kind === 'tag' ? '향과 맛' : '취향';
  if (root === 'compare') return '지난 기록 비교';
  if (root === 'versus') return kind ? '위스키 비교' : '비교할 위스키';
  if (root === 'dict' && kind === 'g') return findGroup(decodeURIComponent(key))?.label;
  if (root === 'dict' && kind === 'w') return '위스키 정보';
  if (root === 'dict') return '위스키 사전';
  return null;
}

export const actionbar = (...children) =>
  h('div', { class: 'actionbar' },
    h('div', { class: `actionbar__inner${children.length === 2 ? ' actionbar__inner--two' : ''}` }, children));
