import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "具身智能论文日报",
  description: "每日推荐 arXiv 具身智能、机器人学习和相关领域的前沿论文。",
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
