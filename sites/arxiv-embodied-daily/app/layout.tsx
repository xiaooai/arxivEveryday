import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 论文日报 · arXiv",
  description: "从 arXiv 新论文中寻找未来一年有望广泛采用的技术。具身智能与其他 AI 各选五篇，附原摘要完整中文译文、评分与推荐理由。",
  icons: {
    icon: [
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
