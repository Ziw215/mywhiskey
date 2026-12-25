import { h } from './dom.js';

let last = null;

// 짧은 알림. 새 알림이 오면 앞의 것을 대신한다. sticky는 누를 때까지 남는다.
export function toast(message, { action, onAction, sticky = false } = {}) {
  const el = h('div', { class: 'toast' },
    h('p', null, message),
    action && h('button', { type: 'button', class: 'text-btn', onclick: () => { el.remove(); onAction(); } }, action));
  if (sticky) document.getElementById('toasts').append(el);
  else showBriefly(el, action ? 8000 : 3500);
}

// 직접 만든 알림을 잠깐 띄운다.
export function showBriefly(el, ms) {
  last?.remove();
  last = el;
  setTimeout(() => el.remove(), ms);
  document.getElementById('toasts').append(el);
}
