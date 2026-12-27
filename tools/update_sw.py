#!/usr/bin/env python3
"""sw.js의 버전·파일 목록과 bottles/index.json을 실제 파일에 맞춘다.

    python3 tools/update_sw.py          앱 파일을 고친 뒤 커밋하기 전에 실행
    python3 tools/update_sw.py --check  맞춰져 있는지 확인만(어긋나면 실패)
"""
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

images = sorted((ROOT / "bottles").glob("*.webp"), key=lambda p: p.stem)
index_path = ROOT / "bottles/index.json"
index_text = json.dumps({"images": [p.stem for p in images]}, ensure_ascii=False, indent=2) + "\n"

files = [ROOT / "index.html", ROOT / "manifest.webmanifest", index_path]
for folder, pattern in (("data", "*.json"), ("css", "*.css"), ("js", "*.js"), ("icons", "*.png")):
    files += sorted((ROOT / folder).rglob(pattern))

sw_path = ROOT / "sw.js"
sw = sw_path.read_text(encoding="utf-8")
block = re.compile(r"(/\* generated:start \*/\n).*?(/\* generated:end \*/)", re.S)

# 버전 = 앱 파일, 병 이미지, 서비스 워커 코드의 내용 해시
digest = hashlib.sha256(block.sub(r"\1\2", sw).encode())
hashes = {}  # sw.js가 받은 파일이 맞는지 확인할 때 쓴다
for path in files + images:
    data = index_text.encode() if path == index_path else path.read_bytes()
    name = path.relative_to(ROOT).as_posix()
    digest.update(name.encode() + b"\0" + data)
    if path in files:
        hashes[name] = hashlib.sha256(data).hexdigest()[:16]

generated = f"const VERSION = '{digest.hexdigest()[:12]}';\nconst FILES = {json.dumps(hashes, indent=2)};\n"
new_sw = block.sub(lambda m: m.group(1) + generated + m.group(2), sw)

changed = [path for path, text in ((index_path, index_text), (sw_path, new_sw))
           if not path.exists() or path.read_text(encoding="utf-8") != text]
if not changed:
    print("이미 최신")
elif "--check" in sys.argv:
    sys.exit("어긋남. python3 tools/update_sw.py 를 실행하세요: " + ", ".join(p.name for p in changed))
else:
    index_path.write_text(index_text, encoding="utf-8")
    sw_path.write_text(new_sw, encoding="utf-8")
    print("갱신: " + ", ".join(p.name for p in changed))
