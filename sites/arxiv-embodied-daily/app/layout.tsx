import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 论文日报 · arXiv",
  description: "按技术前瞻性和 The Bitter Lesson 契合度选读 arXiv 新论文，具身智能与其他 AI 各选五篇，附完整中文译文、两项评分和推荐理由。",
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
