// 병 이미지 출처: 촬영자, 원본, 라이선스, 고친 점. 내용은 data/bottle-credits.json.

import { h } from '../dom.js';
import { dictItem } from '../dict.js';
import { returnBar, tabbar } from '../components/bars.js';
import { bottleSpot } from '../components/bottle.js';

async function loadCredits() {
  const response = await fetch('data/bottle-credits.json');
  if (!response.ok) throw new Error('병 이미지 출처를 읽지 못했습니다');
  return Object.entries((await response.json()).items);
}

const outside = (href, text, label) =>
  h('a', { href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${label}, 새 창` }, text);

function creditRow([id, credit]) {
  const name = dictItem(id)?.name ?? id;
  return h('li', { class: 'credit' },
    bottleSpot(id, false, 'small'),
    h('div', null,
      h('h2', null, name),
      h('p', null, `촬영 ${credit.author}`),
      h('p', { class: 'credit__changes' }, `고친 점: ${credit.changes}`),
      h('p', { class: 'credit__links' },
        outside(credit.source, '원본 사진', `${name} 원본 사진`),
        outside(credit.licenseUrl, credit.license, `${name} 라이선스 ${credit.license}`),
        credit.authorUrl && outside(credit.authorUrl, '촬영자', `${name} 촬영자 ${credit.author}`))));
}

export async function creditsScreen() {
  const credits = await loadCredits();
  return {
    title: '이미지 출처',
    nodes: [
      returnBar(['더보기', '#/more']),
      h('main', { class: 'dict-group' },
        h('h1', null, '이미지 출처'),
        h('p', { class: 'field__hint' }, '사전의 병 사진은 아래 분들이 공개한 사진을 고쳐서 썼어요. 고친 이미지도 원본과 같은 라이선스로 쓸 수 있어요.'),
        h('ul', { class: 'credits' }, credits.map(creditRow)),
        h('p', { class: 'field__hint' }, '촬영자나 위스키 회사가 이 앱을 보증하거나 후원하는 것은 아니에요. 상표와 라벨의 권리는 각 회사에 있어요. 사진이 없는 위스키는 기본 병 그림으로 보여요.')),
      tabbar('#/more'),
    ],
  };
}
