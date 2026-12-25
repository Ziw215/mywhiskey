// 분류 하나의 위스키 목록(예: 싱글 몰트, 아일라).

import { h, icon } from '../dom.js';
import { findGroup, getCompleted, groupStatus, tastedMap } from '../progress.js';
import { viewState } from '../router.js';
import { listDrunk } from '../store.js';
import { returnBar, tabbar } from '../components/bars.js';
import { dictRows } from '../components/dict-row.js';
import { badge, count, glass, statusText } from '../components/glass.js';
import { notFoundScreen } from './simple.js';

export async function dictGroupScreen({ key }) {
  const group = findGroup(key);
  if (!group) return notFoundScreen('찾는 분류가 없어요');
  const [drunk, completed] = await Promise.all([listDrunk(), getCompleted()]);
  const tasted = tastedMap(drunk);
  const status = groupStatus(group, tasted, completed);
  const view = viewState(); // { filter }
  view.filter ??= 'all';

  const filters = [
    ['all', '전체', () => true, status.total],
    ['tasted', '마심', (item) => tasted.has(item.id), status.done],
    ['untasted', '안 마심', (item) => !tasted.has(item.id), status.total - status.done],
  ];
  const list = h('div');
  const buttons = filters.map(([name, text, , n]) => h('button', {
    type: 'button', onclick: () => { view.filter = name; draw(); },
  }, name !== 'all' && h('span', { class: `swatch swatch--${name}`, 'aria-hidden': 'true' }, icon('bottle')), `${text} ${n}`));

  function draw() {
    filters.forEach(([name], i) => buttons[i].setAttribute('aria-pressed', String(view.filter === name)));
    const items = group.items.filter(filters.find(([name]) => name === view.filter)[2]);
    const empty = view.filter === 'tasted' ? '이 분류에서 기록한 위스키가 아직 없어요.' : '이 분류는 모두 기록했어요.';
    list.replaceChildren(items.length
      ? dictRows(items, tasted, { withType: !group.key.startsWith('type:') })
      : h('p', { class: 'dict__status' }, empty));
  }
  draw();

  return {
    title: group.label,
    nodes: [
      returnBar(['위스키 사전', group.key.startsWith('region:') ? '#/dict/region' : '#/dict']),
      h('main', { class: 'dict-group' },
        h('div', { class: 'dict-group__head' },
          glass(status.done, status.total, 76),
          h('div', null,
            h('h1', null, group.label),
            h('p', null,
              h('span', { class: 'sr-only' }, statusText(status)),
              h('span', { class: 'counts', 'aria-hidden': 'true' }, count(status.done, status.total, 32), badge(status, { withDate: true }))))),
        h('div', { class: 'filters', role: 'group', 'aria-label': '거르기' }, buttons),
        list),
      tabbar('#/dict'),
    ],
  };
}
