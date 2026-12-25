// 다음 한 잔: 추천한 술과 이유. 고르는 규칙은 js/taste.js의 recommend()이고, 아래 설명도 그 규칙대로 적는다.

import { h } from '../dom.js';
import { allDetails, dictItems } from '../dict.js';
import { formatInfo } from '../format.js';
import { findWords } from '../flavor-words.js';
import { shortRegion } from '../progress.js';
import { getTags, getWishlist, listDrunk } from '../store.js';
import { readTaste, recommend } from '../taste.js';
import { returnBar, tabbar } from '../components/bars.js';
import { bottleSpot } from '../components/bottle.js';
import { oneDecimal } from '../components/taste-shelf.js';
import { wishButton } from '../components/wish.js';

const PARTS = [['nose', '향'], ['palate', '맛'], ['finish', '피니시']];
const won = (n) => `${n.toLocaleString('ko-KR')}원`;

function priceLine(price) {
  if (!price) return h('p', { class: 'pick__price pick__price--none' }, '확인한 가격이 없어요');
  const [year, month] = price.checkedAt.split('-').map(Number);
  return h('p', { class: 'pick__price' }, h('b', null, `${won(price.min)}부터`), ` ${price.volumeMl}ml`, h('br'),
    `${price.basis ? `${price.basis}, ` : ''}${year}년 ${month}월`);
}

// 태그와 겹친 낱말에 밑줄을 긋는다
function underlined(text, tagIds) {
  const spans = tagIds.flatMap((id) => findWords(id, text)).sort((a, b) => a[0] - b[0]);
  const out = [];
  let done = 0;
  for (const [start, end] of spans) {
    if (start < done) continue;
    out.push(text.slice(done, start), h('u', null, text.slice(start, end)));
    done = end;
  }
  return done ? [...out, text.slice(done)] : null; // 겹친 낱말이 없는 줄은 보이지 않는다
}

function pickView({ item, detail, liked, disliked, type }, wishlist) {
  const lines = PARTS.map(([part, name]) => [name, detail[part] && underlined(detail[part], liked.map(({ tag }) => tag.id))]).filter(([, text]) => text);
  return h('article', { class: 'pick' },
    h('div', { class: 'pick__head' }, bottleSpot(item.id, false, 'pick'),
      h('div', null, h('h2', null, item.name),
        h('p', { class: 'pick__info' }, formatInfo({ ...item, region: shortRegion(item) })), priceLine(detail.price))),
    h('h3', null, '내 기록에서 좋았던 것'),
    h('ul', null,
      liked.map(({ tag, entries, count, mean }) => h('li', null, h('b', null, tag.name), `: ${entries[0].whisky.name} 등 ${count}종, 평균 ${oneDecimal(mean)}`)),
      type && h('li', null, h('b', null, type.name), `: ${type.count}종, 평균 ${oneDecimal(type.mean)}`)),
    h('h3', null, '이 술의 사전 설명'),
    h('dl', null, lines.map(([name, text]) => [h('dt', null, name), h('dd', null, text)])),
    disliked.length > 0 && h('p', { class: 'pick__but' }, `덜 맞았던 ${disliked.map(({ tag }) => tag.name).join(', ')}도 설명에 있어요.`),
    h('div', { class: 'pick__actions' },
      wishButton(item.id, item.id in wishlist, { pressedText: '위시리스트에 있음' }),
      h('a', { class: 'btn', href: `#/dict/w/${item.id}`, 'aria-label': `${item.name} 사전 보기` }, '사전 보기')));
}

function howItWorks({ cap, tooStrong }) {
  return h('section', { class: 'taste__how' }, h('h2', null, '어떻게 골랐나요'),
    h('ul', null,
      h('li', null, '마음에 들었던 향과 맛이 사전 설명에 나오면, 그 평균이 내 평균보다 높은 만큼 점수를 더했어요. 선호도를 3종 이상 남긴 종류도 평균이 더 높으면 똑같이 더했어요. 덜 맞았던 것이 나오면 그만큼 뺐어요.'),
      h('li', null, '점수가 같으면 싼 술이 먼저예요. 같은 종류는 2종까지만 골랐어요.'),
      h('li', null, cap
        ? `마셔 본 술 중 가장 비싼 ${cap.name}(${cap.price.volumeMl}ml ${won(cap.price.min)})보다 비싼 술은 뺐어요. 용량이 다르면 100ml 값으로 견줘요. 가격을 모르는 술은 빼지 않았어요.`
        : '마셔 본 술 중 가격을 확인한 것이 없어서, 비싼 술을 가려내지 못했어요.'),
      tooStrong && h('li', null, '화끈함이 덜 맞아서 50도 이상인 술은 뺐어요.'),
      h('li', null, '맛 설명이 아직 없는 술은 뺐어요. 태그의 강도와 직접 추가한 태그는 쓰지 않았어요.')),
    h('p', null, '실제 느낌은 다를 수 있어요.'));
}

export async function tasteNextScreen() {
  const [drunk, tags, details, wishlist] = await Promise.all([listDrunk(), getTags(), allDetails(), getWishlist()]);
  const result = recommend(readTaste(drunk, tags), dictItems(), details);
  return {
    title: '다음 한 잔',
    nodes: [
      returnBar(['취향', '#/taste']),
      h('main', { class: 'taste taste--sub' },
        h('h1', null, '다음 한 잔'),
        result.picks.length
          ? [h('p', { class: 'taste__sub' }, '마음에 들었던 향과 맛이 사전 설명에도 있는, 안 마셔 본 위스키예요.'),
            result.picks.map((pick) => pickView(pick, wishlist)), howItWorks(result)]
          : h('p', { class: 'taste__sub' }, '지금은 기록과 이어지는 술을 찾지 못했어요.')),
      tabbar('#/taste'),
    ],
  };
}
