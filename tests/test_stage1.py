#!/usr/bin/env python3
"""1단계 동작 확인. 저장소를 /mywhiskey/ 하위 경로로 띄우고 실제 브라우저로 눌러 본다.

    python3 tests/test_stage1.py [스크린샷 폴더]

필요: pip install playwright && playwright install chromium
"""
import json
import os
import time
import functools
import http.server
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import traceback

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DICT_59 = json.loads((ROOT / "tests/fixtures/dict_59.json").read_text())
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
XSS = '<img src=x onerror="window.hacked=1"><b>굵게</b>'
TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        self.server.requested.append(self.path)
        super().do_GET()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass  # 화면을 옮기며 끊긴 요청


# 견본 기록은 2026년 것이다. 앱은 올해가 아닌 날짜에 연도를 붙인다.
YEAR = "" if time.localtime().tm_year == 2026 else "2026년 "


class Site:
    """저장소 사본을 하위 경로로 서빙한다. 사본이라 파일을 바꿔 새 배포를 흉내 낼 수 있다."""

    def __init__(self, real=False):
        self.dir = pathlib.Path(tempfile.mkdtemp())
        self.app = self.dir / "mywhiskey"
        shutil.copytree(ROOT, self.app, ignore=shutil.ignore_patterns(".git", "tests", "__pycache__"))
        if not real:  # 사전이 늘어도 숫자가 흔들리지 않게 59종 견본을 쓴다. 실제 사전은 test_real_dict.py가 본다
            for name, data in DICT_59.items():
                (self.app / f"data/{name}.json").write_text(json.dumps(data, ensure_ascii=False))
            for path in (self.app / "bottles").glob("*.webp"):  # 병 사진이 늘어도 흔들리지 않게 비우고, 필요한 테스트가 넣는다
                path.unlink()
            subprocess.run([sys.executable, self.app / "tools/update_sw.py"], check=True, capture_output=True)
            # 테스트 서버는 바뀐 시각을 초 단위로만 견준다. 곧바로 새 배포를 흉내 내도 알아채게 과거로 돌린다
            for name in ("sw.js", "bottles/index.json", *(f"data/{n}.json" for n in DICT_59)):
                os.utime(self.app / name, (time.time() - 60,) * 2)
        self.port = 0
        self.start()
        self.url = f"http://localhost:{self.port}/mywhiskey/"

    def start(self):
        handler = functools.partial(Handler, directory=str(self.dir))
        self.server = Server(("127.0.0.1", self.port), handler)
        self.server.requested = []
        self.port = self.server.server_port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()

    def close(self):
        self.stop()
        shutil.rmtree(self.dir)


def until(page, expression):
    """페이지에서 식이 참이 될 때까지 기다린다. (wait_for_function은 앱의 CSP에 막힌다)"""
    for _ in range(120):
        if page.evaluate(f"Boolean({expression})"):
            return
        page.wait_for_timeout(50)
    raise AssertionError(f"참이 되지 않음: {expression}")


def heading(page, text):
    expect(page.locator("#app h1")).to_have_text(text)


def names(page):
    return page.locator(".shelf h2").all_inner_texts()


def set_wall(page, wall):
    """마신 시각을 직접 고른다. 3단계부터는 '날짜와 시간 고르기'를 눌러야 칸이 나온다."""
    if not page.locator("#wall").is_visible():
        page.click("text=날짜와 시간 고르기")
    page.fill("#wall", wall)


def fill(page, name=None, pref=None, line=None, wall=None, place=None):
    if name is not None:
        page.fill("#name", name)
        page.locator("#name").press("Escape")
    if pref:
        page.click(f'button[aria-label="선호도 {pref}"]')
    if line is not None:
        page.fill("#one-liner", line)
    if wall is not None:
        set_wall(page, wall)
    if place is not None:
        page.fill("#place", place)


def save(page):
    page.click('button[form="record"]')


def add(page, site, name, **fields):
    page.goto(site.url + "#/record")
    heading(page, "기록하기")
    fill(page, name, **fields)
    save(page)
    heading(page, name)


def rows(page, store):
    return page.evaluate("""(store) => new Promise((resolve, reject) => {
      const open = indexedDB.open('whisky-note');
      open.onsuccess = () => {
        const all = open.result.transaction(store).objectStore(store).getAll();
        all.onsuccess = () => { open.result.close(); resolve(all.result); };
        all.onerror = () => reject(all.error);
      };
    })""", store)


def shot(page, name, full=True):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.wait_for_timeout(250)
        page.screenshot(path=SHOTS / f"{name}.png", full_page=full)


@test
def 빈_상태에서_이름만으로_저장하고_새로고침해도_남는다(page, site):
    # 사전에 없는 이름으로 확인한다. 사전과 같은 이름은 이제 자동으로 이어져 정보가 채워진다.
    page.goto(site.url)
    expect(page.get_by_text("아직 남긴 기록이 없어요")).to_be_visible()
    shot(page, "01-empty")
    page.click("text=첫 기록 남기기")
    heading(page, "기록하기")
    save(page)
    expect(page.locator("#name-error")).to_have_text("위스키 이름을 적어 주세요.")
    assert not rows(page, "tastings")
    fill(page, "동네 위스키")
    save(page)
    heading(page, "동네 위스키")
    page.reload()
    heading(page, "동네 위스키")
    page.goto(site.url)
    expect(page.locator(".shelf__count")).to_have_text("1번 마심")
    [t] = rows(page, "tastings")
    [w] = rows(page, "whiskies")
    assert t["preference"] is None and t["place"] is None and t["color"] is None, t
    assert t["tags"] == [] and t["photoIds"] == [] and t["draft"] is False, t
    assert t["drankAt"]["timeZone"] == "Asia/Seoul" and t["drankAt"]["offsetMinutes"] == 540, t
    assert w["abv"] is None and w["type"] is None and w["source"] == "user", w
    assert page.locator(".pref-label").count() == 0


@test
def 같은_위스키는_자동완성과_표기_차이에도_묶인다(page, site):
    page.goto(site.url)
    heading(page, "My 위스키")
    page.goto(site.url + "#/record")
    fill(page, "글렌피딕 12년", pref=7, line="사과가 먼저", wall="2026-11-03T22:30", place="집")
    page.click(".info summary")
    page.select_option("#type", "싱글 몰트")
    page.fill("#region", "스페이사이드")
    page.fill("#abv", "40%")
    save(page)
    heading(page, "글렌피딕 12년")
    page.goto(site.url + "#/record")
    page.locator("#name").press_sequentially("글렌")
    expect(page.locator(".combo__list ul").first.locator("[role=option]")).to_have_count(1)  # 마신 위스키가 먼저
    shot(page, "03-autocomplete", full=False)
    page.locator("#name").press("ArrowDown")
    page.locator("#name").press("Enter")
    expect(page.locator("#name")).to_have_value("글렌피딕 12년")
    expect(page.locator("#name-hint")).to_contain_text("전에 1번 마신")
    expect(page.locator(".info__value")).to_have_text("싱글 몰트, 스페이사이드, 40%")
    # 다른 이름으로 바꾸면 자동으로 채운 정보는 걷힌다
    fill(page, "글렌피딕 12년산")
    expect(page.locator(".info__value")).to_have_text("종류, 지역, 도수")
    fill(page, "글렌피딕12년", pref=8)
    save(page)
    expect(page.locator(".summary h2")).to_have_text("2번 마심")
    expect(page.locator(".facts")).to_contain_text("40%")
    assert len(rows(page, "whiskies")) == 1
    page.click("text=다시 기록하기")
    expect(page.locator("#name")).to_have_value("글렌피딕 12년")
    save(page)
    expect(page.locator(".summary h2")).to_have_text("3번 마심")
    # 최근 기록에 선호도가 없으면 마지막으로 매긴 값
    expect(page.locator(".summary .pref-label__value")).to_have_text("8")
    page.go_back()
    heading(page, "My 위스키")  # 저장한 폼과 같은 상세가 뒤로가기에 남지 않는다


@test
def 수정하면_시간대와_다른_값이_보존된다(page, site):
    add(page, site, "아드벡 10", wall="2026-11-21T20:45", place="친구 집", pref=5)
    page.click(".records a")
    expect(page.locator(".facts")).to_contain_text("11월 21일 토요일 오후 8:45")
    before = rows(page, "tastings")[0]
    page.click("text=수정")
    heading(page, "기록 수정")
    expect(page.locator("#wall")).to_have_value("2026-11-21T20:45")
    page.click('button[aria-label="선호도 5"]')  # 다시 누르면 해제
    fill(page, "아드벡 10년", line="연기가 오래 남는다")
    save(page)
    heading(page, "아드벡 10년")
    expect(page.locator(".tasting__quote")).to_have_text("“연기가 오래 남는다”")
    after = rows(page, "tastings")[0]
    assert after["preference"] is None and after["drankAt"] == before["drankAt"], after
    assert after["id"] == before["id"] and after["createdAt"] == before["createdAt"]
    assert [w["name"] for w in rows(page, "whiskies")] == ["아드벡 10년"]  # 오타 수정은 이름 바꾸기
    page.go_back()
    heading(page, "아드벡 10년")
    expect(page.locator(".records li")).to_have_count(1)  # 수정 폼이 아니라 상세로


@test
def 기록이_여럿이면_이름_수정은_그_기록만_옮긴다(page, site):
    add(page, site, "발베니", wall="2026-10-01T20:00")
    add(page, site, "발베니", wall="2026-10-02T20:00")
    page.locator(".records a").first.click()
    page.click("text=수정")
    fill(page, "발베니 14년")
    expect(page.locator("#name-hint")).to_contain_text("이 기록만")
    save(page)
    heading(page, "발베니 14년")
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__item")).to_have_count(2)


@test
def 삭제하고_되돌린다(page, site):
    add(page, site, "버팔로 트레이스", pref=7, line="바닐라", place="집")
    before = rows(page, "tastings")
    page.click(".records a")
    page.click("text=삭제")
    expect(page.get_by_text("남은 기록이 없어요.")).to_be_visible()
    shot(page, "09-deleted", full=False)
    assert rows(page, "tastings") == []
    page.click("text=되돌리기")
    expect(page.locator(".records li")).to_have_count(1)
    assert rows(page, "tastings") == before
    page.reload()
    expect(page.locator(".records li")).to_have_count(1)


@test
def 검색과_정렬(page, site):
    add(page, site, "라가불린 16년", pref=6, wall="2026-09-01T20:00", place="학교 앞 바")
    add(page, site, "글렌피딕 12년", pref=9, wall="2026-08-01T20:00", line="배 향이 또렷하다")
    add(page, site, "Ardbeg 10", wall="2026-10-01T20:00")
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__item")).to_have_count(3)
    assert names(page) == ["Ardbeg 10", "라가불린 16년", "글렌피딕 12년"]
    page.select_option("select", "preference")
    assert names(page) == ["글렌피딕 12년", "라가불린 16년", "Ardbeg 10"]
    page.select_option("select", "name")
    by_name = names(page)
    assert by_name.index("글렌피딕 12년") < by_name.index("라가불린 16년")
    for query, expected in (("ARD", "Ardbeg 10"), ("학교앞", "라가불린 16년"), ("또렷", "글렌피딕 12년"), ("글렌 배", "글렌피딕 12년")):
        page.fill('input[type="search"]', query)
        assert names(page) == [expected], (query, names(page))
    page.click(".shelf a")
    heading(page, "글렌피딕 12년")
    page.go_back()
    expect(page.locator('input[type="search"]')).to_have_value("글렌 배")  # 다녀와도 남는다
    page.fill('input[type="search"]', "없는말")
    expect(page.get_by_text("찾는 기록이 없어요")).to_be_visible()
    page.reload()
    expect(page.locator("select")).to_have_value("name")


@test
def 뒤로가기(page, site):
    add(page, site, "탈리스커 10년")
    page.goto(site.url + "#/")
    heading(page, "My 위스키")
    page.click(".shelf a")
    heading(page, "탈리스커 10년")
    page.click(".records a")
    expect(page.get_by_role("button", name="수정")).to_be_visible()
    page.click("text=수정")
    heading(page, "기록 수정")
    page.go_back()
    expect(page.get_by_role("button", name="수정")).to_be_visible()
    page.go_back()
    expect(page.get_by_text("모든 기록")).to_be_visible()
    page.go_forward()
    expect(page.get_by_role("button", name="수정")).to_be_visible()
    page.click(".topbar button")
    expect(page.get_by_text("모든 기록")).to_be_visible()
    page.click(".topbar button")
    heading(page, "My 위스키")
    for tab in ("위스키 사전", "취향", "더보기"):
        page.click(f'.tabbar [aria-label="{tab}"]')
        heading(page, tab)
    page.go_back()
    heading(page, "취향")
    page.goto(site.url + "#/whisky/none")
    expect(page.get_by_text("찾는 위스키가 없어요")).to_be_visible()
    page.goto(site.url + "#/%E0%A4%A")
    expect(page.get_by_text("없는 화면이에요")).to_be_visible()


@test
def 목록_스크롤_위치를_되살린다(page, site):
    for i in range(10):
        add(page, site, f"위스키 {i}")
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__item")).to_have_count(10)
    page.evaluate("scrollTo(0, 400)")
    page.locator(".shelf a").nth(5).click()
    expect(page.get_by_text("모든 기록")).to_be_visible()
    assert page.evaluate("scrollY") == 0
    page.go_back()
    expect(page.locator(".shelf__item")).to_have_count(10)
    until(page, "scrollY === 400")


@test
def 쓰던_내용을_보존한다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "쓰다 만 위스키", pref=4, line="반쯤", place="바")
    page.wait_for_timeout(100)
    page.reload()
    expect(page.get_by_text("쓰던 내용을 불러왔어요")).to_be_visible()
    expect(page.locator("#name")).to_have_value("쓰다 만 위스키")
    expect(page.locator('button[aria-label="선호도 4"]')).to_have_attribute("aria-pressed", "true")
    shot(page, "05-draft", full=False)
    page.click('button[aria-label="닫기"]')
    heading(page, "My 위스키")
    expect(page.locator(".shelf__item")).to_have_count(0)  # 초안은 기록으로 세지 않는다
    page.click(".tabbar__record")
    expect(page.locator("#one-liner")).to_have_value("반쯤")
    page.click("text=지우고 새로 쓰기")
    expect(page.locator("#name")).to_have_value("")
    page.click("text=되돌리기")
    expect(page.locator("#name")).to_have_value("쓰다 만 위스키")
    save(page)
    heading(page, "쓰다 만 위스키")
    page.goto(site.url + "#/record")
    expect(page.locator("#name")).to_have_value("")  # 저장하면 초안은 사라진다
    assert len(rows(page, "tastings")) == 1


@test
def 저장_실패를_알리고_입력을_지킨다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "실패할 위스키", line="그대로")
    page.evaluate("""() => {
      window.realPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (row) {
        if (row.draft === false) throw new DOMException('full', 'QuotaExceededError');
        return window.realPut.call(this, row);
      };
    }""")
    save(page)
    expect(page.get_by_role("alert")).to_contain_text("저장 공간이 부족해")
    expect(page.locator("#one-liner")).to_have_value("그대로")
    shot(page, "06-save-error", full=False)
    assert rows(page, "whiskies") == []  # 반만 저장되지 않는다
    page.evaluate("() => { IDBObjectStore.prototype.put = window.realPut; }")
    page.evaluate("""() => { const b = document.querySelector('button[form=record]');
      b.click(); b.click(); document.getElementById('record').requestSubmit(); }""")
    heading(page, "실패할 위스키")
    assert len(rows(page, "tastings")) == 1  # 연달아 눌러도 한 번


@test
def 잘못된_값을_막고_엔터로_저장하지_않는다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "검사용", wall="2099-01-01T00:00")
    page.locator("#one-liner").press("Enter")
    heading(page, "기록하기")
    page.click(".info summary")
    page.fill("#abv", "400")
    page.click(".info summary")
    save(page)
    expect(page.locator("#abv-error")).to_be_visible()
    expect(page.locator("#wall-error")).to_have_text("아직 오지 않은 시각이에요.")
    page.fill("#abv", "46,3")
    page.click('.time >> text="지금"')  # 빈 시각은 없다. 기본인 지금으로 돌아간다
    save(page)
    expect(page.locator(".facts")).to_contain_text("46.3%")


@test
def HTML이_섞인_입력은_글자로만_보인다(page, site):
    add(page, site, XSS, line=XSS, place=XSS)
    expect(page.locator(".records li")).to_contain_text(XSS)
    page.click(".records a")
    expect(page.locator(".facts")).to_contain_text(XSS)
    page.goto(site.url + "#/")
    assert names(page) == [XSS]
    page.goto(site.url + "#/record")
    page.click("#name")
    expect(page.locator(".combo__option")).to_contain_text("<b>")
    assert page.evaluate("window.hacked") is None
    assert page.locator("#app b, #app img").count() == 0


@test
def 서버가_꺼져도_열리고_저장된다(page, site):
    page.goto(site.url)
    page.evaluate("navigator.serviceWorker.ready")
    until(page, "navigator.serviceWorker.controller")
    add(page, site, "온라인 위스키")
    site.stop()
    try:
        page.goto("about:blank")
        page.goto(site.url)
        expect(page.locator(".shelf__item")).to_have_count(1)
        expect(page.locator(".tabbar")).to_have_css("background-color", "rgb(30, 52, 44)")
        add(page, site, "오프라인 위스키")
        page.reload()
        heading(page, "오프라인 위스키")
        shot(page, "10-offline", full=False)
    finally:
        site.start()


@test
def 새_버전을_배포하면_알리고_바꾼다(page, site):
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    more = site.app / "js/screens/more.js"
    more.write_text(more.read_text().replace("기록은 이 기기에만", "두 번째 버전"))
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    page.goto(site.url + "#/record")
    fill(page, "업데이트 중에 쓰던 것")
    page.wait_for_timeout(100)
    page.reload()
    expect(page.get_by_text("새 버전이 있어요")).to_be_visible()
    shot(page, "11-update", full=False)
    page.evaluate("window.oldPage = true")
    with page.expect_event("load"):  # 새로 고침이 끝나기 전에 주소를 옮기면 새로 고침이 취소된다
        page.click("text=새로 고침")
    assert page.evaluate("window.oldPage") is None
    expect(page.get_by_text("새 버전이 있어요")).to_have_count(0)
    expect(page.locator("#name")).to_have_value("업데이트 중에 쓰던 것")
    page.goto(site.url + "#/more")
    expect(page.get_by_text("두 번째 버전")).to_be_visible()
    assert len(page.evaluate("caches.keys().then(k => k.filter(x => x.includes('app')))")) == 1


@test
def 병_이미지는_목록에_있을_때만_불러온다(page, site):
    add(page, site, "내 병")
    assert not [p for p in site.server.requested if p.endswith(".webp")]
    [w] = rows(page, "whiskies")
    until(page, "navigator.serviceWorker.controller")  # 옛 버전이 다 설치된 뒤에 새 버전을 올린다
    from PIL import Image, ImageDraw
    image = Image.new("RGBA", (300, 900))
    draw = ImageDraw.Draw(image)
    draw.rectangle((110, 0, 190, 300), fill="#120d0a")
    draw.rounded_rectangle((20, 260, 280, 899), 40, fill="#1c120c")
    draw.rectangle((40, 480, 260, 760), fill="#c9b27a")
    image.save(site.app / f"bottles/{w['id']}.webp")
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    page.reload()
    page.click("text=새로 고침")
    img = page.locator(".hero .bottle img")
    expect(img).to_be_visible()
    until(page, "document.querySelector('.hero img')?.naturalWidth === 300")
    shot(page, "12-bottle-photo", full=False)
    page.goto(site.url + "#/")
    expect(page.locator(".shelf .bottle img")).to_be_visible()
    shot(page, "13-bottle-photo-shelf", full=False)


@test
def 좁은_화면과_넓은_화면에서_넘치지_않는다(page, site):
    long = "아주긴이름의위스키" * 6
    add(page, site, "글렌피딕 12년", pref=8, line="배 향이 처음보다 또렷하다", wall="2026-12-19T21:12", place="학교 앞 바")
    add(page, site, "글렌피딕 12년", pref=7, line="사과가 먼저, 배는 나중에", wall="2026-11-03T22:30", place="집")
    page.goto(site.url + "#/record")
    fill(page, "발베니 12년 더블우드", pref=9, line="꿀 바른 토스트", wall="2026-12-05T22:00", place="집")
    page.click(".info summary")
    page.select_option("#type", "싱글 몰트")
    page.fill("#region", "스코틀랜드 스페이사이드")
    page.fill("#abv", "40")
    shot(page, "04-record-filled")
    save(page)
    heading(page, "발베니 12년 더블우드")
    add(page, site, "버팔로 트레이스", wall="2025-10-17T20:00")
    add(page, site, long, pref=10, line=long, wall="2026-10-01T20:00", place=long)
    whisky = {w["name"]: w["id"] for w in rows(page, "whiskies")}
    first = next(t for t in rows(page, "tastings") if t["whiskyId"] == whisky["글렌피딕 12년"])
    screens = {
        "02-home": "#/", "03-record": "#/record", "07-whisky": f"#/whisky/{whisky['글렌피딕 12년']}",
        "07-whisky-long": f"#/whisky/{whisky[long]}", "08-tasting": f"#/tasting/{first['id']}",
        "08-edit": f"#/tasting/{first['id']}/edit", "14-dict": "#/dict", "15-more": "#/more",
    }
    small = """() => [...document.querySelectorAll('#app a, #app button, #app input, #app select, #app summary')]
      .filter(e => e.checkVisibility() && !e.matches('.shelf__text a, .search input, .sr-only'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(e => e.outerHTML.slice(0, 120))"""
    tiny = """() => [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility()
      && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
      && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.outerHTML.slice(0, 120))"""
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        for name, url in screens.items():
            page.goto(site.url + url)
            page.reload()
            page.wait_for_selector("#app h1")
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, name)
            assert page.evaluate(small) == [], (width, name, page.evaluate(small))
            assert page.evaluate(tiny) == [], (width, name, page.evaluate(tiny))
            bar = page.locator(".tabbar, .actionbar").bounding_box()
            assert abs(bar["y"] + bar["height"] - 844) < 1, (width, name, bar)  # 화면 아래 고정
            shot(page, f"{name}-{width}")


@test
def 하단은_아이콘만_보이고_이름표가_있다(page, site):
    page.goto(site.url + "#/")
    links = page.locator(".tabbar a")
    assert page.locator(".tabbar").inner_text().strip() == ""
    assert links.evaluate_all("els => els.map(e => e.getAttribute('aria-label'))") == ["My 위스키", "위스키 사전", "기록", "취향", "더보기"]
    expect(links.nth(0)).to_have_css("background-color", "rgb(43, 70, 59)")  # 지금 화면
    expect(page).to_have_title("My 위스키 · 나만의 위스키")
    page.click('.tabbar [aria-label="위스키 사전"]')
    heading(page, "위스키 사전")
    expect(links.nth(1)).to_have_attribute("aria-current", "page")


@test
def 키보드와_이름표(page, site):
    page.goto(site.url + "#/record")
    heading(page, "기록하기")
    unnamed = page.evaluate("""() => [...document.querySelectorAll('#app input, #app select')]
      .filter(e => !e.labels.length && !e.getAttribute('aria-label')).length""")
    assert unnamed == 0
    for _ in range(3):  # 닫기, 가이드 켜기, 이름
        page.keyboard.press("Tab")
    assert page.evaluate("document.activeElement.id") == "name"
    assert page.evaluate("getComputedStyle(document.activeElement).outlineStyle") == "solid"
    page.emulate_media(reduced_motion="reduce")
    assert page.evaluate("getComputedStyle(document.querySelector('.info svg')).transitionDuration") == "0s"


@test
def 하위_경로_밖을_요청하지_않는다(page, site):
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    outside = [p for p in site.server.requested if not p.startswith("/mywhiskey/")]
    assert outside == [], outside
    manifest = page.evaluate("fetch('manifest.webmanifest').then(r => r.json())")
    for item in manifest["icons"]:
        assert page.evaluate("src => fetch(src).then(r => r.ok)", item["src"])


def main(tests=TESTS):
    check = subprocess.run([sys.executable, ROOT / "tools/update_sw.py", "--check"], capture_output=True, text=True)
    failed = [] if check.returncode == 0 else ["sw.js 최신 여부: " + check.stderr.strip()]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in tests:
            site = Site(real=getattr(fn, "real", False))
            context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                          locale="ko-KR", timezone_id="Asia/Seoul", has_touch=True)
            page = context.new_page()
            page.set_default_timeout(6000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text)
                    if m.type == "error" and not re.search(r"Failed to load resource|fonts\.googleapis", m.text) else None)
            try:
                fn(page, site)
                assert not errors, errors
                print("통과", fn.__name__)
            except Exception:
                failed.append(fn.__name__)
                print("실패", fn.__name__)
                traceback.print_exc()
            finally:
                context.close()
                site.close()
        browser.close()
    print(f"\n{len(tests)}개 중 실패 {len(failed)}개", *failed, sep="\n  ")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
