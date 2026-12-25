#!/usr/bin/env python3
"""2단계 확인: 태그와 강도, 가이드, 후기, 백업과 복원. 실행 방법은 test_stage1.py와 같다."""
import csv
import io
import json
import re
import subprocess
import tarfile

from playwright.sync_api import expect

from test_stage1 import ROOT, XSS, add, fill, heading, main, names, rows, save, set_wall, shot, until

TESTS = []
DEPLOYED = ["9141410", "df831f3", "42ae412", "e121550", "883da42", "85f25d6"]  # 지금까지 배포한 버전

# 배포한 기본 태그 id. 기록이 가리키므로 여기 있는 것은 절대 없어지면 안 된다.
FROZEN_TAGS = """
nose-apple nose-pear nose-citrus nose-peach nose-berry nose-raisin nose-tropical nose-vanilla nose-honey nose-caramel nose-chocolate
nose-oak nose-pine nose-leather nose-smoke nose-char nose-medicinal nose-earth nose-flower nose-grass nose-tea nose-cinnamon nose-pepper
nose-ginger nose-mint nose-malt nose-nut nose-coffee nose-sea nose-seaweed
palate-fresh-fruit palate-ripe-fruit palate-dried-fruit palate-sweet palate-caramel palate-chocolate palate-oak palate-tannic palate-bitter
palate-smoke palate-burnt palate-floral palate-herbal palate-spicy palate-cinnamon palate-alcohol palate-toasty palate-nut palate-salty palate-umami
finish-fresh-fruit finish-dried-fruit finish-sweet finish-chocolate finish-oak finish-tannic finish-smoke finish-medicinal finish-floral
finish-herbal finish-spicy finish-warm finish-toasty finish-nut finish-salty finish-umami
""".split()
FROZEN_COLORS = "clear straw gold honey amber copper mahogany dark".split()


def test(fn):
    TESTS.append(fn)
    return fn


def settings(page):
    return {r["key"]: r["value"] for r in rows(page, "settings")}


def pick_tag(page, category, tag):
    tile = page.locator(".category", has_text=category)
    if tile.get_attribute("aria-expanded") != "true":
        tile.click()
    page.locator(".subtag", has=page.get_by_text(tag, exact=True)).or_(page.locator(f'.subtag:text-matches("^{tag}")')).first.click()


def rate(page, tag, n):
    """강도 줄을 펼쳐(이미 펼쳐졌으면 그대로) n을 누른다."""
    row = page.locator(f'.intensity__row[aria-label^="{tag}"]')
    if row.count():
        row.click()
    page.locator(f'.intensity__cells [aria-label^="{tag} 강도 {n}"]').first.click()


def guide_on(page):
    page.click('.topbar__corner >> text="가이드 켜기"')
    expect(page.locator(".topbar__corner")).to_have_text("가이드 끄기")


def step_now(page, name):
    expect(page.locator('.stepper [aria-current="step"]')).to_have_text(re.compile(f"^{name}"))


def saved(page, name):
    """가이드에서는 저장 전에도 제목이 위스키 이름이라 상세 화면이 뜬 것까지 본다."""
    expect(page.locator(".summary")).to_be_visible()
    heading(page, name)


def next_(page):
    page.click('[data-key="next"]')


def tag_ids(page):
    return {t["tagId"]: t["intensity"] for t in max((t for t in rows(page, "tastings") if not t["draft"]), key=lambda t: t["createdAt"])["tags"]}


@test
def 기본_태그가_올바르다(page, site):
    page.goto(site.url)
    data = page.evaluate("import('./js/tags.js').then(m => ({ tags: m.DEFAULT_TAGS, colors: m.COLORS, parts: m.PARTS, categories: m.CATEGORIES }))")
    tags = data["tags"]
    assert set(FROZEN_TAGS) <= {t["id"] for t in tags}, set(FROZEN_TAGS) - {t["id"] for t in tags}
    assert set(FROZEN_COLORS) <= {c[0] for c in data["colors"]}
    assert len({t["id"] for t in tags}) == len(tags) == len({t["name"].replace(" ", "") for t in tags})
    parts, categories = {p[0] for p in data["parts"]}, {c[0] for c in data["categories"]}
    for t in tags:
        assert t["id"].startswith(t["part"] + "-") and t["part"] in parts and t["category"] in categories and t["example"], t
        assert re.search({"nose": "(향|내)$", "palate": "(맛|함)$", "finish": "여운$"}[t["part"]], t["name"]), t
    for part in parts:
        assert {t["category"] for t in tags if t["part"] == part} == categories  # 빈 갈래가 없다
    assert {"바닐라향", "달콤함", "사과향", "오크향"} <= {t["name"] for t in tags}


@test
def 한_화면에서_태그와_강도를_남긴다(page, site):
    page.goto(site.url + "#/record")
    expect(page.get_by_text("처음이라면 가이드와 함께")).to_be_visible()
    fill(page, "글렌피딕 12년", pref=8)
    shot(page, "01-quick-first")
    page.click("text=괜찮아요")
    expect(page.get_by_text("처음이라면 가이드와 함께")).to_have_count(0)
    page.click('.color:has-text("금색")')
    pick_tag(page, "과일", "사과향")
    # 고르면 강도 칸이 바로 펼쳐지지만 값은 비어 있다
    expect(page.locator(".intensity__cells button")).to_have_count(10)
    expect(page.locator('.intensity__cells [aria-pressed="true"]')).to_have_count(0)
    rate(page, "사과향", 7)
    expect(page.locator(".intensity__cells .below")).to_have_count(6)
    pick_tag(page, "나무", "오크향")
    expect(page.locator(".intensity__panel")).to_have_count(1)  # 누른 태그만 펼친다
    page.click('.segments >> text="맛"')
    pick_tag(page, "달콤함", "달콤함")
    rate(page, "달콤함", 6)
    rate(page, "달콤함", 6)  # 다시 누르면 해제
    expect(page.locator('.intensity__cells [aria-pressed="true"]')).to_have_count(0)
    rate(page, "달콤함", 9)
    # 강도와 선호도는 서로 건드리지 않는다
    expect(page.locator('.pref-picker [aria-pressed="true"]')).to_have_text("8")
    page.fill("#review", "첫 줄\n둘째 줄 " + XSS)
    shot(page, "02-quick-filled")
    save(page)
    heading(page, "글렌피딕 12년")
    [t] = rows(page, "tastings")
    assert t["tags"] == [{"tagId": "nose-apple", "intensity": 7}, {"tagId": "nose-oak", "intensity": None}, {"tagId": "palate-sweet", "intensity": 9}], t
    assert t["preference"] == 8 and t["color"] == "gold" and t["review"].startswith("첫 줄\n둘째 줄")
    # 보여 주기: 목록, 상세, 사전, 검색
    expect(page.locator(".records__tags")).to_have_text("달콤함, 사과향, 오크향")
    page.click(".records a")
    expect(page.locator(".tasting__part .facts").first).to_contain_text("사과향")
    expect(page.locator(".tasting__part dt")).to_have_text(["향", "맛"])
    expect(page.locator(".tasting__review")).to_have_text(re.compile("첫 줄\\s+둘째 줄 <img"))
    expect(page.locator(".tasting")).to_contain_text("금색")
    assert page.locator("#app img, #app .tasting b:has-text('굵게')").count() == 0
    shot(page, "03-tasting")
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__line")).to_have_text("달콤함, 사과향, 오크향")
    expect(page.locator(".shelf .bottle__liquid")).to_have_css("fill", "rgb(221, 180, 95)")
    for query, found in (("사과향", 1), ("둘째", 1), ("바닐라", 0)):
        page.fill('input[type="search"]', query)
        expect(page.locator(".shelf__item")).to_have_count(found)
    page.goto(site.url + "#/dict/w/glenfiddich-12")
    expect(page.locator(".summary .tag-list li").first).to_have_text("달콤함 강도 9")
    shot(page, "04-dict-review", full=False)


@test
def 지난번_강도를_보여_준다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "라가불린 16년", wall="2026-11-01T20:00")
    pick_tag(page, "연기", "연기향")
    rate(page, "연기향", 5)
    save(page)
    heading(page, "라가불린 16년")
    page.click("text=다시 기록하기")
    pick_tag(page, "연기", "연기향")
    expect(page.locator('[aria-label="연기향 강도 5, 지난번"]')).to_contain_text("지난번")
    expect(page.locator('.intensity__cells [aria-pressed="true"]')).to_have_count(0)  # 미리 골라 두지 않는다
    rate(page, "연기향", 8)
    shot(page, "05-last-time")
    page.click("text=태그 빼기")
    expect(page.locator(".intensity__panel")).to_have_count(0)
    page.click("text=되돌리기")
    expect(page.locator('.intensity__row[aria-label^="연기향 강도 8"]')).to_be_visible()
    save(page)
    expect(page.locator(".summary h2")).to_have_text("2번 마심")
    # 첫 기록을 고칠 때는 그 뒤의 기록을 '지난번'이라 하지 않는다
    page.locator(".records a").last.click()
    page.click("text=수정")
    page.click(".intensity__row")
    expect(page.locator('.intensity__cells [aria-pressed="true"]')).to_have_text("5")
    assert page.locator(".topbar__corner button").count() == 0
    rate(page, "연기향", 6)
    save(page)
    expect(page.locator(".tag-list")).to_contain_text("연기향 강도 6")
    other = next(t for t in rows(page, "tastings") if t["tags"][0]["intensity"] == 8)
    assert other["tags"] == [{"tagId": "nose-smoke", "intensity": 8}]


@test
def 태그를_찾고_직접_추가한다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "동네 위스키")
    page.fill("#tag-search", "ㅂㄴㄹ")
    expect(page.locator(".tag-adder .chip").first).to_have_text("바닐라향")
    page.fill("#tag-search", "비누향")
    page.click("text=‘비누향’ 새 태그로 추가")
    expect(page.locator('.tag-adder .chips [aria-pressed="true"]')).to_have_text("비누향")
    rate(page, "비누향", 4)
    page.fill("#tag-search", "사과 향")  # 띄어쓰기만 다르면 기본 태그
    assert page.locator(".chip--add").count() == 0
    page.press("#tag-search", "Enter")
    expect(page.locator('.intensity__panel[aria-label="사과향 강도"]')).to_be_visible()
    save(page)
    heading(page, "동네 위스키")
    [mine] = rows(page, "tags")
    assert mine["name"] == "비누향" and mine["hidden"] is False
    # 다음 기록에서 다시 쓴다. 같은 이름은 또 생기지 않는다
    page.goto(site.url + "#/record")
    fill(page, "다른 위스키")
    page.locator(".tag-adder .chip", has_text="비누향").click()
    page.fill("#tag-search", XSS[:20])
    page.locator(".chip--add").click()
    save(page)
    heading(page, "다른 위스키")
    assert len(rows(page, "tags")) == 2 and page.evaluate("window.hacked") is None
    # 이름 바꾸기와 숨기기. 과거 기록은 남는다
    page.goto(site.url + "#/more")
    page.click("text=내 태그")
    row = page.locator(".my-tags li", has_text="비누향")
    expect(row).to_contain_text("기록 2건")
    row.get_by_role("button", name="이름 바꾸기").click()
    page.fill(".my-tags input", "사과향")
    page.click('.my-tags >> text="바꾸기"')
    expect(page.locator("#tag-error")).to_have_text("같은 이름의 태그가 있어요.")
    page.fill(".my-tags input", "세탁비누향")
    page.press(".my-tags input", "Enter")
    row = page.locator(".my-tags li", has_text="세탁비누향")
    row.get_by_role("button", name="숨기기").click()
    expect(row).to_contain_text("숨김")
    shot(page, "06-my-tags", full=False)
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__line").last).to_have_text("세탁비누향, 사과향")
    page.goto(site.url + "#/record")
    heading(page, "기록하기")
    expect(page.locator(".tag-adder .chip", has_text="세탁비누향")).to_have_count(0)
    page.fill("#tag-search", "세탁비누향")  # 다시 적으면 되살아난다
    page.locator(".chip--add").click()
    expect(page.locator('.intensity__panel[aria-label="세탁비누향 강도"]')).to_be_visible()
    assert len(rows(page, "tags")) == 2


@test
def 가이드로_끝까지_기록한다(page, site):
    page.goto(site.url)
    page.click("text=첫 기록 남기기")
    page.click(".offer >> text=가이드 켜기")
    expect(page.locator(".stepper")).to_have_count(0)
    next_(page)
    expect(page.locator("#name-error")).to_have_text("위스키 이름을 적어 주세요.")
    fill(page, "아드벡 10년")
    shot(page, "10-guide-start", full=False)
    next_(page)
    step_now(page, "색")
    expect(page.locator(".step-intro__title")).to_be_focused()
    expect(page.locator('[data-key="next"]')).to_have_text("건너뛰기")
    page.click('.color:has-text("볏짚색")')
    expect(page.locator('[data-key="next"]')).to_have_text("다음: 향")
    shot(page, "11-guide-color", full=False)
    next_(page)
    step_now(page, "향")
    pick_tag(page, "연기", "연기향")
    pick_tag(page, "과일", "레몬향")
    expect(page.locator(".picked p")).to_have_text("고른 향 연기향, 레몬향")
    expect(page.locator(".category", has_text="연기")).to_contain_text("1")
    # 사전의 맛 설명은 접혀 있고, 원할 때만 펼친다
    note = page.locator(".dict-note")
    text = json.loads((site.app / "data/details.json").read_text())["items"].get("ardbeg-10", {}).get("nose")
    if text:
        expect(note).to_be_visible()
        expect(page.get_by_text(text)).to_be_hidden()
        note.locator("summary").click()
        expect(page.get_by_text(text)).to_be_visible()
    shot(page, "12-guide-nose")
    next_(page)
    step_now(page, "맛")
    pick_tag(page, "바다", "짠맛")
    shot(page, "13-guide-palate", full=False)
    next_(page)
    step_now(page, "피니시")
    next_(page)  # 건너뛰기
    step_now(page, "마무리")
    expect(page.locator(".intensity__row")).to_have_count(3)
    rate(page, "연기향", 9)
    shot(page, "14-guide-final")
    fill(page, pref=5, line="연기가 세다")
    page.click('.actionbar >> text="이전"')
    step_now(page, "피니시")
    page.click('.stepper >> text="마무리"')
    step_now(page, "마무리")
    expect(page.locator("#one-liner")).to_have_value("연기가 세다")
    save(page)
    saved(page, "아드벡 10년")
    assert tag_ids(page) == {"nose-smoke": 9, "nose-citrus": None, "palate-salty": None}
    [t] = rows(page, "tastings")
    assert t["color"] == "straw" and t["preference"] == 5
    page.go_back()
    heading(page, "마신 위스키")  # 가이드 단계가 뒤로가기에 남지 않는다
    # 설정을 기억하고, 다시 기록하면 색부터
    page.goto(site.url + "#/whisky/ardbeg-10")
    page.click("text=다시 기록하기")
    step_now(page, "색")
    heading(page, "아드벡 10년")


@test
def 가이드의_뒤로가기와_끄기와_중간_저장(page, site):
    page.goto(site.url + "#/")
    page.click("text=첫 기록 남기기")
    guide_on(page)
    fill(page, "보모어 12년")
    for name in ("색", "향", "맛"):
        next_(page)
        step_now(page, name)
    page.go_back()
    step_now(page, "향")
    pick_tag(page, "나무", "오크향")
    page.wait_for_timeout(100)
    page.reload()  # 단계와 고른 것이 남는다
    step_now(page, "향")
    expect(page.get_by_text("쓰던 내용을 불러왔어요")).to_be_visible()
    expect(page.locator(".picked")).to_contain_text("오크향")
    page.go_back()
    step_now(page, "색")
    page.click('[aria-label="닫기"]')
    heading(page, "마신 위스키")
    page.click(".tabbar__record")
    step_now(page, "색")  # 마지막으로 보던 단계
    page.click("text=가이드 끄기")
    expect(page.locator(".stepper")).to_have_count(0)
    expect(page.locator(".intensity__row")).to_have_count(1)  # 고른 것은 그대로
    assert settings(page)["guide"] is False
    guide_on(page)
    next_(page)
    step_now(page, "향")
    page.click("text=여기까지 저장")
    saved(page, "보모어 12년")
    assert tag_ids(page) == {"nose-oak": None}
    page.go_back()
    heading(page, "마신 위스키")
    page.goto(site.url + "#/record")
    fill(page, "이름만 적은 것")
    save(page)
    heading(page, "이름만 적은 것")
    # 잘못된 값이 있는 단계로 데려간다
    page.goto(site.url + "#/record")
    fill(page, "시각 확인")
    next_(page)
    page.click('.stepper >> text="마무리"')
    set_wall(page, "2099-01-01T00:00")
    page.click('.stepper >> text="향"')
    save(page)
    step_now(page, "마무리")
    expect(page.locator("#wall-error")).to_be_visible()
    expect(page.locator("#wall")).to_be_focused()


@test
def 지우고_새로_쓰기는_태그도_지우고_되돌린다(page, site):
    page.goto(site.url + "#/record")
    fill(page, "위스키")
    pick_tag(page, "꽃", "꽃향")
    page.wait_for_timeout(100)
    page.reload()
    page.click("text=지우고 새로 쓰기")
    expect(page.locator(".intensity__row")).to_have_count(0)
    page.click("text=되돌리기")
    expect(page.locator(".intensity__row")).to_have_count(1)


def export_file(page, button="백업 파일 내보내기"):
    page.goto(page.url.split("#")[0] + "#/backup")
    heading(page, "백업과 복원")
    with page.expect_download() as got:
        page.click(f'button:has-text("{button}")')
    return got.value


def choose(page, content, name="b.json"):
    body = content if isinstance(content, bytes) else json.dumps(content, ensure_ascii=False).encode()
    page.set_input_files("#restore-file", {"name": name, "mimeType": "application/json", "buffer": body})


def everything(page):
    stores = {s: rows(page, s) for s in ("whiskies", "tastings", "tags", "photos", "places")}
    stores["settings"] = {k: v for k, v in settings(page).items() if k in ("homeSort", "guide", "wishlist", "completed")}
    return stores


def sample(page, site):
    page.goto(site.url + "#/record")
    fill(page, "글렌피딕 12년", pref=8, line="배 향", place="집", wall="2026-12-01T21:00")
    pick_tag(page, "과일", "배향")
    rate(page, "배향", 7)
    page.fill("#tag-search", "비누향")
    page.locator(".chip--add").click()
    save(page)
    heading(page, "글렌피딕 12년")
    add(page, site, "=1+1", line="@나만의 위스키", wall="2026-12-02T21:00")
    page.goto(site.url + "#/dict/w/bowmore-12")
    page.click(".wish")
    expect(page.locator(".wish")).to_have_attribute("aria-pressed", "true")


@test
def 백업하고_전부_바꾸기로_복원한다(page, site):
    sample(page, site)
    page.goto(site.url + "#/more")
    expect(page.locator(".more__nudge")).to_contain_text("아직 백업한 적이 없어요")
    shot(page, "20-more", full=False)
    got = export_file(page)
    assert re.fullmatch(r"whisky-note-\d{4}-\d\d-\d\d\.json", got.suggested_filename)
    raw = open(got.path(), encoding="utf-8").read()
    data = json.loads(raw)
    assert data["app"] == "whisky-note" and data["format"] == 2 and data["createdAt"] and set(data["data"]) == {"whiskies", "tastings", "tags", "places", "photos", "settings"}
    before = everything(page)
    expect(page.get_by_text("마지막 백업:")).to_be_visible()
    expect(page.locator(".more__nudge")).to_be_hidden()
    page.goto(site.url + "#/more")
    expect(page.locator(".more__nudge")).to_have_count(0)
    # 고친 뒤 되돌려 놓는다
    add(page, site, "나중에 마신 것")
    page.goto(site.url + "#/backup")
    choose(page, raw.encode())
    expect(page.locator(".restore")).to_contain_text("위스키 2종, 기록 2건, 내 태그 1개")
    expect(page.locator('input[value="merge"]')).to_be_checked()
    page.check('input[value="replace"]')
    page.click('.restore >> text="전부 바꾸기" >> nth=-1')
    expect(page.locator(".restore [role=alert]:visible")).to_contain_text("위스키 3종, 기록 3건을 지우고")
    shot(page, "21-restore-replace")
    assert len(rows(page, "tastings")) == 3  # 아직 그대로
    page.click("text=네, 전부 바꿀게요")
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    assert everything(page) == before
    # 복원하기 전으로
    page.click("text=복원하기 전으로 되돌리기")
    assert len(rows(page, "tastings")) == 2
    page.click("text=되돌리면 복원 뒤에")
    expect(page.get_by_text("에 복원했어요.")).to_have_count(0)
    assert {w["name"] for w in rows(page, "whiskies")} == {"글렌피딕 12년", "=1+1", "나중에 마신 것"}


@test
def 합치기는_최신을_남기고_겹치지_않는다(page, site):
    sample(page, site)
    data = json.loads(open(export_file(page).path(), encoding="utf-8").read())
    mine = {t["oneLiner"]: t for t in rows(page, "tastings")}
    incoming = json.loads(json.dumps(data))
    inc = incoming["data"]
    first, second = (next(t for t in inc["tastings"] if t["oneLiner"] == k) for k in ("배 향", "@나만의 위스키"))
    first.update(oneLiner="더 나중에 고침", updatedAt="2099-01-01T00:00:00.000Z")
    second.update(oneLiner="예전 것", updatedAt="2020-01-01T00:00:00.000Z")
    # 다른 기기에서 따로 만든 같은 위스키와 같은 이름의 태그
    base = next(w for w in inc["whiskies"] if w["dictId"] == "glenfiddich-12")
    inc["whiskies"] = [w for w in inc["whiskies"] if w is not base] + [{**base, "id": "user-other", "source": "user"},
                                                                       {**base, "id": "talisker-10", "name": "탈리스커 10년", "dictId": "talisker-10"}]
    inc["tags"] = [{**inc["tags"][0], "id": "tag-other"}, {**inc["tags"][0], "id": "tag-new", "name": "새 태그"}]
    first["whiskyId"] = "user-other"
    first["tags"] = [{"tagId": "tag-other", "intensity": 3}, {"tagId": "tag-new", "intensity": None}]
    inc["tastings"].append({**first, "id": "tasting-new", "whiskyId": "talisker-10", "oneLiner": "새 기록"})
    inc["settings"]["wishlist"] = {"ardbeg-10": "2026-12-01T00:00:00.000Z"}
    choose(page, incoming)
    page.click('.restore button:text-is("합치기")')
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    after = {t["oneLiner"]: t for t in rows(page, "tastings")}
    assert set(after) == {"더 나중에 고침", "@나만의 위스키", "새 기록"}, set(after)
    assert after["@나만의 위스키"] == mine["@나만의 위스키"]
    my_tag = next(t["id"] for t in rows(page, "tags") if t["name"] == "비누향")
    assert after["더 나중에 고침"]["whiskyId"] == mine["배 향"]["whiskyId"]
    assert after["더 나중에 고침"]["tags"] == [{"tagId": my_tag, "intensity": 3}, {"tagId": "tag-new", "intensity": None}]
    assert sorted(t["name"] for t in rows(page, "tags")) == ["비누향", "새 태그"]
    links = [w["dictId"] for w in rows(page, "whiskies") if w["dictId"]]
    assert sorted(links) == ["glenfiddich-12", "talisker-10"]
    assert set(settings(page)["wishlist"]) == {"ardbeg-10", "bowmore-12"}
    assert page.locator("dialog, .first").count() == 0
    # 같은 파일을 다시 합쳐도 늘지 않는다
    choose(page, incoming)
    page.click('.restore button:text-is("합치기")')
    expect(page.locator(".restore")).to_be_empty()
    assert len(rows(page, "tastings")) == 3 and len(rows(page, "whiskies")) == 3 and len(rows(page, "tags")) == 2


@test
def 이상한_파일은_거절하고_아무것도_바꾸지_않는다(page, site):
    sample(page, site)
    good = json.loads(open(export_file(page).path(), encoding="utf-8").read())
    before = {s: rows(page, s) for s in ("whiskies", "tastings", "tags", "settings")}

    def broken(change):
        copy = json.loads(json.dumps(good))
        change(copy["data"], copy)
        return copy

    def edit(store, **patch):
        return broken(lambda d, _: d[store][0].update(patch))

    cases = {
        "읽을 수 없는": [b"", b"\x89PNG", json.dumps(good).encode()[:-40]],
        "백업 파일이 아니에요": [[], None, {"hello": 1}, {**good, "app": "other"}, {**good, "format": "1"}],
        "더 새로운 버전": [{**good, "format": 3}],
        "손상": [
            {**good, "data": None}, {**good, "createdAt": "어제"},
            edit("tastings", preference=11), edit("tastings", preference=0), edit("tastings", whiskyId="none"), edit("tastings", oneLiner=None),
            edit("tastings", tags=[{"tagId": "nose-apple", "intensity": 99}]), edit("tastings", id="draft:new"), edit("tastings", draft=True),
            edit("tastings", drankAt={"at": "2026-12-01T12:00:00.000Z", "offsetMinutes": 540, "timeZone": "Mars/Base"}),
            edit("whiskies", name=""), edit("whiskies", name={"a": 1}), edit("whiskies", abv="40"), edit("tags", id="nose-apple"),
            broken(lambda d, _: d["tastings"].append(d["tastings"][0])), broken(lambda d, _: d.pop("tags")),
            broken(lambda d, _: d["settings"].update(wishlist=[1])),
        ],
    }
    for message, files in cases.items():
        for content in files:
            choose(page, content)
            expect(page.locator(".backup .field__error")).to_contain_text(message)
            expect(page.locator(".restore")).to_be_empty()
    shot(page, "22-restore-reject")
    assert {s: rows(page, s) for s in before} == before
    # 모르는 필드와 HTML은 해롭지 않다
    odd = edit("whiskies", name=XSS, evil="<script>")
    odd["data"]["settings"]["__proto__x"] = {"a": 1}
    choose(page, odd)
    page.check('input[value="replace"]')
    page.locator(".restore .btn--main").click()
    page.locator(".restore .btn--main").click()
    expect(page.get_by_text("에 복원했어요.")).to_be_visible()
    assert all("evil" not in w for w in rows(page, "whiskies"))
    page.goto(site.url + "#/")
    heading(page, "마신 위스키")
    assert XSS in names(page) and page.evaluate("window.hacked") is None


@test
def 복원이_중간에_실패하면_그대로다(page, site):
    sample(page, site)
    raw = open(export_file(page).path(), "rb").read()
    before = everything(page)
    page.evaluate("""() => { const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (row) { if (this.name === 'tags') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, row); }; }""")
    choose(page, raw)
    page.check('input[value="replace"]')
    page.locator(".restore .btn--main").click()
    page.locator(".restore .btn--main").click()
    expect(page.locator(".backup > section > .field__error")).to_contain_text("복원하지 못했어요")
    assert everything(page) == before


@test
def 엑셀용_표가_안전하다(page, site):
    sample(page, site)
    page.goto(site.url + "#/record")
    fill(page, '따옴표 "안" 쉼표, 이름', line="-3도에서 마심", wall="2026-12-03T21:00")
    page.fill("#review", "줄\n바꿈")
    save(page)
    heading(page, '따옴표 "안" 쉼표, 이름')
    raw = open(export_file(page, "CSV 내보내기").path(), "rb").read()
    assert raw.startswith(b"\xef\xbb\xbf")
    table = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline="")))
    assert table[0][0] == "위스키" and len(table) == 4 and all(len(r) == len(table[0]) for r in table)
    assert table[1][0] == "글렌피딕 12년" and table[1][4] == "2026-12-01 21:00" and table[1][8] == "배향 7, 비누향"
    assert table[2][0] == "'=1+1" and table[2][10] == "'@나만의 위스키"
    assert table[3][0] == '따옴표 "안" 쉼표, 이름' and table[3][10] == "'-3도에서 마심" and table[3][11] == "줄\n바꿈"
    assert not any(re.match(r"[=+\-@\t\r]", c) for r in table for c in r)


@test
def 공유가_되면_공유하고_취소하면_백업으로_치지_않는다(page, site):
    sample(page, site)
    page.evaluate("""() => { window.shared = [];
      navigator.canShare = () => true;
      navigator.share = async ({ files }) => { window.shared.push(files[0].name); if (window.shared.length === 1) throw new DOMException('no', 'AbortError'); };
      const real = window.matchMedia; window.matchMedia = (q) => (q.includes('coarse') ? { matches: true } : real(q)); }""")
    page.evaluate("location.hash = '#/backup'")
    expect(page.get_by_text("공유 대신 내려받기")).to_be_visible()
    page.click("text=백업 파일 내보내기")
    until(page, "window.shared.length === 1")
    page.wait_for_timeout(100)
    assert "lastBackup" not in settings(page)
    page.click("text=백업 파일 내보내기")
    expect(page.get_by_text("마지막 백업:")).to_be_visible()
    assert "lastBackup" in settings(page)


@test
def 기록이_열_건_쌓이면_조용히_권한다(page, site):
    sample(page, site)
    export_file(page)
    for n in range(10):
        page.goto(site.url + "#/more")
        expect(page.locator(".more__link")).to_have_count(3)
        expect(page.locator(".more__nudge")).to_have_count(0)
        add(page, site, f"위스키 {n}")
    page.goto(site.url + "#/more")
    expect(page.locator(".more__nudge")).to_have_text("마지막 백업 뒤로 기록이 10건 늘었어요.")
    assert page.locator("dialog").count() == 0


def upgrade(page, site, commit):
    new = {p.relative_to(site.app): p.read_bytes() for p in site.app.rglob("*") if p.is_file()}
    old = subprocess.run(["git", "-C", ROOT, "archive", commit], capture_output=True, check=True).stdout
    for p in new:
        (site.app / p).unlink()
    tarfile.open(fileobj=io.BytesIO(old)).extractall(site.app, filter="data")
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    page.goto(site.url + "#/record")
    fill(page, "글렌피딕 12년", pref=8, line="배 향", place="집", wall="2026-12-01T21:00")
    save(page)
    heading(page, "글렌피딕 12년")
    add(page, site, "나만의 위스키", pref=3)
    if (site.app / "js/screens/wish.js").exists():
        page.goto(site.url + "#/dict/w/bowmore-12")
        page.click(".wish")
        expect(page.locator(".wish")).to_have_attribute("aria-pressed", "true")
    page.goto(site.url + "#/record")
    fill(page, "쓰다 만 것", line="그대로")
    page.wait_for_timeout(100)
    tastings, whiskies, kept = rows(page, "tastings"), rows(page, "whiskies"), settings(page)
    for p, data in new.items():
        (site.app / p).parent.mkdir(parents=True, exist_ok=True)
        (site.app / p).write_bytes(data)
    page.reload()
    with page.expect_event("load"):
        page.click("text=새로 고침")
    expect(page.locator("#one-liner")).to_have_value("그대로")
    expect(page.locator(".category")).to_have_count(8)
    assert rows(page, "tastings") == tastings
    assert [{k: v for k, v in w.items() if k != "dictId"} for w in rows(page, "whiskies")] == [{k: v for k, v in w.items() if k != "dictId"} for w in whiskies]
    assert kept.items() <= settings(page).items()
    # 옛 기록도 보이고, 고치고, 백업된다
    page.goto(site.url + "#/")
    expect(page.locator(".shelf__item")).to_have_count(2)
    page.locator(".shelf a", has_text="글렌피딕").click()
    page.click(".records a")
    page.click("text=수정")
    pick_tag(page, "과일", "배향")
    rate(page, "배향", 7)
    save(page)
    expect(page.locator(".tag-list")).to_contain_text("배향 강도 7")
    first = next(t for t in tastings if not t["draft"] and t["oneLiner"] == "배 향")
    now = next(t for t in rows(page, "tastings") if t["id"] == first["id"])
    assert {**now, "tags": [], "updatedAt": 0} == {**first, "updatedAt": 0}
    raw = open(export_file(page).path(), "rb").read()
    choose(page, raw)
    expect(page.locator(".restore")).to_contain_text("위스키 2종, 기록 2건")


for _commit in DEPLOYED:
    def _run(page, site, commit=_commit):
        upgrade(page, site, commit)
    _run.__name__ = f"배포한_{_commit}에서_올라온다"
    test(_run)


@test
def 폭마다_넘치지_않는다(page, site):
    small = """() => [...document.querySelectorAll('#app a, #app button, #app input, #app label.btn, #app summary, #app textarea')]
      .filter(e => e.checkVisibility() && !e.matches('.shelf__text a, .search input, .sr-only, [type=radio]'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(e => e.outerHTML.slice(0, 120))"""
    tiny = """() => [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
      && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.outerHTML.slice(0, 120))"""
    sample(page, site)
    long = "아주 길고 긴 위스키 이름 " * 3
    page.goto(site.url + "#/record")
    fill(page, long.strip())
    page.fill("#tag-search", "아주아주아주아주아주긴태그이름입니다하하")
    page.locator(".chip--add").click()
    pick_tag(page, "과일", "열대과일향")
    page.click('.segments >> text="피니시"')
    pick_tag(page, "과일", "말린 과일 여운")
    rate(page, "말린 과일 여운", 10)
    page.wait_for_timeout(100)

    def check(width, name):
        assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, name)
        assert page.evaluate(small) == [], (width, name, page.evaluate(small))
        assert page.evaluate(tiny) == [], (width, name, page.evaluate(tiny))
        shot(page, f"w{width}-{name}")

    for width in (360, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        for name, url in {"tags": "#/tags", "backup": "#/backup", "more": "#/more", "record": "#/record"}.items():
            page.goto(site.url + url)
            page.reload()
            page.wait_for_selector("#app h1")
            check(width, name)
        guide_on(page)
        for step in ("색", "향", "맛", "피니시", "마무리"):
            page.click(f'.stepper button:has-text("{step}")')
            step_now(page, step)
            if step in ("향", "맛"):
                page.locator(".category").nth(3).click()
            check(width, f"guide-{step}")
        page.click("text=가이드 끄기")
        expect(page.locator(".stepper")).to_have_count(0)


@test
def 화면낭독기_이름표와_키보드(page, site):
    page.goto(site.url + "#/record")
    heading(page, "기록하기")
    page.locator(".category", has_text="과일").focus()
    page.keyboard.press("Enter")
    expect(page.locator(".category", has_text="과일")).to_be_focused()  # 다시 그려도 초점이 남는다
    page.locator('.subtag:has-text("사과향")').focus()
    page.keyboard.press("Space")
    expect(page.locator('.subtag:has-text("사과향")')).to_be_focused()
    expect(page.locator('.subtag:has-text("사과향")')).to_have_attribute("aria-pressed", "true")
    page.locator('[aria-label="사과향 강도 7"]').focus()
    page.keyboard.press("Enter")
    expect(page.locator('[aria-label="사과향 강도 7"]')).to_be_focused()
    expect(page.locator('[role=group][aria-label="사과향 강도"]')).to_be_visible()
    page.locator(".intensity__name").click()
    expect(page.locator('[aria-label="사과향 강도 7, 눌러서 고치기"]')).to_be_focused()
    unnamed = page.evaluate("""() => [...document.querySelectorAll('#app input, #app select, #app textarea')]
      .filter(e => !e.labels.length && !e.getAttribute('aria-label')).map(e => e.id)""")
    assert unnamed == [], unnamed


@test
def 오프라인에서도_가이드와_백업이_된다(page, site):
    page.goto(site.url)
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        page.goto("about:blank")
        page.goto(site.url + "#/record")
        guide_on(page)
        fill(page, "오프라인 위스키")
        next_(page)
        next_(page)
        pick_tag(page, "달콤함", "바닐라향")
        page.click("text=여기까지 저장")
        saved(page, "오프라인 위스키")
        assert json.loads(open(export_file(page).path(), encoding="utf-8").read())["data"]["tastings"][0]["tags"][0]["tagId"] == "nose-vanilla"
    finally:
        site.start()


if __name__ == "__main__":
    main(TESTS)
