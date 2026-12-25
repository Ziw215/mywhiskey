// 사전의 분류와 진행도.
//
// 분류(group) = { key, label, items, children }
//   key: 'type:싱글 몰트' | 'region:스코틀랜드' | 'region:스코틀랜드/아일라' | 'name:ㄱ'
//        저장(다 모은 분류)과 주소에 쓰므로 바꾸지 않는다.
// 진행도 = 기록이 하나라도 있는 서로 다른 사전 항목 수. 개수는 늘 데이터에서 센다.

import { dictItems, initialOf, INITIALS } from './dict.js';
import { getSetting, setSetting } from './store.js';

const byName = (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true });

// 하위 지역이 적혀 있지 않은 것의 이름
const UNKNOWN_AREA = '세부 지역 미확인';
const BLANK_LABEL = { 스코틀랜드: '여러 지역 블렌딩' };

// '스코틀랜드 아일라' → ['스코틀랜드', '아일라']. 하위 지역이 없으면 ''.
function splitRegion(region) {
  if (/^(북)?아일랜드$/.test(region)) return ['아일랜드섬', region];
  const [country, ...rest] = region.split(' ');
  return [country, rest.join(' ')];
}

// 목록에 적는 짧은 지역. 스코틀랜드는 하위 지역만 적는다.
export function shortRegion(item) {
  const [country, area] = splitRegion(item.region);
  return country === '스코틀랜드' && area ? area : item.region;
}

export const isScotch = (item) => splitRegion(item.region)[0] === '스코틀랜드';

function collect(items, keyOf) {
  const map = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return [...map].map(([key, list]) => [key, list.sort(byName)]);
}

const biggestFirst = (a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label, 'ko');

let cache = { all: null };

export function dictGroups() {
  const all = dictItems();
  if (cache.all === all) return cache;

  const types = collect(all, (item) => item.type)
    .map(([type, items]) => ({ key: `type:${type}`, label: type, items, children: [] }))
    .sort(biggestFirst);

  const regions = collect(all, (item) => splitRegion(item.region)[0]).map(([country, items]) => {
    const areas = collect(items, (item) => splitRegion(item.region)[1]).map(([area, list]) => ({
      key: `region:${country}/${area}`,
      label: area || (BLANK_LABEL[country] ?? UNKNOWN_AREA),
      items: list,
      children: [],
      blank: !area,
    })).sort((a, b) => Number(a.blank) - Number(b.blank) || biggestFirst(a, b));
    // 하위 지역이 하나도 없는 나라는 나눌 것이 없다
    return { key: `region:${country}`, label: country, items, children: areas.every((a) => a.blank) ? [] : areas };
  }).sort(biggestFirst);

  const order = [...INITIALS, '기타'];
  const names = collect(all, (item) => initialOf(item.name))
    .map(([initial, items]) => ({ key: `name:${initial}`, label: initial, items, children: [] }))
    .sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));

  const byKey = new Map([...types, ...regions, ...regions.flatMap((r) => r.children), ...names].map((g) => [g.key, g]));
  cache = { all, types, regions, names, byKey };
  return cache;
}

export const findGroup = (key) => dictGroups().byKey.get(key) ?? null;
export const groupHash = (group) => `#/dict/g/${encodeURIComponent(group.key)}`;

// 이 위스키가 든 종류와 지역(가장 좁은 것)
export function groupsOfItem(item) {
  const { types, regions } = dictGroups();
  const has = (group) => group.items.includes(item);
  const country = regions.find(has);
  return [types.find(has), country.children.find((c) => has(c) && !c.blank) ?? country];
}

/* ---------- 진행도 ---------- */

// 사전 id → listDrunk() 항목. drunk가 최근순이라 이 Map도 최근에 마신 순서다.
// 사전에 없는 id(예전 사전의 것)는 세지 않는다.
export function tastedMap(drunk) {
  const ids = new Set(dictItems().map((item) => item.id));
  return new Map(drunk.filter(({ whisky }) => ids.has(whisky.dictId)).map((entry) => [entry.whisky.dictId, entry]));
}

const countTasted = (group, tasted) => group.items.filter((item) => tasted.has(item.id)).length;
const isComplete = (group, tasted) => countTasted(group, tasted) === group.items.length;

/* ---------- 다 모은 분류 기억하기 ----------
   settings의 completed = { [key]: { ids, at } }
     ids: 완성 당시의 사전 항목, at: 마지막 하나를 처음 기록한 시각
   사전이 늘어 다시 미완성이 되어도 남는다. 다만 그때의 기록을 지웠으면 보여 주지 않는다. */

export const getCompleted = () => getSetting('completed', {});

export async function rememberCompleted(drunk) {
  const tasted = tastedMap(drunk);
  const completed = await getCompleted();
  const added = {};
  for (const group of dictGroups().byKey.values()) {
    if (!isComplete(group, tasted) || group.items.every((item) => completed[group.key]?.ids.includes(item.id))) continue;
    const firsts = group.items.map((item) => tasted.get(item.id).tastings.map((t) => t.createdAt).sort()[0]);
    added[group.key] = { ids: group.items.map((item) => item.id), at: firsts.sort().at(-1) };
  }
  if (Object.keys(added).length) await setSetting('completed', { ...completed, ...added });
}

// 화면에 보일 상태. past는 사전이 늘기 전에 완성했던 기록 { total, at } 또는 null.
export function groupStatus(group, tasted, completed) {
  const done = countTasted(group, tasted);
  const total = group.items.length;
  const complete = done === total;
  const stamp = completed[group.key];
  const past = !complete && stamp?.ids.every((id) => tasted.has(id)) ? { total: stamp.ids.length, at: stamp.at } : null;
  return { done, total, complete, past };
}

/* ---------- 축하할 일 ---------- */

// 저장 전후를 견주어 축하할 분류 하나를 고른다. 다 모은 것이 먼저, 그중에서는 종 수가 많은 것.
// 처음 채운 것은 종류, 하위 지역, 나라 순서. 초성과 '세부 지역 미확인'은 축하하지 않는다.
export function findMilestone(beforeDrunk, afterDrunk) {
  const before = tastedMap(beforeDrunk);
  const after = tastedMap(afterDrunk);
  const { types, regions } = dictGroups();
  const groups = [...types, ...regions.flatMap((r) => r.children), ...regions].filter((g) => g.label !== UNKNOWN_AREA);
  const completed = groups
    .filter((g) => isComplete(g, after) && !isComplete(g, before))
    .sort((a, b) => b.items.length - a.items.length)[0];
  if (completed) return { kind: 'complete', group: completed };
  const first = groups.find((g) => countTasted(g, before) === 0 && countTasted(g, after) > 0);
  return first ? { kind: 'first', group: first, done: countTasted(first, after) } : null;
}
