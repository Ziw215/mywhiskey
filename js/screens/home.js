// My 위스키(마신 위스키): 위스키별로 묶은 선반.

import { h, icon, isComposingKey } from '../dom.js';
import { namesOf } from '../dict.js';
import { formatDate, joinParts, normalize } from '../format.js';
import { getPhotos, getSetting, getTags, listDrunk, setSetting } from '../store.js';
import { tagName } from '../tags.js';
import { bottle } from '../components/bottle.js';
import { coverPhoto } from '../components/photo-img.js';
import { preferenceLabel } from '../components/preference.js';
import { topTagNames } from '../components/tag-list.js';
import { tabbar } from '../components/bars.js';

const SORTS = {
  recent: ['최근순', () => 0], // listDrunk가 이미 최근순
  preference: ['선호도순', (a, b) => (b.preference ?? 0) - (a.preference ?? 0)], // 미입력은 맨 뒤
  name: ['이름순', (a, b) => a.whisky.name.localeCompare(b.whisky.name, 'ko', { numeric: true })],
};

let query = ''; // 상세에 다녀와도 검색어가 남는다

function matches(entry, tags) {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  const fields = [
    ...namesOf(entry.whisky),
    ...entry.tastings.flatMap((t) => [t.place?.name, t.oneLiner, t.review, ...t.tags.map(({ tagId }) => tagName(tags, tagId))]),
  ].map(normalize);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}

function row({ whisky, tastings, preference }, tags, photos) {
  const latest = tastings[0];
  // 대표 태그. 태그를 남긴 적이 없으면 한줄평
  const line = topTagNames(tastings, tags).join(', ') || latest.oneLiner;
  const drawing = () => bottle(whisky, 'glass', { color: tastings.find((t) => t.color)?.color });
  const photo = photos.get(latest.photoIds[0]);
  return h('li', { class: 'shelf__item' },
    photo ? coverPhoto(photo, 'shelf', drawing) : drawing(),
    h('div', { class: 'shelf__text' },
      h('h2', null, h('a', { href: `#/whisky/${encodeURIComponent(whisky.id)}` }, whisky.name)),
      h('p', { class: 'shelf__count' }, `${tastings.length}번 마심`),
      h('p', { class: 'shelf__when' }, joinParts(formatDate(latest.drankAt), latest.place?.name)),
      line && h('p', { class: 'shelf__line' }, line)),
    preferenceLabel(preference));
}

const emptyState = () => h('div', { class: 'notice' },
  h('div', { class: 'notice__shelf' }, bottle(null, 'glass')),
  h('h2', null, '아직 남긴 기록이 없어요'),
  h('p', null, '한 잔 마셨다면 이름부터 적어 보세요. 나머지는 나중에 채워도 됩니다.'),
  h('a', { class: 'btn btn--main', href: '#/record' }, '첫 기록 남기기'));

const noResult = () => h('div', { class: 'notice' },
  h('h2', null, '찾는 기록이 없어요'),
  h('p', null, '이름, 태그, 장소, 한줄평, 후기에서 찾았어요. 다른 말로 찾아보세요.'));

export async function homeScreen() {
  const [drunk, tags, savedSort] = await Promise.all([listDrunk(), getTags(), getSetting('homeSort', 'recent')]);
  const photos = await getPhotos(drunk.map((entry) => entry.tastings[0].photoIds[0]).filter(Boolean));
  let sort = SORTS[savedSort] ? savedSort : 'recent';
  const total = drunk.reduce((sum, entry) => sum + entry.tastings.length, 0);

  const results = h('div');
  const status = h('p', { class: 'sr-only', role: 'status' });
  const draw = () => {
    const shown = drunk.filter((entry) => matches(entry, tags)).sort(SORTS[sort][1]);
    status.textContent = query.trim() ? `검색 결과 ${shown.length}종류` : '';
    results.replaceChildren(shown.length ? h('ul', { class: 'shelf' }, shown.map((entry) => row(entry, tags, photos))) : noResult());
  };

  const tools = () => h('div', { class: 'home__tools' },
    h('label', { class: 'search' }, icon('search'),
      h('input', {
        type: 'search', value: query, placeholder: '이름, 태그, 장소', 'aria-label': 'My 위스키 검색',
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
    title: 'My 위스키',
    nodes: [
      h('main', null,
        h('div', { class: 'home__head' },
          h('div', { class: 'home__title' },
            h('h1', null, 'My 위스키'),
            drunk.length > 0 && h('p', null, `${drunk.length}종류, ${total}번 기록`)),
          drunk.length > 0 && tools(),
          drunk.length > 1 && h('a', { class: 'text-btn home__versus', href: '#/versus' }, '위스키끼리 비교하기', icon('next'))),
        status,
        drunk.length ? results : emptyState()),
      tabbar('#/'),
    ],
  };
}
