// 사전 목록: 검색, 종류 필터, 결과. 기록 화면의 "사전에서 고르기"가 쓴다. 사전 탭은 screens/dict.js.

import { h, icon, isComposingKey } from '../dom.js';
import { dictItems, findByItem, itemNames, nameMatcher } from '../dict.js';
import { formatInfo } from '../format.js';

const FILTERS = [
  ['전체', () => true],
  ['싱글 몰트', (item) => item.type === '싱글 몰트'],
  ['블렌디드', (item) => item.type.startsWith('블렌디드')],
  ['버번·테네시', (item) => item.region.startsWith('미국')],
  ['아이리시', (item) => /^(북)?아일랜드/.test(item.region)],
  ['일본', (item) => item.region.startsWith('일본')],
];

// drunk: store.listDrunk() 결과. onPick(사전 항목)
export function dictList({ drunk, onPick }) {
  const whiskies = drunk.map((entry) => entry.whisky);
  const countOf = (item) => {
    const whisky = findByItem(whiskies, item);
    return drunk.find((entry) => entry.whisky === whisky)?.tastings.length;
  };
  let query = '';
  let filter = 0;

  const status = h('p', { class: 'dict__status', role: 'status' });
  const results = h('ul', { class: 'dict__list' });
  const row = (item) => {
    const count = countOf(item);
    return h('li', null, h('button', { type: 'button', onclick: () => onPick(item) },
      h('span', null, h('span', null, item.name), h('span', { class: 'whisky-info' }, formatInfo(item))),
      count && h('span', { class: 'whisky-count' }, `${count}번 마심`)));
  };
  function draw() {
    const matches = nameMatcher(query);
    const shown = dictItems().filter((item) => FILTERS[filter][1](item) && matches(itemNames(item)));
    status.textContent = dictItems().length === 0 ? '사전을 불러오지 못했어요. 앱을 다시 열어 주세요.'
      : shown.length === 0 ? '사전에 없는 위스키예요. 기록할 때 이름을 직접 적으면 돼요.'
      : `${shown.length}종`;
    results.replaceChildren(...shown.map(row));
  }

  const chips = FILTERS.map(([text], i) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(i === filter),
    onclick: () => {
      filter = i;
      chips.forEach((chip, k) => chip.setAttribute('aria-pressed', String(k === i)));
      draw();
    },
  }, text));

  draw();
  return h('div', { class: 'dict' },
    h('label', { class: 'search' }, icon('search'),
      h('input', {
        type: 'search', placeholder: '이름, 영문, 초성', 'aria-label': '사전 검색', autocomplete: 'off', enterkeyhint: 'search',
        oninput: (event) => { query = event.target.value; draw(); },
        onkeydown: (event) => { if (event.key === 'Enter' && !isComposingKey(event)) event.target.blur(); },
      })),
    h('div', { class: 'dict__filters', role: 'group', 'aria-label': '종류' }, chips),
    status,
    results);
}
