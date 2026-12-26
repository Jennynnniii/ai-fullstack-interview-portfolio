import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "星云数智平台 DataCloud · 运维工单智能分派指挥台",
  description: "快慢双通道数智运维工作台：Fast Path 零 LLM 毫秒级分派 + Slow Path 证据白名单校验根因分析",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
