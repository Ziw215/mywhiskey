#!/usr/bin/env python3
"""3단계 확인: 사진, 마신 시간, 장소 추천, 사진 백업, 새 버전 설치. 실행 방법은 test_stage1.py와 같다."""
import io
import json
import re
import subprocess
import sys
import zipfile

from PIL import Image, ImageDraw
from playwright.sync_api import expect

from test_stage1 import add, fill, heading, main, rows, save, set_wall, shot, until
from test_stage2 import choose, everything, guide_on, next_, saved, settings

TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


def jpeg(size=(2400, 1200), taken="2026:12:19 21:12:33", orientation=None, color="#8a4b2a", gps=True):
    """왼쪽 끝이 파란 사진. 위치와 기기 이름까지 든 EXIF를 붙인다."""
    image = Image.new("RGB", size, color)
    ImageDraw.Draw(image).rectangle((0, 0, size[0] // 5, size[1]), fill="#2040ff")
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMaker"
    if orientation:
        exif[0x0112] = orientation
    if taken:
        exif.get_ifd(0x8769)[0x9003] = taken
    if gps:
        exif.get_ifd(0x8825).update({1: "N", 2: (37.0, 27.0, 1.0), 3: "E", 4: (126.0, 39.0, 1.0)})
    out = io.BytesIO()
    image.save(out, "JPEG", exif=exif)
    return out.getvalue()


def file(name, data, kind="image/jpeg"):
    return {"name": name, "mimeType": kind, "buffer": data}


def put(page, *files, source="album"):
    page.set_input_files(f"#photo-{source}", list(files) if source == "album" else files[0])


def photo_count(page, n):
    expect(page.locator(".photos li")).to_have_count(n)
    expect(page.locator(".photos [role=status]")).to_be_hidden()


def stored(page):
    """저장된 사진 [{id, takenAt, width, height, blob(bytes), thumb(bytes)}]"""
    found = page.evaluate("""() => new Promise((resolve) => {
      const open = indexedDB.open('whisky-note');
      open.onsuccess = () => {
        const all = open.result.transaction('photos').objectStore('photos').getAll();
        all.onsuccess = async () => {
          open.result.close();
          const bytes = async (b) => Array.from(new Uint8Array(await b.arrayBuffer()));
          resolve(await Promise.all(all.result.map(async (p) => ({ ...p, blob: await bytes(p.blob), thumb: await bytes(p.thumb) }))));
        };
      };
    })""")
    return [{**p, "blob": bytes(p["blob"]), "thumb": bytes(p["thumb"])} for p in found]


def tasting(page):
    return max((t for t in rows(page, "tastings") if not t["draft"]), key=lambda t: t["createdAt"])


def new(page, site, name):
    page.goto(site.url + "#/record")
    heading(page, "기록하기")
    fill(page, name)


@test
def 사진을_줄이고_위치_정보를_남기지_않는다(page, site):
    new(page, site, "사진 위스키")
    put(page, file("a.jpg", jpeg()), file("b.jpg", jpeg(size=(1200, 800), orientation=6, taken=None)), file("작은.png", b"", "image/png"))
    photo_count(page, 2)
    expect(page.locator(".photos .field__error")).to_contain_text("작은.png: 열 수 없는 파일이에요")
    save(page)
    heading(page, "사진 위스키")
    order = tasting(page)["photoIds"]
    a, b = sorted(stored(page), key=lambda p: order.index(p["id"]))
    for p in (a, b):
        for data, longest in ((p["blob"], 1600), (p["thumb"], 320)):
            image = Image.open(io.BytesIO(data))
            assert image.format == "JPEG" and max(image.size) <= longest
            assert not image.getexif() and b"Exif" not in data and b"SecretCameraMaker" not in data and b"GPS" not in data
    assert (a["width"], a["height"]) == (1600, 800) == Image.open(io.BytesIO(a["blob"])).size
    assert a["takenAt"] == "2026-12-19T21:12" and b["takenAt"] is None
    # 오른쪽으로 눕힌 사진(6)은 세워진다. 왼쪽의 파란 띠가 위로 온다. 작은 사진은 늘리지 않는다
    up = Image.open(io.BytesIO(b["blob"])).convert("RGB")
    assert up.size == (800, 1200), up.size
    assert up.getpixel((400, 60))[2] > 200 and up.getpixel((400, 1100))[2] < 100


@test
def 못_여는_파일과_여섯_장_제한(page, site):
    new(page, site, "사진 위스키")
    heic = b"\x00\x00\x00\x18ftypheic" + b"\x00" * 200
    put(page, file("one.jpg", jpeg()), file("IMG_1.HEIC", heic, "image/heic"), file("two.jpg", jpeg()))
    photo_count(page, 2)
    expect(page.locator(".photos .field__error")).to_contain_text("IMG_1.HEIC: HEIC 형식은 이 기기에서 열 수 없어요")
    put(page, file("camera.jpg", jpeg()), source="camera")
    photo_count(page, 3)
    expect(page.locator(".photos .field__error")).to_be_hidden()
    put(page, *[file(f"{n}.jpg", jpeg()) for n in range(5)])
    photo_count(page, 6)
    expect(page.locator(".photos .field__error")).to_contain_text("2장은 넣지 않았어요")
    expect(page.locator(".photos__add").first).to_be_hidden()
    shot(page, "01-six-photos")
    expect(page.locator("#photo-camera")).to_have_attribute("capture", "environment")


@test
def 대표를_정하고_빼고_보여_준다(page, site):
    new(page, site, "글렌피딕 12년")
    put(page, file("a.jpg", jpeg(color="#aa3300")), file("b.jpg", jpeg(color="#00aa33")), file("c.jpg", jpeg(color="#888888")))
    photo_count(page, 3)
    expect(page.locator(".photos__cover .photos__mark")).to_have_text("대표")
    first = rows(page, "tastings")[0]["form"]["photoIds"]
    page.click('[aria-label="사진 2 대표로 정하기"]')
    page.click('[aria-label="사진 3 빼기"]')
    photo_count(page, 2)
    page.click("text=되돌리기")
    photo_count(page, 3)
    page.click('[aria-label="사진 3 빼기"]')
    photo_count(page, 2)
    save(page)
    heading(page, "글렌피딕 12년")
    assert tasting(page)["photoIds"] == [first[1], first[0]]
    expect(page.locator(".hero .cover--hero img")).to_be_visible()
    shot(page, "02-whisky", full=False)
    page.goto(site.url + "#/")
    until(page, "document.querySelector('.cover--shelf img')?.naturalWidth === 320")
    shot(page, "03-home", full=False)
    page.goto(site.url + "#/dict/w/glenfiddich-12")  # 사전의 병 자리는 내 사진으로 바꾸지 않는다
    expect(page.locator(".spot--large svg")).to_be_visible()
    assert page.locator(".info-page img").count() == 0
    # 사진 없는 기록이 가장 최근이면 다시 그림으로
    page.goto(site.url + "#/")
    add(page, site, "글렌피딕 12년")
    expect(page.locator(".hero .bottle")).to_be_visible()
    page.locator(".records a").last.click()
    expect(page.locator(".tasting__photos img")).to_have_count(2)
    shot(page, "04-tasting")
    page.click('[aria-label="사진 1 크게 보기"]')
    viewer = page.get_by_role("dialog", name="사진 크게 보기")
    expect(viewer.locator("img")).to_be_visible()
    until(page, "document.querySelector('.viewer img').naturalWidth === 1600")
    shot(page, "05-viewer", full=False)
    page.click("text=다음 사진")
    expect(viewer.locator("[role=status]")).to_have_text("2/2")
    page.keyboard.press("ArrowRight")
    expect(viewer.locator("[role=status]")).to_have_text("1/2")
    page.go_back()
    expect(viewer).to_have_count(0)
    expect(page.get_by_role("button", name="수정")).to_be_visible()
    page.click('[aria-label="사진 2 크게 보기"]')
    page.keyboard.press("Escape")
    expect(viewer).to_have_count(0)


@test
def 쓰던_사진과_수정(page, site):
    new(page, site, "초안 위스키")
    put(page, file("a.jpg", jpeg()))
    photo_count(page, 1)
    page.reload()
    expect(page.get_by_text("쓰던 내용을 불러왔어요")).to_be_visible()
    photo_count(page, 1)
    page.click("text=지우고 새로 쓰기")
    photo_count(page, 0)
    page.click("text=되돌리기")
    photo_count(page, 1)
    # 줄이는 중에 저장을 눌러도 그 사진까지 들어간다
    page.evaluate("""() => { const real = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (done, ...rest) { setTimeout(() => real.call(this, done, ...rest), 400); }; }""")
    put(page, file("b.jpg", jpeg()))
    save(page)
    expect(page.locator('button[form="record"]')).to_be_disabled()
    heading(page, "초안 위스키")
    assert len(tasting(page)["photoIds"]) == 2
    page.click(".records a")
    page.click("text=수정")
    photo_count(page, 2)
    page.click('[aria-label="사진 1 빼기"]')
    save(page)
    expect(page.locator(".tasting__photos img")).to_have_count(1)


@test
def 삭제를_되돌리면_사진도_돌아오고_주인_없는_것만_치운다(page, site):
    new(page, site, "남을 위스키")
    put(page, file("a.jpg", jpeg()))
    photo_count(page, 1)
    save(page)
    heading(page, "남을 위스키")
    keep = tasting(page)["photoIds"][0]
    new(page, site, "지울 위스키")
    put(page, file("b.jpg", jpeg()))
    photo_count(page, 1)
    save(page)
    heading(page, "지울 위스키")
    page.click(".records a")
    page.click("text=삭제")
    expect(page.get_by_text("남은 기록이 없어요.")).to_be_visible()
    page.click("text=되돌리기")
    expect(page.locator(".hero .cover--hero img")).to_be_visible()
    page.click(".records a")
    expect(page.locator(".tasting__photos img")).to_have_count(1)
    page.click("text=삭제")
    expect(page.get_by_text("남은 기록이 없어요.")).to_be_visible()
    new(page, site, "쓰는 중")  # 초안의 사진도 주인이 있다
    put(page, file("c.jpg", jpeg()))
    photo_count(page, 1)
    draft = next(t for t in rows(page, "tastings") if t["draft"])["form"]["photoIds"][0]

    def sweep():
        page.evaluate("import('./js/store.js').then((m) => m.sweepPhotos())")
        return {p["id"] for p in stored(page)}

    assert len(sweep()) == 3  # 방금 지운 것은 아직 되돌릴 수 있어 남긴다
    page.evaluate("""() => new Promise((resolve) => { const open = indexedDB.open('whisky-note'); open.onsuccess = () => {
      const tx = open.result.transaction('settings', 'readwrite'); const store = tx.objectStore('settings');
      store.get('orphans').onsuccess = ({ target }) => store.put({ key: 'orphans', value: Object.fromEntries(Object.entries(target.result.value).map(([k, v]) => [k, v - 11 * 60 * 1000])) });
      tx.oncomplete = () => { open.result.close(); resolve(); }; }; })""")
    assert sweep() == {keep, draft}


@test
def 저장_공간이_모자라면_알리고_글은_남긴다(page, site):
    new(page, site, "가득 찬 기기")
    fill(page, line="적어 둔 말")
    page.evaluate("""() => { const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (row) { if (this.name === 'photos') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, row); }; }""")
    put(page, file("a.jpg", jpeg()), file("b.jpg", jpeg()))
    expect(page.locator(".photos .field__error")).to_have_text("저장 공간이 부족해 사진을 넣지 못했어요. 적은 내용은 그대로 있어요.")
    photo_count(page, 0)
    shot(page, "06-photo-quota")
    save(page)
    heading(page, "가득 찬 기기")
    assert tasting(page)["oneLiner"] == "적어 둔 말" and tasting(page)["photoIds"] == []


@test
def 시간은_지금이_기본이고_저장하는_순간이_남는다(page, site):
    page.clock.install(time="2026-12-25T03:48:10Z")
    new(page, site, "지금 위스키")
    line = page.locator(".time__line")
    expect(line).to_have_text("지금, 12월 25일 금요일 오후 12:48")
    expect(page.locator('.time [aria-pressed="true"]')).to_have_text("지금")
    expect(page.locator("#wall")).to_be_hidden()
    page.clock.fast_forward("10:00")
    expect(line).to_have_text("지금, 12월 25일 금요일 오후 12:58")
    # 사진을 넣어도 시간은 그대로고 칩만 생긴다
    expect(page.get_by_text("사진 찍은 때")).to_have_count(0)
    put(page, file("a.jpg", jpeg()))
    photo_count(page, 1)
    expect(line).to_have_text("지금, 12월 25일 금요일 오후 12:58")
    expect(page.get_by_text("쓰기 시작한 때")).to_have_count(0)
    shot(page, "07-time-now")
    expect(page.locator('[data-key="time-photo"]')).to_have_text("사진 찍은 때12월 19일 토요일 오후 9:12")
    page.click("text=사진 찍은 때")
    expect(line).to_have_text("12월 19일 토요일 오후 9:12")
    page.click("text=날짜와 시간 고르기")
    expect(page.locator("#wall")).to_be_focused()
    expect(page.locator("#wall")).to_have_value("2026-12-19T21:12")
    page.fill("#wall", "")
    save(page)
    expect(page.locator("#wall-error")).to_have_text("날짜와 시간을 모두 골라 주세요.")
    page.click('.time >> text="지금"')
    expect(page.locator("#wall-error")).to_be_hidden()
    page.clock.fast_forward("05:00")
    save(page)
    heading(page, "지금 위스키")
    at = tasting(page)["drankAt"]
    assert at["at"].startswith("2026-12-25T04:03") and at["timeZone"] == "Asia/Seoul", at
    # 나중에 고쳐도 원래 시각이 남는다
    page.clock.fast_forward("30:00:00")
    page.click(".records a")
    page.click("text=수정")
    expect(line).to_have_text("12월 25일 금요일 오후 1:03")
    expect(page.locator('.time [aria-pressed="true"]')).to_have_text("원래 시각")
    assert page.locator('.time >> text="지금"').count() == 0
    fill(page, line="고침")
    save(page)
    expect(page.locator(".tasting__quote")).to_be_visible()
    assert tasting(page)["drankAt"] == at
    page.click("text=수정")
    page.click("text=사진 찍은 때")
    page.click("text=원래 시각")
    expect(line).to_have_text("12월 25일 금요일 오후 1:03")
    page.click("text=사진 찍은 때")
    save(page)
    expect(page.locator(".tasting")).to_contain_text("12월 19일 토요일 오후 9:12")


@test
def 이어_쓰는_초안에는_시작한_때를_권한다(page, site):
    page.clock.install(time="2026-12-25T10:00:00Z")
    new(page, site, "어제 마신 것")
    page.clock.fast_forward("02:00:00")
    page.reload()
    expect(page.locator(".time__line")).to_have_text("지금, 12월 25일 금요일 오후 9:00")
    expect(page.get_by_text("쓰기 시작한 때")).to_have_count(0)
    page.clock.fast_forward("01:10:00")
    page.reload()
    expect(page.locator('[data-key="time-started"]')).to_have_text("쓰기 시작한 때오후 7:00")
    page.clock.fast_forward("12:00:00")
    page.reload()
    expect(page.locator('.time [aria-pressed="true"]')).to_have_text("지금")  # 권하기만 한다
    expect(page.locator('[data-key="time-started"]')).to_have_text("쓰기 시작한 때12월 25일 금요일 오후 7:00")  # 날이 바뀌면 날짜까지
    shot(page, "08-time-started")
    page.click("text=쓰기 시작한 때")
    expect(page.locator(".time__line")).to_have_text("12월 25일 금요일 오후 7:00")
    page.wait_for_timeout(100)
    page.reload()
    expect(page.locator('.time [aria-pressed="true"]')).to_contain_text("쓰기 시작한 때")
    save(page)
    heading(page, "어제 마신 것")
    assert tasting(page)["drankAt"]["at"] == "2026-12-25T10:00:00.000Z"


@test
def 전에_쓴_장소를_추천한다(page, site):
    visits = [("집", 1), ("집", 2), ("집", 3), ("학교 앞 바", 4), ("학교앞 바", 5), ("친구 집", 6), ("호텔", 7), ("공항", 8), ("BAR Cham", 9), ("캠핑장", 10)]
    page.goto(site.url)
    for name, day in visits:
        add(page, site, "라가불린 16년", place=name, wall=f"2026-11-{day:02d}T20:00")
    new(page, site, "장소 위스키")
    chips = page.locator(".place .chip")
    # 자주 간 곳과 최근 간 곳을 번갈아, 여섯 곳까지. 표기는 최근 것, 띄어쓰기만 다르면 합친다
    expect(chips).to_have_text(["집3번", "캠핑장1번", "학교앞 바2번", "bar cham1번".replace("bar cham", "BAR Cham"), "공항1번", "호텔1번"])
    expect(page.locator("#place")).to_have_value("")  # 미리 골라 두지 않는다
    expect(page.locator(".place__clear")).to_be_hidden()
    shot(page, "09-places")
    page.fill("#place", "ㅊㄱ")
    expect(chips).to_have_text(["친구 집1번"])
    page.fill("#place", "bar")
    chips.first.click()
    expect(page.locator("#place")).to_have_value("BAR Cham")
    expect(page.locator('.place [aria-pressed="true"]')).to_contain_text("BAR Cham")
    page.click('[aria-label="장소 지우기"]')
    expect(page.locator("#place")).to_have_value("")
    expect(page.locator("#place")).to_be_focused()
    # 숨기기. 기록은 그대로고 되살릴 수 있다
    before = [t for t in rows(page, "tastings") if not t["draft"]]
    page.click('.place >> text="편집"')
    page.click('[aria-label="집 추천하기"]')
    expect(page.locator('[aria-label="집 추천하기"]')).to_have_attribute("aria-pressed", "false")
    shot(page, "10-places-edit")
    page.click("text=다 했어요")
    expect(chips.first).to_have_text("캠핑장1번")
    page.reload()
    expect(page.locator(".place .chip", has_text=re.compile("^집"))).to_have_count(0)
    assert settings(page)["hiddenPlaces"] == ["집"]
    assert [t for t in rows(page, "tastings") if not t["draft"]] == before
    page.click('.place >> text="편집"')
    page.click('[aria-label="집 추천하기"]')
    page.click("text=다 했어요")
    expect(chips.first).to_have_text("집3번")
    assert page.evaluate("performance.getEntriesByType('resource').every(e => new URL(e.name).hostname === 'localhost' || e.name.includes('fonts.'))")


def with_photos(page, site):
    new(page, site, "글렌피딕 12년")
    fill(page, line="배 향", place="집")
    put(page, file("a.jpg", jpeg()), file("b.jpg", jpeg(color="#00aa33")))
    photo_count(page, 2)
    save(page)
    heading(page, "글렌피딕 12년")
    page.evaluate("import('./js/store.js').then((m) => m.hidePlace('집', true))")


def backup(page, kind=None):
    page.goto(page.url.split("#")[0] + "#/backup")
    heading(page, "백업과 복원")
    if kind:
        page.click(f'.restore__option:has-text("{kind}")')
    with page.expect_download() as got:
        page.click("text=백업 파일 내보내기")
    return got.value.suggested_filename, open(got.value.path(), "rb").read()


def restore_all(page, data, name):
    page.set_input_files("#restore-file", {"name": name, "mimeType": "application/octet-stream", "buffer": data})
    page.check('input[value="replace"]')
    page.locator(".restore .btn--main").click()
    page.locator(".restore .btn--main").click()
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()


@test
def 사진까지_백업하고_새_기기에서_복원한다(page, site):
    with_photos(page, site)
    before = everything(page)
    photos = stored(page)
    name, data = backup(page)
    assert name.endswith(".zip")
    archive = zipfile.ZipFile(io.BytesIO(data))
    assert archive.testzip() is None
    ids = tasting(page)["photoIds"]
    assert set(archive.namelist()) == {"backup.json", *(f"photos/{i}{s}.jpg" for i in ids for s in ("", "-small"))}
    body = json.loads(archive.read("backup.json"))
    assert body["format"] == 2 and [p["takenAt"] for p in body["data"]["photos"]] == ["2026-12-19T21:12"] * 2
    assert body["data"]["settings"]["hiddenPlaces"] == ["집"]
    shot(page, "11-backup")
    size = float(re.search(r"약 ([\d.]+)KB", page.locator(".restore__option").first.inner_text()).group(1)) * 1024
    assert abs(size - len(data)) < len(data) * 0.1, (size, len(data))
    # 새 기기
    page.evaluate("indexedDB.deleteDatabase('whisky-note')")
    page.goto("about:blank")
    page.goto(site.url + "#/backup")
    heading(page, "백업과 복원")
    assert stored(page) == []
    page.set_input_files("#restore-file", {"name": name, "mimeType": "application/zip", "buffer": data})
    expect(page.locator(".restore")).to_contain_text("위스키 1종, 기록 1건, 사진 2장")
    page.locator(".restore .btn--main").click()
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    by_id = lambda found: sorted(found, key=lambda p: p["id"])
    assert by_id(stored(page)) == by_id(photos)
    assert everything(page)["tastings"] == before["tastings"] and settings(page)["hiddenPlaces"] == ["집"]
    page.goto(site.url + "#/")
    until(page, "document.querySelector('.cover--shelf img')?.naturalWidth === 320")


@test
def 사진_없는_파일로_바꾸면_알리고_되돌리면_돌아온다(page, site):
    with_photos(page, site)
    name, data = backup(page, "글만")
    assert name.endswith(".json") and json.loads(data)["data"]["photos"] == []
    expect(page.get_by_text("(사진 제외)")).to_be_visible()
    before = tasting(page)
    page.set_input_files("#restore-file", {"name": name, "mimeType": "application/json", "buffer": data})
    expect(page.locator(".restore")).not_to_contain_text("사라져요")
    page.locator(".restore .btn--main").click()  # 합치기는 이 기기의 사진을 잇는다
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    assert tasting(page)["photoIds"] == before["photoIds"]
    page.set_input_files("#restore-file", {"name": name, "mimeType": "application/json", "buffer": data})
    page.check('input[value="replace"]')
    expect(page.locator(".restore")).to_contain_text("이 파일에는 사진이 없어요. 전부 바꾸면 이 기기의 사진 2장이 모두 사라져요.")
    shot(page, "12-restore-no-photos")
    page.locator(".restore .btn--main").click()
    expect(page.locator(".restore")).to_contain_text("사진 2장을 지우고")
    page.locator(".restore .btn--main").click()
    until(page, "!document.querySelector('.restore fieldset')")
    assert tasting(page)["photoIds"] == []
    page.evaluate("import('./js/store.js').then((m) => m.sweepPhotos())")
    assert "orphans" not in settings(page)  # 되돌릴 수 있는 동안은 주인이 있다
    page.click("text=복원하기 전으로 되돌리기")
    page.click("text=되돌리면 복원 뒤에")
    expect(page.get_by_text("에 복원했어요.")).to_have_count(0)
    assert tasting(page) == before and len(stored(page)) == 2
    page.goto(site.url + f"#/tasting/{before['id']}")
    until(page, "document.querySelectorAll('.tasting__photos img').length === 2 && [...document.images].every(i => i.naturalWidth)")


@test
def 손상된_사진_백업은_거절한다(page, site):
    with_photos(page, site)
    _, data = backup(page)
    before, photos = everything(page), len(stored(page))
    archive = zipfile.ZipFile(io.BytesIO(data))

    def rezip(change, method=zipfile.ZIP_STORED):
        files = {n: archive.read(n) for n in archive.namelist()}
        change(files)
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", method) as z:
            for n, content in files.items():
                z.writestr(n, content)
        return out.getvalue()

    def edit(files, **patch):
        body = json.loads(files["backup.json"])
        body["data"]["photos"][0].update(patch)
        files["backup.json"] = json.dumps(body).encode()

    jpg = next(n for n in archive.namelist() if n.endswith("-small.jpg"))
    flipped = bytearray(data)
    flipped[data.index(archive.read(jpg)) + 500] ^= 0xFF
    cases = [data[:-30], data[:5000], bytes(flipped), rezip(lambda f: f.pop(jpg)), rezip(lambda f: f.update({jpg: b"<svg onload=alert(1)>"})),
             rezip(lambda f: edit(f, id="../x")), rezip(lambda f: edit(f, takenAt="<b>")), rezip(lambda f: None, zipfile.ZIP_DEFLATED)]
    for bad in cases:
        page.set_input_files("#restore-file", {"name": "b.zip", "mimeType": "application/zip", "buffer": bad})
        expect(page.locator(".backup > section > .field__error")).to_contain_text("손상")
        expect(page.locator(".restore")).to_be_empty()
    page.set_input_files("#restore-file", {"name": "b.zip", "mimeType": "application/zip", "buffer": rezip(lambda f: f.pop("backup.json"))})
    expect(page.locator(".backup > section > .field__error")).to_contain_text("백업 파일이 아니에요")
    assert everything(page) == before and len(stored(page)) == photos


@test
def 형식_1_백업도_복원된다(page, site):
    at = "2026-12-01T12:00:00.000Z"
    old = {"app": "whisky-note", "format": 1, "createdAt": at, "data": {
        "whiskies": [{"id": "ardbeg-10", "name": "아드벡 10년", "aliases": [], "type": "싱글 몰트", "region": "스코틀랜드 아일라", "abv": 46, "dictId": "ardbeg-10",
                      "age": 10, "source": "dict", "createdAt": at}],
        "tastings": [{"photoIds": [], "id": "tasting-1", "whiskyId": "ardbeg-10", "drankAt": {"at": at, "offsetMinutes": 540, "timeZone": "Asia/Seoul"},
                      "place": {"name": "집", "lat": None, "lng": None}, "preference": 7, "oneLiner": "옛 백업", "review": "", "color": "gold",
                      "tags": [{"tagId": "nose-smoke", "intensity": 9}], "draft": False, "createdAt": at, "updatedAt": at}],
        "tags": [], "places": [], "photos": [], "settings": {"guide": False}}}
    with_photos(page, site)
    page.goto(site.url + "#/backup")
    heading(page, "백업과 복원")
    choose(page, old)
    page.locator(".restore .btn--main").click()
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    found = {t["oneLiner"]: t for t in rows(page, "tastings")}
    assert found["옛 백업"] == old["data"]["tastings"][0] and len(found["배 향"]["photoIds"]) == 2


@test
def 섞인_배포는_설치하지_않고_나중에_다시_한다(page, site):
    """새 sw.js와 옛 파일이 함께 온 경우(배포 도중, CDN에 남은 옛 파일)."""
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    more = site.app / "js/screens/more.js"
    old = more.read_text()
    fresh = old.replace("기록은 이 기기에만", "두 번째 버전")
    more.write_text(fresh)
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    more.write_text(old)
    page.reload()
    heading(page, "My 위스키")
    page.wait_for_timeout(1500)
    expect(page.get_by_text("새 버전이 있어요")).to_have_count(0)
    page.goto(site.url + "#/more")
    expect(page.get_by_text("기록은 이 기기에만")).to_be_visible()
    more.write_text(fresh)
    page.reload()
    with page.expect_event("load"):
        page.click("text=새로 고침")
    expect(page.get_by_text("두 번째 버전")).to_be_visible()


@test
def 첫_설치가_느려도_새_버전을_알린다(page, site):
    """sw.js가 늦게 오는 느린 연결. 첫 설치가 끝난 뒤의 배포는 반드시 알려야 한다."""
    import time
    handler = site.server.RequestHandlerClass
    real = handler.func.do_GET

    def slow(self):
        if self.path.endswith("/sw.js"):
            time.sleep(0.8)
        real(self)
    handler.func.do_GET = slow
    try:
        page.goto(site.url)
        until(page, "navigator.serviceWorker.controller")
        more = site.app / "js/screens/more.js"
        more.write_text(more.read_text() + "\n// 새 버전\n")
        subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
        page.reload()
        expect(page.get_by_text("새 버전이 있어요")).to_be_visible()
    finally:
        handler.func.do_GET = real


@test
def 다른_창에서_바꿔도_두_창_모두_새_버전이_된다(page, site):
    page.goto(site.url + "#/more")
    until(page, "navigator.serviceWorker.controller")
    other = page.context.new_page()
    other.goto(site.url + "#/record")
    fill(other, "다른 창에서 쓰던 것")
    more = site.app / "js/screens/more.js"
    more.write_text(more.read_text().replace("기록은 이 기기에만", "두 번째 버전"))
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    page.reload()
    with other.expect_event("load"):
        page.click("text=새로 고침")
    expect(page.get_by_text("두 번째 버전")).to_be_visible()
    expect(other.locator("#name")).to_have_value("다른 창에서 쓰던 것")
    other.goto(site.url + "#/more")
    expect(other.get_by_text("두 번째 버전")).to_be_visible()


@test
def 폭과_가이드와_키보드(page, site):
    small = """() => [...document.querySelectorAll('#app a, #app button, #app input, #app label.btn, #app .photos__add label')]
      .filter(e => e.checkVisibility() && !e.matches('.shelf__text a, .search input, .sr-only, [type=radio]'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(e => e.outerHTML.slice(0, 120))"""
    add(page, site, "글렌피딕 12년", place="아주 길고 긴 장소 이름 " * 3, wall="2026-11-01T20:00")
    add(page, site, "글렌피딕 12년", place="집", wall="2026-11-02T20:00")
    page.goto(site.url + "#/record")
    guide_on(page)
    fill(page, "글렌피딕 12년")
    for _ in range(5):
        next_(page)
    put(page, file("a.jpg", jpeg()), file("b.jpg", jpeg(size=(900, 1600))))
    photo_count(page, 2)
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert page.evaluate(small) == [], (width, page.evaluate(small))
        shot(page, f"w{width}-final")
    page.locator("#photo-camera").focus()
    page.keyboard.press("Tab")
    expect(page.locator("#photo-album + label")).to_have_css("outline-style", "solid")
    page.locator('.place [data-key="place-집"]').focus()
    page.keyboard.press("Enter")
    expect(page.locator('.place [data-key="place-집"]')).to_be_focused()
    page.locator('[aria-label="사진 2 대표로 정하기"]').click()
    save(page)
    saved(page, "글렌피딕 12년")
    done = tasting(page)
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        for name, url in {"home": "#/", "whisky": "#/whisky/glenfiddich-12", "tasting": f"#/tasting/{done['id']}", "backup": "#/backup"}.items():
            page.goto(site.url + url)
            page.reload()
            page.wait_for_selector("#app h1")
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, name)
            assert page.evaluate(small) == [], (width, name, page.evaluate(small))
            shot(page, f"w{width}-{name}")


@test
def 오프라인에서도_사진을_넣고_본다(page, site):
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        new(page, site, "오프라인 사진")
        put(page, file("a.jpg", jpeg()))
        photo_count(page, 1)
        save(page)
        heading(page, "오프라인 사진")
        page.goto("about:blank")
        page.goto(site.url)
        until(page, "document.querySelector('.cover--shelf img')?.naturalWidth === 320")
        assert backup(page)[0].endswith(".zip")
    finally:
        site.start()


if __name__ == "__main__":
    main(TESTS)
