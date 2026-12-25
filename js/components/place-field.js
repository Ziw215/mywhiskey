// 장소: 직접 적거나 전에 쓴 장소에서 고른다. 위치는 묻지 않는다.

import { h, icon, keepFocus } from '../dom.js';
import { normalize } from '../format.js';
import { filterPlaces, MAX_PLACES, pastPlaces } from '../places.js';
import { hidePlace } from '../store.js';
import { toast } from '../toast.js';

// hidden: 추천에서 숨긴 장소 key의 Set
export function placeField({ form, change, drunk, hidden }) {
  const places = pastPlaces(drunk);
  let managing = false;

  const input = h('input', {
    class: 'input', id: 'place', type: 'text', value: form.place, maxlength: 80, placeholder: '예: 집', autocomplete: 'off', enterkeyhint: 'done',
    oninput: () => { change({ place: input.value }); paint(); },
  });
  const clear = h('button', { type: 'button', class: 'place__clear', 'aria-label': '장소 지우기', onclick: () => { set(''); input.focus(); } }, icon('close'));
  const past = h('div', { class: 'place__past' });

  function set(name) {
    input.value = name;
    change({ place: name });
    paint();
  }

  async function toggleHidden(key) {
    const hide = !hidden.has(key);
    try {
      await hidePlace(key, hide);
    } catch {
      toast('바꾸지 못했어요. 다시 눌러 주세요.');
      return;
    }
    if (hide) hidden.add(key);
    else hidden.delete(key);
    paint();
  }

  const chip = ({ key, name, count }) => {
    const on = key === normalize(input.value);
    return h('button', { type: 'button', class: 'chip', 'data-key': `place-${key}`, 'aria-pressed': String(on), onclick: () => set(name) },
      on && icon('check'), name, h('span', null, `${count}번`));
  };
  const manageChip = ({ key, name }) => h('button', {
    type: 'button', class: `chip chip--manage${hidden.has(key) ? ' chip--off' : ''}`, 'data-key': `place-${key}`,
    'aria-pressed': String(!hidden.has(key)), 'aria-label': `${name} 추천하기`, onclick: () => toggleHidden(key),
  }, name, h('span', null, hidden.has(key) ? '숨김' : '보임'));

  function paint() {
    clear.hidden = !input.value;
    // 고른 장소가 그대로 적혀 있으면 거르지 않고 모두 보여 준다
    const chosen = places.some((place) => place.key === normalize(input.value));
    const shown = filterPlaces(places.filter((place) => !hidden.has(place.key)), chosen ? '' : input.value).slice(0, MAX_PLACES);
    const listed = managing ? places.map(manageChip) : shown.map(chip);
    keepFocus(past, () => past.replaceChildren(...(places.length === 0 ? [] : [
      h('div', { class: 'place__head' },
        h('p', { id: 'past-places' }, managing ? '추천에서 뺄 장소를 누르세요. 지난 기록은 그대로예요.' : '최근 가거나 자주 간 곳'),
        h('button', { type: 'button', class: 'text-btn', 'data-key': 'manage', onclick: () => { managing = !managing; paint(); } }, managing ? '다 했어요' : '편집')),
      h('div', { class: 'chips', role: 'group', 'aria-labelledby': 'past-places' }, listed),
    ])));
  }

  paint();
  return h('section', { class: 'field place' },
    h('label', { for: 'place' }, '장소 ', h('span', { class: 'field__optional' }, '선택')),
    h('div', { class: 'place__input' }, input, clear), past);
}
