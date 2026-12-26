export type TicketCategoryId =
  | "product_usage"
  | "platform_troubleshoot"
  | "dw_oncall_incident"
  | "data_engine";

export interface TicketCategoryMeta {
  id: TicketCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

/**
 * 星云数智平台（DataCloud）四类工单分类结构（已脱敏，不含任何内部链接或敏感信息）。
 */
export const TICKET_CATEGORIES: TicketCategoryMeta[] = [
  {
    id: "product_usage",
    label: "产品使用 | 需求收集",
    shortLabel: "产品使用|需求",
    description: "平台功能咨询、操作指引、新需求反馈",
  },
  {
    id: "platform_troubleshoot",
    label: "平台问题排查",
    shortLabel: "平台排查",
    description: "作业运行错误、开发中心 IDE 异常、权限与配置问题",
  },
  {
    id: "dw_oncall_incident",
    label: "数仓值班故障",
    shortLabel: "数仓值班故障",
    description: "离线核心基线延迟、数据缺失/异常、影响下游的紧急故障",
  },
  {
    id: "data_engine",
    label: "底层能力 | 数据引擎",
    shortLabel: "数据引擎",
    description: "Flink / Spark / StarRocks 引擎层故障、资源与参数问题",
  },
];

export const DIAGNOSTIC_TRIAD = [
  { key: "description", label: "问题描述", hint: "复现步骤、异常现象、是否影响下游报表" },
  { key: "screenshot", label: "页面截图", hint: "包含地址栏、报错弹窗或实例列表状态截图" },
  { key: "task_link", label: "任务链接", hint: "DataCloud 作业/实例 ID 或日志详情页链接" },
] as const;

export function classifyIncidentCategory(input: {
  service: string;
  alert_type: string;
  severity: "P0" | "P1" | "P2";
}): TicketCategoryMeta {
  const s = input.service.toLowerCase();
  const t = input.alert_type.toLowerCase();

  if (
    s.includes("flink") ||
    s.includes("spark") ||
    s.includes("starrocks") ||
    t.includes("checkpoint") ||
    t.includes("oom") ||
    t.includes("pool_exhausted")
  ) {
    if (t.includes("baseline") || (s.includes("spark-batch") && input.severity === "P0")) {
      return TICKET_CATEGORIES[2]!;
    }
    return TICKET_CATEGORIES[3]!;
  }

  if (input.severity === "P0" || t.includes("baseline") || t.includes("data_delay")) {
    return TICKET_CATEGORIES[2]!;
  }

  if (t.includes("usage") || t.includes("consult") || t.includes("feature")) {
    return TICKET_CATEGORIES[0]!;
  }

  return TICKET_CATEGORIES[1]!;
}
