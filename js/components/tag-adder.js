// 내 태그 고르기와 추가, 태그 이름으로 찾기.

import { h, icon, isComposingKey, keepFocus } from '../dom.js';
import { nameMatcher } from '../dict.js';
import { findTagByName, isUserTag } from '../tags.js';
import { createTag } from '../store.js';

const MAX = 8;

// tags: tagMap()의 Map. 새로 만든 태그를 여기에 더한다.
// suggested: 검색어가 없을 때 보여 줄 태그 id(자주 쓴 태그). open: 처음부터 입력칸을 보일지
export function tagAdder({ id, tags, selected, onToggle, suggested = [], open = false }) {
  let shown = open;
  let failed = false;
  const chips = h('div', { class: 'chips' });
  const status = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const input = h('input', {
    class: 'input', id, type: 'text', maxlength: 20, autocomplete: 'off', enterkeyhint: 'done', placeholder: '예: 바닐라, 배향',
    oninput: () => { failed = false; update(); },
    onkeydown: (event) => {
      if (event.key !== 'Enter' || isComposingKey(event)) return;
      event.preventDefault();
      event.stopPropagation(); // 폼의 '키보드 닫기'보다 먼저
      if (input.value.trim()) submit();
    },
  });
  const field = h('div', { class: 'field' }, h('label', { for: id }, '태그 찾기나 직접 추가'), input, status);
  const el = h('div', { class: 'tag-adder' }, field, chips);

  const chip = (tag) => h('button', {
    type: 'button', class: 'chip', 'data-key': `chip-${tag.id}`, 'aria-pressed': String(selected().has(tag.id)),
    onclick: () => onToggle(tag.id),
  }, selected().has(tag.id) && icon('check'), tag.name);

  // 같은 이름이 있으면 그 태그를 고르고, 없으면 새로 만든다.
  async function submit() {
    const name = input.value.trim().replace(/\s+/g, ' ');
    let tag;
    try {
      tag = await createTag(name);
    } catch {
      failed = true;
      update();
      return;
    }
    tags.set(tag.id, tag);
    input.value = '';
    if (!selected().has(tag.id)) onToggle(tag.id);
    update();
  }

  function update() {
    const name = input.value.trim();
    const visible = [...tags.values()].filter((tag) => !tag.hidden);
    let found;
    if (name) {
      const matches = nameMatcher(name);
      found = visible.filter((tag) => matches([tag.name, tag.example ?? ''])).slice(0, MAX);
    } else {
      const frequent = suggested.map((key) => tags.get(key)).filter((tag) => tag && !tag.hidden);
      found = [...new Set([...frequent, ...visible.filter(isUserTag)])];
    }
    status.textContent = failed ? '태그를 추가하지 못했어요. 다시 눌러 주세요.' : '';
    status.hidden = !failed;
    field.hidden = !shown;
    const exact = name && findTagByName(tags.values(), name);
    keepFocus(el, () => chips.replaceChildren(...[
      ...found.map(chip),
      name && (!exact || exact.hidden) && h('button', { type: 'button', class: 'chip chip--add', onclick: submit }, icon('plus'), `‘${name}’ 새 태그로 추가`),
      !shown && h('button', {
        type: 'button', class: 'chip chip--add', onclick: () => { shown = true; update(); input.focus(); },
      }, icon('plus'), '태그 직접 추가'),
    ].filter(Boolean)));
  }

  update();
  return { el, update };
}
