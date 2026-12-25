// 초심자 가이드의 단계와 안내 문구. 정답을 묻는 시험처럼 들리지 않게 쓴다.

import { h, icon } from '../dom.js';

export const STEPS = ['start', 'color', 'nose', 'palate', 'finish', 'final'];
export const STEP_NAMES = { start: '위스키', color: '색', nose: '향', palate: '맛', finish: '피니시', final: '마무리' };

const TEXTS = {
  color: ['어떤 색에 가까운가요?', '밝은 벽이나 흰 종이 앞에 잔을 대고 보세요. 진하다고 더 좋은 술은 아니에요.'],
  nose: ['어떤 향이 먼저 떠오르나요?', '코를 잔에서 조금 떼고 입을 살짝 벌린 채 천천히 맡아 보세요. 비슷하다 싶으면 골라도 됩니다.'],
  palate: ['입안에서는 어떤 맛이 났나요?', '조금만 머금고 혀 위에서 천천히 굴려 보세요. 너무 톡 쏘면 물을 한두 방울 넣어도 좋아요.'],
  finish: ['삼킨 뒤에 무엇이 남았나요?', '코로 천천히 숨을 내쉬면서 떠올려 보세요. 금방 사라졌다면 그냥 넘어가도 됩니다.'],
  final: ['얼마나 강했나요?', '좋고 싫음이 아니라 세기만 골라 주세요. 고르지 않아도 저장돼요.'],
};

export function stepIntro(step) {
  const [question, help] = TEXTS[step];
  return h('div', { class: 'step-intro' },
    h('h2', { class: 'step-intro__title', tabindex: '-1' }, question),
    h('p', null, help));
}

// 진행 단계. 눌러서 옮겨 갈 수 있다. hasPick(step): 그 단계에서 고른 것이 있는지
export function stepper(current, hasPick, onGo) {
  const now = STEPS.indexOf(current);
  return h('ol', { class: 'stepper', 'aria-label': '진행 단계' }, STEPS.slice(1).map((step) => {
    const index = STEPS.indexOf(step);
    return h('li', { class: index < now ? 'passed' : index === now && 'now' },
      h('button', { type: 'button', 'aria-current': index === now && 'step', onclick: () => onGo(step) },
        h('span', null, STEP_NAMES[step], index !== now && hasPick(step) && [' ', icon('check'), h('span', { class: 'sr-only' }, '고름')])));
  }));
}
