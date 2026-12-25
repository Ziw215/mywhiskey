// 마신 위스키: 위스키별로 묶은 선반.

import { h, icon, isComposingKey } from '../dom.js';
import { namesOf } from '../dict.js';
import { formatDate, joinParts, normalize } from '../format.js';
import { getSetting, listDrunk, setSetting } from '../store.js';
import { bottle } from '../components/bottle.js';
import { preferenceLabel } from '../components/preference.js';
import { tabbar } from '../components/bars.js';

const SORTS = {
  recent: ['최근순', () => 0], // listDrunk가 이미 최근순
  preference: ['선호도순', (a, b) => (b.preference ?? 0) - (a.preference ?? 0)], // 미입력은 맨 뒤
  name: ['이름순', (a, b) => a.whisky.name.localeCompare(b.whisky.name, 'ko', { numeric: true })],
};

let query = ''; // 상세에 다녀와도 검색어가 남는다

function matches(entry) {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  const fields = [
    ...namesOf(entry.whisky),
    ...entry.tastings.flatMap((t) => [t.place?.name, t.oneLiner]),
  ].map(normalize);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}

function row({ whisky, tastings, preference }) {
  const latest = tastings[0];
  return h('li', { class: 'shelf__item' },
    bottle(whisky, 'glass', { color: latest.color }),
    h('div', { class: 'shelf__text' },
      h('h2', null, h('a', { href: `#/whisky/${encodeURIComponent(whisky.id)}` }, whisky.name)),
      h('p', { class: 'shelf__count' }, `${tastings.length}번 마심`),
      h('p', { class: 'shelf__when' }, joinParts(formatDate(latest.drankAt), latest.place?.name)),
      latest.oneLiner && h('p', { class: 'shelf__line' }, latest.oneLiner)),
    preferenceLabel(preference));
}

const emptyState = () => h('div', { class: 'notice' },
  h('div', { class: 'notice__shelf' }, bottle(null, 'glass')),
  h('h2', null, '아직 남긴 기록이 없어요'),
  h('p', null, '한 잔 마셨다면 이름부터 적어 보세요. 나머지는 나중에 채워도 됩니다.'),
  h('a', { class: 'btn btn--main', href: '#/record' }, '첫 기록 남기기'));

const noResult = () => h('div', { class: 'notice' },
  h('h2', null, '찾는 기록이 없어요'),
  h('p', null, '이름, 장소, 한줄평에서 찾았어요. 다른 말로 찾아보세요.'));

export async function homeScreen() {
  const [drunk, savedSort] = await Promise.all([listDrunk(), getSetting('homeSort', 'recent')]);
  let sort = SORTS[savedSort] ? savedSort : 'recent';
  const total = drunk.reduce((sum, entry) => sum + entry.tastings.length, 0);

  const results = h('div');
  const status = h('p', { class: 'sr-only', role: 'status' });
  const draw = () => {
    const shown = drunk.filter(matches).sort(SORTS[sort][1]);
    status.textContent = query.trim() ? `검색 결과 ${shown.length}종류` : '';
    results.replaceChildren(shown.length ? h('ul', { class: 'shelf' }, shown.map(row)) : noResult());
  };

  const tools = () => h('div', { class: 'home__tools' },
    h('label', { class: 'search' }, icon('search'),
      h('input', {
        type: 'search', value: query, placeholder: '이름, 장소, 한줄평', 'aria-label': '마신 위스키 검색',
        autocomplete: 'off', enterkeyhint: 'search',
        oninput: (event) => { query = event.target.value; draw(); },
        onkeydown: (event) => { if (event.key === 'Enter' && !isComposingKey(event)) event.target.blur(); },
      })),
    h('div', { class: 'select' },
      h('select', {
        'aria-label': '정렬',
        onchange: (event) => {
          sort = event.target.value;
          setSetting('homeSort', sort).catch(() => {}); // 못 외워도 정렬은 된다
          draw();
        },
      }, Object.entries(SORTS).map(([key, [text]]) => h('option', { value: key, selected: key === sort }, text))),
      icon('chevron')));

  if (drunk.length) draw();
  else query = '';

  return {
    title: '마신 위스키',
    nodes: [
      h('main', null,
        h('div', { class: 'home__head' },
          h('div', { class: 'home__title' },
            h('h1', null, '마신 위스키'),
            drunk.length > 0 && h('p', null, `${drunk.length}종류, ${total}번 기록`)),
          drunk.length > 0 && tools()),
        status,
        drunk.length ? results : emptyState()),
      tabbar('#/'),
    ],
  };
}
