// 백업과 복원.

import { h, icon } from '../dom.js';
import {
  backupStatus, BackupError, canShare, download, getUndo, makeBackup, makeCsv, markBackedUp, photoStats, readBackup, restore, sendFile, summarize, undoRestore,
} from '../backup.js';
import { drankAtFromMs, formatDate, formatTime, joinParts } from '../format.js';
import { rememberCompleted } from '../progress.js';
import { refresh } from '../router.js';
import { linkWhiskies, listDrunk } from '../store.js';
import { toast } from '../toast.js';
import { returnBar, tabbar } from '../components/bars.js';

const when = (iso) => {
  const at = drankAtFromMs(Date.parse(iso));
  return `${formatDate(at)} ${formatTime(at)}`;
};
const amount = ({ whiskies, tastings, tags, photos }) =>
  joinParts(`위스키 ${whiskies}종`, `기록 ${tastings}건`, photos > 0 && `사진 ${photos}장`, tags > 0 && `내 태그 ${tags}개`);
const sizeOf = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`);

// 복원한 데이터도 앱을 연 때와 같이 정리한다. 축하는 띄우지 않는다.
async function settle() {
  await linkWhiskies();
  await rememberCompleted(await listDrunk());
}

export async function backupScreen() {
  // 공유 창은 누른 직후에만 열리므로 파일을 미리 만들어 둔다.
  const [status, undo, textFile, csvFile, drunk, photos] = await Promise.all([
    backupStatus(), getUndo(), makeBackup({ withPhotos: false }), makeCsv(), listDrunk(), photoStats(),
  ]);
  const here = { whiskies: drunk.length, tastings: drunk.reduce((sum, entry) => sum + entry.tastings.length, 0), tags: 0, photos: photos.count };

  /* 백업 */
  const describe = (last, withPhotos) => `마지막 백업: ${when(last)}${withPhotos || photos.count === 0 ? '' : ' (사진 제외)'}`;
  const lastLine = h('p', { class: 'field__hint' }, status.last && describe(status.last, status.photos));
  const nudge = status.nudge && h('p', { class: 'more__nudge' }, status.nudge);
  let withPhotos = photos.count > 0;
  let file = null; // 고른 방식의 파일. 만드는 중이면 null
  let photoFile = null;

  const share = h('button', { type: 'button', class: 'btn btn--main', onclick: () => backUp(sendFile) });
  const save = h('button', {
    type: 'button', class: 'text-btn', onclick: () => backUp((ready) => { download(ready); return true; }),
  }, '공유 대신 내려받기');
  function paintBackup(failed = false) {
    share.disabled = !file;
    share.textContent = file ? '백업 파일 내보내기' : failed ? '파일을 만들지 못했어요' : '파일을 준비하는 중';
    save.hidden = !file || !canShare(file);
  }
  async function prepare() {
    file = withPhotos ? photoFile : textFile;
    paintBackup();
    if (file) return;
    try {
      photoFile = await makeBackup({ withPhotos: true });
    } catch {
      if (withPhotos) paintBackup(true);
      return;
    }
    if (withPhotos) file = photoFile;
    paintBackup();
  }
  const kind = (value, title, help) => h('label', { class: 'restore__option' },
    h('input', { type: 'radio', name: 'kind', checked: value === withPhotos, onchange: () => { withPhotos = value; prepare(); } }),
    h('span', null, title, h('span', null, help)));
  const kinds = photos.count > 0 && h('fieldset', null, h('legend', { class: 'sr-only' }, '백업에 넣을 것'),
    kind(true, `사진 포함, 약 ${sizeOf(textFile.size + photos.bytes)}`, `기록과 사진 ${photos.count}장을 ZIP 파일 하나로 묶어요.`),
    kind(false, `글만, 약 ${sizeOf(textFile.size)}`, '사진은 들어가지 않아요. 새 기기에서 복원하면 사진이 없어요.'));

  async function backUp(send) {
    const included = withPhotos || photos.count === 0;
    try {
      if (!await send(file)) return;
      await markBackedUp(included);
    } catch {
      toast('백업 파일을 만들지 못했어요. 다시 눌러 주세요.');
      return;
    }
    if (nudge) nudge.hidden = true;
    lastLine.textContent = describe(new Date().toISOString(), included);
    toast('백업 파일을 내보냈어요. 잘 저장됐는지 확인해 주세요.');
  }

  /* 복원 */
  const preview = h('div', { class: 'restore' });
  const error = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const input = h('input', { type: 'file', class: 'sr-only', id: 'restore-file', accept: '.zip,.json,application/zip,application/json', onchange: choose });

  async function choose() {
    const [chosen] = input.files;
    input.value = ''; // 같은 파일을 다시 골라도 반응하게
    if (!chosen) return;
    preview.replaceChildren();
    error.hidden = true;
    try {
      showPreview(await readBackup(chosen));
    } catch (problem) {
      error.textContent = problem instanceof BackupError ? problem.message : '파일을 읽지 못했어요. 기존 기록은 그대로예요.';
      error.hidden = false;
    }
  }

  function showPreview({ createdAt, data }) {
    let mode = 'merge';
    let sure = false;
    const option = (value, title, help) => h('label', { class: 'restore__option' },
      h('input', { type: 'radio', name: 'mode', value, checked: value === mode, onchange: () => { mode = value; sure = false; paint(); } }),
      h('span', null, title, h('span', null, help)));
    const warning = h('p', { class: 'field__error', role: 'alert' });
    const summary = summarize(data);
    // 사진이 없는 파일로 전부 바꾸면 사진을 잃는다. 고르자마자 알린다.
    const losing = summary.photos === 0 && here.photos > 0;
    const photoWarning = h('p', { class: 'field__error', role: 'alert' });
    const run = h('button', {
      type: 'button', class: 'btn btn--main',
      onclick: async () => {
        if (mode === 'replace' && !sure) {
          sure = true;
          paint();
          return;
        }
        run.disabled = true;
        try {
          await restore(data, mode);
        } catch {
          run.disabled = false;
          error.textContent = '복원하지 못했어요. 기존 기록은 그대로예요.';
          error.hidden = false;
          return;
        }
        await settle().catch(() => {}); // 다음에 앱을 열 때 다시 한다
        toast('복원했어요. 이 화면에서 되돌릴 수 있어요.');
        refresh();
      },
    });
    function paint() {
      run.textContent = mode === 'merge' ? '합치기' : sure ? '네, 전부 바꿀게요' : '전부 바꾸기';
      warning.textContent = sure ? `이 기기의 ${amount(here)}을 지우고 파일 내용으로 바꿔요. 계속할까요?` : '';
      warning.hidden = !sure;
      photoWarning.textContent = losing && mode === 'replace' ? `이 파일에는 사진이 없어요. 전부 바꾸면 이 기기의 사진 ${here.photos}장이 모두 사라져요.` : '';
      photoWarning.hidden = !photoWarning.textContent;
    }
    paint();
    const title = h('h3', { tabindex: '-1' }, `${when(createdAt)}에 만든 백업`);
    preview.replaceChildren(title, h('p', null, amount(summary)),
      h('fieldset', null, h('legend', { class: 'sr-only' }, '복원 방법'),
        option('merge', '합치기', '이 기기의 기록에 더해요. 같은 기록은 나중에 고친 쪽을 남겨요.'),
        option('replace', '전부 바꾸기', '이 기기의 기록을 지우고 파일 내용만 남겨요.')),
      photoWarning, warning,
      h('div', { class: 'actionbar__pair' }, h('button', { type: 'button', class: 'btn', onclick: () => preview.replaceChildren() }, '취소'), run));
    title.focus();
  }

  async function goBack(event) {
    const button = event.currentTarget;
    if (!button.dataset.sure) {
      button.dataset.sure = 'yes';
      button.textContent = '되돌리면 복원 뒤에 남긴 기록은 사라져요. 되돌리기';
      return;
    }
    button.disabled = true;
    try {
      await undoRestore();
    } catch {
      button.disabled = false;
      toast('되돌리지 못했어요. 다시 눌러 주세요.');
      return;
    }
    toast('복원하기 전으로 되돌렸어요');
    refresh();
  }

  prepare();
  return {
    title: '백업과 복원',
    nodes: [
      returnBar(['더보기', '#/more']),
      h('main', { class: 'backup' },
        h('h1', null, '백업과 복원'),
        h('section', null,
          h('h2', null, '백업'),
          h('p', null, '모든 기록을 파일 하나로 내보내요. 클라우드나 메일에 보관해 두세요.'),
          nudge, lastLine, kinds, share, save),
        h('section', null,
          h('h2', null, '복원'),
          h('p', null, '백업 파일을 고르면 내용을 먼저 보여 드려요. 누르기 전에는 아무것도 바뀌지 않아요.'),
          input, h('label', { class: 'btn', for: 'restore-file' }, icon('file'), '백업 파일 고르기'),
          error, preview,
          undo && h('div', { class: 'restore__undo' },
            h('p', null, `${when(undo.at)}에 복원했어요.`),
            h('button', { type: 'button', class: 'btn', onclick: goBack }, '복원하기 전으로 되돌리기'))),
        h('section', null,
          h('h2', null, '엑셀로 보기'),
          h('p', null, '기록을 표(CSV)로 내보내요. 이 파일로는 복원할 수 없어요.'),
          h('button', {
            type: 'button', class: 'btn', onclick: () => sendFile(csvFile).catch(() => toast('파일을 만들지 못했어요')),
          }, 'CSV 내보내기'))),
      tabbar('#/more'),
    ],
  };
}
