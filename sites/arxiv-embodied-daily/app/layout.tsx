import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 论文日报 · arXiv",
  description: "用《The Bitter Lesson》的视角选读 arXiv 新论文，关注通用学习和搜索如何利用更多计算找到更好的解法。",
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
