// 기록 폼의 위스키 이름과 정보(종류, 지역, 도수).

import { h, icon } from '../dom.js';
import { dictItem, findByItem, itemByName } from '../dict.js';
import { joinParts } from '../format.js';
import { findTarget } from '../store.js';
import { openDictPicker } from './dict-picker.js';
import { showError } from './field-error.js';
import { whiskyNameField } from './whisky-name.js';

const TYPES = ['싱글 몰트', '블렌디드 몰트', '블렌디드', '싱글 그레인', '버번', '테네시', '라이', '싱글 팟 스틸', '기타'];
const INFO_NAMES = { type: '종류', region: '지역', abv: '도수' };

// 폼 값은 화면에 보이는 그대로(문자열)다.
//   auto: 전에 마신 위스키나 사전에서 자동으로 채운 정보. 이름을 바꾸면 함께 걷어 내려고 기억한다.
//   dictId: 목록에서 고른 사전 항목이거나, 직접 친 이름과 똑같은 사전 항목.
const NO_INFO = { type: '', region: '', abv: '' };
export const EMPTY_WHISKY = { name: '', dictId: null, ...NO_INFO, auto: NO_INFO };

const infoOf = (source) => ({ type: source.type ?? '', region: source.region ?? '', abv: String(source.abv ?? '') });

// 위스키와 사전 항목을 골랐을 때 채울 정보. 이미 사전과 이어진 위스키는 내가 고친 값이 전부이고,
// 처음 잇는 위스키는 빈칸만 사전으로 채운다.
function infoFor(whisky, item) {
  if (!whisky) return item ? infoOf(item) : NO_INFO;
  const info = infoOf(whisky);
  if (!item || whisky.dictId !== null) return info;
  const extra = infoOf(item);
  return Object.fromEntries(Object.keys(NO_INFO).map((key) => [key, info[key] || extra[key]]));
}

export function whiskyForm(whisky, item) {
  const info = infoFor(whisky, item);
  return { name: (whisky ?? item).name, dictId: whisky?.dictId ?? item?.id ?? null, ...info, auto: info };
}

// form: 폼 값(읽기만). change(patch): 폼 값을 바꾸고 초안에 보관한다. onWhisky(): 이름이 바뀌었을 때
// editing: 수정 중인 기록. own: 그 기록이 원래 속한 위스키의 listDrunk() 항목
export function whiskyFields({ form, change, drunk, whiskies, editing, own, onWhisky }) {
  /* 이름 */
  const nameError = h('p', { class: 'field__error', id: 'name-error', hidden: true });
  const nameHint = h('p', { class: 'field__hint field__hint--match', id: 'name-hint', 'aria-live': 'polite' });
  const name = whiskyNameField({ value: form.name, drunk, onInput: onName, onPick });
  const browse = h('button', {
    type: 'button', class: 'text-btn',
    onclick: () => openDictPicker({
      drunk,
      onPick: (item) => {
        onPick({ whisky: findByItem(whiskies, item), item });
        browse.focus();
      },
    }),
  }, icon('book'), '사전에서 고르기');

  // 자동으로 채웠던 칸과 빈칸만 바꾼다. 직접 적은 값은 두고, 새 정보와 다르면 그 이름을 돌려준다.
  function fillInfo(patch, info) {
    const kept = [];
    for (const key of Object.keys(NO_INFO)) {
      if (form[key] === form.auto[key] || !form[key].trim()) patch[key] = info[key];
      else if (info[key] && info[key] !== form[key].trim()) kept.push(INFO_NAMES[key]);
    }
    change({ ...patch, auto: info });
    paintInfo();
    onWhisky();
    return kept;
  }

  function onName(value) {
    showError(name.input, nameError, '');
    const item = itemByName(value);
    const dictId = item?.id ?? null;
    // 전에 마신 위스키와 맞으면 정보를 채우고, 벗어나면 채웠던 것만 걷어 낸다.
    // 기록이 하나뿐인 위스키의 이름을 고치는 중이면(오타 수정) 그 정보를 유지한다.
    const found = findTarget(whiskies, { name: value, dictId }) ?? (!item && own?.tastings.length === 1 ? own.whisky : null);
    fillInfo({ name: value, dictId }, infoFor(found, item));
    paintHint();
  }

  function onPick({ whisky, item }) {
    showError(name.input, nameError, '');
    const picked = whiskyForm(whisky, item);
    name.input.value = picked.name;
    const kept = fillInfo({ name: picked.name, dictId: picked.dictId }, picked.auto);
    paintHint(kept);
  }

  function paintHint(kept = []) {
    const item = dictItem(form.dictId);
    const target = findTarget(whiskies, form);
    const count = drunk.find((entry) => entry.whisky.id === target?.id)?.tastings.length;
    const lines = [];
    if (editing && target && target.id !== editing.whiskyId) {
      lines.push(`이 기록을 위스키 ‘${target.name}’ 쪽으로 옮겨요.`);
    } else if (editing && !target && form.name.trim() && own?.tastings.length > 1) {
      lines.push('이 기록만 새 위스키로 나눠요. 다른 기록의 이름은 그대로예요.');
    } else if (!editing && count) {
      lines.push(`전에 ${count}번 마신 위스키예요. 같은 위스키로 묶어요.`);
    }
    const linking = item && target?.dictId !== item.id;
    if (linking && target) lines.push('사전과 연결해 빈 정보를 채워요. 지난 기록은 그대로예요.');
    if (kept.length) lines.push(`직접 적은 값(${kept.join(', ')})은 그대로 뒀어요. 사전과 다르니 병 라벨을 확인해 주세요.`);
    else if (linking) {
      lines.push(form.abv.trim()
        ? '병 라벨의 도수가 다르면 위스키 정보에서 고쳐 주세요.'
        : '도수는 사전에 없어요. 병 라벨을 보고 위스키 정보에 적어 주세요.');
    }
    nameHint.textContent = lines.join(' ');
    nameHint.hidden = lines.length === 0;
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
  const infoEl = h('details', { class: 'info' },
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

  // 잘못된 칸이 있으면 { problem: 그 칸 }, 괜찮으면 { value }
  function read() {
    const cleanName = form.name.trim().replace(/\s+/g, ' ');
    showError(name.input, nameError, cleanName ? '' : '위스키 이름을 적어 주세요.');

    const abvText = form.abv.trim().replace('%', '').replace(',', '.');
    const abvNumber = abvText === '' ? null : Number(abvText);
    const abvOk = abvNumber === null || (abvNumber > 0 && abvNumber <= 100);
    showError(abv, abvError, abvOk ? '' : '0보다 크고 100 이하인 숫자로 적어 주세요.');
    if (!abvOk) infoEl.open = true;

    if (!cleanName) return { problem: name.input };
    if (!abvOk) return { problem: abv };
    return {
      value: { name: cleanName, dictId: form.dictId, type: form.type || null, region: form.region.trim() || null, abv: abvNumber },
    };
  }

  paintInfo();
  paintHint();
  return {
    nameEl: h('div', { class: 'field' }, h('label', { for: 'name' }, '위스키 이름'), name.el, nameError, nameHint, browse),
    infoEl,
    read,
  };
}
