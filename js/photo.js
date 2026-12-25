// 사진 읽고 줄이기.
//
// 캔버스에 다시 그려 JPEG로 만들기 때문에 저장본에는 위치를 포함한 EXIF가 하나도 남지 않는다.
// 촬영 시각만 줄이기 전에 읽어 따로 둔다. 원본은 저장하지 않는다.

const FULL = 1600; // 긴 변 px
const SMALL = 320; // 목록용
const QUALITY = 0.82;

export const MAX_PHOTOS = 6;

export class PhotoError extends Error {}

/* ---------- 촬영 시각 ---------- */

const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0]; // 'Exif\0\0'

// 'YYYY-MM-DDTHH:mm'(카메라의 시각) 또는 null. JPEG와 HEIC 모두 앞쪽에서 EXIF 덩어리를 찾아 읽는다.
export async function readTakenAt(file) {
  try {
    const bytes = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
    for (let i = bytes.indexOf(EXIF[0]); i >= 0; i = bytes.indexOf(EXIF[0], i + 1)) {
      if (EXIF.every((byte, k) => bytes[i + k] === byte)) {
        const found = takenAtOf(new DataView(bytes.buffer, i + EXIF.length));
        if (found) return found;
      }
    }
  } catch { /* 잘린 EXIF. 시각을 모르는 것으로 둔다 */ }
  return null;
}

function takenAtOf(view) {
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  // 디렉터리에서 tag의 값(또는 값이 있는 곳)을 찾는다
  const find = (offset, tag) => {
    const count = view.getUint16(offset, little);
    for (let i = 0; i < count; i += 1) {
      const entry = offset + 2 + i * 12;
      if (view.getUint16(entry, little) === tag) return view.getUint32(entry + 8, little);
    }
    return null;
  };
  const exif = find(view.getUint32(4, little), 0x8769);
  const at = exif && find(exif, 0x9003); // DateTimeOriginal: 'YYYY:MM:DD HH:MM:SS'
  if (!at) return null;
  const text = String.fromCharCode(...Array.from({ length: 19 }, (_, i) => view.getUint8(at + i)));
  const m = text.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):\d\d$/);
  if (!m) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  // 0000:00:00처럼 달력에 없는 날은 버린다
  const date = new Date(`${wall}:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 16) === wall && Number(m[1]) > 1990 ? wall : null;
}

/* ---------- 줄이기 ---------- */

async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // 브라우저가 EXIF 회전을 반영해 읽는다
    if (!img.naturalWidth) throw new Error('empty');
    return img;
  } catch {
    const heic = /\.hei[cf]$/i.test(file.name) || /hei[cf]/.test(file.type);
    throw new PhotoError(heic
      ? 'HEIC 형식은 이 기기에서 열 수 없어요. JPEG로 바꾸거나 화면을 캡처해 넣어 주세요.'
      : '열 수 없는 파일이에요. 사진 파일인지 확인해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function shrink(source, width, height, longest) {
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // JPEG에는 투명이 없다
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', QUALITY); });
  if (!blob) throw new PhotoError('사진을 줄이지 못했어요. 다시 시도해 주세요.');
  return { blob, canvas };
}

// { blob, thumb, width, height, takenAt }. 열 수 없으면 PhotoError.
export async function preparePhoto(file) {
  const takenAt = await readTakenAt(file);
  const img = await decode(file);
  const full = await shrink(img, img.naturalWidth, img.naturalHeight, FULL);
  const { width, height } = full.canvas;
  const small = await shrink(full.canvas, width, height, SMALL);
  full.canvas.width = 0; // 아이폰에서 캔버스 메모리를 바로 돌려받는다
  small.canvas.width = 0;
  return { blob: full.blob, thumb: small.blob, width, height, takenAt };
}
