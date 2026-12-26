import fs from 'fs';
import path from 'path';
import type { AuditLog, Opportunity, Proposal, TraceRecord } from '@/lib/core/schema';
import { SEED_OPPORTUNITIES } from '@/lib/core/seed';

export interface RuntimeDatabase {
  opportunities: Opportunity[];
  proposals: Proposal[];
  audit_logs: AuditLog[];
  traces: TraceRecord[];
}

function createInitialDb(): RuntimeDatabase {
  return {
    opportunities: structuredClone(SEED_OPPORTUNITIES),
    proposals: [],
    audit_logs: [],
    traces: [],
  };
}

export class JsonStore {
  private readonly filePath: string;
  private memoryDb: RuntimeDatabase | null = null;
  private readonly useMemoryOnly: boolean;

  constructor(options?: { filePath?: string; memoryOnly?: boolean }) {
    this.useMemoryOnly = options?.memoryOnly ?? false;
    this.filePath = options?.filePath ?? path.join(process.cwd(), 'data', 'runtime', 'state.json');
  }

  read(): RuntimeDatabase {
    if (this.useMemoryOnly) {
      if (!this.memoryDb) this.memoryDb = createInitialDb();
      return structuredClone(this.memoryDb);
    }

    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as RuntimeDatabase;
        return parsed;
      }
    } catch {
      // 文件损坏或首次初始化时回退到种子数据
    }

    const initial = createInitialDb();
    this.write(initial);
    return initial;
  }

  write(db: RuntimeDatabase): void {
    if (this.useMemoryOnly) {
      this.memoryDb = structuredClone(db);
      return;
    }

    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(db, null, 2), 'utf-8');
  }

  reset(): RuntimeDatabase {
    const fresh = createInitialDb();
    this.write(fresh);
    return fresh;
  }

  /**
   * 仅返回只读快照（硬约束 1：AI 侧物理无写 CRM 引用）
   */
  readOpportunitySnapshot(opportunityId: string): Readonly<Opportunity> | undefined {
    const db = this.read();
    const opp = db.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return undefined;
    return Object.freeze({
      ...opp,
      fields: Object.freeze({ ...opp.fields }),
      field_versions: Object.freeze({ ...opp.field_versions }),
    });
  }
}

// 进程内单例，供 Next.js API Routes 使用
export const appStore = new JsonStore();
