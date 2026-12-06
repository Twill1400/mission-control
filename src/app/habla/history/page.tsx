"use client";
import { useState } from "react";
import { LEARNED_AFTER, statusOf } from "@/lib/habla/srs";
import { deleteAllTranscripts, deleteMistake, deleteSession, updateMistake, useAppData } from "@/lib/habla/store";
import type { Mistake } from "@/lib/habla/types";
import { Button, Card, minutesLabel } from "../_components/ui";

type Filter = "all" | "due" | "scheduled" | "learned";

function MistakeRow({ m }: { m: Mistake }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m);
  const status = statusOf(m);
  const repeats = m.attempts.filter((a) => a.mode === "repeat");
  const independent = m.attempts.filter((a) => a.mode === "independent");

  if (editing) {
    return (
      <li className="rounded-xl border border-accent bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {(["original", "corrected", "explanation", "topic"] as const).map((k) => (
            <label key={k} className="text-sm">
              <span className="capitalize text-muted">{k === "original" ? "You said" : k}</span>
              <input
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            </label>
          ))}
          <label className="text-sm">
            <span className="text-muted">Next review</span>
            <input
              type="date"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2"
              value={draft.nextReview}
              onChange={(e) => setDraft({ ...draft, nextReview: e.target.value })}
            />
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              updateMistake(m.id, {
                original: draft.original,
                corrected: draft.corrected,
                explanation: draft.explanation,
                topic: draft.topic,
                nextReview: draft.nextReview,
              });
              setEditing(false);
            }}
          >
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setDraft(m); setEditing(false); }}>
            Cancel
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div lang="es" className="text-muted line-through decoration-1">{m.original}</div>
          <div lang="es" className="text-lg font-medium">{m.corrected}</div>
          <div className="text-sm text-muted">{m.explanation}</div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            status === "learned" ? "bg-accent-soft text-accent" : status === "due" ? "bg-warn-bg text-warn-text" : "bg-surface-2 text-muted"
          }`}
        >
          {status === "learned" ? "Learned" : status === "due" ? "Due" : `Next: ${m.nextReview}`}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
        <div><dt className="inline">Topic: </dt><dd className="inline">{m.topic || "—"}</dd></div>
        <div><dt className="inline">Added: </dt><dd className="inline">{new Date(m.createdAt).toLocaleDateString()}</dd></div>
        <div>
          <dt className="inline">Independent uses: </dt>
          <dd className="inline">
            {m.independentCorrect}/{LEARNED_AFTER} sessions ({independent.filter((a) => !a.correct).length} missed)
          </dd>
        </div>
        <div><dt className="inline">Repeated after correction: </dt><dd className="inline">{repeats.length}×</dd></div>
      </dl>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => setEditing(true)}>Edit</Button>
        <Button size="sm" variant="ghost" onClick={() => { if (confirm("Delete this item from your mistake history?")) deleteMistake(m.id); }}>
          Delete
        </Button>
      </div>
    </li>
  );
}

export default function HistoryPage() {
  const data = useAppData()!;
  const [filter, setFilter] = useState<Filter>("all");
  const mistakes = [...data.mistakes]
    .filter((m) => filter === "all" || statusOf(m) === filter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sessions = [...data.sessions].reverse();

  return (
    <div className="space-y-8 py-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">Mistake history</h1>
        <p className="mt-1 text-sm text-muted">
          Confirmed errors from your conversations. Reviews come back after about 1, 3 and 7 days; an item is marked learned after {LEARNED_AFTER}{" "}correct
          independent uses in separate sessions, with an occasional later check.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter">
          {(["all", "due", "scheduled", "learned"] as Filter[]).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "primary" : "secondary"} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </Button>
          ))}
        </div>
        {mistakes.length ? (
          <ul className="mt-4 space-y-3">{mistakes.map((m) => <MistakeRow key={m.id} m={m} />)}</ul>
        ) : (
          <p className="mt-4 text-muted">Nothing here yet.</p>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Past sessions</h2>
          {sessions.some((s) => s.messages.length) && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (confirm("Delete all conversation transcripts? Summaries, practice time and mistake history are kept.")) deleteAllTranscripts();
              }}
            >
              Delete all transcripts
            </Button>
          )}
        </div>
        {sessions.length === 0 ? (
          <p className="mt-3 text-muted">No completed sessions yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {sessions.map((s) => (
              <li key={s.id}>
                <Card>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex-1">
                      <div className="font-medium">{s.topic || (s.kind === "first" ? "First session" : "Conversation")}</div>
                      <div className="text-sm text-muted">
                        {new Date(s.startedAt).toLocaleString()} · {minutesLabel(s.activeMs)}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => { if (confirm("Delete this session and its transcript?")) deleteSession(s.id); }}>
                      Delete
                    </Button>
                  </div>
                  {s.summary?.next_focus && <p className="mt-2 text-sm">Next focus: {s.summary.next_focus}</p>}
                  {s.messages.some((m) => !m.hidden) ? (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm text-accent">Show transcript</summary>
                      <ol className="mt-2 space-y-1.5 text-sm">
                        {s.messages.filter((m) => !m.hidden).map((m) => (
                          <li key={m.id}>
                            <span className="font-semibold">{m.role === "coach" ? "Coach" : "You"}:</span> <span lang="es">{m.text}</span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : (
                    <p className="mt-2 text-xs text-muted">Transcript deleted.</p>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
