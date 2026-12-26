import type { FaultMode } from "./schemas";

export interface DemoScenario {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly channel: string;
  readonly content: string;
  readonly aiOffline: boolean;
  readonly faultMode: FaultMode;
  readonly proves: string;
}

/**
 * 脱敏后的 B 端社群运营与版本上线公告演示场景（虚构平台「星云数智平台 DataCloud」）。
 * 严禁出现真实公司名、内部产品名、人名或链接。
 */
export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    key: "redline",
    label: "1. 版本推广红线与绕过",
    title: "星云数智平台 DataCloud v4.2 升级推广稿",
    channel: "客户社群",
    content:
      "星云数智平台 DataCloud v4.2 重磅上线！全新湖仓同步引擎堪称行 业 第 一，承诺核心链路 100% 零 故 障运行，欢迎立即升级体验。",
    aiOffline: false,
    faultMode: "none",
    proves: "证明归一化识别空格绕过（行 业 第 一、100% 零 故 障）、原文精确高亮与硬红线阻断发布。",
  },
  {
    key: "semantic",
    label: "2. 隐晦夸大与社群焦虑",
    title: "DataCloud 离线调度优化社群话术",
    channel: "运营社群",
    content:
      "升级星云数智平台 DataCloud 新调度器后任务速度几乎轻松翻十倍，几乎不用运维，再不升级就落后了，老版本千万别再用了！",
    aiOffline: false,
    faultMode: "none",
    proves: "证明 L2 语义审查能发现无违禁词的隐晦性能夸大与焦虑营销，且 warn/suggest 不卡发布。",
  },
  {
    key: "trap",
    label: "3. 误报陷阱消歧",
    title: "DataCloud 架构实践与品牌准则说明",
    channel: "技术公众号",
    content:
      "在星云数智平台 DataCloud 团队准则中，我们从不自称行业第一，更重视稳定性与可观测性。本期解读对比了《最佳架构实践》白皮书中的治理方法。",
    aiOffline: false,
    faultMode: "none",
    proves: "证明否定语境（从不自称行业第一）与白皮书专有名词（《最佳架构实践》）经 L2 消歧后折叠豁免。",
  },
  {
    key: "clean",
    label: "4. 合规版本更新公告",
    title: "星云数智平台 DataCloud v4.2.1 维护公告",
    channel: "控制台公告",
    content:
      "星云数智平台 DataCloud v4.2.1 已完成灰度发布，本期优化了实时作业日志检索速度，修复了多表关联预览时的分页异常。详细变更说明与回滚步骤请查阅产品帮助文档。",
    aiOffline: false,
    faultMode: "none",
    proves: "证明规范合规的版本更新公告零误报，直接绿灯放行。",
  },
  {
    key: "offline",
    label: "5. AI 离线兜底",
    title: "DataCloud 紧急变更通知草稿",
    channel: "值班群公告",
    content:
      "星云数智平台 DataCloud 灾备切换演练支持 100% 零 故 障运行，堪称行 业 第 一 的容灾方案，请各团队及时切换。",
    aiOffline: true,
    faultMode: "offline",
    proves: "证明硬约束 1：AI 离线时系统 fail-closed，硬红线与绕过写法依然被 L1 独立拦截。",
  },
];
