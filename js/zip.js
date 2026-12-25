// 압축하지 않는 ZIP 쓰기와 읽기. 사진(JPEG)은 이미 압축되어 있어 그대로 담는다.
// Blob 조각을 이어 붙이므로 사진 전체를 한꺼번에 메모리에 올리지 않는다.

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8 = 0x0800;
const MAX_SIZE = 0xffffffff;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

async function crcOf(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// 리틀 엔디언 숫자들: [[값, 바이트 수], …]
function pack(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

// files: [[이름, Blob], …]. 이어 붙이면 ZIP이 되는 조각의 배열을 돌려준다.
export async function zipParts(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, blob] of files) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = await crcOf(blob);
    // 판본, 표시, 방식(0 = 압축 안 함), 시각, 날짜(1980-01-01), CRC, 크기, 크기, 이름 길이, 덧붙임 길이
    const common = [[20, 2], [UTF8, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [blob.size, 4], [blob.size, 4], [nameBytes.length, 2], [0, 2]];
    const local = pack([[LOCAL, 4], ...common]);
    directory.push(pack([[CENTRAL, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), nameBytes);
    parts.push(local, nameBytes, blob);
    offset += local.byteLength + nameBytes.length + blob.size;
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0);
  if (files.length > 0xffff || offset + size > MAX_SIZE) throw new Error('ZIP으로 담기에 너무 커요');
  const end = pack([[END, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]]);
  return [...parts, ...directory, end];
}

export async function isZip(file) {
  const head = await file.slice(0, 4).arrayBuffer();
  return head.byteLength === 4 && new DataView(head).getUint32(0, true) === LOCAL;
}

// 이름 → Blob 조각(원본 파일의 일부를 가리킴). 이 앱이 쓴 모양이 아니거나 내용이 깨졌으면 던진다.
export async function readZip(file) {
  const fail = () => { throw new Error('ZIP 손상'); };
  const tail = new DataView(await file.slice(-22).arrayBuffer());
  if (tail.byteLength !== 22 || tail.getUint32(0, true) !== END) fail();
  const total = tail.getUint16(10, true);
  const start = tail.getUint32(16, true);
  const directory = new DataView(await file.slice(start, start + tail.getUint32(12, true)).arrayBuffer());
  const files = new Map();
  let at = 0;
  for (let i = 0; i < total; i += 1) {
    if (directory.getUint32(at, true) !== CENTRAL || directory.getUint16(at + 10, true) !== 0) fail();
    const crc = directory.getUint32(at + 16, true);
    const size = directory.getUint32(at + 24, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extra = directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true);
    const offset = directory.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, at + 46, nameLength));
    const local = new DataView(await file.slice(offset, offset + 30).arrayBuffer());
    if (local.getUint32(0, true) !== LOCAL) fail();
    const from = offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    const blob = file.slice(from, from + size, name.endsWith('.jpg') ? 'image/jpeg' : '');
    if (files.has(name) || blob.size !== size || await crcOf(blob) !== crc) fail();
    files.set(name, blob);
    at += 46 + nameLength + extra;
  }
  return files;
}
