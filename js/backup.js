// 백업, 복원, CSV.
//
// 백업 파일(JSON):
//   { app: 'whisky-note', format: 1, createdAt, data: { whiskies, tastings, tags, places, photos, settings } }
//   photos와 places는 3단계의 자리로, 지금은 늘 비어 있다. 쓰던 내용(초안)은 넣지 않는다.
//   내용의 모양이 바뀌면 FORMAT을 올리고, 옛 형식을 읽는 길을 readBackup에 남긴다.
// 파일은 믿지 않는다. 아는 필드만 검사해서 옮기고, 하나라도 이상하면 통째로 거절한다.

import { STORES, transaction, wait } from './db.js';
import { nameKey, normalize, toWallInput } from './format.js';
import { colorName, DEFAULT_TAGS, tagMap, tagName } from './tags.js';

const APP = 'whisky-note';
const FORMAT = 1;
const MAX_BYTES = 50 * 1024 * 1024;
const NUDGE_AFTER = 10; // 이만큼 새 기록이 쌓이면 더보기에서 권한다

const KEPT_SETTINGS = ['homeSort', 'guide', 'wishlist', 'completed'];
const SNAPSHOT = 'beforeRestore'; // settings의 { at, stores }. 복원 직전의 모든 것

/* ---------- 만들기 ---------- */

const readStores = async (s) => Object.fromEntries(
  await Promise.all(STORES.map(async (name) => [name, await wait(s[name].getAll())])));

const readAll = () => transaction(STORES, 'readonly', readStores);

export async function makeBackup() {
  const all = await readAll();
  const createdAt = new Date().toISOString();
  const body = {
    app: APP, format: FORMAT, createdAt,
    data: {
      whiskies: all.whiskies,
      tastings: all.tastings.filter((t) => !t.draft),
      tags: all.tags,
      places: [],
      photos: [],
      settings: Object.fromEntries(all.settings.filter(({ key }) => KEPT_SETTINGS.includes(key)).map(({ key, value }) => [key, value])),
    },
  };
  return new File([JSON.stringify(body, null, 1)], `whisky-note-${dayStamp()}.json`, { type: 'application/json' });
}

const dayStamp = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

/* ---------- 읽고 검사하기 ---------- */

export class BackupError extends Error {}

const DAMAGED = '파일 내용이 손상되었어요. 기존 기록은 그대로예요.';
const need = (ok) => { if (!ok) throw new BackupError(DAMAGED); };

const text = (max, min = 0) => (v) => { need(typeof v === 'string' && v.length >= min && v.length <= max); return v; };
const nullable = (check) => (v) => (v === null || v === undefined ? null : check(v));
const list = (check, max = 100000) => (v) => { need(Array.isArray(v) && v.length <= max); return v.map(check); };
const number = (min, max) => (v) => { need(typeof v === 'number' && v >= min && v <= max); return v; };
const integer = (min, max) => (v) => { need(Number.isInteger(v)); return number(min, max)(v); };
const id = (v) => { need(typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v)); return v; };
const time = (v) => {
  need(typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v)));
  return new Date(v).toISOString();
};
const timeZone = (v) => {
  need(typeof v === 'string' && v.length <= 60);
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); } catch { need(false); }
  return v;
};
const object = (v) => { need(v !== null && typeof v === 'object' && !Array.isArray(v)); return v; };
const mapOf = (keyCheck, check) => (v) => Object.fromEntries(Object.entries(object(v)).map(([k, x]) => [keyCheck(k), check(x)]));
const unique = (rows, keyOf) => { need(new Set(rows.map(keyOf)).size === rows.length); return rows; };

const whisky = (v) => {
  object(v);
  need(v.source === 'user' || v.source === 'dict');
  const createdAt = time(v.createdAt);
  return {
    id: id(v.id), name: text(200, 1)(v.name), aliases: list(text(200), 100)(v.aliases),
    type: nullable(text(200))(v.type), region: nullable(text(200))(v.region),
    abv: nullable(number(0, 100))(v.abv), dictId: nullable(id)(v.dictId), age: nullable(number(0, 200))(v.age),
    source: v.source, createdAt, updatedAt: v.updatedAt === undefined ? createdAt : time(v.updatedAt),
  };
};

const drankAt = (v) => {
  object(v);
  return { at: time(v.at), offsetMinutes: integer(-1000, 1000)(v.offsetMinutes), timeZone: timeZone(v.timeZone) };
};

const place = (v) => {
  object(v);
  return { name: text(500, 1)(v.name), lat: nullable(number(-90, 90))(v.lat), lng: nullable(number(-180, 180))(v.lng) };
};

const pickedTag = (v) => ({ tagId: id(object(v).tagId), intensity: nullable(integer(1, 10))(v.intensity) });

const tasting = (v) => {
  object(v);
  need(v.draft === false);
  return {
    photoIds: list(id, 1000)(v.photoIds), id: id(v.id), whiskyId: id(v.whiskyId), drankAt: drankAt(v.drankAt),
    place: nullable(place)(v.place), preference: nullable(integer(1, 10))(v.preference),
    oneLiner: text(2000)(v.oneLiner), review: text(50000)(v.review), color: nullable(id)(v.color),
    tags: unique(list(pickedTag, 1000)(v.tags), (t) => t.tagId),
    draft: false, createdAt: time(v.createdAt), updatedAt: time(v.updatedAt),
  };
};

const tag = (v) => {
  object(v);
  need(typeof v.hidden === 'boolean' && String(v.id).startsWith('tag-'));
  return { id: id(v.id), name: text(100, 1)(v.name), hidden: v.hidden, createdAt: time(v.createdAt), updatedAt: time(v.updatedAt) };
};

const completed = (v) => ({ ids: list(id)(object(v).ids), at: time(v.at) });

const SETTINGS = { homeSort: text(30), guide: (v) => { need(typeof v === 'boolean'); return v; }, wishlist: mapOf(id, time), completed: mapOf(text(200, 1), completed) };

// 파일을 검사해서 { createdAt, data }를 돌려준다. 문제가 있으면 BackupError. 기기의 데이터는 건드리지 않는다.
export async function readBackup(file) {
  if (file.size > MAX_BYTES) throw new BackupError('파일이 너무 커요. 위스키 노트 백업 파일이 맞는지 확인해 주세요.');
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new BackupError('읽을 수 없는 파일이에요. 위스키 노트에서 만든 .json 파일을 골라 주세요.');
  }
  if (raw?.app !== APP || !Number.isInteger(raw.format) || raw.format < 1) {
    throw new BackupError('위스키 노트 백업 파일이 아니에요.');
  }
  if (raw.format > FORMAT) {
    throw new BackupError('더 새로운 버전의 앱에서 만든 파일이에요. 앱을 새 버전으로 바꾼 뒤 다시 해 주세요.');
  }
  const source = object(raw.data);
  const settings = object(source.settings);
  const data = {
    whiskies: unique(list(whisky)(source.whiskies), (w) => w.id),
    tastings: unique(list(tasting)(source.tastings), (t) => t.id),
    tags: unique(list(tag)(source.tags), (t) => t.id),
    settings: Object.fromEntries(KEPT_SETTINGS.filter((key) => Object.hasOwn(settings, key)).map((key) => [key, SETTINGS[key](settings[key])])),
  };
  const known = new Set(data.whiskies.map((w) => w.id));
  need(data.tastings.every((t) => known.has(t.whiskyId)));
  unique(data.whiskies.filter((w) => w.dictId !== null), (w) => w.dictId);
  return { createdAt: time(raw.createdAt), data };
}

export const summarize = (data) => ({
  whiskies: new Set(data.tastings.map((t) => t.whiskyId)).size,
  tastings: data.tastings.length,
  tags: data.tags.length,
});

/* ---------- 복원 ---------- */

const isNewer = (a, b) => (a.updatedAt ?? a.createdAt) > (b.updatedAt ?? b.createdAt);

// mode: 'merge' | 'replace'. 직전 상태를 함께 남겨 undoRestore로 되돌릴 수 있다. 전부 되거나 전혀 안 된다.
export function restore(data, mode) {
  return transaction(STORES, 'readwrite', async (s) => {
    const before = await readStores(s);
    before.settings = before.settings.filter(({ key }) => key !== SNAPSHOT);
    if (mode === 'replace') {
      STORES.forEach((name) => s[name].clear());
      for (const name of ['whiskies', 'tastings', 'tags']) data[name].forEach((row) => s[name].put(row));
      Object.entries(data.settings).forEach(([key, value]) => s.settings.put({ key, value }));
    } else {
      merge(s, before, data);
    }
    s.settings.put({ key: SNAPSHOT, value: { at: new Date().toISOString(), stores: before } });
  });
}

// 같은 id는 나중에 고친 쪽을 남긴다. id가 달라도 같은 위스키나 같은 이름의 태그면 이 기기의 것으로 모은다.
function merge(s, mine, data) {
  const tagRows = new Map(mine.tags.map((t) => [t.id, t]));
  const tagByName = new Map([...DEFAULT_TAGS, ...mine.tags].map((t) => [normalize(t.name), t.id]));
  const tagIds = new Map(); // 파일의 id → 이 기기의 id
  for (const row of data.tags) {
    const same = tagByName.get(normalize(row.name));
    const old = tagRows.get(row.id);
    if (old) {
      if (isNewer(row, old) && (!same || same === row.id)) s.tags.put(row);
    } else if (same) {
      tagIds.set(row.id, same);
    } else {
      s.tags.put(row);
      tagByName.set(normalize(row.name), row.id);
    }
  }

  const whiskies = [...mine.whiskies];
  const whiskyIds = new Map();
  for (const row of data.whiskies) {
    const old = whiskies.find((w) => w.id === row.id);
    if (old) {
      const taken = row.dictId !== null && whiskies.some((w) => w !== old && w.dictId === row.dictId);
      if (isNewer(row, old)) s.whiskies.put(taken ? { ...row, dictId: old.dictId } : row);
      continue;
    }
    const same = whiskies.find((w) => row.dictId !== null && w.dictId === row.dictId)
      ?? whiskies.find((w) => nameKey(w.name) === nameKey(row.name) && (w.dictId === null || row.dictId === null));
    if (same) {
      whiskyIds.set(row.id, same.id);
    } else {
      s.whiskies.put(row);
      whiskies.push(row);
    }
  }

  const tastings = new Map(mine.tastings.map((t) => [t.id, t]));
  for (const row of data.tastings) {
    const old = tastings.get(row.id);
    if (old && !isNewer(row, old)) continue;
    const tags = new Map();
    for (const { tagId, intensity } of row.tags) {
      const key = tagIds.get(tagId) ?? tagId;
      tags.set(key, tags.get(key) ?? intensity);
    }
    s.tastings.put({
      ...row, whiskyId: whiskyIds.get(row.whiskyId) ?? row.whiskyId,
      tags: [...tags].map(([tagId, intensity]) => ({ tagId, intensity })),
    });
  }

  const settings = new Map(mine.settings.map(({ key, value }) => [key, value]));
  const put = (key, value) => s.settings.put({ key, value });
  for (const key of ['homeSort', 'guide']) {
    if (!settings.has(key) && key in data.settings) put(key, data.settings[key]);
  }
  put('wishlist', { ...data.settings.wishlist, ...settings.get('wishlist') });
  const done = { ...settings.get('completed') };
  for (const [key, stamp] of Object.entries(data.settings.completed ?? {})) {
    if (!done[key] || stamp.ids.length > done[key].ids.length) done[key] = stamp;
  }
  put('completed', done);
}

// 되돌릴 수 있는 직전 상태 { at } 또는 null
export const getUndo = async () => {
  const row = await transaction('settings', 'readonly', (s) => wait(s.settings.get(SNAPSHOT)));
  return row ? { at: row.value.at } : null;
};

export function undoRestore() {
  return transaction(STORES, 'readwrite', async (s) => {
    const { stores } = (await wait(s.settings.get(SNAPSHOT))).value;
    for (const name of STORES) {
      s[name].clear();
      stores[name].forEach((row) => s[name].put(row));
    }
  });
}

/* ---------- 백업한 날 ---------- */

export const markBackedUp = () => transaction('settings', 'readwrite', (s) => {
  s.settings.put({ key: 'lastBackup', value: new Date().toISOString() });
});

// { last: 시각|null, nudge: 권할 말|null }
export async function backupStatus() {
  const { tastings, settings } = await readAll();
  const last = settings.find(({ key }) => key === 'lastBackup')?.value ?? null;
  const saved = tastings.filter((t) => !t.draft);
  const fresh = last ? saved.filter((t) => t.createdAt > last).length : saved.length;
  let nudge = null;
  if (!last && fresh > 0) nudge = '아직 백업한 적이 없어요. 파일로 한 번 남겨 두면 안심이에요.';
  else if (last && fresh >= NUDGE_AFTER) nudge = `마지막 백업 뒤로 기록이 ${fresh}건 늘었어요.`;
  return { last, nudge };
}

/* ---------- 엑셀용 CSV ---------- */

// 엑셀이 수식으로 읽을 수 있는 글자로 시작하면 앞에 작은따옴표를 붙인다.
const cell = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function makeCsv() {
  const all = await readAll();
  const tags = tagMap(all.tags);
  const whiskies = new Map(all.whiskies.map((w) => [w.id, w]));
  const rows = all.tastings.filter((t) => !t.draft).sort((a, b) => a.drankAt.at.localeCompare(b.drankAt.at)).map((t) => {
    const w = whiskies.get(t.whiskyId);
    return [
      w.name, w.type, w.region, w.abv, toWallInput(t.drankAt).replace('T', ' '), t.drankAt.timeZone, t.place?.name, t.preference,
      t.tags.map(({ tagId, intensity }) => `${tagName(tags, tagId)}${intensity === null ? '' : ` ${intensity}`}`).join(', '),
      colorName(t.color), t.oneLiner, t.review,
    ];
  });
  const header = ['위스키', '종류', '지역', '도수', '마신 시각', '시간대', '장소', '선호도', '태그와 강도', '색', '한줄평', '후기'];
  // 앞의 BOM은 엑셀이 한글을 UTF-8로 읽게 한다.
  const body = `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
  return new File([body], `whisky-note-${dayStamp()}.csv`, { type: 'text/csv' });
}

/* ---------- 파일 내보내기 ---------- */

// 손가락으로 쓰는 기기에서 파일 공유가 되면 공유를 쓴다. 아이폰 홈 화면 앱은 내려받기가 잘 안 되기 때문이다.
export const canShare = (file) => matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }));

export function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// 내보냈으면 true, 공유 창을 그냥 닫았으면 false. 누른 직후에 불러야 공유 창이 열린다.
export async function sendFile(file) {
  if (canShare(file)) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return true;
    } catch (error) {
      if (error?.name === 'AbortError') return false;
    }
  }
  download(file);
  return true;
}
