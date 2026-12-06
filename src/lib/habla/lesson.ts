"use client";
import { applyResult, newMistake, pickDue } from "./srs";
import { speaker, type SpeechChunk } from "./speech";
import { getData, uid, update } from "./store";
import type {
  AppData,
  ChatMessage,
  CoachRequest,
  CoachTurn,
  Phase,
  Session,
  SessionSummary,
  Settings,
} from "./types";

export const KICKOFF_FIRST = "[The learner has opened the app for their very first session.]";
export const KICKOFF_DAILY = "[The learner has started today's practice session.]";
const HISTORY_LIMIT = 60;

export class CoachError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export function totalMinutes(s: Session, settings: Settings) {
  return settings.dailyMinutes + s.extraMinutes;
}

export function phaseFor(s: Session, d: AppData): Phase {
  const elapsed = s.activeMs / 60000;
  const total = totalMinutes(s, d.settings);
  if (s.kind === "first" && s.assessmentStep < 6) {
    const p = d.profile;
    if (s.assessmentStep === 0 && !(p.why && p.whereFirst && p.difficulties)) return "intro";
    return "assessment";
  }
  if (elapsed >= total) return "wrap_up";
  if (elapsed >= total - 2) return "phrases";
  if (s.kind === "daily" && s.reviewIds.length && elapsed < 2) return "review";
  return "conversation";
}

export const PHASE_LABEL: Record<Phase, string> = {
  intro: "Introductions",
  assessment: "Level check",
  review: "Review",
  conversation: "Conversation",
  phrases: "Useful phrases",
  wrap_up: "Wrapping up",
};

export function startSession(): Session {
  const d = getData();
  const kind = d.profile.onboarded ? "daily" : "first";
  const due = kind === "daily" ? pickDue(d.mistakes) : [];
  const session: Session = {
    id: uid(),
    kind,
    startedAt: new Date().toISOString(),
    endedAt: null,
    activeMs: 0,
    extraMinutes: 0,
    paused: false,
    topic: kind === "first" ? "Getting to know you" : "",
    messages: [
      {
        id: uid(),
        role: "learner",
        text: kind === "first" ? KICKOFF_FIRST : KICKOFF_DAILY,
        at: new Date().toISOString(),
        hidden: true,
      },
    ],
    phrases: [],
    mistakeIds: [],
    reviewIds: due.map((m) => m.id),
    assessmentStep: 0,
    difficulty: 0,
    struggleStreak: 0,
    summary: null,
  };
  update((x) => {
    x.current = session;
  });
  return session;
}

function historyFor(s: Session): CoachRequest["history"] {
  const msgs = s.messages.slice(-HISTORY_LIMIT);
  return msgs.map((m) => {
    if (m.role === "learner") {
      const prefix = m.source === "voice" ? "[voice transcript, confirmed by learner] " : "";
      return { role: "user" as const, content: prefix + m.text };
    }
    const c = m.coach;
    return {
      role: "assistant" as const,
      content: JSON.stringify({
        reply: m.text,
        english_note: c?.english_note ?? null,
        corrections: c?.corrections.map((x) => ({ original: x.original, corrected: x.corrected, kind: x.kind })) ?? [],
        hint: c?.hint ?? null,
      }),
    };
  });
}

function buildRequest(mode: CoachRequest["mode"], d: AppData, s: Session, reviewFocus = false): CoachRequest {
  const st = d.settings;
  const due = d.mistakes.filter((m) => s.reviewIds.includes(m.id));
  const focus = reviewFocus ? pickDue(d.mistakes, "9999-12-31").filter((m) => !s.reviewIds.includes(m.id)) : [];
  const sessionMistakes = d.mistakes.filter((m) => s.mistakeIds.includes(m.id));
  return {
    mode,
    settings: {
      targetLanguage: st.targetLanguage,
      nativeLanguage: st.nativeLanguage,
      selfLevel: st.selfLevel,
      goal: st.goal,
      interests: st.interests,
      maxCorrections: st.maxCorrections,
      dailyMinutes: st.dailyMinutes,
    },
    profile: {
      why: d.profile.why,
      whereFirst: d.profile.whereFirst,
      difficulties: d.profile.difficulties,
      coachLevel: d.profile.coachLevel,
    },
    state: {
      kind: s.kind,
      phase: phaseFor(s, d),
      elapsedMin: Math.round(s.activeMs / 60000),
      totalMin: totalMinutes(s, st),
      assessmentStep: s.assessmentStep,
      difficulty: s.difficulty,
      struggledTwice: s.struggleStreak >= 2,
      reviewFocus,
      dueMistakes: [...due, ...focus].map((m) => ({
        id: m.id,
        original: m.original,
        corrected: m.corrected,
        explanation: m.explanation,
      })),
      sessionCorrections: sessionMistakes.map((m) => ({ id: m.id, original: m.original, corrected: m.corrected })),
      sessionPhrases: s.phrases,
      topic: s.topic,
    },
    history: historyFor(s),
  };
}

async function post<T>(req: CoachRequest): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/habla/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch {
    throw new CoachError("network", "Couldn't reach the app server. Is it still running? Your conversation is saved — retry when ready.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    throw new CoachError(json?.error?.code ?? "unknown", json?.error?.message ?? `Coach request failed (${res.status}).`);
  }
  return json as T;
}

export function addLearnerMessage(text: string, source: "typed" | "voice", confidence: number | null) {
  update((d) => {
    d.current?.messages.push({ id: uid(), role: "learner", text, at: new Date().toISOString(), source, confidence });
  });
}

/** Sends the conversation so far and applies the coach's reply. Throws CoachError on failure. */
export async function requestCoachTurn(opts: { reviewFocus?: boolean } = {}): Promise<ChatMessage> {
  const d = getData();
  const s = d.current;
  if (!s) throw new CoachError("no_session", "No active session.");
  const { turn } = await post<{ turn: CoachTurn }>(buildRequest("turn", d, s, opts.reviewFocus));
  return applyTurn(s.id, turn);
}

function applyTurn(sessionId: string, turn: CoachTurn): ChatMessage {
  const msg: ChatMessage = { id: uid(), role: "coach", text: turn.reply, at: new Date().toISOString(), coach: turn };
  update((d) => {
    const s = d.current;
    if (!s || s.id !== sessionId) return;
    const knownIds = new Set([...s.reviewIds, ...s.mistakeIds, ...d.mistakes.map((m) => m.id)]);
    for (const r of turn.review_results) {
      if (!knownIds.has(r.mistake_id)) continue;
      d.mistakes = d.mistakes.map((m) => (m.id === r.mistake_id ? applyResult(m, r, s.id) : m));
    }
    // Only real errors go into mistake history; suggestions are shown but not saved.
    for (const c of turn.corrections) {
      if (c.kind !== "error") continue;
      const dup = d.mistakes.find(
        (m) => !m.learned && m.corrected.trim().toLowerCase() === c.corrected.trim().toLowerCase(),
      );
      if (dup) {
        c.mistakeId = dup.id;
        if (!s.mistakeIds.includes(dup.id)) s.mistakeIds.push(dup.id);
        continue;
      }
      const m = newMistake(c, s.id);
      d.mistakes.push(m);
      s.mistakeIds.push(m.id);
      c.mistakeId = m.id;
    }
    if (turn.profile_update) {
      const u = turn.profile_update;
      if (u.why) d.profile.why = u.why;
      if (u.where_first) d.profile.whereFirst = u.where_first;
      if (u.difficulties) d.profile.difficulties = u.difficulties;
    }
    if (turn.level_estimate) {
      const est = { ...turn.level_estimate, at: new Date().toISOString() };
      d.profile.coachLevel = est;
      d.profile.levelHistory.push(est);
    }
    if (s.kind === "first" && turn.assessment_step > s.assessmentStep) {
      s.assessmentStep = Math.min(6, turn.assessment_step);
      if (s.assessmentStep >= 6) d.profile.onboarded = true;
    }
    s.struggleStreak = turn.struggling ? s.struggleStreak + 1 : 0;
    for (const p of turn.new_phrases) {
      if (!s.phrases.some((x) => x.phrase.toLowerCase() === p.phrase.toLowerCase())) s.phrases.push(p);
    }
    if (turn.topic) s.topic = turn.topic;
    s.messages.push(msg);
  });
  return getData().current?.messages.at(-1) ?? msg;
}

// ---------- Audio for coach turns ----------

const ES_HINT = /\b(el|la|los|las|que|de|en|y|es|un|una|por|para|con|yo|tú|usted|puedes|empezar)\b|[ñ¿¡áéíóú]/i;

/** The spoken script mirrors the conversational text on screen. Card labels ("You said") stay silent. */
export function speechFor(msg: ChatMessage, st: Settings, includeCorrections: boolean): SpeechChunk[] {
  const target = { lang: st.speechLang, voiceURI: st.voiceURI };
  const native = { lang: st.nativeSpeechLang, voiceURI: st.nativeVoiceURI };
  const c = msg.coach;
  const chunks: SpeechChunk[] = [];
  if (c && includeCorrections) {
    for (const x of c.corrections) {
      chunks.push({ text: x.corrected, ...target });
      chunks.push({ text: x.explanation, ...native });
    }
  }
  if (c?.english_note) chunks.push({ text: c.english_note, ...native });
  chunks.push({ text: msg.text, ...target });
  if (c?.hint) chunks.push({ text: c.hint, ...(ES_HINT.test(c.hint) ? target : native) });
  return chunks;
}

export function rateFor(st: Settings, s: Session | null) {
  const slow = s && s.struggleStreak >= 2 ? 0.85 : 1;
  return Math.max(0.5, Math.min(1.5, st.speechRate * slow));
}

export function playMessage(msg: ChatMessage, opts: { force?: boolean } = {}) {
  const d = getData();
  if (d.settings.muted) return;
  if (!opts.force && !d.settings.autoPlay) return;
  speaker.speak(msg.id, speechFor(msg, d.settings, d.settings.correctionTiming === "after-message"), rateFor(d.settings, d.current));
}

// ---------- Ending ----------

export async function endSession(): Promise<{ sessionId: string; error: string | null }> {
  const d = getData();
  const s = d.current;
  if (!s) throw new CoachError("no_session", "No active session.");
  const spoke = s.messages.some((m) => m.role === "learner" && !m.hidden);
  if (!spoke) {
    update((x) => {
      x.current = null;
    });
    return { sessionId: "", error: null };
  }
  const corrections = d.mistakes
    .filter((m) => s.mistakeIds.includes(m.id))
    .slice(0, 3)
    .map((m) => ({ original: m.original, corrected: m.corrected, explanation: m.explanation }));
  let summary: SessionSummary = {
    recap: "",
    recap_native: "",
    next_focus: corrections.length ? `Review: ${corrections.map((c) => c.corrected).join(", ")}` : "",
    phrases: s.phrases.slice(0, 3),
    corrections,
    practiceMs: s.activeMs,
  };
  let error: string | null = null;
  try {
    const req = buildRequest("summary", d, s);
    req.history = [
      ...req.history,
      { role: "user", content: "[The session has ended. Write the summary now.]" },
    ];
    const res = await post<{ summary: Omit<SessionSummary, "corrections" | "practiceMs"> }>(req);
    summary = { ...summary, ...res.summary, phrases: res.summary.phrases.slice(0, 3) };
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't build the summary.";
  }
  update((x) => {
    if (!x.current) return;
    const done = { ...x.current, endedAt: new Date().toISOString(), paused: false, summary };
    x.sessions.push(done);
    x.current = null;
    if (done.kind === "first") x.profile.onboarded = true;
  });
  return { sessionId: s.id, error };
}

export function speakSummary(summary: SessionSummary, st: Settings) {
  if (st.muted) return;
  const chunks: SpeechChunk[] = [];
  if (summary.recap) chunks.push({ text: summary.recap, lang: st.speechLang, voiceURI: st.voiceURI });
  if (summary.recap_native) chunks.push({ text: summary.recap_native, lang: st.nativeSpeechLang, voiceURI: st.nativeVoiceURI });
  if (chunks.length) speaker.speak("summary", chunks, st.speechRate);
}
