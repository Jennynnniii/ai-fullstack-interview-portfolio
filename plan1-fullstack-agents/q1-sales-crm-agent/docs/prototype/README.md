# UI 原型说明（阶段 2 · Gate 1）

## 启动命令

```bash
python3 -m http.server 3001 --directory /Users/jiani/AIcoding/q1-sales-crm-agent/docs/prototype
```

打开浏览器访问（支持底部切换栏及键盘 `←` / `→` 切换）：
- `http://localhost:3001/?variant=A`：**双栏证据联动工作台（推荐默认）** — 左栏转写稿高亮定位 + 右栏字段级 Diff 审批卡片
- `http://localhost:3001/?variant=B`：**聚焦表格 Diff 模式** — 全宽对比表，适合高密度快速扫描
- `http://localhost:3001/?variant=C`：**分步向导审核模式** — 先明确项、再推断/降级项、最后预览提交

## 设计规划（`frontend-design` 原则）
- **色彩**：冷静中性板岩底色 `#F8FAFC` + 白底 `#FFFFFF`，主文字 `#0F172A`，明确项翠绿 `#047857`，推断/降级琥珀 `#B45309`，冲突绯红 `#BE123C`，主操作深钴蓝 `#1E40AF`。
- **排版**：中文无衬线系统字体栈 + `tabular-nums` 等宽数字对齐金额、置信度与时间戳。
- **信息层级**：把最重要的安全信号（`explicit` vs `inferred` vs `已自动降级`）和「点击证据定位原文」放在第一视线。
