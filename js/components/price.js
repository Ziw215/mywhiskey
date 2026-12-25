// 가격대. price = { min, max, volumeMl, checkedAt: 'YYYY-MM', basis? } (원 단위) 또는 null.
// 판매처 한 곳의 "부터" 가격이면 min과 max가 같고, basis에 '데일리샷 최저가'처럼 근거를 적는다.

import { h } from '../dom.js';

const BANDS = [['~5만', 0, 50000], ['5만~10만', 50000, 100000], ['10만~20만', 100000, 200000], ['20만~', 200000, Infinity]];

const inMan = (won) => `${Number((won / 10000).toFixed(1))}만`;

// 범위가 걸친 칸을 모두 고른다. 5만~10만원은 두 번째 칸 하나다.
const covers = ({ min, max }, low, high) => (min === max ? min >= low && min < high : min < high && max > low);

export function priceView(price) {
  const title = h('h2', null, '가격대');
  if (!price) return [title, h('p', { class: 'info-page__empty' }, '확인한 가격이 없어요.')];
  const [year, month] = price.checkedAt.split('-').map(Number);
  const hits = BANDS.map(([, low, high]) => covers(price, low, high));
  return [
    h('div', { class: 'price__head' }, title, h('span', null, `${price.volumeMl}ml 기준`)),
    h('p', { class: 'price__range' },
      price.min === price.max ? `${price.min.toLocaleString('ko-KR')}원부터` : `${inMan(price.min)}~${inMan(price.max)}원`,
      ' ', h('span', null, `${price.basis ? `${price.basis}, ` : ''}${year}년 ${month}월 조사`)),
    h('div', { class: 'price__bands', 'aria-hidden': 'true' },
      hits.map((hit) => h('span', { class: `price__bar${hit ? ' hit' : ''}` })),
      BANDS.map(([text], i) => h('span', { class: hits[i] && 'hit' }, text))),
  ];
}
