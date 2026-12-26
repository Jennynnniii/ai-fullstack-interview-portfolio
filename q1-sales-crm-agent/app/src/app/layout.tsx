import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '星途智行 · 门店销售线索变更提案审核台',
  description: 'A城示范中心 · AI 仅生成待确认提案与原文证据，经人工审批与乐观锁校验后写入 CRM',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
