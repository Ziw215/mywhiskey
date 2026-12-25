// 화면 요소를 만드는 작은 도우미. 문자열 자식은 항상 텍스트 노드가 되므로
// 사용자 입력에 HTML이 섞여 있어도 그대로 글자로 보인다.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) el.append(child);
  }
  return el;
}

// 코드에 적어 둔 SVG 문자열만 넣는다. 사용자 입력을 넘기지 말 것.
export function staticSvg(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return template.content.firstElementChild;
}

const line = (size, box, width, body) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const ICONS = {
  glass: '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 48 62" fill="currentColor"><path d="M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z"/></svg>',
  // 잔 아래에 MY. 글꼴에 기대지 않게 글자도 선으로 그린다.
  my: '<svg aria-hidden="true" width="34" height="42" viewBox="0 0 34 42" fill="none"><path transform="translate(6.2 0) scale(.45)" fill="currentColor" d="M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z"/><path stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M7 40.5V31.5l4 5 4-5v9M19.5 31.5l3.75 4.6 3.75-4.6M23.25 36.1v4.4"/></svg>',
  book: line(28, 18, 1.3, '<path d="M9 4.5C7.5 3.3 5 3 2 3v11c3 0 5.5.3 7 1.5 1.5-1.2 4-1.5 7-1.5V3c-3 0-5.5.3-7 1.5zM9 4.5v11"/>'),
  plus: line(28, 24, 2.2, '<path d="M12 5v14M5 12h14"/>'),
  taste: line(26, 26, 1.9, '<path d="M4 7h11M4 13h18M4 19h7"/>'),
  heart: line(28, 24, 1.8, '<path d="M12 20.2C5.6 15.9 3 12.6 3 9a4.8 4.8 0 0 1 9-2.3A4.8 4.8 0 0 1 21 9c0 3.6-2.6 6.9-9 11.2z"/>'),
  more: '<svg aria-hidden="true" width="28" height="28" viewBox="0 0 26 26" fill="currentColor"><circle cx="6" cy="13" r="2"/><circle cx="13" cy="13" r="2"/><circle cx="20" cy="13" r="2"/></svg>',
  search: line(20, 20, 1.8, '<circle cx="9" cy="9" r="6"/><path d="M13.5 13.5 17.5 17.5"/>'),
  chevron: line(14, 14, 1.8, '<path d="M3 5l4 4 4-4"/>'),
  bottle: '<svg aria-hidden="true" width="8" height="17" viewBox="0 0 8 17" fill="currentColor"><path d="M2.5 0H5.5V5C5.5 6.5 8 7 8 9V17H0V9C0 7 2.5 6.5 2.5 5Z"/></svg>',
  check: line(14, 18, 2.6, '<path d="M3.5 9.5 7.5 13.5 14.5 5"/>'),
  next: line(18, 18, 1.8, '<path d="M7 4.5 11.5 9 7 13.5"/>'),
  bookmark: line(20, 20, 1.7, '<path d="M5 3h10v14l-5-4-5 4z"/>'),
  fruit: line(28, 28, 1.7, '<path d="M14 9C11 7 5 8 5 15c0 5 3.5 9 6 9 1.5 0 2-.7 3-.7s1.5.7 3 .7c2.5 0 6-4 6-9 0-7-6-8-9-6zM14 9c0-3 1.5-5 4-5.5"/>'),
  sweet: line(28, 28, 1.7, '<path d="M8 9h12v13a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM7 5h14v4H7zM8 15c2 2 4-1.5 6 0s4 1.5 6 0"/>'),
  wood: line(28, 28, 1.7, '<path d="M8 4h12c3 6 3 14 0 20H8C5 18 5 10 8 4zM6.3 10h15.4M6.3 18h15.4M14 4v20"/>'),
  smoke: line(28, 28, 1.7, '<path d="M9 24c-4-4 3-6 0-10s2-6 1-10M15 24c-4-4 3-6 0-10s2-6 1-10M21 24c-4-4 3-6 0-10s2-6 1-10"/>'),
  floral: line(28, 28, 1.7, '<circle cx="14" cy="14" r="3"/><circle cx="14" cy="7" r="4"/><circle cx="14" cy="21" r="4"/><circle cx="7" cy="14" r="4"/><circle cx="21" cy="14" r="4"/>'),
  spice: line(28, 28, 1.7, '<path d="M9 11h10l1 11a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM9 11c0-4 2-7 5-7s5 3 5 7M12.5 7.5v.1M15.5 7.5v.1"/>'),
  grain: line(28, 28, 1.7, '<path d="M14 25V8M14 8c-2-1.5-2-3.5 0-5 2 1.5 2 3.5 0 5zM14 14c-3 0-5-1.5-5-4.5 3 0 5 1.5 5 4.5zM14 14c3 0 5-1.5 5-4.5-3 0-5 1.5-5 4.5zM14 20c-3 0-5-1.5-5-4.5 3 0 5 1.5 5 4.5zM14 20c3 0 5-1.5 5-4.5-3 0-5 1.5-5 4.5z"/>'),
  sea: line(28, 28, 1.7, '<path d="M4 10c3.3-3 6.7 3 10 0s6.7 3 10 0M4 16c3.3-3 6.7 3 10 0s6.7 3 10 0M4 22c3.3-3 6.7 3 10 0s6.7 3 10 0"/>'),
  file: line(20, 20, 1.7, '<path d="M10 3v9M6.5 6.5 10 3l3.5 3.5M4 11v5h12v-5"/>'),
  camera: line(28, 28, 1.7, '<path d="M3 9h5l2-3h8l2 3h5v14H3z"/><circle cx="14" cy="15.5" r="4.5"/>'),
  album: line(28, 28, 1.7, '<path d="M4 5h20v18H4zM4 19l6-6 5 5 3-3 6 6"/><circle cx="18" cy="10" r="1.8"/>'),
  back: line(24, 24, 2, '<path d="M14.5 6 8.5 12l6 6"/>'),
  close: line(24, 24, 2, '<path d="M6 6l12 12M18 6 6 18"/>'),
};

export const icon = (name) => staticSvg(ICONS[name]);

// root 안을 다시 그려도 초점이 같은 단추(data-key)에 남게 한다.
export function keepFocus(root, redraw) {
  const key = root.contains(document.activeElement) && document.activeElement.dataset.key;
  redraw();
  if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

// 한글 조합을 끝내는 키 입력인지. Safari는 조합이 끝난 직후의 Enter를 keyCode 229로만 알려 준다.
export const isComposingKey = (event) => event.isComposing || event.keyCode === 229;
