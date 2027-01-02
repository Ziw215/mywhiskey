#!/usr/bin/env python3
"""취향 확인: 계산 규칙, 다음 한 잔, 낱말 표, 화면. 실행 방법은 test_stage1.py와 같다.

fixtures/taste_dict.json은 시안을 그릴 때(39fbead)의 사전이다. 사전이 바뀌어도 시안의 예시와 견줄 수 있게 고정했다."""
import json
import re

from playwright.sync_api import expect

from test_compare import drink, inject, tag_row, whisky
from test_dict import deploy, update
from test_stage1 import ROOT, XSS, heading, main, rows, shot, until

TESTS = []
FIXTURE = json.loads((ROOT / "tests/fixtures/taste_dict.json").read_text())
ITEMS = {i["id"]: i for i in FIXTURE["whiskies"]}


def test(fn):
    TESTS.append(fn)
    return fn


# 시안의 예시 9종: 사전 id → (선호도, {태그: 강도})
NINE = {
    "glenfiddich-12": (8, {"nose-apple": 7, "nose-pear": 7, "palate-sweet": 6, "nose-vanilla": 6, "nose-oak": 5, "nose-honey": 4}),
    "balvenie-12-doublewood": (9, {"nose-honey": 8, "nose-vanilla": 7, "palate-sweet": 7, "nose-raisin": 5}),
    "ardbeg-10": (5, {"nose-smoke": 9, "palate-salty": 6, "palate-alcohol": 6, "nose-citrus": 5}),
    "lagavulin-16": (8, {"nose-smoke": 8, "finish-sweet": 5, "nose-raisin": 4}),
    "kavalan-classic": (8, {"nose-tropical": 7, "palate-sweet": 6, "nose-vanilla": 6, "nose-honey": 5}),
    "jameson": (6, {"palate-alcohol": 6, "palate-toasty": 5, "nose-vanilla": 4}),
    "johnnie-walker-black": (7, {"nose-vanilla": 5, "nose-raisin": 5, "nose-smoke": 4}),
    "buffalo-trace": (7, {"nose-vanilla": 8, "nose-caramel": 7, "palate-sweet": 5}),
    "jack-daniels-old-no-7": (6, {"nose-caramel": 7, "palate-alcohol": 7, "nose-vanilla": 5}),
}


def entry(key, pref, tags, n, items=ITEMS):
    item = items.get(key, {})
    row = {**whisky(key, item.get("name", key), item and key or None), "type": item.get("type", "싱글 몰트"), "region": item.get("region"), "abv": item.get("abv")}
    return row, drink(f"t-{key}", key, f"2026-11-{n + 1:02d}T20:00", pref, tags)


def put(page, site, table, tags=()):
    pairs = [entry(key, pref, felt, n) for n, (key, (pref, felt)) in enumerate(table.items())]
    inject(page, site, [w for w, _ in pairs], [t for _, t in pairs], tags)


def open_taste(page, site):
    page.goto(site.url + "#/more")
    heading(page, "더보기")
    page.goto(site.url + "#/taste")
    heading(page, "취향")


def fixed(site):
    deploy(site, FIXTURE["whiskies"], FIXTURE["details"])


def section(page, title):
    return page.locator("main section", has=page.get_by_role("heading", name=title, exact=True))


def calc(page, table, details=None, tags=(), items=None, latest=None):
    """화면 없이 js/taste.js만 부른다. table: {이름 또는 사전 id: (선호도, [태그 id])}"""
    return page.evaluate("""async ({ table, details, tags, items }) => {
      const { readTaste, recommend } = await import(new URL('js/taste.js', location.href.split('#')[0]).href);
      const { tagMap } = await import(new URL('js/tags.js', location.href.split('#')[0]).href);
      const { dictItem, dictItems } = await import(new URL('js/dict.js', location.href.split('#')[0]).href);
      const drunk = Object.entries(table).map(([id, [preference, ids, type]]) => ({
        whisky: { id, name: id, dictId: dictItem(id)?.id ?? null, type: type ?? '싱글 몰트', region: null },
        preference, tastings: [{ preference, tags: ids.map((tagId) => ({ tagId, intensity: null })) }] }));
      const taste = readTaste(drunk, tagMap(tags));
      const { picks, cap, tooStrong } = recommend(taste, items ?? dictItems(), details ?? {});
      return { ready: taste.ready, verdicts: Object.fromEntries(taste.tags.map((t) => [t.tag.id, t.verdict + (t.split ? '*' : '')])),
        types: taste.types.map((t) => [t.name, t.count, t.sure]),
        picks: picks.map((p) => [p.item.id, p.liked.map((t) => t.tag.id), p.disliked.map((t) => t.tag.id), Number(p.score.toFixed(4)), p.type?.name ?? null]),
        cap: cap?.name ?? null, tooStrong };
    }""", {"table": table, "details": details, "tags": list(tags), "items": items})


def app(page, site):
    page.goto(site.url)
    page.wait_for_selector("#app h1")


def bottle(key, kind="싱글 몰트", abv=40):
    return {"id": key, "name": key, "type": kind, "region": "스코틀랜드", "abv": abv}


def taste_of(text, price=None, volume=700):
    return {"nose": text, "palate": None, "finish": None, "price": price and {"min": price, "max": price, "volumeMl": volume, "checkedAt": "2026-12"}}


@test
def 시안의_예시와_같은_결과(page, site):
    fixed(site)
    put(page, site, NINE)
    page.reload()
    open_taste(page, site)
    expect(page.get_by_text("선호도를 남긴 9종으로 정리했어요.")).to_be_visible()
    felt = lambda title: section(page, title).locator("li a").evaluate_all("e => e.map(x => x.getAttribute('aria-label').split('. ')[0])")
    assert (liked := felt("마음에 들었던 향과 맛")) == ["꿀향, 3종, 평균 8.3, 내 평균 7.1", "달콤함, 4종, 평균 8.0, 내 평균 7.1", "건포도향, 3종, 평균 8.0, 내 평균 7.1"], liked
    # 시안은 바닐라향을 "아직 말하기 이른 것"에 두었지만, 6에서 9까지 3이 벌어져 확정 규칙으로는 갈린 것이다
    assert felt("좋을 때와 아닐 때가 있던 것") == ["바닐라향, 7종, 평균 7.3, 내 평균 7.1, 선호도가 6에서 9까지 갈림", "연기향, 3종, 평균 6.7, 내 평균 7.1, 선호도가 5에서 8까지 갈림"]
    assert felt("덜 맞았던 것") == ["화끈함, 3종, 평균 5.7, 내 평균 7.1"]
    expect(section(page, "아직 말하기 이른 것").locator("p")).to_have_text(["캐러멜향은 아직 2종뿐이에요."])
    groups = section(page, "종류와 지역")
    expect(groups.locator(".taste-group p")).to_have_text(["싱글 몰트 5종", "블렌디드 2종", "버번 1종", "테네시 1종"])
    expect(groups.locator(".average .pref-label__value")).to_have_text(["7.6", "6.5", "7.0", "6.0"])
    expect(groups.locator(".average--unsure")).to_have_count(3)
    expect(page.locator(".next-teaser")).to_contain_text("발베니 12년 더블우드에서 좋아한 꿀향이 있어요")
    shot(page, "T1-taste")
    page.click(".next-teaser")
    heading(page, "다음 한 잔")
    expect(page.locator(".pick h2")).to_have_text(["글렌피딕 15년", "글렌드로낙 12년", "짐빔 화이트"])
    first = page.locator(".pick").first
    expect(first.locator("li")).to_have_text(["꿀향: 발베니 12년 더블우드 등 3종, 평균 8.3", "건포도향: 발베니 12년 더블우드 등 3종, 평균 8.0", "싱글 몰트: 5종, 평균 7.6"])
    expect(first.locator("u")).to_have_text(["꿀", "건포도"])
    expect(first.locator(".pick__price")).to_contain_text("91,000원부터 700ml")
    expect(page.locator(".pick").nth(1)).to_contain_text("확인한 가격이 없어요")
    expect(page.locator(".pick").nth(1).locator("u")).to_have_text(["꿀", "자두", "건포도"])
    how = page.locator(".taste__how")
    expect(how).to_contain_text("가장 비싼 라가불린 16년(700ml 134,000원)보다 비싼 술은 뺐어요")
    expect(how).to_contain_text("화끈함이 덜 맞아서 50도 이상인 술은 뺐어요")
    shot(page, "T3-next")


@test
def 강도는_계산에_들어가지_않는다(page, site):
    fixed(site)
    seen = []
    for change in (lambda n: n, lambda n: 11 - n, lambda n: None):
        put(page, site, {k: (p, {t: change(v) for t, v in felt.items()}) for k, (p, felt) in NINE.items()})
        page.reload()
        open_taste(page, site)
        one = page.locator("main").inner_text()
        page.goto(site.url + "#/taste/next")
        heading(page, "다음 한 잔")
        seen.append((one, page.locator("main").inner_text()))
    assert seen[0] == seen[1] == seen[2]


@test
def 경계값(page, site):
    app(page, site)
    apple = ["nose-apple"]
    assert calc(page, {"a": (8, []), "b": (8, []), "c": (7, []), "d": (7, [])})["ready"] is False
    assert calc(page, {"a": (8, []), "b": (8, []), "c": (7, []), "d": (7, []), "e": (None, [])})["ready"] is False
    assert calc(page, {"a": (8, []), "b": (8, []), "c": (7, []), "d": (7, []), "e": (1, [])})["ready"] is True
    one = lambda table: calc(page, table)["verdicts"]["nose-apple"]
    # 2종과 3종
    assert one({"a": (9, apple), "b": (9, apple), "c": (5, []), "d": (5, []), "e": (5, [])}) == "few"
    assert one({"a": (9, apple), "b": (9, apple), "c": (9, apple), "d": (5, []), "e": (5, [])}) == "liked"
    # 태그 평균 22/3, 내 평균 41/6: 차이가 꼭 0.5. 소수로 빼면 어긋날 수 있다
    assert one({"a": (8, apple), "b": (7, apple), "c": (7, apple), "d": (7, []), "e": (6, []), "f": (6, [])}) == "liked"
    assert one({"a": (8, apple), "b": (7, apple), "c": (7, apple), "d": (7, []), "e": (7, []), "f": (6, [])}) == "even"
    assert one({"a": (6, apple), "b": (7, apple), "c": (7, apple), "d": (7, []), "e": (8, []), "f": (8, [])}) == "disliked"
    assert one({"a": (6, apple), "b": (7, apple), "c": (7, apple), "d": (7, []), "e": (7, []), "f": (8, [])}) == "even"
    # 7.1 - 6.6처럼 반올림하면 0.5로 보이는 것은 넘지 않은 것이다
    assert one({"a": (7, apple), "b": (7, apple), "c": (8, apple), **{f"x{i}": (7, []) for i in range(8)}, "y": (5, []), "z": (6, [])}) == "even"
    # 최고와 최저의 차이 2와 3. 좋아한 것이 먼저이고 갈린 것도 남는다
    assert one({"a": (8, apple), "b": (7, apple), "c": (6, apple), "d": (7, []), "e": (7, [])}) == "even"
    assert one({"a": (8, apple), "b": (6, apple), "c": (5, apple), "d": (7, []), "e": (7, [])}) == "split*"
    assert one({"a": (10, apple), "b": (9, apple), "c": (7, apple), "d": (4, []), "e": (4, [])}) == "liked*"
    assert one({"a": (6, apple), "b": (2, apple), "c": (2, apple), "d": (9, []), "e": (9, [])}) == "split*"
    # 전부 같은 선호도
    same = calc(page, {k: (7, apple) for k in "abcde"}, {"x": taste_of("사과 향")}, items=[bottle("x")])
    assert same["verdicts"]["nose-apple"] == "even" and same["picks"] == []


FIVE = {"glenfiddich-12": (9, ["nose-apple", "palate-fresh-fruit"], None), "ardbeg-10": (9, ["nose-apple", "palate-fresh-fruit"], None),
        "jameson": (9, ["nose-apple", "palate-fresh-fruit"], None), "a": (4, ["nose-smoke"], "라이"), "b": (4, ["nose-smoke"], "라이"), "c": (4, ["nose-smoke", "tag-x"], "라이")}


@test
def 추천_규칙(page, site):
    fixed(site)
    app(page, site)
    run = lambda table, details, items, **more: calc(page, table, details, items=items, **more)
    names = lambda result: [p[0] for p in result["picks"]]
    base = {"glenfiddich-12": taste_of("사과 향", 70000)}
    # 같은 풍미는 한 번만 더한다. 사과는 사과향이, 남은 레몬은 상큼한 과일맛이 가져간다
    found = run(FIVE, {**base, "x": taste_of("사과와 사과 향", 100), "y": taste_of("사과와 레몬 향", 100)}, [bottle("x", "버번"), bottle("y", "버번")])
    assert found["picks"] == [["y", ["nose-apple", "palate-fresh-fruit"], [], 5.0, None], ["x", ["nose-apple"], [], 2.5, None]], found
    # 덜 맞은 연기는 그만큼 뺀다(2.5 - 2.5 = 0이면 권하지 않는다)
    found = run(FIVE, {**base, "x": taste_of("사과와 연기 향"), "y": taste_of("사과, 레몬, 연기 향")}, [bottle("x"), bottle("y")])
    assert found["picks"] == [["y", ["nose-apple", "palate-fresh-fruit"], ["nose-smoke"], 2.5, None]], found
    # 마신 술, 설명 없는 술, 가격이 넘는 술(100ml당), 같은 점수면 싼 순, 가격 모름은 뒤
    details = {**base, "none": {"nose": None, "price": None}, "dear": taste_of("사과", 70001), "small": taste_of("사과", 60000, 500),
               "big": taste_of("사과", 75000, 750), "cheap": taste_of("사과", 30000), "unknown": taste_of("사과")}
    items = [bottle(k, f"종류{i}") for i, k in enumerate(["glenfiddich-12", "none", "dear", "small", "unknown", "big", "cheap"])]
    found = run(FIVE, details, items)
    assert names(found) == ["cheap", "big", "unknown"] and found["cap"] == "glenfiddich-12", found
    # 마신 술에 확인된 가격이 없으면 비싼 술도 남는다
    details = {"dear": taste_of("사과", 900000)}
    assert run(FIVE, details, [bottle("dear")])["cap"] is None and names(run(FIVE, details, [bottle("dear")])) == ["dear"]
    # 같은 종류는 둘까지, 모두 셋까지
    many = {k: taste_of("사과") for k in "pqrstu"}
    assert names(run(FIVE, many, [bottle("p"), bottle("q"), bottle("r"), bottle("s", "버번"), bottle("t", "라이")])) == ["p", "q", "s"]
    # 종류 평균이 높으면 더한다(3종 이상)
    malts = {**{k: (9, ["nose-apple"], "싱글 몰트") for k in "def"}, **{k: (4, [], "버번") for k in "abc"}}
    found = run(malts, {"p": taste_of("사과"), "q": taste_of("사과")}, [bottle("p", "버번"), bottle("q")])
    assert found["picks"] == [["q", ["nose-apple"], [], 5.0, "싱글 몰트"], ["p", ["nose-apple"], [], 2.5, None]], found
    # 화끈함이 덜 맞았을 때만 50도 이상을 뺀다
    hot = {k: (p, [t.replace("nose-smoke", "palate-alcohol") for t in tags], kind) for k, (p, tags, kind) in FIVE.items()}
    strong = [bottle("p", abv=50), bottle("q", abv=49.9), bottle("r", "버번", None)]
    assert names(run(hot, many, strong)) == ["q", "r"] and names(run(FIVE, many, strong)) == ["p", "q", "r"]
    # 직접 추가한 태그는 판정하되 추천에는 쓰지 않는다
    mine = {**{k: (9, ["tag-x"], None) for k in "def"}, **{k: (4, [], None) for k in "abc"}}
    found = run(mine, many, [bottle("p")], tags=[tag_row("tag-x", "사과향기")])
    assert found["verdicts"]["tag-x"] == "liked" and found["picks"] == []


@test
def 낱말_표(page, site):
    app(page, site)
    check = lambda tag, text: page.evaluate("""async ([tag, text]) => {
      const { findWords } = await import(new URL('js/flavor-words.js', location.href.split('#')[0]).href);
      return findWords(tag, text).map(([a, b]) => text.slice(a, b));
    }""", [tag, text])
    yes = [("nose-pear", "사과와 배 향"), ("nose-pear", "배와 꽃 향"), ("nose-pear", "감귤과 배, 꽃"), ("nose-grass", "체리와 풀 향"), ("nose-oak", "연기 밴 나무와 맥아"),
           ("nose-honey", "꽃꿀과 바닐라"), ("nose-honey", "꿀맛이 나요"), ("nose-flower", "장미꽃과 과일"), ("palate-dried-fruit", "대추야자의 단맛"), ("finish-sweet", "꿀의 단맛이 남아요")]
    no = [("nose-pear", "담배와 가죽"), ("nose-pear", "나무 향이 배어 나와요"), ("nose-pear", "배럴 향"), ("nose-grass", "풀바디"), ("nose-oak", "소나무 숲"), ("nose-oak", "사탕단풍나무 시럽"),
          ("nose-flower", "꽃꿀과 바닐라"), ("nose-flower", "불꽃"), ("nose-honey", "꿀꺽"), ("palate-sweet", "단맛이 거의 없고"), ("nose-smoke", "연기는 없어요"), ("nose-smoke", "연기 향이 전혀 없고"),
          ("palate-sweet", "단맛은 적고"), ("palate-fresh-fruit", "구운 사과 향"), ("palate-spicy", "향신료 향")]
    for tag, text in yes:
        assert check(tag, text), (tag, text)
    for tag, text in no:
        assert not check(tag, text), (tag, text, check(tag, text))
    # 기본 태그 66개가 모두 표에 있고, 표에는 없는 태그가 없다
    missing = page.evaluate("""async () => {
      const at = (p) => new URL(p, location.href.split('#')[0]).href;
      const { findWords, matchTags, TAG_IDS } = await import(at('js/flavor-words.js'));
      const { DEFAULT_TAGS } = await import(at('js/tags.js'));
      const ids = DEFAULT_TAGS.map((t) => t.id);
      return [ids.length, ids.filter((id) => !TAG_IDS.includes(id)), TAG_IDS.filter((id) => !ids.includes(id))];
    }""")
    assert missing == [66, [], []], missing


@test
def 기록이_없거나_적을_때(page, site):
    fixed(site)
    app(page, site)
    open_taste(page, site)
    expect(page.get_by_text("다섯 종부터 정리해 드려요")).to_be_visible()
    shot(page, "T4-empty")
    page.click("text=위스키 기록하기")
    heading(page, "기록하기")
    page.go_back()
    heading(page, "취향")
    put(page, site, {"balvenie-12-doublewood": NINE["balvenie-12-doublewood"], "glenfiddich-12": NINE["glenfiddich-12"], "jameson": (None, {"nose-vanilla": 3})})
    page.reload()
    open_taste(page, site)
    expect(page.get_by_text("3종을 기록했고 그중 2종에 선호도가 있어요.")).to_be_visible()
    expect(page.get_by_text("위스키 기록하기")).to_have_count(0)  # 더 마시라는 말보다 먼저
    expect(page.locator(".taste-row__name")).to_have_text(["바닐라향", "꿀향", "달콤함"])
    expect(page.locator(".taste-row__note").first).to_have_text("선호도를 남긴 2종 모두에서 느꼈어요. 2종뿐이라 우연일 수 있어요.")
    expect(page.locator(".five__unknown")).to_have_count(1)
    shot(page, "T4b-few")
    page.click("text=제임슨에 선호도 남기기")
    heading(page, "기록 수정")
    page.click('button[aria-label="선호도 6"]')
    page.click('button[form="record"]')
    expect(page.locator(".tasting")).to_be_visible()
    page.goto(site.url + "#/taste")
    expect(page.get_by_text("3종에 선호도를 남겼어요.")).to_be_visible()
    # 많이 기록했어도 선호도가 4종이면 아직이다
    put(page, site, {k: (p if n < 4 else None, t) for n, (k, (p, t)) in enumerate(NINE.items())})
    page.reload()
    open_taste(page, site)
    expect(page.get_by_text("9종을 기록했고 그중 4종에 선호도가 있어요.")).to_be_visible()
    expect(page.locator(".to-rate a")).to_have_count(3)


@test
def 태그_하나를_본다(page, site):
    fixed(site)
    put(page, site, NINE)
    more = [drink("old", "johnnie-walker-black", "2026-10-03T20:00", 6, {"nose-smoke": 5}), drink("null", "johnnie-walker-black", "2026-12-03T20:00", None, {"nose-smoke": None}),
            drink("again", "ardbeg-10", "2026-12-05T20:00", 5, {}), drink("none", "glenlivet-12", "2026-12-05T20:00", None, {"nose-smoke": 2})]
    inject(page, site, [entry("glenlivet-12", None, {}, 0)[0]], more)
    page.reload()
    open_taste(page, site)
    page.evaluate("scrollTo(0, 400)")
    page.get_by_role("link", name="연기향, 3종").evaluate("e => e.click()")
    heading(page, "연기향")
    expect(page.get_by_text("3종에서 느꼈고, 선호도는 5에서 8까지 갈렸어요.")).to_be_visible()
    text = [" ".join(t.split()) for t in page.locator(".tag-record").all_inner_texts()]
    assert [t.replace("2026년 ", "").split("월")[0] for t in text] == ["라가불린 16년 11", "조니워커 블랙 라벨 12", "같은 술의 지난 기록 11", "같은 술의 지난 기록 10", "아드벡 10년 12", "같은 술의 지난 기록 11", "글렌리벳 12년 12"], text
    assert "세기 안 적음" in text[1] and "안 적음" in text[1] and "이 기록에서는 안 고름" in text[4] and "안 적음" in text[6], text
    expect(page.locator(".tag-record .pref-label")).to_have_text([re.compile("8$"), re.compile("7$"), re.compile("5$")])  # 평균에 넣은 것만 라벨
    shot(page, "T2-tag")
    page.locator(".tag-record").first.click()
    expect(page.locator(".tasting")).to_be_visible()
    page.go_back()
    heading(page, "연기향")
    page.click(".topbar button")
    until(page, "Math.abs(scrollY - 400) <= 2")  # 브라우저가 1px 반올림하기도 한다
    page.goto(site.url + "#/taste/tag/nose-tea")
    expect(page.get_by_text("이 태그를 고른 기록이 없어요")).to_be_visible()


@test
def 종류와_지역을_바꾸고_위시리스트에_담는다(page, site):
    fixed(site)
    put(page, site, NINE)
    inject(page, site, [{**whisky("user-x", XSS), "type": None, "region": None}], [drink("x", "user-x", "2026-12-01T20:00", 7, {})])
    page.reload()
    open_taste(page, site)
    expect(page.locator(".taste-group p").last).to_have_text("종류를 안 적은 술 1종")
    page.get_by_role("button", name="지역", exact=True).click()
    expect(page.locator(".taste-group p").first).to_have_text("스페이사이드 2종")
    assert "아일라 2종" in page.locator(".taste-group p").all_inner_texts()
    page.click(".next-teaser")
    wish = page.get_by_role("button", name="위시리스트", exact=True).first
    expect(wish).to_have_attribute("aria-pressed", "false")
    wish.click()
    expect(wish).to_have_attribute("aria-pressed", "true")
    expect(wish).to_have_text("위시리스트에 있음")
    page.click('[aria-label="글렌피딕 15년 사전 보기"]')
    heading(page, "글렌피딕 15년")
    expect(page.locator(".wish")).to_have_attribute("aria-pressed", "true")
    page.click(".topbar button")
    heading(page, "다음 한 잔")
    page.go_back()
    expect(page.get_by_role("button", name="지역", exact=True)).to_have_attribute("aria-pressed", "true")  # 뒤로 와도 그대로
    assert page.evaluate("window.hacked") is None


@test
def 기록과_사전이_바뀌면_다시_계산한다(page, site):
    fixed(site)
    put(page, site, NINE)
    until(page, "navigator.serviceWorker.controller")  # 첫 설치가 끝난 뒤에 새로 고친다
    page.reload()
    page.goto(site.url + "#/taste/next")
    expect(page.locator(".pick h2").first).to_have_text("글렌피딕 15년")
    # 추천받은 술을 마시면 빠진다
    inject(page, site, *[[x] for x in entry("glenfiddich-15", 3, {"nose-honey": 5}, 5)])
    page.goto(site.url + "#/taste/next")
    heading(page, "다음 한 잔")
    assert "글렌피딕 15년" not in page.locator(".pick h2").all_inner_texts()
    assert not [r["key"] for r in rows(page, "settings") if "taste" in r["key"]]  # 결과를 저장하지 않는다
    # 사전의 맛 설명이 사라지면 추천도 구역째 사라진다
    deploy(site, FIXTURE["whiskies"], {})
    page.goto(site.url + "#/taste")
    heading(page, "취향")
    update(page)
    heading(page, "취향")
    expect(section(page, "덜 맞았던 것")).to_be_visible()
    expect(page.locator(".next-teaser")).to_have_count(0)
    page.goto(site.url + "#/taste/next")
    expect(page.get_by_text("지금은 기록과 이어지는 술을 찾지 못했어요.")).to_be_visible()


@test
def 갈리는_것이_없고_가격도_모를_때(page, site):
    fixed(site)
    put(page, site, {k: (7, t) for k, (_, t) in NINE.items()})
    page.reload()
    open_taste(page, site)
    expect(page.get_by_text("아직 뚜렷하게 갈리는 향과 맛이 없어요.")).to_be_visible()
    for title in ("마음에 들었던 향과 맛", "다음 한 잔", "좋을 때와 아닐 때가 있던 것", "덜 맞았던 것"):
        expect(page.get_by_role("heading", name=title, exact=True)).to_have_count(0)
    expect(section(page, "아직 말하기 이른 것").locator("p").first).to_have_text("바닐라향, 달콤함, 건포도향, 꿀향, 연기향 외 1개는 3~7종에서 느꼈지만 선호도가 내 평균과 비슷했어요.")
    shot(page, "T1-even")


@test
def 마신_술의_가격을_모르면_알린다(page, site):
    deploy(site, FIXTURE["whiskies"], {k: {**v, "price": None} if k in NINE else v for k, v in FIXTURE["details"].items()})
    put(page, site, NINE)
    page.reload()
    page.goto(site.url + "#/taste/next")
    expect(page.locator(".taste__how")).to_contain_text("가격을 확인한 것이 없어서, 비싼 술을 가려내지 못했어요")


@test
def 폭과_겹침(page, site):
    fixed(site)
    small = """() => [...document.querySelectorAll('#app a, #app button')].filter(e => e.checkVisibility())
      .filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(e => e.outerHTML.slice(0, 120))"""
    tiny = """() => [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
      && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.outerHTML.slice(0, 120))"""
    overlap = """() => [...document.querySelectorAll('.taste-shelf')].flatMap(shelf => ['.taste-shelf__stack', '.taste-shelf__axis span'].flatMap(q => {
      const r = [...shelf.querySelectorAll(q)].map(e => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      const box = shelf.getBoundingClientRect();
      return r.filter((x, i) => (i && x.left < r[i - 1].right - 0.5) || x.left < box.left - 1 || x.right > box.right + 1).map(x => q + ' ' + x.left + ' ' + x.right + ' ' + shelf.className);
    }))"""
    put(page, site, NINE)
    # 점수마다 1~14병이 이웃하게 채운다
    extra = [k for k in ITEMS if k not in NINE][:46]
    long = "아주아주아주아주아주긴태그이름입니다하하"
    crowd = {k: ([9, 9, 9, 10, 10, 10, 8, 8, 8, 7, 1, 1, 1, 2, 2, 2][n % 16], {"nose-honey": 5, "tag-long": 3, "nose-leather": 2}) for n, k in enumerate(extra)}
    for step, table in (("nine", NINE), ("many", {**NINE, **crowd}), ("high", {k: (10 if n % 5 else 9, t) for n, (k, (_, t)) in enumerate(NINE.items())}),
                        ("low", {k: (1 if n % 5 else 2, t) for n, (k, (_, t)) in enumerate(NINE.items())})):
        if step in ("high", "low"):
            page.evaluate("""() => new Promise((resolve) => { const o = indexedDB.open('whisky-note'); o.onsuccess = () => {
              const tx = o.result.transaction('tastings', 'readwrite'); tx.objectStore('tastings').clear(); tx.oncomplete = () => { o.result.close(); resolve(); }; }; })""")
        put(page, site, table, [tag_row("tag-long", long)])
        for width in (360, 390, 768):
            page.set_viewport_size({"width": width, "height": 844})
            for name, url in {"taste": "#/taste", "tag": "#/taste/tag/nose-honey", "next": "#/taste/next"}.items():
                page.goto(site.url + url)
                page.reload()
                page.wait_for_selector(".taste h1")
                for button in page.get_by_role("button", name="개 더 보기").all():
                    button.click()
                for tab in (("종류", "지역") if name == "taste" else ("",)):
                    if tab:
                        page.get_by_role("button", name=tab, exact=True).click()
                    where = (step, width, name, tab)
                    assert page.evaluate("document.documentElement.scrollWidth") <= width, where
                    for script in (small, tiny, overlap):
                        assert page.evaluate(script) == [], (where, page.evaluate(script))
                shot(page, f"w{width}-{step}-{name}")


@test
def 오프라인과_금지_문구(page, site):
    fixed(site)
    put(page, site, NINE)
    page.reload()
    until(page, "navigator.serviceWorker.controller")
    site.stop()
    try:
        page.goto("about:blank")
        seen = ""
        for url, title in {"#/taste": "취향", "#/taste/next": "다음 한 잔", "#/taste/tag/nose-honey": "꿀향"}.items():
            page.goto(site.url + url)
            heading(page, title)
            seen += page.locator("main").inner_text()
        assert not re.search(r"취향은|타입|유형|더 마셔|많이 마신|\d+번 마심|마스터|전문가", seen), seen
    finally:
        site.start()


if __name__ == "__main__":
    main(TESTS)
