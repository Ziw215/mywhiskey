// 취향 계산. 화면을 열 때마다 기록과 사전에서 새로 세고 저장하지 않는다.
//
// - 세는 단위는 위스키 한 종이고, 값은 가장 최근에 매긴 선호도 하나다. 선호도가 없는 술은 빠진다.
// - 태그의 강도는 얼마나 강했는지일 뿐이라 어디에도 쓰지 않는다.
// - 판정은 반올림하기 전 값으로 한다. 경계에서 소수 오차가 나지 않게 합과 개수(정수)를 곱해서 견준다.

import { dictItem } from './dict.js';
import { matchTags } from './flavor-words.js';
import { shortRegion } from './progress.js';
import { isUserTag } from './tags.js';

export const MIN_WHISKIES = 5; // 취향을 말하기 시작하는 종 수
export const MIN_COUNT = 3; // 태그나 종류를 판정하는 종 수
const SPREAD = 3; // 최고와 최저가 이만큼 벌어지면 갈린 것
const MAX_PICKS = 3;
const MAX_SAME_TYPE = 2;
const STRONG_ABV = 50;

// 종 묶음 하나. entries는 선호도 높은 순
function summarize(entries, all) {
  const count = entries.length;
  const sum = entries.reduce((total, e) => total + e.preference, 0);
  const allSum = all.reduce((total, e) => total + e.preference, 0);
  const gap = sum * all.length - allSum * count; // (묶음 평균 - 내 평균) × count × all.length
  const half = 0.5 * count * all.length;
  const high = entries[0].preference;
  const low = entries.at(-1).preference;
  return {
    entries, count, high, low, mean: sum / count, diff: gap / (count * all.length),
    split: high - low >= SPREAD, above: gap > 0, liked: gap >= half, disliked: gap <= -half,
  };
}

function verdictOf({ count, liked, split, disliked }) {
  if (count < MIN_COUNT) return 'few';
  if (liked) return 'liked'; // 갈렸더라도(split) 화면에서 함께 알린다
  if (split) return 'split';
  return disliked ? 'disliked' : 'even';
}

const byHigh = (a, b) => b.diff - a.diff || b.count - a.count;

function groupBy(rated, nameOf) {
  const map = new Map();
  for (const entry of rated) {
    const name = nameOf(entry.whisky) || null;
    map.set(name, [...(map.get(name) ?? []), entry]);
  }
  return [...map].map(([name, entries]) => ({ name, sure: entries.length >= MIN_COUNT, ...summarize(entries, rated) }))
    .sort((a, b) => Number(a.name === null) - Number(b.name === null) || b.count - a.count || byHigh(a, b));
}

// 사전과 이어진 술은 사전의 종류와 지역을 따른다.
const typeOf = (whisky) => (dictItem(whisky.dictId) ?? whisky).type;
function regionOf(whisky) {
  const { region } = dictItem(whisky.dictId) ?? whisky;
  return region && shortRegion({ region });
}

// drunk: listDrunk(), tags: getTags()
export function readTaste(drunk, tags) {
  const rated = drunk.filter((e) => e.preference !== null).sort((a, b) => b.preference - a.preference);
  const unrated = drunk.filter((e) => e.preference === null);
  const felt = [...tags.values()].flatMap((tag) => {
    const entries = rated.filter((e) => e.tastings.some((t) => t.tags.some(({ tagId }) => tagId === tag.id)));
    if (!entries.length) return [];
    const summary = summarize(entries, rated);
    return [{ tag, ...summary, verdict: verdictOf(summary) }];
  });
  const having = (verdict) => felt.filter((t) => t.verdict === verdict).sort(byHigh);
  return {
    drunk, rated, unrated, tags: felt,
    ready: rated.length >= MIN_WHISKIES,
    mean: rated.length ? rated.reduce((total, e) => total + e.preference, 0) / rated.length : null,
    liked: having('liked'), split: having('split'), disliked: having('disliked').reverse(), even: having('even'),
    few: having('few').filter((t) => t.count > 1),
    types: groupBy(rated, typeOf), regions: groupBy(rated, regionOf),
  };
}

/* ---------- 다음 한 잔 ---------- */

const PARTS = ['nose', 'palate', 'finish'];
const per100 = (price) => (price.min / price.volumeMl) * 100;
const same = (a, b) => Math.abs(a - b) < 1e-9;

// { picks: [{ item, detail, liked, disliked, type, score }], cap, tooStrong }
//   liked, disliked: 설명에 나온 태그. type: 점수에 더한 종류(없으면 null)
//   cap: 마신 술 중 100ml 값이 가장 비싼 것 { name, price }. 확인된 가격이 없으면 null
export function recommend(taste, items, details) {
  const known = (list) => list.filter(({ tag }) => !isUserTag(tag));
  const good = known(taste.liked);
  const bad = known(taste.disliked);
  const tooStrong = bad.some(({ tag }) => tag.id === 'palate-alcohol');
  const drunkIds = new Set(taste.drunk.map(({ whisky }) => whisky.dictId));
  const cap = taste.drunk
    .map(({ whisky }) => ({ name: whisky.name, price: details[whisky.dictId]?.price }))
    .filter(({ price }) => price)
    .sort((a, b) => per100(b.price) - per100(a.price))[0] ?? null;
  if (!taste.ready || !good.length) return { picks: [], cap, tooStrong };

  const candidates = [];
  for (const item of items) {
    const detail = details[item.id];
    const texts = PARTS.map((part) => detail?.[part] ?? '');
    if (drunkIds.has(item.id) || !texts.some(Boolean)) continue;
    if (cap && detail.price && per100(detail.price) > per100(cap.price)) continue;
    if (tooStrong && item.abv >= STRONG_ABV) continue;
    const found = (list) => {
      const ids = matchTags(list.map(({ tag }) => tag.id), texts);
      return list.filter(({ tag }) => ids.includes(tag.id));
    };
    const liked = found(good);
    if (!liked.length) continue;
    const disliked = found(bad);
    const type = taste.types.find((t) => t.name === item.type && t.sure && t.above) ?? null;
    const score = [...liked, ...disliked].reduce((total, t) => total + t.diff, type?.diff ?? 0);
    if (score <= 0 || same(score, 0)) continue; // 덜 맞았던 것이 더 크면 권하지 않는다
    candidates.push({ item, detail, liked, disliked, type, score });
  }
  const cost = ({ detail }) => (detail.price ? per100(detail.price) : Infinity);
  candidates.sort((a, b) => (same(a.score, b.score) ? 0 : b.score - a.score)
    || (cost(a) === cost(b) ? 0 : cost(a) - cost(b)) || a.item.name.localeCompare(b.item.name, 'ko', { numeric: true }));

  const picks = [];
  for (const c of candidates) {
    if (picks.length < MAX_PICKS && picks.filter((p) => p.item.type === c.item.type).length < MAX_SAME_TYPE) picks.push(c);
  }
  return { picks, cap, tooStrong };
}
