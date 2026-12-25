// 사진 크게 보기. 뒤로가기나 Esc로 닫힌다.

import { h, icon } from '../dom.js';
import { closeOverlay, openOverlay } from '../router.js';
import { photoImg } from './photo-img.js';

export function openPhotos(photos, start) {
  let index = start;
  const holder = h('div', { class: 'viewer__photo' });
  const count = h('p', { role: 'status' });
  const move = (step) => { index = (index + step + photos.length) % photos.length; paint(); };
  const dialog = h('dialog', {
    class: 'viewer', 'aria-label': '사진 크게 보기',
    oncancel: (event) => { event.preventDefault(); closeOverlay(); },
    onclose: () => { dialog.remove(); closeOverlay(); },
    onkeydown: (event) => {
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
    },
  },
  h('div', { class: 'topbar' },
    h('button', { type: 'button', 'aria-label': '사진 닫기', onclick: closeOverlay }, icon('close')), count),
  holder,
  photos.length > 1 && h('div', { class: 'viewer__move' },
    h('button', { type: 'button', class: 'btn', onclick: () => move(-1) }, '이전 사진'),
    h('button', { type: 'button', class: 'btn', onclick: () => move(1) }, '다음 사진')));
  function paint() {
    count.textContent = `${index + 1}/${photos.length}`;
    holder.replaceChildren(photoImg(photos[index].blob, { alt: `사진 ${index + 1}` }));
  }
  paint();
  document.body.append(dialog);
  dialog.showModal();
  openOverlay(() => dialog.close());
}
