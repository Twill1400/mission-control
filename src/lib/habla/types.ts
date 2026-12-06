// Shared types for the Habla language coach (client + server).

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CEFR = (typeof CEFR_LEVELS)[number];

export interface Settings {
  targetLanguage: string;
  /** BCP-47 tag used for speech recognition and the coach voice, e.g. es-MX. */
  speechLang: string;
  /** Self-reported level. Never overwritten by the coach. */
  selfLevel: CEFR;
  nativeLanguage: string;
  nativeSpeechLang: string;
  goal: string;
  interests: string[];
  dailyMinutes: number;
  remindersEnabled: boolean;
  reminderTime: string; // "HH:MM", local time
  correctionTiming: "after-message" | "end-of-session";
  maxCorrections: number;
  autoPlay: boolean;
  muted: boolean;
  speechRate: number; // 0.5 – 1.5
  voiceURI: string | null;
  nativeVoiceURI: string | null;
  /** Ask before sending every voice transcript, not only uncertain ones. */
  alwaysConfirmVoice: boolean;
  /** Keep the mic open while the coach speaks so speaking interrupts it. Best with headphones. */
  handsFree: boolean;
  theme: "system" | "light" | "dark";
}

export interface LevelEstimate {
  level: CEFR;
  confidence: "low" | "medium" | "high";
  rationale: string;
  at: string;
}

export interface Profile {
  why: string | null;
  whereFirst: string | null;
  difficulties: string | null;
  onboarded: boolean;
  /** Coach's estimate – kept separate from Settings.selfLevel. */
  coachLevel: LevelEstimate | null;
  levelHistory: LevelEstimate[];
}

export interface Phrase {
  phrase: string;
  meaning: string;
}

export interface Correction {
  original: string;
  corrected: string;
  explanation: string;
  kind: "error" | "suggestion";
  topic: string;
  invite_repeat: boolean;
  /** Set on the client when the correction is saved to mistake history. */
  mistakeId?: string;
}

export interface ReviewResult {
  mistake_id: string;
  mode: "repeat" | "independent";
  correct: boolean;
}

/** Structured coach output for a conversation turn. */
export interface CoachTurn {
  reply: string;
  english_note: string | null;
  corrections: Correction[];
  hint: string | null;
  new_phrases: Phrase[];
  review_results: ReviewResult[];
  profile_update: {
    why: string | null;
    where_first: string | null;
    difficulties: string | null;
  } | null;
  level_estimate: { level: CEFR; confidence: "low" | "medium" | "high"; rationale: string } | null;
  assessment_step: number;
  struggling: boolean;
  topic: string;
}

export interface SessionSummary {
  recap: string;
  recap_native: string;
  next_focus: string;
  phrases: Phrase[];
  corrections: { original: string; corrected: string; explanation: string }[];
  practiceMs: number;
}

export interface ChatMessage {
  id: string;
  role: "coach" | "learner";
  text: string;
  at: string;
  source?: "typed" | "voice";
  /** Speech recognition confidence 0–1 when the browser reports one. */
  confidence?: number | null;
  coach?: CoachTurn;
  /** Hidden kick-off messages are sent to the coach but not shown. */
  hidden?: boolean;
}

export type Phase = "intro" | "assessment" | "review" | "conversation" | "phrases" | "wrap_up";

export interface Session {
  id: string;
  kind: "first" | "daily";
  startedAt: string;
  endedAt: string | null;
  activeMs: number;
  extraMinutes: number;
  paused: boolean;
  topic: string;
  messages: ChatMessage[];
  phrases: Phrase[];
  /** Mistake ids saved during this session. */
  mistakeIds: string[];
  /** Due mistakes selected for review at session start. */
  reviewIds: string[];
  assessmentStep: number;
  difficulty: number;
  struggleStreak: number;
  summary: SessionSummary | null;
}

export interface Attempt {
  at: string;
  sessionId: string;
  mode: "repeat" | "independent";
  correct: boolean;
}

export interface Mistake {
  id: string;
  original: string;
  corrected: string;
  explanation: string;
  topic: string;
  createdAt: string;
  sessionId: string;
  attempts: Attempt[];
  /** Number of separate sessions with a correct independent use. */
  independentCorrect: number;
  nextReview: string; // YYYY-MM-DD local
  learned: boolean;
  learnedAt: string | null;
}

export interface AppData {
  version: 1;
  settings: Settings;
  profile: Profile;
  sessions: Session[];
  current: Session | null;
  mistakes: Mistake[];
  lastReminderDate: string | null;
}

/** What the browser sends to /api/habla/coach. */
export interface CoachRequest {
  mode: "turn" | "summary";
  settings: Pick<
    Settings,
    "targetLanguage" | "nativeLanguage" | "selfLevel" | "goal" | "interests" | "maxCorrections" | "dailyMinutes"
  >;
  profile: Pick<Profile, "why" | "whereFirst" | "difficulties" | "coachLevel">;
  state: {
    kind: "first" | "daily";
    phase: Phase;
    elapsedMin: number;
    totalMin: number;
    assessmentStep: number;
    difficulty: number;
    struggledTwice: boolean;
    reviewFocus: boolean;
    dueMistakes: { id: string; original: string; corrected: string; explanation: string }[];
    sessionCorrections: { id: string; original: string; corrected: string }[];
    sessionPhrases: Phrase[];
    topic: string;
  };
  history: { role: "user" | "assistant"; content: string }[];
}
