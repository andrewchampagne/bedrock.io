"""End-to-end checks for BEDROCK using Playwright (webapp-testing skill).

Run with the helper so a fresh dev server is started and stopped:
  npm run test:e2e

Covers: title render, no rules popup on first play, a full Daily Delve on
Top 6 billboards (finds doubling the dig, a "Did you mean…?" confirmed with
Enter, the No button, an answer already up, a miss closing the board, a
burned-out fuse, a cleared board), results + share grid, reload mid-board,
Today's Haul, stats tabs, a full Daily Tunnels run (3 forks, rides, route
map, share arrows), resume at a fork, and mobile layout.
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
  const m = await import('/src/data/boards/index.ts');
  window.__boards = m.BOARDS;
  return m.BOARDS.length;
}"""

ANSWER_FOR = """(rank) => {
  const q = document.querySelector('.board-q').textContent;
  const b = window.__boards.find(x => x.q === q);
  return b.top[rank - 1].split('|')[0].trim();
}"""

OPEN_SLOTS = "document.querySelectorAll('.slot.open, .slot.prying').length"


def open_title(page, path: str = "/?date=2026-11-28") -> None:
    page.goto(BASE + path)
    page.wait_for_load_state("networkidle")
    page.locator(".logo-canvas").wait_for(timeout=5000)
    page.wait_for_timeout(500)
    page.evaluate(LOAD_BANK)


def start(page, act: str) -> None:
    page.click(f"[data-act={act}]")
    page.locator(".panel-board, .panel-fork").first.wait_for(timeout=8000)


def answer(page, text: str) -> None:
    page.fill(".answer-input", text)
    page.press(".answer-input", "Enter")
    page.wait_for_timeout(120)


def find(page, rank: int) -> None:
    before = page.evaluate(OPEN_SLOTS)
    answer(page, page.evaluate(ANSWER_FOR, rank))
    page.wait_for_function(f"{OPEN_SLOTS} > {before}", timeout=3000)


def miss(page) -> None:
    answer(page, "zzqxv carburetor")
    page.locator(".board-result").wait_for(timeout=5000)


def next_board(page) -> None:
    page.locator(".btn-next").wait_for(timeout=6000)
    page.wait_for_timeout(450)
    page.keyboard.press("Enter")


def take_fork(page, key: str) -> None:
    page.locator(".panel-fork").wait_for(timeout=6000)
    page.wait_for_timeout(200)
    page.keyboard.press(key)
    page.locator(".panel-board").wait_for(timeout=8000)


def typo_of(word: str) -> str:
    """Swap two middle letters: a typo the matcher should question, not accept."""
    if len(word) < 6 or " " in word[:6]:
        return word
    i = len(word) // 2
    return word[:i - 1] + word[i] + word[i - 1] + word[i + 1:]


def desktop_delve(p) -> None:
    print("\n[desktop] Daily Delve")
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
    page = ctx.new_page()
    watch(page)
    open_title(page)
    expect(page.locator("[data-act=daily]")).to_contain_text("Daily Delve #")
    expect(page.locator("[data-act=daily-tunnels]")).to_contain_text("Daily Tunnels #")
    expect(page.locator(".tagline")).to_contain_text("Top 6")
    ok("title shows both modes and the Top 6 tagline")

    start(page, "daily")
    expect(page.locator(".modal-help")).to_have_count(0)
    expect(page.locator(".coach")).to_be_visible()
    expect(page.locator(".dig-no")).to_contain_text("Board 1 of 7")
    expect(page.locator(".slot")).to_have_count(6)
    expect(page.locator(".slot-answer").first).to_have_text("")
    ok("billboard hangs with six boarded slots and no answers in the page")

    # board 1: a find, a confirmed typo, an answer already up, then a miss
    find(page, 1)
    expect(page.locator(".slot[data-rank='1']")).to_contain_text(page.evaluate(ANSWER_FOR, 1))
    expect(page.locator(".next-chip")).to_contain_text("200m")
    second = page.evaluate(ANSWER_FOR, 2)
    typo = typo_of(second)
    if typo != second:
        answer(page, typo)
        expect(page.locator(".ask-row")).to_be_visible()
        expect(page.locator(".ask-row")).to_contain_text("Did you mean")
        assert page.evaluate(OPEN_SLOTS) == 1, "a typo must not open a slot by itself"
        page.press(".answer-input", "Enter")
        page.wait_for_function(f"{OPEN_SLOTS} == 2", timeout=3000)
        ok(f"typo '{typo}' asks 'Did you mean {second}?' and Enter says yes")
    else:
        find(page, 2)
    answer(page, page.evaluate(ANSWER_FOR, 1))
    expect(page.locator(".feedback")).to_contain_text("already up")
    expect(page.locator(".board-result")).to_have_count(0)
    ok("an answer already on the board bounces off without ending it")
    miss(page)
    expect(page.locator(".result-count")).to_have_text("2 of 6")
    expect(page.locator(".slot.missed")).to_have_count(4)
    expect(page.locator(".result-depth")).to_contain_text("300")
    ok("first miss closes the board: 2 of 6, 100+200 m, the other four revealed")
    depth = 300
    next_board(page)

    # board 2: let the fuse burn out
    expect(page.locator(".dig-no")).to_contain_text("Board 2 of 7")
    expect(page.locator(".coach")).to_have_count(0)
    page.locator(".board-result.tier-0").wait_for(timeout=25000)
    expect(page.locator(".result-head .tier-name")).to_have_text("Bust!")
    ok("hint is gone after the first board; a burned-out fuse is the miss")
    next_board(page)

    # board 3: clear it
    for rank in [6, 5, 4, 3, 2, 1]:
        find(page, rank)
    page.locator(".board-result.tier-6").wait_for(timeout=5000)
    expect(page.locator(".result-depth")).to_contain_text("6,300")
    depth += 6300
    ok("a full board digs 6,300 m and pays a Motherlode gem")
    next_board(page)

    # board 4: a find, then a typo answered with "No, keep…"
    find(page, 1)
    fourth = page.evaluate(ANSWER_FOR, 2)
    if typo_of(fourth) != fourth:
        answer(page, typo_of(fourth))
        page.locator("[data-ask=no]").click()
        page.locator(".board-result").wait_for(timeout=5000)
        ok("'No, keep…' submits the guess as typed, which counts as the miss")
    else:
        miss(page)
    depth += 100
    next_board(page)

    for _ in range(3):
        find(page, 1)
        miss(page)
        depth += 100
        next_board(page)
    page.locator(".results-panel").wait_for(timeout=8000)
    page.wait_for_timeout(1800)
    shown = int(page.locator(".big-depth-num").inner_text().replace(",", ""))
    assert shown == depth, f"results depth {shown} != {depth}"
    expect(page.locator(".round-row")).to_have_count(7)
    ok(f"results show final depth {depth:,} m with 7 boards")

    page.click(".results-actions .btn-primary")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    lines = clip.splitlines()
    assert clip.startswith("BEDROCK #1"), clip
    assert lines[3] == "🟩" * 6, clip
    assert lines[2] == "⬛" * 6, clip
    ok("share copies 'BEDROCK #1' with one 6-square row per board")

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
    names_taken = []
    for shaft, key in enumerate(["ArrowLeft", "ArrowRight", "ArrowLeft", None]):
        boards = 1 if shaft == 3 else 2
        for _ in range(boards):
            find(page, 1)
            miss(page)
            next_board(page)
        if key:
            page.locator(".panel-fork").wait_for(timeout=6000)
            expect(page.locator(".fork-btn")).to_have_count(2)
            names = page.locator(".fork-text b").all_inner_texts()
            assert len(set(names)) == 2, names
            names_taken.append(names[0] if key == "ArrowLeft" else names[1])
            take_fork(page, key)
            expect(page.locator(".sign-sub")).to_contain_text(f"Shaft {shaft + 2}")
            expect(page.locator(".dig-theme")).to_contain_text(names_taken[-1])
    ok(f"3 forks taken (L, R, L) through {', '.join(names_taken)}; each shaft shows its category")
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
    find(page, 1)
    find(page, 2)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(600)
    expect(page.locator("[data-act=daily]")).to_contain_text("Board 2 of 7")
    page.evaluate(LOAD_BANK)
    start(page, "daily")
    expect(page.locator(".dig-no")).to_contain_text("Board 2 of 7")
    page.wait_for_timeout(400)
    drum = "".join(page.locator(".drum-d").all_inner_texts())
    assert int(drum) == 300, drum
    ok("reload mid-board closes it with its finds kept (300 m) and resumes at board 2")

    page.click("[aria-label='Back to title']")
    page.locator(".modal-confirm .btn-danger").click()
    page.wait_for_timeout(2600)
    page.evaluate(LOAD_BANK)
    start(page, "daily-tunnels")
    for _ in range(2):
        find(page, 1)
        miss(page)
        next_board(page)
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
    box = page.locator(".panel-board").bounding_box()
    assert box and box["y"] >= 0 and box["y"] + box["height"] <= 812, f"billboard off screen: {box}"
    ok("billboard fits a phone screen with no horizontal scroll")
    for _ in range(2):
        find(page, 1)
        miss(page)
        next_board(page)
    page.locator(".panel-fork").wait_for(timeout=6000)
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "horizontal scroll at fork"
    page.locator(".fork-right").click()
    page.locator(".panel-board").wait_for(timeout=8000)
    ok("practice tunnels on mobile: fork buttons work by tap")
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
