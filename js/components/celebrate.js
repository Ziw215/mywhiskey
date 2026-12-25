// 저장으로 분류를 처음 채웠거나 다 모았을 때 한 번 알린다. 저장 한 번에 하나만.

import { h, icon } from '../dom.js';
import { findMilestone, groupHash, rememberCompleted } from '../progress.js';
import { closeOverlay, go, openOverlay } from '../router.js';
import { listDrunk } from '../store.js';
import { showBriefly } from '../toast.js';
import { dictBottle } from './bottle.js';
import { count, glass } from './glass.js';

// 받침이 있으면 '을', 없으면 '를'
const withObject = (word) => `${word}${(word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? '을' : '를'}`;

// before: 저장하기 전의 listDrunk(). 알렸으면 true.
export async function celebrate(before) {
  const after = await listDrunk();
  await rememberCompleted(after);
  const milestone = findMilestone(before, after);
  if (!milestone) return false;
  if (milestone.kind === 'complete') showComplete(milestone.group);
  else showFirst(milestone);
  return true;
}

function showFirst({ group, done }) {
  const total = group.items.length;
  const el = h('div', { class: 'toast first' },
    glass(done, total, 60),
    h('div', { class: 'first__text' },
      h('p', null, '기록을 저장했어요'),
      h('p', { class: 'first__title' }, `${group.label}의 첫 위스키`),
      count(done, total, 22)),
    h('button', { type: 'button', class: 'first__close', 'aria-label': '알림 닫기', onclick: () => el.remove() }, icon('close')));
  showBriefly(el, 8000);
}

function showComplete(group) {
  const total = group.items.length;
  const bottles = group.items.slice(0, 4).map((item) => dictBottle(item.id, 'small'));
  const dialog = h('dialog', {
    class: 'complete', 'aria-labelledby': 'complete-title',
    oncancel: (event) => { event.preventDefault(); closeOverlay(); },
    onclose: () => { dialog.remove(); closeOverlay(); },
  },
  h('div', { class: 'complete__shelf', 'aria-hidden': 'true' }, bottles.slice(0, 2), glass(total, total, 84), bottles.slice(2)),
  h('div', { class: 'complete__title' }, h('h2', { id: 'complete-title' }, `${withObject(group.label)} 다 모았어요`), count(total, total, 28)),
  h('p', null, `기록을 저장했어요. 사전에 있는 ${group.label} 위스키를 모두 맛봤어요.`),
  h('div', { class: 'complete__buttons' },
    h('button', { type: 'button', class: 'btn', onclick: closeOverlay }, '닫기'),
    h('button', {
      type: 'button', class: 'btn btn--main',
      onclick: async () => { await closeOverlay(); go(groupHash(group)); },
    }, `${group.label} 목록 보기`)));
  document.body.append(dialog);
  dialog.showModal();
  openOverlay(() => dialog.close());
}
