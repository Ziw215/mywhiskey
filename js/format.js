// 시각과 글자 다루기.
//
// drankAt = { at, offsetMinutes, timeZone }
//   at            UTC ISO 문자열. 정렬 기준.
//   offsetMinutes 마신 곳의 UTC 차이(분). 화면에는 이 값으로 "그때 그곳의 시각"을 보여 준다.
//   timeZone      'Asia/Seoul' 같은 IANA 이름.

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function offsetAt(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms);
  const p = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms) / 60000);
}

export const drankAtFromMs = (ms, timeZone = deviceTimeZone()) =>
  ({ at: new Date(ms).toISOString(), offsetMinutes: offsetAt(ms, timeZone), timeZone });

// '2026-12-19T21:12'(datetime-local 값)을 해당 시간대의 시각으로 읽는다.
export function drankAtFromWall(wall, timeZone = deviceTimeZone()) {
  const asUtc = Date.parse(`${wall.slice(0, 16)}:00Z`);
  const guess = asUtc - offsetAt(asUtc, timeZone) * 60000;
  return drankAtFromMs(asUtc - offsetAt(guess, timeZone) * 60000, timeZone); // 서머타임 경계 보정
}

const wallDate = (drankAt) => new Date(Date.parse(drankAt.at) + drankAt.offsetMinutes * 60000);

export const toWallInput = (drankAt) => wallDate(drankAt).toISOString().slice(0, 16);

export function formatDate(drankAt, { weekday = false } = {}) {
  const d = wallDate(drankAt);
  const year = d.getUTCFullYear();
  return (year === new Date().getFullYear() ? '' : `${year}년 `)
    + `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`
    + (weekday ? ` ${WEEKDAYS[d.getUTCDay()]}요일` : '');
}

export function formatTime(drankAt) {
  const d = wallDate(drankAt);
  const hour = d.getUTCHours();
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export const joinParts = (...parts) => parts.filter(Boolean).join(', ');

// 받침에 맞는 조사를 붙인다. josa('꿀향', '은', '는') → '꿀향은'. 한글로 끝나지 않으면 '은(는)'처럼 둘 다 적는다.
export function josa(word, closed, open) {
  const n = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(n >= 0 && n < 11172)) return `${word}${closed}(${open})`;
  return word + (n % 28 ? closed : open);
}

// 종류, 지역, 도수를 한 줄로. 위스키 행과 사전 항목 모두에 쓴다.
export const formatInfo = ({ type, region, abv }) => joinParts(type, region, abv !== null && `${abv}%`);

// 띄어쓰기, 대소문자, 전각/반각 차이를 없앤다.
export const normalize = (text) => (text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');

// 같은 이름인지 볼 때 쓰는 열쇠. '12', '12년', '12yo', '12 Year Old'와 따옴표·붙임표 차이까지 없앤다.
export const nameKey = (text) => normalize(text)
  .replace(/(\d)(?:년(?!산)|years?old|years?|y\.?o\.?(?![a-z])|yrs?(?![a-z]))/g, '$1')
  .replace(/['’‘`´·-]|\.(?!\d)/g, '');
