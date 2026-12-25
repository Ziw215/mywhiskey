// 1~10 눈금 위의 표시. 숫자는 옆에 글로도 적으므로 화면낭독기에는 숨긴다.

import { h, staticSvg } from '../dom.js';

const at = (value) => `${((value - 1) / 9) * 100}%`;

// 이전은 빈 원, 이번은 채운 사각형
export const pairMark = (kind) => h('span', { class: `mark mark--${kind}`, 'aria-hidden': 'true' });

export const trackScale = () => h('p', { class: 'track-scale', 'aria-hidden': 'true' }, h('span', null, '1 은은함'), h('span', null, '10 강함'));

const place = (el, value) => { el.style.left = at(value); return el; };

// before, after: 강도 또는 null(표시하지 않음)
export function pairTrack(before, after) {
  const el = h('div', { class: 'track', 'aria-hidden': 'true' });
  if (before !== null && after !== null && before !== after) {
    const span = place(h('span', { class: 'track__span' }), Math.min(before, after));
    span.style.width = `${(Math.abs(after - before) / 9) * 100}%`;
    el.append(span);
  }
  if (after !== null) el.append(place(pairMark('after'), after));
  if (before !== null) el.append(place(pairMark(before === after ? 'both' : 'before'), before));
  return el;
}

/* 서로 다른 위스키: 모양과 글자로 구분한다. 색은 모두 같다. */
const SHAPES = [
  '<circle cx="13" cy="13" r="11.5"/>', '<rect x="2" y="2" width="22" height="22"/>',
  '<path d="M13 1 25.5 24H.5z"/>', '<path d="M13 .8 25.2 13 13 25.2.8 13z"/>',
];
export const LETTERS = ['A', 'B', 'C', 'D'];
export const whiskyMark = (i) => h('span', { class: `whisky-mark whisky-mark--${i}`, 'aria-hidden': 'true' },
  staticSvg(`<svg viewBox="0 0 26 26" width="26" height="26">${SHAPES[i]}</svg>`), h('span', null, LETTERS[i]));

export function whiskyTrack(i, value) {
  const el = h('div', { class: 'track', 'aria-hidden': 'true' });
  if (value !== null) el.append(place(whiskyMark(i), value));
  return el;
}
