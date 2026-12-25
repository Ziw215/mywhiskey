// 사전 첫 화면: 종류별, 이름별, 지역별 탭과 검색.

import { h, icon, isComposingKey } from '../dom.js';
import { dictItems, INITIALS, itemNames, nameMatcher } from '../dict.js';
import { dictGroups, getCompleted, groupHash, groupStatus, tastedMap } from '../progress.js';
import { rename, viewState } from '../router.js';
import { listDrunk } from '../store.js';
import { tabbar } from '../components/bars.js';
import { dictBottle } from '../components/bottle.js';
import { dictRows } from '../components/dict-row.js';
import { badge, count, glass, groupLabel, statusText } from '../components/glass.js';

const TABS = [['type', '종류별', '#/dict'], ['name', '이름별', '#/dict/name'], ['region', '지역별', '#/dict/region']];
const SHELF_MAX = 9;

export async function dictScreen(startTab) {
  const [drunk, completed] = await Promise.all([listDrunk(), getCompleted()]);
  const tasted = tastedMap(drunk);
  const statusOf = (group) => groupStatus(group, tasted, completed);
  const view = viewState(); // { query, initial }: 뒤로 왔을 때 되살린다
  let tab = startTab;

  const body = h('div');
  const status = h('p', { class: 'dict__status', role: 'status' });
  const tabs = TABS.map(([name, text, hash]) => h('a', {
    href: hash,
    onclick: (event) => {
      event.preventDefault();
      tab = name;
      rename(hash);
      draw();
    },
  }, text));

  function draw() {
    TABS.forEach(([name], i) => {
      if (name === tab) tabs[i].setAttribute('aria-current', 'page');
      else tabs[i].removeAttribute('aria-current');
    });
    status.textContent = '';
    if (dictItems().length === 0) {
      status.textContent = '사전을 불러오지 못했어요. 앱을 다시 열어 주세요.';
    } else if (view.query?.trim()) {
      const matches = nameMatcher(view.query);
      const found = dictItems().filter((item) => matches(itemNames(item)));
      status.textContent = found.length ? `${found.length}종` : '사전에 없는 위스키예요. 기록할 때 이름을 직접 적으면 돼요.';
      body.replaceChildren(dictRows(found, tasted));
    } else {
      body.replaceChildren(...{ type: typeView, name: nameView, region: regionView }[tab]());
    }
  }

  /* 종류별 */
  function shelf() {
    const ids = [...tasted.keys()];
    const more = ids.length - SHELF_MAX;
    return h('section', { class: 'bottle-shelf' },
      h('div', { class: 'bottle-shelf__row', role: 'img', 'aria-label': `마신 병 선반, ${ids.length}종` },
        ids.slice(0, SHELF_MAX).map((id) => dictBottle(id, 'small')),
        more > 0 && h('span', { class: 'bottle-shelf__more' }, `+${more}`)),
      h('p', null, '마신 위스키가 한 병씩 올라가요.'));
  }

  const typeView = () => [
    ...(tasted.size ? [shelf()] : []),
    h('div', { class: 'type-grid' }, dictGroups().types.map((group) => {
      const s = statusOf(group);
      return h('a', { class: 'type-card', href: groupHash(group), 'aria-label': groupLabel(group, s) },
        glass(s.done, s.total, 54),
        h('span', { class: 'type-card__text' },
          h('span', { class: 'type-card__name' }, group.label),
          h('span', { class: 'counts' }, count(s.done, s.total, 26), badge(s))));
    })),
  ];

  /* 지역별 */
  const areaLink = (area) => {
    const s = statusOf(area);
    return h('a', { class: 'area', href: groupHash(area), 'aria-label': groupLabel(area, s) },
      glass(s.done, s.total, 28),
      h('span', null, area.label, h('span', { class: 'counts' }, count(s.done, s.total, 18), badge(s))));
  };
  const regionView = () => dictGroups().regions.map((country) => {
    const s = statusOf(country);
    return h('section', { class: 'country' },
      h('a', { class: 'country__head', href: groupHash(country), 'aria-label': groupLabel(country, s) },
        glass(s.done, s.total, 40),
        h('span', { class: 'country__name' }, country.label),
        h('span', { class: 'counts' }, badge(s), count(s.done, s.total, 24)),
        icon('next')),
      country.children.length > 0 && h('div', { class: 'areas' }, country.children.map(areaLink)));
  });

  /* 이름별: 초성 하나만 펼친다 */
  function nameView() {
    const groups = dictGroups().names;
    view.initial ??= groups[0].label;
    // 초성을 고르고 다시 그린 뒤, 눌렀던 자리에 초점을 되돌린다.
    const select = (initial, focusOn) => {
      view.initial = initial;
      body.replaceChildren(...nameView());
      const head = document.getElementById(`initial-${focusOn}`);
      head.focus({ preventScroll: true });
      return head;
    };
    const keys = groups.some((g) => g.label === '기타') ? [...INITIALS, '기타'] : INITIALS;

    return [
      h('div', { class: 'initials', role: 'group', 'aria-label': '초성으로 이동' }, keys.map((initial) => {
        const group = groups.find((g) => g.label === initial);
        if (!group) return h('button', { type: 'button', disabled: true }, initial, h('span', null, '없음'));
        const s = statusOf(group);
        return h('button', {
          type: 'button', 'aria-pressed': String(view.initial === initial), 'aria-label': groupLabel(group, s),
          onclick: () => select(initial, initial).scrollIntoView({ block: 'start' }),
        }, initial, h('span', { class: s.done > 0 && 'some' }, `${s.done}/${s.total}`));
      })),
      h('div', { class: 'name-groups' }, groups.map((group) => {
        const s = statusOf(group);
        const open = view.initial === group.label;
        return h('section', null,
          h('button', {
            type: 'button', class: 'name-head', id: `initial-${group.label}`,
            'aria-expanded': String(open), 'aria-label': groupLabel(group, s),
            onclick: () => select(open ? '' : group.label, group.label).scrollIntoView({ block: 'nearest' }),
          },
          h('span', { class: 'name-head__initial' }, group.label), glass(s.done, s.total, 28),
          h('span', { class: 'counts' }, count(s.done, s.total, 20), badge(s)), icon('chevron')),
          open && dictRows(group.items, tasted));
      })),
    ];
  }

  draw();
  const total = { done: tasted.size, total: dictItems().length };
  return {
    title: '위스키 사전',
    nodes: [
      h('main', { class: 'dict-home' },
        h('div', { class: 'dict-home__title' },
          h('h1', null, '위스키 사전'),
          total.total > 0 && h('p', null,
            h('span', { class: 'sr-only' }, statusText(total)),
            h('span', { 'aria-hidden': 'true' }, '마신 종류 ', count(total.done, total.total, 22)))),
        h('nav', { class: 'segments', 'aria-label': '보는 방법' }, tabs),
        h('label', { class: 'search search--outline' }, icon('search'),
          h('input', {
            type: 'search', value: view.query ?? '', placeholder: '이름, 영문, 초성', 'aria-label': '사전 검색',
            autocomplete: 'off', enterkeyhint: 'search',
            oninput: (event) => { view.query = event.target.value; draw(); },
            onkeydown: (event) => { if (event.key === 'Enter' && !isComposingKey(event)) event.target.blur(); },
          })),
        status, body),
      tabbar('#/dict'),
    ],
  };
}
