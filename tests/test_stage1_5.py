#!/usr/bin/env python3
"""1.5단계(사전에서 이름 가져오기) 확인. 실행 방법은 test_stage1.py와 같다."""
import io
import json
import subprocess
import sys
import tarfile

from playwright.sync_api import expect

from test_stage1 import ROOT, add, fill, heading, main, names, rows, save, shot, until

TESTS = []
STAGE1 = "9141410"  # 1단계로 배포한 커밋


def test(fn):
    TESTS.append(fn)
    return fn


def options(page):
    return page.locator(".combo__option > span:first-child").evaluate_all("els => els.map(e => e.firstChild.textContent)")


def search(page, text):
    page.fill("#name", text)
    return options(page)


def pick(page, text, option):
    page.fill("#name", text)
    page.locator(".combo__option", has=page.get_by_text(option, exact=True)).click()


@test
def 사전_데이터가_올바르다(page, site):
    data = json.loads((ROOT / "data/whiskies.json").read_text())
    items = data["whiskies"]
    assert isinstance(data["version"], int) and 45 <= len(items) <= 60, len(items)
    assert len({i["id"] for i in items}) == len(items)
    sources = (ROOT / "data/SOURCES.md").read_text()
    for i in items:
        assert set(i) == {"id", "name", "nameEn", "aliases", "type", "region", "age", "abv"}, i
        assert all(isinstance(i[k], str) and i[k].strip() for k in ("id", "name", "nameEn", "type", "region")), i
        assert i["id"] == i["id"].lower() and i["id"].replace("-", "").isalnum() and i["id"].isascii(), i
        assert i["age"] is None or (isinstance(i["age"], int) and 3 <= i["age"] <= 50), i
        assert i["abv"] is None or 40 <= i["abv"] <= 70, i
        assert f"| {i['id']} |" in sources, i["id"]
        # 이름에 연수가 있으면 별칭에도 있어야 한다. 없으면 다른 연수와 섞인다.
        if i["age"] and str(i["age"]) in i["name"]:
            assert all(str(i["age"]) in n for n in [i["name"], i["nameEn"], *i["aliases"]]), i
    # 이름·별칭이 서로 다른 두 항목을 가리키지 않는다
    page.goto(site.url)
    clash = page.evaluate("""async () => {
      const { dictItems, itemNames, itemByName } = await import('./js/dict.js');
      return dictItems().flatMap(i => itemNames(i).filter(n => itemByName(n) !== i).map(n => [i.id, n]));
    }""")
    assert clash == [], clash


@test
def 한글_영문_별칭_초성으로_찾는다(page, site):
    page.goto(site.url + "#/record")
    page.click("#name")
    assert options(page) == []  # 기록이 없으면 빈 칸에서는 아무것도 안 뜬다
    for query, expected in {
        "글렌피딕12": "글렌피딕 12년", "글렌피딕 12년산": "글렌피딕 12년", "glenfiddich 12yo": "글렌피딕 12년",
        "GLENFIDDICH 12 Years Old": "글렌피딕 12년", "ㄱㄹㅍㄷ 12": "글렌피딕 12년", "글ㄹㅍㄷ12": "글렌피딕 12년",
        "맥쉐 12": "맥캘란 12년 셰리 오크", "맥켈란 쉐리": "맥캘란 12년 셰리 오크", "셰리 맥캘란": "맥캘란 12년 셰리 오크",
        "makers": "메이커스 마크", "조니 워커 블랙": "조니워커 블랙 라벨", "ㅈㄴㅇㅋ ㄱㄹ": "조니워커 그린 라벨 15년",
        "ㅂㅂㄴ": "발베니 12년 더블우드", "ㅎㅂㅋ": "히비키 하모니", "글레": "글렌피딕 12년", "라가불": "라가불린 16년",
        "닛카 ㅍㄹ": "닛카 프롬 더 배럴", "jack daniel’s": "잭 다니엘스 올드 No.7",
    }.items():
        assert expected in search(page, query), (query, options(page))
    # 입력기가 초성을 겹받침으로 묶어 보내도 찾는다: ㅂㅅ → ㅄ
    page.evaluate("async () => { window.m = (await import('./js/dict.js')).nameMatcher; }")
    assert page.evaluate("m('ㄳ')(['가산'])") and page.evaluate("m('ㅄ')(['부시밀스'])")
    assert not page.evaluate("m('ㄳ')(['가나'])")
    assert search(page, "없는위스키") == []
    search(page, "ㄱㄹㅍㄷ")
    shot(page, "01-choseong", full=False)


@test
def 연수가_다르면_섞이지_않는다(page, site):
    page.goto(site.url + "#/record")
    assert search(page, "글렌피딕 15") == ["글렌피딕 15년"]
    assert search(page, "글렌피딕 12") == ["글렌피딕 12년"]
    add(page, site, "글렌피딕 12년")  # 직접 입력
    page.goto(site.url + "#/record")
    pick(page, "글렌피딕 15", "글렌피딕 15년")
    save(page)
    heading(page, "글렌피딕 15년")
    assert {(w["name"], w["dictId"]) for w in rows(page, "whiskies")} == {("글렌피딕 12년", None), ("글렌피딕 15년", "glenfiddich-15")}
    # 고른 뒤 이름의 연수를 고치면 연결이 풀리고 새 위스키가 된다
    page.goto(site.url + "#/record")
    pick(page, "글렌피딕 18", "글렌피딕 18년")
    fill(page, "글렌피딕 21년")
    expect(page.locator(".info__value")).to_have_text("종류, 지역, 도수")
    save(page)
    heading(page, "글렌피딕 21년")
    w = next(w for w in rows(page, "whiskies") if w["name"] == "글렌피딕 21년")
    assert w["dictId"] is None and w["source"] == "user", w
    # 사전 항목으로 남긴 기록의 이름을 다른 연수로 고쳐도 사전 행이 바뀌지 않는다
    page.goto(site.url + "#/whisky/glenfiddich-15")
    page.click(".records a")
    page.click("text=수정")
    pick(page, "글렌피딕 18", "글렌피딕 18년")
    save(page)
    heading(page, "글렌피딕 18년")
    by_id = {w["id"]: w["name"] for w in rows(page, "whiskies")}
    assert by_id["glenfiddich-15"] == "글렌피딕 15년" and by_id["glenfiddich-18"] == "글렌피딕 18년"


@test
def 고르면_채워지고_직접_적은_값은_지킨다(page, site):
    page.goto(site.url + "#/record")
    pick(page, "talisker", "탈리스커 10년")
    expect(page.locator("#name")).to_have_value("탈리스커 10년")
    expect(page.locator(".info__value")).to_have_text("싱글 몰트, 스코틀랜드 아일랜즈, 45.8%")
    expect(page.locator("#name-hint")).to_contain_text("병 라벨의 도수가 다르면")
    shot(page, "02-picked", full=False)
    # 도수를 모르는 항목은 비워 두고 알려 준다
    pick(page, "laphroaig", "라프로익 10년")
    expect(page.locator("#abv")).to_have_value("")
    expect(page.locator("#name-hint")).to_contain_text("도수는 사전에 없어요")
    # 직접 적은 도수는 그대로, 나머지는 채운다
    page.click(".info summary")
    page.fill("#abv", "46")
    pick(page, "라가불린", "라가불린 16년")
    expect(page.locator("#abv")).to_have_value("46")
    expect(page.locator("#region")).to_have_value("스코틀랜드 아일라")
    expect(page.locator("#name-hint")).to_contain_text("직접 적은 값(도수)은 그대로")
    shot(page, "03-kept")
    page.reload()  # 초안에도 연결이 남는다
    expect(page.locator("#abv")).to_have_value("46")
    save(page)
    heading(page, "라가불린 16년")
    [w] = rows(page, "whiskies")
    assert (w["id"], w["source"], w["dictId"], w["age"], w["abv"]) == ("lagavulin-16", "dict", "lagavulin-16", 16, 46), w
    # 다음에 고르면 내가 고친 도수가 나온다. 한 번만 보인다
    page.goto(site.url + "#/record")
    assert search(page, "라가불린") == ["라가불린 16년"]
    expect(page.locator(".combo__title")).to_have_text(["마신 위스키"])
    page.locator(".combo__option").click()
    expect(page.locator("#abv")).to_have_value("46")


@test
def 직접_입력해_둔_위스키에_연결한다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "글렌모렌지 12년", pref=7, line="첫 잔", place="집", wall="2026-11-01T20:00")
    page.click(".info summary")
    page.fill("#abv", "43")
    save(page)
    heading(page, "글렌모렌지 12년")
    [before], [old] = rows(page, "tastings"), rows(page, "whiskies")
    assert old["dictId"] is None
    page.goto(site.url + "#/record")
    assert search(page, "glenmorangie") == ["글렌모렌지 12년"]  # 사전 쪽에 또 나오지 않는다
    page.locator(".combo__option").click()
    expect(page.locator("#name-hint")).to_contain_text("사전과 연결해")
    expect(page.locator(".info__value")).to_have_text("싱글 몰트, 스코틀랜드 하이랜드, 43%")  # 내 도수는 그대로, 빈칸만
    shot(page, "04-linking", full=False)
    save(page)
    expect(page.locator(".summary h2")).to_have_text("2번 마심")
    [w] = rows(page, "whiskies")
    assert w["id"] == old["id"] and w["name"] == old["name"] and w["source"] == "user", w
    assert w["dictId"] == "glenmorangie-original-12" and w["abv"] == 43 and w["age"] == 12, w
    assert before in rows(page, "tastings")
    # 이어진 뒤에는 사전의 다른 이름을 직접 쳐도 같은 위스키로 묶인다
    page.goto(site.url + "#/record")
    fill(page, "Glenmorangie Original 12")
    save(page)
    expect(page.locator(".summary h2")).to_have_text("3번 마심")
    assert len(rows(page, "whiskies")) == 1
    page.goto(site.url + "#/")
    page.fill('input[type="search"]', "glenmorangie")
    assert names(page) == ["글렌모렌지 12년"]


@test
def 이어진_위스키는_사전의_병_이미지를_쓴다(page, site):
    from PIL import Image
    Image.new("RGBA", (30, 90), "#532").save(site.app / "bottles/ardbeg-10.webp")
    subprocess.run([sys.executable, site.app / "tools/update_sw.py"], check=True, capture_output=True)
    add(page, site, "아드벡 10년")
    assert page.locator(".bottle--photo").count() == 0
    page.goto(site.url + "#/record")
    pick(page, "아드벡", "아드벡 10년")
    save(page)
    expect(page.locator('.hero .bottle--photo img')).to_have_attribute("src", "bottles/ardbeg-10.webp")
    assert rows(page, "whiskies")[0]["id"].startswith("user-")


@test
def 사전에서_고르기_창(page, site):
    page.goto(site.url)
    page.click("text=첫 기록 남기기")
    fill(page, line="먼저 적은 한줄평")
    page.click("text=사전에서 고르기")
    dialog = page.get_by_role("dialog", name="사전에서 고르기")
    expect(dialog.locator(".dict__list li").first).to_be_visible()
    total = dialog.locator(".dict__list li").count()
    assert total >= 45
    shot(page, "05-picker", full=False)
    page.click('dialog button:text-is("일본")')
    assert 0 < dialog.locator(".dict__list li").count() < total
    page.fill("dialog input", "ㅇㅁㅈㅋ")
    expect(dialog.locator(".dict__list li")).to_have_count(1)
    # 뒤로가기는 창만 닫는다
    page.go_back()
    expect(dialog).to_have_count(0)
    heading(page, "기록하기")
    expect(page.locator("#one-liner")).to_have_value("먼저 적은 한줄평")
    page.click("text=사전에서 고르기")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    page.click("text=사전에서 고르기")
    page.click('dialog button[aria-label="사전 닫기"]')
    expect(dialog).to_have_count(0)
    # 창을 띄운 채 새로 고쳐도 폼으로 돌아온다
    page.click("text=사전에서 고르기")
    page.reload()
    expect(page.locator("#one-liner")).to_have_value("먼저 적은 한줄평")
    page.click("text=사전에서 고르기")
    page.fill("dialog input", "야마자키")
    page.click("dialog .dict__list button")
    expect(dialog).to_have_count(0)
    expect(page.locator("#name")).to_have_value("야마자키 12년")
    save(page)
    heading(page, "야마자키 12년")
    page.go_back()
    heading(page, "마신 위스키")


@test
def 사전_탭에서_골라_기록한다(page, site):
    add(page, site, "제임슨")
    page.goto(site.url + "#/")
    page.click('.tabbar >> text="사전"')
    heading(page, "사전")
    expect(page.locator(".dict__intro")).to_contain_text("준비 중")
    shot(page, "06-dict-tab", full=False)
    page.fill('input[type="search"]', "jameson")
    expect(page.locator(".dict__list li")).to_have_count(1)
    expect(page.locator(".dict__list li")).to_contain_text("1번 마심")
    page.click(".dict__list button")
    heading(page, "기록하기")
    expect(page.locator("#name-hint")).to_contain_text("전에 1번 마신")
    save(page)
    expect(page.locator(".summary h2")).to_have_text("2번 마심")
    [w] = rows(page, "whiskies")
    assert w["dictId"] == "jameson" and w["source"] == "user"
    page.go_back()
    heading(page, "사전")
    page.fill('input[type="search"]', "없는 위스키")
    expect(page.locator(".dict__status")).to_contain_text("사전에 없는 위스키")
    page.fill('input[type="search"]', "불렛")
    page.click(".dict__list button")
    save(page)
    heading(page, "불렛 버번")


@test
def 한글_조합_중에는_고르지_않는다(page, site):
    page.goto(site.url + "#/record")
    page.click("#name")
    cdp = page.context.new_cdp_session(page)
    for text in ("ㄱ", "그", "글"):
        cdp.send("Input.imeSetComposition", {"text": text, "selectionStart": len(text), "selectionEnd": len(text)})
    assert "글렌피딕 12년" in options(page)
    expect(page.locator("#name")).to_have_value("글")  # 조합 중인 글자를 건드리지 않는다
    page.evaluate("""() => { const n = document.getElementById('name');
      const key = (key, extra) => n.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));
      key('ArrowDown', { isComposing: true }); key('ArrowDown'); key('Enter', { isComposing: true }); key('Enter', { keyCode: 229 }); }""")
    expect(page.locator("#name")).to_have_value("글")
    page.locator(".combo__option").first.click()  # 조합을 끝내지 않고 바로 눌러도
    page.wait_for_timeout(100)
    expect(page.locator("#name")).to_have_value("글렌피딕 12년")
    expect(page.locator(".combo__list")).to_be_hidden()


@test
def 키보드로_고른다(page, site):
    page.goto(site.url + "#/record")
    page.locator("#name").press_sequentially("dalmore")
    page.keyboard.press("ArrowDown")
    active = page.locator("#name").get_attribute("aria-activedescendant")
    expect(page.locator(f"#{active}")).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    expect(page.locator("#name")).to_have_value("달모어 12년")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    expect(page.get_by_role("dialog")).to_be_visible()
    page.keyboard.press("Tab")
    page.keyboard.type("bowmore")
    for _ in range(7):
        page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    expect(page.locator("#name")).to_have_value("보모어 12년")


@test
def 일단계_데이터가_그대로_올라온다(page, site):
    """1단계로 배포한 앱에서 기록을 남기고, 같은 주소에 새 버전을 올린다."""
    new = {p.relative_to(site.app): p.read_bytes() for p in site.app.rglob("*") if p.is_file()}
    old = subprocess.run(["git", "-C", ROOT, "archive", STAGE1], capture_output=True, check=True).stdout
    for p in new:
        (site.app / p).unlink()
    tarfile.open(fileobj=io.BytesIO(old)).extractall(site.app, filter="data")
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    add(page, site, "글렌피딕12년", pref=8, line="배 향", place="집", wall="2026-12-01T21:00")
    add(page, site, "글렌피딕12년", pref=9, wall="2026-12-02T21:00")
    add(page, site, "나만의 위스키")
    page.goto(site.url + "#/record")
    fill(page, "쓰다 만 것")
    page.wait_for_timeout(100)
    tastings, whiskies = rows(page, "tastings"), rows(page, "whiskies")
    assert len(tastings) == 4 and "dictId" not in whiskies[0]
    for p, data in new.items():
        (site.app / p).parent.mkdir(parents=True, exist_ok=True)
        (site.app / p).write_bytes(data)
    page.reload()
    with page.expect_event("load"):
        page.click("text=새로 고침")
    expect(page.get_by_text("사전에서 고르기")).to_be_visible()
    expect(page.locator("#name")).to_have_value("쓰다 만 것")  # 1단계 초안도 열린다
    assert rows(page, "tastings") == tastings
    assert rows(page, "whiskies") == [{**w, "dictId": None} for w in whiskies]
    fill(page, "")
    pick(page, "ㄱㄹㅍㄷ", "글렌피딕12년")
    save(page)
    expect(page.locator(".summary h2")).to_have_text("3번 마심")
    after = rows(page, "tastings")
    assert all(t in after for t in tastings if not t["draft"])
    assert {w["id"] for w in rows(page, "whiskies")} == {w["id"] for w in whiskies}


@test
def 오프라인에서도_사전을_쓴다(page, site):
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        page.goto("about:blank")
        page.goto(site.url + "#/dict")
        expect(page.locator(".dict__list li").first).to_be_visible()
        assert page.locator(".dict__list li").count() >= 45
        page.goto(site.url + "#/record")
        pick(page, "ㅂㅁㅇ", "보모어 12년")
        save(page)
        heading(page, "보모어 12년")
    finally:
        site.start()


@test
def 사전을_못_읽어도_직접_입력은_된다(page, site):
    (site.app / "data/whiskies.json").write_text("깨진 파일")
    page.goto(site.url + "#/dict")
    expect(page.locator(".dict__status")).to_contain_text("불러오지 못했어요")
    add(page, site, "글렌피딕 12년")


@test
def 새_화면이_폭마다_넘치지_않는다(page, site):
    small = """root => [...document.querySelectorAll(root + ' button, ' + root + ' [role=option]')]
      .filter(e => e.checkVisibility()).filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
      .map(e => e.outerHTML.slice(0, 100))"""
    add(page, site, "글렌피딕 12년", pref=8)
    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(site.url + "#/dict")
        heading(page, "사전")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert page.evaluate(small, "#app") == []
        shot(page, f"07-dict-{width}", full=False)
        page.goto(site.url + "#/record")
        heading(page, "기록하기")
        search(page, "글렌")
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert page.evaluate(small, "#app") == []
        shot(page, f"08-suggest-{width}", full=False)
        page.locator("#name").press("Escape")
        page.click("text=사전에서 고르기")
        assert page.evaluate("document.querySelector('dialog').scrollWidth") <= width
        assert page.evaluate(small, "dialog") == []
        shot(page, f"09-picker-{width}", full=False)
        page.go_back()
        expect(page.get_by_role("dialog")).to_have_count(0)


if __name__ == "__main__":
    main(TESTS)
