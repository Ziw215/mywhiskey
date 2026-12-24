// 하단 탭, 상단 뒤로 막대, 하단 버튼 막대.

import { h, icon } from '../dom.js';

const TABS = [
  ['#/', 'glass', '마신 위스키'],
  ['#/dict', 'book', '사전'],
  ['#/record', 'plus', '기록'],
  ['#/taste', 'taste', '취향'],
  ['#/more', 'more', '더보기'],
];

export const tabbar = (active) =>
  h('nav', { class: 'tabbar', 'aria-label': '주 메뉴' },
    h('ul', null, TABS.map(([hash, iconName, text]) => h('li', null,
      h('a', {
        href: hash,
        class: hash === '#/record' && 'tabbar__record',
        'aria-current': hash === active && 'page',
      }, icon(iconName), text)))));

export const backbar = (text, onBack) =>
  h('header', { class: 'topbar topbar--back' },
    h('button', { type: 'button', onclick: onBack }, icon('back'), h('span', { class: 'sr-only' }, '뒤로, '), h('span', null, text)));

export const actionbar = (...children) =>
  h('div', { class: 'actionbar' },
    h('div', { class: `actionbar__inner${children.length === 2 ? ' actionbar__inner--two' : ''}` }, children));
