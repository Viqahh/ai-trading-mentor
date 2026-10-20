import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "AI Trading Mentor", description: "Mentor pembelajaran trading berbasis konteks chart" };
// M3 mobile: the on-screen keyboard shrinks the layout viewport, so the composer (bottom of a 100dvh app) stays visible.
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content", themeColor: "#121212" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
