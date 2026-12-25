// 기록 폼의 사진: 찍기, 앨범에서 고르기, 대표 정하기, 빼기. 첫 번째 사진이 대표다.

import { h, icon, keepFocus } from '../dom.js';
import { MAX_PHOTOS, PhotoError, preparePhoto } from '../photo.js';
import { toast } from '../toast.js';
import { photoImg } from './photo-img.js';

// getIds(): 폼의 사진 id. photos: Map(id → photos 행).
// onAdd(줄인 사진): 저장하고 폼과 photos에 더한다. 실패하면 던진다. onChange(ids): 순서 바꾸기와 빼기
export function photoField({ getIds, photos, onAdd, onChange }) {
  let working = null; // 줄이는 중이면 Promise
  const el = h('div', { class: 'photos' });
  const status = h('p', { class: 'field__hint', role: 'status', hidden: true });
  const problems = h('div', { class: 'field__error', role: 'alert', hidden: true });

  const say = (text) => { status.textContent = text; status.hidden = !text; };
  const report = (text) => { problems.append(h('p', null, text)); problems.hidden = false; };

  async function add(files) {
    problems.replaceChildren();
    problems.hidden = true;
    const room = MAX_PHOTOS - getIds().length;
    const chosen = files.slice(0, room);
    if (files.length > room) report(`사진은 ${MAX_PHOTOS}장까지 넣을 수 있어요. ${files.length - room}장은 넣지 않았어요.`);
    // 한 장씩 해서 메모리를 아낀다. 한 장이 실패해도 나머지는 계속한다.
    for (const [i, file] of chosen.entries()) {
      say(chosen.length > 1 ? `사진을 줄이는 중이에요 (${i + 1}/${chosen.length})` : '사진을 줄이는 중이에요');
      try {
        await onAdd(await preparePhoto(file));
      } catch (error) {
        if (error?.name === 'QuotaExceededError') {
          report('저장 공간이 부족해 사진을 넣지 못했어요. 적은 내용은 그대로 있어요.');
          break;
        }
        report(`${file.name}: ${error instanceof PhotoError ? error.message : '사진을 넣지 못했어요. 다시 시도해 주세요.'}`);
      }
      update();
    }
    say('');
  }

  const picker = (id, text, iconName, props) => {
    const input = h('input', {
      type: 'file', class: 'sr-only', id, accept: 'image/*', ...props,
      onchange: () => {
        const files = [...input.files];
        input.value = ''; // 같은 사진을 다시 골라도 반응하게
        if (files.length === 0 || working) return;
        working = add(files).finally(() => { working = null; });
      },
    });
    return h('div', { class: 'photos__add' }, input, h('label', { for: id }, icon(iconName), text));
  };
  const camera = picker('photo-camera', '사진 찍기', 'camera', { capture: 'environment' });
  const album = picker('photo-album', '앨범에서 고르기', 'album', { multiple: true });

  function remove(id) {
    const wasCover = getIds()[0] === id;
    onChange(getIds().filter((x) => x !== id));
    update();
    toast('사진을 뺐어요', {
      action: '되돌리기',
      onAction: () => {
        const ids = getIds();
        if (!el.isConnected || ids.includes(id) || ids.length >= MAX_PHOTOS) return;
        onChange(wasCover ? [id, ...ids] : [...ids, id]);
        update();
      },
    });
  }

  const item = (id, i, ids) => {
    const photo = photos.get(id);
    return h('li', { class: i === 0 && 'photos__cover' },
      photoImg(i === 0 ? photo.blob : photo.thumb, { alt: `사진 ${i + 1}${i === 0 ? ', 대표' : ''}` }),
      h('button', { type: 'button', class: 'photos__remove', 'aria-label': `사진 ${i + 1} 빼기`, onclick: () => remove(id) }, icon('close')),
      i > 0 && h('button', {
        type: 'button', class: 'photos__mark', 'aria-label': `사진 ${i + 1} 대표로 정하기`,
        onclick: () => { onChange([id, ...getIds().filter((x) => x !== id)]); update(); },
      }, '대표로'),
      i === 0 && ids.length > 1 && h('span', { class: 'photos__mark' }, '대표'));
  };

  function update() {
    const ids = getIds();
    camera.hidden = ids.length >= MAX_PHOTOS;
    album.hidden = camera.hidden;
    el.classList.toggle('photos--some', ids.length > 0);
    keepFocus(el, () => el.replaceChildren(h('ul', null, ids.map(item)), h('div', { class: 'photos__adders' }, camera, album), status, problems));
  }

  update();
  return { el, whenReady: () => working };
}
