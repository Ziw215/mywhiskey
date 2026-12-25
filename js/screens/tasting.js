// 기록 하나 보기. 여기서 수정하거나 지운다.

import { h } from '../dom.js';
import { formatDate, formatTime } from '../format.js';
import { finishTo, go, refresh } from '../router.js';
import { deleteTasting, getPhotos, getTags, getTasting, restoreTasting } from '../store.js';
import { colorName } from '../tags.js';
import { toast } from '../toast.js';
import { facts } from '../components/facts.js';
import { photoImg } from '../components/photo-img.js';
import { openPhotos } from '../components/photo-viewer.js';
import { preferenceLabel } from '../components/preference.js';
import { tagFacts } from '../components/tag-list.js';
import { actionbar, backbar } from '../components/bars.js';
import { notFoundScreen } from './simple.js';

async function undoDelete(tasting) {
  try {
    await restoreTasting(tasting);
  } catch {
    toast('되돌리지 못했어요', { action: '다시 시도', onAction: () => undoDelete(tasting) });
    return;
  }
  toast('기록을 되돌렸어요');
  if (!document.getElementById('record')) refresh(); // 폼을 쓰는 중이면 건드리지 않는다
}

export async function tastingScreen({ id }) {
  const [found, tags] = await Promise.all([getTasting(id), getTags()]);
  if (!found) return notFoundScreen('찾는 기록이 없어요');
  const { tasting, whisky } = found;
  const photos = [...(await getPhotos(tasting.photoIds)).values()];
  const whiskyHash = `#/whisky/${encodeURIComponent(whisky.id)}`;

  const remove = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await deleteTasting(tasting.id);
    } catch {
      button.disabled = false;
      toast('지우지 못했어요. 기록은 그대로 있어요.');
      return;
    }
    if (button.isConnected) finishTo(whiskyHash); // 지우는 사이 다른 화면으로 갔으면 그대로 둔다
    toast('기록을 지웠어요', { action: '되돌리기', onAction: () => undoDelete(tasting) });
  };

  return {
    title: whisky.name,
    nodes: [
      backbar(whisky.name, () => finishTo(whiskyHash)),
      h('main', null,
        h('article', { class: 'tasting' },
          h('div', { class: 'tasting__head' }, h('h1', null, whisky.name), preferenceLabel(tasting.preference)),
          tasting.oneLiner && h('p', { class: 'tasting__quote' }, `“${tasting.oneLiner}”`),
          photos.length > 0 && h('ul', { class: 'tasting__photos' }, photos.map((photo, i) => h('li', null,
            h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 크게 보기`, onclick: () => openPhotos(photos, i) },
              photoImg(i === 0 ? photo.blob : photo.thumb))))),
          tasting.tags.length > 0 && h('section', { class: 'tasting__part' },
            h('h2', null, '태그 강도'), facts(tagFacts(tasting.tags, tags))),
          tasting.review && h('section', { class: 'tasting__part' }, h('h2', null, '후기'), h('p', { class: 'tasting__review' }, tasting.review)),
          facts([
            ['색', colorName(tasting.color)],
            ['마신 때', `${formatDate(tasting.drankAt, { weekday: true })} ${formatTime(tasting.drankAt)}`],
            ['장소', tasting.place?.name],
          ]))),
      actionbar(
        h('button', { type: 'button', class: 'btn', onclick: remove }, '삭제'),
        h('button', { type: 'button', class: 'btn btn--main', onclick: () => go(`#/tasting/${tasting.id}/edit`) }, '수정')),
    ],
  };
}
