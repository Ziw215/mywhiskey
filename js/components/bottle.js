// 병과 잔 그림.
// bottles/index.json에 위스키 id가 있으면 bottles/<id>.webp(배경을 지운 실제 병)를,
// 없으면 아래 기본 그림을 쓴다. 직접 입력한 위스키는 이어진 사전 항목(dictId)의 병을 쓴다. 목록에 없는 파일은 아예 요청하지 않는다.

import { h, staticSvg } from '../dom.js';

const ART = {
  glass: `<svg viewBox="0 0 48 60.5" preserveAspectRatio="xMidYMax meet">
<path class="bottle__liquid" d="M7.6 33H40.4C40.8 43 33 49 28 49.5H20C15 49 7.2 43 7.6 33Z"/>
<path class="bottle__outline" d="M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z"/></svg>`,

  bottle: `<svg viewBox="0 0 104 248" preserveAspectRatio="xMidYMax meet">
<path d="M39 26H65V70C65 84 94 88 94 114V240Q94 248 86 248H18Q10 248 10 240V114C10 88 39 84 39 70Z" fill="#2C5142"/>
<path class="bottle__liquid" d="M10.5 118H93.5V240Q93.5 248 86 248H18Q10.5 248 10.5 240Z"/>
<path d="M36 4H68V30H36Z" fill="#C98462"/><path d="M36 24H68" stroke="#8A5139" stroke-width="2"/>
<path d="M39 32V70C39 84 10 88 10 114V240Q10 248 18 248H86Q94 248 94 240V114C94 88 65 84 65 70V32" fill="none" stroke="#86BFA9" stroke-width="1.5"/>
<path d="M20 146H84V216H20Z" fill="#DDE3D0"/>
<path d="M34 164H70M28 178H76M40 200H64" stroke="#5D7468" stroke-width="2.5" stroke-linecap="round"/>
<path d="M19 122V236" stroke="#F1DFB8" stroke-width="3" stroke-linecap="round" opacity=".45"/></svg>`,
};

let images = new Set();

export async function loadBottleIndex() {
  try {
    const response = await fetch('bottles/index.json');
    if (response.ok) images = new Set((await response.json()).images);
  } catch { /* 목록을 못 읽으면 기본 그림만 쓴다 */ }
}

// kind: 'glass'(목록) | 'bottle'(상세). color: 기록한 술 색(2단계). 없으면 기본색.
export function bottle(whisky, kind, { color = null } = {}) {
  const el = h('div', { class: `bottle bottle--${kind}`, 'aria-hidden': 'true' });
  const drawDefault = () => {
    const svg = staticSvg(ART[kind]);
    if (color) svg.querySelector('.bottle__liquid').style.fill = color;
    el.classList.remove('bottle--photo');
    el.replaceChildren(svg);
  };
  const imageId = [whisky?.id, whisky?.dictId].find((id) => images.has(id));
  if (imageId) {
    el.classList.add('bottle--photo');
    el.append(h('img', { src: `bottles/${encodeURIComponent(imageId)}.webp`, alt: '', onerror: drawDefault }));
  } else {
    drawDefault();
  }
  return el;
}
