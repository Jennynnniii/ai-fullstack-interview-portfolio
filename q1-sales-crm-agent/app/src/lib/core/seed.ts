import type { Opportunity, TranscriptSegment } from '@/lib/core/schema';

export interface PresetScenario {
  id: string;
  title: string;
  badge: string;
  description: string;
  proves_constraint: string;
  opportunity_id: string;
  transcript: TranscriptSegment[];
  concurrent_edit_hint?: {
    field_key: string;
    field_label: string;
    new_value: string;
    actor: string;
    note: string;
  };
}

/**
 * 脱敏演示种子数据：统一使用虚构品牌「星途智行 / A城示范中心」，
 * 不包含任何真实公司名、门店名、人名或内部链接。
 * 保持内部 opportunity id 不变，确保与 dev/holdout 评测集完全隔离。
 */
export const SEED_OPPORTUNITIES: Opportunity[] = [
  {
    id: 'opp-east-data-01',
    name: 'A城示范中心 · 线索 X7-2041（本周重点线索）',
    account_name: '星途智行 · A城示范中心',
    fields: {
      amount: '30 万',
      stage: '方案评估',
      close_date: 'Q2',
      decision_maker: '待确认',
      competitor: '未填写',
      'next_step.next_step': '等待客户完成试驾反馈',
      budget_status: '未确认',
      risk_notes: '无',
    },
    field_versions: {
      amount: 1,
      stage: 1,
      close_date: 1,
      decision_maker: 1,
      competitor: 1,
      'next_step.next_step': 1,
      budget_status: 1,
      risk_notes: 1,
    },
    updated_at: '2026-12-26T09:00:00.000Z',
  },
  {
    id: 'opp-west-retail-02',
    name: 'A城示范中心 · 线索 S5-1088（首次到店）',
    account_name: '星途智行 · A城示范中心',
    fields: {
      amount: '未填写',
      stage: '初步接洽',
      close_date: '未填写',
      decision_maker: '待确认',
      competitor: '未填写',
      'next_step.next_step': '安排首次到店接待与试驾邀约',
      budget_status: '未知',
      risk_notes: '无',
    },
    field_versions: {
      amount: 1,
      stage: 1,
      close_date: 1,
      decision_maker: 1,
      competitor: 1,
      'next_step.next_step': 1,
      budget_status: 1,
      risk_notes: 1,
    },
    updated_at: '2026-12-26T09:00:00.000Z',
  },
  {
    id: 'opp-north-fin-03',
    name: 'A城示范中心 · 线索 X9-3019（大客户重点线索）',
    account_name: '星途智行 · A城示范中心',
    fields: {
      amount: '35 万',
      stage: '方案评估',
      close_date: 'Q1',
      decision_maker: '赵总（采购负责人）',
      competitor: '未填写',
      'next_step.next_step': '发送大客户金融方案报价单',
      budget_status: '已立项',
      risk_notes: '无',
    },
    field_versions: {
      amount: 2,
      stage: 2,
      close_date: 1,
      decision_maker: 1,
      competitor: 1,
      'next_step.next_step': 1,
      budget_status: 1,
      risk_notes: 1,
    },
    updated_at: '2026-12-26T09:30:00.000Z',
  },
];

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'scenario-1-standard',
    title: '试驾后推进锁单',
    badge: '明确项为主',
    description: '客户在试驾后明确确认购车预算、金融方案意向、家庭决策人、竞品对比及锁单沟通时间，适合体验「一键采纳明确项」。',
    proves_constraint: '硬约束 1 & 2：AI 仅生成提案，explicit 原文可高亮定位',
    opportunity_id: 'opp-east-data-01',
    transcript: [
      { id: 's1-t1', speaker: '林顾问（A城示范中心）', timestamp: '00:22', text: '陈女士，感谢今天完成星途智行 X7 四驱版试驾，想跟您确认一下购车预算和金融方案意向。' },
      { id: 's1-t2', speaker: '陈女士（客户）', timestamp: '01:10', text: '试驾体验很满意，购车预算定在 32 万以内，考虑走 3 年低息金融方案，Q1 结束前必须完成锁单签约。' },
      { id: 's1-t3', speaker: '陈女士（客户）', timestamp: '02:18', text: '另外家里购车最终由总经理身份的先生拍板，我已经发视频给他确认过了。' },
      { id: 's1-t4', speaker: '林顾问（A城示范中心）', timestamp: '02:55', text: '明白，下周六下午两点我这边拉交付专员一起对齐锁单权益和交车排期会议。' },
      { id: 's1-t5', speaker: '陈女士（客户）', timestamp: '03:30', text: '我们目前也在看海岚汽车，但综合来看更倾向星途智行的空间和续航方案。' },
    ],
  },
  {
    id: 'scenario-2-vague-first-visit',
    title: '首次到店模糊摸底',
    badge: '推断占比高',
    description: '客户首次到店，购车预算、置换补贴和提车时间均含模糊表达，用于验证 explicit 与 inferred 的区分及置信度提示。',
    proves_constraint: '硬约束 2：模糊估算显式标为 inferred，避免误导门店伙伴',
    opportunity_id: 'opp-west-retail-02',
    transcript: [
      { id: 's2-t1', speaker: '苏顾问（A城示范中心）', timestamp: '00:35', text: '欢迎首次拜访 A城示范中心，今天主要想初步了解您的用车场景和置换需求。' },
      { id: 's2-t2', speaker: '周先生（客户）', timestamp: '02:40', text: '还没完全定下来，购车预算大概 28 万左右，看后面旧车置换补贴情况。' },
      { id: 's2-t3', speaker: '周先生（客户）', timestamp: '04:15', text: '如果家里商量顺利，可能争取下个月底落地签约提车。' },
      { id: 's2-t4', speaker: '苏顾问（A城示范中心）', timestamp: '05:05', text: '好的，下周二看情况再安排一次深度试驾邀约，我也会同步准备金融月供测算表。' },
    ],
  },
  {
    id: 'scenario-3-concurrent-conflict',
    title: '门店并发跟进冲突',
    badge: '409 乐观锁',
    description: '审核提案期间，另一位门店顾问已更新该线索预算/报价；提交时触发字段级 409 冲突拦截，由人工逐条裁决保留线上值或强制覆盖。',
    proves_constraint: '硬约束 3：人工裁决与并发冲突保护，防止静默覆盖同事跟进记录',
    opportunity_id: 'opp-north-fin-03',
    transcript: [
      { id: 's3-t1', speaker: '顾顾问（A城示范中心）', timestamp: '01:05', text: '赵总，本次星途智行 X9 旗舰版的正式报价确认按 38 万走，Q1 内必须完成签约。' },
      { id: 's3-t2', speaker: '赵总（客户）', timestamp: '02:30', text: '可以，我们已经进入商务谈判阶段，另外也在对比云帆汽车，但优先推进星途智行。' },
      { id: 's3-t3', speaker: '顾顾问（A城示范中心）', timestamp: '03:45', text: '下周三我安排一次合同与交付排期评审会，请您和车队管理员一起参加。' },
    ],
    concurrent_edit_hint: {
      field_key: 'amount',
      field_label: '预计金额',
      new_value: '36 万',
      actor: '门店值班伙伴（同事）',
      note: '审核期间，另一位门店顾问已将预算/报价从 35 万修改为 36 万（模拟并发修改）',
    },
  },
];
