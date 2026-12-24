// 기록하기와 기록 수정. 2단계에서 태그 강도와 가이드가 여기에 붙는다.

import { h, icon } from '../dom.js';
import { drankAtFromWall, joinParts, toWallInput } from '../format.js';
import { close, finishTo } from '../router.js';
import {
  deleteDraft, findByName, getDraft, getTasting, getWhisky, listDrunk, putDraft, requestPersistence, saveTasting,
} from '../store.js';
import { toast } from '../toast.js';
import { actionbar } from '../components/bars.js';
import { preferencePicker } from '../components/preference.js';
import { whiskyNameField } from '../components/whisky-name.js';
import { notFoundScreen } from './simple.js';

const TYPES = ['싱글 몰트', '블렌디드 몰트', '블렌디드', '싱글 그레인', '버번', '테네시', '라이', '기타'];

// 폼 값은 화면에 보이는 그대로(문자열)이고, 초안에도 이 모양으로 저장한다.
// auto는 전에 마신 위스키에서 자동으로 채운 정보. 이름을 바꾸면 함께 걷어 내려고 기억한다.
const NO_INFO = { type: '', region: '', abv: '' };
const EMPTY = { name: '', ...NO_INFO, auto: NO_INFO, preference: null, oneLiner: '', wall: '', place: '' };

const infoOf = (whisky) => ({ type: whisky.type ?? '', region: whisky.region ?? '', abv: String(whisky.abv ?? '') });
const formFor = (whisky) => ({ ...EMPTY, name: whisky.name, ...infoOf(whisky), auto: infoOf(whisky) });

export const newRecordScreen = () => recordScreen({ draftId: 'draft:new', initial: EMPTY });

export async function againScreen({ whiskyId }) {
  const entry = await getWhisky(whiskyId);
  if (!entry) return notFoundScreen('찾는 위스키가 없어요');
  return recordScreen({ draftId: `draft:new:${whiskyId}`, initial: formFor(entry.whisky) });
}

export async function editScreen({ id }) {
  const found = await getTasting(id);
  if (!found) return notFoundScreen('찾는 기록이 없어요');
  const { tasting, whisky } = found;
  return recordScreen({
    draftId: `draft:${id}`,
    editing: tasting,
    initial: {
      ...formFor(whisky),
      preference: tasting.preference,
      oneLiner: tasting.oneLiner,
      wall: toWallInput(tasting.drankAt),
      place: tasting.place?.name ?? '',
    },
  });
}

async function recordScreen({ draftId, initial, editing = null }) {
  const [draft, drunk] = await Promise.all([getDraft(draftId), listDrunk()]);
  const holder = h('div');
  const saveButton = h('button', { type: 'submit', form: 'record', class: 'btn btn--main' }, '저장');
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });

  const build = (values, restored) => holder.replaceChildren(
    recordForm({ form: { ...initial, ...values }, restored, drunk, editing, draftId, saveButton, errorBox, startOver }));

  async function startOver(oldForm) {
    try {
      await deleteDraft(draftId);
    } catch {
      toast('쓰던 내용을 지우지 못했어요');
      return;
    }
    build(initial, false);
    toast('쓰던 내용을 지웠어요', {
      action: '되돌리기',
      onAction: async () => {
        await putDraft(draftId, oldForm).catch(() => {});
        if (holder.isConnected) build(oldForm, true);
      },
    });
  }

  build(draft ?? initial, Boolean(draft));

  const title = editing ? '기록 수정' : '기록하기';
  return {
    title,
    nodes: [
      h('header', { class: 'topbar' },
        h('button', { type: 'button', 'aria-label': '닫기', onclick: () => close('#/') }, icon('close')),
        h('h1', null, title)),
      h('main', null, holder),
      actionbar([errorBox, saveButton]),
    ],
  };
}

function recordForm({ form, restored, drunk, editing, draftId, saveButton, errorBox, startOver }) {
  const whiskies = drunk.map((entry) => entry.whisky);
  // 수정 중인 기록이 원래 속한 위스키
  const own = editing && drunk.find((entry) => entry.whisky.id === editing.whiskyId);
  let saving = false;
  let finished = false; // 저장이 끝난 뒤에는 초안을 다시 만들지 않는다
  let draftFailed = false;

  // 글자를 칠 때마다 바로 보관해서, 앱이 갑자기 닫혀도 남는다.
  function change(patch) {
    Object.assign(form, patch);
    if (finished) return;
    putDraft(draftId, { ...form }).then(() => { draftFailed = false; }, () => {
      if (!draftFailed) toast('쓰던 내용을 보관하지 못하고 있어요. 저장을 눌러 주세요.');
      draftFailed = true;
    });
  }

  /* 이름 */
  const nameError = h('p', { class: 'field__error', id: 'name-error', hidden: true });
  const nameHint = h('p', { class: 'field__hint field__hint--match', id: 'name-hint', 'aria-live': 'polite' });
  const name = whiskyNameField({ value: form.name, drunk, onInput: onName });

  function onName(value) {
    showError(name.input, nameError, '');
    // 전에 마신 위스키와 맞으면 정보를 채우고, 벗어나면 채웠던 것만 걷어 낸다.
    // 기록이 하나뿐인 위스키의 이름을 고치는 중이면(오타 수정) 그 정보를 유지한다.
    const found = findByName(whiskies, value) ?? (own?.tastings.length === 1 ? own.whisky : null);
    const auto = found ? infoOf(found) : NO_INFO;
    const patch = { name: value, auto };
    for (const key of Object.keys(NO_INFO)) {
      if (form[key] === form.auto[key]) patch[key] = auto[key];
    }
    change(patch);
    paintInfo();
    paintHint();
  }

  function paintHint() {
    const found = drunk.find((entry) => entry.whisky === findByName(whiskies, form.name));
    let text = '';
    if (!editing && found) {
      text = `전에 ${found.tastings.length}번 마신 위스키예요. 같은 위스키로 묶어요.`;
    } else if (editing && found && found !== own) {
      text = `이 기록을 전에 마신 위스키 ‘${found.whisky.name}’ 쪽으로 옮겨요.`;
    } else if (editing && !found && form.name.trim() && own?.tastings.length > 1) {
      text = '이 기록만 새 위스키로 나눠요. 다른 기록의 이름은 그대로예요.';
    }
    nameHint.textContent = text;
    nameHint.hidden = !text;
  }

  /* 위스키 정보 */
  const type = h('select', { class: 'input', id: 'type', onchange: () => { change({ type: type.value }); paintSummary(); } },
    h('option', { value: '' }, '선택 안 함'), TYPES.map((t) => h('option', { value: t }, t)));
  const region = h('input', {
    class: 'input', id: 'region', type: 'text', maxlength: 60, placeholder: '예: 스페이사이드', autocomplete: 'off', enterkeyhint: 'done',
    oninput: () => { change({ region: region.value }); paintSummary(); },
  });
  const abvError = h('p', { class: 'field__error', id: 'abv-error', hidden: true });
  const abv = h('input', {
    class: 'input', id: 'abv', type: 'text', inputmode: 'decimal', maxlength: 6, placeholder: '예: 40', autocomplete: 'off',
    enterkeyhint: 'done', 'aria-describedby': 'abv-error',
    oninput: () => { showError(abv, abvError, ''); change({ abv: abv.value }); paintSummary(); },
  });
  const infoValue = h('span', { class: 'info__value' });
  const info = h('details', { class: 'info' },
    h('summary', null, h('span', null, '위스키 정보 ', h('span', { class: 'field__optional' }, '선택'), infoValue), icon('chevron')),
    h('div', { class: 'info__fields' },
      h('div', { class: 'field' }, h('label', { for: 'type' }, '종류'), h('div', { class: 'select' }, type, icon('chevron'))),
      h('div', { class: 'field' }, h('label', { for: 'abv' }, '도수(%)'), abv, abvError),
      h('div', { class: 'field' }, h('label', { for: 'region' }, '지역'), region)));

  function paintInfo() {
    // 목록에 없는 종류(사전 항목 등)도 잃지 않게 보기에 더한다.
    if (![...type.options].some((o) => o.value === form.type)) type.append(h('option', { value: form.type }, form.type));
    type.value = form.type;
    region.value = form.region;
    abv.value = form.abv;
    paintSummary();
  }
  function paintSummary() {
    const abvText = form.abv.trim();
    infoValue.textContent = joinParts(form.type, form.region.trim(), abvText && `${abvText.replace('%', '')}%`) || '종류, 지역, 도수';
  }

  /* 나머지 */
  const oneLiner = h('input', {
    class: 'input', id: 'one-liner', type: 'text', value: form.oneLiner, maxlength: 140, autocomplete: 'off', enterkeyhint: 'done',
    oninput: () => change({ oneLiner: oneLiner.value }),
  });
  const wallError = h('p', { class: 'field__error', id: 'wall-error', hidden: true });
  const wall = h('input', {
    class: 'input input--date', id: 'wall', type: 'datetime-local', value: form.wall, 'aria-describedby': 'wall-error wall-hint',
    oninput: () => { showError(wall, wallError, ''); change({ wall: wall.value }); },
  });
  const place = h('input', {
    class: 'input', id: 'place', type: 'text', value: form.place, maxlength: 80, placeholder: '예: 집', autocomplete: 'off', enterkeyhint: 'done',
    oninput: () => change({ place: place.value }),
  });

  /* 확인하고 저장 */
  function readInput() {
    const problems = [];
    const check = (field, box, message) => {
      showError(field, box, message);
      if (message) problems.push(field);
    };

    const cleanName = form.name.trim().replace(/\s+/g, ' ');
    check(name.input, nameError, cleanName ? '' : '위스키 이름을 적어 주세요.');

    const abvText = form.abv.trim().replace('%', '').replace(',', '.');
    const abvNumber = abvText === '' ? null : Number(abvText);
    const abvOk = abvNumber === null || (abvNumber > 0 && abvNumber <= 100);
    check(abv, abvError, abvOk ? '' : '0보다 크고 100 이하인 숫자로 적어 주세요.');
    if (!abvOk) info.open = true;

    // 시각을 건드리지 않았으면 원래 값(초와 시간대)을 그대로 둔다. 고쳤으면 원래 시간대로 읽는다.
    let drankAt = null;
    let wallMessage = '';
    if (wall.validity.badInput) {
      wallMessage = '날짜와 시간을 모두 골라 주세요.';
    } else if (form.wall && !(editing && form.wall === toWallInput(editing.drankAt))) {
      drankAt = drankAtFromWall(form.wall, editing?.drankAt.timeZone);
      if (Date.parse(drankAt.at) > Date.now()) wallMessage = '아직 오지 않은 시각이에요.';
    }
    check(wall, wallError, wallMessage);

    if (problems.length) {
      problems[0].focus();
      return null;
    }
    return {
      name: cleanName,
      type: form.type || null,
      region: form.region.trim() || null,
      abv: abvNumber,
      drankAt,
      placeName: form.place.trim(),
      preference: form.preference,
      oneLiner: form.oneLiner.trim(),
    };
  }

  function setSaving(on) {
    saving = on;
    saveButton.disabled = on;
    saveButton.textContent = on ? '저장하는 중' : '저장';
  }

  async function save(event) {
    event.preventDefault();
    if (saving || finished) return; // 두 번 눌러도 한 번만
    errorBox.hidden = true;
    const input = readInput();
    if (!input) return;

    setSaving(true);
    let tasting;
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
    toast(editing ? '기록을 고쳤어요' : '기록을 저장했어요');
    // 저장하는 사이 뒤로 나갔으면 화면을 옮기지 않는다.
    if (el.isConnected) finishTo(editing ? `#/tasting/${tasting.id}` : `#/whisky/${encodeURIComponent(tasting.whiskyId)}`);
  }

  const el = h('form', {
    class: 'form', id: 'record', novalidate: true, onsubmit: save,
    // 키보드의 완료 키는 저장이 아니라 키보드 닫기. 쓰다 만 기록이 저장되지 않게 한다.
    onkeydown: (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return;
      event.preventDefault();
      event.target.blur();
    },
  },
  restored && h('div', { class: 'draft-note' },
    h('span', null, '쓰던 내용을 불러왔어요'),
    h('button', { type: 'button', class: 'text-btn', onclick: () => startOver({ ...form }) }, editing ? '원래 기록으로' : '지우고 새로 쓰기')),
  h('div', { class: 'field' }, h('label', { for: 'name' }, '위스키 이름'), name.el, nameError, nameHint),
  info,
  preferencePicker(form.preference, (preference) => change({ preference })),
  h('div', { class: 'field' }, h('label', { for: 'one-liner' }, '한줄평 ', h('span', { class: 'field__optional' }, '선택')), oneLiner),
  h('div', { class: 'field' }, h('label', { for: 'wall' }, '마신 시간'), wall, wallError,
    h('p', { class: 'field__hint', id: 'wall-hint' }, editing ? '비워 두면 원래 시각을 그대로 둬요.' : '비워 두면 저장하는 시각으로 남아요.')),
  h('div', { class: 'field' }, h('label', { for: 'place' }, '장소 ', h('span', { class: 'field__optional' }, '선택')), place));

  paintInfo();
  paintHint();
  return el;
}

function showError(field, box, message) {
  box.textContent = message;
  box.hidden = !message;
  field.setAttribute('aria-invalid', String(Boolean(message)));
}
