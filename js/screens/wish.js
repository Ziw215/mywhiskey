// 위시리스트. 마신 뒤에도 직접 뺄 때까지 남는다.

import { h } from '../dom.js';
import { dictItem } from '../dict.js';
import { tastedMap } from '../progress.js';
import { getWishlist, listDrunk } from '../store.js';
import { returnBar, tabbar } from '../components/bars.js';
import { dictRows } from '../components/dict-row.js';

export async function wishScreen() {
  const [wishlist, drunk] = await Promise.all([getWishlist(), listDrunk()]);
  const items = Object.entries(wishlist)
    .sort(([, a], [, b]) => b.localeCompare(a)) // 최근에 담은 것부터
    .map(([id]) => dictItem(id)).filter(Boolean);
  return {
    title: '위시리스트',
    nodes: [
      returnBar(['더보기', '#/more']),
      h('main', { class: 'dict-group' },
        h('h1', null, '위시리스트'),
        items.length
          ? dictRows(items, tastedMap(drunk))
          : h('p', { class: 'dict__status' }, '아직 담은 위스키가 없어요. 사전의 위스키 정보에서 담을 수 있어요.')),
      tabbar('#/more'),
    ],
  };
}
