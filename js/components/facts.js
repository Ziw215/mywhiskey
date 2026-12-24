import { h } from '../dom.js';

// [이름, 값] 표. 값이 없는 줄은 빼고, 모두 없으면 아무것도 그리지 않는다.
export function facts(pairs) {
  const filled = pairs.filter(([, value]) => value);
  return filled.length > 0
    && h('dl', { class: 'facts' }, filled.map(([name, value]) => [h('dt', null, name), h('dd', null, value)]));
}
