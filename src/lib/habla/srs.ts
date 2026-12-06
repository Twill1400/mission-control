// Review scheduling for confirmed mistakes.
// New item → review in ~1 day. Each correct independent use in a separate session
// moves it along 1 → 3 → 7 days; the 3rd marks it learned (with an occasional check ~30 days later).
import { addDays, localDate, uid } from "./store";
import type { Correction, Mistake, ReviewResult } from "./types";

const STEPS = [1, 3, 7];
export const LEARNED_AFTER = 3;
const LEARNED_RECHECK_DAYS = 30;
export const MAX_REVIEWS_PER_SESSION = 3;

export function newMistake(c: Correction, sessionId: string): Mistake {
  const today = localDate();
  return {
    id: uid(),
    original: c.original,
    corrected: c.corrected,
    explanation: c.explanation,
    topic: c.topic,
    createdAt: new Date().toISOString(),
    sessionId,
    attempts: [],
    independentCorrect: 0,
    nextReview: addDays(today, STEPS[0]),
    learned: false,
    learnedAt: null,
  };
}

/** Applies one review result. Repetition is logged but never advances the schedule. */
export function applyResult(m: Mistake, r: ReviewResult, sessionId: string): Mistake {
  const today = localDate();
  const attempts = [...m.attempts, { at: new Date().toISOString(), sessionId, mode: r.mode, correct: r.correct }];
  if (r.mode === "repeat") return { ...m, attempts };

  if (!r.correct) {
    return {
      ...m,
      attempts,
      learned: false,
      learnedAt: null,
      independentCorrect: Math.max(0, m.independentCorrect - 1),
      nextReview: addDays(today, STEPS[0]),
    };
  }
  // Count at most one correct independent use per session, and not in the session it was corrected.
  const alreadyCredited = m.attempts.some((a) => a.sessionId === sessionId && a.mode === "independent" && a.correct);
  if (alreadyCredited || sessionId === m.sessionId) return { ...m, attempts };

  const count = m.independentCorrect + 1;
  if (count >= LEARNED_AFTER) {
    return {
      ...m,
      attempts,
      independentCorrect: count,
      learned: true,
      learnedAt: m.learnedAt ?? new Date().toISOString(),
      nextReview: addDays(today, LEARNED_RECHECK_DAYS),
    };
  }
  return { ...m, attempts, independentCorrect: count, nextReview: addDays(today, STEPS[count]) };
}

/** Picks a few due items (most overdue first) so a missed day never floods a session. */
export function pickDue(mistakes: Mistake[], today = localDate()): Mistake[] {
  const due = mistakes
    .filter((m) => !m.learned && m.nextReview <= today)
    .sort((a, b) => a.nextReview.localeCompare(b.nextReview));
  const picked = due.slice(0, MAX_REVIEWS_PER_SESSION);
  if (picked.length < MAX_REVIEWS_PER_SESSION) {
    const recheck = mistakes.find((m) => m.learned && m.nextReview <= today);
    if (recheck) picked.push(recheck);
  }
  return picked;
}

export function statusOf(m: Mistake, today = localDate()): "learned" | "due" | "scheduled" {
  if (m.learned) return "learned";
  return m.nextReview <= today ? "due" : "scheduled";
}
