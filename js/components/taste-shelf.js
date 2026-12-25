// 취향의 선호도 선반과 평균 라벨. 병 하나가 위스키 한 종이고 오른쪽일수록 선호도가 높다.
// 그림은 화면낭독기에 읽히지 않으므로 같은 내용을 글로도 적는다.

import { h } from '../dom.js';
import { bottleShape } from './bottle.js';

const MAX_BOTTLES = 3;
export const oneDecimal = (n) => n.toFixed(1);
const place = (value) => `${(value - 0.5) * 10}%`;

function at(value, el) {
  el.style.left = place(value);
  return el;
}

// mean: 내 평균. null이면 평균선을 긋지 않는다. size: 'row' | 'group'(종류와 지역) | 'large'
export function tasteShelf(entries, mean, size = 'row') {
  const byScore = new Map();
  for (const entry of entries) byScore.set(entry.preference, [...(byScore.get(entry.preference) ?? []), entry]);
  const crowded = [...byScore.values()].some((list) => list.length >= MAX_BOTTLES);
  const stacks = [...byScore].map(([score, list]) => at(score, h('span', { class: 'taste-shelf__stack' },
    list.length > MAX_BOTTLES && h('span', { class: 'taste-shelf__more' }, `+${list.length - MAX_BOTTLES}`),
    h('span', null, list.slice(0, MAX_BOTTLES).map(({ whisky }) => bottleShape(whisky.dictId ?? whisky.id))))));

  const axis = size !== 'group' && h('div', { class: 'taste-shelf__axis' },
    Array.from({ length: 10 }, (_, i) => at(i + 1, h('i'))),
    // 평균 글자와 겹치면 끝 숫자를 뺀다
    !(mean !== null && mean < 2.4) && at(1, h('span', null, '1')),
    !(mean !== null && mean > 8.5) && at(10, h('span', null, '10')),
    mean !== null && at(Math.min(9.4, Math.max(1.6, mean)), h('span', { class: 'taste-shelf__mean' }, `내 평균 ${oneDecimal(mean)}`)));
  return h('div', { class: `taste-shelf taste-shelf--${size}${crowded ? ' taste-shelf--crowded' : ''}`, 'aria-hidden': 'true' },
    h('div', { class: 'taste-shelf__board' }, mean !== null && at(mean, h('span', { class: 'taste-shelf__line' })), stacks),
    axis);
}

// 평균 라벨. sure가 거짓이면(3종 미만) 점선으로 그린다.
export const averageLabel = (mean, { sure = true } = {}) =>
  h('div', { class: sure ? 'label pref-label average' : 'pref-label average average--unsure' },
    h('span', { class: 'pref-label__caption' }, '평균'),
    h('span', { class: 'pref-label__value' }, oneDecimal(mean)),
    !sure && h('span', { class: 'sr-only' }, ', 참고용'));
