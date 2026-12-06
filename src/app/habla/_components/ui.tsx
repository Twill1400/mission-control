"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const v: Record<Variant, string> = {
    primary: "bg-accent text-accent-contrast hover:opacity-90",
    secondary: "border border-border bg-surface text-text hover:bg-surface-2",
    ghost: "text-muted hover:bg-surface-2 hover:text-text",
    danger: "border border-danger/40 bg-danger-soft text-danger hover:opacity-90",
  };
  const s = { sm: "h-8 px-2.5 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" }[size];
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${v[variant]} ${s} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-border bg-surface p-5 ${className}`}>{children}</section>;
}

export function Banner({
  tone = "warn",
  children,
  actions,
}: {
  tone?: "warn" | "danger" | "info";
  children: ReactNode;
  actions?: ReactNode;
}) {
  const t = {
    warn: "bg-warn-bg text-warn-text",
    danger: "bg-danger-soft text-danger",
    info: "bg-accent-soft text-accent",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 text-sm ${t}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

const icon = (d: ReactNode) =>
  function Icon({ className = "h-4 w-4" }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
        {d}
      </svg>
    );
  };

export const MicIcon = icon(
  <>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
  </>,
);
export const PlayIcon = icon(<path d="M7 4v16l13-8z" fill="currentColor" />);
export const PauseIcon = icon(<path d="M8 4v16M16 4v16" />);
export const StopIcon = icon(<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />);
export const ReplayIcon = icon(<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />);
export const VolumeIcon = icon(<path d="M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" />);
export const MuteIcon = icon(<path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6" />);
export const SendIcon = icon(<path d="M4 12 20 4l-6 16-3-7z" />);
export const ChevronIcon = icon(<path d="m9 6 6 6-6 6" />);

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function minutesLabel(ms: number) {
  const m = Math.round(ms / 60000);
  return m < 1 ? "under 1 min" : `${m} min`;
}
