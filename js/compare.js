// 기록 비교의 계산. 화면은 screens/compare.js(한 위스키의 두 기록)와 screens/versus.js(서로 다른 위스키).
//
// 강도를 안 적은 태그(null)와 안 고른 태그는 0이 아니다. 숫자가 둘 다 있을 때만 차이를 셈한다.
// 선호도와 강도는 함께 셈하지 않는다. 왜 달라졌는지는 알 수 없으므로 말하지 않는다.

import { CATEGORIES, PARTS, strongestFirst, tagName } from './tags.js';

const MY_TAGS = '내 태그';

// 오래된 순. 마신 시각이 같으면 먼저 적은 것이 앞이다.
export const oldestFirst = (tastings) => [...tastings].sort((a, b) =>
  a.drankAt.at.localeCompare(b.drankAt.at) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

const days = (tasting) => Math.floor((Date.parse(tasting.drankAt.at) + tasting.drankAt.offsetMinutes * 60000) / 86400000);

// 두 기록 사이: '52일 뒤', '같은 날'
export function gapText(before, after) {
  const gap = days(after) - days(before);
  return gap <= 0 ? '같은 날' : `${gap}일 뒤`;
}

export const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`);

// '7에서 8, +1' / '7 그대로'
export const changeText = (before, after) => (before === after ? `${after} 그대로` : `${before}에서 ${after}, ${signed(after - before)}`);

function describe(before, after) {
  if (!before) return after.intensity === null ? '이번에 새로 느낌, 세기 안 적음' : `${after.intensity}, 이번에 새로 느낌`;
  if (!after) return before.intensity === null ? '이번엔 안 고름, 이전 세기 안 적음' : `이전 ${before.intensity}, 이번엔 안 고름`;
  if (before.intensity !== null && after.intensity !== null) return changeText(before.intensity, after.intensity);
  if (before.intensity === null && after.intensity === null) return '둘 다 세기 안 적음';
  return before.intensity === null ? `이전 세기 안 적음, 이번 ${after.intensity}` : `이전 ${before.intensity}, 이번 세기 안 적음`;
}

// 변화가 큰 순: 숫자가 달라진 것(차이 큰 순), 한쪽에만 있는 것, 세기를 모르는 것, 그대로인 것
function rank({ before, after }) {
  if (!before || !after) return 1;
  if (before.intensity === null || after.intensity === null) return 0.5;
  return Math.abs(after.intensity - before.intensity) * 10;
}

// [[이름, 줄들]]. 줄 = { tagId, name, before, after(강도 또는 null), text }
export function compareTags(before, after, tags) {
  const find = (tasting, id) => tasting.tags.find((t) => t.tagId === id);
  const ids = [...new Set([...after.tags, ...before.tags].map((t) => t.tagId))];
  const rows = ids.map((id) => {
    const pair = { before: find(before, id), after: find(after, id) };
    return {
      tagId: id, name: tagName(tags, id), part: tags.get(id)?.part ?? null, rank: rank(pair), text: describe(pair.before, pair.after),
      before: pair.before?.intensity ?? null, after: pair.after?.intensity ?? null,
    };
  }).sort((a, b) => b.rank - a.rank);
  return [...PARTS, [null, MY_TAGS]]
    .map(([part, name]) => [name, rows.filter((row) => row.part === part)])
    .filter(([, list]) => list.length > 0);
}

// 둘 이상의 위스키가 함께 고른 태그: [[이름, [{ tagId, name, picks }]]]. picks는 위스키 순서의 { intensity } 또는 null
export function sharedTags(tastings, tags) {
  const ids = [...new Set(tastings.flatMap((t) => t.tags.map((x) => x.tagId)))];
  const rows = ids.map((id) => ({
    tagId: id, name: tagName(tags, id), part: tags.get(id)?.part ?? null,
    picks: tastings.map((t) => t.tags.find((x) => x.tagId === id) ?? null),
  })).filter((row) => row.picks.filter(Boolean).length > 1);
  const count = (row) => row.picks.filter(Boolean).length;
  return [...PARTS, [null, MY_TAGS]]
    .map(([part, name]) => [name, rows.filter((row) => row.part === part).sort((a, b) => count(b) - count(a))])
    .filter(([, list]) => list.length > 0);
}

// 큰 갈래(과일, 연기…)마다 위스키별로 고른 태그. 같은 태그가 없어도 결을 견줄 수 있다.
export function byCategory(tastings, tags) {
  return [...CATEGORIES, [null, MY_TAGS]].map(([category, name]) => ({
    category, name,
    picks: tastings.map((t) => strongestFirst(t.tags.filter(({ tagId }) => (tags.get(tagId)?.category ?? null) === category))),
  })).filter(({ picks }) => picks.some((list) => list.length > 0));
}
