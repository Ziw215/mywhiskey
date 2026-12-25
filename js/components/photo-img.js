// 저장된 사진 보여 주기.

import { h } from '../dom.js';

// Blob을 img로. 다 읽으면 주소를 바로 놓아주므로 따로 정리할 것이 없다. 깨졌으면 onBroken()
export function photoImg(blob, { alt = '', onBroken } = {}) {
  const url = URL.createObjectURL(blob);
  const release = () => URL.revokeObjectURL(url);
  return h('img', { alt, onload: release, onerror: () => { release(); onBroken?.(); }, src: url });
}

// 목록과 상세의 대표 사진. 사진을 못 읽으면 fallback()이 만든 그림으로 바꾼다.
export function coverPhoto(photo, kind, fallback) {
  const el = h('div', { class: `cover cover--${kind}` });
  el.append(photoImg(photo.thumb, { alt: '내가 찍은 사진', onBroken: () => el.replaceWith(fallback()) }));
  return el;
}
