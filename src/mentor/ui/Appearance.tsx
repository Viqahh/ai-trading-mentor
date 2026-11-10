"use client";
import { useSyncExternalStore } from "react";

// D-92 brand + theme. The script in app/layout.tsx applies the stored choice before the first paint, follows the device in
// "system" mode and exposes window.__aurumTheme; React only reads it (no state of its own, so no hydration mismatch).
export type ThemePref = "light" | "dark" | "system";
declare global { interface Window { __aurumTheme?: { set: (p: ThemePref) => void } } }

const subscribe = (cb: () => void) => { window.addEventListener("aurum-theme", cb); return () => window.removeEventListener("aurum-theme", cb); };
/** The resolved theme ("light" | "dark"); "dark" while server-rendering, then the real value right after hydration. */
export const useTheme = () => useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"), () => "dark" as const);
const usePref = () => useSyncExternalStore(subscribe, () => (document.documentElement.dataset.themePref ?? "system") as ThemePref, () => "system" as ThemePref);

const OPTIONS: [ThemePref, string][] = [["light", "Terang"], ["dark", "Gelap"], ["system", "Ikuti perangkat"]];
export function ThemeSelect() {
  const pref = usePref();
  return (
    <div className="theme-select" role="group" aria-label="Tema">
      {OPTIONS.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={pref === v} onClick={() => window.__aurumTheme?.set(v)}>{label}</button>
      ))}
    </div>
  );
}

/** Text wordmark (sharp at any size; colours from the theme tokens). */
export const Wordmark = () => (
  <span className="wordmark" role="img" aria-label="A/URUM TRADE">
    <span className="wordmark-main" aria-hidden="true">A/URUM</span>
    <span className="wordmark-sub" aria-hidden="true">TRADE</span>
  </span>
);
