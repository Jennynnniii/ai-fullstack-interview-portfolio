import os
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = "http://localhost:3003"
OUT_DIR = Path(__file__).resolve().parents[2] / "docs" / "demo" / "screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def wait_for_rca_text(page, text_list, timeout_ms=20000):
    joined = " || ".join([f"t.includes({t!r})" for t in text_list])
    page.wait_for_function(f"() => {{ const t = document.body.innerText; return {joined}; }}", timeout=timeout_ms)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})

        # 1. 空对话首屏（极简顶栏 + 3 张快捷卡片 + 底部输入框）
        page.goto(BASE_URL, wait_until="domcontentloaded")
        page.wait_for_selector("text=发送告警或粘贴报错日志", timeout=15000)
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT_DIR / "01-chat-empty-home.png"), full_page=False)

        # 2. P0 Spark OOM 对话流 + 点击证据胶囊弹出日志抽屉高亮
        page.get_by_role("button", name="离线核心基线作业延迟 +48m").click()
        wait_for_rca_text(page, ["已完成 · 证据已校验"])
        page.wait_for_timeout(500)
        page.get_by_role("button", name="log-dc-1004").first.click()
        page.wait_for_selector("text=降噪日志证据上下文", timeout=10000)
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT_DIR / "02-chat-p0-spark-drawer.png"), full_page=False)
        page.get_by_role("button", name="关闭").click()

        # 3. 新对话 -> P2 平台偶发报错（诚实降级 + 诊断三要素）
        page.get_by_role("button", name="新对话").click()
        page.wait_for_selector("text=开发中心偶发报错", timeout=10000)
        page.get_by_role("button", name="开发中心偶发报错").click()
        wait_for_rca_text(page, ["证据不足 · 已诚实降级"])
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT_DIR / "03-chat-p2-degraded.png"), full_page=False)

        # 4. 新对话 -> 打开调试切换 AI 慢 10s -> 触发 P0 证明 Fast Path 秒回
        page.get_by_role("button", name="新对话").click()
        page.get_by_role("button", name="调试").click()
        page.get_by_role("button", name="模拟超慢 10s").click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="离线核心基线作业延迟 +48m").click()
        page.wait_for_selector("text=Fast Path 分派回执", timeout=10000)
        page.wait_for_timeout(700)
        page.screenshot(path=str(OUT_DIR / "04-chat-debug-slow-p0.png"), full_page=False)

        # 5. 结构化 /eval 评测报告页（零 <pre>）
        page.goto(f"{BASE_URL}/eval", wait_until="domcontentloaded")
        page.wait_for_selector("text=Dev 评测集", timeout=10000)
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT_DIR / "05-eval-report.png"), full_page=True)

        # 恢复正常模式
        page.goto(BASE_URL, wait_until="domcontentloaded")
        page.get_by_role("button", name="调试").click()
        page.get_by_role("button", name="重置数据").click()
        page.wait_for_timeout(400)

        browser.close()
    print(f"Screenshots saved to {OUT_DIR}:", sorted(os.listdir(OUT_DIR)))


if __name__ == "__main__":
    main()
