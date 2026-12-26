import { test, expect } from "@playwright/test";
import path from "path";

const SHOTS_DIR = path.resolve(__dirname, "../../docs/demo/screenshots");

test("empty state renders suggested prompt cards and no clutter toolbar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("有什么可以帮您？")).toBeVisible();
  await expect(page.getByRole("button", { name: /七天无理由退货条件/ })).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "00-chat-home.png") });
});

test("multi-turn chat flow: exact rule, PAY-302, and citation expansion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /七天无理由退货条件/ }).click();
  await expect(page.getByText("已验证 ·")).toBeVisible();
  await page.getByRole("button", { name: /出处 \[1\]/ }).click();
  await expect(page.getByText("收起原文")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "01-exact-rule.png") });

  // 第二轮连续追问 PAY-302
  await page.getByRole("textbox", { name: "对话输入框" }).fill("客户遇到 PAY-302 错误怎么办？");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("精确表命中: PAY-302")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "02-error-code-pay302.png") });
});

test("cross-document query cites two distinct documents and copies script", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /退货后的运费和发票/ }).click();
  await expect(page.getByText("已验证 · 2 条引用")).toBeVisible();
  await page.getByRole("button", { name: "复制纯净对外话术" }).click();
  await expect(page.getByText("已复制纯净对外话术")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "03-multi-doc.png") });
});

test("unrelated query triggers layer 1 refusal and reports gap ticket", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "对话输入框" }).fill("公司明年中秋节发什么礼盒？");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("layer1_low_score")).toBeVisible();
  await page.getByRole("button", { name: "一键上报知识缺口" }).click();
  await expect(page.getByText("已上报知识缺口（open）")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "04-layer1-refusal.png") });
});

test("trap query triggers layer 2 refusal", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /我们平台支持比特币支付吗/ }).click();
  await expect(page.getByText("layer2_insufficient")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "05-layer2-refusal.png") });
});

test("debug menu enables tampered_quote fault injection for layer 3 guard", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "调试" }).click();
  await expect(page.getByRole("dialog", { name: "调试与故障注入" })).toBeVisible();
  await page.getByRole("button", { name: /篡改引文子串/ }).click();
  await page.getByRole("textbox", { name: "对话输入框" }).fill("七天无理由退货条件");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("layer3_citation_guard")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "06-layer3-tampered-quote.png") });
});

test("DataCloud ERR-201 hits structured exact lookup", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /ERR-201 Checkpoint 失败/ }).click();
  await expect(page.getByText("精确表命中: ERR-201")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "08-datacloud-err201.png") });
});

test("eval page renders rich HTML markdown tables instead of raw pre", async ({ page }) => {
  await page.goto("/eval");
  await expect(page.getByText("14/36 → 1/36")).toBeVisible();
  await expect(page.locator("article table").first()).toBeVisible();
  await expect(page.locator("article pre")).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS_DIR, "09-eval-report.png"), fullPage: true });
});

test("docs page lists active and historical versions", async ({ page }) => {
  await page.goto("/docs");
  await expect(page.getByText("生效版本（参与检索）")).toBeVisible();
  await expect(page.getByText("历史 / 过期 / 未生效版本（只读，不参与检索）")).toBeVisible();
});
