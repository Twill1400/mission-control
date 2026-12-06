"use client";
import { addDays, localDate, useAppData } from "@/lib/habla/store";
import { Card, minutesLabel } from "../_components/ui";

export default function ProgressPage() {
  const data = useAppData()!;
  const today = localDate();
  const weekStart = addDays(today, -6);
  const week = data.sessions.filter((s) => s.endedAt && localDate(new Date(s.startedAt)) >= weekStart);
  const days = new Set(week.map((s) => localDate(new Date(s.startedAt))));
  const practiceMs = week.reduce((n, s) => n + s.activeMs, 0);
  const added = data.mistakes.filter((m) => localDate(new Date(m.createdAt)) >= weekStart).length;
  const attempts = data.mistakes.flatMap((m) => m.attempts).filter((a) => localDate(new Date(a.at)) >= weekStart && a.mode === "independent");
  const correct = attempts.filter((a) => a.correct).length;
  const learnedThisWeek = data.mistakes.filter((m) => m.learnedAt && localDate(new Date(m.learnedAt)) >= weekStart).length;
  const phrases = week.flatMap((s) => s.summary?.phrases ?? []);
  const est = data.profile.coachLevel;

  const dayCells = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div className="space-y-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
        <p className="mt-1 text-sm text-muted">Based only on your saved activity in this browser. Practice time shows effort — it isn&apos;t a measure of fluency.</p>
      </div>

      <Card>
        <h2 className="font-semibold">Last 7 days</h2>
        <div className="mt-3 flex gap-1.5" aria-label="Days practised this week">
          {dayCells.map((d) => (
            <div key={d} className="flex flex-col items-center gap-1 text-xs text-muted">
              <div
                className={`h-8 w-8 rounded-lg ${days.has(d) ? "bg-accent" : "bg-surface-2"}`}
                title={d}
                aria-label={`${new Date(d + "T12:00").toLocaleDateString(undefined, { weekday: "long" })}: ${days.has(d) ? "practised" : "no session"}`}
              />
              {new Date(d + "T12:00").toLocaleDateString(undefined, { weekday: "narrow" })}
            </div>
          ))}
        </div>
        {week.length === 0 ? (
          <p className="mt-4 text-muted">No sessions in the last 7 days. Whenever you&apos;re ready, a short conversation is waiting.</p>
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Sessions" value={String(week.length)} />
            <Stat label="Practice time" value={minutesLabel(practiceMs)} />
            <Stat label="Days practised" value={`${days.size} of 7`} />
            <Stat label="New corrections saved" value={String(added)} />
            <Stat label="Independent review uses" value={attempts.length ? `${correct} of ${attempts.length} correct` : "none yet"} />
            <Stat label="Items marked learned" value={String(learnedThisWeek)} />
          </dl>
        )}
        {phrases.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted">Phrases from this week</h3>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {phrases.slice(0, 12).map((p, i) => (
                <li key={i} className="text-sm"><span lang="es" className="font-medium">{p.phrase}</span> <span className="text-muted">— {p.meaning}</span></li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">Level</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4">
          <Stat label="Self-reported (you set this)" value={data.settings.selfLevel} />
          <Stat label="Coach's provisional estimate" value={est ? `${est.level} · ${est.confidence} confidence` : "Not estimated yet"} />
        </dl>
        {est && <p className="mt-3 text-sm text-muted">Why: {est.rationale}</p>}
        {data.profile.levelHistory.length > 1 && (
          <ol className="mt-3 space-y-1 text-sm text-muted">
            {data.profile.levelHistory.slice(-6).map((h, i) => (
              <li key={i}>{new Date(h.at).toLocaleDateString()}: {h.level} ({h.confidence})</li>
            ))}
          </ol>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">All time</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat label="Sessions" value={String(data.sessions.length)} />
          <Stat label="Practice time" value={minutesLabel(data.sessions.reduce((n, s) => n + s.activeMs, 0))} />
          <Stat label="Mistakes tracked" value={`${data.mistakes.length} (${data.mistakes.filter((m) => m.learned).length} learned)`} />
        </dl>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  );
}
