// 병과 잔 그림.
// bottles/index.json에 위스키 id가 있으면 bottles/<id>.webp(배경을 지운 실제 병)를,
// 없으면 아래 기본 그림을 쓴다. 직접 입력한 위스키는 이어진 사전 항목(dictId)의 병을 쓴다. 목록에 없는 파일은 아예 요청하지 않는다.

import { h, staticSvg } from '../dom.js';
import { colorHex } from '../tags.js';

const ART = {
  glass: `<svg viewBox="0 0 48 60.5" preserveAspectRatio="xMidYMax meet">
<path class="bottle__liquid" d="M7.6 33H40.4C40.8 43 33 49 28 49.5H20C15 49 7.2 43 7.6 33Z"/>
<path class="bottle__outline" d="M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z"/></svg>`,
};

let images = new Set();

export async function loadBottleIndex() {
  try {
    const response = await fetch('bottles/index.json');
    if (response.ok) images = new Set((await response.json()).images);
  } catch { /* 목록을 못 읽으면 기본 그림만 쓴다 */ }
}

// kind: 'shelf'(목록) | 'hero'(상세)는 병, 'glass'는 위스키 없이 잔만. color: 기록한 술 색 id. 없으면 기본색.
export function bottle(whisky, kind, { color = null } = {}) {
  const el = h('div', { class: `bottle bottle--${kind}`, 'aria-hidden': 'true' });
  const drawDefault = () => {
    const svg = kind === 'glass' ? staticSvg(ART.glass) : drawnBottle(whisky.dictId ?? whisky.id);
    if (colorHex(color)) svg.querySelector('.bottle__liquid').style.fill = colorHex(color);
    el.replaceChildren(svg);
  };
  const imageId = [whisky?.id, whisky?.dictId].find((id) => images.has(id));
  if (imageId) {
    el.append(h('img', { src: `bottles/${encodeURIComponent(imageId)}.webp`, alt: '', onerror: drawDefault }));
  } else {
    drawDefault();
  }
  return el;
}

/* ---------- 사전의 병 ---------- */

// 사진이 없는 병. 어느 화면에서나 같은 그림을 쓴다. 모양과 술 색은 id로 정해 늘 같다. 실제 색을 뜻하지는 않는다.
// [너비, 높이, 윤곽, 마개 x, 술 윗면, 라벨 y]
const SHAPES = [
  [28, 100, 'M10 12H18V34C18 42 27 44 27 54V96Q27 99 23 99H5Q1 99 1 96V54C1 44 10 42 10 34Z', 9, 56, 68],
  [34, 94, 'M13 12H21V34H29Q33 34 33 39V90Q33 93 29 93H5Q1 93 1 90V39Q1 34 5 34H13Z', 12, 46, 58],
  [38, 88, 'M15 12H23V30C23 36 37 40 37 54V84Q37 87 33 87H5Q1 87 1 84V54C1 40 15 36 15 30Z', 14, 50, 62],
  [24, 104, 'M8 12H16V40C16 46 23 50 23 58V100Q23 103 19 103H5Q1 103 1 100V58C1 50 8 46 8 40Z', 7, 60, 72],
];
const LIQUIDS = ['#DDB45F', '#E6D08C', '#B9722F', '#C98A3E'];
let clipCount = 0;

function hashOf(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

function drawnBottle(id) {
  const hash = hashOf(id);
  const [w, height, outline, cap, liquid, label] = SHAPES[hash % 4];
  clipCount += 1;
  const clip = `bottle-clip-${clipCount}`;
  return staticSvg(`<svg viewBox="0 0 ${w} ${height}" preserveAspectRatio="xMidYMax meet">
<clipPath id="${clip}"><path d="${outline}"/></clipPath><path d="${outline}" fill="#2C5142"/>
<g clip-path="url(#${clip})"><rect class="bottle__liquid" y="${liquid}" width="${w}" height="${height - liquid}" style="fill:${LIQUIDS[(hash >>> 4) % 4]}"/>
<path d="M${w - 6} 0V${height}H${w}V0Z" fill="#14241F" fill-opacity=".22"/><path d="M${cap + 2.5} 14V${liquid - 22}M4.5 ${liquid - 4}V${height - 8}" stroke="#F4F1DC" stroke-width="1.6" stroke-linecap="round" stroke-opacity=".5"/></g>
<rect class="bottle__cap" x="${cap}" y="2" width="10" height="11"/><path d="M3 ${label}H${w - 3}V${label + 21}H3Z" fill="#E4E6D6"/><path d="M${w / 2 - 5} ${label + 6}H${w / 2 + 5}M${w / 2 - 7} ${label + 11}H${w / 2 + 7}M${w / 2 - 4} ${label + 16}H${w / 2 + 4}" stroke="#6F8478" stroke-width="1.1"/>
<path class="bottle__edge" d="${outline}" stroke-width="1"/></svg>`);
}

// 한 색으로 칠한 병. 가장 큰 병(104)에 맞춘 비율이라 키가 저마다 다르다. 취향의 선호도 선반에 쓴다.
export function bottleShape(id) {
  const [w, height, outline, cap] = SHAPES[hashOf(id) % 4];
  return staticSvg(`<svg class="silhouette" viewBox="0 ${height - 104} ${w} 104"><path d="${outline}M${cap} 2H${cap + 10}V9H${cap}Z"/></svg>`);
}

// 사전 항목의 병. 크기는 감싸는 칸의 CSS가 정한다.
export function dictBottle(id) {
  const draw = () => drawnBottle(id);
  if (!images.has(id)) return draw();
  const img = h('img', { src: `bottles/${encodeURIComponent(id)}.webp`, alt: '', onerror: () => img.replaceWith(draw()) });
  return img;
}

// 병 자리. 마신 술은 자리 전체가 구리색으로 찬다.
export const bottleSpot = (id, tasted, size) =>
  h('span', { class: `spot spot--${size}${tasted ? ' spot--tasted' : ''}`, 'aria-hidden': 'true' }, dictBottle(id));
