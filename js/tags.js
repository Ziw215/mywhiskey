// 태그: 기본 태그와 직접 추가한 태그.
//
// 기본 태그의 id는 기록이 가리키는 값이라 바꾸거나 지우지 않는다. 이름과 예시는 고쳐도 된다.
// 이름만 봐도 언제 느낀 것인지 알 수 있게 향은 '…향/내', 맛은 '…맛/함', 피니시는 '… 여운'으로 끝낸다.
// 태그의 강도(1~10)는 얼마나 강한가이고, 얼마나 좋았는지는 기록의 선호도(preference)에만 둔다.

import { normalize } from './format.js';

export const PARTS = [['nose', '향'], ['palate', '맛'], ['finish', '피니시']];

export const CATEGORIES = [
  ['fruit', '과일'], ['sweet', '달콤함'], ['wood', '나무'], ['smoke', '연기'],
  ['floral', '꽃'], ['spice', '향신료'], ['grain', '곡물'], ['sea', '바다'],
];

// [id, 이름, 예시]. id는 '<part>-…'
const NOSE = {
  fruit: [
    ['nose-apple', '사과향', '풋사과, 사과주스'], ['nose-pear', '배향', '잘 익은 배'],
    ['nose-citrus', '레몬향', '레몬, 오렌지 껍질'], ['nose-peach', '복숭아향', '복숭아, 살구'],
    ['nose-berry', '베리향', '딸기, 체리'], ['nose-raisin', '건포도향', '건포도, 말린 자두'],
    ['nose-tropical', '열대과일향', '바나나, 망고'],
  ],
  sweet: [
    ['nose-vanilla', '바닐라향', '바닐라 아이스크림'], ['nose-honey', '꿀향', '꿀, 조청'],
    ['nose-caramel', '캐러멜향', '캐러멜, 달고나'], ['nose-chocolate', '초콜릿향', '초콜릿, 코코아'],
  ],
  wood: [
    ['nose-oak', '오크향', '나무 가구, 갓 자른 나무'], ['nose-pine', '솔향', '소나무, 숲속 공기'],
    ['nose-leather', '가죽향', '가죽 지갑, 오래된 책'],
  ],
  smoke: [
    ['nose-smoke', '연기향', '모닥불, 훈제 햄'], ['nose-char', '탄내', '숯, 꺼진 성냥'],
    ['nose-medicinal', '소독약향', '병원, 반창고'], ['nose-earth', '흙향', '비 온 뒤의 흙, 이끼'],
  ],
  floral: [
    ['nose-flower', '꽃향', '장미, 아카시아'], ['nose-grass', '풀향', '갓 깎은 잔디'],
    ['nose-tea', '찻잎향', '홍차, 녹차'],
  ],
  spice: [
    ['nose-cinnamon', '계피향', '계피, 수정과'], ['nose-pepper', '후추향', '갓 간 후추'],
    ['nose-ginger', '생강향', '생강차'], ['nose-mint', '박하향', '박하사탕, 치약'],
  ],
  grain: [
    ['nose-malt', '맥아향', '보리차, 비스킷'], ['nose-nut', '견과향', '아몬드, 호두'],
    ['nose-coffee', '커피향', '볶은 원두'],
  ],
  sea: [['nose-sea', '바다향', '바닷바람, 파도'], ['nose-seaweed', '해초향', '김, 미역']],
};

const PALATE = {
  fruit: [
    ['palate-fresh-fruit', '상큼한 과일맛', '사과, 레몬'], ['palate-ripe-fruit', '잘 익은 과일맛', '복숭아, 바나나'],
    ['palate-dried-fruit', '말린 과일맛', '건포도, 대추'],
  ],
  sweet: [
    ['palate-sweet', '달콤함', '설탕물, 꿀물'], ['palate-caramel', '캐러멜맛', '캐러멜, 달고나'],
    ['palate-chocolate', '초콜릿맛', '진한 초콜릿'],
  ],
  wood: [
    ['palate-oak', '나무맛', '나무젓가락을 문 느낌'], ['palate-tannic', '떫은맛', '진한 홍차, 덜 익은 감'],
    ['palate-bitter', '쓴맛', '자몽 껍질, 진한 커피'],
  ],
  smoke: [['palate-smoke', '훈제맛', '훈제 연어, 숯불구이'], ['palate-burnt', '탄맛', '살짝 태운 토스트']],
  floral: [['palate-floral', '꽃차맛', '국화차, 캐모마일'], ['palate-herbal', '허브맛', '허브차, 풀잎']],
  spice: [
    ['palate-spicy', '매콤함', '후추, 고추'], ['palate-cinnamon', '계피맛', '수정과, 계피 사탕'],
    ['palate-alcohol', '화끈함', '술기운이 톡 쏘는 느낌'],
  ],
  grain: [['palate-toasty', '고소함', '누룽지, 볶은 보리'], ['palate-nut', '견과맛', '아몬드, 땅콩']],
  sea: [['palate-salty', '짠맛', '소금, 바닷물'], ['palate-umami', '감칠맛', '다시마 국물']],
};

const FINISH = {
  fruit: [['finish-fresh-fruit', '상큼한 여운', '레몬을 먹은 뒤'], ['finish-dried-fruit', '말린 과일 여운', '건포도를 먹은 뒤']],
  sweet: [['finish-sweet', '달콤한 여운', '사탕을 먹은 뒤'], ['finish-chocolate', '초콜릿 여운', '초콜릿이 녹은 뒤']],
  wood: [['finish-oak', '나무 여운', '나무 향이 남는 느낌'], ['finish-tannic', '떫은 여운', '입안이 마르는 느낌']],
  smoke: [['finish-smoke', '연기 여운', '모닥불 옆에 있던 옷'], ['finish-medicinal', '소독약 여운', '병원 냄새가 남는 느낌']],
  floral: [['finish-floral', '꽃 여운', '꽃차를 마신 뒤'], ['finish-herbal', '풀 여운', '허브차를 마신 뒤']],
  spice: [['finish-spicy', '매콤한 여운', '후추가 남는 느낌'], ['finish-warm', '따뜻한 여운', '속이 데워지는 느낌']],
  grain: [['finish-toasty', '고소한 여운', '누룽지를 먹은 뒤'], ['finish-nut', '견과 여운', '땅콩을 먹은 뒤']],
  sea: [['finish-salty', '짭짤한 여운', '소금기가 남는 느낌'], ['finish-umami', '감칠맛 여운', '국물을 마신 뒤']],
};

const flatten = (part, groups) => Object.entries(groups).flatMap(([category, rows]) =>
  rows.map(([id, name, example]) => ({ id, name, example, part, category, hidden: false })));

export const DEFAULT_TAGS = [...flatten('nose', NOSE), ...flatten('palate', PALATE), ...flatten('finish', FINISH)];

export const isUserTag = (tag) => !tag.part;

// 기본 태그와 직접 추가한 태그를 합친 Map(id → 태그). rows: tags 스토어의 행
export const tagMap = (rows) => new Map([...DEFAULT_TAGS, ...rows].map((tag) => [tag.id, tag]));

export const tagName = (tags, id) => tags.get(id)?.name ?? '알 수 없는 태그';

export const findTagByName = (tags, name) => {
  const key = normalize(name);
  return [...tags].find((tag) => normalize(tag.name) === key) ?? null;
};

// 강도 높은 순. 강도를 안 고른 것은 고른 순서대로 맨 뒤.
export const strongestFirst = (tags) => [...tags].sort((a, b) => (b.intensity ?? 0) - (a.intensity ?? 0));

/* ---------- 술 색 ---------- */

// 기록에는 id를 저장한다. id는 바꾸지 않는다.
export const COLORS = [
  ['clear', '투명', '#EDEBDA'], ['straw', '볏짚색', '#E6D08C'], ['gold', '금색', '#DDB45F'], ['honey', '꿀색', '#C98A3E'],
  ['amber', '호박색', '#B9722F'], ['copper', '구리색', '#A0502A'], ['mahogany', '적갈색', '#7A351D'], ['dark', '짙은 갈색', '#4E2817'],
];
export const colorName = (id) => COLORS.find(([key]) => key === id)?.[1] ?? null;
export const colorHex = (id) => COLORS.find(([key]) => key === id)?.[2] ?? null;
