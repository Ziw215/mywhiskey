// 술 색 고르기. 안 고르면 null.

import { h } from '../dom.js';
import { COLORS } from '../tags.js';
import { bottle } from './bottle.js';

export function colorPicker(initial, onChange) {
  let value = initial;
  const buttons = COLORS.map(([id, name]) => h('button', {
    type: 'button', class: 'color',
    onclick: () => {
      value = value === id ? null : id;
      paint();
      onChange(value);
    },
  }, bottle(null, 'glass', { color: id }), name));
  const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(value === COLORS[i][0])));
  paint();
  return h('div', { class: 'colors', role: 'group', 'aria-label': '술 색' }, buttons);
}
