"""Screenshot sweep: every main screen at five viewport sizes, for eyeballing
overlaps, clipping and scroll. Run with the webapp-testing helper:

  python .claude/skills/webapp-testing/scripts/with_server.py \
    --server "npx vite --port 5174 --strictPort --bypass-lock" --port 5174 \
    -- python tests/e2e/sweep.py http://localhost:5174

Writes tests/e2e/shots/sweep/<viewport>-<screen>.png and prints any page
that scrolls sideways.
"""

import os
import sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5174"
OUT = os.path.join(os.path.dirname(__file__), "shots", "sweep")
os.makedirs(OUT, exist_ok=True)

VIEWPORTS = {
    "1440x900": dict(viewport={"width": 1440, "height": 900}),
    "1280x720": dict(viewport={"width": 1280, "height": 720}),
    "768x1024": dict(viewport={"width": 768, "height": 1024}, device_scale_factor=2),
    "390x844": dict(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True),
    "844x390": dict(viewport={"width": 844, "height": 390}, device_scale_factor=3, is_mobile=True, has_touch=True),
}

LOAD_BANK = "async () => { const m = await import('/src/data/boards/index.ts'); window.__boards = m.BOARDS; }"
ANSWER_FOR = """(rank) => {
  const q = document.querySelector('.board-q').textContent;
  const b = window.__boards.find(x => x.q === q);
  return b.top[rank - 1].split('|')[0].trim();
}"""
OPEN_SLOTS = "document.querySelectorAll('.slot.open, .slot.prying').length"

problems: list[str] = []
errors: list[str] = []


def shot(page, vp: str, name: str) -> None:
    page.screenshot(path=os.path.join(OUT, f"{vp}-{name}.png"))
    wide = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if wide > 0:
        problems.append(f"{vp} {name}: scrolls sideways by {wide}px")


def find(page, rank: int) -> None:
    before = page.evaluate(OPEN_SLOTS)
    page.fill(".answer-input", page.evaluate(ANSWER_FOR, rank))
    page.press(".answer-input", "Enter")
    page.wait_for_function(f"{OPEN_SLOTS} > {before}", timeout=3000)


def miss(page) -> None:
    page.fill(".answer-input", "zzqxv carburetor")
    page.press(".answer-input", "Enter")
    page.locator(".btn-next").wait_for(timeout=6000)


def next_dig(page) -> None:
    page.wait_for_timeout(450)
    page.keyboard.press("Enter")


with sync_playwright() as p:
    for vp, opts in VIEWPORTS.items():
        browser = p.chromium.launch(headless=True)
        page = browser.new_context(**opts).new_page()
        page.on("pageerror", lambda e: errors.append(f"{vp}: {e}"))
        page.goto(BASE)
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(900)
        page.evaluate(LOAD_BANK)
        shot(page, vp, "1-title")

        page.click("[data-act=practice-tunnels]")
        page.locator(".panel-board").wait_for(timeout=8000)
        page.wait_for_timeout(600)
        shot(page, vp, "2-board")
        find(page, 1)
        find(page, 3)
        page.wait_for_timeout(900)
        shot(page, vp, "2b-board-finds")
        miss(page)
        page.wait_for_timeout(900)
        shot(page, vp, "3-board-closed")
        next_dig(page)
        page.locator(".panel-board").wait_for()
        find(page, 2)
        miss(page)
        next_dig(page)
        page.locator(".panel-fork").wait_for(timeout=6000)
        page.wait_for_timeout(400)
        shot(page, vp, "4-fork")
        page.locator(".fork-left").click()
        page.wait_for_timeout(1500)
        shot(page, vp, "5-ride")
        page.locator(".panel-board").wait_for(timeout=8000)
        page.wait_for_timeout(400)
        shot(page, vp, "6-new-shaft")
        while True:
            if page.locator(".panel-fork").count():
                page.locator(".fork-right").click()
                page.locator(".panel-board").wait_for(timeout=8000)
            if page.locator(".results-panel").count():
                break
            if page.locator(".answer-input:not([disabled])").count():
                find(page, 1)
                miss(page)
                next_dig(page)
            page.wait_for_timeout(700)
        page.wait_for_timeout(1800)
        shot(page, vp, "7-results")
        page.click("text=Codex")
        page.locator(".modal-codex").wait_for()
        page.wait_for_timeout(300)
        shot(page, vp, "8-codex")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.click("text=Stats")
        page.locator(".modal-stats").wait_for()
        page.wait_for_timeout(300)
        shot(page, vp, "9-stats")
        browser.close()
        print(f"  {vp} done")

print("\n".join(problems) if problems else "no sideways scrolling anywhere")
print("\n".join(errors) if errors else "no page errors")
