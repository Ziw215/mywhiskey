// 위스키와 시음 기록을 읽고 쓰는 규칙. 화면은 이 파일만 통해 데이터에 닿는다.
// 데이터 구조 설명은 README.md 참고.

import { transaction, wait } from './db.js';
import { dictItem, findByItem, findByName } from './dict.js';
import { drankAtFromMs } from './format.js';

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

// input = { name, dictId|null, type, region, abv, drankAt|null, placeName, preference, oneLiner }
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
      tags: [], review: '', color: null, photoIds: [], // 뒤 단계에서 채운다
      ...existing,
      id: tastingId ?? newId('tasting'),
      whiskyId: whisky.id,
      drankAt: input.drankAt ?? existing?.drankAt ?? drankAtFromMs(Date.now()),
      place,
      preference: input.preference,
      oneLiner: input.oneLiner,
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
  return (item && findByItem(whiskies, item)) ?? findByName(whiskies, name);
}

// 위스키의 id는 한번 정해지면 바꾸지 않는다. 사전과 잇는 일은 dictId만 채운다.
async function resolveWhisky(s, input, existing, now) {
  const info = { type: input.type, region: input.region, abv: input.abv };
  const item = dictItem(input.dictId);
  const found = findTarget(await wait(s.whiskies.getAll()), input);

  if (found) {
    const updated = { ...found, ...info };
    if (item && found.dictId === null) Object.assign(updated, { dictId: item.id, age: found.age ?? item.age });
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
      const renamed = { ...current, ...info, ...link, name: input.name };
      s.whiskies.put(renamed);
      return renamed;
    }
  }

  const created = {
    id: item?.id ?? newId('user'), name: input.name, aliases: [], ...info, ...link,
    source: item ? 'dict' : 'user', createdAt: now,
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

/* ---------- 설정 ---------- */

export const getSetting = async (key, fallback) =>
  (await transaction('settings', 'readonly', (s) => wait(s.settings.get(key))))?.value ?? fallback;

export const setSetting = (key, value) =>
  transaction('settings', 'readwrite', (s) => { s.settings.put({ key, value }); });

// 저장 공간이 모자랄 때 브라우저가 기록을 지우지 않도록 요청한다. 거절해도 저장은 된다.
export async function requestPersistence() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 지원하지 않는 브라우저 */ }
}
