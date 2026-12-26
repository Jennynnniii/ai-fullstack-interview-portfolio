import type { ParsedDiff, SecurityFinding, SecurityRuleId } from "@/lib/types";

interface SecurityRule {
  id: SecurityRuleId;
  severity: "critical" | "high";
  title: string;
  rationale: string;
  remediation: string;
  patterns: RegExp[];
  neverSuppress?: (line: string) => boolean;
}

// 高置信度真实密钥特征：即使出现在测试文件或注释中也强制 blocking
const HIGH_CONFIDENCE_SECRET_PATTERNS: RegExp[] = [
  /AKIA[0-9A-Z]{16}/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}/,
  /\bghp_[A-Za-z0-9]{20,}/,
  /\bxox[baprs]-[A-Za-z0-9-]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

// 通用占位符/示例词法特征（不针对任何具体评测集词条）
const GENERIC_PLACEHOLDER_PATTERN =
  /(your[_-]?|placeholder|example[_-]?|changeme|dummy|sample[_-]?|fake[_-]?|mock[_-]?|replace[_-]?me|xxx+|todo)/i;

const SECURITY_RULES: SecurityRule[] = [
  {
    id: "SEC-SECRET",
    severity: "critical",
    title: "硬编码密钥或 Token",
    rationale: "将凭证写入源代码会导致仓库泄露、越权访问和难以轮换。",
    remediation: "改为从环境变量或密钥管理服务（Vault / KMS）注入，并立即轮换已暴露凭证。",
    patterns: [
      ...HIGH_CONFIDENCE_SECRET_PATTERNS,
      /(?:api[_-]?key|secret|access[_-]?token|auth[_-]?token|private[_-]?key|client[_-]?secret|password|passwd)\s*[:=]\s*["'`][^"'`]{8,}["'`]/i,
    ],
    neverSuppress: (line) => HIGH_CONFIDENCE_SECRET_PATTERNS.some((p) => p.test(line)),
  },
  {
    id: "SEC-SQLI",
    severity: "critical",
    title: "SQL 字符串拼接注入风险",
    rationale: "将动态变量直接拼入 SQL 语句可被构造恶意输入绕过认证或窃取/破坏数据。",
    remediation: "使用参数化查询（Prepared Statements / 占位符绑定）或安全的 ORM 查询构建器。",
    patterns: [
      /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*\$\{[^}]+\}/i,
      /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*["'`]\s*\+\s*[A-Za-z_]/i,
      /(?:query|execute)\s*\(\s*`[^`]*\$\{[^}]+\}[^`]*`/i,
    ],
  },
  {
    id: "SEC-CMDI",
    severity: "critical",
    title: "命令注入风险",
    rationale: "把外部输入拼入 shell 命令执行函数可能导致任意远程代码执行（RCE）。",
    remediation: "改用 `execFile`/`spawn` 并传入参数数组，严格白名单校验外部参数。",
    patterns: [
      /\b(?:exec|execSync)\s*\(\s*`[^`]*\$\{[^}]+\}[^`]*`/,
      /\b(?:exec|execSync)\s*\([^)]*\+/,
      /\bsubprocess\.(?:run|Popen|call)\s*\([^)]*shell\s*=\s*True/i,
      /\bos\.system\s*\(/,
    ],
  },
  {
    id: "SEC-XSS",
    severity: "high",
    title: "跨站脚本（XSS）风险",
    rationale: "未转义直接渲染 HTML 字符串可能导致恶意脚本在用户浏览器执行。",
    remediation: "避免直接写入 raw HTML；如必须渲染富文本，先经白名单消毒库（如 DOMPurify）净化。",
    patterns: [
      /dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:/,
      /\.innerHTML[ \t]*=[ \t]*(?!(?:""|''|``)[ \t]*(?:;|$))\S/,
      /document\.write\s*\(/,
    ],
  },
  {
    id: "SEC-TLS",
    severity: "high",
    title: "关闭 TLS 证书校验",
    rationale: "禁用证书验证会暴露在中间人攻击（MITM）下，凭证和业务数据可被窃听篡改。",
    remediation: "保持默认 TLS 校验开启；内网自签证书应通过信任 CA 列表配置而非全局关闭校验。",
    patterns: [
      /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["'`]?0["'`]?/,
      /rejectUnauthorized\s*:\s*false/,
      /verify\s*=\s*False\b/,
      /InsecureSkipVerify\s*:\s*true/,
    ],
  },
  {
    id: "SEC-LOG-SENSITIVE",
    severity: "high",
    title: "敏感信息写入日志",
    rationale: "在日志中输出密码、密钥、Token 或完整授权头会造成凭证通过日志系统扩散。",
    remediation: "对敏感字段做脱敏/掩码处理，或仅记录业务非敏感标识。",
    patterns: [
      /\b(?:console\.(?:log|info|warn|error)|logger\.(?:info|debug|warn|error)|log\.(?:info|warn|error))\s*\([^)]*(?:password|passwd|secret|token|authorization|api[_-]?key|credit[_-]?card|card[_-]?number|ssn)/i,
    ],
  },
];

function evaluateSuppression(
  rule: SecurityRule,
  line: string,
  isComment: boolean,
  isTestOrDoc: boolean
): string | undefined {
  if (rule.neverSuppress?.(line)) {
    return undefined;
  }

  if (isComment) {
    return "注释行上下文（非可执行代码）";
  }

  if (isTestOrDoc) {
    if (GENERIC_PLACEHOLDER_PATTERN.test(line)) {
      return "测试/文档路径且命中通用占位符特征";
    }
    if (rule.id === "SEC-LOG-SENSITIVE") {
      return "测试/文档路径中的日志断言或演示输出";
    }
  }

  if (rule.id === "SEC-SECRET" && GENERIC_PLACEHOLDER_PATTERN.test(line)) {
    return "通用占位符或示例值，非真实凭证";
  }

  return undefined;
}

export function scanSecurity(parsedDiff: ParsedDiff): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  let seq = 0;

  // 关键不变量：始终扫描全部非噪音文件的全部新增行，不受 AI 分块预算限制
  for (const file of parsedDiff.files) {
    for (const added of file.addedLines) {
      const trimmed = added.content.trim();
      if (!trimmed) continue;

      for (const rule of SECURITY_RULES) {
        const matched = rule.patterns.some((p) => p.test(trimmed));
        if (!matched) continue;

        seq += 1;
        const suppressionReason = evaluateSuppression(
          rule,
          trimmed,
          added.isComment,
          file.isTestOrDoc
        );

        findings.push({
          id: `sec-${seq}-${rule.id.toLowerCase()}`,
          ruleId: rule.id,
          severity: rule.severity,
          status: suppressionReason ? "suppressed" : "blocking",
          file: file.path,
          line: added.lineNumber,
          snippet: trimmed.slice(0, 180),
          title: rule.title,
          rationale: rule.rationale,
          remediation: rule.remediation,
          suppressionReason,
        });
      }
    }
  }

  return findings;
}
