// The app's colours. Only the studio itself changes: looks, effects and exported videos never do.
import type { CSSProperties } from "react";

type Palette = {
  viewport: string;
  bg: string;
  panel: string;
  field: string;
  raised: string;
  hover: string;
  active: string;
  border: string;
  borderStrong: string;
  track: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
};
export type Theme = { id: string; name: string; light?: boolean; p: Palette };

export const THEMES: Theme[] = [
  {
    id: "midnight",
    name: "Midnight blue",
    p: { viewport: "#08090a", bg: "#0d0e10", panel: "#141518", field: "#1a1b1f", raised: "#1f2125", hover: "#272a2f", active: "#2f3238", border: "#23252a", borderStrong: "#33363d", track: "#34373e", text: "#e6e7e9", text2: "#a0a4ac", text3: "#6c7079", accent: "#4d8dff" },
  },
  {
    id: "graphite",
    name: "Graphite and amber",
    p: { viewport: "#0a0a09", bg: "#10100f", panel: "#171715", field: "#1e1e1b", raised: "#242420", hover: "#2c2c28", active: "#353530", border: "#292925", borderStrong: "#3a3a35", track: "#3e3e39", text: "#ecebe6", text2: "#a9a79f", text3: "#78766f", accent: "#f5a524" },
  },
  {
    id: "black-red",
    name: "Black and red",
    p: { viewport: "#000000", bg: "#050505", panel: "#0c0c0c", field: "#141414", raised: "#1a1a1a", hover: "#222222", active: "#2b2b2b", border: "#1f1f1f", borderStrong: "#303030", track: "#3a3a3a", text: "#f2f2f2", text2: "#a6a6a6", text3: "#747474", accent: "#ff3b30" },
  },
  {
    id: "lime",
    name: "Charcoal and lime",
    p: { viewport: "#090a09", bg: "#0e100e", panel: "#151815", field: "#1b1f1b", raised: "#212521", hover: "#292e29", active: "#313731", border: "#242924", borderStrong: "#353b35", track: "#394039", text: "#e8ece6", text2: "#a3aaa1", text3: "#717971", accent: "#b8f135" },
  },
  {
    id: "daylight",
    name: "Daylight",
    light: true,
    p: { viewport: "#e4e6ea", bg: "#f3f4f6", panel: "#ffffff", field: "#f0f1f4", raised: "#ffffff", hover: "#e7e9ed", active: "#dcdfe4", border: "#e0e3e8", borderStrong: "#c8ccd3", track: "#c3c7ce", text: "#16181c", text2: "#4b515c", text3: "#666c77", accent: "#2563eb" },
  },
];

export type ThemeChoice = { id: string; accent: string | null }; // accent: your own, over the theme's
const KEY = "beatPulse.theme.v1";
const HEX = /^#[0-9a-f]{6}$/i;

export function loadTheme(): ThemeChoice {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<ThemeChoice>;
    return {
      id: THEMES.some((t) => t.id === r.id) ? (r.id as string) : THEMES[0].id,
      accent: typeof r.accent === "string" && HEX.test(r.accent) ? r.accent : null,
    };
  } catch {
    return { id: THEMES[0].id, accent: null };
  }
}

export function saveTheme(c: ThemeChoice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // It just won't be remembered.
  }
}

export const themeOf = (c: ThemeChoice) => THEMES.find((t) => t.id === c.id) ?? THEMES[0];

/** Dark or light text, whichever reads better on this colour. */
function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#111111" : "#ffffff";
}

/** The colour settings for the app's root element. */
export function themeStyle(c: ThemeChoice): CSSProperties {
  const t = themeOf(c);
  const p = t.p;
  const accent = c.accent ?? p.accent;
  const vars: Record<string, string> = {
    "--bp-viewport": p.viewport,
    "--bp-bg": p.bg,
    "--bp-panel": p.panel,
    "--bp-field": p.field,
    "--bp-raised": p.raised,
    "--bp-hover": p.hover,
    "--bp-active": p.active,
    "--bp-border": p.border,
    "--bp-border-strong": p.borderStrong,
    "--bp-track": p.track,
    "--bp-text": p.text,
    "--bp-text-2": p.text2,
    "--bp-text-3": p.text3,
    "--bp-accent": accent,
    "--bp-on-accent": textOn(accent),
    "--bp-strong": t.light ? "#000000" : "#ffffff",
    "--bp-thumb": t.light ? "#ffffff" : "#f1f2f4",
    "--bp-thumb-ring": t.light ? p.borderStrong : p.panel,
    "--bp-tip-bg": t.light ? "#16181c" : "#050506",
    "--bp-tip-text": t.light ? "#f3f4f6" : p.text,
    "--bp-dots": t.light ? "rgba(0, 0, 0, 0.07)" : "rgba(255, 255, 255, 0.045)",
    "--bp-error": t.light ? "#c62828" : "#ff8a80",
  };
  return { ...vars, colorScheme: t.light ? "light" : "dark" } as CSSProperties;
}
