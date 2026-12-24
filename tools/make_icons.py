#!/usr/bin/env python3
"""앱 아이콘 PNG를 그린다. 그림을 바꿀 때만 실행(Playwright 필요)."""
import pathlib
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"
GLASS = "M15 3C15 16 7 22 7 34 7 45 15 50 20 51V55L13 60H35L28 55V51C33 50 41 45 41 34 41 22 33 16 33 3Z"


def svg(scale, radius):
    # 512 기준. 잔을 가운데 두고 받침 아래에 구리 선반 선을 긋는다.
    x, y = 256 - 24 * scale, 252 - 32.5 * scale
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 512 512">
<rect width="512" height="512" rx="{radius}" fill="#14241F"/>
<g transform="translate({x} {y}) scale({scale})">
<path d="{GLASS}" fill="#1E342C"/>
<path d="M7.6 33H40.4C40.8 43 33 49 28 49.5H20C15 49 7.2 43 7.6 33Z" fill="#DE9A78"/>
<path d="{GLASS}" fill="none" stroke="#A3CFBE" stroke-width="2.2" stroke-linejoin="round"/>
<rect x="-2" y="61.1" width="52" height="2.6" fill="#A9694B"/></g></svg>"""


# 이름, 크기, 그림 배율, 모서리(0이면 꽉 찬 배경. maskable과 애플은 기기가 모서리를 깎는다)
ICONS = [("icon-192", 192, 6.2, 96), ("icon-512", 512, 6.2, 96),
         ("icon-maskable-512", 512, 4.8, 0), ("apple-touch-icon", 180, 5.8, 0)]

with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, size, scale, radius in ICONS:
        page = browser.new_page(viewport={"width": size, "height": size})
        page.set_content(f"<style>body{{margin:0}} svg{{display:block}}</style>{svg(scale, radius)}")
        page.screenshot(path=OUT / f"{name}.png", omit_background=radius > 0)
        page.close()
    browser.close()
