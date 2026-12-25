// 장소 추천. 따로 저장하지 않고 시음 기록에서 센다. 띄어쓰기와 대소문자만 다르면 같은 장소다.

import { nameMatcher } from './dict.js';
import { normalize } from './format.js';

export const MAX_PLACES = 6;

// 자주 간 곳과 최근 간 곳을 번갈아 놓은 [{ key, name, count }]. drunk: listDrunk()
export function pastPlaces(drunk) {
  const tastings = drunk.flatMap((entry) => entry.tastings).filter((t) => t.place)
    .sort((a, b) => b.drankAt.at.localeCompare(a.drankAt.at));
  const places = new Map();
  for (const { place } of tastings) {
    const key = normalize(place.name);
    if (!places.has(key)) places.set(key, { key, name: place.name, count: 0 }); // 표기는 가장 최근 것
    places.get(key).count += 1;
  }
  const recent = [...places.values()];
  const frequent = [...recent].sort((a, b) => b.count - a.count);
  return [...new Set(recent.flatMap((place, i) => [frequent[i], place]))];
}

// 입력한 글자로 거른다(초성도 된다)
export function filterPlaces(places, query) {
  if (!query.trim()) return places;
  const matches = nameMatcher(query);
  return places.filter((place) => matches([place.name]));
}
