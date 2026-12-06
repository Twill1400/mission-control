"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { getData, getSaveError, localDate, update, useAppData } from "@/lib/habla/store";

const TABS = [
  { href: "/habla", label: "Lesson" },
  { href: "/habla/history", label: "History" },
  { href: "/habla/progress", label: "Progress" },
  { href: "/habla/settings", label: "Settings" },
];

/** Fires the optional daily reminder while the app is open (in a tab or installed window). */
function useReminder() {
  useEffect(() => {
    const check = () => {
      const d = getData();
      const st = d.settings;
      if (!st.remindersEnabled || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      const today = localDate();
      if (d.lastReminderDate === today || d.current) return;
      if (d.sessions.some((s) => s.endedAt && localDate(new Date(s.endedAt)) === today)) return;
      const [h, m] = st.reminderTime.split(":").map(Number);
      const now = new Date();
      const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
      const late = now.getTime() - due.getTime();
      if (late < 0 || late > 2 * 60 * 60 * 1000) return; // only within 2h of the chosen time
      update((x) => {
        x.lastReminderDate = today;
      });
      const n = new Notification("Habla", {
        body: `A ${st.dailyMinutes}-minute Spanish conversation is ready whenever you are.`,
        tag: "habla-daily",
      });
      n.onclick = () => {
        window.focus();
        window.location.href = "/habla";
      };
    };
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, []);
}

export function HablaShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const data = useAppData();
  const theme = data?.settings.theme ?? "system";

  useEffect(() => {
    const el = document.documentElement;
    if (theme === "system") delete el.dataset.theme;
    else el.dataset.theme = theme;
    el.lang = "en";
  }, [theme]);

  useReminder();
  const saveError = data ? getSaveError() : null;

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg text-text">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur">
        <nav aria-label="Habla" className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-2">
          <Link href="/habla" className="mr-3 flex items-center gap-2 font-semibold tracking-tight">
            <span aria-hidden className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-sm text-accent-contrast">H</span>
            Habla
          </Link>
          <ul className="flex flex-1 gap-1 overflow-x-auto">
            {TABS.map((t) => {
              const active = t.href === "/habla" ? path === "/habla" : path.startsWith(t.href);
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-lg px-3 py-1.5 text-sm ${
                      active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link href="/habla/privacy" className="hidden text-sm text-muted underline-offset-4 hover:underline sm:block">
            Privacy
          </Link>
        </nav>
      </header>
      {saveError && (
        <div role="alert" className="bg-danger-soft px-4 py-2 text-center text-sm text-danger">
          Couldn&apos;t save to browser storage ({saveError}). Your current conversation still works, but may not be kept.
        </div>
      )}
      <div id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4">
        {data ? children : <p className="py-16 text-center text-muted">Loading…</p>}
      </div>
    </div>
  );
}
