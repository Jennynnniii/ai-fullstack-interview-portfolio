import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PR 智能助手 · 双轨门禁工作台",
  description: "Security Gate 强阻断 + AI Review 永不阻断的 PR 描述生成与初步审查工作台",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
