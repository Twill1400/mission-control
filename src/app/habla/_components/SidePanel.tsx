"use client";
import { useState } from "react";
import type { AppData, Correction } from "@/lib/habla/types";

export function SidePanel({ data }: { data: AppData }) {
  const s = data.current!;
  const [open, setOpen] = useState(true);
  const [reveal, setReveal] = useState(false);
  const corrections: Correction[] = s.messages.flatMap((m) => m.coach?.corrections ?? []);
  const reviews = data.mistakes.filter((m) => s.reviewIds.includes(m.id));
  const hideCorrections = data.settings.correctionTiming === "end-of-session";

  return (
    <aside className="lg:w-80 lg:shrink-0" aria-label="Corrections and useful phrases">
      <div className="rounded-2xl border border-border bg-surface lg:sticky lg:top-16">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="side-panel"
          className="flex w-full items-center justify-between px-4 py-3 text-left font-semibold"
        >
          Corrections &amp; phrases
          <span aria-hidden className={`transition ${open ? "rotate-90" : ""}`}>›</span>
        </button>
        {open && (
          <div id="side-panel" className="space-y-5 border-t border-border px-4 py-4 text-sm">
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">This session</h3>
              {hideCorrections ? (
                <p className="text-muted">Corrections are saved for your end-of-session summary (change this in Settings).</p>
              ) : corrections.length === 0 ? (
                <p className="text-muted">No corrections yet.</p>
              ) : (
                <ul className="space-y-2">
                  {corrections.map((c, i) => (
                    <li key={i} className="rounded-lg bg-surface-2 p-2">
                      <div lang="es" className="text-muted line-through decoration-1">{c.original}</div>
                      <div lang="es" className="font-medium">{c.corrected}</div>
                      <div className="text-xs text-muted">
                        {c.kind === "suggestion" ? "Optional · " : ""}
                        {c.explanation}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Useful phrases</h3>
              {s.phrases.length === 0 ? (
                <p className="text-muted">Phrases from the conversation will collect here.</p>
              ) : (
                <ul className="space-y-1.5">
                  {s.phrases.map((p) => (
                    <li key={p.phrase}>
                      <span lang="es" className="font-medium">{p.phrase}</span>
                      <span className="text-muted"> — {p.meaning}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {reviews.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Reviewing today ({reviews.length})
                </h3>
                <p className="mb-2 text-muted">The coach will give you chances to use these naturally.</p>
                {reveal ? (
                  <ul className="space-y-1">
                    {reviews.map((m) => (
                      <li key={m.id} lang="es">{m.corrected}</li>
                    ))}
                  </ul>
                ) : (
                  <button type="button" className="text-accent underline underline-offset-4" onClick={() => setReveal(true)}>
                    Show answers (try without first)
                  </button>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
