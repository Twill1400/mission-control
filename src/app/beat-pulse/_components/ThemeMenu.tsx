"use client";
// The Theme button in the top bar: pick the app's colours, and your own accent if you like.
import { useEffect, useRef, useState } from "react";
import { THEMES, themeOf, type ThemeChoice } from "./theme";
import { Icon } from "./ui";

export default function ThemeMenu({ value, onChange }: { value: ThemeChoice; onChange: (c: ThemeChoice) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const accent = value.accent ?? themeOf(value).p.accent;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="bp-btn bp-btn-ghost bp-icon-btn"
        aria-label="Theme"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tip={open ? undefined : "Theme: the app's colours"}
        data-tip-align="end"
        onClick={() => setOpen(!open)}
      >
        <Icon name="palette" size={15} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Theme"
          className="fixed inset-x-2 top-11 z-[70] flex flex-col gap-1 rounded-[var(--bp-r-lg)] border border-[var(--bp-border-strong)] bg-[var(--bp-panel)] p-2 shadow-[0_16px_48px_rgba(0,0,0,0.45)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+6px)] sm:w-[260px]"
        >
          <span className="bp-label-caps px-1 pb-1">Theme</span>
          {THEMES.map((t) => {
            const on = t.id === value.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ ...value, id: t.id })}
                className={`flex h-9 items-center gap-2.5 rounded-[var(--bp-r)] border-0 px-2 text-left ${on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"}`}
              >
                <span aria-hidden="true" className="flex h-5 w-9 shrink-0 overflow-hidden rounded-[3px] border border-[var(--bp-border-strong)]">
                  <span className="flex-1" style={{ background: t.p.bg }} />
                  <span className="flex-1" style={{ background: t.p.panel }} />
                  <span className="flex-1" style={{ background: t.p.accent }} />
                </span>
                <span className="flex-1">{t.name}</span>
                {on && <Icon name="check" size={13} />}
              </button>
            );
          })}
          <div className="mt-1 flex items-center gap-2 border-t border-[var(--bp-border)] px-1 pt-2">
            <label htmlFor="bp-accent" className="flex-1 text-[var(--bp-text-2)]">
              Accent colour
            </label>
            <input
              id="bp-accent"
              type="color"
              value={accent}
              onChange={(e) => onChange({ ...value, accent: e.target.value })}
              className="h-6 w-9 cursor-pointer rounded-[3px] border border-[var(--bp-border-strong)] bg-transparent p-0"
            />
            <button type="button" disabled={!value.accent} onClick={() => onChange({ ...value, accent: null })} className="bp-btn h-6 px-2 text-[11px]" data-tip="Use this theme's own accent" data-tip-align="end">
              Reset
            </button>
          </div>
          <p className="m-0 px-1 pt-1 text-[11px] leading-snug text-[var(--bp-text-3)]">Only the app changes. Your videos look the same.</p>
        </div>
      )}
    </div>
  );
}
