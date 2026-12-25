// 사전. 지금은 이름과 기본 정보만 있고, 고르면 바로 기록한다. 상세 화면은 4단계.

import { h } from '../dom.js';
import { go } from '../router.js';
import { listDrunk } from '../store.js';
import { tabbar } from '../components/bars.js';
import { dictList } from '../components/dict-list.js';

export async function dictScreen() {
  const drunk = await listDrunk();
  return {
    title: '사전',
    nodes: [
      h('main', null,
        h('h1', { class: 'page-title' }, '사전'),
        h('p', { class: 'dict__intro' }, '고르면 바로 기록할 수 있어요. 역사, 맛, 가격대는 준비 중이에요.'),
        dictList({ drunk, onPick: (item) => go(`#/record/${item.id}`) })),
      tabbar('#/dict'),
    ],
  };
}
