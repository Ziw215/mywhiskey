// 위스키 상세: 정보와 모든 기록.

import { h, icon } from '../dom.js';
import { dictItem } from '../dict.js';
import { formatDate, formatTime, joinParts } from '../format.js';
import { go, visit } from '../router.js';
import { getPhotos, getTags, getWhisky } from '../store.js';
import { bottle } from '../components/bottle.js';
import { facts } from '../components/facts.js';
import { coverPhoto } from '../components/photo-img.js';
import { preferenceLabel } from '../components/preference.js';
import { topTagNames } from '../components/tag-list.js';
import { actionbar, returnBar } from '../components/bars.js';
import { notFoundScreen } from './simple.js';

const record = (tasting, tags) => h('li', null,
  h('a', { href: `#/tasting/${tasting.id}` },
    h('span', null,
      h('span', { class: 'records__when' },
        joinParts(`${formatDate(tasting.drankAt)} ${formatTime(tasting.drankAt)}`, tasting.place?.name)),
      tasting.oneLiner,
      tasting.tags.length > 0 && h('span', { class: 'records__tags' }, topTagNames([tasting], tags).join(', '))),
    preferenceLabel(tasting.preference, { small: true })));

export async function whiskyScreen({ id }) {
  const [entry, tags] = await Promise.all([getWhisky(id), getTags()]);
  if (!entry) return notFoundScreen('찾는 위스키가 없어요');
  const { whisky, tastings, preference } = entry;
  const latest = tastings[0];
  const [cover] = (await getPhotos(latest?.photoIds.slice(0, 1) ?? [])).values();
  const drawing = () => bottle(whisky, 'bottle', { color: tastings.find((t) => t.color)?.color });
  const quoted = tastings.find((t) => t.oneLiner);

  return {
    title: whisky.name,
    nodes: [
      returnBar(['마신 위스키', '#/']),
      h('main', null,
        h('section', { class: 'hero' },
          cover ? coverPhoto(cover, 'hero', drawing) : drawing(),
          h('div', { class: 'hero__text' },
            h('h1', null, whisky.name),
            facts([['종류', whisky.type], ['지역', whisky.region], ['도수', whisky.abv !== null && `${whisky.abv}%`]]),
            dictItem(whisky.dictId) && h('button', {
              type: 'button', class: 'text-btn', onclick: () => visit(`#/dict/w/${whisky.dictId}`),
            }, icon('book'), '사전 보기'))),
        latest && h('section', { class: 'summary' },
          h('div', null,
            h('h2', null, `${tastings.length}번 마심`),
            h('p', { class: 'summary__sub' }, `최근 ${formatDate(latest.drankAt)}`),
            tastings.length > 1 && quoted && h('p', { class: 'summary__quote' }, `“${quoted.oneLiner}”`),
            tastings.length > 1 && h('a', { class: 'text-btn', href: `#/compare/${encodeURIComponent(whisky.id)}` }, '지난 기록 비교하기', icon('next'))),
          preferenceLabel(preference)),
        h('section', { class: 'records' },
          h('h2', null, '모든 기록'),
          latest
            ? h('ul', null, tastings.map((t) => record(t, tags)))
            : h('p', { class: 'field__hint' }, '남은 기록이 없어요.'))),
      actionbar(h('button', {
        type: 'button', class: 'btn btn--main', onclick: () => go(`#/record/${encodeURIComponent(whisky.id)}`),
      }, latest ? '다시 기록하기' : '기록하기')),
    ],
  };
}
