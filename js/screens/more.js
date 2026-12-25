// 더보기: 위시리스트, 내 태그, 백업, 이미지 출처.

import { h, icon } from '../dom.js';
import { backupStatus } from '../backup.js';
import { dictItem } from '../dict.js';
import { drankAtFromMs, formatDate } from '../format.js';
import { getTags, getWishlist } from '../store.js';
import { isUserTag } from '../tags.js';
import { tabbar } from '../components/bars.js';

const link = (hash, iconName, text, value) => h('li', null,
  h('a', { class: 'more__link', href: hash }, icon(iconName), h('span', null, text), h('span', { class: 'more__count' }, value), icon('next')));

export async function moreScreen() {
  const [wishlist, tags, backup] = await Promise.all([getWishlist(), getTags(), backupStatus()]);
  return {
    title: '더보기',
    nodes: [
      h('main', { class: 'more' },
        h('h1', null, '더보기'),
        h('ul', null,
          link('#/wish', 'bookmark', '위시리스트', `${Object.keys(wishlist).filter(dictItem).length}종`),
          link('#/tags', 'taste', '내 태그', `${[...tags.values()].filter(isUserTag).length}개`),
          link('#/backup', 'file', '백업과 복원', backup.last ? formatDate(drankAtFromMs(Date.parse(backup.last))) : '백업 안 함'),
          link('#/credits', 'album', '이미지 출처', null)),
        backup.nudge && h('p', { class: 'more__nudge' }, backup.nudge),
        h('p', { class: 'field__hint' }, '기록은 이 기기에만 저장돼요. 앱을 지우거나 브라우저 데이터를 지우면 기록도 사라집니다.')),
      tabbar('#/more'),
    ],
  };
}
