// 기록하기와 기록 수정.
//
// 두 가지 모양이 같은 폼 값을 쓴다.
//   빠른 방식: 한 화면에 모든 칸. 수정할 때도 이 모양이다.
//   가이드: 위스키 → 색 → 향 → 맛 → 피니시 → 마무리. 단계는 방문 기록에도 남아 뒤로가기로 돌아간다.

import { h, icon, isComposingKey } from '../dom.js';
import { dictItem, findByItem, itemDetails } from '../dict.js';
import { toWallInput } from '../format.js';
import { cameFrom, close, currentSub, dropSubs, finishTo, goSub, listenSub } from '../router.js';
import {
  addPhoto, deleteDraft, findTarget, getDraft, getHiddenPlaces, getPhotos, getSetting, getTags, getTasting, listDrunk,
  listWhiskies, putDraft, requestPersistence, saveTasting, setSetting,
} from '../store.js';
import { colorName, PARTS, tagName } from '../tags.js';
import { toast } from '../toast.js';
import { celebrate } from '../components/celebrate.js';
import { colorPicker } from '../components/color-picker.js';
import { STEP_NAMES, stepIntro, stepper, STEPS } from '../components/guide.js';
import { intensityList } from '../components/intensity.js';
import { photoField } from '../components/photo-field.js';
import { placeField } from '../components/place-field.js';
import { preferencePicker } from '../components/preference.js';
import { tagAdder } from '../components/tag-adder.js';
import { tagPicker } from '../components/tag-picker.js';
import { timeField } from '../components/time-field.js';
import { EMPTY_WHISKY, whiskyFields, whiskyForm } from '../components/whisky-fields.js';
import { notFoundScreen } from './simple.js';

// 초안에도 이 모양으로 저장한다. step은 가이드에서 보던 단계, startedAt은 쓰기 시작한 시각.
const EMPTY = {
  ...EMPTY_WHISKY, color: null, tags: [], preference: null, oneLiner: '', review: '',
  photoIds: [], wall: '', wallFrom: null, place: '', step: null, startedAt: null,
};

export const newRecordScreen = () => recordScreen({ draftId: 'draft:new', initial: EMPTY });

// 다시 기록하기, 또는 사전에서 온 기록하기
export async function againScreen({ id }) {
  const whiskies = await listWhiskies();
  const item = dictItem(id);
  const whisky = whiskies.find((w) => w.id === id) ?? (item && findByItem(whiskies, item));
  if (!whisky && !item) return notFoundScreen('찾는 위스키가 없어요');
  return recordScreen({ draftId: `draft:new:${whisky?.id ?? id}`, initial: { ...EMPTY, ...whiskyForm(whisky, item) } });
}

export async function editScreen({ id }) {
  const found = await getTasting(id);
  if (!found) return notFoundScreen('찾는 기록이 없어요');
  const { tasting, whisky } = found;
  return recordScreen({
    draftId: `draft:${id}`,
    editing: tasting,
    initial: {
      ...EMPTY,
      ...whiskyForm(whisky, null),
      color: tasting.color,
      tags: tasting.tags,
      preference: tasting.preference,
      oneLiner: tasting.oneLiner,
      review: tasting.review,
      photoIds: tasting.photoIds,
      wall: toWallInput(tasting.drankAt),
      place: tasting.place?.name ?? '',
    },
  });
}

async function recordScreen({ draftId, initial, editing = null }) {
  const [draft, drunk, whiskies, tags, savedGuide, hiddenPlaces] = await Promise.all([
    getDraft(draftId), listDrunk(), listWhiskies(), getTags(), getSetting('guide', null), getHiddenPlaces(),
  ]);
  const photos = await getPhotos([...new Set([...initial.photoIds, ...(draft?.photoIds ?? [])])]);
  let guide = savedGuide;
  const title = editing ? '기록 수정' : '기록하기';
  // 화면 틀은 그대로 두고 폼만 다시 만든다(지우고 새로 쓰기, 되돌리기).
  const frame = { title: h('h1', null, title), corner: h('div', { class: 'topbar__corner' }), bar: h('div', { class: 'actionbar__inner' }) };
  const holder = h('div');

  // 폼을 다시 만들면 옛 폼에서 뒤늦게 끝난 일(사진 줄이기)이 초안을 건드리지 못하게 한다.
  let session;
  const build = (values, restored) => {
    session = { alive: true };
    holder.replaceChildren(recordForm({
      session, form: { ...initial, ...values }, restored, guide, onGuide: (on) => { guide = on; },
      drunk, whiskies, tags, photos, hiddenPlaces, editing, draftId, frame, title, startOver,
    }));
  };

  async function startOver(oldForm) {
    session.alive = false;
    try {
      await deleteDraft(draftId);
    } catch {
      session.alive = true;
      toast('쓰던 내용을 지우지 못했어요');
      return;
    }
    await dropSubs();
    build(initial, false);
    toast('쓰던 내용을 지웠어요', {
      action: '되돌리기',
      onAction: async () => {
        await putDraft(draftId, oldForm).catch(() => {});
        if (!holder.isConnected) return;
        await dropSubs();
        build(oldForm, true);
      },
    });
  }

  build(draft ?? initial, Boolean(draft));

  return {
    title,
    nodes: [
      h('header', { class: 'topbar' },
        h('button', { type: 'button', 'aria-label': '닫기', onclick: () => close('#/') }, icon('close')),
        frame.title, frame.corner),
      h('main', null, holder),
      h('div', { class: 'actionbar' }, frame.bar),
    ],
  };
}

function recordForm({
  session, form, restored, guide, onGuide, drunk, whiskies, tags, photos, hiddenPlaces, editing, draftId, frame, title, startOver,
}) {
  // 수정 중인 기록이 원래 속한 위스키
  const own = editing && drunk.find((entry) => entry.whisky.id === editing.whiskyId);
  let guided = guide === true && !editing;
  let step = null; // 가이드일 때만
  let focusNext = null; // 단계를 옮긴 뒤 제목 대신 초점을 줄 칸
  let dirty = restored;
  let saving = false;
  let saveLabel = '저장';
  let finished = false; // 저장이 끝난 뒤에는 초안을 다시 만들지 않는다
  let draftFailed = false;

  // 바꿀 때마다 바로 보관해서, 앱이 갑자기 닫혀도 남는다.
  function change(patch) {
    Object.assign(form, patch);
    form.startedAt ??= new Date().toISOString();
    dirty = true;
    if (finished || !session.alive) return;
    putDraft(draftId, { ...form }).then(() => { draftFailed = false; }, () => {
      if (!draftFailed) toast('쓰던 내용을 보관하지 못하고 있어요. 저장을 눌러 주세요.');
      draftFailed = true;
    });
  }

  /* 위스키 */
  const whisky = whiskyFields({ form, change, drunk, whiskies, editing, own, onWhisky: () => intensity.update() });

  /* 태그와 강도 */
  const selected = () => new Set(form.tags.map((t) => t.tagId));

  // 같은 위스키의 앞선 기록에서 이 태그에 마지막으로 매긴 강도
  function lastOf(tagId) {
    const target = findTarget(whiskies, form);
    const past = drunk.find((entry) => entry.whisky.id === target?.id)?.tastings
      .filter((t) => !editing || t.drankAt.at < editing.drankAt.at) ?? [];
    return past.flatMap((t) => t.tags).find((t) => t.tagId === tagId && t.intensity !== null)?.intensity ?? null;
  }

  function setTags(next, expand = null) {
    change({ tags: next });
    pickers.forEach((picker) => picker.update());
    if (expand) intensity.expand(expand);
    else intensity.update();
    noTags.hidden = next.length > 0;
    paintBar();
  }

  function toggleTag(tagId) {
    // 한 화면에서 고를 때는 바로 강도 칸을 펼쳐 준다
    if (!selected().has(tagId)) setTags([...form.tags, { tagId, intensity: null }], guided ? null : tagId);
    else removeTag(tagId);
  }

  function removeTag(tagId) {
    const had = form.tags.find((t) => t.tagId === tagId);
    setTags(form.tags.filter((t) => t !== had));
    if (had.intensity === null) return;
    toast(`${tagName(tags, tagId)} 태그를 뺐어요`, {
      action: '되돌리기',
      onAction: () => { if (el.isConnected && !selected().has(tagId)) setTags([...form.tags, had]); },
    });
  }

  const intensity = intensityList({
    tags, getTags: () => form.tags, lastOf, onRemove: removeTag,
    onSet: (tagId, value) => setTags(form.tags.map((t) => (t.tagId === tagId ? { ...t, intensity: value } : t))),
  });
  const partPickers = Object.fromEntries(PARTS.map(([part]) => [part, tagPicker({ part, tags, selected, onToggle: toggleTag })]));

  // 자주 쓴 태그부터
  const uses = new Map();
  for (const { tagId } of drunk.flatMap((entry) => entry.tastings).flatMap((t) => t.tags)) uses.set(tagId, (uses.get(tagId) ?? 0) + 1);
  const frequent = [...uses].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tagId]) => tagId);
  const quickAdder = tagAdder({ id: 'tag-search', tags, selected, onToggle: toggleTag, suggested: frequent, open: true });
  const guideAdder = tagAdder({ id: 'tag-add', tags, selected, onToggle: toggleTag });
  const pickers = [...Object.values(partPickers), quickAdder, guideAdder];
  const noTags = h('p', { class: 'field__hint', hidden: form.tags.length > 0 }, '고른 태그가 없어요. 태그를 고르면 여기서 세기를 남길 수 있어요.');

  // 빠른 방식: 향/맛/피니시 가운데 하나를 골라 펼친다
  let part = 'nose';
  const partHolder = h('div');
  const partTabs = PARTS.map(([key, name]) => h('button', { type: 'button', onclick: () => { part = key; paintPart(); } }, name));
  function paintPart() {
    partTabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(PARTS[i][0] === part)));
    partHolder.replaceChildren(partPickers[part].el);
  }

  // 사전의 맛 설명은 먼저 보여 주지 않는다. 있을 때만 접어서 둔다.
  function dictNote(key) {
    const holder = h('div');
    const item = dictItem(form.dictId);
    if (item) {
      itemDetails(item.id).then((details) => {
        if (!details[key]) return;
        holder.append(h('details', { class: 'dict-note' },
          h('summary', null, '사전에는 이렇게 적혀 있어요', icon('chevron')),
          h('p', null, details[key]),
          h('p', { class: 'field__hint' }, '참고일 뿐이에요. 내가 느낀 대로 남기면 됩니다.')));
      });
    }
    return holder;
  }

  /* 나머지 칸 */
  const color = colorPicker(form.color, (value) => { change({ color: value }); paintBar(); });
  const oneLiner = h('input', {
    class: 'input', id: 'one-liner', type: 'text', value: form.oneLiner, maxlength: 140, autocomplete: 'off', enterkeyhint: 'done',
    oninput: () => change({ oneLiner: oneLiner.value }),
  });
  const review = h('textarea', {
    class: 'input input--long', id: 'review', maxlength: 5000, rows: 4, value: form.review,
    oninput: () => change({ review: review.value }),
  });

  /* 사진, 시간, 장소 */
  form.photoIds = form.photoIds.filter((id) => photos.has(id));
  const photo = photoField({
    getIds: () => form.photoIds,
    photos,
    onChange: (photoIds) => { change({ photoIds }); time.update(); },
    onAdd: async (prepared) => {
      if (finished || !session.alive) return;
      const row = await addPhoto(prepared, draftId, form);
      photos.set(row.id, row);
      change({ photoIds: [...form.photoIds, row.id] }); // 그 사이 적은 글자까지 담아 다시 보관한다
      time.update();
    },
  });
  // 대표 사진을 찍은 시각이 먼저, 없으면 시각이 있는 첫 사진
  const photoTime = () => form.photoIds.map((id) => photos.get(id).takenAt).find(Boolean) ?? null;
  const time = timeField({ form, change, editing, photoTime, isAlive: () => session.alive && el.isConnected });
  const optional = (id, text, field) => h('div', { class: 'field' },
    h('label', { for: id }, `${text} `, h('span', { class: 'field__optional' }, '선택')), field);
  const verdict = [
    preferencePicker(form.preference, (value) => change({ preference: value })),
    optional('one-liner', '한줄평', oneLiner),
  ];
  const rest = [
    h('section', { class: 'field' }, h('h2', null, '사진 ', h('span', { class: 'field__optional' }, '선택, 6장까지')), photo.el),
    time.el,
    placeField({ form, change, drunk, hidden: hiddenPlaces }),
    optional('review', '후기', review),
  ];

  let note = restored && h('div', { class: 'draft-note' },
    h('span', null, '쓰던 내용을 불러왔어요'),
    h('button', { type: 'button', class: 'text-btn', onclick: () => startOver({ ...form }) }, editing ? '원래 기록으로' : '지우고 새로 쓰기'));

  // 가이드를 켤지 끌지 정한 적이 없을 때만 권한다
  let offer = guide === null && !editing && h('div', { class: 'offer' },
    h('p', { class: 'offer__title' }, '처음이라면 가이드와 함께 해 보세요'),
    h('p', null, '색, 향, 맛을 한 가지씩 물어볼게요. 언제든 끄거나 건너뛸 수 있어요.'),
    h('div', { class: 'offer__buttons' },
      h('button', { type: 'button', class: 'btn', onclick: () => turnGuide(true) }, '가이드 켜기'),
      h('button', { type: 'button', class: 'text-btn', onclick: () => turnGuide(false) }, '괜찮아요')));

  /* 화면 배치 */
  const saveButton = h('button', { type: 'submit', form: 'record' });
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const el = h('form', {
    class: 'form', id: 'record', novalidate: true, onsubmit: save,
    // 키보드의 완료 키는 저장이 아니라 키보드 닫기. 쓰다 만 기록이 저장되지 않게 한다.
    onkeydown: (event) => {
      if (event.key !== 'Enter' || isComposingKey(event) || event.target.tagName !== 'INPUT') return;
      event.preventDefault();
      event.target.blur();
    },
  });

  function sections() {
    if (!guided) {
      paintPart();
      return [
        // 이름, 선호도, 한줄평만으로 한 잔이 남는다. 나머지는 그 아래에 둔다.
        note, whisky.nameEl, ...verdict,
        h('p', { class: 'form__more' }, '더 남기고 싶다면'),
        offer, whisky.infoEl,
        h('section', { class: 'field' }, h('h2', null, '색 ', h('span', { class: 'field__optional' }, '선택')), color),
        h('section', { class: 'field' },
          h('h2', null, '태그와 강도 ', h('span', { class: 'field__optional' }, '선택')),
          h('p', { class: 'field__hint' }, '느낀 것을 고르고 얼마나 강했는지 남겨요. 좋고 싫음은 위 선호도에 따로 적어요.'),
          quickAdder.el,
          h('div', { class: 'segments', role: 'group', 'aria-label': '언제 느꼈나요' }, partTabs), partHolder, intensity.el),
        ...rest,
      ];
    }
    if (step === 'start') return [note, whisky.nameEl, whisky.infoEl];
    const top = [note, stepper(step, hasPick, goSub), stepIntro(step)];
    if (step === 'color') return [...top, color];
    if (step === 'final') return [...top, h('div', null, noTags, intensity.el, guideAdder.el), ...verdict, ...rest];
    return [...top, partPickers[step].el, guideAdder.el, dictNote(step)];
  }

  const partTags = (key) => form.tags.filter((t) => tags.get(t.tagId)?.part === key);
  function hasPick(key) {
    if (key === 'color') return form.color !== null;
    return key !== 'final' && partTags(key).length > 0;
  }

  // 아래 막대. 저장 단추는 어느 단계에서나 하나 있다.
  function paintBar() {
    const index = STEPS.indexOf(step);
    const back = () => h('button', { type: 'button', class: 'btn', onclick: () => goSub(STEPS[index - 1]) }, '이전');
    const next = (text, main = true) => h('button', { type: 'button', class: `btn${main ? ' btn--main' : ''}`, 'data-key': 'next', onclick: goNext }, text);
    const pair = (...children) => h('div', { class: 'actionbar__pair' }, children);
    let content;
    saveLabel = '저장';
    saveButton.className = 'btn btn--main';
    if (!guided) {
      content = [saveButton];
    } else if (step === 'start') {
      saveButton.className = 'btn';
      content = [pair(saveButton, next(`다음: ${STEP_NAMES[STEPS[index + 1]]}`))];
    } else if (step === 'final') {
      content = [pair(back(), saveButton)];
    } else {
      saveLabel = '여기까지 저장';
      saveButton.className = 'text-btn';
      const picked = step === 'color' ? colorName(form.color) : partTags(step).map((t) => tagName(tags, t.tagId)).join(', ');
      content = [
        h('div', { class: 'picked' }, h('p', null, picked && [h('span', null, `고른 ${STEP_NAMES[step]} `), picked]), saveButton),
        pair(back(), picked ? next(`다음: ${STEP_NAMES[STEPS[index + 1]]}`) : next('건너뛰기', false)),
      ];
    }
    if (!saving) saveButton.textContent = saveLabel;
    frame.bar.replaceChildren(errorBox, ...content);
  }

  function layout() {
    el.replaceChildren(...sections().filter(Boolean));
    paintBar();
    frame.title.textContent = guided && step !== 'start' ? form.name.trim() : title;
    frame.corner.replaceChildren(...(editing ? [] : [h('button', {
      type: 'button', class: 'text-btn', onclick: () => turnGuide(!guided),
    }, guided ? '가이드 끄기' : '가이드 켜기')]));
  }

  /* 가이드 단계 */
  function showStep(next) {
    if (!guided || !next || next === step) return;
    step = next;
    form.step = next;
    if (dirty) change({}); // 아직 아무것도 안 적었으면 초안을 만들지 않는다
    note = null;
    layout();
    window.scrollTo(0, 0);
    const target = focusNext ?? el.querySelector('.step-intro__title');
    focusNext = null;
    if (target) target.focus({ preventScroll: target.tagName === 'H2' });
  }

  function goNext() {
    if (step === 'start') {
      const { problem } = whisky.read();
      if (problem) {
        problem.focus();
        return;
      }
    }
    goSub(STEPS[STEPS.indexOf(step) + 1]);
  }

  async function turnGuide(on) {
    setSetting('guide', on).catch(() => {}); // 못 외워도 이번에는 바뀐다
    onGuide(on);
    offer = null;
    await dropSubs();
    guided = on;
    form.step = null;
    step = null;
    if (on) startGuide();
    layout();
    window.scrollTo(0, 0);
    frame.corner.firstChild.focus({ preventScroll: true });
  }

  // 이름을 이미 알면(다시 기록하기 등) 색부터
  function startGuide() {
    const saved = currentSub() ?? form.step;
    if (!form.name.trim()) step = 'start';
    else step = STEPS.includes(saved) ? saved : 'color';
    listenSub(step, showStep);
  }

  /* 확인하고 저장 */
  function reveal(field, where) {
    if (guided && step !== where) {
      focusNext = field;
      goSub(where);
    } else {
      field.focus();
    }
  }

  function readInput() {
    const { problem, value } = whisky.read();
    const when = time.read();
    if (problem) reveal(problem, 'start');
    else if (when.problem) reveal(when.problem, 'final');
    if (problem || when.problem) return null;
    return {
      ...value,
      drankAt: when.value,
      placeName: form.place.trim(),
      preference: form.preference,
      oneLiner: form.oneLiner.trim(),
      review: form.review.trim(),
      color: form.color,
      tags: form.tags,
      photoIds: form.photoIds,
    };
  }

  function setSaving(on) {
    saving = on;
    saveButton.disabled = on;
    saveButton.textContent = on ? '저장하는 중' : saveLabel;
  }

  async function save(event) {
    event.preventDefault();
    if (saving || finished) return; // 두 번 눌러도 한 번만
    errorBox.hidden = true;
    if (!readInput()) return;

    setSaving(true);
    await photo.whenReady(); // 줄이고 있는 사진까지 넣어서 저장한다
    const input = readInput();
    if (!input) {
      setSaving(false);
      return;
    }
    let tasting;
    const before = await listDrunk().catch(() => null);
    try {
      tasting = await saveTasting(input, { tastingId: editing?.id, draftId });
    } catch (error) {
      setSaving(false);
      errorBox.textContent = error?.name === 'QuotaExceededError'
        ? '저장 공간이 부족해 저장하지 못했어요. 쓴 내용은 그대로 있으니 공간을 비우고 다시 눌러 주세요.'
        : '저장하지 못했어요. 쓴 내용은 그대로 있으니 다시 눌러 주세요.';
      errorBox.hidden = false;
      return;
    }
    finished = true;
    requestPersistence();
    // 저장하는 사이 뒤로 나갔으면 화면을 옮기지 않는다.
    const target = await nextHash(tasting);
    if (el.isConnected) await finishTo(target);
    const celebrated = before && await celebrate(before).catch(() => false);
    if (!celebrated) toast(editing ? '기록을 고쳤어요' : '기록을 저장했어요');
  }

  // 저장한 뒤 갈 곳. 사전의 위스키 정보에서 왔으면 그리로 돌아가고, 아니면 위스키 상세로.
  async function nextHash(tasting) {
    if (editing) return `#/tasting/${tasting.id}`;
    const from = cameFrom();
    if (from?.startsWith('#/dict/w/')) {
      const saved = (await listWhiskies().catch(() => [])).find((w) => w.id === tasting.whiskyId);
      if (from === `#/dict/w/${saved?.dictId}`) return from;
    }
    return `#/whisky/${encodeURIComponent(tasting.whiskyId)}`;
  }

  if (guided) startGuide();
  layout();
  return el;
}
