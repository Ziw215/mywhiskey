// 태그 고르기: 큰 갈래를 누르면 세부 태그가 펼쳐진다.

import { h, icon, keepFocus } from '../dom.js';
import { CATEGORIES } from '../tags.js';

const PER_ROW = 4;

// part: 'nose' | 'palate' | 'finish'. selected(): 고른 태그 id의 Set. onToggle(tagId)
// 돌려주는 update()는 고른 태그가 밖에서 바뀌었을 때 부른다.
export function tagPicker({ part, tags, selected, onToggle }) {
  let open = null;
  const el = h('div', { class: 'tag-picker' });
  const list = [...tags.values()].filter((tag) => tag.part === part);
  const of = (category) => list.filter((tag) => tag.category === category);

  const tile = ([category, name]) => {
    const count = of(category).filter((tag) => selected().has(tag.id)).length;
    return h('button', {
      type: 'button', class: 'category', 'data-key': `category-${category}`, 'aria-expanded': String(open === category),
      onclick: () => { open = open === category ? null : category; update(); },
    }, icon(category), name, count > 0 && h('span', { class: 'category__count' }, String(count), h('span', { class: 'sr-only' }, '개 고름')));
  };

  const panel = ([category, name], column) => h('div', { class: `subtags subtags--${column}` },
    h('p', null, `${name} 중에서는 어느 쪽인가요? `, h('span', null, '여러 개 가능')),
    h('div', { class: 'subtags__grid' }, of(category).map((tag) => h('button', {
      type: 'button', class: 'subtag', 'data-key': tag.id, 'aria-pressed': String(selected().has(tag.id)),
      onclick: () => onToggle(tag.id),
    }, tag.name, h('span', null, tag.example), selected().has(tag.id) && icon('check')))));

  function update() {
    const rows = [CATEGORIES.slice(0, PER_ROW), CATEGORIES.slice(PER_ROW)];
    keepFocus(el, () => el.replaceChildren(...rows.flatMap((row) => {
      const column = row.findIndex(([category]) => category === open);
      return [
        h('div', { class: 'categories' }, row.map(tile)),
        ...(column >= 0 ? [panel(row[column], column)] : []),
      ];
    })));
  }

  update();
  return { el, update };
}
