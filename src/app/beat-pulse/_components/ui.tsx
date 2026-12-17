"use client";
// T3 UI kit: the compact controls every panel is built from.
// Styling lives in ../beat-pulse.css; these components only add behaviour.
import { useId, useState } from "react";

// ---- icons ----

const PATHS = {
  play: "M7 4.5v15l12-7.5z",
  pause: "M7 4h3.5v16H7zM13.5 4H17v16h-3.5z",
  toStart: "M6 5v14M19 5L9 12l10 7z",
  stop: "M6 6h12v12H6z",
  record: "M12 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  volume: "M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12",
  mute: "M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6",
  image: "M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM20 15l-5-5L4 20",
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  chevron: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  upload: "M12 21V9M7 14l5-5 5 5M5 3h14",
  shuffle: "M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5",
  prev: "M15 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
  panelRight: "M3 4h18v16H3zM15 4v16",
  panelLeft: "M3 4h18v16H3zM9 4v16",
  panelBottom: "M3 4h18v16H3zM3 15h18",
  back: "M15 6l-6 6 6 6",
  check: "M5 12l5 5L20 7",
  save: "M5 3h11l3 3v15H5zM8 3v6h8M8 21v-7h8v7",
  folder: "M3 6h6l2 2h10v11H3z",
  plus: "M12 5v14M5 12h14",
  palette: "M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4zM7.5 12.5h.01M9.5 8h.01M14.5 8h.01M17 11.5h.01",
  close: "M6 6l12 12M18 6L6 18",
  tap: "M9 11V5a2 2 0 1 1 4 0v6M13 10a2 2 0 1 1 4 0v3M17 12a2 2 0 1 1 4 0v3a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L5 15.5a2 2 0 0 1 3.4-2.1L9 14",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  motion: "M3 12h4l3-8 4 16 3-8h4",
  wand: "M15 4V2M15 10V8M11 6h2M17 6h2M4 20L14 10",
  bars: "M4 20V10M9 20V4M14 20v-8M19 20V7",
  film: "M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4",
  presets: "M4 6h16M4 12h16M4 18h10",
} as const;
export type IconName = keyof typeof PATHS;

const FILLED: IconName[] = ["play", "pause", "stop", "record"];

export function Icon({ name, size = 14, className }: { name: IconName; size?: number; className?: string }) {
  const filled = FILLED.includes(name);
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---- collapsible section ----

const SECTION_KEY = "beatPulse.ui.sections.v1";
let sectionMemo: Record<string, boolean> | null = null;
function sectionState() {
  if (!sectionMemo) {
    try {
      sectionMemo = JSON.parse(localStorage.getItem(SECTION_KEY) || "{}");
    } catch {
      sectionMemo = {};
    }
  }
  return sectionMemo!;
}

/** A titled inspector group that folds open and closed. Its open state is remembered. */
export function Section({
  id,
  title,
  children,
  actions,
  defaultOpen = true,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(() => sectionState()[id] ?? defaultOpen);
  const bodyId = useId();
  function toggle() {
    const next = !open;
    setOpen(next);
    sectionState()[id] = next;
    try {
      localStorage.setItem(SECTION_KEY, JSON.stringify(sectionState()));
    } catch {
      // Not saved; the section still works.
    }
  }
  return (
    <section className="border-b border-[var(--bp-border)]">
      <div className="flex h-8 items-center gap-1 pr-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent pl-2.5 text-left text-[var(--bp-text)] hover:text-[var(--bp-strong)]"
        >
          <Icon name="chevron" size={11} className="bp-chevron shrink-0 text-[var(--bp-text-3)]" />
          <span className="truncate text-[11.5px] font-semibold">{title}</span>
        </button>
        {actions}
      </div>
      <div className="bp-collapse" data-open={open}>
        <div id={bodyId} inert={!open}>
          <div className="flex flex-col gap-2 px-3 pb-3 pt-0.5">{children}</div>
        </div>
      </div>
    </section>
  );
}

// ---- rows ----

/** Label column + control column, the same rhythm everywhere. */
export function Row({ label, tip, children, htmlFor }: { label: React.ReactNode; tip?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="grid min-h-[26px] grid-cols-[92px_minmax(0,1fr)] items-center gap-2">
      <label htmlFor={htmlFor} className="truncate text-[var(--bp-text-2)]" data-tip={tip} data-tip-align="start">
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function decimals(step: number) {
  const s = String(step);
  return s.includes(".") ? s.split(".")[1].length : 0;
}

/** Number box: type a value, use the arrow keys, or drag sideways to scrub. */
export function NumberField({
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  label,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  label: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (v: number) => {
    const d = decimals(step);
    const snapped = Math.round((v - min) / step) * step + min;
    return Math.min(max, Math.max(min, +snapped.toFixed(d)));
  };
  function commit() {
    if (draft == null) return;
    const v = parseFloat(draft);
    if (Number.isFinite(v)) onChange(clamp(v));
    setDraft(null);
  }
  function onPointerDown(e: React.PointerEvent<HTMLInputElement>) {
    if (disabled || document.activeElement === e.currentTarget) return;
    const el = e.currentTarget;
    const startX = e.clientX;
    const start = value;
    const range = max - min;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) {
        moved = true;
        el.setPointerCapture(e.pointerId);
      }
      onChange(clamp(start + (dx / 200) * range * (ev.shiftKey ? 0.1 : 1)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved) {
        el.focus();
        el.select();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      className="bp-numfield"
      value={draft ?? (format ? format(value) : String(+value.toFixed(decimals(step))))}
      onFocus={(e) => {
        setDraft(String(value));
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const k = (e.shiftKey ? 10 : 1) * step * (e.key === "ArrowUp" ? 1 : -1);
          const v = clamp((draft != null ? parseFloat(draft) || value : value) + k);
          onChange(v);
          setDraft(String(v));
        }
      }}
    />
  );
}

/** Slider row: label, slider and an editable number. Double-click the label to reset. */
export function Param({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
  tip,
  def,
  format,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  tip?: string;
  def?: number;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  const fmt = format ?? ((v: number) => `${+v.toFixed(decimals(step))}${unit}`);
  const fullTip = [tip, def !== undefined ? "Double-click to reset." : ""].filter(Boolean).join(" ");
  return (
    <div className="grid min-h-[26px] grid-cols-[92px_minmax(0,1fr)_50px] items-center gap-2" aria-disabled={disabled || undefined}>
      <label
        htmlFor={id}
        className={`truncate select-none ${disabled ? "text-[var(--bp-text-3)]" : "text-[var(--bp-text-2)]"}`}
        data-tip={fullTip || undefined}
        data-tip-align="start"
        onDoubleClick={def !== undefined && !disabled ? () => onChange(def) : undefined}
      >
        {label}
      </label>
      <input
        id={id}
        type="range"
        className="bp-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(+e.target.value)}
        style={{ "--p": `${Math.max(0, Math.min(100, pct))}%` } as React.CSSProperties}
      />
      <NumberField value={value} min={min} max={max} step={step} onChange={onChange} format={fmt} label={label} disabled={disabled} />
    </div>
  );
}

/** Segmented control for a small set of choices. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: readonly (readonly [T, string, string?])[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="bp-seg" role="group" aria-label={label}>
      {options.map(([v, name, tip]) => (
        <button key={v} type="button" aria-pressed={value === v} disabled={disabled} onClick={() => onChange(v)} data-tip={tip}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** On/off switch. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="bp-switch" onClick={() => onChange(!checked)} />;
}

/** Row with a label on the left and a switch on the right. */
export function SwitchRow({ label, checked, onChange, tip }: { label: string; checked: boolean; onChange: (v: boolean) => void; tip?: string }) {
  return (
    <div className="flex min-h-[26px] items-center justify-between gap-2">
      <span className="text-[var(--bp-text-2)]" data-tip={tip} data-tip-align="start">
        {label}
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** Colour swatch plus hex field. */
export function ColorField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" aria-label={`${label} picker`} className="bp-swatch" value={value} onChange={(e) => onChange(e.target.value)} />
      <input
        type="text"
        aria-label={`${label} hex`}
        className="bp-field bp-num h-[22px] w-full uppercase"
        value={draft ?? value}
        maxLength={7}
        spellCheck={false}
        onFocus={() => setDraft(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const v = (draft ?? "").trim();
          const hex = v.startsWith("#") ? v : `#${v}`;
          if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
          setDraft(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </div>
  );
}

/** A small note under a group of controls. */
export function Hint({ children, tone }: { children: React.ReactNode; tone?: "error" }) {
  return <p className={`m-0 text-[11px] leading-snug ${tone === "error" ? "text-[var(--bp-error)]" : "text-[var(--bp-text-3)]"}`}>{children}</p>;
}
