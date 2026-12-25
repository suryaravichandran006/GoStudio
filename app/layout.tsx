import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FRAME — Conversational AI Creative Studio",
  description: "Make, inspect, and refine images and videos without leaving the conversation.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#111210",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-[var(--bg-workspace)] text-[var(--text-primary)] antialiased">
        {children}
      </body>
    </html>
  );
}
