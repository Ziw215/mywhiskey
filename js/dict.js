// 사전(data/whiskies.json)과 이름 찾기.
//
// 사전 항목: { id, name, nameEn, aliases[], type, region, age, abv }
// 내 위스키(whiskies 행)는 dictId로 사전 항목과 이어진다. 이어지지 않았으면 null.
// 맛·역사·가격은 data/details.json에 따로 있고 위스키 정보 화면을 처음 열 때 읽는다.

import { nameKey, normalize } from './format.js';

let items = [];
let byId = new Map();
let byKey = new Map(); // 이름·영문 이름·별칭 → 항목. 둘 이상이 같은 이름을 쓰면 null
let details = null;

export async function loadDict() {
  try {
    const response = await fetch('data/whiskies.json');
    if (response.ok) items = (await response.json()).whiskies;
  } catch { /* 사전을 못 읽어도 직접 입력은 된다 */ }
  byId = new Map(items.map((item) => [item.id, item]));
  byKey = new Map();
  for (const item of items) {
    for (const key of itemNames(item).map(nameKey)) {
      byKey.set(key, byKey.has(key) && byKey.get(key) !== item ? null : item);
    }
  }
}

// 사전 id → 맛·역사·가격. 못 읽으면 {}.
export async function allDetails() {
  if (!details) {
    try {
      const response = await fetch('data/details.json');
      if (response.ok) details = (await response.json()).items;
    } catch { /* 다음에 열 때 다시 읽는다 */ }
  }
  return details ?? {};
}

// { nose, palate, finish, history, price }. 값은 저마다 null일 수 있고, 정리하지 않은 항목은 {}.
export const itemDetails = async (id) => (await allDetails())[id] ?? {};

export const dictItems = () => items;
export const dictItem = (id) => byId.get(id) ?? null;
export const itemNames = (item) => [item.name, item.nameEn, ...item.aliases];

// 이름이나 별칭이 정확히 같은 단 하나의 사전 항목. 연수가 다르면 다른 이름이므로 걸리지 않는다.
export const itemByName = (name) => byKey.get(nameKey(name)) ?? null;

// 검색에 쓸 이름 전부. 이어진 사전 항목의 영문 이름과 별칭도 넣는다.
export function namesOf(whisky) {
  const item = dictItem(whisky.dictId);
  return [whisky.name, ...whisky.aliases, ...(item ? itemNames(item) : [])];
}

/* ---------- 같은 위스키 찾기 ---------- */

// 이름이 같은 내 위스키. 적은 그대로 같은 것 → 표기만 다른 것 → 사전 별칭으로 이어진 것 순서.
export function findByName(whiskies, name) {
  const exact = normalize(name);
  const key = nameKey(name);
  if (!key) return null;
  return whiskies.find((w) => normalize(w.name) === exact)
    ?? whiskies.find((w) => nameKey(w.name) === key)
    ?? whiskies.find((w) => w.aliases.some((alias) => nameKey(alias) === key))
    ?? whiskies.find((w) => w.dictId !== null && w.dictId === itemByName(name)?.id)
    ?? null;
}

// 사전 항목에 해당하는 내 위스키. 이미 이어진 것이 먼저고, 없으면 직접 입력한 것 중 이름이 같은 것.
export const findByItem = (whiskies, item) =>
  whiskies.find((w) => w.dictId === item.id)
  ?? whiskies.find((w) => w.dictId === null && itemByName(w.name) === item)
  ?? null;

/* ---------- 검색 ---------- */

// 한글 입력기가 초성을 겹받침 하나로 묶어 보내는 경우(ㄱㅅ → ㄳ)를 푼다.
const CLUSTERS = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

// 음절 번호. 한글 음절이 아니면 음수이거나 11172 이상.
const syllable = (char) => char.charCodeAt(0) - 0xac00;
const isSyllable = (n) => n >= 0 && n < 11172;

// 이름 첫 글자의 초성. ㄲ은 ㄱ에 넣는다. 한글이 아니면 '기타'.
const PLAIN = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
export const INITIALS = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'];
export function initialOf(name) {
  const n = syllable(name);
  if (!isSyllable(n)) return '기타';
  const initial = CHOSEONG[Math.floor(n / 588)];
  return PLAIN[initial] ?? initial;
}

function sameChar(queryChar, char, isLast) {
  if (queryChar === char) return true;
  const n = syllable(char);
  if (!isSyllable(n)) return false;
  const initial = CHOSEONG.indexOf(queryChar);
  if (initial >= 0) return Math.floor(n / 588) === initial;
  // 마지막 글자는 치는 중일 수 있다: '글레'로 '글렌'을 찾는다.
  const q = syllable(queryChar);
  return isLast && isSyllable(q) && q % 28 === 0 && Math.floor(n / 28) === q / 28;
}

function contains(key, query) {
  for (let start = 0; start + query.length <= key.length; start += 1) {
    let i = 0;
    while (i < query.length && sameChar(query[i], key[start + i], i === query.length - 1)) i += 1;
    if (i === query.length) return true;
  }
  return false;
}

// 검색어를 한 번만 다듬어 두고 여러 위스키에 쓰는 함수를 돌려준다.
// 낱말마다 어느 이름에든 들어 있으면 찾은 것이다('맥캘란 셰리 12').
export function nameMatcher(query) {
  const text = query
    .replace(/[ㄳ-ㅄ]/g, (c) => CLUSTERS[c] ?? c)
    .replace(/(\d)\s*년산/g, '$1년')
    .replace(/(\d)\s+(?=년|y)/gi, '$1');
  // nameKey는 낱자음을 조합용 자모로 바꾸므로 되돌린다.
  const clean = (part) => nameKey(part).replace(/[\u1100-\u1112]/g, (c) => CHOSEONG[c.charCodeAt(0) - 0x1100]);
  const whole = clean(text);
  const terms = text.replace(/years?\s+old/gi, 'yo').split(/\s+/).map(clean).filter(Boolean);
  return (names) => {
    const keys = names.map(nameKey);
    return keys.some((key) => contains(key, whole)) || terms.every((term) => keys.some((key) => contains(key, term)));
  };
}
