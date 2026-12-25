// 위스키 정보. 사전에서 누르면 언제나 이 화면이 먼저고, 기록은 아래 버튼으로만 간다.

import { h, icon } from '../dom.js';
import { dictItem, itemDetails } from '../dict.js';
import { formatDate } from '../format.js';
import { getCompleted, groupHash, groupsOfItem, groupStatus, isScotch, tastedMap } from '../progress.js';
import { go, visit } from '../router.js';
import { getTags, getWishlist, listDrunk, toggleWish } from '../store.js';
import { toast } from '../toast.js';
import { actionbar, returnBar } from '../components/bars.js';
import { bottleSpot } from '../components/bottle.js';
import { count, glass, groupLabel } from '../components/glass.js';
import { preferenceLabel } from '../components/preference.js';
import { priceView } from '../components/price.js';
import { tagList } from '../components/tag-list.js';
import { notFoundScreen } from './simple.js';

const lines = (...parts) => parts.filter(Boolean).map((part, i) => (i ? [h('br'), part] : part));
const notYet = () => h('p', { class: 'info-page__empty' }, '아직 정리하지 못했어요.');

function review(entry, tags) {
  if (!entry) {
    return h('section', { class: 'invite' }, glass(0, 1, 30), h('p', null, '후기를 남기면 내 평가가 여기에 모여요.'));
  }
  const { whisky, tastings, preference } = entry;
  const quoted = tastings.find((t) => t.oneLiner);
  const tagged = tastings.find((t) => t.tags.length > 0);
  return h('section', { class: 'summary' },
    h('div', null,
      h('h2', null, '내 지난 평가'),
      h('p', { class: 'summary__sub' }, `${tastings.length}번 마심, 최근 ${formatDate(tastings[0].drankAt)}`),
      quoted && h('p', { class: 'summary__quote' }, `“${quoted.oneLiner}”`),
      tagged && [h('p', { class: 'summary__caption' }, '태그 강도'), tagList(tagged.tags, tags)],
      tastings.length > 1 && h('div', null,
        h('a', { class: 'text-btn', href: `#/compare/${encodeURIComponent(whisky.id)}` }, '지난 기록 비교하기', icon('next'))),
      h('button', {
        type: 'button', class: 'text-btn', onclick: () => visit(`#/whisky/${encodeURIComponent(whisky.id)}`),
      }, '지난 기록 모두 보기', icon('next'))),
    preferenceLabel(preference));
}

function wishButton(id, wished) {
  const button = h('button', {
    type: 'button', class: 'btn wish', 'aria-pressed': String(wished),
    onclick: async () => {
      button.disabled = true;
      try {
        const now = await toggleWish(id);
        button.setAttribute('aria-pressed', String(now));
        toast(now ? '위시리스트에 담았어요. 더보기에서 볼 수 있어요.' : '위시리스트에서 뺐어요');
      } catch {
        toast('위시리스트를 바꾸지 못했어요');
      }
      button.disabled = false;
    },
  }, icon('bookmark'), '위시리스트');
  return button;
}

export async function dictInfoScreen({ id }) {
  const item = dictItem(id);
  if (!item) return notFoundScreen('찾는 위스키가 없어요');
  const [drunk, completed, wishlist, details, tags] = await Promise.all([
    listDrunk(), getCompleted(), getWishlist(), itemDetails(id), getTags(),
  ]);
  const tasted = tastedMap(drunk);
  const entry = tasted.get(id);
  // 아는 줄만 보여 준다
  const tastes = [['향', details.nose], ['맛', details.palate], ['피니시', details.finish]].filter(([, text]) => text);
  const groups = groupsOfItem(item);
  const [country, ...area] = item.region.split(' ');

  return {
    title: item.name,
    nodes: [
      returnBar([groups[0].label, groupHash(groups[0])]),
      h('main', { class: 'info-page' },
        h('section', { class: 'info-page__hero' },
          bottleSpot(id, Boolean(entry), 'large'),
          h('div', null,
            h('h1', null, item.name),
            h('dl', { class: 'facts' },
              h('dt', null, '종류'), h('dd', null, lines(item.type, isScotch(item) && '스카치 위스키')),
              h('dt', null, '지역'), h('dd', null, lines(country, area.join(' '))),
              h('dt', null, '도수'), h('dd', { class: item.abv === null && 'unknown' }, item.abv === null ? '미확인' : `${item.abv}%`)))),
        review(entry, tags),
        h('div', { class: 'info-page__body' },
          h('section', null, h('h2', null, '맛'),
            tastes.length
              ? h('dl', { class: 'tastes' }, tastes.map(([name, text]) => [h('dt', null, name), h('dd', null, text)]))
              : notYet()),
          h('section', null, h('h2', null, '역사'), details.history ? h('p', null, details.history) : notYet()),
          h('section', null, priceView(details.price ?? null)),
          h('section', null, h('h2', null, '같은 분류'),
            h('div', { class: 'siblings' }, groups.map((group) => {
              const s = groupStatus(group, tasted, completed);
              return h('a', { href: groupHash(group), 'aria-label': groupLabel(group, s) },
                glass(s.done, s.total, 28), h('span', null, group.label, h('br'), count(s.done, s.total, 18)));
            }))))),
      actionbar(
        wishButton(id, id in wishlist),
        h('button', { type: 'button', class: 'btn btn--main', onclick: () => go(`#/record/${id}`) }, entry ? '다시 기록하기' : '후기 남기기')),
    ],
  };
}
