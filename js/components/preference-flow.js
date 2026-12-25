// 선호도 흐름. 선호도를 적은 기록만 오래된 것부터 한 칸씩 놓는다.
// 칸 너비는 날짜 간격이 아니므로 사이마다 며칠 뒤인지 적는다. 칸이 많으면 옆으로 넘긴다.

import { h, staticSvg } from '../dom.js';
import { gapText } from '../compare.js';
import { formatDate, formatTime } from '../format.js';
import { pairMark } from './track.js';

const HEIGHT = 150; // 그래프 칸(px). CSS의 .flow__plot과 같다
const LABEL = 42;
const topOf = (preference) => ((10 - preference) / 9) * (HEIGHT - LABEL);

// tastings: 오래된 순 전체. before, after: 비교하려고 고른 두 기록
export function preferenceFlow(tastings, before, after) {
  const rated = tastings.filter((t) => t.preference !== null);
  const skipped = tastings.length - rated.length;
  if (rated.length === 0) return h('p', { class: 'field__hint' }, '선호도를 적은 기록이 없어요.');

  const n = rated.length;
  const points = rated.map((t, i) => `${i + 0.5},${topOf(t.preference) + LABEL / 2}`).join(' ');
  const line = staticSvg(`<svg class="flow__line" aria-hidden="true" viewBox="0 0 ${n} ${HEIGHT}" preserveAspectRatio="none"><polyline points="${points}" vector-effect="non-scaling-stroke"/></svg>`);
  const list = h('ol', { class: 'flow__list' }, rated.map((t, i) => {
    const label = h('span', { class: 'label flow__label' }, h('span', { class: 'sr-only' }, '선호도 '), String(t.preference));
    label.style.top = `${topOf(t.preference)}px`;
    return h('li', null,
      h('div', { class: 'flow__plot' }, label),
      i > 0 && h('span', { class: 'flow__gap' }, gapText(rated[i - 1], t)),
      h('span', { class: 'flow__date' }, formatDate(t.drankAt), h('span', { class: 'sr-only' }, ` ${formatTime(t.drankAt)}`)),
      t.id === before.id && [pairMark('before'), h('span', { class: 'sr-only' }, ', 고른 이전 기록')],
      t.id === after.id && [pairMark('after'), h('span', { class: 'sr-only' }, ', 고른 이번 기록')]);
  }));
  const inner = h('div', { class: 'flow__inner' }, line, list);
  inner.style.setProperty('--n', n);
  const scroller = h('div', { class: 'flow', role: 'region', 'aria-label': '선호도 흐름, 옆으로 넘겨 보기', tabindex: '0' }, inner);
  // 넘치면 최근 기록이 보이게
  requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });

  return h('div', null, scroller,
    h('p', { class: 'field__hint' }, n > 1 && '왼쪽이 오래된 기록이에요. 칸 너비는 날짜 간격이 아니라서 사이에 며칠 뒤인지 적었어요.',
      skipped > 0 && ` 선호도를 안 적은 기록 ${skipped}건은 뺐어요.`));
}
