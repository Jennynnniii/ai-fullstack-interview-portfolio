import os
from playwright.sync_api import sync_playwright

OUT_DIR = "/Users/jiani/AIcoding/q1-sales-crm-agent/docs/demo/screenshots"
os.makedirs(OUT_DIR, exist_ok=True)
BASE = "http://localhost:3001"

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE, wait_until="networkidle")

        # 0. 空状态（3 张快捷卡片）
        page.screenshot(path=os.path.join(OUT_DIR, "00-chat-empty.png"), full_page=False)

        # 1. 点击「试驾后推进锁单」快捷卡片 -> 发送 -> 一键采纳明确项 -> 展开证据原文
        page.get_by_role("button", name="试驾后推进锁单").click()
        page.get_by_role("button", name="发送").click()
        page.wait_for_selector("button:has-text('一键采纳明确项')")
        page.get_by_role("button", name="一键采纳明确项").click()
        page.wait_for_timeout(300)
        page.locator("button:has-text('点击展开原文')").first.click()
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "01-standard-meeting.png"), full_page=True)

        # 2. 调试抽屉启用 fake_explicit -> 新对话 -> 首次到店模糊摸底 -> 自动降级
        page.get_by_role("button", name="调试").click()
        page.locator("select[aria-label='故障开关']").select_option("fake_explicit")
        page.get_by_role("button", name="关闭").click()
        page.get_by_role("button", name="新对话").click()
        page.get_by_role("button", name="首次到店模糊摸底").click()
        page.get_by_role("button", name="发送").click()
        page.wait_for_selector("text=已自动降级")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "02-vague-and-downgrade.png"), full_page=True)

        # 恢复故障开关
        page.get_by_role("button", name="调试").click()
        page.locator("select[aria-label='故障开关']").select_option("none")
        page.get_by_role("button", name="关闭").click()

        # 3. 并发冲突 409 卡片内嵌裁决
        page.get_by_role("button", name="新对话").click()
        page.get_by_role("button", name="门店并发跟进冲突").click()
        page.get_by_role("button", name="发送").click()
        page.wait_for_selector("button:has-text('一键采纳明确项')")
        page.get_by_role("button", name="一键采纳明确项").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="调试").click()
        page.get_by_role("button", name="模拟同事并发修改 CRM").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="关闭").click()
        page.get_by_role("button", name="确认写入 CRM").click()
        page.wait_for_selector("text=检测到 409 乐观锁冲突")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "03-optimistic-lock-conflict.png"), full_page=True)

        # 4. 结构化评测报告页
        page.goto(f"{BASE}/eval", wait_until="networkidle")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "04-eval-report.png"), full_page=True)

        browser.close()
        print("Chat-first E2E screenshots saved to", OUT_DIR)

if __name__ == "__main__":
    main()
