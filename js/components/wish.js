// 위시리스트에 담고 빼는 단추.

import { h, icon } from '../dom.js';
import { toggleWish } from '../store.js';
import { toast } from '../toast.js';

// 눌린 상태는 aria-pressed로 알린다. pressedText는 눈에 보이는 글자만 바꾼다.
export function wishButton(id, wished, { pressedText = '위시리스트' } = {}) {
  const text = h('span', { 'aria-hidden': 'true' });
  const button = h('button', {
    type: 'button', class: 'btn wish', 'aria-label': '위시리스트',
    onclick: async () => {
      button.disabled = true;
      try {
        const now = await toggleWish(id);
        paint(now);
        toast(now ? '위시리스트에 담았어요. 더보기에서 볼 수 있어요.' : '위시리스트에서 뺐어요');
      } catch {
        toast('위시리스트를 바꾸지 못했어요');
      }
      button.disabled = false;
    },
  }, icon('bookmark'), text);
  function paint(on) {
    button.setAttribute('aria-pressed', String(on));
    text.textContent = on ? pressedText : '위시리스트';
  }
  paint(wished);
  return button;
}
