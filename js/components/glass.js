// 진행도 표시: 차오르는 잔, n/전체 숫자, 다 모음 표시.

import { h, icon, staticSvg } from '../dom.js';
import { drankAtFromMs, formatDate } from '../format.js';

const OUTLINE = 'M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z';
const BOWL = 'M15 3C15 16 7 22 7 34 7 45 15 50 20 51H28C33 50 41 45 41 34 41 22 33 16 33 3Z';
let clipCount = 0;

// 조금이라도 마셨으면 보이게, 다 모으기 전에는 가득 차 보이지 않게 한다.
function fillRatio(done, total) {
  if (done === 0) return 0;
  return done === total ? 1 : Math.min(0.86, Math.max(0.14, done / total));
}

// width: 화면 너비(px). 선 굵기가 크기와 상관없이 비슷해 보이게 맞춘다.
export function glass(done, total, width) {
  const ratio = fillRatio(done, total);
  const top = 51 - 39 * ratio;
  clipCount += 1;
  const clip = `glass-clip-${clipCount}`;
  const liquid = `<clipPath id="${clip}"><path d="${BOWL}"/></clipPath>
<g clip-path="url(#${clip})"><rect class="glass__liquid" y="${top}" width="48" height="${51 - top}"/></g>`;
  return staticSvg(`<svg class="glass" aria-hidden="true" width="${width}" height="${Math.round((width * 68) / 48)}" viewBox="0 -7 48 68">
${ratio > 0 ? liquid : ''}<path class="glass__outline" d="${OUTLINE}" stroke-width="${(72 / width).toFixed(2)}"/>
${ratio === 1 ? '<path class="glass__lid" d="M11 1H37M24 1V-4"/>' : ''}</svg>`);
}

// size: 큰 숫자의 px(dict.css의 .count--n). 뒤의 전체 수는 조금 작다.
export const count = (done, total, size) =>
  h('span', { class: `count count--${size}${done > 0 ? ' count--some' : ''}` }, String(done), h('span', null, `/${total}`));

const dayOf = (iso) => formatDate(drankAtFromMs(Date.parse(iso)));

// '다 모음', 또는 사전이 늘기 전에 다 모았던 기록
export function badge({ complete, past }, { withDate = false } = {}) {
  if (complete) return h('span', { class: 'badge' }, icon('check'), '다 모음');
  if (past) return h('span', { class: 'badge badge--past' }, icon('check'), `${withDate ? `${dayOf(past.at)}, ` : ''}${past.total}종일 때 완성`);
  return null;
}

// 화면낭독기용 이름표: '24종 중 5종 마심'
export function statusText({ done, total, complete, past }) {
  const extra = complete ? ', 다 모음' : past ? `, ${past.total}종일 때 완성` : '';
  return `${total}종 중 ${done}종 마심${extra}`;
}
export const groupLabel = (group, status) => `${group.label}, ${statusText(status)}`;
