# UI 原型设计与方案记录

## 设计计划（frontend-design）

- **色彩系统（工程审查室，冷静克制、双轨门禁语义清晰）**：
  - 画布背景：`#F6F8FA`（清爽浅灰，避免暗黑荧光风和奶油暖色）
  - 表面卡片：`#FFFFFF`（搭配 `#D8DEE4` 细边框，几乎无阴影）
  - 主文字 / 次文字：`#1F2328` / `#59636E`
  - Security Gate 通过（Pass）：`#1A7F37`（配底 `#DAFBE1`）
  - Security Gate 阻断（Block）：`#CF222E`（配底 `#FFEBE9`）
  - Break-Glass 已豁免（Waived）：`#4B39B5`（配底 `#F1EEFF`）
  - AI Review 降级/建议（Advisory）：`#9A6700`（配底 `#FFF8C5`）
- **排版**：
  - 正文/UI：系统无衬线栈（`-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif`）
  - 代码与 Diff：`"JetBrains Mono", ui-monospace, SFMono-Regular, monospace`
- **布局原则**：
  - 一眼看清“双轨门禁结论 + 合并按钮状态”是整个工作台的唯一视觉重心。
  - 不用装饰性 eyebrow 或模板化大字报指标卡，所有边界和徽章都直接编码领域状态。

## 3 个结构差异化原型方案（`/prototype?variant=A|B|C`）

- **A — Split Workbench（经典双栏工作台）**：顶部场景切换 + 双轨状态栏；左侧 PR 描述与 Diff，右侧审查建议、安全发现与 Trace 抽屉。
- **B — Gate-First Triage Rail（门禁优先分诊台）**：最左侧窄栏固定显示所有场景与门禁状态，主区顶部放放大版双轨门禁判决横幅，下方按 Tab 切换「安全门禁 / PR 描述 / AI 建议 / Trace」。
- **C — Diff-Centric Stream（代码流内联视图）**：全宽聚焦代码 Diff，把 AI 评论与安全发现以内联卡片的形式直接挂在对应变更行下方，底部固定悬浮合并操作栏。

## 差异化自查
- 三种方案在导航结构、信息密度和主交互路径上完全不同，而不是只换颜色。
- 已包含可切换的 `?variant=` 参数和键盘 `←` / `→` 切换，底部悬浮条仅在非生产原型模式下显示。
