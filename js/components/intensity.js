// 고른 태그의 강도 매기기. 누른 태그 하나만 펼친다. 강도는 세기일 뿐 선호도와 섞지 않는다.

import { h, icon, keepFocus } from '../dom.js';
import { tagName } from '../tags.js';

// getTags(): 폼의 [{ tagId, intensity }]. lastOf(tagId): 같은 위스키의 지난 강도 또는 null
export function intensityList({ tags, getTags, lastOf, onSet, onRemove }) {
  let open = null;
  const el = h('div', { class: 'intensity' });

  const closedRow = ({ tagId, intensity }, name) => h('button', {
    type: 'button', class: 'intensity__row', 'aria-expanded': 'false', 'data-key': `row-${tagId}`,
    'aria-label': intensity === null ? `${name}, 눌러서 강도 고르기` : `${name} 강도 ${intensity}, 눌러서 고치기`,
    onclick: () => { open = tagId; update(); },
  },
  h('span', null, name),
  intensity === null
    ? h('span', { class: 'intensity__none' }, '눌러서 강도 고르기')
    : [
      h('span', { class: 'intensity__ticks' }, Array.from({ length: 10 }, (_, i) => h('span', { class: i < intensity && 'on' }))),
      h('b', null, String(intensity)),
    ],
  icon('chevron'));

  function openPanel({ tagId, intensity }, name) {
    const last = lastOf(tagId);
    return h('div', { class: 'intensity__panel', role: 'group', 'aria-label': `${name} 강도` },
      h('div', { class: 'intensity__head' },
        h('button', {
          type: 'button', class: 'intensity__name', 'aria-expanded': 'true', 'data-key': `row-${tagId}`,
          onclick: () => { open = null; update(); },
        }, name),
        h('button', { type: 'button', class: 'text-btn', onclick: () => onRemove(tagId) }, '태그 빼기')),
      h('div', { class: 'intensity__cells' }, Array.from({ length: 10 }, (_, i) => {
        const n = i + 1;
        return h('button', {
          type: 'button', class: intensity !== null && n < intensity && 'below', 'data-key': `cell-${n}`,
          'aria-pressed': String(n === intensity), 'aria-label': `${name} 강도 ${n}${n === last ? ', 지난번' : ''}`,
          onclick: () => onSet(tagId, n === intensity ? null : n),
        }, String(n), n === last && h('span', null, '지난번'));
      })),
      h('div', { class: 'intensity__ends' }, h('span', null, '1 스치듯 은은함'), h('span', null, '10 아주 강함')));
  }

  function update() {
    const items = getTags();
    if (!items.some((t) => t.tagId === open)) open = null;
    keepFocus(el, () => el.replaceChildren(...items.map((t) =>
      (t.tagId === open ? openPanel : closedRow)(t, tagName(tags, t.tagId)))));
  }

  update();
  return { el, update, expand: (tagId) => { open = tagId; update(); } };
}
