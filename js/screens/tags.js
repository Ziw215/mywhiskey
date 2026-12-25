// 내 태그: 직접 추가한 태그의 이름을 바꾸거나 숨긴다. 과거 기록은 그대로 남는다.

import { h, isComposingKey } from '../dom.js';
import { getTags, listDrunk, updateTag } from '../store.js';
import { isUserTag } from '../tags.js';
import { toast } from '../toast.js';
import { returnBar, tabbar } from '../components/bars.js';
import { showError } from '../components/field-error.js';

export async function tagsScreen() {
  const [tags, drunk] = await Promise.all([getTags(), listDrunk()]);
  const all = drunk.flatMap((entry) => entry.tastings);
  const list = h('ul', { class: 'my-tags' });
  let editing = null;

  async function save(tag, patch) {
    try {
      if (!await updateTag(tag.id, patch)) return false;
    } catch {
      toast('바꾸지 못했어요. 다시 눌러 주세요.');
      return true;
    }
    Object.assign(tag, patch);
    editing = null;
    draw();
    list.querySelector(`[data-tag="${tag.id}"] button`)?.focus();
    return true;
  }

  function editor(tag) {
    const error = h('p', { class: 'field__error', id: 'tag-error', hidden: true });
    const input = h('input', {
      class: 'input', type: 'text', maxlength: 20, value: tag.name, 'aria-label': `${tag.name}의 새 이름`, 'aria-describedby': 'tag-error',
      autocomplete: 'off', enterkeyhint: 'done',
      onkeydown: (event) => {
        if (event.key === 'Enter' && !isComposingKey(event)) submit();
        else if (event.key === 'Escape') { editing = null; draw(); }
      },
    });
    async function submit() {
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) showError(input, error, '이름을 적어 주세요.');
      else if (!await save(tag, { name })) showError(input, error, '같은 이름의 태그가 있어요.');
    }
    return [
      h('div', { class: 'my-tags__edit' }, input, h('button', { type: 'button', class: 'btn', onclick: submit }, '바꾸기')), error,
    ];
  }

  function row(tag) {
    const used = all.filter((t) => t.tags.some(({ tagId }) => tagId === tag.id)).length;
    return h('li', { 'data-tag': tag.id }, editing === tag.id ? editor(tag) : [
      h('p', null, tag.name, h('span', null, `기록 ${used}건${tag.hidden ? ', 숨김' : ''}`)),
      h('div', null,
        h('button', { type: 'button', class: 'text-btn', 'aria-label': `${tag.name} 이름 바꾸기`, onclick: () => { editing = tag.id; draw(); list.querySelector('input').focus(); } }, '이름 바꾸기'),
        h('button', {
          type: 'button', class: 'text-btn', 'aria-label': `${tag.name} ${tag.hidden ? '다시 보이기' : '숨기기'}`,
          onclick: () => save(tag, { hidden: !tag.hidden }),
        }, tag.hidden ? '다시 보이기' : '숨기기')),
    ]);
  }

  const mine = [...tags.values()].filter(isUserTag);
  const draw = () => list.replaceChildren(...mine.map(row));
  draw();

  return {
    title: '내 태그',
    nodes: [
      returnBar(['더보기', '#/more']),
      h('main', { class: 'dict-group' },
        h('h1', null, '내 태그'),
        h('p', { class: 'field__hint' }, mine.length
          ? '숨긴 태그는 고르는 목록에서만 빠지고, 이미 남긴 기록에는 그대로 보여요.'
          : '아직 직접 추가한 태그가 없어요. 기록할 때 태그 이름을 적으면 여기에 모여요.'),
        list),
      tabbar('#/more'),
    ],
  };
}
