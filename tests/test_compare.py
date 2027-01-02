#!/usr/bin/env python3
"""기록 비교 확인: 한 위스키의 두 기록, 서로 다른 위스키. 실행 방법은 test_stage1.py와 같다."""
import re

from playwright.sync_api import expect

from test_stage1 import XSS, YEAR, add, heading, main, shot, until
from test_stage3 import file, jpeg, new, photo_count, put

TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


def whisky(key, name, dict_id=None):
    at = "2026-01-01T00:00:00.000Z"
    return {"id": key, "name": name, "aliases": [], "type": "싱글 몰트", "region": None, "abv": 43, "age": None, "dictId": dict_id, "source": "user", "createdAt": at}


def drink(key, whisky_id, at, pref=None, tags=None, created=None, **more):
    """at: '2026-12-19T21:12'(한국 시각). tags: {태그 id: 강도 또는 None}"""
    hour = int(at[11:13]) - 9
    assert hour >= 0
    utc = f"{at[:11]}{hour:02d}{at[13:16]}:00.000Z"
    return {"id": key, "whiskyId": whisky_id, "drankAt": {"at": utc, "offsetMinutes": 540, "timeZone": "Asia/Seoul"}, "place": None, "preference": pref,
            "oneLiner": "", "review": "", "color": None, "photoIds": [], "draft": False, "createdAt": created or utc, "updatedAt": utc,
            "tags": [{"tagId": k, "intensity": v} for k, v in (tags or {}).items()], **more}


def inject(page, site, whiskies=(), tastings=(), tags=()):
    page.goto(site.url)
    page.wait_for_selector("#app h1")
    page.evaluate("""(data) => new Promise((resolve) => {
      const open = indexedDB.open('whisky-note');
      open.onsuccess = () => {
        const tx = open.result.transaction(Object.keys(data), 'readwrite');
        for (const [name, rows] of Object.entries(data)) rows.forEach((row) => tx.objectStore(name).put(row));
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
    })""", {"whiskies": list(whiskies), "tastings": list(tastings), "tags": list(tags)})


def tag_row(key, name, hidden=False):
    at = "2026-01-01T00:00:00.000Z"
    return {"id": key, "name": name, "hidden": hidden, "createdAt": at, "updatedAt": at}


def change(page, name):
    return page.locator(".tag-change", has=page.get_by_text(name, exact=True)).locator("p span").last


FID = whisky("glenfiddich-12", "글렌피딕 12년", "glenfiddich-12")
THREE = [
    drink("t1", "glenfiddich-12", "2026-09-12T20:45", 6, {"nose-apple": 4}, oneLiner="달다는 것밖에 모르겠다", place={"name": "친구 집", "lat": None, "lng": None}),
    drink("t2", "glenfiddich-12", "2026-11-03T22:30", 7, {"nose-apple": 5, "nose-pear": 5, "nose-vanilla": 5, "palate-sweet": 6, "nose-oak": 3, "nose-honey": None, "nose-malt": None, "nose-nut": 2, "tag-soap": 2},
          oneLiner="사과가 먼저, 배는 나중에", color="gold", place={"name": "집", "lat": None, "lng": None}),
    drink("t3", "glenfiddich-12", "2026-12-19T21:12", 8, {"nose-apple": 7, "nose-pear": 7, "nose-vanilla": 6, "palate-sweet": 6, "nose-citrus": 4, "nose-honey": 3, "nose-malt": None, "palate-salty": None, "nose-nut": 5, "tag-soap": 9},
          oneLiner="배 향이 처음보다 또렷하다", review="물을 넣으니\n더 달다 " + XSS, color="amber", place={"name": "학교 앞 바", "lat": None, "lng": None}),
]


@test
def 두_기록을_견준다(page, site):
    inject(page, site, [FID], THREE, [tag_row("tag-soap", "비누향")])
    page.goto(site.url + "#/whisky/glenfiddich-12")
    page.click("text=지난 기록 비교하기")
    heading(page, "글렌피딕 12년")
    expect(page.locator("#pick-before")).to_have_value("t2")  # 직전과 최근
    expect(page.locator("#pick-after")).to_have_value("t3")
    expect(page.locator(".flow li")).to_have_count(3)
    expect(page.locator(".flow__gap")).to_have_text(["52일 뒤", "46일 뒤"])
    expect(page.locator(".compare__pair-preference")).to_have_text("고른 두 기록의 선호도: 7에서 8, +1")
    # 상태마다 다른 말. 안 고른 것과 안 적은 것은 0이 아니다
    for name, text in {
        "사과향": "5에서 7, +2", "바닐라향": "5에서 6, +1", "달콤함": "6 그대로", "레몬향": "4, 이번에 새로 느낌", "오크향": "이전 3, 이번엔 안 고름",
        "꿀향": "이전 세기 안 적음, 이번 3", "맥아향": "둘 다 세기 안 적음", "짠맛": "이번에 새로 느낌, 세기 안 적음", "비누향": "2에서 9, +7",
    }.items():
        expect(change(page, name)).to_have_text(text)
    # 향, 맛, 내 태그로 나누고 변화가 큰 순
    expect(page.locator(".compare__tags h3")).to_have_text(["향", "맛", "내 태그"])
    order = page.locator(".compare__tags section").first.locator(".tag-change p span:first-child").all_inner_texts()
    assert order == ["견과향", "사과향", "배향", "바닐라향", "레몬향", "오크향", "꿀향", "맥아향"], order
    row = page.locator(".tag-change", has_text="오크향")
    assert row.locator(".mark--before").count() == 1 and row.locator(".mark--after, .track__span").count() == 0
    assert page.locator(".tag-change", has_text="맥아향").locator(".mark").count() == 0
    apple = page.locator(".tag-change", has_text="사과향")
    assert apple.locator(".mark--after").evaluate("e => e.style.left").startswith("66.6")
    assert apple.locator(".mark--before").evaluate("e => e.style.left").startswith("44.4")
    # 나란히
    expect(page.locator(".pair", has_text="색").locator(".pair__cells > div")).to_have_text([re.compile("금색"), re.compile("호박색")])
    expect(page.locator(".pair", has_text="장소").first).to_contain_text("학교 앞 바")
    expect(page.locator(".pair", has_text="후기")).to_contain_text(XSS)
    expect(page.locator(".pair", has_text="후기")).to_contain_text("안 적음")
    assert page.evaluate("window.hacked") is None
    text = page.locator("main").inner_text()
    assert not re.search("산화|실력|때문|덕분|늘었|좋아졌|나빠졌", text), text
    shot(page, "01-compare")


@test
def 다른_기록을_고르고_되살린다(page, site):
    inject(page, site, [FID], THREE)
    page.goto(site.url + "#/dict/w/glenfiddich-12")
    page.click("text=지난 기록 비교하기")
    page.select_option("#pick-before", "t1")
    expect(change(page, "사과향")).to_have_text("4에서 7, +3")
    assert page.url.endswith("#/compare/glenfiddich-12/t1/t3")
    assert page.locator('#pick-after option[value="t1"]').is_disabled()
    # 더 늦은 기록을 이전으로 고르면 순서를 바로잡고 알린다
    page.select_option("#pick-after", "t2")
    page.select_option("#pick-before", "t3")
    expect(page.locator("#pick-before")).to_have_value("t2")
    expect(page.locator("#pick-after")).to_have_value("t3")
    expect(page.get_by_text("먼저 마신 기록을 이전으로 두었어요.")).to_be_visible()
    page.select_option("#pick-before", "t1")
    page.evaluate("scrollTo(0, 500)")
    page.locator(".actionbar .btn").evaluate("e => e.click()")  # 마우스 클릭은 테스트 도구가 화면을 먼저 굴린다
    heading(page, "기록하기")
    page.go_back()
    expect(page.locator("#pick-before")).to_have_value("t1")
    until(page, "scrollY === 500")
    page.reload()
    expect(page.locator("#pick-before")).to_have_value("t1")
    page.go_back()
    expect(page.locator(".info-page")).to_be_visible()  # 고르기를 바꾼 것은 뒤로가기에 쌓이지 않는다


@test
def 지워진_기록과_한_건뿐일_때(page, site):
    inject(page, site, [FID, whisky("user-one", "하나뿐")], [*THREE, drink("o1", "user-one", "2026-12-01T20:00", 5)])
    page.goto(site.url + "#/compare/glenfiddich-12/t1/gone")
    expect(page.get_by_text("고른 기록이 지워져서")).to_be_visible()
    expect(page.locator("#pick-before")).to_have_value("t2")
    page.goto(site.url + "#/compare/glenfiddich-12/t3/t1")  # 거꾸로 적은 주소도 순서대로
    expect(page.locator("#pick-before")).to_have_value("t1")
    page.goto(site.url + "#/compare/user-one")
    expect(page.get_by_text("기록이 두 건 이상")).to_be_visible()
    page.goto(site.url + "#/whisky/user-one")
    heading(page, "하나뿐")
    expect(page.get_by_text("지난 기록 비교하기")).to_have_count(0)
    page.goto(site.url + "#/compare/none")
    expect(page.get_by_text("찾는 위스키가 없어요")).to_be_visible()
    # 비교하던 기록을 지우고 뒤로 오면
    page.goto(site.url + "#/compare/glenfiddich-12/t1/t2")
    page.goto(site.url + "#/tasting/t1")
    page.click('.actionbar >> text="삭제"')
    expect(page.locator(".records")).to_be_visible()
    page.goto(site.url + "#/compare/glenfiddich-12/t1/t2")
    expect(page.get_by_text("고른 기록이 지워져서")).to_be_visible()


@test
def 서른_건도_읽힌다(page, site):
    many = [drink(f"m{n:02d}", "glenfiddich-12", f"2026-{n // 3 + 1:02d}-{n % 3 * 9 + 1:02d}T20:00", None if n % 10 == 4 else n % 10 + 1, {"nose-apple": n % 10 + 1}) for n in range(30)]
    inject(page, site, [FID], many)
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(site.url + "#/compare/glenfiddich-12")
        page.reload()
        expect(page.locator(".flow li")).to_have_count(27)
        expect(page.get_by_text("선호도를 안 적은 기록 3건은 뺐어요.")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        # 최근 기록이 먼저 보이고, 칸끼리 겹치지 않는다
        until(page, "(() => { const f = document.querySelector('.flow'); return f.scrollLeft > 0 && f.scrollLeft + f.clientWidth >= f.scrollWidth - 1; })()")
        boxes = page.locator(".flow__label").evaluate_all("e => e.map(x => x.getBoundingClientRect()).map(r => [r.left, r.right])")
        assert all(a[1] < b[0] for a, b in zip(boxes, boxes[1:]))
        shot(page, f"02-thirty-{width}", full=False)
    # 높을수록 위
    top = page.locator(".flow__label").evaluate_all("e => e.map(x => [Number(x.lastChild.data), x.getBoundingClientRect().top])")
    assert all((a[0] < b[0]) == (a[1] > b[1]) for a, b in zip(top, top[1:]))


@test
def 같은_시각과_빈_값(page, site):
    same = "2026-12-01T20:00"
    inject(page, site, [FID], [
        drink("b", "glenfiddich-12", same, None, {}, created="2026-12-01T12:00:00.000Z"),
        drink("a", "glenfiddich-12", same, 4, {}, created="2026-12-01T11:00:00.000Z"),
    ])
    page.goto(site.url + "#/compare/glenfiddich-12")
    expect(page.locator("#pick-before")).to_have_value("a")  # 먼저 적은 것이 이전
    expect(page.locator("#pick-before option:checked")).to_have_text(f"1번째, {YEAR}12월 1일 오후 8:00")
    expect(page.locator("#pick-after option:checked")).to_have_text(f"2번째, {YEAR}12월 1일 오후 8:00")
    expect(page.locator(".compare__pair-preference")).to_have_text("고른 두 기록의 선호도: 이전 4, 이번 안 적음")
    expect(page.get_by_text("두 기록 모두 고른 태그가 없어요.")).to_be_visible()
    expect(page.locator(".flow li")).to_have_count(1)
    inject(page, site, [], [drink("a", "glenfiddich-12", same, None, {}, created="2026-12-01T11:00:00.000Z")])
    page.goto(site.url + "#/compare/glenfiddich-12")
    expect(page.get_by_text("선호도를 적은 기록이 없어요.")).to_be_visible()


@test
def 내_태그의_이름을_바꾸거나_숨겨도_이어진다(page, site):
    inject(page, site, [FID], THREE, [tag_row("tag-soap", "비누향")])
    page.goto(site.url + "#/tags")
    page.click('[aria-label="비누향 이름 바꾸기"]')
    page.fill(".my-tags input", "세탁비누향")
    page.press(".my-tags input", "Enter")
    page.click('[aria-label="세탁비누향 숨기기"]')
    expect(page.locator(".my-tags")).to_contain_text("숨김")
    page.goto(site.url + "#/compare/glenfiddich-12")
    expect(change(page, "세탁비누향")).to_have_text("2에서 9, +7")


@test
def 사진을_나란히_보고_크게_연다(page, site):
    page.goto(site.url)
    new(page, site, "글렌피딕 12년")
    put(page, file("a.jpg", jpeg()), file("b.jpg", jpeg(color="#00aa33")))
    photo_count(page, 2)
    page.click('button[form="record"]')
    heading(page, "글렌피딕 12년")
    add(page, site, "글렌피딕 12년")
    page.goto(site.url + "#/compare/glenfiddich-12")
    cells = page.locator(".pair", has_text="사진").locator(".pair__cells > div")
    expect(cells.nth(0)).to_contain_text("2장")
    expect(cells.nth(1)).to_contain_text("사진 없음")
    page.click('[aria-label="사진 2장 크게 보기"]')
    expect(page.get_by_role("dialog")).to_be_visible()
    page.go_back()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(cells.nth(0)).to_be_visible()


FOUR = [whisky("user-a", "가 위스키"), whisky("user-b", "나 위스키"), whisky("user-c", "다 위스키"), whisky("user-d", "라 위스키"), whisky("user-e", "아주 길고 긴 이름의 마 위스키 스페셜 에디션")]
CUPS = [
    drink("a0", "user-a", "2026-10-01T20:00", 1, {"nose-smoke": 1}),
    drink("a1", "user-a", "2026-12-01T20:00", 8, {"nose-apple": 7, "nose-vanilla": 5, "tag-soap": 3}, oneLiner="A 한 줄", color="gold"),
    drink("b1", "user-b", "2026-12-01T20:10", 6, {"nose-apple": 7, "nose-smoke": 9, "tag-soap": 4}),
    drink("c1", "user-c", "2026-12-01T20:20", None, {"nose-apple": None, "palate-salty": 6}),
    drink("d1", "user-d", "2026-12-01T20:30", 5, {"nose-flower": 4}),
    drink("e1", "user-e", "2026-12-01T20:40", 5, {}),
]


def pick(page, *names):
    for name in names:
        page.locator(".versus-pick label", has_text=name).click()


@test
def 서로_다른_위스키를_견준다(page, site):
    inject(page, site, FOUR, CUPS, [tag_row("tag-soap", "비누향", hidden=True)])
    page.goto(site.url + "#/")
    page.reload()
    page.click("text=위스키끼리 비교하기")
    heading(page, "비교할 위스키")
    run = page.get_by_role("button", name="비교하기")
    pick(page, "가 위스키")
    expect(run).to_be_disabled()
    pick(page, "나 위스키", "다 위스키", "라 위스키")
    expect(page.locator(".versus-pick__status")).to_contain_text("4개 고름, 네 개까지")
    expect(page.locator(".versus-pick label", has_text="마 위스키").locator("input")).to_be_disabled()
    page.fill('input[type="search"]', "가")
    expect(page.locator(".versus-pick li")).to_have_count(4)  # 고른 것은 남는다
    page.fill('input[type="search"]', "")
    shot(page, "03-pick", full=False)
    run.click()
    heading(page, "위스키 비교")
    expect(page.get_by_text("각 위스키의 가장 최근 기록 기준이에요.")).to_be_visible()
    expect(page.locator(".versus-names .whisky-mark")).to_have_text(["A", "B", "C", "D"])
    assert len({m.inner_html() for m in page.locator(".versus-names .whisky-mark svg").all()}) == 4  # 모양도 다르다
    expect(page.locator(".compare__preference .versus li")).to_have_text([re.compile("8$"), re.compile("6$"), re.compile("안 적음$"), re.compile("5$")])
    apple = page.locator(".versus__tag", has_text="사과향")
    expect(apple.locator(".versus__value")).to_have_text(["7", "7", "세기 안 적음", "안 고름"])
    assert apple.locator(".track .whisky-mark").count() == 2
    expect(page.locator(".versus__tag", has_text="비누향").locator(".versus__value").first).to_have_text("3")
    assert page.locator(".versus__tag", has_text="연기향").count() == 0  # 예전 기록(a0)은 쓰지 않는다
    smoke = page.locator(".pair", has=page.get_by_text("연기", exact=True))
    expect(smoke.locator("li")).to_have_text([re.compile("안 고름$"), re.compile("연기향 9$"), re.compile("안 고름$"), re.compile("안 고름$")])
    shot(page, "04-versus")
    # 기록을 열었다가 뒤로, 다시 고르기로 돌아가면 고른 것이 남는다
    page.evaluate("scrollTo(0, 300)")
    page.locator(".versus-names a").first.evaluate("e => e.click()")
    expect(page.locator(".tasting")).to_be_visible()
    page.go_back()
    until(page, "scrollY === 300")
    page.go_back()
    heading(page, "비교할 위스키")
    expect(page.locator(".versus-pick input:checked")).to_have_count(4)


@test
def 겹치는_태그가_없거나_지워진_위스키(page, site):
    inject(page, site, FOUR, CUPS)
    page.goto(site.url + "#/versus/user-a%2Cuser-d")
    expect(page.get_by_text("똑같이 고른 태그는 없어요.")).to_be_visible()
    expect(page.locator(".pair", has=page.get_by_text("꽃", exact=True))).to_contain_text("꽃향 4")
    shot(page, "05-versus-none")
    page.goto(site.url + "#/versus/user-a%2Cuser-gone%2Cuser-b")
    expect(page.get_by_text("기록이 지워진 위스키는 뺐어요.")).to_be_visible()
    expect(page.locator(".versus-names li")).to_have_count(2)
    page.goto(site.url + "#/versus/user-a%2Cuser-gone")
    expect(page.get_by_text("두 개보다 적어요")).to_be_visible()
    page.click('main >> text="위스키 고르기"')
    expect(page.locator(".versus-pick input:checked")).to_have_count(1)
    inject(page, site, [], [drink("a1", "user-a", "2026-12-01T20:00")])
    page.goto(site.url + "#/versus/user-a%2Cuser-e")
    expect(page.get_by_text("이 기록들에는 고른 태그가 없어요.")).to_be_visible()


@test
def 폭과_이름표(page, site):
    small = """() => [...document.querySelectorAll('#app a:not(.shelf__text h2 a), #app button, #app select, #app .versus-pick label')].filter(e => e.checkVisibility())
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(e => e.outerHTML.slice(0, 120))"""
    tiny = """() => [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
      && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.outerHTML.slice(0, 120))"""
    long = "아주아주아주아주아주긴태그이름입니다하하"
    inject(page, site, [FID, *FOUR], [*THREE, *CUPS], [tag_row("tag-soap", long)])
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        for name, url in {"compare": "#/compare/glenfiddich-12", "pick": "#/versus", "versus": "#/versus/user-a%2Cuser-b%2Cuser-c%2Cuser-e",
                          "home": "#/", "whisky": "#/whisky/glenfiddich-12"}.items():
            page.goto(site.url + url)
            page.reload()
            page.wait_for_selector("#app h1")
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, name)
            assert page.evaluate(small) == [], (width, name, page.evaluate(small))
            assert page.evaluate(tiny) == [], (width, name, page.evaluate(tiny))
            shot(page, f"w{width}-{name}")
    page.goto(site.url + "#/compare/glenfiddich-12")
    expect(page.get_by_label("이전", exact=True)).to_have_value("t2")
    expect(page.locator(".flow")).to_have_attribute("tabindex", "0")
    expect(page.locator(".flow li").last).to_have_text(re.compile("선호도 8.*12월 19일.*고른 이번 기록"))
    page.goto(site.url + "#/versus/user-a%2Cuser-b")
    expect(page.locator(".versus__tag li").first).to_contain_text("가 위스키")


@test
def 오프라인에서도_비교한다(page, site):
    inject(page, site, [FID, *FOUR], [*THREE, *CUPS])
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        page.goto("about:blank")
        page.goto(site.url + "#/compare/glenfiddich-12")
        expect(change(page, "사과향")).to_have_text("5에서 7, +2")
        page.goto(site.url + "#/versus/user-a%2Cuser-b")
        expect(page.locator(".versus__tag").first).to_be_visible()
    finally:
        site.start()


if __name__ == "__main__":
    main(TESTS)
