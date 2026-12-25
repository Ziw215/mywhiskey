#!/usr/bin/env python3
"""사전 개편 확인: 분류와 진행도, 목록, 위스키 정보, 자동 연결, 축하, 위시리스트. 실행 방법은 test_stage1.py와 같다."""
import io
import json
import os
import re
import subprocess
import sys
import tarfile

from playwright.sync_api import expect

from test_stage1 import ROOT, add, fill, heading, main, rows, save, shot, until

TESTS = []
ITEMS = json.loads((ROOT / "data/whiskies.json").read_text())["whiskies"]


def test(fn):
    TESTS.append(fn)
    return fn


def total(**where):
    return sum(all(i[k] == v for k, v in where.items()) for i in ITEMS)


def deploy(site, whiskies=None, details=None):
    """사이트 사본의 사전 데이터를 바꾼다.

    이어서 update()로 새 버전 알림을 기다릴 테스트는 먼저 옛 버전의 설치가 끝나기를(controller) 기다려야 한다.
    처음 연 창이 sw.js를 받기 전에 바꾸면 처음부터 새 버전이 설치되어 알릴 것이 없다."""
    if whiskies is not None:
        (site.app / "data/whiskies.json").write_text(json.dumps({"version": 9, "whiskies": whiskies}, ensure_ascii=False))
    if details is not None:
        (site.app / "data/details.json").write_text(json.dumps({"version": 1, "items": details}, ensure_ascii=False))
    files = [site.app / f for f in ("sw.js", "data/whiskies.json", "data/details.json")]
    before = files[0].stat().st_mtime
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    # 테스트 서버는 바뀐 시각을 초 단위로만 견준다. 1초 안에 두 번 배포하면 "그대로"라고 답하므로 시각을 벌린다.
    for path in files:
        os.utime(path, (before + 2, before + 2))


def update(page):
    """새 버전 알림을 눌러 바꾼다."""
    page.reload()
    with page.expect_event("load"):
        page.click("text=새로 고침")


def seed(page, site, entries):
    """화면을 거치지 않고 기록을 넣는다. entries: [(사전 id, 선호도, 'YYYY-MM-DD')]"""
    by_id = {i["id"]: i for i in json.loads((site.app / "data/whiskies.json").read_text())["whiskies"]}
    page.goto(site.url)
    page.wait_for_selector("#app h1")
    data = []
    for n, (key, pref, day) in enumerate(entries):
        i, at = by_id[key], f"{day}T12:{n:02d}:00.000Z"
        data.append(({"id": key, "name": i["name"], "aliases": [], "type": i["type"], "region": i["region"], "abv": i["abv"],
                      "age": i["age"], "dictId": key, "source": "dict", "createdAt": at},
                     {"id": f"t-{key}", "whiskyId": key, "tags": [], "review": "", "color": None, "photoIds": [], "place": None,
                      "drankAt": {"at": at, "offsetMinutes": 540, "timeZone": "Asia/Seoul"}, "preference": pref,
                      "oneLiner": "", "draft": False, "createdAt": at, "updatedAt": at}))
    page.evaluate("""(data) => new Promise((resolve) => {
      const open = indexedDB.open('whisky-note');
      open.onsuccess = () => {
        const tx = open.result.transaction(['whiskies', 'tastings'], 'readwrite');
        for (const [w, t] of data) { tx.objectStore('whiskies').put(w); tx.objectStore('tastings').put(t); }
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
    })""", data)
    page.reload()


def label(page, text):
    """'이름, n종 중 m종 마심' 이름표를 가진 링크나 버튼"""
    return page.locator(f'[aria-label^="{text}, "]').first


def expect_count(page, name, done, all_, extra=""):
    expect(label(page, name)).to_have_attribute("aria-label", f"{name}, {all_}종 중 {done}종 마심{extra}")


SAMPLE = [("glenfiddich-12", 8, "2026-12-19"), ("balvenie-12-doublewood", 9, "2026-12-05"), ("ardbeg-10", 5, "2026-11-21"),
          ("buffalo-trace", 7, "2026-10-17"), ("lagavulin-16", 8, "2026-10-01"), ("johnnie-walker-black", None, "2026-09-20"),
          ("jameson", 6, "2026-09-10"), ("jack-daniels-old-no-7", 6, "2026-09-01"), ("kavalan-classic", 8, "2026-08-20")]

DETAILS = {
    "laphroaig-10": {"nose": "진한 피트 연기, 소독약", "palate": "짭짤함 뒤에 단맛", "finish": "길고 스모키하다",
                     "history": "아일라섬 남쪽 해안의 증류소에서 만든다.",
                     "price": {"min": 50000, "max": 100000, "volumeMl": 700, "checkedAt": "2026-12"}},
    "ardbeg-10": {"nose": None, "palate": None, "finish": None, "history": "견본 역사 <b>굵게</b>",
                  "price": {"min": 69000, "max": 69000, "volumeMl": 700, "checkedAt": "2026-11", "basis": "데일리샷 최저가"}},
    "bowmore-12": {"nose": None, "palate": "견본 맛", "finish": None, "history": None,
                   "price": {"min": 85000, "max": 230000, "volumeMl": 750, "checkedAt": "2026-09"}},
}


@test
def 빈_사전과_진행도_숫자(page, site):
    page.goto(site.url + "#/dict")
    expect(page.locator(".dict-home__title .count")).to_have_text(f"0/{len(ITEMS)}")
    expect(page.locator(".bottle-shelf")).to_have_count(0)
    assert page.locator(".glass__liquid").count() == 0
    types = {i["type"] for i in ITEMS}
    expect(page.locator(".type-card")).to_have_count(len(types))
    for t in types:
        expect_count(page, t, 0, total(type=t))
    shot(page, "D1-empty")
    seed(page, site, SAMPLE)
    page.goto(site.url + "#/dict")
    expect(page.locator(".dict-home__title .count")).to_have_text(f"9/{len(ITEMS)}")
    expect(page.locator(".bottle-shelf__row > :is(svg, img)")).to_have_count(9)
    expect(page.locator(".bottle-shelf__more")).to_have_count(0)
    expect_count(page, "싱글 몰트", 5, total(type="싱글 몰트"))
    expect_count(page, "테네시", 1, 1, ", 다 모음")
    expect(label(page, "테네시").locator(".glass__lid")).to_have_count(1)
    # 잔 높이: y = 51 - 39 × 비율, 비율은 0.14~0.86
    y = lambda name: float(label(page, name).locator(".glass__liquid").get_attribute("y"))
    assert abs(y("싱글 몰트") - (51 - 39 * 5 / total(type="싱글 몰트"))) < 0.01
    assert abs(y("버번") - (51 - 39 * 0.14)) < 0.01 and y("테네시") == 12
    expect(label(page, "블렌디드 몰트").locator(".glass__liquid")).to_have_count(0)
    shot(page, "D1-type")
    seed(page, site, [("makers-mark", 7, "2026-12-20")])
    page.goto(site.url + "#/dict")
    expect(page.locator(".bottle-shelf__row > :is(svg, img)")).to_have_count(9)
    expect(page.locator(".bottle-shelf__more")).to_have_text("+1")


@test
def 지역별_위계(page, site):
    seed(page, site, SAMPLE)
    page.goto(site.url + "#/dict/region")
    scotch = sum(i["region"].startswith("스코틀랜드") for i in ITEMS)
    expect_count(page, "스코틀랜드", 5, scotch)
    expect_count(page, "여러 지역 블렌딩", 1, total(region="스코틀랜드"))
    expect_count(page, "세부 지역 미확인", 0, total(region="일본"))
    irish = page.locator(".country", has=page.locator('[aria-label^="아일랜드섬"]'))
    expect(irish.locator(".area")).to_have_count(2)
    expect_count(page, "북아일랜드", 0, total(region="북아일랜드"))
    expect_count(page, "대만", 1, 1, ", 다 모음")
    taiwan = page.locator(".country", has=page.locator('[aria-label^="대만"]'))
    expect(taiwan.locator(".area")).to_have_count(0)
    shot(page, "D2-region")
    label(page, "아일라").click()
    heading(page, "아일라")
    expect(page.locator(".dict-row")).to_have_count(total(region="스코틀랜드 아일라"))
    expect(page.locator(".dict-row__info").first).to_have_text(re.compile("^싱글 몰트, 아일라"))
    page.click(".topbar button")
    expect(page.locator('.segments [aria-current="page"]')).to_have_text("지역별")
    page.go_forward()
    page.reload()  # 주소로 바로 열어도 된다
    heading(page, "아일라")


@test
def 이름별_초성(page, site):
    seed(page, site, SAMPLE)
    page.goto(site.url + "#/dict/name")
    expect(page.locator(".name-head[aria-expanded=true]")).to_have_count(1)
    expect(page.locator(".initials button")).to_have_count(14)
    expect(page.locator(".initials button", has_text="ㅊ")).to_be_disabled()
    shot(page, "D3-name")
    page.locator(".initials button", has_text="ㅎ").click()
    head = page.locator("#initial-ㅎ")
    expect(head).to_have_attribute("aria-expanded", "true")
    expect(head).to_be_focused()
    expect(head).to_be_in_viewport()
    expect(page.locator(".dict-row")).to_have_count(sum(i["name"][0] in "하히" for i in ITEMS))
    page.locator(".dict-row").first.click()
    expect(page.get_by_role("button", name="후기 남기기")).to_be_visible()
    page.go_back()
    expect(page.locator("#initial-ㅎ")).to_have_attribute("aria-expanded", "true")  # 펼친 초성도 되살아난다
    page.locator("#initial-ㅎ").click()
    expect(page.locator(".dict-row")).to_have_count(0)


@test
def 목록은_색으로만_마심을_알린다(page, site):
    seed(page, site, SAMPLE)
    page.goto(site.url + "#/dict")
    label(page, "싱글 몰트").click()
    heading(page, "싱글 몰트")
    n = total(type="싱글 몰트")
    names = page.locator(".dict-row__text").evaluate_all("e => e.map(x => x.firstChild.data)")
    assert names == sorted(names) and len(names) == n
    tasted, plain = page.locator('[aria-label="글렌피딕 12년, 마심, 선호도 8"]'), page.locator('[aria-label="글렌피딕 15년, 안 마심"]')
    expect(tasted.locator(".spot")).to_have_css("background-color", "rgb(222, 154, 120)")
    expect(plain.locator(".spot")).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    expect(plain.locator(".spot")).to_have_css("width", "48px")
    expect(plain.locator(".spot")).to_have_css("height", "66px")
    text = page.locator(".dict-rows").inner_text()
    assert "마심" not in text and "번" not in text, text
    assert page.evaluate("[...document.querySelectorAll('.dict-row, .dict-row *')].every(e => getComputedStyle(e).opacity === '1')")
    shot(page, "D4-list")
    page.click('.filters >> text="마심 5"')
    expect(page.locator(".dict-row")).to_have_count(5)
    selected = page.locator('.filters [aria-pressed="true"]')
    expect(selected).to_have_css("border-color", "rgb(232, 236, 223)")
    expect(selected).to_have_css("background-color", "rgb(43, 70, 59)")
    page.locator(".dict-row").nth(2).click()
    page.go_back()
    expect(page.locator(".dict-row")).to_have_count(5)  # 거르기가 남는다
    page.click(f'.filters >> text="안 마심 {n - 5}"')
    expect(page.locator(".dict-row")).to_have_count(n - 5)
    page.evaluate("scrollTo(0, 500)")
    page.locator(".dict-row").nth(8).click()
    expect(page.locator(".info-page")).to_be_visible()
    page.go_back()
    until(page, "scrollY === 500")


@test
def 사전에서_누르면_정보가_먼저다(page, site):
    deploy(site, details=DETAILS)
    page.goto(site.url + "#/dict")
    page.fill('input[type="search"]', "ㄹㅍㄹㅇ")
    page.click(".dict-row")
    heading(page, "라프로익 10년")
    expect(page.locator(".tastes dt")).to_have_text(["향", "맛", "피니시"])
    expect(page.locator(".price__range")).to_have_text("5만~10만원 2026년 12월 조사")
    expect(page.locator(".price__bar.hit")).to_have_count(1)
    expect(page.locator(".spot--large")).to_have_css("height", "236px")
    expect(page.locator(".info-page")).not_to_contain_text("태그 강도")
    shot(page, "D5-info")
    page.click("text=후기 남기기")
    expect(page.locator("#name")).to_have_value("라프로익 10년")
    fill(page, pref=6, line="연기가 세다", wall="2026-12-19T21:12")
    save(page)
    # 저장하면 정보 화면으로 돌아온다
    expect(page.locator(".summary__sub")).to_have_text("1번 마심, 최근 12월 19일")
    expect(page.locator(".summary__quote")).to_have_text("“연기가 세다”")
    expect(page.get_by_role("button", name="다시 기록하기")).to_be_visible()
    expect(page.locator(".spot--tasted")).to_have_count(1)
    shot(page, "D5b-tasted")
    page.click("text=지난 기록 모두 보기")
    expect(page.locator(".records li")).to_have_count(1)
    page.click("text=사전 보기")
    expect(page.locator(".info-page")).to_be_visible()
    page.go_back()
    expect(page.locator(".dict-home")).to_be_visible()  # 정보 ↔ 상세를 오가도 쌓이지 않는다
    expect(page.locator('input[type="search"]')).to_have_value("ㄹㅍㄹㅇ")
    expect(page.locator(".dict-row .spot--tasted")).to_have_count(1)


@test
def 정보가_비었거나_일부만_있을_때(page, site):
    # 아직 조사하지 못한 술. 사전이 채워져도 깨지지 않게 실제 자료에서 고른다
    known = json.loads((site.app / "data/details.json").read_text())["items"]
    empty = next(i["id"] for i in ITEMS if i["id"] not in known)
    page.goto(site.url + "#/dict/w/" + empty)
    expect(page.get_by_text("아직 정리하지 못했어요.")).to_have_count(2)
    expect(page.get_by_text("확인한 가격이 없어요.")).to_be_visible()
    shot(page, "D5c-empty")
    items = [{**i, "abv": None} if i["id"] == "ardbeg-10" else i for i in ITEMS]
    until(page, "navigator.serviceWorker.controller")
    deploy(site, whiskies=items, details=DETAILS)
    update(page)
    page.goto(site.url + "#/dict/w/bowmore-12")  # 견본 자료에는 맛만 있다
    # 있는 줄만, 구간을 걸치면 모두
    expect(page.locator(".tastes dt")).to_have_text(["맛"])
    expect(page.get_by_text("아직 정리하지 못했어요.")).to_have_count(1)
    expect(page.locator(".price__range")).to_have_text("8.5만~23만원 2026년 9월 조사")
    expect(page.locator(".price__bar.hit")).to_have_count(3)
    expect(page.locator(".price__head")).to_contain_text("750ml")
    page.goto(site.url + "#/dict/w/ardbeg-10")
    heading(page, "아드벡 10년")
    expect(page.locator(".facts")).to_contain_text("미확인")
    expect(page.locator(".price__range")).to_have_text("69,000원부터 데일리샷 최저가, 2026년 11월 조사")
    expect(page.locator(".price__bar.hit")).to_have_count(1)
    expect(page.get_by_text("견본 역사 <b>굵게</b>")).to_be_visible()
    expect(page.get_by_text("아직 정리하지 못했어요.")).to_have_count(1)
    shot(page, "D5-price-basis")
    page.goto(site.url + "#/dict/w/none")
    expect(page.get_by_text("찾는 위스키가 없어요")).to_be_visible()


@test
def 진행도는_서로_다른_종류만_세고_지우면_줄어든다(page, site):
    add(page, site, "라프로익 10년")
    add(page, site, "라프로익 10년")
    page.goto(site.url + "#/record")
    fill(page, "보모어 12년")  # 쓰다 만 것은 세지 않는다
    page.goto(site.url + "#/dict")
    expect(page.locator(".dict-home__title .count")).to_have_text(f"1/{len(ITEMS)}")
    for left in (1, 0):
        page.goto(site.url + "#/whisky/laphroaig-10")
        page.locator(".records a").first.click()
        page.click('.actionbar >> text="삭제"')
        expect(page.locator(".records")).to_be_visible()
        expect(page.locator(".records li")).to_have_count(left)
        page.goto(site.url + "#/dict")
        expect(page.locator(".dict-home__title .count")).to_have_text(f"{left}/{len(ITEMS)}")


@test
def 직접_친_이름을_잇고_애매하면_잇지_않는다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "laphroaig 10yo")
    expect(page.locator(".info__value")).to_contain_text("싱글 몰트, 스코틀랜드 아일라")
    save(page)
    heading(page, "laphroaig 10yo")  # 적은 이름은 그대로
    for name in ("라프로익", "라프로익 15년", "발베니"):
        add(page, site, name)
    linked = {w["name"]: w["dictId"] for w in rows(page, "whiskies")}
    assert linked == {"laphroaig 10yo": "laphroaig-10", "라프로익": None, "라프로익 15년": None, "발베니": None}, linked
    # 두 항목이 같은 별칭을 쓰면 어느 쪽에도 잇지 않는다
    items = [{**i, "aliases": [*i["aliases"], "겹치는 이름"]} if i["id"] in ("bowmore-12", "ardbeg-10") else i for i in ITEMS]
    until(page, "navigator.serviceWorker.controller")
    deploy(site, whiskies=items)
    update(page)
    add(page, site, "겹치는 이름")
    assert next(w for w in rows(page, "whiskies") if w["name"] == "겹치는 이름")["dictId"] is None


def upgrade(page, site, commit):
    """옛 버전에서 남긴 기록이 그대로인지, 이름이 같은 것만 조용히 이어지는지 본다."""
    new = {p.relative_to(site.app): p.read_bytes() for p in site.app.rglob("*") if p.is_file()}
    old = subprocess.run(["git", "-C", ROOT, "archive", commit], capture_output=True, check=True).stdout
    for p in new:
        (site.app / p).unlink()
    tarfile.open(fileobj=io.BytesIO(old)).extractall(site.app, filter="data")
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    page.goto(site.url + "#/record")
    fill(page, "카발란 클래식", pref=8, line="망고", place="집", wall="2026-12-01T21:00")
    page.click(".info summary")
    page.fill("#abv", "41.5")
    page.fill("#region", "내가 적은 지역")
    save(page)
    heading(page, "카발란 클래식")
    add(page, site, "글렌피딕12년", pref=9)
    add(page, site, "글렌피딕12년")
    add(page, site, "글렌피딕 21년")
    page.goto(site.url + "#/record")
    fill(page, "쓰다 만 것")
    page.wait_for_timeout(100)
    tastings, whiskies = rows(page, "tastings"), rows(page, "whiskies")
    assert len(whiskies) == 3 and all(w.get("dictId") is None for w in whiskies)
    for p, data in new.items():
        (site.app / p).parent.mkdir(parents=True, exist_ok=True)
        (site.app / p).write_bytes(data)
    update(page)
    expect(page.locator("#name")).to_have_value("쓰다 만 것")
    links = {"카발란 클래식": "kavalan-classic", "글렌피딕12년": "glenfiddich-12", "글렌피딕 21년": None}
    assert rows(page, "tastings") == tastings
    assert rows(page, "whiskies") == [{**w, "dictId": links[w["name"]]} for w in whiskies]
    page.wait_for_timeout(300)
    assert page.locator("dialog, .first").count() == 0  # 업그레이드로 이어진 것은 축하하지 않는다
    page.goto(site.url + "#/dict/region")
    expect_count(page, "대만", 1, 1, ", 다 모음")
    expect(page.locator(".dict-home__title .count")).to_have_text(f"2/{len(ITEMS)}")
    page.reload()
    assert rows(page, "tastings") == tastings


@test
def 일단계에서_올라온다(page, site):
    upgrade(page, site, "9141410")


@test
def 개편_직전_버전에서_올라온다(page, site):
    upgrade(page, site, "df831f3")


@test
def 처음과_다_모음을_한_번만_축하한다(page, site):
    page.goto(site.url)
    page.click("text=첫 기록 남기기")
    fill(page, "탈리스커 10년")
    save(page)
    expect(page.locator(".first__title")).to_have_text("싱글 몰트의 첫 위스키")
    expect(page.locator(".toast")).to_have_count(1)
    page.goto(site.url + "#/record")
    fill(page, "라프로익 10년")
    save(page)
    expect(page.locator(".first__title")).to_have_text("아일라의 첫 위스키")
    expect(page.locator(".first .count")).to_have_text(f"1/{total(region='스코틀랜드 아일라')}")
    expect(page.locator(".first .glass__liquid")).to_have_css("animation-duration", "0.6s")
    expect(page.locator(".first .glass__liquid")).to_have_css("animation-iteration-count", "1")
    page.wait_for_timeout(700)
    shot(page, "D6-first", full=False)
    page.click('.first [aria-label="알림 닫기"]')
    expect(page.locator(".first")).to_have_count(0)
    page.goto(site.url + "#/record")
    fill(page, "라프로익 10년")
    save(page)
    expect(page.locator(".toast")).to_have_text("기록을 저장했어요")  # 두 번째는 평소대로
    for name in ("보모어 12년", "아드벡 10년"):
        add(page, site, name)
        assert page.locator("dialog").count() == 0
    page.goto(site.url + "#/")
    page.click(".tabbar__record")
    fill(page, "라가불린 16년")
    save(page)
    dialog = page.get_by_role("dialog", name="아일라를 다 모았어요")
    expect(dialog).to_be_visible()
    expect(page.locator(".first")).to_have_count(0)
    page.wait_for_timeout(700)
    shot(page, "D6b-complete", full=False)
    page.go_back()  # 뒤로가기는 카드만 닫는다
    expect(dialog).to_have_count(0)
    heading(page, "라가불린 16년")
    # 처음이면서 다 모은 것(대만 1/1)은 다 모음 하나만
    page.emulate_media(reduced_motion="reduce")
    page.goto(site.url + "#/record")
    fill(page, "카발란 클래식")
    save(page)
    dialog = page.get_by_role("dialog", name="대만을 다 모았어요")
    expect(dialog).to_be_visible()
    expect(dialog.locator(".glass__liquid")).to_have_css("animation-name", "none")
    page.click("text=대만 목록 보기")
    heading(page, "대만")
    page.go_back()
    heading(page, "카발란 클래식")


@test
def 다_모은_기록은_사전이_늘어도_남는다(page, site):
    seed(page, site, [("kavalan-classic", 8, "2026-08-20")])
    page.goto(site.url + "#/dict/region")
    expect_count(page, "대만", 1, 1, ", 다 모음")
    until(page, "navigator.serviceWorker.controller")
    page.wait_for_timeout(200)
    extra = {**ITEMS[0], "id": "kavalan-solist", "name": "카발란 솔리스트", "nameEn": "Kavalan Solist", "aliases": [], "region": "대만", "age": None}
    deploy(site, whiskies=[*ITEMS, extra])
    update(page)
    expect_count(page, "대만", 1, 2, ", 1종일 때 완성")
    label(page, "대만").click()
    expect(page.locator(".badge--past")).to_have_text("8월 20일, 1종일 때 완성")
    shot(page, "past-complete", full=False)
    page.goto(site.url + "#/whisky/kavalan-classic")
    page.click(".records a")
    page.click('.actionbar >> text="삭제"')
    expect(page.get_by_text("남은 기록이 없어요.")).to_be_visible()
    page.goto(site.url + "#/dict/region")
    expect_count(page, "대만", 0, 2)


@test
def 위시리스트(page, site):
    page.goto(site.url + "#/more")
    expect(page.locator(".more__link").first).to_contain_text("0종")
    page.click("text=위시리스트")
    expect(page.get_by_text("아직 담은 위스키가 없어요")).to_be_visible()
    for key in ("bowmore-12", "ardbeg-10"):
        page.goto(site.url + f"#/dict/w/{key}")
        page.click(".wish")
        expect(page.locator(".wish")).to_have_attribute("aria-pressed", "true")
    shot(page, "wish-on", full=False)
    page.click("text=후기 남기기")
    save(page)
    expect(page.locator(".summary")).to_be_visible()
    page.reload()
    expect(page.locator(".wish")).to_have_attribute("aria-pressed", "true")  # 마셔도 남는다
    page.goto(site.url + "#/more")
    expect(page.locator(".more__link").first).to_contain_text("2종")
    shot(page, "more", full=False)
    page.click("text=위시리스트")
    expect(page.locator(".dict-row")).to_have_count(2)
    shot(page, "wish-list", full=False)
    page.locator(".dict-row").first.click()
    heading(page, "아드벡 10년")
    page.click(".wish")
    expect(page.locator(".wish")).to_have_attribute("aria-pressed", "false")
    page.click(".topbar button")
    expect(page.locator(".dict-row")).to_have_count(1)


@test
def 지금_탭을_다시_눌러도_뒤로가기가_맞다(page, site):
    page.goto(site.url + "#/")
    page.click('.tabbar [aria-label="위스키 사전"]')
    heading(page, "위스키 사전")
    for _ in range(3):
        page.click('.tabbar [aria-label="위스키 사전"]')
        page.wait_for_timeout(50)
    label(page, "싱글 몰트").click()
    heading(page, "싱글 몰트")
    page.go_back()
    heading(page, "위스키 사전")
    page.go_back()
    heading(page, "My 위스키")


@test
def 탭과_검색(page, site):
    page.goto(site.url + "#/")
    page.click('.tabbar [aria-label="위스키 사전"]')
    page.click('.segments >> text="지역별"')
    expect(page.locator(".country").first).to_be_visible()
    page.click('.segments >> text="이름별"')
    expect(page.locator(".initials")).to_be_visible()
    expect(page.locator('.segments [aria-current="page"]')).to_have_css("background-color", "rgb(43, 70, 59)")
    page.reload()
    expect(page.locator(".initials")).to_be_visible()
    page.go_back()
    heading(page, "My 위스키")  # 탭을 바꾼 것은 쌓이지 않는다
    page.go_forward()
    page.fill('input[type="search"]', "macallan")
    expect(page.locator(".dict-row")).to_have_count(sum("Macallan" in i["nameEn"] for i in ITEMS))
    page.fill('input[type="search"]', "없는 위스키")
    expect(page.locator(".dict__status")).to_contain_text("사전에 없는 위스키")


@test
def 병_사진은_칸에_맞게_들어간다(page, site):
    from PIL import Image, ImageDraw
    for real in (site.app / "bottles").glob("*.webp"):
        real.unlink()  # 실제 사진이 늘어도 견본 두 장만 센다
    for key, size in (("glenfiddich-12", (300, 900)), ("jameson", (700, 900))):
        image = Image.new("RGBA", size)
        draw = ImageDraw.Draw(image)
        draw.rectangle((size[0] * .4, 0, size[0] * .6, 300), fill="#120d0a")
        draw.rounded_rectangle((0, 260, size[0] - 1, 899), 40, fill="#1c120c")
        image.save(site.app / f"bottles/{key}.webp")
    deploy(site)
    seed(page, site, SAMPLE)
    page.goto(site.url + "#/dict")
    until(page, "document.querySelectorAll('.bottle-shelf img').length === 2 && [...document.images].every(i => i.complete)")
    for box in page.locator(".bottle-shelf img").evaluate_all("e => e.map(x => x.getBoundingClientRect()).map(r => [r.width, r.height])"):
        assert box[0] <= 40.5 and box[1] <= 78.5, box
    expect(page.locator(".bottle-shelf img").first).to_have_css("object-fit", "contain")
    shot(page, "photo-shelf", full=False)
    page.goto(site.url + "#/dict/name")
    expect(page.locator(".spot--tasted img")).to_have_count(1)
    shot(page, "photo-list", full=False)
    page.goto(site.url + "#/dict/w/glenfiddich-12")
    expect(page.locator(".spot--large img")).to_be_visible()
    shot(page, "photo-info", full=False)


@test
def 병_사진마다_출처가_있다(page, site):
    images = json.loads((ROOT / "bottles/index.json").read_text())["images"]
    credits = json.loads((ROOT / "data/bottle-credits.json").read_text())["items"]
    assert sorted(credits) == images
    names = {i["id"]: i["name"] for i in ITEMS}
    from PIL import Image
    for key, credit in credits.items():
        assert key in names, key
        assert all(credit[k] for k in ("title", "author", "source", "license", "licenseUrl", "changes")), key
        assert credit["source"].startswith("https://") and credit["licenseUrl"].startswith("https://"), key
        assert not re.search(r"NC|ND", credit["license"]), key  # 수정과 재배포가 되는 것만
        alpha = Image.open(ROOT / f"bottles/{key}.webp").convert("RGBA").getchannel("A")
        assert alpha.height == 750 and alpha.getpixel((0, 0)) == 0, key  # 배경이 투명하고
        assert alpha.crop((0, 748, alpha.width, 750)).getextrema()[1] > 100, key  # 바닥이 맨 아래에 닿는다
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(site.url + "#/more")
        page.click("text=이미지 출처")
        heading(page, "이미지 출처")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        expect(page.locator(".credit h2")).to_have_text([names[key] for key in credits])
        for box in page.locator(".credit__links a").evaluate_all("e => e.map(x => x.getBoundingClientRect()).map(r => [r.width, r.height])"):
            assert min(box) >= 44, box
    first = page.locator(".credit").first.locator("a").first
    expect(first).to_have_attribute("href", next(iter(credits.values()))["source"])
    expect(first).to_have_attribute("rel", "noopener noreferrer")
    shot(page, "credits", full=False)
    page.click(".topbar button")
    heading(page, "더보기")


def sample200():
    regions = {"싱글 몰트": ["스코틀랜드 스페이사이드", "스코틀랜드 아일라", "스코틀랜드 캠벨타운", "일본", "일본 홋카이도", "인도 고아", "대만"],
               "블렌디드": ["스코틀랜드", "일본", "캐나다", "아일랜드"], "버번": ["미국 켄터키", "미국 인디애나"],
               "라이": ["미국 켄터키", "미국"], "싱글 그레인": ["스코틀랜드", "북아일랜드"]}
    types = list(regions)
    heads = "가까나다따라마바빠사싸아자짜차카타파하A"
    out = []
    for n in range(200):
        kind = types[n % len(types)]
        out.append({"id": f"sample-{n}", "name": f"{heads[n % len(heads)]}나다라 견본 위스키 {n}호", "nameEn": f"Sample {n}th", "aliases": [],
                    "type": kind, "region": regions[kind][n // 5 % len(regions[kind])], "age": None, "abv": 40 if n % 3 else None})
    return out


@test
def 이백_종도_폭마다_넘치지_않는다(page, site):
    small = """() => [...document.querySelectorAll('#app a, #app button')].filter(e => e.checkVisibility())
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 40; }).map(e => e.outerHTML.slice(0, 120))"""
    tiny = """() => [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
      && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.outerHTML.slice(0, 120))"""
    items = sample200()
    deploy(site, whiskies=items, details={"sample-0": {**DETAILS["bowmore-12"], "nose": "아주 " * 40}})
    drunk = [i for i in items if i["type"] == "라이" or i["id"] in ("sample-0", "sample-5")]
    seed(page, site, [(i["id"], 10, "2026-05-01") for i in drunk])
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        for name, url in {"type": "#/dict", "name": "#/dict/name", "region": "#/dict/region", "group": "#/dict/g/type%3A%EB%B8%94%EB%A0%8C%EB%94%94%EB%93%9C",
                          "info": "#/dict/w/sample-0", "wish": "#/wish", "more": "#/more"}.items():
            page.goto(site.url + url)
            page.reload()
            page.wait_for_selector("#app h1")
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, name)
            assert page.evaluate(small) == [], (width, name, page.evaluate(small))
            assert page.evaluate(tiny) == [], (width, name, page.evaluate(tiny))
            shot(page, f"w{width}-{name}", full=False)
    page.goto(site.url + "#/dict")
    expect(page.locator(".dict-home__title .count")).to_have_text(f"{len(drunk)}/200")
    expect_count(page, "라이", 40, 40, ", 다 모음")
    page.goto(site.url + "#/dict/name")
    expect(page.locator(".initials button")).to_have_count(15)  # 한글이 아닌 이름은 '기타'
    expect_count(page, "ㄱ", *(lambda g: (sum(i in drunk for i in g), len(g)))([i for i in items if i["name"][0] in "가까"]))
    page.locator("#initial-기타").click()
    expect(page.locator(".dict-row")).to_have_count(sum(i["name"][0] == "A" for i in items))


@test
def 오프라인에서도_정보까지_열린다(page, site):
    deploy(site, details=DETAILS)
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        page.goto("about:blank")
        page.goto(site.url + "#/dict/region")
        label(page, "아일라").click()
        page.click("text=라프로익 10년")
        expect(page.locator(".tastes dt")).to_have_count(3)
        page.click("text=후기 남기기")
        save(page)
        expect(page.locator(".summary")).to_be_visible()
    finally:
        site.start()


if __name__ == "__main__":
    main(TESTS)
