// 선호도 라벨과 고르기. 선호도는 태그 강도와 별개의 값이며 서로 계산에 쓰지 않는다.

import { h } from '../dom.js';

export function preferenceLabel(value, { small = false } = {}) {
  if (value === null) return null;
  return h('div', { class: `label pref-label${small ? ' pref-label--small' : ''}` },
    h('span', { class: small ? 'sr-only' : 'pref-label__caption' }, '선호도'),
    h('span', { class: 'pref-label__value' }, String(value)));
}

// 고른 숫자를 다시 누르면 null(미입력)로 돌아간다.
export function preferencePicker(initial, onChange) {
  let value = initial;
  const buttons = Array.from({ length: 10 }, (_, i) => h('button', {
    type: 'button',
    'aria-label': `선호도 ${i + 1}`,
    onclick: () => {
      value = value === i + 1 ? null : i + 1;
      paint();
      onChange(value);
    },
  }, String(i + 1)));
  const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(value === i + 1)));
  paint();
  return h('div', { class: 'label pref-picker', role: 'group', 'aria-labelledby': 'pref-title', 'aria-describedby': 'pref-help' },
    h('h2', { class: 'pref-picker__title', id: 'pref-title' }, '선호도'),
    h('p', { class: 'pref-picker__help', id: 'pref-help' }, '얼마나 마음에 들었나요? 다시 누르면 지워져요.'),
    h('div', { class: 'pref-picker__grid' }, buttons),
    h('div', { class: 'pref-picker__ends' }, h('span', null, '1 다시 안 마실래요'), h('span', null, '10 꼭 또 마실래요')));
}
