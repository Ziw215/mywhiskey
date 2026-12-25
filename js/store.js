// 위스키와 시음 기록을 읽고 쓰는 규칙. 화면은 이 파일만 통해 데이터에 닿는다.
// 데이터 구조 설명은 README.md 참고.

import { transaction, wait } from './db.js';
import { dictItem, findByItem, findByName, itemByName } from './dict.js';
import { drankAtFromMs, normalize } from './format.js';
import { DEFAULT_TAGS, findTagByName, tagMap } from './tags.js';

function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const newestFirst = (a, b) =>
  b.drankAt.at.localeCompare(a.drankAt.at) || b.createdAt.localeCompare(a.createdAt);

const isSaved = (tasting) => !tasting.draft;

function group(whisky, tastings) {
  const sorted = [...tastings].sort(newestFirst);
  return {
    whisky,
    tastings: sorted,
    // 마지막으로 "매긴" 선호도. 최근 기록에 선호도가 없으면 그 전 것을 쓴다.
    preference: sorted.find((t) => t.preference !== null)?.preference ?? null,
  };
}

/* ---------- 읽기 ---------- */

// 마신 위스키 전체를 [{ whisky, tastings(최근순), preference }]로. 최근에 마신 순서.
export function listDrunk() {
  return transaction(['whiskies', 'tastings'], 'readonly', async (s) => {
    const [whiskies, tastings] = await Promise.all([wait(s.whiskies.getAll()), wait(s.tastings.getAll())]);
    const byWhisky = new Map();
    for (const t of tastings.filter(isSaved)) {
      byWhisky.set(t.whiskyId, [...(byWhisky.get(t.whiskyId) ?? []), t]);
    }
    return whiskies
      .filter((w) => byWhisky.has(w.id))
      .map((w) => group(w, byWhisky.get(w.id)))
      .sort((a, b) => newestFirst(a.tastings[0], b.tastings[0]));
  });
}

export function getWhisky(id) {
  return transaction(['whiskies', 'tastings'], 'readonly', async (s) => {
    const [whisky, tastings] = await Promise.all([
      wait(s.whiskies.get(id)), wait(s.tastings.index('whiskyId').getAll(id)),
    ]);
    return whisky ? group(whisky, tastings) : null;
  });
}

export function getTasting(id) {
  return transaction(['whiskies', 'tastings'], 'readonly', async (s) => {
    const tasting = await wait(s.tastings.get(id));
    if (!tasting || tasting.draft) return null;
    return { tasting, whisky: await wait(s.whiskies.get(tasting.whiskyId)) };
  });
}

// 기록이 없는 것까지 포함한 위스키 전체
export const listWhiskies = () => transaction('whiskies', 'readonly', (s) => wait(s.whiskies.getAll()));

/* ---------- 저장 ---------- */

// input = { name, dictId|null, type, region, abv, drankAt|null, placeName, preference, oneLiner, review, color|null, tags, photoIds }
//   drankAt이 null이면 수정은 원래 시각, 새 기록은 저장하는 지금
// tastingId가 있으면 수정, 없으면 새 기록. 저장된 기록을 돌려준다.
// 위스키, 시음 기록, 초안 삭제를 한 트랜잭션으로 묶어서 일부만 저장되는 일이 없다.
export function saveTasting(input, { tastingId = null, draftId }) {
  return transaction(['whiskies', 'tastings'], 'readwrite', async (s) => {
    const now = new Date().toISOString();
    const existing = tastingId ? await wait(s.tastings.get(tastingId)) : null;
    const whisky = await resolveWhisky(s, input, existing, now);

    let place = null;
    if (input.placeName) {
      place = existing?.place?.name === input.placeName
        ? existing.place // 좌표를 잃지 않게
        : { name: input.placeName, lat: null, lng: null };
    }

    const tasting = {
      ...existing,
      id: tastingId ?? newId('tasting'),
      whiskyId: whisky.id,
      drankAt: input.drankAt ?? existing?.drankAt ?? drankAtFromMs(Date.now()),
      place,
      preference: input.preference,
      oneLiner: input.oneLiner,
      review: input.review,
      color: input.color,
      tags: input.tags.map(({ tagId, intensity }) => ({ tagId, intensity })), // 강도를 안 골랐으면 null
      photoIds: input.photoIds, // 첫 번째가 대표
      draft: false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    s.tastings.put(tasting);
    s.tastings.delete(draftId);
    return tasting;
  });
}

// 저장할 때 기록이 붙을 위스키. 폼의 안내 문구도 이 함수로 미리 알아본다.
export function findTarget(whiskies, { name, dictId }) {
  const item = dictItem(dictId);
  if (item) return findByItem(whiskies, item) ?? findByName(whiskies, name);
  const typed = itemByName(name);
  return findByName(whiskies, name) ?? (typed && findByItem(whiskies, typed));
}

// 앱에 이미 있는 직접 입력 위스키 가운데 이름이 사전과 똑같은 것을 잇는다. 앱을 열 때마다 부르므로
// 사전에 새 항목이 생겨도 이어진다. dictId만 채우고 id, 이름, 정보, 시음 기록은 건드리지 않는다.
export function linkWhiskies() {
  return transaction('whiskies', 'readwrite', async (s) => {
    const whiskies = await wait(s.whiskies.getAll());
    const taken = new Set(whiskies.map((w) => w.dictId));
    whiskies.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const whisky of whiskies.filter((w) => w.dictId === null)) {
      const item = itemByName(whisky.name);
      if (!item || taken.has(item.id)) continue; // 한 사전 항목에는 위스키 하나만
      taken.add(item.id);
      s.whiskies.put({ ...whisky, dictId: item.id });
    }
  });
}

// 위스키의 id는 한번 정해지면 바꾸지 않는다. 사전과 잇는 일은 dictId만 채운다.
async function resolveWhisky(s, input, existing, now) {
  const info = { type: input.type, region: input.region, abv: input.abv };
  // 목록에서 고르지 않고 직접 쳤어도 이름이 사전과 똑같으면 잇는다.
  const item = dictItem(input.dictId) ?? itemByName(input.name);
  const whiskies = await wait(s.whiskies.getAll());
  const found = findTarget(whiskies, input);

  if (found) {
    const updated = { ...found, ...info, updatedAt: now };
    if (item && found.dictId === null && !whiskies.some((w) => w.dictId === item.id)) Object.assign(updated, { dictId: item.id, age: found.age ?? item.age });
    // 수정 화면에서 같은 위스키의 표기만 고친 경우
    if (existing?.whiskyId === found.id) updated.name = input.name;
    s.whiskies.put(updated);
    return updated;
  }

  const link = { dictId: item?.id ?? null, age: item?.age ?? null };

  if (existing) {
    // 기록이 하나뿐인 위스키의 이름을 고치면 새로 만들지 않고 이름을 바꾼다(오타 수정).
    const current = await wait(s.whiskies.get(existing.whiskyId));
    const count = await wait(s.tastings.index('whiskyId').count(existing.whiskyId));
    if (current?.source === 'user' && count === 1) {
      const renamed = { ...current, ...info, ...link, name: input.name, updatedAt: now };
      s.whiskies.put(renamed);
      return renamed;
    }
  }

  const created = {
    id: item?.id ?? newId('user'), name: input.name, aliases: [], ...info, ...link,
    source: item ? 'dict' : 'user', createdAt: now, updatedAt: now,
  };
  s.whiskies.put(created);
  return created;
}

export const deleteTasting = (id) =>
  transaction('tastings', 'readwrite', (s) => {
    s.tastings.delete(id);
    s.tastings.delete(`draft:${id}`); // 고치다 만 내용도 함께
  });

// 삭제 되돌리기. 지우기 전에 읽어 둔 기록을 그대로 다시 넣는다.
export const restoreTasting = (tasting) =>
  transaction('tastings', 'readwrite', (s) => { s.tastings.put(tasting); });

/* ---------- 쓰던 내용(초안) ----------
   tastings에 draft: true인 행으로 둔다. form에 화면 입력값이 그대로 들어 있고 whiskyId는 없다.
   id: 'draft:new' | 'draft:new:<whiskyId>'(다시 기록하기) | 'draft:<tastingId>'(수정) */

export const getDraft = async (id) =>
  (await transaction('tastings', 'readonly', (s) => wait(s.tastings.get(id))))?.form ?? null;

export const putDraft = (id, form) =>
  transaction('tastings', 'readwrite', (s) => {
    s.tastings.put({ id, draft: true, form, updatedAt: new Date().toISOString() });
  });

export const deleteDraft = (id) =>
  transaction('tastings', 'readwrite', (s) => { s.tastings.delete(id); });

/* ---------- 사진 ----------
   photos: { id: 'photo-…', blob(긴 변 1600px JPEG), thumb(320px), width, height, takenAt|null, createdAt }
   기록과 초안(form.photoIds)이 id로 가리킨다. */

// 사진과 그것을 가리키는 초안을 함께 저장하고 사진 행을 돌려준다.
export function addPhoto(prepared, draftId, form) {
  const photo = { id: newId('photo'), ...prepared, createdAt: new Date().toISOString() };
  return transaction(['tastings', 'photos'], 'readwrite', (s) => {
    s.photos.put(photo);
    s.tastings.put({ id: draftId, draft: true, form: { ...form, photoIds: [...form.photoIds, photo.id] }, updatedAt: photo.createdAt });
    return photo;
  });
}

// Map(id → 행). 없는 사진은 빠진다.
export const getPhotos = (ids) => transaction('photos', 'readonly', async (s) => {
  const found = await Promise.all(ids.map((id) => wait(s.photos.get(id))));
  return new Map(found.filter(Boolean).map((photo) => [photo.id, photo]));
});

// 어디서도 가리키지 않는 사진을 지운다. 지운 기록이나 뺀 사진은 잠깐 되돌릴 수 있고 다른 창에서
// 되돌리는 중일 수도 있으므로, 주인이 없어진 것을 처음 본 지 10분이 지난 것만 지운다.
// 복원하기 직전 상태(beforeRestore)가 가리키는 사진도 되돌릴 수 있으므로 남긴다.
const ORPHAN_WAIT = 10 * 60 * 1000;

export const sweepPhotos = () => transaction(['tastings', 'photos', 'settings'], 'readwrite', async (s) => {
  const [ids, tastings, before, seenRow] = await Promise.all([
    wait(s.photos.getAllKeys()), wait(s.tastings.getAll()), wait(s.settings.get('beforeRestore')), wait(s.settings.get('orphans')),
  ]);
  const used = new Set([...tastings, ...(before?.value.stores.tastings ?? [])].flatMap((t) => (t.draft ? t.form.photoIds : t.photoIds) ?? []));
  const waiting = {};
  for (const id of ids.filter((x) => !used.has(x))) {
    const since = seenRow?.value[id] ?? Date.now();
    if (Date.now() - since >= ORPHAN_WAIT) s.photos.delete(id);
    else waiting[id] = since;
  }
  if (seenRow || Object.keys(waiting).length) s.settings.put({ key: 'orphans', value: waiting });
});

/* ---------- 태그 ----------
   tags 스토어에는 직접 추가한 태그만 있다: { id: 'tag-…', name, hidden, createdAt, updatedAt } */

export const getTags = async () => tagMap(await transaction('tags', 'readonly', (s) => wait(s.tags.getAll())));

// 이름이 같은 태그가 있으면 그것을(숨겼으면 다시 보이게), 없으면 새로 만들어 돌려준다.
export const createTag = (name) => transaction('tags', 'readwrite', async (s) => {
  const now = new Date().toISOString();
  const same = findTagByName([...DEFAULT_TAGS, ...await wait(s.tags.getAll())], name);
  if (same && !same.hidden) return same;
  const tag = same ? { ...same, hidden: false, updatedAt: now } : { id: newId('tag'), name, hidden: false, createdAt: now, updatedAt: now };
  s.tags.put(tag);
  return tag;
});

// 이름을 바꾸거나 숨긴다. 기록은 id를 가리키므로 과거 기록에 보이는 이름도 함께 바뀐다.
// 다른 태그와 이름이 겹치면 바꾸지 않고 false.
export const updateTag = (id, patch) => transaction('tags', 'readwrite', async (s) => {
  const rows = await wait(s.tags.getAll());
  const others = [...DEFAULT_TAGS, ...rows.filter((tag) => tag.id !== id)];
  if (patch.name && others.some((tag) => normalize(tag.name) === normalize(patch.name))) return false;
  s.tags.put({ ...rows.find((tag) => tag.id === id), ...patch, updatedAt: new Date().toISOString() });
  return true;
});

/* ---------- 설정 ---------- */

export const getSetting = async (key, fallback) =>
  (await transaction('settings', 'readonly', (s) => wait(s.settings.get(key))))?.value ?? fallback;

export const setSetting = (key, value) =>
  transaction('settings', 'readwrite', (s) => { s.settings.put({ key, value }); });

// 위시리스트: { <사전 id>: 담은 시각 }. 마셨다고 지우지 않는다.
export const getWishlist = () => getSetting('wishlist', {});

// 담겨 있으면 빼고 없으면 담는다. 담겼는지를 돌려준다.
export const toggleWish = (id) => transaction('settings', 'readwrite', async (s) => {
  const { [id]: had, ...rest } = (await wait(s.settings.get('wishlist')))?.value ?? {};
  s.settings.put({ key: 'wishlist', value: had ? rest : { ...rest, [id]: new Date().toISOString() } });
  return !had;
});

// 추천에서 숨긴 장소. places.js의 key 배열
export const getHiddenPlaces = async () => new Set(await getSetting('hiddenPlaces', []));

export const hidePlace = (key, hide) => transaction('settings', 'readwrite', async (s) => {
  const rest = ((await wait(s.settings.get('hiddenPlaces')))?.value ?? []).filter((x) => x !== key);
  s.settings.put({ key: 'hiddenPlaces', value: hide ? [...rest, key] : rest });
});

// 저장 공간이 모자랄 때 브라우저가 기록을 지우지 않도록 요청한다. 거절해도 저장은 된다.
export async function requestPersistence() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 지원하지 않는 브라우저 */ }
}
