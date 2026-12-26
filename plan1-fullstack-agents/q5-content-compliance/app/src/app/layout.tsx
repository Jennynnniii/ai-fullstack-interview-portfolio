import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "星云数智平台 DataCloud · 运营内容合规审核台",
  description: "文本归一化 + L1 规则引擎兜底 + L2 AI 语义审查与上下文消歧",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
