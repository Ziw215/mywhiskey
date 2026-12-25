// 위스키 이름 입력칸과 자동완성. "마신 위스키"를 먼저, 그다음 "사전"을 보여 준다.

import { h, isComposingKey } from '../dom.js';
import { dictItems, findByItem, itemNames, nameMatcher, namesOf } from '../dict.js';
import { formatInfo, nameKey } from '../format.js';

const MAX_DRUNK = 4;
const MAX_DICT = 6;

// drunk: store.listDrunk() 결과(최근순).
// onInput(name)은 글자를 칠 때, onPick({ whisky, item })은 목록에서 고를 때 불린다.
// 고른 뒤의 이름은 부르는 쪽이 input.value에 넣는다.
export function whiskyNameField({ value, drunk, onInput, onPick }) {
  let options = [];
  let active = -1;

  const whiskies = drunk.map((entry) => entry.whisky);
  // 마신 위스키에 해당하는 사전 항목. 사전 쪽에는 다시 나오지 않는다.
  const itemOf = new Map(dictItems().map((item) => [findByItem(whiskies, item), item]));
  itemOf.delete(null);
  const used = new Set(itemOf.values());
  const newItems = dictItems().filter((item) => !used.has(item));

  const list = h('div', { class: 'combo__list', id: 'name-list', role: 'listbox', 'aria-label': '위스키 찾기', hidden: true });
  const input = h('input', {
    class: 'input', id: 'name', type: 'text', value, maxlength: 80, required: true,
    placeholder: '예: 글렌피딕 12년', autocomplete: 'off', enterkeyhint: 'done',
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'name-list',
    'aria-describedby': 'name-error name-hint',
    oninput: () => { onInput(input.value); open(); },
    onfocus: open,
    onblur: close,
    onkeydown: onKey,
  });

  function open() {
    if (document.activeElement !== input) return; // 초점이 떠난 뒤 늦게 오는 입력 이벤트
    const matches = nameMatcher(input.value);
    const drunkOptions = drunk
      .map(({ whisky, tastings }) => ({ whisky, item: itemOf.get(whisky) ?? null, count: tastings.length }))
      .filter(({ whisky, item }) => matches([...namesOf(whisky), ...(item ? itemNames(item) : [])]))
      .slice(0, MAX_DRUNK);
    // 빈 칸에서는 최근에 마신 것만. 사전 전체는 "사전에서 고르기"로 연다.
    const dictOptions = nameKey(input.value)
      ? newItems.filter((item) => matches(itemNames(item))).slice(0, MAX_DICT).map((item) => ({ whisky: null, item }))
      : [];
    options = [...drunkOptions, ...dictOptions];
    active = -1;
    let index = 0;
    const group = (id, title, rows) => rows.length > 0 && h('ul', { role: 'group', 'aria-labelledby': id },
      h('li', { class: 'combo__title', id, role: 'presentation' }, title),
      rows.map((option) => optionRow(option, index++)));
    list.replaceChildren(...[
      group('name-group-drunk', '마신 위스키', drunkOptions),
      group('name-group-dict', '사전', dictOptions),
    ].filter(Boolean));
    list.scrollTop = 0;
    list.hidden = options.length === 0;
    paint();
  }

  const optionRow = (option, i) => h('li', {
    class: 'combo__option', id: `name-option-${i}`, role: 'option',
    onpointerdown: (event) => event.preventDefault(), // 입력칸이 초점을 잃지 않게
    onclick: () => {
      input.blur(); // 조합 중이던 한글을 먼저 끝낸다. 안 그러면 고른 이름 뒤에 글자가 붙는다.
      pick(option);
    },
  },
  h('span', null, h('span', null, (option.whisky ?? option.item).name), h('span', { class: 'whisky-info' }, formatInfo(option.whisky ?? option.item))),
  option.count && h('span', { class: 'whisky-count' }, `${option.count}번 마심`));

  function close() {
    list.hidden = true;
    active = -1;
    paint();
  }

  function paint() {
    input.setAttribute('aria-expanded', String(!list.hidden));
    const rows = list.querySelectorAll('[role="option"]');
    rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === active)));
    if (active >= 0) {
      input.setAttribute('aria-activedescendant', `name-option-${active}`);
      rows[active].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function pick({ whisky, item }) {
    close();
    onPick({ whisky, item });
  }

  function onKey(event) {
    if (isComposingKey(event) || list.hidden) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
      paint();
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      event.stopPropagation();
      pick(options[active]);
    } else if (event.key === 'Escape') {
      close();
    }
  }

  return { input, el: h('div', { class: 'combo' }, input, list) };
}
