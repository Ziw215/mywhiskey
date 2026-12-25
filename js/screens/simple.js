// 내용이 짧은 화면들: 준비 중, 없는 주소, 저장소 오류.

import { h, icon } from '../dom.js';
import { dictItem } from '../dict.js';
import { refresh } from '../router.js';
import { getWishlist } from '../store.js';
import { tabbar } from '../components/bars.js';

const page = (title, active, ...body) => ({
  title,
  nodes: [
    h('main', null, h('h1', { class: 'page-title' }, title), h('div', { class: 'notice' }, body)),
    tabbar(active),
  ],
});

export const tasteScreen = () => page('취향', '#/taste',
  h('h2', null, '준비 중이에요'), h('p', null, '쌓인 기록으로 내 취향을 정리해 보여 줄 거예요.'));

export async function moreScreen() {
  const count = Object.keys(await getWishlist()).filter(dictItem).length;
  return page('더보기', '#/more',
    h('a', { class: 'more__link', href: '#/wish' }, icon('bookmark'), h('span', null, '위시리스트'), h('span', { class: 'more__count' }, `${count}종`), icon('next')),
    h('h2', null, '백업은 준비 중이에요'),
    h('p', null, '기록은 지금 이 기기에만 저장돼요. 앱을 지우거나 브라우저 데이터를 지우면 기록도 사라집니다.'));
}

export const notFoundScreen = (message = '없는 화면이에요') => page('위스키 노트', null,
  h('h2', null, message), h('p', null, '지웠거나 주소가 바뀌었을 수 있어요.'),
  h('a', { class: 'btn', href: '#/' }, '마신 위스키로'));

export const errorScreen = (error) => page('위스키 노트', null,
  h('h2', null, '기록을 불러오지 못했어요'),
  h('p', null, error?.name === 'VersionError'
    ? '앱이 새 버전으로 바뀌었어요. 앱을 닫았다가 다시 열어 주세요.'
    : '개인정보 보호 모드이거나 저장 공간이 부족하면 이럴 수 있어요.'),
  h('button', { type: 'button', class: 'btn', onclick: refresh }, '다시 시도'));
