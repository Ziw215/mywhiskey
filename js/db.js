// IndexedDB 열기와 트랜잭션. 앱의 데이터 규칙은 store.js에 있다.

const DB_NAME = 'whisky-note';

// 스키마 버전 = MIGRATIONS의 길이.
// 구조를 바꿀 때는 이미 배포된 항목을 고치지 말고 맨 뒤에 함수를 하나 더한다.
// 각 함수는 (db, tx)를 받고, tx로 기존 데이터도 고칠 수 있다.
const MIGRATIONS = [
  // v1: 1단계
  (db) => {
    db.createObjectStore('whiskies', { keyPath: 'id' });
    const tastings = db.createObjectStore('tastings', { keyPath: 'id' });
    tastings.createIndex('whiskyId', 'whiskyId');
    tastings.createIndex('drankAt', 'drankAt.at');
    db.createObjectStore('tags', { keyPath: 'id' }); // 직접 추가한 태그
    db.createObjectStore('photos', { keyPath: 'id' });
    db.createObjectStore('places', { keyPath: 'id' }); // 쓰지 않는다. 장소는 기록에서 센다(places.js)
    db.createObjectStore('settings', { keyPath: 'key' }); // { key, value }
  },
  // v2: 위스키를 사전 항목과 잇는 dictId. 1단계에서 만든 위스키는 아직 이어지지 않았다.
  (db, tx) => {
    tx.objectStore('whiskies').openCursor().onsuccess = ({ target: { result: cursor } }) => {
      if (!cursor) return;
      cursor.update({ ...cursor.value, dictId: null });
      cursor.continue();
    };
  },
];

export const STORES = ['whiskies', 'tastings', 'tags', 'photos', 'places', 'settings'];

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, MIGRATIONS.length);
    request.onupgradeneeded = (event) => {
      for (let v = event.oldVersion; v < MIGRATIONS.length; v += 1) {
        MIGRATIONS[v](request.result, request.transaction);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // 다른 창이 새 버전으로 올리려 하면 길을 비켜 준다.
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null; // 다음 시도에서 다시 연다
    throw error;
  });
  return opening;
}

export const wait = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// work(stores)를 한 트랜잭션으로 실행한다. 다 쓴 뒤에만 성공하고, 중간에 실패하면
// 전부 되돌린다. work 안에서는 IndexedDB 요청만 await할 것.
export async function transaction(storeNames, mode, work) {
  const db = await open();
  const tx = db.transaction(storeNames, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('저장이 취소되었습니다'));
  });
  done.catch(() => {}); // work가 먼저 실패한 경우의 중복 경고 방지
  const stores = Object.fromEntries([storeNames].flat().map((name) => [name, tx.objectStore(name)]));
  let result;
  try {
    result = await work(stores);
  } catch (error) {
    try { tx.abort(); } catch { /* 이미 끝난 트랜잭션 */ }
    throw error;
  }
  // 바로 확정해서, 글자를 치자마자 앱이 닫혀도 쓴 내용이 남을 가능성을 높인다.
  try { tx.commit(); } catch { /* 이미 끝났거나 지원하지 않는 브라우저 */ }
  await done;
  return result;
}
