// 기록 화면 위에 뜨는 "사전에서 고르기" 창. 뒤로가기나 Esc로도 닫힌다.

import { h, icon } from '../dom.js';
import { closeOverlay, openOverlay } from '../router.js';
import { dictList } from './dict-list.js';

export function openDictPicker({ drunk, onPick }) {
  const dialog = h('dialog', {
    class: 'picker', 'aria-labelledby': 'picker-title',
    oncancel: (event) => { event.preventDefault(); closeOverlay(); },
    // 브라우저가 스스로 닫은 경우(안드로이드 뒤로가기 등)에도 방문 기록을 맞춘다.
    onclose: () => { dialog.remove(); closeOverlay(); },
  },
  h('div', { class: 'topbar' },
    h('button', { type: 'button', 'aria-label': '사전 닫기', onclick: closeOverlay }, icon('close')),
    h('h2', { id: 'picker-title' }, '사전에서 고르기')),
  dictList({
    drunk,
    onPick: async (item) => {
      await closeOverlay();
      onPick(item);
    },
  }));
  document.body.append(dialog);
  dialog.showModal();
  openOverlay(() => dialog.close());
}
