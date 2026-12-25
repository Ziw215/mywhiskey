// 사전 목록의 한 줄. 마셨는지는 병 자리의 색으로만 보여 주고, 화면낭독기에는 말로 알려 준다.

import { h } from '../dom.js';
import { joinParts } from '../format.js';
import { shortRegion } from '../progress.js';
import { bottleSpot } from './bottle.js';
import { preferenceLabel } from './preference.js';

function dictRow(item, tasted, withType) {
  const entry = tasted.get(item.id);
  const preference = entry?.preference ?? null;
  const infoId = `dict-info-${item.id}`;
  return h('li', null, h('a', {
    class: 'dict-row', href: `#/dict/w/${item.id}`, 'aria-describedby': infoId,
    'aria-label': joinParts(item.name, entry ? '마심' : '안 마심', preference !== null && `선호도 ${preference}`),
  },
  bottleSpot(item.id, Boolean(entry), 'small'),
  h('span', { class: 'dict-row__text' }, item.name,
    h('span', { class: 'dict-row__info', id: infoId },
      joinParts(withType && item.type, shortRegion(item), item.abv !== null && `${item.abv}%`))),
  preferenceLabel(preference)));
}

// tasted: tastedMap() 결과. withType: 종류도 적을지(종류별 목록 안에서는 뺀다)
export const dictRows = (items, tasted, { withType = true } = {}) =>
  h('ul', { class: 'dict-rows' }, items.map((item) => dictRow(item, tasted, withType)));
