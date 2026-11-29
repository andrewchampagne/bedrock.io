"""End-to-end checks for BEDROCK using Playwright (webapp-testing skill).

Run with the helper so a fresh dev server is started and stopped:
  npm run test:e2e

Covers: title render, no rules popup on first play, a full Daily Delve
(wrong guess, typo match, a cave-in, rare answers), results + share text,
reload-as-cave-in, Today's Haul, stats tabs, a full Daily Tunnels run
(3 forks, rides, route map, share arrows), resume at a fork, and mobile.
Fails on any page error or console error.
"""

import os
import sys
from playwright.sync_api import sync_playwright, expect

sys.stdout.reconfigure(encoding="utf-8")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5174"
SHOTS = os.path.join(os.path.dirname(__file__), "shots")
os.makedirs(SHOTS, exist_ok=True)

errors: list[str] = []
checks: list[str] = []


def ok(msg: str) -> None:
    checks.append(msg)
    print(f"  PASS  {msg}")


def watch(page) -> None:
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)


LOAD_BANK = """async () => {
  const m = await import('/src/data/prompts.ts');
  window.__bank = m.PROMPTS;
  return m.PROMPTS.length;
}"""

ANSWER_FOR = """(tier) => {
  const txt = document.querySelector('.prompt-text').textContent;
  const p = window.__bank.find(x => x.text === txt);
  return p.t[tier - 1].split(',')[0].split('|')[0].trim();
}"""


def open_title(page, path: str = "/") -> None:
    page.goto(BASE + path)
    page.wait_for_load_state("networkidle")
    page.locator(".logo-canvas").wait_for(timeout=5000)
    page.wait_for_timeout(500)
    page.evaluate(LOAD_BANK)


def start(page, act: str) -> None:
    page.click(f"[data-act={act}]")
    page.locator(".panel-prompt, .panel-fork").first.wait_for(timeout=8000)


def answer(page, text: str) -> None:
    page.fill(".answer-input", text)
    page.press(".answer-input", "Enter")


def next_dig(page) -> None:
    page.locator(".btn-next").wait_for(timeout=4000)
    page.wait_for_timeout(450)
    page.keyboard.press("Enter")


def take_fork(page, key: str) -> None:
    page.locator(".panel-fork").wait_for(timeout=6000)
    page.wait_for_timeout(200)
    page.keyboard.press(key)
    page.locator(".panel-prompt").wait_for(timeout=8000)


def desktop_delve(p) -> None:
    print("\n[desktop] Daily Delve")
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    watch(page)
    open_title(page)
    expect(page.locator("[data-act=daily]")).to_contain_text("Daily Delve #")
    expect(page.locator("[data-act=daily-tunnels]")).to_contain_text("Daily Tunnels #")
    ok("title shows both modes (Shaft and Tunnels)")

    start(page, "daily")
    expect(page.locator(".modal-help")).to_have_count(0)
    expect(page.locator(".coach")).to_be_visible()
    expect(page.locator(".dig-no")).to_contain_text("Dig 1 of 7")
    ok("no rules popup on first play; one-line hint shows instead")

    answer(page, "zzqxv carburetor")
    expect(page.locator(".feedback")).not_to_be_empty()
    expect(page.locator(".tried li")).to_have_count(1)
    ok("wrong guess shows feedback and stays on the dig")
    rare = page.evaluate(ANSWER_FOR, 6)
    typo = (rare[:-1] + ("x" if rare[-1] != "x" else "y")) if len(rare) >= 5 else rare
    answer(page, typo)
    expect(page.locator(".panel-reveal")).to_be_visible()
    expect(page.locator(".tier-banner .tier-name")).to_have_text("Motherlode")
    if typo != rare:
        expect(page.locator(".typed")).to_contain_text(typo)
    ok(f"typo '{typo}' matched '{rare}' as Motherlode and the reveal shows what was typed")
    depth = 1000
    next_dig(page)

    expect(page.locator(".dig-no")).to_contain_text("Dig 2 of 7")
    expect(page.locator(".coach")).to_have_count(0)
    page.locator(".panel-reveal.tier-0").wait_for(timeout=24000)
    expect(page.locator(".tier-banner")).to_contain_text("Cave-in")
    ok("hint is gone after the first dig; timer runs out into a cave-in")
    depth += 10
    next_dig(page)

    for tier in [1, 3, 4, 5, 2]:
        answer(page, page.evaluate(ANSWER_FOR, tier).upper())
        expect(page.locator(".panel-reveal")).to_be_visible()
        depth += [0, 50, 150, 300, 500, 750, 1000][tier]
        next_dig(page)
    page.locator(".results-panel").wait_for(timeout=6000)
    page.wait_for_timeout(1800)
    shown = int(page.locator(".big-depth-num").inner_text().replace(",", ""))
    assert shown == depth, f"results depth {shown} != {depth}"
    expect(page.locator(".round-row")).to_have_count(7)
    ok(f"results show final depth {depth} m with 7 rounds")

    page.click(".results-actions .btn-primary")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    assert clip.startswith("BEDROCK #1"), clip
    ok("share copies 'BEDROCK #1 …' with the emoji grid")

    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(600)
    expect(page.locator("[data-act=daily]")).to_contain_text("Today's delve")
    page.click("[data-act=daily]")
    page.locator(".results-panel").wait_for(timeout=6000)
    page.click("text=Stats")
    expect(page.locator(".modal-stats .tab")).to_have_count(2)
    expect(page.locator(".modal-stats .stat-box").first).to_contain_text("1")
    page.click(".modal-stats .tab >> text=Daily Tunnels")
    expect(page.locator(".modal-stats .empty-note")).to_contain_text("Daily Tunnels")
    ok("finished daily shows Today's haul; stats has Delve/Tunnels tabs")
    browser.close()


def desktop_tunnels(p) -> None:
    print("\n[desktop] Daily Tunnels")
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    watch(page)
    open_title(page)
    start(page, "daily-tunnels")
    expect(page.locator(".sign-sub")).to_contain_text("Shaft 1")
    themes = []
    for shaft, key in enumerate(["ArrowLeft", "ArrowRight", "ArrowLeft", None]):
        digs = 1 if shaft == 3 else 2
        for _ in range(digs):
            answer(page, page.evaluate(ANSWER_FOR, 4))
            expect(page.locator(".panel-reveal")).to_be_visible()
            next_dig(page)
        if key:
            page.locator(".panel-fork").wait_for(timeout=6000)
            expect(page.locator(".fork-btn")).to_have_count(2)
            names = page.locator(".fork-text b").all_inner_texts()
            assert len(set(names)) == 2, names
            themes.append(names[0] if key == "ArrowLeft" else names[1])
            take_fork(page, key)
            expect(page.locator(".sign-sub")).to_contain_text(f"Shaft {shaft + 2}")
            expect(page.locator(".dig-theme")).to_contain_text(themes[-1])
    ok(f"3 forks taken (L, R, L) through {', '.join(themes)}; each shaft shows its theme")
    page.locator(".results-panel").wait_for(timeout=6000)
    expect(page.locator(".route-map")).to_be_visible()
    expect(page.locator(".route-legend li")).to_have_count(4)
    page.wait_for_timeout(1700)
    page.screenshot(path=os.path.join(SHOTS, "desktop-tunnels-results.png"), full_page=True)
    page.click(".results-actions .btn-primary")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    assert clip.startswith("BEDROCK Tunnels #1"), clip
    assert clip.count("⬅️") == 2 and clip.count("➡️") == 1, clip
    ok("results show the route map; share text has 'Tunnels #1' and the turns")
    browser.close()


def resume_cases(p) -> None:
    print("\n[desktop] resume rules")
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    watch(page)
    open_title(page)
    start(page, "daily")
    answer(page, page.evaluate(ANSWER_FOR, 2))
    next_dig(page)
    expect(page.locator(".dig-no")).to_contain_text("Dig 2 of 7")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(600)
    expect(page.locator("[data-act=daily]")).to_contain_text("Dig 3 of 7")
    page.evaluate(LOAD_BANK)
    start(page, "daily")
    expect(page.locator(".dig-no")).to_contain_text("Dig 3 of 7")
    ok("reload during dig 2 → dig 2 caved in, resumes at dig 3")

    page.click("[aria-label='Back to title']")
    page.locator(".modal-confirm .btn-danger").click()
    page.wait_for_timeout(2600)
    page.evaluate(LOAD_BANK)
    start(page, "daily-tunnels")
    for _ in range(2):
        answer(page, page.evaluate(ANSWER_FOR, 3))
        next_dig(page)
    page.locator(".panel-fork").wait_for(timeout=6000)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(600)
    expect(page.locator("[data-act=daily-tunnels]")).to_contain_text("Waiting at a fork")
    page.click("[data-act=daily-tunnels]")
    page.locator(".panel-fork").wait_for(timeout=8000)
    ok("reload at a fork resumes at the same fork")
    browser.close()


def mobile_run(p) -> None:
    print("\n[mobile] layout")
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=3, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    watch(page)
    open_title(page, "/?date=2026-12-01")
    expect(page.locator("[data-act=daily]")).to_contain_text("#4")
    ok("dev date override works (#4 on 2026-12-01)")
    start(page, "practice-tunnels")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "horizontal scroll"
    for tier in [6, 6]:
        answer(page, page.evaluate(ANSWER_FOR, tier))
        next_dig(page)
    page.locator(".panel-fork").wait_for(timeout=6000)
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "horizontal scroll at fork"
    page.locator(".fork-right").click()
    page.locator(".panel-prompt").wait_for(timeout=8000)
    ok("practice tunnels on mobile: fork buttons work by tap, no horizontal scroll")
    browser.close()


with sync_playwright() as p:
    desktop_delve(p)
    desktop_tunnels(p)
    resume_cases(p)
    mobile_run(p)

print(f"\n{len(checks)} checks passed")
if errors:
    print("ERRORS:")
    for e in errors:
        print("  ", e)
    sys.exit(1)
print("no console/page errors")
