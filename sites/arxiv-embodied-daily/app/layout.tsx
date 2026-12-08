import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "具身智能论文日报",
  description: "每日推荐 arXiv 具身智能、机器人学习和相关领域的前沿论文。",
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
