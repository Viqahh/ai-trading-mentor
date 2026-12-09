import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Luna AI", description: "Luna AI — mentor belajar trading berbasis konteks chart" };
// M3 mobile: the on-screen keyboard shrinks the layout viewport, so the composer (bottom of a 100dvh app) stays visible.
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F5F2E9" }, { media: "(prefers-color-scheme: dark)", color: "#1A191B" }] };

// D-92: runs before the first paint (no flash of the wrong theme). Stored choice "light" | "dark", otherwise "system", which
// follows the device and its changes. Other tabs follow through the storage event. Storage errors fall back to "system".
const THEME_SCRIPT = `(function(){var K="aurum.theme",d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");
function pref(){try{var p=localStorage.getItem(K);return p==="light"||p==="dark"?p:"system"}catch(e){return"system"}}
function apply(){var p=pref(),t=p==="system"?(m.matches?"dark":"light"):p;d.dataset.theme=t;d.dataset.themePref=p;dispatchEvent(new Event("aurum-theme"))}
apply();m.addEventListener("change",apply);addEventListener("storage",function(e){if(e.key===K)apply()});
window.__aurumTheme={set:function(p){try{p==="system"?localStorage.removeItem(K):localStorage.setItem(K,p)}catch(e){}apply()}}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
