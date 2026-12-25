// 지난 기록 비교: 한 위스키의 선호도 흐름과 두 기록.
// 고른 두 기록은 주소(#/compare/<위스키>/<이전>/<이번>)에 있어 뒤로 오거나 새로 열어도 남는다.

import { h, icon } from '../dom.js';
import { changeText, compareTags, gapText, oldestFirst } from '../compare.js';
import { formatDate, formatTime, joinParts } from '../format.js';
import { go, rename } from '../router.js';
import { getPhotos, getTags, getWhisky } from '../store.js';
import { colorName } from '../tags.js';
import { actionbar, returnBar } from '../components/bars.js';
import { bottle } from '../components/bottle.js';
import { photoImg } from '../components/photo-img.js';
import { openPhotos } from '../components/photo-viewer.js';
import { preferenceFlow } from '../components/preference-flow.js';
import { pairMark, pairTrack, trackScale } from '../components/track.js';
import { notFoundScreen } from './simple.js';

const NAMES = { before: '이전', after: '이번' };

// 앞선 기록이 늘 왼쪽(이전)이다. 고른 기록이 없어졌으면 직전과 최근.
function choosePair(tastings, beforeId, afterId) {
  const [a, b] = [beforeId, afterId].map((id) => tastings.findIndex((t) => t.id === id));
  if (a < 0 || b < 0 || a === b) return tastings.slice(-2);
  return [tastings[Math.min(a, b)], tastings[Math.max(a, b)]];
}

export async function compareScreen({ id, before: beforeId, after: afterId }) {
  const [entry, tags] = await Promise.all([getWhisky(id), getTags()]);
  if (!entry) return notFoundScreen('찾는 위스키가 없어요');
  const { whisky } = entry;
  const whiskyHash = `#/whisky/${encodeURIComponent(whisky.id)}`;
  const tastings = oldestFirst(entry.tastings);
  const back = returnBar([whisky.name, whiskyHash]);
  if (tastings.length < 2) {
    return {
      title: '지난 기록 비교',
      nodes: [back, h('main', { class: 'compare' }, h('h1', null, whisky.name),
        h('p', { class: 'field__hint' }, '비교하려면 기록이 두 건 이상 있어야 해요.'))],
    };
  }

  let [before, after] = choosePair(tastings, beforeId, afterId);
  const lost = beforeId && !(tastings.some((t) => t.id === beforeId) && tastings.some((t) => t.id === afterId));
  const photos = await getPhotos(tastings.flatMap((t) => t.photoIds));
  const notice = h('p', { class: 'field__hint', role: 'status' }, lost && '고른 기록이 지워져서 가장 최근 두 기록을 보여 드려요.');
  const flow = h('div');
  const body = h('div');

  /* 기록 고르기 */
  const nameOf = (t) => `${tastings.indexOf(t) + 1}번째, ${joinParts(`${formatDate(t.drankAt)} ${formatTime(t.drankAt)}`, t.place?.name)}`;
  const picker = (kind) => h('select', {
    class: 'input', id: `pick-${kind}`,
    onchange: (event) => {
      const chosen = event.target.value;
      const [first, second] = kind === 'before' ? [chosen, after.id] : [before.id, chosen];
      [before, after] = choosePair(tastings, first, second);
      const swapped = (kind === 'before' ? before : after).id !== chosen;
      notice.textContent = swapped ? '먼저 마신 기록을 이전으로 두었어요.' : '';
      rename(`#/compare/${encodeURIComponent(whisky.id)}/${before.id}/${after.id}`);
      draw();
    },
  }, [...tastings].reverse().map((t) => h('option', { value: t.id }, nameOf(t))));
  const pickers = { before: picker('before'), after: picker('after') };

  function paintPickers() {
    for (const [kind, mine, other] of [['before', before, after], ['after', after, before]]) {
      pickers[kind].value = mine.id;
      [...pickers[kind].options].forEach((option) => { option.disabled = option.value === other.id; });
    }
  }

  /* 나란히 보기 */
  const side = (title, value, { stacked = false } = {}) => {
    const cells = [['before', before], ['after', after]].map(([kind, t]) => [kind, value(t)]);
    return h('section', { class: `pair${stacked ? ' pair--stacked' : ''}` }, h('h3', null, title),
      h('div', { class: 'pair__cells' }, cells.map(([kind, content]) => h('div', null,
        pairMark(kind), h('span', { class: 'sr-only' }, `${NAMES[kind]}: `),
        h('div', null, content || h('span', { class: 'pair__none' }, '안 적음'))))));
  };
  const photoCell = (t) => {
    const mine = t.photoIds.map((key) => photos.get(key)).filter(Boolean);
    if (!mine.length) return h('span', { class: 'pair__none' }, '사진 없음');
    return h('button', { type: 'button', class: 'pair__photo', 'aria-label': `사진 ${mine.length}장 크게 보기`, onclick: () => openPhotos(mine, 0) },
      photoImg(mine[0].thumb), mine.length > 1 && h('span', null, `${mine.length}장`));
  };

  function preferenceText() {
    if (before.preference === null && after.preference === null) return '고른 두 기록 모두 선호도를 안 적었어요.';
    if (before.preference === null) return `고른 두 기록의 선호도: 이전 안 적음, 이번 ${after.preference}`;
    if (after.preference === null) return `고른 두 기록의 선호도: 이전 ${before.preference}, 이번 안 적음`;
    return `고른 두 기록의 선호도: ${changeText(before.preference, after.preference)}`;
  }

  function draw() {
    paintPickers();
    flow.replaceChildren(preferenceFlow(tastings, before, after), h('p', { class: 'compare__pair-preference' }, preferenceText()));
    const groups = compareTags(before, after, tags);
    body.replaceChildren(
      h('section', { class: 'compare__tags' },
        h('h2', null, '태그별 강도'),
        h('p', { class: 'field__hint' }, '얼마나 강했는지만 견줘요. 좋았는지는 위의 선호도에 따로 있어요.'),
        groups.length === 0
          ? h('p', { class: 'compare__empty' }, '두 기록 모두 고른 태그가 없어요.')
          : [trackScale(), groups.map(([name, rows]) => h('section', null,
            h('h3', null, name),
            h('ul', null, rows.map((row) => h('li', { class: 'tag-change' },
              h('p', null, h('span', null, row.name), h('span', null, row.text)), pairTrack(row.before, row.after))))))]),
      h('section', { class: 'compare__sides' },
        h('h2', null, '두 기록 나란히'),
        side('마신 때', (t) => [formatDate(t.drankAt, { weekday: true }), h('br'), formatTime(t.drankAt)]),
        side('장소', (t) => t.place?.name),
        side('색', (t) => t.color && h('span', { class: 'pair__color' }, bottle(null, 'glass', { color: t.color }), colorName(t.color) ?? '알 수 없는 색')),
        side('사진', photoCell),
        side('한줄평', (t) => t.oneLiner, { stacked: true }),
        side('후기', (t) => t.review, { stacked: true })));
  }
  draw();

  return {
    title: `${whisky.name} 비교`,
    nodes: [
      back,
      h('main', { class: 'compare' },
        h('div', { class: 'compare__head' },
          h('h1', null, whisky.name),
          h('p', null, `${tastings.length}번 마심, ${formatDate(tastings[0].drankAt)}부터`)),
        h('section', { class: 'compare__preference' }, h('h2', null, '선호도'), flow),
        h('section', { class: 'compare__pick' },
          h('h2', null, '비교할 두 기록'),
          h('div', { class: 'compare__pickers' }, ['before', 'after'].map((kind) => h('div', { class: 'field' },
            h('label', { for: `pick-${kind}` }, pairMark(kind), NAMES[kind]),
            h('div', { class: 'select' }, pickers[kind], icon('chevron'))))),
          notice),
        body),
      actionbar(h('button', { type: 'button', class: 'btn btn--main', onclick: () => go(`#/record/${encodeURIComponent(whisky.id)}`) }, '다시 기록하기')),
    ],
  };
}
