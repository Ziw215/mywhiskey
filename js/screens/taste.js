// 취향: 선호도와 태그를 견주어 정리한다. 계산은 js/taste.js.

import { h, icon } from '../dom.js';
import { allDetails, dictItems } from '../dict.js';
import { josa } from '../format.js';
import { viewState } from '../router.js';
import { getTags, listDrunk } from '../store.js';
import { MIN_WHISKIES, readTaste, recommend } from '../taste.js';
import { tabbar } from '../components/bars.js';
import { bottleShape, bottleSpot } from '../components/bottle.js';
import { preferenceLabel } from '../components/preference.js';
import { averageLabel, oneDecimal, tasteShelf } from '../components/taste-shelf.js';

const ROWS = 5; // 한 구역에 먼저 보일 태그 수
const NAMES = 6; // 선반 아래에 적을 위스키 수

const page = (...body) => ({
  title: '취향',
  nodes: [h('main', { class: 'taste' }, h('h1', null, '취향'), body), tabbar('#/taste')],
});

function basis(entries) {
  const rest = entries.length - NAMES;
  return entries.slice(0, NAMES).map((e) => `${e.whisky.name} ${e.preference}`).join(', ') + (rest > 0 ? ` 외 ${rest}종` : '');
}

/* ---------- 기록이 모자랄 때 ---------- */

const recordLink = () => h('a', { class: 'btn taste__record', href: '#/record' }, '위스키 기록하기');

function emptySpots(entries) {
  const spots = Array.from({ length: MIN_WHISKIES }, (_, i) => entries[i] ?? null);
  return h('div', { class: 'five', 'aria-hidden': 'true' },
    h('div', { class: 'five__shelf' }, spots.map((e) => (e ? bottleSpot(e.whisky.dictId ?? e.whisky.id, true, 'five') : h('span', { class: 'spot spot--five spot--empty' })))),
    entries.length > 0 && h('div', { class: 'five__labels' }, spots.map((e) => h('span', null, e && (
      preferenceLabel(e.preference, { small: true }) ?? h('span', { class: 'five__unknown' }, '?'))))));
}

function notYet(taste) {
  const { drunk, rated, unrated } = taste;
  if (!drunk.length) {
    return page(emptySpots([]),
      h('h2', { class: 'taste__lead' }, '다섯 종부터 정리해 드려요'),
      h('p', null, '위스키마다 느낀 태그와 선호도를 남기면, 마음에 든 술에 어떤 향과 맛이 있었는지 여기에 모여요.'),
      h('p', null, '예전에 마신 술을 떠올려 적어도 돼요.'),
      recordLink());
  }
  const together = taste.few.concat(taste.liked, taste.split, taste.disliked, taste.even)
    .sort((a, b) => b.count - a.count || b.diff - a.diff).slice(0, 3);
  return page(emptySpots([...rated, ...unrated]),
    h('h2', { class: 'taste__lead' }, '아직은 취향을 말하기 일러요'),
    h('p', null, unrated.length
      ? `${drunk.length}종을 기록했고 그중 ${rated.length}종에 선호도가 있어요. 선호도가 있는 술이 다섯 종이 되면 정리해 드려요.`
      : `${rated.length}종에 선호도를 남겼어요. 다섯 종이 되면 정리해 드려요. 예전에 마신 술을 떠올려 적어도 돼요.`),
    unrated.length
      ? h('div', { class: 'to-rate' }, unrated.slice(0, 3).map(({ whisky, tastings }) =>
        h('a', { href: `#/tasting/${encodeURIComponent(tastings[0].id)}/edit` },
          h('span', null, h('b', null, whisky.name), '에 선호도 남기기', h('span', null, '마음에 든 정도만 고르면 돼요')), icon('next'))))
      : recordLink(),
    together.length > 0 && h('section', null,
      h('h2', null, '지금까지 함께 나온 것'),
      together.map(({ tag, count, entries }) => h('div', { class: 'taste-row' },
        h('h3', { class: 'taste-row__name' }, tag.name),
        h('p', { class: 'taste-row__note' }, count === rated.length ? `선호도를 남긴 ${count}종 모두에서 느꼈어요. ` : `${count}종에서 느꼈어요. `, `${count}종뿐이라 우연일 수 있어요.`),
        tasteShelf(entries, null),
        h('p', { class: 'taste-row__basis' }, `선호도: ${basis(entries)}`)))));
}

/* ---------- 정리한 취향 ---------- */

function tagRow({ tag, count, mean, entries, split, high, low }, myMean) {
  const note = split ? `${count}종에서 느꼈고 선호도가 ${low}에서 ${high}까지 갈렸어요` : `${count}종에서 느꼈어요`;
  return h('li', null, h('a', {
    class: 'taste-row',
    href: `#/taste/tag/${encodeURIComponent(tag.id)}`,
    'aria-label': `${tag.name}, ${count}종, 평균 ${oneDecimal(mean)}, 내 평균 ${oneDecimal(myMean)}${split ? `, 선호도가 ${low}에서 ${high}까지 갈림` : ''}. ${basis(entries)}`,
  },
  h('span', { class: 'taste-row__head' },
    h('span', null, h('span', { class: 'taste-row__name' }, tag.name, icon('next')), h('span', { class: 'taste-row__note' }, note)),
    averageLabel(mean)),
  tasteShelf(entries, myMean),
  h('span', { class: 'taste-row__basis' }, basis(entries))));
}

// 태그가 많으면 앞의 것만 먼저 보여 준다. 펼친 상태는 뒤로 와도 남는다.
function tagSection(key, title, rows, myMean) {
  if (!rows.length) return null;
  const view = viewState();
  const all = rows.map((row) => tagRow(row, myMean));
  const list = h('ul');
  const more = h('button', { type: 'button', class: 'text-btn', onclick: () => {
    view[key] = true;
    draw();
    all[ROWS].querySelector('a').focus({ preventScroll: true });
  } }, `${rows.length - ROWS}개 더 보기`);
  function draw() {
    list.replaceChildren(...(view[key] ? all : all.slice(0, ROWS)));
    more.hidden = view[key] || rows.length <= ROWS;
  }
  draw();
  return h('section', null, h('h2', null, title), list, more);
}

function nextSection({ picks }) {
  if (!picks.length) return null;
  const [{ item, liked }] = picks;
  const [{ tag, entries }] = liked;
  return h('section', null,
    h('h2', null, '다음 한 잔'),
    h('p', { class: 'taste__sub' }, '안 마셔 본 위스키 중에서 골랐어요.'),
    h('a', { class: 'next-teaser', href: '#/taste/next' },
      bottleSpot(item.id, false, 'teaser'),
      h('span', null,
        h('span', { class: 'next-teaser__name' }, item.name), ' ',
        h('span', { class: 'next-teaser__why' }, `${entries[0].whisky.name}에서 좋아한 ${josa(tag.name, '이', '가')} 있어요`), ' ',
        h('span', { class: 'next-teaser__more' }, `추천 ${picks.length}종과 이유 보기`, icon('next')))));
}

function groupSection(taste) {
  const view = viewState();
  const list = h('ul');
  const hint = h('p', { class: 'taste__small' }, '점선은 3종이 안 돼서 아직 참고만 할 평균이에요.');
  const options = [['types', '종류', '종류를 안 적은 술'], ['regions', '지역', '지역을 안 적은 술']];
  const buttons = options.map(([key, text]) => h('button', { type: 'button', onclick: () => { view.group = key; draw(); } }, text));
  function draw() {
    const [key, , blank] = options.find(([k]) => k === view.group) ?? options[0];
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === key)));
    list.replaceChildren(...taste[key].map(({ name, count, mean, entries, sure }) => h('li', { class: 'taste-group' },
      h('div', null,
        h('p', null, name ?? blank, ' ', h('span', null, `${count}종`)),
        tasteShelf(entries, taste.mean, 'group')),
      averageLabel(mean, { sure }))));
    hint.hidden = taste[key].every(({ sure }) => sure);
  }
  draw();
  return h('section', null, h('h2', null, '종류와 지역'),
    h('div', { class: 'segments segments--two', role: 'group', 'aria-label': '묶는 기준' }, buttons), list, hint);
}

function earlySection({ even, few }) {
  const list = (rows) => rows.slice(0, 5).map(({ tag }) => tag.name).join(', ') + (rows.length > 5 ? ` 외 ${rows.length - 5}개` : '');
  const topic = (rows) => (rows.length > 5 ? `${list(rows)}는` : josa(list(rows), '은', '는'));
  const counts = even.map((t) => t.count);
  const range = Math.min(...counts) === Math.max(...counts) ? `${counts[0]}종` : `${Math.min(...counts)}~${Math.max(...counts)}종`;
  if (!even.length && !few.length) return null;
  return h('section', null, h('h2', null, '아직 말하기 이른 것'),
    even.length > 0 && h('p', null, `${topic(even)} ${range}에서 느꼈지만 선호도가 내 평균과 비슷했어요.`),
    few.length > 0 && h('p', null, `${topic(few)} 아직 2종뿐이에요.`));
}

export async function tasteScreen() {
  const [drunk, tags, details] = await Promise.all([listDrunk(), getTags(), allDetails()]);
  const taste = readTaste(drunk, tags);
  if (!taste.ready) return notYet(taste);
  const { rated, unrated, liked, split, disliked, mean } = taste;
  const judged = liked.length + split.length + disliked.length > 0;
  return page(
    h('p', { class: 'taste__sub' }, `선호도를 남긴 ${rated.length}종으로 정리했어요.`,
      unrated.length > 0 && ` 선호도가 없는 ${unrated.length}종은 뺐어요.`),
    h('p', { class: 'taste__legend' }, h('span', { 'aria-hidden': 'true' }, bottleShape('glenfiddich-12')), '한 병이 마신 위스키 한 종이고, 오른쪽일수록 마음에 든 술이에요.'),
    !judged && h('section', null, h('p', null, '아직 뚜렷하게 갈리는 향과 맛이 없어요.')),
    tagSection('liked', '마음에 들었던 향과 맛', liked, mean),
    nextSection(recommend(taste, dictItems(), details)),
    tagSection('split', '좋을 때와 아닐 때가 있던 것', split, mean),
    tagSection('disliked', '덜 맞았던 것', disliked, mean),
    groupSection(taste),
    earlySection(taste));
}
