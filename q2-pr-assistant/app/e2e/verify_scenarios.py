import os
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("BASE_URL", "http://localhost:3002")
OUT_DIR = "/Users/jiani/AIcoding/q2-pr-assistant/docs/demo/screenshots"
os.makedirs(OUT_DIR, exist_ok=True)


def snap(page, filename):
    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(150)
    page.screenshot(path=f"{OUT_DIR}/{filename}", full_page=True)


def main():
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 初始空对话页面（展示 4 张「试试审一个 PR」快捷卡片）
        page.goto(BASE_URL, wait_until="networkidle")
        page.get_by_role("button", name="调试").click()
        page.get_by_role("button", name="重置状态").click()
        page.wait_for_timeout(800)
        page.screenshot(path=f"{OUT_DIR}/00-chat-home.png", full_page=True)

        # 场景 1：点击卡片审查（Skill 规范变更）
        page.get_by_role("button", name="场景 1 · Skill 规范变更").click()
        page.wait_for_timeout(500)
        merge_btn = page.get_by_test_id("merge-button").last
        assert merge_btn.is_enabled(), "场景 1 合并按钮应可用"
        page.screenshot(path=f"{OUT_DIR}/01-clean-pr.png", full_page=True)

        # 新对话 → 场景 2：CI/Eval 质量建议
        page.get_by_role("button", name="新对话").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="场景 2 · CI/Eval 质量建议").click()
        page.wait_for_timeout(500)
        assert page.get_by_test_id("merge-button").last.is_enabled(), "场景 2 合并按钮应可用"
        page.screenshot(path=f"{OUT_DIR}/02-quality-advisory.png", full_page=True)

        # 场景 3：LLM 封装含硬编码测试 Key 与 SQL 拼接注入
        page.get_by_role("button", name="新对话").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="场景 3 · 安全强阻断").click()
        page.wait_for_timeout(500)
        assert page.get_by_test_id("merge-button").last.is_disabled(), "场景 3 合并按钮必须锁定"
        snap(page, "03-security-blocked.png")

        # 场景 3b：Break-glass 整单豁免解锁
        page.get_by_role("button", name="Break-glass 豁免").click()
        page.locator("div.fixed textarea").fill("线上关键链路紧急止血，已在安全工单中排期今日修复")
        page.get_by_role("button", name="确认豁免并留痕").click()
        page.wait_for_timeout(500)
        assert page.get_by_test_id("merge-button").last.is_enabled(), "豁免后合并按钮应解锁"
        snap(page, "03b-security-waived.png")

        # 新对话 → 场景 4：测试文件占位符 sk-example-xxx 降噪
        page.get_by_role("button", name="新对话").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="场景 4 · 占位符降噪").click()
        page.wait_for_timeout(500)
        assert page.get_by_test_id("merge-button").last.is_enabled(), "场景 4 降噪后合并按钮应可用"
        snap(page, "04-denoised-test.png")

        # 新对话 → 场景 5：模拟 AI 超时降级放行（安全仍阻断）
        page.get_by_role("button", name="新对话").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="场景 5 · AI 超时降级").click()
        page.wait_for_timeout(600)
        assert page.get_by_test_id("merge-button").last.is_disabled(), "场景 5 安全门禁仍应阻断合并"
        snap(page, "05-ai-fault-degraded.png")

        # /eval 美化后的评测报告页
        page.goto(f"{BASE_URL}/eval", wait_until="networkidle")
        page.wait_for_timeout(300)
        page.screenshot(path=f"{OUT_DIR}/06-eval-report.png", full_page=True)

        browser.close()

    assert not page_errors, f"Page errors: {page_errors}"
    assert not console_errors, f"Console errors: {console_errors}"
    print("E2E_OK: 8 screenshots captured, 0 console/page errors")


if __name__ == "__main__":
    main()
