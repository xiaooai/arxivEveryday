import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 论文日报 · arXiv",
  description: "选读语言模型、多模态、具身智能、智能驾驶和扩散模型的 arXiv 新论文，每个领域两篇，提供原摘要中文译文与推荐理由。",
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
