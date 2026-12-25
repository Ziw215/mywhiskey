// 서로 다른 위스키 2~4개를 고르고(#/versus) 견준다(#/versus/<id>,<id>…). 각 위스키의 가장 최근 기록을 쓴다.

import { h, icon } from '../dom.js';
import { nameMatcher, namesOf } from '../dict.js';
import { byCategory, sharedTags } from '../compare.js';
import { formatDate, formatInfo, joinParts } from '../format.js';
import { cameFrom, go, viewState } from '../router.js';
import { getTags, listDrunk } from '../store.js';
import { colorName, tagName } from '../tags.js';
import { actionbar, returnBar } from '../components/bars.js';
import { facts } from '../components/facts.js';
import { LETTERS, trackScale, whiskyMark, whiskyTrack } from '../components/track.js';

const MIN = 2;
const MAX = 4;

const idsIn = (hash) => (hash?.startsWith('#/versus/') ? decodeURIComponent(hash.slice('#/versus/'.length)).split(',') : []);

/* ---------- 고르기 ---------- */

export async function versusPickScreen() {
  const drunk = await listDrunk();
  const view = viewState(); // { picked, query }: 뒤로 오면 되살린다
  view.picked ??= idsIn(cameFrom());
  view.picked = view.picked.filter((id) => drunk.some(({ whisky }) => whisky.id === id)).slice(0, MAX);

  const list = h('ul', { class: 'versus-pick' });
  const status = h('p', { class: 'versus-pick__status', role: 'status' });
  const run = h('button', {
    type: 'button', class: 'btn btn--main', onclick: () => go(`#/versus/${encodeURIComponent(view.picked.join(','))}`),
  }, '비교하기');

  const row = ({ whisky, tastings }) => {
    const box = h('input', {
      type: 'checkbox', value: whisky.id, checked: view.picked.includes(whisky.id),
      onchange: () => {
        view.picked = box.checked ? [...view.picked, whisky.id] : view.picked.filter((id) => id !== whisky.id);
        paint();
      },
    });
    return h('li', null, h('label', null, box,
      h('span', null, whisky.name, h('span', null, joinParts(`최근 ${formatDate(tastings[0].drankAt)}`, `태그 ${tastings[0].tags.length}개`)))));
  };

  function paint() {
    const full = view.picked.length >= MAX;
    list.querySelectorAll('input').forEach((box) => { box.disabled = full && !box.checked; });
    run.disabled = view.picked.length < MIN;
    status.textContent = `${view.picked.length}개 고름${full ? ', 네 개까지 고를 수 있어요' : view.picked.length < MIN ? ', 두 개부터 비교할 수 있어요' : ''}`;
  }
  function draw() {
    const matches = nameMatcher(view.query ?? '');
    // 고른 것은 찾는 말과 달라도 남겨 둔다
    const shown = drunk.filter(({ whisky }) => view.picked.includes(whisky.id) || matches(namesOf(whisky)));
    list.replaceChildren(...shown.map(row));
    paint();
  }
  draw();

  return {
    title: '비교할 위스키',
    nodes: [
      returnBar(['마신 위스키', '#/']),
      h('main', { class: 'compare' },
        h('div', { class: 'compare__head' },
          h('h1', null, '비교할 위스키'),
          h('p', null, '마신 위스키 가운데 두 개에서 네 개를 골라 주세요.')),
        drunk.length < MIN
          ? h('p', { class: 'compare__empty' }, '비교하려면 마신 위스키가 두 종류 이상 있어야 해요.')
          : [h('label', { class: 'search search--outline' }, icon('search'), h('input', {
            type: 'search', value: view.query ?? '', placeholder: '이름, 영문, 초성', 'aria-label': '마신 위스키 찾기', autocomplete: 'off',
            oninput: (event) => { view.query = event.target.value; draw(); },
          })), list]),
      actionbar([status, run]),
    ],
  };
}

/* ---------- 견주기 ---------- */

export async function versusScreen({ ids }) {
  const [drunk, tags] = await Promise.all([listDrunk(), getTags()]);
  const wanted = [...new Set(ids.split(','))];
  const entries = wanted.map((id) => drunk.find(({ whisky }) => whisky.id === id)).filter(Boolean).slice(0, MAX);
  const missing = wanted.length > entries.length && wanted.length <= MAX;
  const back = returnBar(['비교할 위스키', '#/versus']);
  if (entries.length < MIN) {
    return {
      title: '위스키 비교',
      nodes: [back, h('main', { class: 'compare' }, h('h1', null, '위스키 비교'),
        h('p', { class: 'compare__empty' }, '기록이 지워져서 비교할 위스키가 두 개보다 적어요.'),
        h('a', { class: 'btn', href: '#/versus' }, '위스키 고르기'))],
    };
  }

  const tastings = entries.map((entry) => entry.tastings[0]);
  const nameOf = (i) => [whiskyMark(i), h('span', { class: 'sr-only' }, entries[i].whisky.name)];
  // 위스키마다 한 줄. 줄 앞의 모양과 글자가 어느 위스키인지 알려 준다.
  const eachWhisky = (cell) => h('ul', { class: 'versus' }, entries.map((_, i) => h('li', null, nameOf(i), cell(i))));

  const shared = sharedTags(tastings, tags);
  const categories = byCategory(tastings, tags);
  const intensity = (pick, i) => [
    whiskyTrack(i, pick?.intensity ?? null),
    h('span', { class: `versus__value${pick ? '' : ' pair__none'}` }, !pick ? '안 고름' : pick.intensity ?? '세기 안 적음'),
  ];
  const listed = (list) => (list.length === 0
    ? h('span', { class: 'pair__none' }, '안 고름')
    : h('span', null, list.map(({ tagId, intensity: n }) => `${tagName(tags, tagId)}${n === null ? '' : ` ${n}`}`).join(', ')));

  return {
    title: '위스키 비교',
    nodes: [
      back,
      h('main', { class: 'compare' },
        h('div', { class: 'compare__head' },
          h('h1', null, '위스키 비교'),
          h('p', null, '각 위스키의 가장 최근 기록 기준이에요.'),
          missing && h('p', { class: 'field__hint', role: 'status' }, '기록이 지워진 위스키는 뺐어요.')),
        h('ul', { class: 'versus-names' }, entries.map(({ whisky }, i) => h('li', null, whiskyMark(i),
          h('a', { href: `#/tasting/${tastings[i].id}` }, h('span', { class: 'sr-only' }, `${LETTERS[i]}, `), whisky.name,
            h('span', null, joinParts(formatDate(tastings[i].drankAt), tastings[i].place?.name)))))),
        h('section', { class: 'compare__preference' }, h('h2', null, '선호도'),
          eachWhisky((i) => (tastings[i].preference === null
            ? h('span', { class: 'pair__none' }, '안 적음')
            : h('span', { class: 'label flow__label versus__label' }, String(tastings[i].preference))))),
        h('section', { class: 'compare__tags' },
          h('h2', null, '함께 고른 태그의 강도'),
          h('p', { class: 'field__hint' }, '얼마나 강했는지만 견줘요. 좋았는지는 위의 선호도에 따로 있어요.'),
          shared.length === 0
            ? h('p', { class: 'compare__empty' }, categories.length ? '똑같이 고른 태그는 없어요. 아래에서 큰 갈래로 견줘 보세요.' : '이 기록들에는 고른 태그가 없어요.')
            : [trackScale(), shared.map(([name, rows]) => h('section', null, h('h3', null, name),
              rows.map((row) => h('div', { class: 'versus__tag' }, h('h4', null, row.name), eachWhisky((i) => intensity(row.picks[i], i))))))]),
        categories.length > 0 && h('section', { class: 'compare__sides' },
          h('h2', null, '큰 갈래로 보기'),
          h('p', { class: 'field__hint' }, '각 위스키에서 고른 모든 태그예요. 숫자는 강도이고, 없으면 세기를 안 적은 거예요.'),
          categories.map(({ category, name, picks }) => h('section', { class: 'pair' },
            h('h3', null, category && icon(category), name), eachWhisky((i) => listed(picks[i]))))),
        h('section', { class: 'compare__sides' },
          h('h2', null, '기록'),
          entries.map(({ whisky }, i) => h('section', { class: 'pair versus__record' }, h('h3', null, whiskyMark(i), whisky.name),
            tastings[i].oneLiner && h('p', null, `“${tastings[i].oneLiner}”`),
            facts([['정보', formatInfo(whisky)], ['색', colorName(tastings[i].color)]]))))),
      actionbar(h('a', { class: 'btn', href: '#/versus' }, '위스키 다시 고르기')),
    ],
  };
}
