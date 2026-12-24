// 위스키 이름 입력칸과 "전에 마신 위스키" 자동완성.

import { h } from '../dom.js';
import { normalize } from '../format.js';

const MAX = 5;

// drunk: store.listDrunk() 결과(최근순).
// onInput(name)은 글자를 칠 때와 목록에서 고를 때 모두 불린다.
export function whiskyNameField({ value, drunk, onInput }) {
  let options = [];
  let active = -1;

  const list = h('ul', { class: 'combo__list', id: 'name-list', role: 'listbox', 'aria-label': '전에 마신 위스키', hidden: true });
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
    const key = normalize(input.value);
    options = drunk
      .filter(({ whisky }) => [whisky.name, ...whisky.aliases].some((name) => normalize(name).includes(key)))
      .slice(0, MAX);
    // 이미 정확히 고른 이름 하나만 남았으면 아래 칸을 가리지 않는다.
    if (options.length === 1 && normalize(options[0].whisky.name) === key) options = [];
    active = -1;
    list.replaceChildren(...options.map((entry, i) => h('li', {
      id: `name-option-${i}`, role: 'option',
      onpointerdown: (event) => event.preventDefault(), // 입력칸이 초점을 잃지 않게
      onclick: () => pick(i),
    }, h('span', null, entry.whisky.name), h('span', null, `${entry.tastings.length}번 마심`))));
    list.hidden = options.length === 0;
    paint();
  }

  function close() {
    list.hidden = true;
    active = -1;
    paint();
  }

  function paint() {
    input.setAttribute('aria-expanded', String(!list.hidden));
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    if (active >= 0) input.setAttribute('aria-activedescendant', `name-option-${active}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function pick(i) {
    input.value = options[i].whisky.name;
    close();
    onInput(input.value);
  }

  function onKey(event) {
    if (event.isComposing || list.hidden) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
      paint();
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      event.stopPropagation();
      pick(active);
    } else if (event.key === 'Escape') {
      close();
    }
  }

  return { input, el: h('div', { class: 'combo' }, input, list) };
}
