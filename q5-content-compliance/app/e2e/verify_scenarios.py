import os
import signal
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright

OUT_DIR = "/Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots"
os.makedirs(OUT_DIR, exist_ok=True)

APP_DIR = "/Users/jiani/AIcoding/q5-content-compliance/app"
PORT = "3015"
URL = f"http://localhost:{PORT}"

proc = subprocess.Popen(
    ["npx", "next", "start", "-p", PORT],
    cwd=APP_DIR,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    start_new_session=True,
)

def wait_ready(timeout=25):
    start = time.time()
    while time.time() - start < timeout:
        try:
            with urllib.request.urlopen(URL, timeout=2) as r:
                if r.status < 500:
                    return True
        except Exception:
            time.sleep(0.5)
    return False

try:
    if not wait_ready():
        raise RuntimeError("Server did not start on port 3005 in time")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1360, "height": 900})

        # 1. 空对话欢迎态（4 张快捷卡片）
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT_DIR, "01-empty-chat.png"), full_page=False)
        print("captured 01-empty-chat.png")

        # 2. 点击卡片 1 发送审查（红线与变体绕过）
        page.locator("button:has-text('1. 版本推广红线与绕过')").click()
        page.wait_for_selector("text=原文高亮预览", timeout=15000)
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT_DIR, "02-chat-redline.png"), full_page=True)
        print("captured 02-chat-redline.png")

        # 3. 新对话 -> 误报陷阱消歧并展开一行灰色折叠
        page.get_by_role("button", name="新对话").click()
        page.wait_for_timeout(300)
        page.locator("button:has-text('3. 误报陷阱消歧')").click()
        page.wait_for_selector("text=原文高亮预览", timeout=15000)
        exempt_btn = page.locator("button:has-text('已通过 L2 上下文消歧自动豁免')")
        if exempt_btn.count() > 0:
            exempt_btn.first.click()
            page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(OUT_DIR, "03-chat-disambiguated.png"), full_page=True)
        print("captured 03-chat-disambiguated.png")

        # 4. 打开调试菜单截图
        page.get_by_role("button", name="调试").click()
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(OUT_DIR, "04-debug-popover.png"), full_page=False)
        print("captured 04-debug-popover.png")

        # 5. /health 规则健康度页
        page.goto(f"{URL}/health", wait_until="networkidle")
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT_DIR, "05-health-dashboard.png"), full_page=True)
        print("captured 05-health-dashboard.png")

        # 6. /eval 渲染后的评测报告页
        page.goto(f"{URL}/eval", wait_until="networkidle")
        page.wait_for_timeout(600)
        page.screenshot(path=os.path.join(OUT_DIR, "06-eval-report.png"), full_page=True)
        print("captured 06-eval-report.png")

        browser.close()
finally:
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        proc.wait(timeout=5)
    except Exception:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            pass
