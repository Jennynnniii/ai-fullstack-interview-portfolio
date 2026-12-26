import type { AddedLine, DiffChunk, DiffFile, ParsedDiff, RiskTier } from "@/lib/types";

const NOISE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock)$/i, reason: "lockfile" },
  { pattern: /(^|\/)(dist|build|\.next|out|coverage|node_modules)\//i, reason: "build_artifact" },
  { pattern: /\.min\.(js|css)$/i, reason: "minified_bundle" },
  { pattern: /\.map$/i, reason: "source_map" },
  { pattern: /\.(png|jpg|jpeg|gif|webp|ico|svg|pdf|zip|woff2?|ttf|eot|mp4|mp3)$/i, reason: "binary_or_asset" },
];

const TEST_OR_DOC_PATTERNS: RegExp[] = [
  /(^|\/)(__tests__|__mocks__|tests|fixtures|docs)\//i,
  /\.(test|spec)\.[jt]sx?$/i,
  /\.(md|mdx|txt)$/i,
];

const CRITICAL_PATH_PATTERNS: RegExp[] = [
  /(^|\/)(auth|security|crypto|payment|billing|db|database|sql|migrations?|exec|shell|secret|token|config)\b/i,
];

const HIGH_PATH_PATTERNS: RegExp[] = [
  /(^|\/)(api|server|routes?|controllers?|services?|middleware|handlers?|scripts)\b/i,
];

const RISK_WEIGHT: Record<RiskTier, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function detectNoise(filePath: string): { isNoise: boolean; reason?: string } {
  for (const rule of NOISE_PATTERNS) {
    if (rule.pattern.test(filePath)) {
      return { isNoise: true, reason: rule.reason };
    }
  }
  return { isNoise: false };
}

function isTestOrDocPath(filePath: string): boolean {
  return TEST_OR_DOC_PATTERNS.some((p) => p.test(filePath));
}

function classifyRiskTier(filePath: string, isTestOrDoc: boolean): RiskTier {
  if (isTestOrDoc) return "low";
  if (CRITICAL_PATH_PATTERNS.some((p) => p.test(filePath))) return "critical";
  if (HIGH_PATH_PATTERNS.some((p) => p.test(filePath))) return "high";
  return "medium";
}

function isCommentLine(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.length === 0) return false;
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("<!--") ||
    trimmed.startsWith("-- ")
  );
}

function extractPathFromGitHeader(headerLine: string): string {
  const parts = headerLine.split(/\s+/);
  const bPath = parts[3] ?? parts[2] ?? "unknown";
  return bPath.replace(/^b\//, "");
}

export function parseDiff(rawDiff: string): ParsedDiff {
  const lines = rawDiff.replace(/\r\n/g, "\n").split("\n");
  const allFiles: DiffFile[] = [];

  let current: DiffFile | null = null;
  let currentLineNumber = 0;

  const finalizeCurrent = () => {
    if (!current) return;
    current.byteSize = Buffer.byteLength(current.rawLines.join("\n"), "utf8");
    allFiles.push(current);
    current = null;
  };

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      finalizeCurrent();
      const filePath = extractPathFromGitHeader(line);
      const noise = detectNoise(filePath);
      const testOrDoc = isTestOrDocPath(filePath);
      current = {
        path: filePath,
        riskTier: classifyRiskTier(filePath, testOrDoc),
        isTestOrDoc: testOrDoc,
        isNoise: noise.isNoise,
        noiseReason: noise.reason,
        addedLines: [],
        rawLines: [line],
        byteSize: 0,
      };
      currentLineNumber = 0;
      continue;
    }

    if (line.startsWith("+++ b/") && !current) {
      const filePath = line.slice(6).trim();
      const noise = detectNoise(filePath);
      const testOrDoc = isTestOrDocPath(filePath);
      current = {
        path: filePath,
        riskTier: classifyRiskTier(filePath, testOrDoc),
        isTestOrDoc: testOrDoc,
        isNoise: noise.isNoise,
        noiseReason: noise.reason,
        addedLines: [],
        rawLines: [line],
        byteSize: 0,
      };
      currentLineNumber = 0;
      continue;
    }

    if (!current) continue;
    current.rawLines.push(line);

    if (line.startsWith("Binary files ")) {
      current.isNoise = true;
      current.noiseReason = "binary_or_asset";
      continue;
    }

    if (line.startsWith("@@")) {
      const match = /\+(\d+)/.exec(line);
      currentLineNumber = match ? Number(match[1]) : 1;
      continue;
    }

    if (line.startsWith("+++") || line.startsWith("---")) continue;

    if (line.startsWith("+")) {
      const content = line.slice(1);
      const entry: AddedLine = {
        lineNumber: Math.max(1, currentLineNumber),
        content,
        isComment: isCommentLine(content),
      };
      current.addedLines.push(entry);
      currentLineNumber += 1;
      continue;
    }

    if (line.startsWith("-")) {
      continue;
    }

    currentLineNumber += 1;
  }

  finalizeCurrent();

  const files = allFiles.filter((f) => !f.isNoise);
  const noiseFiles = allFiles.filter((f) => f.isNoise);
  const totalAddedLines = files.reduce((acc, f) => acc + f.addedLines.length, 0);

  return { files, noiseFiles, totalAddedLines };
}

export interface ChunkOptions {
  maxBytes?: number;
  maxAddedLines?: number;
}

export function buildReviewChunks(files: DiffFile[], options: ChunkOptions = {}): DiffChunk[] {
  const maxBytes = options.maxBytes ?? 12 * 1024;
  const maxAddedLines = options.maxAddedLines ?? 300;

  const sorted = [...files].sort((a, b) => {
    const diff = RISK_WEIGHT[b.riskTier] - RISK_WEIGHT[a.riskTier];
    if (diff !== 0) return diff;
    return b.addedLines.length - a.addedLines.length;
  });

  const chunks: DiffChunk[] = [];
  let bucket: DiffFile[] = [];
  let bucketBytes = 0;
  let bucketLines = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    const highestRisk = bucket[0].riskTier;
    chunks.push({
      index: chunks.length,
      files: bucket,
      byteSize: bucketBytes,
      highestRisk,
    });
    bucket = [];
    bucketBytes = 0;
    bucketLines = 0;
  };

  for (const file of sorted) {
    const exceeds =
      bucket.length > 0 &&
      (bucketBytes + file.byteSize > maxBytes || bucketLines + file.addedLines.length > maxAddedLines);
    if (exceeds) flush();

    bucket.push(file);
    bucketBytes += file.byteSize;
    bucketLines += file.addedLines.length;
  }

  flush();
  return chunks;
}
