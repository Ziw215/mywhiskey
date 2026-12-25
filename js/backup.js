// 백업, 복원, CSV.
//
// 백업 내용(JSON):
//   { app: 'whisky-note', format, createdAt, data: { whiskies, tastings, tags, places, photos, settings } }
//   format 1: 사진이 생기기 전. format 2: data.photos에 { id, width, height, takenAt, createdAt }가 있다.
// 파일 모양은 둘이다.
//   글만: 위 JSON 그대로(.json). data.photos는 비어 있다.
//   사진 포함: 압축하지 않은 ZIP(.zip) 안에 backup.json, photos/<id>.jpg, photos/<id>-small.jpg
// 쓰던 내용(초안)은 넣지 않는다. places는 쓰지 않는다(장소는 기록에서 센다).
// 내용의 모양이 바뀌면 FORMAT을 올리고, 옛 형식을 읽는 길을 readBackup에 남긴다.
// 파일은 믿지 않는다. 아는 필드만 검사해서 옮기고, 하나라도 이상하면 통째로 거절한다.

import { STORES, transaction, wait } from './db.js';
import { nameKey, normalize, toWallInput } from './format.js';
import { colorName, DEFAULT_TAGS, tagMap, tagName } from './tags.js';
import { isZip, readZip, zipParts } from './zip.js';

const APP = 'whisky-note';
const FORMAT = 2;
const MAX_TEXT = 50 * 1024 * 1024;
const NUDGE_AFTER = 10; // 이만큼 새 기록이 쌓이면 더보기에서 권한다

const KEPT_SETTINGS = ['homeSort', 'guide', 'wishlist', 'completed', 'hiddenPlaces'];
const SNAPSHOT = 'beforeRestore'; // settings의 { at, stores }. 복원 직전의 모든 것(사진 파일은 빼고)

const ROWS = STORES.filter((name) => name !== 'photos'); // 사진을 뺀 나머지

/* ---------- 만들기 ---------- */

const readStores = async (s, names) => Object.fromEntries(
  await Promise.all(names.map(async (name) => [name, await wait(s[name].getAll())])));

const readAll = (names = ROWS) => transaction(names, 'readonly', (s) => readStores(s, names));

const isSaved = (tasting) => !tasting.draft;
const usedPhotos = ({ tastings, photos }) => {
  const used = new Set(tastings.filter(isSaved).flatMap((t) => t.photoIds));
  return photos.filter((photo) => used.has(photo.id));
};

const dayStamp = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

// 백업에 들어갈 사진 { count, bytes }
export async function photoStats() {
  const photos = usedPhotos(await readAll(STORES));
  return { count: photos.length, bytes: photos.reduce((sum, { blob, thumb }) => sum + blob.size + thumb.size, 0) };
}

export async function makeBackup({ withPhotos }) {
  const all = await readAll(STORES);
  const photos = withPhotos ? usedPhotos(all) : [];
  const body = new Blob([JSON.stringify({
    app: APP, format: FORMAT, createdAt: new Date().toISOString(),
    data: {
      whiskies: all.whiskies,
      tastings: all.tastings.filter(isSaved),
      tags: all.tags,
      places: [],
      photos: photos.map(({ blob, thumb, ...rest }) => rest),
      settings: Object.fromEntries(all.settings.filter(({ key }) => KEPT_SETTINGS.includes(key)).map(({ key, value }) => [key, value])),
    },
  }, null, 1)]);
  const name = `whisky-note-${dayStamp()}`;
  if (photos.length === 0) return new File([body], `${name}.json`, { type: 'application/json' });
  const parts = await zipParts([
    ['backup.json', body],
    ...photos.flatMap(({ id, blob, thumb }) => [[`photos/${id}.jpg`, blob], [`photos/${id}-small.jpg`, thumb]]),
  ]);
  return new File(parts, `${name}.zip`, { type: 'application/zip' });
}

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
    photoIds: unique(list(id, 100)(v.photoIds), (x) => x), id: id(v.id), whiskyId: id(v.whiskyId), drankAt: drankAt(v.drankAt),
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

const wall = (v) => { need(typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) && !Number.isNaN(Date.parse(`${v}Z`))); return v; };

const photo = (v) => ({
  id: id(object(v).id), width: integer(1, 20000)(v.width), height: integer(1, 20000)(v.height),
  takenAt: nullable(wall)(v.takenAt), createdAt: time(v.createdAt),
});

// 사진 정보에 ZIP 안의 파일을 붙인다. JPEG가 아니거나 빠졌으면 거절한다.
async function attach(row, files) {
  const [blob, thumb] = [files.get(`photos/${row.id}.jpg`), files.get(`photos/${row.id}-small.jpg`)];
  for (const file of [blob, thumb]) {
    need(file);
    const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    need(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff);
  }
  return { ...row, blob, thumb };
}

const completed = (v) => ({ ids: list(id)(object(v).ids), at: time(v.at) });

const SETTINGS = { homeSort: text(30), guide: (v) => { need(typeof v === 'boolean'); return v; }, wishlist: mapOf(id, time), completed: mapOf(text(200, 1), completed), hiddenPlaces: list(text(500, 1), 10000) };

// 파일을 검사해서 { createdAt, data }를 돌려준다. 문제가 있으면 BackupError. 기기의 데이터는 건드리지 않는다.
export async function readBackup(file) {
  let files = null;
  let body = file;
  if (await isZip(file)) {
    try {
      files = await readZip(file);
    } catch {
      throw new BackupError(DAMAGED);
    }
    body = files.get('backup.json');
    if (!body) throw new BackupError('나만의 위스키 백업 파일이 아니에요.');
  }
  if (body.size > MAX_TEXT) throw new BackupError('파일이 너무 커요. 나만의 위스키 백업 파일이 맞는지 확인해 주세요.');
  let raw;
  try {
    raw = JSON.parse(await body.text());
  } catch {
    throw new BackupError('읽을 수 없는 파일이에요. 나만의 위스키에서 만든 .zip이나 .json 파일을 골라 주세요.');
  }
  if (raw?.app !== APP || !Number.isInteger(raw.format) || raw.format < 1) {
    throw new BackupError('나만의 위스키 백업 파일이 아니에요.');
  }
  if (raw.format > FORMAT) {
    throw new BackupError('더 새로운 버전의 앱에서 만든 파일이에요. 앱을 새 버전으로 바꾼 뒤 다시 해 주세요.');
  }
  const source = object(raw.data);
  const settings = object(source.settings);
  const photos = [];
  if (raw.format >= 2) {
    for (const row of unique(list(photo)(source.photos), (p) => p.id)) photos.push(await attach(row, files ?? new Map()));
  }
  const data = {
    whiskies: unique(list(whisky)(source.whiskies), (w) => w.id),
    tastings: unique(list(tasting)(source.tastings), (t) => t.id),
    tags: unique(list(tag)(source.tags), (t) => t.id),
    photos,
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
  photos: data.photos.length,
});

/* ---------- 복원 ---------- */

const isNewer = (a, b) => (a.updatedAt ?? a.createdAt) > (b.updatedAt ?? b.createdAt);

// mode: 'merge' | 'replace'. 직전 상태를 함께 남겨 undoRestore로 되돌릴 수 있다. 전부 되거나 전혀 안 된다.
// 사진은 이 기기에 없는 것만 더하고 여기서 지우지 않는다. 직전 상태가 사진을 id로 가리키므로 되돌리면 사진도
// 돌아온다. 되돌릴 수 없게 된 뒤 주인 없는 사진은 store.js의 sweepPhotos가 치운다.
export function restore(data, mode) {
  return transaction(STORES, 'readwrite', async (s) => {
    const before = await readStores(s, ROWS);
    before.settings = before.settings.filter(({ key }) => key !== SNAPSHOT);
    const here = new Set(await wait(s.photos.getAllKeys()));
    data.photos.filter(({ id: key }) => !here.has(key)).forEach((row) => s.photos.put(row));
    const inFile = new Set(data.photos.map(({ id: key }) => key));
    // 전부 바꾸기는 파일에 든 사진만, 합치기는 이 기기에 있는 사진도 잇는다
    const has = (key) => inFile.has(key) || (mode === 'merge' && here.has(key));
    const tastings = data.tastings.map((t) => ({ ...t, photoIds: t.photoIds.filter(has) }));
    if (mode === 'replace') {
      ROWS.forEach((name) => s[name].clear());
      [['whiskies', data.whiskies], ['tastings', tastings], ['tags', data.tags]].forEach(([name, rows]) => rows.forEach((row) => s[name].put(row)));
      Object.entries(data.settings).forEach(([key, value]) => s.settings.put({ key, value }));
    } else {
      merge(s, before, { ...data, tastings });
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
  put('hiddenPlaces', [...new Set([...(settings.get('hiddenPlaces') ?? []), ...(data.settings.hiddenPlaces ?? [])])]);
}

// 되돌릴 수 있는 직전 상태 { at } 또는 null
export const getUndo = async () => {
  const row = await transaction('settings', 'readonly', (s) => wait(s.settings.get(SNAPSHOT)));
  return row ? { at: row.value.at } : null;
};

export function undoRestore() {
  return transaction(STORES, 'readwrite', async (s) => {
    const { stores } = (await wait(s.settings.get(SNAPSHOT))).value;
    for (const name of ROWS) {
      s[name].clear();
      stores[name].forEach((row) => s[name].put(row));
    }
  });
}

/* ---------- 백업한 날 ---------- */

export const markBackedUp = (withPhotos) => transaction('settings', 'readwrite', (s) => {
  s.settings.put({ key: 'lastBackup', value: new Date().toISOString() });
  s.settings.put({ key: 'lastBackupPhotos', value: withPhotos });
});

// { last: 시각|null, photos: 사진도 넣었는지, nudge: 권할 말|null }
export async function backupStatus() {
  const { tastings, settings } = await readAll(['tastings', 'settings']);
  const valueOf = (name) => settings.find(({ key }) => key === name)?.value;
  const last = valueOf('lastBackup') ?? null;
  const saved = tastings.filter(isSaved);
  const fresh = last ? saved.filter((t) => t.createdAt > last).length : saved.length;
  let nudge = null;
  if (!last && fresh > 0) nudge = '아직 백업한 적이 없어요. 파일로 한 번 남겨 두면 안심이에요.';
  else if (last && fresh >= NUDGE_AFTER) nudge = `마지막 백업 뒤로 기록이 ${fresh}건 늘었어요.`;
  return { last, photos: valueOf('lastBackupPhotos') ?? true, nudge };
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
  const rows = all.tastings.filter(isSaved).sort((a, b) => a.drankAt.at.localeCompare(b.drankAt.at)).map((t) => {
    const w = whiskies.get(t.whiskyId);
    return [
      w.name, w.type, w.region, w.abv, toWallInput(t.drankAt).replace('T', ' '), t.drankAt.timeZone, t.place?.name, t.preference,
      t.tags.map(({ tagId, intensity }) => `${tagName(tags, tagId)}${intensity === null ? '' : ` ${intensity}`}`).join(', '),
      colorName(t.color), t.oneLiner, t.review, t.photoIds.length,
    ];
  });
  const header = ['위스키', '종류', '지역', '도수', '마신 시각', '시간대', '장소', '선호도', '태그와 강도', '색', '한줄평', '후기', '사진 수'];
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
