// 마신 시간. 새 기록은 '지금'(저장하는 순간의 시각), 수정할 때는 원래 시각이 기본이다. 장소와는 따로 정한다.

import { h, icon, keepFocus } from '../dom.js';
import { drankAtFromMs, drankAtFromWall, formatDate, formatTime, toWallInput } from '../format.js';
import { showError } from './field-error.js';

const spell = (drankAt) => `${formatDate(drankAt, { weekday: true })} ${formatTime(drankAt)}`;
const nowAt = () => drankAtFromMs(Date.now());
const LATER = 3 * 60 * 60 * 1000; // 초안을 이어 쓸 때 '쓰기 시작한 때'를 권하는 간격

// form.wallFrom: null(기본) | 'photo' | 'started' | 'pick'. 기본이 아니면 form.wall에 '2026-12-19T21:12' 모양의 시각이 있다.
// form.startedAt: 초안을 쓰기 시작한 시각(ISO) 또는 null
// photoTime(): 사진을 찍은 시각(wall과 같은 모양) 또는 null. isAlive(): 폼이 아직 화면에 있는지
export function timeField({ form, change, editing, photoTime, isAlive }) {
  const original = editing && toWallInput(editing.drankAt);
  // 2단계까지의 초안에는 wallFrom이 없다
  if (form.wall && !form.wallFrom && form.wall !== original) form.wallFrom = 'pick';

  const line = h('p', { class: 'time__line' });
  const error = h('p', { class: 'field__error', id: 'wall-error', hidden: true });
  const input = h('input', {
    class: 'input input--date', id: 'wall', type: 'datetime-local', value: form.wall, 'aria-describedby': 'wall-error',
    oninput: () => { showError(input, error, ''); change({ wall: input.value, wallFrom: 'pick' }); paint(); },
  });
  const picker = h('div', null, h('label', { for: 'wall', class: 'sr-only' }, '마신 날짜와 시간'), input);
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '마신 시간 고르기' });

  function choose(from, wall) {
    if (form.wallFrom === from) return;
    showError(input, error, '');
    input.value = wall;
    change({ wall, wallFrom: from });
    paint();
    if (from === 'pick') input.focus();
  }

  // 고른 시각. 기본이면 지금 또는 원래 시각
  function chosen() {
    if (!form.wallFrom) return editing ? editing.drankAt : nowAt();
    return form.wall ? drankAtFromWall(form.wall, editing?.drankAt.timeZone) : null;
  }

  const isToday = (wall) => wall.slice(0, 10) === toWallInput(nowAt()).slice(0, 10);
  // 오늘이면 시각만, 아니면 날짜까지
  const detailOf = (wall) => (isToday(wall) ? formatTime : spell)(drankAtFromWall(wall));

  function startedWall() {
    if (editing || !form.startedAt) return null;
    const started = toWallInput(drankAtFromMs(Date.parse(form.startedAt)));
    return !isToday(started) || Date.now() - Date.parse(form.startedAt) >= LATER || form.wallFrom === 'started' ? started : null;
  }

  function paintLine() {
    const at = chosen();
    const text = at ? spell(at) : '날짜와 시간을 골라 주세요';
    line.textContent = !form.wallFrom && !editing ? `지금, ${text}` : text;
  }

  function paint() {
    const chip = (from, text, detail, wall) => {
      const on = form.wallFrom === from;
      return h('button', {
        type: 'button', class: 'chip', 'data-key': `time-${from}`, 'aria-pressed': String(on), onclick: () => choose(from, wall()),
      }, on && icon('check'), text, detail && h('span', null, detail));
    };
    const taken = photoTime();
    const started = startedWall();
    keepFocus(chips, () => chips.replaceChildren(...[
      editing ? chip(null, '원래 시각', null, () => original) : chip(null, '지금', null, () => ''),
      taken && chip('photo', '사진 찍은 때', detailOf(taken), () => taken),
      started && chip('started', '쓰기 시작한 때', detailOf(started), () => started),
      chip('pick', '날짜와 시간 고르기', null, () => form.wall || toWallInput(chosen())),
    ].filter(Boolean)));
    picker.hidden = form.wallFrom !== 'pick';
    paintLine();
  }

  // 잘못됐으면 { problem }, 괜찮으면 { value }. 기본이면 value는 null이고 저장할 때 지금(또는 원래 시각)이 된다.
  function read() {
    if (!form.wallFrom) return { value: null };
    const value = input.validity.badInput ? null : chosen();
    let message = '';
    if (!value) message = '날짜와 시간을 모두 골라 주세요.';
    else if (Date.parse(value.at) > Date.now()) message = '아직 오지 않은 시각이에요.';
    // 원래 시각과 분까지 같으면 초와 시간대를 잃지 않게 그대로 둔다
    if (!message) return { value: form.wall === original ? null : value };
    form.wallFrom = 'pick';
    paint();
    showError(input, error, message);
    return { problem: input };
  }

  paint();
  if (!editing) {
    const timer = setInterval(() => {
      if (!isAlive()) clearInterval(timer);
      else if (!form.wallFrom) paintLine();
    }, 5000);
  }
  return { el: h('section', { class: 'field time' }, h('h2', null, '마신 시간'), line, chips, picker, error), read, update: paint };
}
