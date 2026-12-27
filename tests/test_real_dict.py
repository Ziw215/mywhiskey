#!/usr/bin/env python3
"""실제 사전 자료 확인. 다른 테스트는 59종 견본을 쓰므로, 사전을 고치면 이 파일이 자료를 검사한다. 실행 방법은 test_stage1.py와 같다."""
import json
import re

from playwright.sync_api import expect

from test_stage1 import ROOT, add, heading, main, rows, shot

TESTS = []
ITEMS = json.loads((ROOT / "data/whiskies.json").read_text())["whiskies"]
DETAILS = json.loads((ROOT / "data/details.json").read_text())["items"]
TYPES = {"싱글 몰트", "블렌디드", "블렌디드 몰트", "버번", "테네시", "라이", "그레인", "싱글 팟 스틸"}


def test(fn):
    fn.real = True
    TESTS.append(fn)
    return fn


@test
def 사전_데이터가_올바르다(page, site):
    data = json.loads((ROOT / "data/whiskies.json").read_text())
    items = data["whiskies"]
    assert isinstance(data["version"], int) and 100 <= len(items) <= 400, len(items)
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
            # 연수가 하나뿐인 제품은 연수 없는 별칭을 허용한다(다른 연수와 섞일 수 없음)
            assert i["id"] in {"eagle-rare-single-barrel-select"} or all(str(i["age"]) in n for n in [i["name"], i["nameEn"], *i["aliases"]]), i
    # 이름·별칭이 서로 다른 두 항목을 가리키지 않는다
    page.goto(site.url)
    clash = page.evaluate("""async () => {
      const { dictItems, itemNames, itemByName } = await import('./js/dict.js');
      return dictItems().flatMap(i => itemNames(i).filter(n => itemByName(n) !== i).map(n => [i.id, n]));
    }""")
    assert clash == [], clash


@test
def 종류와_내용이_올바르다(page, site):
    ids = {i["id"] for i in ITEMS}
    assert {i["type"] for i in ITEMS} <= TYPES
    assert set(DETAILS) <= ids
    for key, d in DETAILS.items():
        for field in ("nose", "palate", "finish", "history"):
            assert d[field] is None or d[field].strip(), (key, field)
        if d["price"]:
            assert 0 < d["price"]["min"] <= d["price"]["max"] and d["price"]["volumeMl"] > 0, key


@test
def 견본의_위스키가_모두_남아_있다(page, site):
    """배포한 id를 지우거나 바꾸면 사용자의 기록이 사전과 끊긴다."""
    from test_stage1 import DICT_59
    assert {i["id"] for i in DICT_59["whiskies"]["whiskies"]} <= {i["id"] for i in ITEMS}


@test
def 분류마다_전체_수가_맞는다(page, site):
    page.goto(site.url + "#/dict")
    for kind in {i["type"] for i in ITEMS}:
        n = sum(i["type"] == kind for i in ITEMS)
        expect(page.locator(f'[aria-label="{kind}, {n}종 중 0종 마심"]')).to_have_count(1)
    for width in (360, 390):
        page.set_viewport_size({"width": width, "height": 800})
        for tab in ("종류별", "지역별", "이름별"):
            page.get_by_text(tab, exact=True).first.click()
            page.wait_for_timeout(150)
            assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, tab)


@test
def 모든_위스키_정보가_열린다(page, site):
    page.set_viewport_size({"width": 360, "height": 800})
    page.goto(site.url + "#/dict")
    for i in ITEMS:
        page.evaluate("id => { location.hash = '#/dict/w/' + id }", i["id"])
        heading(page, i["name"])
        assert page.evaluate("document.documentElement.scrollWidth") <= 360, i["id"]


@test
def 이름만_적어도_이어진다(page, site):
    want = {"스뱅 10년": "springbank-10", "글렌피딕 12년": "glenfiddich-12", "리튼하우스 라이": "rittenhouse-rye-bottled-in-bond",
            "인드리": None, "발베니": None, "글렌모렌지 라산타": None}
    for name in want:
        add(page, site, name)
    assert {w["name"]: w["dictId"] for w in rows(page, "whiskies")} == want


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


if __name__ == "__main__":
    main(TESTS)
