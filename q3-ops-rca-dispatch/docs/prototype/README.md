# UI 原型说明（docs/prototype/README.md）

本目录为阶段 2 Gate 1 的**可丢弃独立原型**（Sub-shape B：在 `app/` 尚未初始化时用于快速确认布局与交互）。

## 启动方式

```bash
# 方式 1：直接用浏览器打开
open docs/prototype/index.html

# 方式 2：启动本地静态服务
python3 -m http.server 3099 --directory docs/prototype
# 访问 http://localhost:3099/?variant=A  （可切换 A / B / C）
```

## 3 个结构截然不同的变体

使用页面底部悬浮切换栏或键盘 `←` / `→` 方向键切换：
- **Variant A（经典三栏指挥台）**：左工单队列 | 中 Fast Path 分派 + RCA 假设 | 右降噪日志窗口（点击 `log_id` 联动高亮）。
- **Variant B（双栏分屏 · 证据优先）**：左快慢通道时间轴 + 假设卡片 | 右全高宽幅日志检索面板。
- **Variant C（高密度列表 + 底部抽屉）**：顶部高密度工单表（突出 `dispatch_ms`、合并数、守卫剔除数）+ 底部双栏详情抽屉。

> 验证通过后，正式页面将在阶段 3 使用 `Next.js + Tailwind` 重新实现，此原型仅保留结论。
