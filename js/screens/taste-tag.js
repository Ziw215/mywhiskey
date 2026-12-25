// 취향에서 태그 하나를 눌렀을 때: 그 태그를 고른 기록들.

import { h } from '../dom.js';
import { formatDate, joinParts } from '../format.js';
import { getTags, listDrunk } from '../store.js';
import { readTaste } from '../taste.js';
import { returnBar, tabbar } from '../components/bars.js';
import { bottleSpot } from '../components/bottle.js';
import { preferenceLabel } from '../components/preference.js';
import { averageLabel, oneDecimal, tasteShelf } from '../components/taste-shelf.js';
import { notFoundScreen } from './simple.js';

const NOUN = { nose: '향을 느낀', palate: '맛을 느낀', finish: '여운을 느낀' };

function sentence({ verdict, count, split, high, low }, mean) {
  const start = `${count}종에서 느꼈고, `;
  const average = `내 평균 ${oneDecimal(mean)}`;
  if (verdict === 'few') return `아직 ${count}종에서만 느껴서 좋아하는지 말하기 일러요.`;
  if (verdict === 'liked') return `${start}이 술들의 평균이 ${average}보다 높아요.${split ? ` 다만 선호도는 ${low}에서 ${high}까지 갈렸어요.` : ''}`;
  if (verdict === 'split') return `${start}선호도는 ${low}에서 ${high}까지 갈렸어요. 아직은 좋아한다고도, 안 맞는다고도 하기 어려워요.`;
  if (verdict === 'disliked') return `${start}이 술들의 평균이 ${average}보다 낮아요.`;
  return `${start}이 술들의 평균이 ${average}과 비슷해요.`;
}

const strength = (value) => h('span', { class: 'strength' }, '강도 ',
  h('span', { class: 'strength__cells', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { class: i < value && 'on' }))),
  h('b', null, String(value)));

// 한 위스키의 기록들. 평균에 넣은 선호도(가장 최근에 매긴 것)만 라벨로 보인다.
function records({ whisky, tastings }, tagId) {
  const used = tastings.find((t) => t.preference !== null);
  const pick = (t) => t.tags.find((x) => x.tagId === tagId);
  return tastings.filter((t) => pick(t) || t === used).map((t, i) => h('li', null,
    h('a', { class: 'tag-record', href: `#/tasting/${encodeURIComponent(t.id)}` },
      i === 0 ? bottleSpot(whisky.dictId ?? whisky.id, true, 'small') : h('span'),
      h('span', { class: 'tag-record__text' },
        h('span', { class: i === 0 ? 'tag-record__name' : 'tag-record__again' }, i === 0 ? whisky.name : '같은 술의 지난 기록'), ' ',
        h('span', { class: 'tag-record__when' }, joinParts(formatDate(t.drankAt), t.place?.name)), ' ',
        !pick(t) ? h('span', { class: 'strength' }, '이 기록에서는 안 고름')
          : pick(t).intensity === null ? h('span', { class: 'strength' }, '세기 안 적음') : strength(pick(t).intensity)), ' ',
      t === used ? preferenceLabel(t.preference)
        : h('span', { class: 'tag-record__other' }, '선호도 ', h('span', { class: t.preference === null && 'none' }, t.preference === null ? '안 적음' : String(t.preference))))));
}

export async function tasteTagScreen({ id }) {
  const [drunk, tags] = await Promise.all([listDrunk(), getTags()]);
  const tag = tags.get(id);
  const taste = readTaste(drunk, tags);
  const found = taste.tags.find((t) => t.tag.id === id);
  const has = ({ tastings }) => tastings.some((t) => t.tags.some(({ tagId }) => tagId === id));
  const unrated = taste.unrated.filter(has);
  if (!tag || (!found && !unrated.length)) return notFoundScreen('이 태그를 고른 기록이 없어요');
  return {
    title: tag.name,
    nodes: [
      returnBar(['취향', '#/taste']),
      h('main', { class: 'taste taste--sub' },
        h('div', { class: 'taste__title' },
          h('div', null, h('h1', null, tag.name), h('p', { class: 'taste__sub' }, tag.example ?? '내가 추가한 태그')),
          found && averageLabel(found.mean, { sure: found.verdict !== 'few' })),
        found && h('p', { class: 'taste__sentence' }, sentence(found, taste.mean)),
        found && tasteShelf(found.entries, taste.mean, 'large'),
        h('section', null,
          h('h2', null, `이 ${NOUN[tag.part] ?? '태그를 고른'} 기록`),
          h('p', { class: 'taste__sub' }, '강도는 얼마나 강했는지, 선호도는 술이 얼마나 마음에 들었는지예요.'),
          h('ul', { class: 'tag-records' }, [...(found?.entries ?? []), ...unrated].map((entry) => records(entry, id))),
          h('p', { class: 'taste__small' }, '여러 번 마신 술은 가장 최근 선호도 하나만 평균에 넣어요.',
            unrated.length > 0 && ' 선호도를 안 적은 술은 평균에 넣지 않았어요.'))),
      tabbar('#/taste'),
    ],
  };
}
