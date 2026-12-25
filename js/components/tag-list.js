// 기록한 태그와 강도 보여 주기.

import { h } from '../dom.js';
import { PARTS, strongestFirst, tagName } from '../tags.js';

// tags: tagMap(). 강도를 안 고른 태그는 이름만 적는다.
export const tagList = (tastingTags, tags) =>
  h('ul', { class: 'tag-list' }, strongestFirst(tastingTags).map(({ tagId, intensity }) => h('li', null,
    tagName(tags, tagId),
    intensity !== null && [' ', h('span', { class: 'sr-only' }, '강도 '), h('b', null, String(intensity))])));

// 향, 맛, 피니시, 내 태그로 나눈 [이름, 목록] 줄. facts()에 넣는다.
export function tagFacts(tastingTags, tags) {
  const partOf = ({ tagId }) => tags.get(tagId)?.part ?? null;
  return [...PARTS, [null, '내 태그']].map(([part, name]) => {
    const mine = tastingTags.filter((t) => partOf(t) === part);
    return [name, mine.length > 0 && tagList(mine, tags)];
  });
}

// 대표 태그 이름: 가장 최근에 태그를 남긴 기록에서 강도 높은 순으로 셋까지
export function topTagNames(tastings, tags, max = 3) {
  const latest = tastings.find((t) => t.tags.length > 0);
  return latest ? strongestFirst(latest.tags).slice(0, max).map((t) => tagName(tags, t.tagId)) : [];
}
